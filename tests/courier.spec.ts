import * as THREE from 'three';
import { APPROVED_COURIER_VERSION } from '../src/assets/approved.ts';
import { COURIER_VERSIONS, buildCourier, poseCourier } from '../src/assets/courier/build.ts';

let failed = 0;

function check(cond: boolean, message: string): void {
  if (!cond) {
    failed++;
    console.error('FAIL', message);
  }
}

check(COURIER_VERSIONS.includes(APPROVED_COURIER_VERSION), 'approved courier version is buildable');
check(COURIER_VERSIONS.length >= 1 && COURIER_VERSIONS.length <= 5, 'at most five courier iterations');

for (const version of COURIER_VERSIONS) {
  const model = buildCourier(version);
  const { stats } = model;
  check(stats.triangles.lod0 >= 1500 && stats.triangles.lod0 <= 3000, `${version} lod0 triangles ${stats.triangles.lod0}`);
  check(stats.triangles.lod1 >= 400 && stats.triangles.lod1 <= 650, `${version} lod1 triangles ${stats.triangles.lod1}`);
  check(stats.drawCalls.lod0 <= 2 && stats.drawCalls.lod1 <= 2, `${version} draw calls`);
  check(stats.bones <= 30, `${version} bones ${stats.bones}`);
  check(stats.influencesPerVertex <= 4, `${version} influences ${stats.influencesPerVertex}`);
  check(stats.textures.every((tex) => tex.width === 512 && tex.height === 512), `${version} texture size`);
  check(stats.footprint[0] === 1 && stats.footprint[1] === 1, `${version} footprint`);
  for (const name of ['idle', 'walk', 'gather', 'build']) {
    check(model.clips.some((clip) => clip.name === name), `${version} clip ${name}`);
  }
  const gather = model.clips.find((clip) => clip.name === 'gather');
  const track = gather?.tracks.find((item) => item.name === 'load.scale');
  check(!!track && track.values[track.values.length - 3] > track.values[0] + 0.5, `${version} gather reveals the load`);
  const names = new Set<string>();
  model.root.traverse((obj) => names.add(obj.name));
  check(names.has('carry') && names.has('muzzle') && names.has('selection_ring'), `${version} attachment empties`);
  check(names.has('courier_lod0') && names.has('courier_lod1'), `${version} lod nodes`);

  const hull = model.root.getObjectByName('courier_lod0')?.children[0] as THREE.SkinnedMesh;
  model.root.updateMatrixWorld(true);
  const position = hull.geometry.getAttribute('position');
  const raw = new THREE.Vector3();
  const skinned = new THREE.Vector3();
  let drift = 0;
  for (let i = 0; i < position.count; i += 17) {
    raw.fromBufferAttribute(position, i);
    hull.getVertexPosition(i, skinned);
    drift = Math.max(drift, raw.distanceTo(skinned));
  }
  check(drift < 0.001, `${version} rest pose is bound (${drift.toFixed(4)})`);

  poseCourier(model, 'walk', 0.2);
  const hip = model.root.getObjectByName('hipL') as THREE.Bone;
  check(Math.abs(hip.rotation.x) > 0.15, `${version} walk swings a leg`);
  poseCourier(model, 'idle', 0.2);
  const load = model.root.getObjectByName('load') as THREE.Bone;
  check(load.scale.x < 0.05, `${version} idle hides the load`);
}

if (failed) {
  console.error(`${failed} courier checks failed`);
  process.exit(1);
}
console.log(`courier checks passed (${COURIER_VERSIONS.length} version${COURIER_VERSIONS.length === 1 ? '' : 's'})`);
