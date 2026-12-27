import {
  findPathCells,
  flowField as flowFieldJs,
  integrate as integrateJs,
  separate as separateJs,
  traceFlow as traceFlowJs,
  updateFog as updateFogJs,
} from '../sim/kernels.ts';

/** Numeric navigator used by the match simulation. Wasm when it loads, JS otherwise. */
export interface NativeNavigator {
  readonly backend: 'wasm' | 'js';
  uploadBlocked(blocked: Uint8Array, w: number, h: number): void;
  uploadFineBlocked(blocked: Uint8Array, w: number, h: number): void;
  findPath(sx: number, sz: number, gx: number, gz: number): Int32Array;
  findPathWindow?(sx: number, sz: number, gx: number, gz: number, winX: number, winZ: number, winW: number, winH: number): Int32Array;
  nearestEnemies?(xs: Float32Array, zs: Float32Array, owners: Int32Array, radii: Float32Array, mapW: number, mapH: number): Int32Array;
  flowField(gx: number, gz: number): Uint8Array;
  traceFlow(dirs: Uint8Array, sx: number, sz: number): Int32Array;
  updateFog(fog: Uint8Array, w: number, h: number, cx: Int32Array, cz: Int32Array, radii: Float32Array): Uint8Array;
  separate(xs: Float32Array, zs: Float32Array, radii: Float32Array): Float32Array;
  integrate(
    xs: Float32Array,
    zs: Float32Array,
    txs: Float32Array,
    tzs: Float32Array,
    sepX: Float32Array,
    sepZ: Float32Array,
    speeds: Float32Array,
    dt: number,
  ): Float32Array;
}

interface WasmExports {
  memory: WebAssembly.Memory;
  SCRATCH_CAP: { value: number } | number;
  getScratchPtr(slot: number): number;
  separateScratch(count: number): number;
  integrateScratch(count: number, dt: number): number;
  nearestEnemyScratch(count: number, mapW: number, mapH: number): number;
  uploadBlocked(blocked: Uint8Array, w: number, h: number): void;
  uploadFineBlocked(blocked: Uint8Array, w: number, h: number): void;
  findPath(sx: number, sz: number, gx: number, gz: number): Int32Array;
  findPathWindow(sx: number, sz: number, gx: number, gz: number, winX: number, winZ: number, winW: number, winH: number): Int32Array;
  flowField(gx: number, gz: number): Uint8Array;
  traceFlow(dirs: Uint8Array, sx: number, sz: number): Int32Array;
  updateFog(fog: Uint8Array, w: number, h: number, cx: Int32Array, cz: Int32Array, radii: Float32Array): Uint8Array;
  separate(xs: Float32Array, zs: Float32Array, radii: Float32Array): Float32Array;
  integrate(
    xs: Float32Array,
    zs: Float32Array,
    txs: Float32Array,
    tzs: Float32Array,
    sepX: Float32Array,
    sepZ: Float32Array,
    speeds: Float32Array,
    dt: number,
  ): Float32Array;
}

class JsNavigator implements NativeNavigator {
  readonly backend = 'js' as const;
  private blocked: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
  private w = 0;
  private h = 0;
  private fineBlocked: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
  private fineW = 0;
  private fineH = 0;

  uploadBlocked(blocked: Uint8Array, w: number, h: number): void {
    this.blocked = blocked;
    this.w = w;
    this.h = h;
    this.fineW = 0;
    this.fineH = 0;
  }

  uploadFineBlocked(blocked: Uint8Array, w: number, h: number): void {
    this.fineBlocked = blocked;
    this.fineW = w;
    this.fineH = h;
  }

  findPath(sx: number, sz: number, gx: number, gz: number): Int32Array {
    return findPathCells(this.blocked, this.w, this.h, sx, sz, gx, gz);
  }

  flowField(gx: number, gz: number): Uint8Array {
    return flowFieldJs(this.blocked, this.w, this.h, gx, gz);
  }

  traceFlow(dirs: Uint8Array, sx: number, sz: number): Int32Array {
    return traceFlowJs(dirs, this.w, this.h, sx, sz);
  }

  updateFog(fog: Uint8Array, w: number, h: number, cx: Int32Array, cz: Int32Array, radii: Float32Array): Uint8Array {
    return updateFogJs(fog, w, h, cx, cz, radii);
  }

  nearestEnemies(
    xs: Float32Array,
    zs: Float32Array,
    owners: Int32Array,
    radii: Float32Array,
    _mapW: number,
    _mapH: number,
  ): Int32Array {
    const n = xs.length;
    const out = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      let best = -1;
      let bestD2 = radii[i] * radii[i];
      const own = owners[i];
      const x = xs[i];
      const z = zs[i];
      for (let j = 0; j < n; j++) {
        if (owners[j] === own) continue;
        const dx = xs[j] - x;
        const dz = zs[j] - z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = j;
        }
      }
      out[i] = best;
    }
    return out;
  }

  separate(xs: Float32Array, zs: Float32Array, radii: Float32Array): Float32Array {
    return separateJs(xs, zs, radii);
  }

  integrate(
    xs: Float32Array,
    zs: Float32Array,
    txs: Float32Array,
    tzs: Float32Array,
    sepX: Float32Array,
    sepZ: Float32Array,
    speeds: Float32Array,
    dt: number,
  ): Float32Array {
    if (this.fineW > 0 && this.fineH > 0) {
      return integrateJs(this.fineBlocked, this.fineW, this.fineH, xs, zs, txs, tzs, sepX, sepZ, speeds, dt);
    }
    return integrateJs(this.blocked, this.w, this.h, xs, zs, txs, tzs, sepX, sepZ, speeds, dt);
  }
}

