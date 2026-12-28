// AssemblyScript navigator. Integer A* / flow fields mirror src/sim/kernels.ts.
// Neighbor order is part of the contract: E W S N SE NE SW NW.

const ORTHO: i32 = 10;
const DIAG: i32 = 14;

let grid = new Uint8Array(0);
let gridW: i32 = 0;
let gridH: i32 = 0;
let fineGrid = new Uint8Array(0);
let fineW: i32 = 0;
let fineH: i32 = 0;

// Persistent pathfinding/flow scratch buffers (resized on uploadBlocked, zero per-call alloc).
let pGScore = new Int32Array(0);
let pCame = new Int32Array(0);
let pClosed = new Uint8Array(0);
let pHeapI = new Int32Array(0);
let pHeapF = new Int32Array(0);
let pRev = new Int32Array(0);
let pTraceX = new Int32Array(0);
let pTraceZ = new Int32Array(0);

// Persistent zero-copy unit scratch buffers for 72-90Hz separate/integrate ticks.
export const SCRATCH_CAP: i32 = 512;
const uX = new Float32Array(SCRATCH_CAP);
const uZ = new Float32Array(SCRATCH_CAP);
const uRad = new Float32Array(SCRATCH_CAP);
const uTx = new Float32Array(SCRATCH_CAP);
const uTz = new Float32Array(SCRATCH_CAP);
const uSx = new Float32Array(SCRATCH_CAP);
const uSz = new Float32Array(SCRATCH_CAP);
const uSpeed = new Float32Array(SCRATCH_CAP);
const uOut = new Float32Array(SCRATCH_CAP * 4);
const uOwner = new Int32Array(SCRATCH_CAP);
const uSight = new Float32Array(SCRATCH_CAP);
const uNearOut = new Int32Array(SCRATCH_CAP);

// Spatial-hash scratch for O(N) nearest-enemy lookup (fixed <= 64x64 cell grid, zero per-tick alloc).
const SH_DIM: i32 = 64;
const SH_CELLS: i32 = SH_DIM * SH_DIM;
const shHead = new Int32Array(2 * SH_CELLS);
const shNext = new Int32Array(SCRATCH_CAP);

// Windowed fine A* scratch buffers (<= 64x64 window over fineGrid, zero per-call alloc).
const WIN_SIZE: i32 = 64 * 64;
const wGScore = new Int32Array(WIN_SIZE);
const wCame = new Int32Array(WIN_SIZE);
const wClosed = new Uint8Array(WIN_SIZE);
const wHeapI = new Int32Array(WIN_SIZE * 4);
const wHeapF = new Int32Array(WIN_SIZE * 4);
const wRev = new Int32Array(WIN_SIZE);

export function getScratchPtr(slot: i32): usize {
  if (slot == 0) return uX.dataStart;
  if (slot == 1) return uZ.dataStart;
  if (slot == 2) return uRad.dataStart;
  if (slot == 3) return uTx.dataStart;
  if (slot == 4) return uTz.dataStart;
  if (slot == 5) return uSx.dataStart;
  if (slot == 6) return uSz.dataStart;
  if (slot == 7) return uSpeed.dataStart;
  if (slot == 8) return uOut.dataStart;
  if (slot == 9) return uOwner.dataStart;
  if (slot == 10) return uSight.dataStart;
  return uNearOut.dataStart;
}

function dirX(d: i32): i32 {
  if (d == 0) return 1;
  if (d == 1) return -1;
  if (d == 2) return 0;
  if (d == 3) return 0;
  if (d == 4) return 1;
  if (d == 5) return 1;
  if (d == 6) return -1;
  return -1;
}

function dirZ(d: i32): i32 {
  if (d == 0) return 0;
  if (d == 1) return 0;
  if (d == 2) return 1;
  if (d == 3) return -1;
  if (d == 4) return 1;
  if (d == 5) return -1;
  if (d == 6) return 1;
  return -1;
}

function dirCost(d: i32): i32 {
  return d < 4 ? ORTHO : DIAG;
}

function heuristic(ax: i32, az: i32, bx: i32, bz: i32): i32 {
  const dx = ax > bx ? ax - bx : bx - ax;
  const dz = az > bz ? az - bz : bz - az;
  const mn = dx < dz ? dx : dz;
  return ORTHO * (dx + dz) + (DIAG - ORTHO * 2) * mn;
}

