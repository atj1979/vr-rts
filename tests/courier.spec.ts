import * as THREE from 'three';
import {
  APPROVED_COURIER_VERSION,
  APPROVED_DART_VERSION,
  APPROVED_RAMPART_VERSION,
} from '../src/assets/approved.ts';
import { COURIER_VERSIONS, buildCourier, poseCourier } from '../src/assets/courier/build.ts';
import { DART_VERSIONS, buildDart } from '../src/assets/dart/build.ts';
import { RAMPART_VERSIONS, buildRampart } from '../src/assets/rampart/build.ts';
import { poseModel, type BuiltModel } from '../src/assets/rigkit.ts';

let failed = 0;

function check(cond: boolean, message: string): void {
  if (!cond) {
    failed++;
    console.error('FAIL', message);
  }
}

function checkUnit(
  kind: 'courier' | 'dart' | 'rampart',
  versions: readonly string[],
  approved: string,
  build: (version: string) => BuiltModel,
  budgets: { lod0: [number, number]; lod1: [number, number] },
): BuiltModel[] {
  check(versions.includes(approved), `approved ${kind} version ${approved} is buildable`);
  const models: BuiltModel[] = [];
  for (const version of versions) {
    const model = build(version);
    models.push(model);
    const { stats } = model;
    check(
      stats.triangles.lod0 >= budgets.lod0[0] && stats.triangles.lod0 <= budgets.lod0[1],
      `${kind} ${version} lod0 triangles ${stats.triangles.lod0}`,
    );
    check(
      stats.triangles.lod1 >= budgets.lod1[0] && stats.triangles.lod1 <= budgets.lod1[1],
      `${kind} ${version} lod1 triangles ${stats.triangles.lod1}`,
    );
    check(stats.drawCalls.lod0 <= 2 && stats.drawCalls.lod1 <= 2, `${kind} ${version} draw calls`);
    check(stats.bones <= 30, `${kind} ${version} bones ${stats.bones}`);
    check(stats.influencesPerVertex <= 4, `${kind} ${version} influences ${stats.influencesPerVertex}`);
    check(stats.textures.every((tex) => tex.width === 512 && tex.height === 512), `${kind} ${version} texture size`);
    check(stats.footprint[0] === 1 && stats.footprint[1] === 1, `${kind} ${version} footprint`);
    for (const name of ['idle', 'walk', 'run', 'attack', 'death', 'build', 'gather', 'work']) {
      check(model.clips.some((clip) => clip.name === name), `${kind} ${version} clip ${name}`);
    }
    const names = new Set<string>();
    model.root.traverse((obj) => names.add(obj.name));
    check(names.has('carry') && names.has('muzzle') && names.has('selection_ring'), `${kind} ${version} attachment empties`);
    check(names.has(`${kind}_lod0`) && names.has(`${kind}_lod1`), `${kind} ${version} lod nodes`);

    const hull = model.root.getObjectByName(`${kind}_lod0`)?.children[0] as THREE.SkinnedMesh;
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
    check(drift < 0.001, `${kind} ${version} rest pose is bound (${drift.toFixed(4)})`);

    poseModel(model, 'walk', 0.2);
    const hip = model.root.getObjectByName('hipL') as THREE.Bone;
    check(Math.abs(hip.rotation.x) > 0.12, `${kind} ${version} walk swings a leg`);
  }
  return models;
}

check(COURIER_VERSIONS.length >= 4 && COURIER_VERSIONS.length <= 9, 'courier versions range 4..9');
const couriers = checkUnit('courier', COURIER_VERSIONS, APPROVED_COURIER_VERSION, buildCourier, {
  lod0: [1500, 3000],
  lod1: [400, 650],
});
for (const model of couriers) {
  const gather = model.clips.find((clip) => clip.name === 'gather');
  const track = gather?.tracks.find((item) => item.name === 'load.scale');
  check(!!track && track.values[track.values.length - 3] > track.values[0] + 0.5, `courier ${model.version} gather reveals the load`);
  poseCourier(model, 'idle', 0.2);
  const load = model.root.getObjectByName('load') as THREE.Bone;
  check(load.scale.x < 0.05, `courier ${model.version} idle hides the load`);
}

check(DART_VERSIONS.length >= 1 && DART_VERSIONS.length <= 5, 'at most five dart iterations');
const darts = checkUnit('dart', DART_VERSIONS, APPROVED_DART_VERSION, buildDart, {
  lod0: [1400, 2800],
  lod1: [380, 650],
});
for (const model of darts) {
  poseModel(model, 'attack', 0.35);
  const coil = model.root.getObjectByName('coil') as THREE.Bone;
  check(coil.scale.x > 1.1, `dart ${model.version} attack charges lance coil`);
}

check(RAMPART_VERSIONS.length >= 1 && RAMPART_VERSIONS.length <= 5, 'at most five rampart iterations');
const ramparts = checkUnit('rampart', RAMPART_VERSIONS, APPROVED_RAMPART_VERSION, buildRampart, {
  lod0: [1600, 3000],
  lod1: [420, 680],
});
for (const model of ramparts) {
  poseModel(model, 'attack', 0.5);
  const shieldR = model.root.getObjectByName('shieldR') as THREE.Bone;
  const chest = model.root.getObjectByName('chest') as THREE.Bone;
  check(Math.abs(shieldR.rotation.y) + Math.abs(chest.rotation.x) > 0.15, `rampart ${model.version} attack drives shield/torso`);
}

if (failed) {
  console.error(`${failed} unit checks failed`);
  process.exit(1);
}
console.log(
  `unit checks passed (courier:${COURIER_VERSIONS.length}, dart:${DART_VERSIONS.length}, rampart:${RAMPART_VERSIONS.length})`,
);
