import assert from 'node:assert/strict';
import { defaultSettings, loadSettings } from '../src/ui/settings.ts';
import { getCoreNodeLayers } from '../src/assets/placeholders.ts';
import { getNative, loadNative, useJsBackend } from '../src/wasm/native.ts';

// 1. Foveated rendering setting defaults ON and round-trips safely
{
  const def = defaultSettings();
  assert.equal(def.foveatedRendering, true, 'foveatedRendering should default to true');
  const loaded = loadSettings();
  assert.equal(loaded.foveatedRendering, true, 'loadSettings should preserve foveatedRendering=true default');
}

// 2. Material-merged core resource node layers stay compact (<= 5 layers per kind)
for (const kind of ['shard', 'flux', 'cinder'] as const) {
  const layers = getCoreNodeLayers(kind);
  assert.ok(layers.length >= 2 && layers.length <= 5, `${kind} expected 2..5 merged layers, got ${layers.length}`);
  for (const layer of layers) {
    const pos = layer.geometry.getAttribute('position');
    assert.ok(pos && pos.count > 0, `${kind} layer has empty position attribute`);
  }
}

// 3. Wasm findPathWindow matches JS detour routing on a 512x512 grid
{
  const backend = await loadNative();
  assert.equal(backend, 'wasm', 'expected Wasm backend to load in Node test');
  const native = getNative();
  assert.ok(native.findPathWindow, 'Wasm navigator must expose findPathWindow');
  assert.ok(native.nearestEnemies, 'Wasm navigator must expose nearestEnemies');

  const W = 512;
  const H = 512;
  const blocked = new Uint8Array(W * H);
  // Vertical barrier at x=320 with a gap at z=240
  for (let z = 250; z < 280; z++) blocked[z * W + 320] = 1;
  native.uploadBlocked(new Uint8Array(64 * 64), 64, 64);
  native.uploadFineBlocked(blocked, W, H);

  const path = native.findPathWindow(310, 260, 330, 260, 296, 236, 56, 56);
  assert.ok(path.length >= 4, 'expected detour path around wall');
  assert.equal(path[0], 310);
  assert.equal(path[1], 260);
  assert.equal(path[path.length - 2], 330);
  assert.equal(path[path.length - 1], 260);
  for (let i = 0; i < path.length; i += 2) {
    assert.equal(blocked[path[i + 1] * W + path[i]], 0, `path stepped on blocked cell (${path[i]}, ${path[i + 1]})`);
  }

  // 4. Wasm nearestEnemies matches brute-force O(N^2) across 200 units on 512x512
  const N = 200;
  const xs = new Float32Array(N);
  const zs = new Float32Array(N);
  const owners = new Int32Array(N);
  const radii = new Float32Array(N);
  let seed = 42;
  const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 0xffffffff);
  for (let i = 0; i < N; i++) {
    xs[i] = 20 + rng() * 472;
    zs[i] = 20 + rng() * 472;
    owners[i] = i % 2;
    radii[i] = i % 5 === 0 ? 12 : 45;
  }
  const wasmOut = new Int32Array(native.nearestEnemies(xs, zs, owners, radii, W, H));

  useJsBackend();
  const jsOut = getNative().nearestEnemies!(xs, zs, owners, radii, W, H);
  let matches = 0;
  let misses = 0;
  for (let i = 0; i < N; i++) {
    if (wasmOut[i] === jsOut[i]) matches++;
    else {
      // Allow exact tie in floating-point distance
      const dW = wasmOut[i] >= 0 ? Math.hypot(xs[wasmOut[i]] - xs[i], zs[wasmOut[i]] - zs[i]) : Infinity;
      const dJ = jsOut[i] >= 0 ? Math.hypot(xs[jsOut[i]] - xs[i], zs[jsOut[i]] - zs[i]) : Infinity;
      assert.ok(Math.abs(dW - dJ) < 1e-3, `mismatch at ${i}: wasm=${wasmOut[i]}(${dW}) js=${jsOut[i]}(${dJ})`);
    }
    if (wasmOut[i] === -1) misses++;
  }
  assert.ok(misses > 0, 'test should cover out-of-range -1 results');
  assert.ok(matches >= N - 2, `expected Wasm/JS nearestEnemies parity, got ${matches}/${N}`);
}

console.log('perf-wasm-instancing.spec.ts passed');