function inb(x: i32, z: i32): bool {
  return x >= 0 && z >= 0 && x < gridW && z < gridH;
}

function blockedAt(x: i32, z: i32): bool {
  return grid[z * gridW + x] != 0;
}

export function uploadBlocked(blocked: Uint8Array, w: i32, h: i32): void {
  const size = w * h;
  if (grid.length != blocked.length) grid = new Uint8Array(blocked.length);
  for (let i = 0; i < blocked.length; i++) grid[i] = blocked[i];
  gridW = w;
  gridH = h;
  fineW = 0;
  fineH = 0;
  if (pGScore.length < size) {
    pGScore = new Int32Array(size);
    pCame = new Int32Array(size);
    pClosed = new Uint8Array(size);
    pHeapI = new Int32Array(size * 8);
    pHeapF = new Int32Array(size * 8);
    pRev = new Int32Array(size);
    pTraceX = new Int32Array(size);
    pTraceZ = new Int32Array(size);
  }
}

export function uploadFineBlocked(blocked: Uint8Array, w: i32, h: i32): void {
  if (fineGrid.length != blocked.length) fineGrid = new Uint8Array(blocked.length);
  for (let i = 0; i < blocked.length; i++) fineGrid[i] = blocked[i];
  fineW = w;
  fineH = h;
}

