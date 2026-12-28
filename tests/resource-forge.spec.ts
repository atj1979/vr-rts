import * as THREE from 'three';
import { buildShardglassB } from '../src/assets/shardglass_b/build.ts';
import { buildFluxwellB } from '../src/assets/fluxwell_b/build.ts';
import { buildSunstoneB } from '../src/assets/sunstone_b/build.ts';
import { buildPrismheartB } from '../src/assets/prismheart_b/build.ts';
import { buildVoidgeodeB } from '../src/assets/voidgeode_b/build.ts';
import { buildSuncoreB } from '../src/assets/suncore_b/build.ts';
import { getCoreNodeLayers, structureTemplate } from '../src/assets/placeholders.ts';
import { getForgedResourceStats } from '../src/assets/resource-forge-bridge.ts';
import type { ForgeResourceOptions, ForgeResourceRig } from '../src/assets/resource-forge-kit.ts';

let failed = 0;
function check(cond: boolean, message: string): void {
  if (!cond) {
    failed++;
    console.error(`FAIL: ${message}`);
  }
}

function assertFiniteMatrix(obj: THREE.Object3D, label: string): void {
  obj.updateMatrixWorld(true);
  obj.traverse((o) => {
    for (const v of o.matrixWorld.elements) {
      if (!Number.isFinite(v)) {
        check(false, `${label}: non-finite matrix element on ${o.name || o.type}`);
        return;
      }
    }
  });
}

function hasTransmission(root: THREE.Object3D): boolean {
  let found = false;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      if ((mat as THREE.MeshPhysicalMaterial).transmission > 0) found = true;
    }
  });
  return found;
}

const RESOURCES: {
  id: string;
  build: (opts?: ForgeResourceOptions) => ForgeResourceRig;
  expectSpin?: boolean;
  expectBob?: boolean;
}[] = [
  { id: 'shardglass_b', build: buildShardglassB },
  { id: 'fluxwell_b', build: buildFluxwellB, expectBob: true },
  { id: 'sunstone_b', build: buildSunstoneB },
  { id: 'prismheart_b', build: buildPrismheartB, expectSpin: true, expectBob: true },
  { id: 'voidgeode_b', build: buildVoidgeodeB, expectSpin: true },
  { id: 'suncore_b', build: buildSuncoreB, expectSpin: true, expectBob: true },
];

for (const entry of RESOURCES) {
  for (const style of ['realistic', 'illustrated'] as const) {
    const rig = entry.build({ style });
    check(rig.id === entry.id, `${entry.id}/${style}: id matches`);
    check(rig.style === style, `${entry.id}/${style}: style matches`);
    check(!hasTransmission(rig.root), `${entry.id}/${style}: zero MeshPhysicalMaterial.transmission`);

    rig.update(0);
    rig.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rig.root);
    const size = new THREE.Vector3();
    box.getSize(size);
    // Measure true horizontal vertex radius (rotated octagonal AABBs overestimate corners by sqrt(2))
    let maxHorizR = 0;
    const _v = new THREE.Vector3();
    rig.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      const pos = m.geometry.getAttribute('position');
      if (!pos) return;
      for (let i = 0; i < pos.count; i++) {
        _v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        const r = Math.hypot(_v.x, _v.z);
        if (r > maxHorizR) maxHorizR = r;
      }
    });

    check(Number.isFinite(box.min.y) && Math.abs(box.min.y) < 0.08, `${entry.id}/${style}: grounded at y≈0 (got ${box.min.y.toFixed(4)})`);
    check(maxHorizR <= 1.05, `${entry.id}/${style}: footprint radius <= 1.05m (got ${maxHorizR.toFixed(3)})`);
    check(size.y >= 0.85 && size.y <= 1.75, `${entry.id}/${style}: height in [0.85, 1.75] (got ${size.y.toFixed(3)})`);

    // Motion checks
    const spinStart = rig.parts.animSpinners.map((o) => o.rotation.y);
    const bobStart = rig.parts.animBobbers.map((o) => o.position.y);
    if (entry.expectSpin) check(rig.parts.animSpinners.length > 0, `${entry.id}/${style}: has animSpinners`);
    if (entry.expectBob) check(rig.parts.animBobbers.length > 0, `${entry.id}/${style}: has animBobbers`);

    let spinMoved = false;
    let bobMoved = false;
    for (const t of [0.5, 0.75, 1.7, 3.2]) {
      rig.update(t);
      assertFiniteMatrix(rig.root, `${entry.id}/${style}@t=${t}`);
      if (rig.parts.animSpinners.some((o, i) => Math.abs(o.rotation.y - spinStart[i]!) > 0.05)) spinMoved = true;
      if (rig.parts.animBobbers.some((o, i) => Math.abs(o.position.y - bobStart[i]!) > 0.005)) bobMoved = true;
    }
    if (entry.expectSpin) check(spinMoved, `${entry.id}/${style}: spinner rotates over time`);
    if (entry.expectBob) check(bobMoved, `${entry.id}/${style}: bobber translates over time`);

    // Depletion states
    for (const frac of [1.0, 0.5, 0.15]) {
      rig.setDepletion(frac);
      rig.update(0.7);
      assertFiniteMatrix(rig.root, `${entry.id}/${style}@dep=${frac}`);
    }
    rig.dispose();
  }
}