class WasmNavigator implements NativeNavigator {
  readonly backend = 'wasm' as const;
  private readonly wasm: WasmExports;
  private readonly cap: number;
  private readonly ptrs: number[];
  constructor(wasm: WasmExports) {
    this.wasm = wasm;
    const rawCap = typeof wasm.SCRATCH_CAP === 'number' ? wasm.SCRATCH_CAP : wasm.SCRATCH_CAP?.value ?? 512;
    this.cap = rawCap;
    this.ptrs = [];
    for (let i = 0; i < 12; i++) this.ptrs.push(wasm.getScratchPtr(i) >>> 0);
  }

  private view(slot: number, len: number): Float32Array {
    return new Float32Array(this.wasm.memory.buffer, this.ptrs[slot], len);
  }

  private i32View(slot: number, len: number): Int32Array {
    return new Int32Array(this.wasm.memory.buffer, this.ptrs[slot], len);
  }

  uploadBlocked(blocked: Uint8Array, w: number, h: number): void {
    this.wasm.uploadBlocked(blocked, w, h);
  }

  uploadFineBlocked(blocked: Uint8Array, w: number, h: number): void {
    this.wasm.uploadFineBlocked(blocked, w, h);
  }

  findPath(sx: number, sz: number, gx: number, gz: number): Int32Array {
    return this.wasm.findPath(sx, sz, gx, gz);
  }

  findPathWindow(sx: number, sz: number, gx: number, gz: number, winX: number, winZ: number, winW: number, winH: number): Int32Array {
    return this.wasm.findPathWindow(sx, sz, gx, gz, winX, winZ, winW, winH);
  }

  nearestEnemies(
    xs: Float32Array,
    zs: Float32Array,
    owners: Int32Array,
    radii: Float32Array,
    mapW: number,
    mapH: number,
  ): Int32Array {
    const n = xs.length;
    if (n <= this.cap) {
      this.view(0, n).set(xs);
      this.view(1, n).set(zs);
      this.i32View(9, n).set(owners);
      this.view(10, n).set(radii);
      const outLen = this.wasm.nearestEnemyScratch(n, mapW, mapH);
      return this.i32View(11, outLen);
    }
    const out = new Int32Array(n);
    out.fill(-1);
    return out;
  }

  flowField(gx: number, gz: number): Uint8Array {
    return this.wasm.flowField(gx, gz);
  }

  traceFlow(dirs: Uint8Array, sx: number, sz: number): Int32Array {
    return this.wasm.traceFlow(dirs, sx, sz);
  }

  updateFog(fog: Uint8Array, w: number, h: number, cx: Int32Array, cz: Int32Array, radii: Float32Array): Uint8Array {
    return this.wasm.updateFog(fog, w, h, cx, cz, radii);
  }

  separate(xs: Float32Array, zs: Float32Array, radii: Float32Array): Float32Array {
    const n = xs.length;
    if (n <= this.cap) {
      this.view(0, n).set(xs);
      this.view(1, n).set(zs);
      this.view(2, n).set(radii);
      const outLen = this.wasm.separateScratch(n);
      return this.view(8, outLen);
    }
    return this.wasm.separate(xs, zs, radii);
  }

  integrate(
    xs: Float32Array,
    zs: Float32Array,
    txs: Float32Array,
    tzs: Float32Array,
    sepX: Float32Array,
    sepZ: Float32Array,
    speeds: Float32Array,
    dt: number,
  ): Float32Array {
    const n = xs.length;
    if (n <= this.cap) {
      this.view(0, n).set(xs);
      this.view(1, n).set(zs);
      this.view(3, n).set(txs);
      this.view(4, n).set(tzs);
      this.view(5, n).set(sepX);
      this.view(6, n).set(sepZ);
      this.view(7, n).set(speeds);
      const outLen = this.wasm.integrateScratch(n, dt);
      return this.view(8, outLen);
    }
    return this.wasm.integrate(xs, zs, txs, tzs, sepX, sepZ, speeds, dt);
  }
}

let impl: NativeNavigator = new JsNavigator();
let generation = 0;

export function getNative(): NativeNavigator {
  return impl;
}

export function nativeGeneration(): number {
  return generation;
}

export function useJsBackend(): void {
  impl = new JsNavigator();
  generation++;
}

/** Compile and bind the AssemblyScript module. On any failure the JS navigator stays active. */
export async function loadNative(): Promise<'wasm' | 'js'> {
  try {
    const url = new URL('./pkg/nav.wasm', import.meta.url);
    const bytes = await readWasm(url);
    const module = await WebAssembly.compile(bytes);
    const bindings = (await import('./pkg/nav.js')) as {
      instantiate(module: WebAssembly.Module, imports: { env: unknown }): Promise<WasmExports>;
    };
    const wasm = await bindings.instantiate(module, { env: {} });
    impl = new WasmNavigator(wasm);
    generation++;
    return 'wasm';
  } catch (err) {
    console.warn('Glassreach Wasm navigator failed to load; using the JavaScript fallback.', err);
    impl = new JsNavigator();
    generation++;
    return 'js';
  }
}

async function readWasm(url: URL): Promise<ArrayBuffer> {
  if (typeof window === 'undefined') {
    const fs = await import(/* @vite-ignore */ 'node:fs/promises');
    const buf = await fs.readFile(url);
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Wasm fetch failed (${res.status})`);
  return res.arrayBuffer();
}