function siftUp(heapI: Int32Array, heapF: Int32Array, count: i32, i: i32): void {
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

function pop(heapI: Int32Array, heapF: Int32Array, count: i32): i32 {
  const top = heapI[0];
  const last = count - 1;
  if (last > 0) {
    heapI[0] = heapI[last];
    heapF[0] = heapF[last];
    let i: i32 = 0;
    const n = last;
    while (true) {
      const l = i * 2 + 1;
      const r = l + 1;
      let s = i;
      if (l < n && heapF[l] < heapF[s]) s = l;
      if (r < n && heapF[r] < heapF[s]) s = r;
      if (s == i) break;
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

export function findPath(sx: i32, sz: i32, gx: i32, gz: i32): Int32Array {
  if (!inb(sx, sz) || !inb(gx, gz)) return new Int32Array(0);
  if (blockedAt(sx, sz) || blockedAt(gx, gz)) return new Int32Array(0);
  if (sx == gx && sz == gz) {
    const only = new Int32Array(2);
    only[0] = sx;
    only[1] = sz;
    return only;
  }
  const size = gridW * gridH;
  const gScore = pGScore;
  const came = pCame;
  const closed = pClosed;
  for (let i = 0; i < size; i++) {
    gScore[i] = 0x7fffffff;
    came[i] = -1;
    closed[i] = 0;
  }
  const startI = sz * gridW + sx;
  const goalI = gz * gridW + gx;
  gScore[startI] = 0;
  const cap = size * 8;
  const heapI = pHeapI;
  const heapF = pHeapF;
  let count: i32 = 0;
  heapI[0] = startI;
  heapF[0] = heuristic(sx, sz, gx, gz);
  count = 1;

  let expansions: i32 = 0;
  const limit = size * 4;
  while (count > 0 && expansions < limit) {
    const curI = pop(heapI, heapF, count);
    count--;
    if (closed[curI] != 0) continue;
    closed[curI] = 1;
    const curG = gScore[curI];
    if (curI == goalI) break;
    expansions++;
    const cx = curI % gridW;
    const cz = curI / gridW;
    for (let d: i32 = 0; d < 8; d++) {
      const nx = cx + dirX(d);
      const nz = cz + dirZ(d);
      if (!inb(nx, nz) || blockedAt(nx, nz)) continue;
      if (dirX(d) != 0 && dirZ(d) != 0) {
        if (blockedAt(nx, cz) || blockedAt(cx, nz)) continue;
      }
      const ni = nz * gridW + nx;
      const ng = curG + dirCost(d);
      if (ng < gScore[ni] && count < cap) {
        gScore[ni] = ng;
        came[ni] = curI;
        heapI[count] = ni;
        heapF[count] = ng + heuristic(nx, nz, gx, gz);
        count++;
        siftUp(heapI, heapF, count, count - 1);
      }
    }
  }

  if (gScore[goalI] == 0x7fffffff) return new Int32Array(0);
  const rev = pRev;
  let n: i32 = 0;
  let cursor = goalI;
  let guard: i32 = 0;
  while (cursor != -1 && guard < size + 2) {
    rev[n] = cursor;
    n++;
    if (cursor == startI) break;
    cursor = came[cursor];
    guard++;
  }
  const out = new Int32Array(n * 2);
  for (let i: i32 = 0; i < n; i++) {
    const cell = rev[n - 1 - i];
    out[i * 2] = cell % gridW;
    out[i * 2 + 1] = cell / gridW;
  }
  return out;
}

export function flowField(gx: i32, gz: i32): Uint8Array {
  const size = gridW * gridH;
  const out = new Uint8Array(size);
  for (let i = 0; i < size; i++) out[i] = 255;
  if (!inb(gx, gz) || blockedAt(gx, gz)) return out;
  const cost = pGScore;
  const closed = pClosed;
  for (let i = 0; i < size; i++) {
    cost[i] = 0x7fffffff;
    closed[i] = 0;
  }
  const goalI = gz * gridW + gx;
  cost[goalI] = 0;
  const cap = size * 8;
  const heapI = pHeapI;
  const heapF = pHeapF;
  let count: i32 = 1;
  heapI[0] = goalI;
  heapF[0] = 0;
  while (count > 0) {
    const curI = pop(heapI, heapF, count);
    count--;
    if (closed[curI] != 0) continue;
    closed[curI] = 1;
    const curG = cost[curI];
    const cx = curI % gridW;
    const cz = curI / gridW;
    for (let d: i32 = 0; d < 8; d++) {
      const nx = cx + dirX(d);
      const nz = cz + dirZ(d);
      if (!inb(nx, nz) || blockedAt(nx, nz)) continue;
      if (dirX(d) != 0 && dirZ(d) != 0) {
        if (blockedAt(nx, cz) || blockedAt(cx, nz)) continue;
      }
      const ni = nz * gridW + nx;
      const ng = curG + dirCost(d);
      if (ng < cost[ni] && count < cap) {
        cost[ni] = ng;
        heapI[count] = ni;
        heapF[count] = ng;
        count++;
        siftUp(heapI, heapF, count, count - 1);
      }
    }
  }
  for (let z: i32 = 0; z < gridH; z++) {
    for (let x: i32 = 0; x < gridW; x++) {
      const i = z * gridW + x;
      if (blockedAt(x, z) || cost[i] == 0x7fffffff || (x == gx && z == gz)) {
        out[i] = 255;
        continue;
      }
      let best = cost[i];
      let bestD: i32 = 255;
      for (let d: i32 = 0; d < 8; d++) {
        const nx = x + dirX(d);
        const nz = z + dirZ(d);
        if (!inb(nx, nz) || blockedAt(nx, nz)) continue;
        if (dirX(d) != 0 && dirZ(d) != 0) {
          if (blockedAt(nx, z) || blockedAt(x, nz)) continue;
        }
        const c = cost[nz * gridW + nx];
        if (c < best) {
          best = c;
          bestD = d;
        }
      }
      out[i] = u8(bestD);
    }
  }
  return out;
}

export function traceFlow(dirs: Uint8Array, sx: i32, sz: i32): Int32Array {
  if (!inb(sx, sz)) return new Int32Array(0);
  const max = gridW * gridH;
  const xs = pTraceX;
  const zs = pTraceZ;
  let n: i32 = 0;
  let x = sx;
  let z = sz;
  let guard: i32 = 0;
  while (guard < max) {
    xs[n] = x;
    zs[n] = z;
    n++;
    const d: i32 = dirs[z * gridW + x];
    if (d == 255) break;
    const nx = x + dirX(d);
    const nz = z + dirZ(d);
    if (!inb(nx, nz)) break;
    x = nx;
    z = nz;
    guard++;
  }
  const out = new Int32Array(n * 2);
  for (let i: i32 = 0; i < n; i++) {
    out[i * 2] = xs[i];
    out[i * 2 + 1] = zs[i];
  }
  return out;
}

export function updateFog(fog: Uint8Array, w: i32, h: i32, cx: Int32Array, cz: Int32Array, radii: Float32Array): Uint8Array {
  const next = new Uint8Array(fog.length);
  for (let i = 0; i < fog.length; i++) {
    const v = fog[i];
    next[i] = v == 2 ? 1 : v;
  }
  const count = cx.length;
  for (let n = 0; n < count; n++) {
    const r = radii[n];
    const r2 = r * r;
    const ri = i32(Math.ceil(r));
    const cxi = cx[n];
    const czi = cz[n];
    for (let dz: i32 = -ri; dz <= ri; dz++) {
      for (let dx: i32 = -ri; dx <= ri; dx++) {
        if (f32(dx * dx + dz * dz) > r2) continue;
        const x = cxi + dx;
        const z = czi + dz;
        if (x < 0 || z < 0 || x >= w || z >= h) continue;
        next[z * w + x] = 2;
      }
    }
  }
  return next;
}

export function separate(xs: Float32Array, zs: Float32Array, radii: Float32Array): Float32Array {
  const n = xs.length;
  const out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    if (radii[i] <= 0) continue;
    let sx: f32 = 0;
    let sz: f32 = 0;
    for (let j = 0; j < n; j++) {
      if (i == j || radii[j] <= 0) continue;
      const ox = xs[i] - xs[j];
      const oz = zs[i] - zs[j];
      const d = Mathf.sqrt(ox * ox + oz * oz);
      const min = radii[i] + radii[j];
      if (d <= 0.0001) {
        const ang = f32((i * 7 + j * 13) & 15) * f32(0.39269908);
        sx += Mathf.cos(ang);
        sz += Mathf.sin(ang);
      } else if (d < min) {
        const push = (min - d) / min;
        sx += (ox / d) * push;
        sz += (oz / d) * push;
      }
    }
    out[i * 2] = sx;
    out[i * 2 + 1] = sz;
  }
  return out;
}

export function separateScratch(count: i32): i32 {
  const n = count < SCRATCH_CAP ? count : SCRATCH_CAP;
  for (let i = 0; i < n; i++) {
    if (uRad[i] <= 0) {
      uOut[i * 2] = 0;
      uOut[i * 2 + 1] = 0;
      continue;
    }
    let sx: f32 = 0;
    let sz: f32 = 0;
    for (let j = 0; j < n; j++) {
      if (i == j || uRad[j] <= 0) continue;
      const ox = uX[i] - uX[j];
      const oz = uZ[i] - uZ[j];
      const d = Mathf.sqrt(ox * ox + oz * oz);
      const min = uRad[i] + uRad[j];
      if (d <= 0.0001) {
        const ang = f32((i * 7 + j * 13) & 15) * f32(0.39269908);
        sx += Mathf.cos(ang);
        sz += Mathf.sin(ang);
      } else if (d < min) {
        const push = (min - d) / min;
        sx += (ox / d) * push;
        sz += (oz / d) * push;
      }
    }
    uOut[i * 2] = sx;
    uOut[i * 2 + 1] = sz;
  }
  return n * 2;
}

export function integrateScratch(count: i32, dt: f32): i32 {
  const n = count < SCRATCH_CAP ? count : SCRATCH_CAP;
  for (let i = 0; i < n; i++) {
    stepUnitInto(uOut, i * 4, uX[i], uZ[i], uTx[i], uTz[i], uSx[i], uSz[i], uSpeed[i], dt);
  }
  return n * 4;
}

export function integrate(
  xs: Float32Array,
  zs: Float32Array,
  txs: Float32Array,
  tzs: Float32Array,
  sepX: Float32Array,
  sepZ: Float32Array,
  speeds: Float32Array,
  dt: f32,
): Float32Array {
  const n = xs.length;
  const out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    stepUnitInto(out, i * 4, xs[i], zs[i], txs[i], tzs[i], sepX[i], sepZ[i], speeds[i], dt);
  }
  return out;
}

function stepUnitInto(out: Float32Array, off: i32, x: f32, z: f32, tx: f32, tz: f32, sepX: f32, sepZ: f32, speed: f32, dt: f32): void {
  let dx = tx - x;
  let dz = tz - z;
  let dist = Mathf.sqrt(dx * dx + dz * dz);
  if (dist < 0.0001) {
    dx = 0;
    dz = 0;
  } else {
    dx /= dist;
    dz /= dist;
  }
  // If already trapped inside a blocked tile (e.g. retracted tether bridge or crowding),
  // step directly toward the walkable target instead of freezing forever.
  if (!walkable(x, z)) {
    let ex = dx;
    let ez = dz;
    if (dist < 0.0001) {
      out[off] = x;
      out[off + 1] = z;
      out[off + 2] = 0;
      out[off + 3] = 1;
      return;
    }
    const nx = x + ex * speed * dt;
    const nz = z + ez * speed * dt;
    out[off] = nx;
    out[off + 1] = nz;
    out[off + 2] = f32(Math.atan2(ex, ez));
    out[off + 3] = 0;
    return;
  }
  // Cap separation force and taper near the waypoint so crowded squads never shove
  // units backward into walls or bounce infinitely around a waypoint.
  let sX = sepX;
  let sZ = sepZ;
  const sLen = Mathf.sqrt(sX * sX + sZ * sZ);
  if (sLen > 1.25) {
    const sc: f32 = 1.25 / sLen;
    sX *= sc;
    sZ *= sc;
  }
  const taper: f32 = dist < 0.75 ? dist / 0.75 : 1.0;
  let vx = dx + sX * (1.1 * taper);
  let vz = dz + sZ * (1.1 * taper);
  let vl = Mathf.sqrt(vx * vx + vz * vz);
  if (vl < 0.0001) vl = 1;
  vx = (vx / vl) * speed;
  vz = (vz / vl) * speed;
  let nx = x + vx * dt;
  let nz = z + vz * dt;
  if (!walkable(nx, nz)) {
    if (walkable(nx, z)) nz = z;
    else if (walkable(x, nz)) nx = x;
    else {
      out[off] = x;
      out[off + 1] = z;
      out[off + 2] = f32(Math.atan2(vx, vz));
      out[off + 3] = 1;
      return;
    }
  }
  const moved = Mathf.sqrt((nx - x) * (nx - x) + (nz - z) * (nz - z));
  out[off] = nx;
  out[off + 1] = nz;
  out[off + 2] = f32(Math.atan2(vx, vz));
  out[off + 3] = moved < speed * dt * 0.2 ? 1 : 0;
}

function walkable(px: f32, pz: f32): bool {
  const cx = i32(Math.floor(px));
  const cz = i32(Math.floor(pz));
  if (fineW > 0 && fineH > 0) {
    if (cx < 0 || cz < 0 || cx >= fineW || cz >= fineH) return false;
    return fineGrid[cz * fineW + cx] == 0;
  }
  if (!inb(cx, cz)) return false;
  return grid[cz * gridW + cx] == 0;
}

/**
 * Windowed 8-way octile A* running directly on the already-uploaded `fineGrid`.
 * Window dimensions must be <= 64x64. Returns packed [x0, z0, x1, z1, ...].
 */
export function findPathWindow(
  sx: i32,
  sz: i32,
  gx: i32,
  gz: i32,
  winX: i32,
  winZ: i32,
  winW: i32,
  winH: i32,
): Int32Array {
  if (fineW <= 0 || fineH <= 0 || winW <= 0 || winH <= 0 || winW * winH > WIN_SIZE) {
    return new Int32Array(0);
  }
  const maxX = winX + winW - 1;
  const maxZ = winZ + winH - 1;
  if (sx < winX || sx > maxX || sz < winZ || sz > maxZ || gx < winX || gx > maxX || gz < winZ || gz > maxZ) {
    return new Int32Array(0);
  }
  if (fineGrid[sz * fineW + sx] != 0 || fineGrid[gz * fineW + gx] != 0) {
    return new Int32Array(0);
  }
  if (sx == gx && sz == gz) {
    const self = new Int32Array(2);
    self[0] = sx;
    self[1] = sz;
    return self;
  }

  const size = winW * winH;
  for (let i = 0; i < size; i++) {
    wGScore[i] = 0x7fffffff;
    wCame[i] = -1;
    wClosed[i] = 0;
  }

  const lsx = sx - winX;
  const lsz = sz - winZ;
  const lgx = gx - winX;
  const lgz = gz - winZ;
  const startI = lsz * winW + lsx;
  const goalI = lgz * winW + lgx;
  wGScore[startI] = 0;
  wHeapI[0] = startI;
  wHeapF[0] = heuristic(lsx, lsz, lgx, lgz);
  let count: i32 = 1;
  let expansions: i32 = 0;
  const limit = size * 3;
  const heapCap = wHeapI.length;

  while (count > 0 && expansions < limit) {
    const curI = pop(wHeapI, wHeapF, count);
    count--;
    if (wClosed[curI] != 0) continue;
    wClosed[curI] = 1;
    if (curI == goalI) break;
    expansions++;
    const curG = wGScore[curI];
    const lx = curI % winW;
    const lz = curI / winW;
    const wx = lx + winX;
    const wz = lz + winZ;
    for (let d: i32 = 0; d < 8; d++) {
      const dx = dirX(d);
      const dz = dirZ(d);
      const nlx = lx + dx;
      const nlz = lz + dz;
      if (nlx < 0 || nlz < 0 || nlx >= winW || nlz >= winH) continue;
      const nwx = wx + dx;
      const nwz = wz + dz;
      if (fineGrid[nwz * fineW + nwx] != 0) continue;
      if (dx != 0 && dz != 0) {
        if (fineGrid[wz * fineW + nwx] != 0 || fineGrid[nwz * fineW + wx] != 0) continue;
      }
      const ni = nlz * winW + nlx;
      const ng = curG + dirCost(d);
      if (ng < wGScore[ni] && count < heapCap) {
        wGScore[ni] = ng;
        wCame[ni] = curI;
        wHeapI[count] = ni;
        wHeapF[count] = ng + heuristic(nlx, nlz, lgx, lgz);
        count++;
        siftUp(wHeapI, wHeapF, count, count - 1);
      }
    }
  }

  if (wGScore[goalI] == 0x7fffffff) return new Int32Array(0);
  let n: i32 = 0;
  let cursor: i32 = goalI;
  let guard: i32 = 0;
  while (cursor != -1 && guard < size + 2) {
    guard++;
    wRev[n++] = cursor;
    if (cursor == startI) break;
    cursor = wCame[cursor];
  }
  const out = new Int32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const cell = wRev[n - 1 - i];
    out[i * 2] = (cell % winW) + winX;
    out[i * 2 + 1] = cell / winW + winZ;
  }
  return out;
}

/**
 * O(N) spatial-hash nearest opposite-owner unit query over scratch buffers.
 * Reads uX, uZ, uOwner, uSight; writes closest enemy index (or -1) into uNearOut.
 */
export function nearestEnemyScratch(count: i32, mapW: f32, mapH: f32): i32 {
  const n = count < SCRATCH_CAP ? count : SCRATCH_CAP;
  if (n <= 0) return 0;
  const maxSpan = mapW > mapH ? mapW : mapH;
  const rawCell = maxSpan / f32(SH_DIM);
  const cellSize: f32 = rawCell > 1.0 ? rawCell : 1.0;
  const invCell: f32 = 1.0 / cellSize;

  for (let i = 0; i < 2 * SH_CELLS; i++) shHead[i] = -1;

  for (let i = 0; i < n; i++) {
    let gx = i32(Math.floor(uX[i] * invCell));
    let gz = i32(Math.floor(uZ[i] * invCell));
    if (gx < 0) gx = 0;
    else if (gx >= SH_DIM) gx = SH_DIM - 1;
    if (gz < 0) gz = 0;
    else if (gz >= SH_DIM) gz = SH_DIM - 1;
    const owner = uOwner[i] != 0 ? 1 : 0;
    const bucket = owner * SH_CELLS + gz * SH_DIM + gx;
    shNext[i] = shHead[bucket];
    shHead[bucket] = i;
  }

  for (let i = 0; i < n; i++) {
    const x = uX[i];
    const z = uZ[i];
    const rad = uSight[i];
    const enemyOwner = uOwner[i] != 0 ? 0 : 1;
    const baseOff = enemyOwner * SH_CELLS;
    let minX = i32(Math.floor((x - rad) * invCell));
    let maxX = i32(Math.floor((x + rad) * invCell));
    let minZ = i32(Math.floor((z - rad) * invCell));
    let maxZ = i32(Math.floor((z + rad) * invCell));
    if (minX < 0) minX = 0;
    if (maxX >= SH_DIM) maxX = SH_DIM - 1;
    if (minZ < 0) minZ = 0;
    if (maxZ >= SH_DIM) maxZ = SH_DIM - 1;

    let best: i32 = -1;
    let bestD2: f32 = rad * rad;
    for (let gz = minZ; gz <= maxZ; gz++) {
      const row = baseOff + gz * SH_DIM;
      for (let gx = minX; gx <= maxX; gx++) {
        let j = shHead[row + gx];
        while (j != -1) {
          const dx = uX[j] - x;
          const dz = uZ[j] - z;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD2) {
            bestD2 = d2;
            best = j;
          }
          j = shNext[j];
        }
      }
    }
    uNearOut[i] = best;
  }
  return n;
}