// GPU-instanced core vein bridge checks
for (const kind of ['shard', 'flux', 'cinder'] as const) {
  const layers = getCoreNodeLayers(kind);
  check(layers.length >= 1 && layers.length <= 4, `core ${kind}: layer count in [1, 4] (got ${layers.length})`);
  let tris = 0;
  for (let i = 0; i < layers.length; i++) {
    const l = layers[i]!;
    check(!!l.geometry.getAttribute('position'), `core ${kind}[${i}]: has position`);
    check(!!l.geometry.getAttribute('normal'), `core ${kind}[${i}]: has normal`);
    check(!!l.geometry.getAttribute('uv'), `core ${kind}[${i}]: has uv`);
    check((l.material as THREE.MeshPhysicalMaterial).transmission === undefined || (l.material as THREE.MeshPhysicalMaterial).transmission === 0, `core ${kind}[${i}]: no transmission`);
    tris += l.geometry.index ? l.geometry.index.count / 3 : l.geometry.getAttribute('position').count / 3;
  }
  check(tris > 120 && tris <= 2200, `core ${kind}: tabletop triangles in (120, 2200] (got ${Math.round(tris)})`);
}

// structureTemplate checks for all 6 resources (including relic draw calls & spin/bob tags)
const team = new THREE.Color('#4db2ff');
for (const id of ['shardglass', 'fluxwell', 'sunstone', 'prismheart', 'voidgeode', 'suncore'] as const) {
  const group = structureTemplate(id, team);
  check(!!group.getObjectByName('selection_ring'), `structureTemplate(${id}): has selection_ring`);
  check(!!group.getObjectByName('carry'), `structureTemplate(${id}): has carry`);
  check(!!group.getObjectByName('muzzle'), `structureTemplate(${id}): has muzzle`);
  check(!hasTransmission(group), `structureTemplate(${id}): no transmission`);
  let meshes = 0;
  let spins = 0;
  let bobs = 0;
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes++;
    if (typeof o.userData?.spin === 'number') spins++;
    if (o.userData?.bob) bobs++;
  });
  if (id === 'prismheart' || id === 'voidgeode' || id === 'suncore') {
    check(meshes >= 2 && meshes <= 6, `relic ${id}: draw calls in [2, 6] (got ${meshes})`);
    check(spins >= 1, `relic ${id}: has userData.spin`);
    if (id === 'prismheart' || id === 'suncore') check(bobs >= 1, `relic ${id}: has userData.bob`);
  }
}

const stats = getForgedResourceStats();
console.log(
  `resource-forge.spec: ${stats.map((s) => `${s.kind}=${s.layers}dc/${s.triangles}t`).join(', ')}`,
);

if (failed > 0) {
  console.error(`resource-forge.spec: ${failed} check(s) failed`);
  process.exit(1);
}
console.log('resource-forge.spec: all checks passed');
