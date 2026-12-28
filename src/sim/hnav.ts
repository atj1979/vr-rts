/**
 * Two-level hierarchical pathfinder for large maps (> 4096 cells).
 *
 * The full map is compressed into a <= 64×64 coarse macro-grid (e.g. 8×8 fine cells
 * per sector on a 512×512 map), which stays tiny in Wasm memory (~348 KB) while
 * routing cross-map in < 0.3 ms. Local legs (<= 24 tiles or the first coarse lookahead)
 * are solved with a zero-allocation windowed fine A* (<= 64×64 window).
 */

import { getNative } from '../wasm/native.ts';

const ORTHO = 10;
const DIAG = 14;
const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DZ = [0, 0, 1, -1, 1, -1, 1, -1];
const COST = [ORTHO, ORTHO, ORTHO, ORTHO, DIAG, DIAG, DIAG, DIAG];

export const DIRECT_NAV_CELLS = 4096;
const MAX_COARSE_DIM = 64;
const WIN_MAX = 64;
const WIN_SIZE = WIN_MAX * WIN_MAX;

function octile(ax: number, az: number, bx: number, bz: number): number {
  const dx = Math.abs(ax - bx);
  const dz = Math.abs(az - bz);
  return ORTHO * (dx + dz) + (DIAG - ORTHO * 2) * Math.min(dx, dz);
}

function siftUp(heapI: Int32Array, heapF: Int32Array, i: number): void {
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (heapF[p] <= heapF[i]) break;
    const ti = heapI[p];
    heapI[p] = heapI[i];
    heapI[i] = ti;
    const tf = heapF[p];
    heapF[p] = heapF[i];
    heapF[i] = tf;
    i = p;
  }
}

function heapPop(heapI: Int32Array, heapF: Int32Array, count: number): number {
  const top = heapI[0];
  const last = count - 1;
  if (last > 0) {
    heapI[0] = heapI[last];
    heapF[0] = heapF[last];
    let i = 0;
    for (;;) {
      const l = i * 2 + 1;
      const r = l + 1;
      let s = i;
      if (l < last && heapF[l] < heapF[s]) s = l;
      if (r < last && heapF[r] < heapF[s]) s = r;
      if (s === i) break;
      const ti = heapI[s];
      heapI[s] = heapI[i];
      heapI[i] = ti;
      const tf = heapF[s];
      heapF[s] = heapF[i];
      heapF[i] = tf;
      i = s;
    }
  }
  return top;
}

export class HierarchicalNav {
  readonly fineW: number;
  readonly fineH: number;
  readonly sectorSize: number;
  readonly coarseW: number;
  readonly coarseH: number;
  readonly coarseBlocked: Uint8Array;
  readonly anchorX: Int32Array;
  readonly anchorZ: Int32Array;

  // Pre-allocated windowed fine A* scratch buffers (zero per-call GC).
  private readonly wGScore = new Int32Array(WIN_SIZE);
  private readonly wCame = new Int32Array(WIN_SIZE);
  private readonly wClosed = new Uint8Array(WIN_SIZE);
  private readonly wHeapI = new Int32Array(WIN_SIZE * 4);
  private readonly wHeapF = new Int32Array(WIN_SIZE * 4);
  private readonly wRev = new Int32Array(WIN_SIZE);

  constructor(fineW: number, fineH: number) {
    this.fineW = fineW;
    this.fineH = fineH;
    this.sectorSize = Math.max(1, Math.ceil(Math.max(fineW, fineH) / MAX_COARSE_DIM));
    this.coarseW = Math.ceil(fineW / this.sectorSize);
    this.coarseH = Math.ceil(fineH / this.sectorSize);
    const total = this.coarseW * this.coarseH;
    this.coarseBlocked = new Uint8Array(total);
    this.anchorX = new Int32Array(total);
    this.anchorZ = new Int32Array(total);
  }

  /** Compress the fine walkability grid into the <= 64×64 coarse macro-grid. */
  rebuild(fineBlocked: Uint8Array): void {
    const s = this.sectorSize;
    const fw = this.fineW;
    const fh = this.fineH;
    const cw = this.coarseW;
    const ch = this.coarseH;
    for (let cz = 0; cz < ch; cz++) {
      const z0 = cz * s;
      const z1 = Math.min(fh, z0 + s);
      const midZ = (z0 + z1) * 0.5;
      for (let cx = 0; cx < cw; cx++) {
        const x0 = cx * s;
        const x1 = Math.min(fw, x0 + s);
        const midX = (x0 + x1) * 0.5;
        let bestX = -1;
        let bestZ = -1;
        let bestD2 = Infinity;
        for (let z = z0; z < z1; z++) {
          const row = z * fw;
          for (let x = x0; x < x1; x++) {
            if (fineBlocked[row + x] !== 0) continue;
            const dx = x + 0.5 - midX;
            const dz = z + 0.5 - midZ;
            const d2 = dx * dx + dz * dz;
            if (d2 < bestD2) {
              bestD2 = d2;
              bestX = x;
              bestZ = z;
            }
          }
        }
        const ci = cz * cw + cx;
        if (bestX >= 0) {
          this.coarseBlocked[ci] = 0;
          this.anchorX[ci] = bestX;
          this.anchorZ[ci] = bestZ;
        } else {
          this.coarseBlocked[ci] = 1;
          this.anchorX[ci] = -1;
          this.anchorZ[ci] = -1;
        }
      }
    }
  }

  toCoarseX(fx: number): number {
    return Math.max(0, Math.min(this.coarseW - 1, Math.floor(fx / this.sectorSize)));
  }

  toCoarseZ(fz: number): number {
    return Math.max(0, Math.min(this.coarseH - 1, Math.floor(fz / this.sectorSize)));
  }

  nearestWalkableCoarse(cx: number, cz: number): { x: number; z: number } | null {
    const cw = this.coarseW;
    const ch = this.coarseH;
    const sx = Math.max(0, Math.min(cw - 1, cx));
    const sz = Math.max(0, Math.min(ch - 1, cz));
    if (this.coarseBlocked[sz * cw + sx] === 0) return { x: sx, z: sz };
    for (let r = 1; r <= 3; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const nx = sx + dx;
          const nz = sz + dz;
          if (nx < 0 || nz < 0 || nx >= cw || nz >= ch) continue;
          if (this.coarseBlocked[nz * cw + nx] === 0) return { x: nx, z: nz };
        }
      }
    }
    return null;
  }

  /** Zero-allocation fine A* constrained to a <= 64×64 local window. */
  findWindowedFine(
    fineBlocked: Uint8Array,
    sx: number,
    sz: number,
    gx: number,
    gz: number,
    pad = 12,
  ): Int32Array {
    const fw = this.fineW;
    const fh = this.fineH;
    if (sx < 0 || sz < 0 || gx < 0 || gz < 0 || sx >= fw || sz >= fh || gx >= fw || gz >= fh) {
      return new Int32Array(0);
    }
    if (fineBlocked[sz * fw + sx] !== 0 || fineBlocked[gz * fw + gx] !== 0) {
      return new Int32Array(0);
    }
    if (sx === gx && sz === gz) return Int32Array.of(sx, sz);

    let minX = Math.max(0, Math.min(sx, gx) - pad);
    let maxX = Math.min(fw - 1, Math.max(sx, gx) + pad);
    let minZ = Math.max(0, Math.min(sz, gz) - pad);
    let maxZ = Math.min(fh - 1, Math.max(sz, gz) + pad);

    if (maxX - minX + 1 > WIN_MAX) {
      const midX = Math.round((sx + gx) * 0.5);
      minX = Math.max(0, Math.min(fw - WIN_MAX, midX - (WIN_MAX >> 1)));
      maxX = minX + WIN_MAX - 1;
    }
    if (maxZ - minZ + 1 > WIN_MAX) {
      const midZ = Math.round((sz + gz) * 0.5);
      minZ = Math.max(0, Math.min(fh - WIN_MAX, midZ - (WIN_MAX >> 1)));
      maxZ = minZ + WIN_MAX - 1;
    }
    if (sx < minX || sx > maxX || sz < minZ || sz > maxZ || gx < minX || gx > maxX || gz < minZ || gz > maxZ) {
      return new Int32Array(0);
    }

    const ww = maxX - minX + 1;
    const wh = maxZ - minZ + 1;
    const native = getNative();
    if (native.backend === 'wasm' && native.findPathWindow) {
      return native.findPathWindow(sx, sz, gx, gz, minX, minZ, ww, wh);
    }
    const size = ww * wh;
    const gScore = this.wGScore;
    const came = this.wCame;
    const closed = this.wClosed;
    const heapI = this.wHeapI;
    const heapF = this.wHeapF;
    const heapCap = heapI.length;

    for (let i = 0; i < size; i++) {
      gScore[i] = 0x7fffffff;
      came[i] = -1;
      closed[i] = 0;
    }

    const lsx = sx - minX;
    const lsz = sz - minZ;
    const lgx = gx - minX;
    const lgz = gz - minZ;
    const startI = lsz * ww + lsx;
    const goalI = lgz * ww + lgx;
    gScore[startI] = 0;
    heapI[0] = startI;
    heapF[0] = octile(lsx, lsz, lgx, lgz);
    let count = 1;
    let expansions = 0;
    const limit = size * 3;

    while (count > 0 && expansions < limit) {
      const curI = heapPop(heapI, heapF, count);
      count--;
      if (closed[curI] !== 0) continue;
      closed[curI] = 1;
      if (curI === goalI) break;
      expansions++;
      const curG = gScore[curI];
      const lx = curI % ww;
      const lz = (curI / ww) | 0;
      const wx = lx + minX;
      const wz = lz + minZ;
      for (let d = 0; d < 8; d++) {
        const nlx = lx + DX[d];
        const nlz = lz + DZ[d];
        if (nlx < 0 || nlz < 0 || nlx >= ww || nlz >= wh) continue;
        const nwx = wx + DX[d];
        const nwz = wz + DZ[d];
        if (fineBlocked[nwz * fw + nwx] !== 0) continue;
        if (DX[d] !== 0 && DZ[d] !== 0) {
          if (fineBlocked[wz * fw + nwx] !== 0 || fineBlocked[nwz * fw + wx] !== 0) continue;
        }
        const ni = nlz * ww + nlx;
        const ng = curG + COST[d];
        if (ng < gScore[ni] && count < heapCap) {
          gScore[ni] = ng;
          came[ni] = curI;
          heapI[count] = ni;
          heapF[count] = ng + octile(nlx, nlz, lgx, lgz);
          count++;
          siftUp(heapI, heapF, count - 1);
        }
      }
    }

    if (gScore[goalI] === 0x7fffffff) return new Int32Array(0);
    const rev = this.wRev;
    let n = 0;
    let cursor = goalI;
    let guard = 0;
    while (cursor !== -1 && guard++ < size + 2) {
      rev[n++] = cursor;
      if (cursor === startI) break;
      cursor = came[cursor];
    }
    const out = new Int32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const cell = rev[n - 1 - i];
      out[i * 2] = (cell % ww) + minX;
      out[i * 2 + 1] = ((cell / ww) | 0) + minZ;
    }
    return out;
  }

  /**
   * Solve a fine path using windowed A* for nearby targets and the provided
   * coarse path solver (Wasm or JS twin) for cross-map routes.
   */
  findPath(
    fineBlocked: Uint8Array,
    sx: number,
    sz: number,
    gx: number,
    gz: number,
    solveCoarse: (csx: number, csz: number, cgx: number, cgz: number) => Int32Array,
  ): Int32Array {
    const fw = this.fineW;
    const fh = this.fineH;
    if (sx < 0 || sz < 0 || gx < 0 || gz < 0 || sx >= fw || sz >= fh || gx >= fw || gz >= fh) {
      return new Int32Array(0);
    }
    if (fineBlocked[sz * fw + sx] !== 0 || fineBlocked[gz * fw + gx] !== 0) {
      return new Int32Array(0);
    }
    if (sx === gx && sz === gz) return Int32Array.of(sx, sz);

    // Fast exact local A* for short moves.
    if (Math.max(Math.abs(gx - sx), Math.abs(gz - sz)) <= 24) {
      const local = this.findWindowedFine(fineBlocked, sx, sz, gx, gz, 12);
      if (local.length > 0) return local;
      const wider = this.findWindowedFine(fineBlocked, sx, sz, gx, gz, 24);
      if (wider.length > 0) return wider;
    }

    const cs = this.nearestWalkableCoarse(this.toCoarseX(sx), this.toCoarseZ(sz));
    const cg = this.nearestWalkableCoarse(this.toCoarseX(gx), this.toCoarseZ(gz));
    if (!cs || !cg) return new Int32Array(0);

    if (cs.x === cg.x && cs.z === cg.z) {
      const local = this.findWindowedFine(fineBlocked, sx, sz, gx, gz, 14);
      if (local.length > 0) return local;
      return this.findWindowedFine(fineBlocked, sx, sz, gx, gz, 24);
    }

    const coarse = solveCoarse(cs.x, cs.z, cg.x, cg.z);
    const coarseCount = coarse.length >> 1;
    if (coarseCount === 0) return new Int32Array(0);
    if (coarse[coarseCount * 2 - 2] !== cg.x || coarse[coarseCount * 2 - 1] !== cg.z) {
      return new Int32Array(0);
    }

    // Refine the initial leg with windowed fine A* up to the 2nd coarse lookahead sector.
    const lookIdx = Math.min(coarseCount - 1, 2);
    let lx: number;
    let lz: number;
    if (lookIdx === coarseCount - 1) {
      lx = gx;
      lz = gz;
    } else {
      const ci = coarse[lookIdx * 2 + 1] * this.coarseW + coarse[lookIdx * 2];
      lx = this.anchorX[ci];
      lz = this.anchorZ[ci];
    }

    let firstLeg = this.findWindowedFine(fineBlocked, sx, sz, lx, lz, 14);
    let nextIdx = lookIdx + 1;

    if (firstLeg.length === 0 && lookIdx > 1) {
      // Fall back to stepping to the immediate next sector anchor with a wider window.
      const ci = coarse[3] * this.coarseW + coarse[2];
      const ax = this.anchorX[ci];
      const az = this.anchorZ[ci];
      firstLeg = this.findWindowedFine(fineBlocked, sx, sz, ax, az, 16);
      if (firstLeg.length === 0) {
        firstLeg = this.findWindowedFine(fineBlocked, sx, sz, ax, az, 24);
      }
      if (firstLeg.length === 0) return new Int32Array(0);
      nextIdx = 2;
    } else if (firstLeg.length === 0) {
      firstLeg = this.findWindowedFine(fineBlocked, sx, sz, lx, lz, 24);
      if (firstLeg.length === 0) return new Int32Array(0);
    }

    const tailPts: number[] = [];
    for (let i = nextIdx; i < coarseCount - 1; i++) {
      const ci = coarse[i * 2 + 1] * this.coarseW + coarse[i * 2];
      const ax = this.anchorX[ci];
      const az = this.anchorZ[ci];
      if (ax >= 0 && az >= 0) {
        tailPts.push(ax, az);
      }
    }
    const lastFx = firstLeg[firstLeg.length - 2];
    const lastFz = firstLeg[firstLeg.length - 1];
    if (lookIdx < coarseCount - 1 || lastFx !== gx || lastFz !== gz) {
      tailPts.push(gx, gz);
    }

    if (tailPts.length === 0) return firstLeg;
    const out = new Int32Array(firstLeg.length + tailPts.length);
    out.set(firstLeg, 0);
    for (let i = 0; i < tailPts.length; i++) out[firstLeg.length + i] = tailPts[i];
    return out;
  }
}
