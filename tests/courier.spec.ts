import * as THREE from 'three';
import {
  APPROVED_ARMORY_VERSION,
  APPROVED_BASTION_VERSION,
  APPROVED_COURIER_VERSION,
  APPROVED_DART_VERSION,
  APPROVED_FOUNDRY_VERSION,
  APPROVED_PRISM_VERSION,
  APPROVED_RAMPART_VERSION,
  APPROVED_SPIRE_VERSION,
  APPROVED_WARDEN_VERSION,
  APPROVED_SKYDRONE_VERSION,
  APPROVED_WAYSTATION_VERSION,
} from '../src/assets/approved.ts';
import { ARMORY_VERSIONS, buildArmory } from '../src/assets/armory/build.ts';
import { BASTION_VERSIONS, buildBastion } from '../src/assets/bastion/build.ts';
import { COURIER_VERSIONS, buildCourier, poseCourier } from '../src/assets/courier/build.ts';
import { DART_VERSIONS, buildDart } from '../src/assets/dart/build.ts';
import { FOUNDRY_VERSIONS, buildFoundry } from '../src/assets/foundry/build.ts';
import { PRISM_VERSIONS, buildPrism } from '../src/assets/prism/build.ts';
import { RAMPART_VERSIONS, buildRampart } from '../src/assets/rampart/build.ts';
import { SPIRE_VERSIONS, buildSpire } from '../src/assets/spire/build.ts';
import { WARDEN_VERSIONS, buildWarden } from '../src/assets/warden/build.ts';
import { SKYDRONE_VERSIONS, buildSkydrone } from '../src/assets/skydrone/build.ts';
import { WAYSTATION_VERSIONS, buildWaystation } from '../src/assets/waystation/build.ts';
import {
  APPROVED_BEETLE_VERSION,
  APPROVED_BLOOM_VERSION,
  APPROVED_DORMANT_WARDEN_VERSION,
  BEETLE_VERSIONS,
  BLOOM_VERSIONS,
  DORMANT_WARDEN_VERSIONS,
  buildBeetle,
  buildBloom,
  buildDormantWarden,
} from '../src/assets/flora/build.ts';
import { poseModel, type BuiltModel } from '../src/assets/rigkit.ts';
import { assembleStructure, crystalSpire, kilnSlit, pillarRing, steppedPlinth } from '../src/assets/structkit.ts';
import { ATTACHMENTS } from '../src/sim/defs.ts';
import { auditModel } from '../tools/iterate-assets.ts';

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

    let maxHipSwing = 0;
    for (const sampleT of [0, 0.18, 0.36]) {
      poseModel(model, 'walk', sampleT);
      const hip = model.root.getObjectByName('hipL') as THREE.Bone;
      maxHipSwing = Math.max(maxHipSwing, Math.abs(hip.rotation.x));
    }
    check(maxHipSwing > 0.12, `${kind} ${version} walk swings a leg`);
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

// Structure kit & headless audit contract check
const sampleStruct = assembleStructure({
  id: 'foundry',
  version: 'v1',
  lod0Parts: [
    ...steppedPlinth(2.6, 2.6, 2, 0.2).map((geo) => ({ geo, team: false })),
    ...pillarRing(4, 1.0, 0.12, 0.16, 0.9, 0.4).map((geo) => ({ geo, team: false })),
    { geo: crystalSpire(0.32, 1.2, 6, 0, 0.4, 0), team: true },
    { geo: kilnSlit(0.6, 0.25, 0.12, 0, 0.5, 1.15), team: true },
  ],
  lod1Parts: [
    ...steppedPlinth(2.5, 2.5, 1, 0.35).map((geo) => ({ geo, team: false })),
    { geo: crystalSpire(0.32, 1.15, 5, 0, 0.35, 0), team: true },
  ],
  attachments: ATTACHMENTS.foundry,
  footprint: [3, 3],
});
const structAudit = auditModel(sampleStruct);
check(structAudit.passed, `structkit sample passes headless audit (${structAudit.issues.join(', ')})`);
check(sampleStruct.stats.drawCalls.lod0 === 2 && sampleStruct.stats.drawCalls.lod1 === 2, 'structkit merges to 2 draw calls per LOD');

for (const [id, versions, approved, build, fp, expectedCount] of [
  ['foundry', FOUNDRY_VERSIONS, APPROVED_FOUNDRY_VERSION, buildFoundry, 3, 8],
  ['armory', ARMORY_VERSIONS, APPROVED_ARMORY_VERSION, buildArmory, 3, 8],
  ['waystation', WAYSTATION_VERSIONS, APPROVED_WAYSTATION_VERSION, buildWaystation, 2, 8],
  ['spire', SPIRE_VERSIONS, APPROVED_SPIRE_VERSION, buildSpire, 2, 8],
  ['bloom', BLOOM_VERSIONS, APPROVED_BLOOM_VERSION, buildBloom, 1, 3],
  ['beetle', BEETLE_VERSIONS, APPROVED_BEETLE_VERSION, buildBeetle, 1, 3],
  ['dormant-warden', DORMANT_WARDEN_VERSIONS, APPROVED_DORMANT_WARDEN_VERSION, buildDormantWarden, 1, 3],
] as const) {
  check(versions.length === expectedCount && versions.includes(approved as never), `${id} has ${expectedCount} versions including approved ${approved}`);
  const triCounts: number[] = [];
  for (const version of versions) {
    const model = build(version);
    const audit = auditModel(model);
    check(audit.passed, `${id}@${version} passes headless audit (${audit.issues.join(', ')})`);
    check(model.footprint[0] === fp && model.footprint[1] === fp, `${id}@${version} footprint ${fp}x${fp}`);
    check(model.stats.drawCalls.lod0 <= 2 && model.stats.drawCalls.lod1 <= 2, `${id}@${version} <= 2 draw calls`);
    triCounts.push(model.stats.triangles.lod0);
  }
  if (fp === 1) {
    check(triCounts[0] < triCounts[1] && triCounts[1] < triCounts[2], `${id} grows in detail across v1 -> v2 -> v3 (${triCounts.join(' -> ')})`);
  }
}

for (const [id, versions, approved, build] of [
  ['prism', PRISM_VERSIONS, APPROVED_PRISM_VERSION, buildPrism],
  ['bastion', BASTION_VERSIONS, APPROVED_BASTION_VERSION, buildBastion],
  ['warden', WARDEN_VERSIONS, APPROVED_WARDEN_VERSION, buildWarden],
] as const) {
  check(versions.length === 5 && versions.includes(approved), `${id} has 5 versions including approved ${approved}`);
  for (const version of versions) {
    const model = build(version);
    const audit = auditModel(model);
    check(audit.passed, `${id}@${version} passes headless audit (${audit.issues.join(', ')})`);
    for (const clipName of ['idle', 'walk', 'run', 'attack', 'death', 'build', 'gather', 'work']) {
      check(model.clips.some((c) => c.name === clipName), `${id}@${version} clip ${clipName}`);
    }
    const hull = model.root.getObjectByName(`${id}_lod0`)?.children[0] as THREE.SkinnedMesh;
    model.root.updateMatrixWorld(true);
    const pos = hull.geometry.getAttribute('position');
    const raw = new THREE.Vector3();
    const skinned = new THREE.Vector3();
    let drift = 0;
    for (let i = 0; i < pos.count; i += 17) {
      raw.fromBufferAttribute(pos, i);
      hull.getVertexPosition(i, skinned);
      drift = Math.max(drift, raw.distanceTo(skinned));
    }
    check(drift < 0.001, `${id}@${version} rest pose is bound (${drift.toFixed(4)})`);
    poseModel(model, 'attack', 0.35);
  }
}

check(SKYDRONE_VERSIONS.includes(APPROVED_SKYDRONE_VERSION), `skydrone includes approved ${APPROVED_SKYDRONE_VERSION}`);
for (const version of SKYDRONE_VERSIONS) {
  const model = buildSkydrone(version);
  const audit = auditModel(model);
  check(audit.passed, `skydrone@${version} passes headless audit (${audit.issues.join(', ')})`);
  for (const clipName of ['idle', 'walk', 'run', 'attack', 'death', 'build', 'gather', 'work']) {
    check(model.clips.some((c) => c.name === clipName), `skydrone@${version} clip ${clipName}`);
  }
  const hull = model.root.getObjectByName('skydrone_lod0')?.children[0] as THREE.SkinnedMesh;
  model.root.updateMatrixWorld(true);
  const pos = hull.geometry.getAttribute('position');
  const raw = new THREE.Vector3();
  const skinned = new THREE.Vector3();
  let drift = 0;
  for (let i = 0; i < pos.count; i += 17) {
    raw.fromBufferAttribute(pos, i);
    hull.getVertexPosition(i, skinned);
    drift = Math.max(drift, raw.distanceTo(skinned));
  }
  check(drift < 0.001, `skydrone@${version} rest pose is bound (${drift.toFixed(4)})`);
  poseModel(model, 'attack', 0.25);
}

if (failed) {
  console.error(`${failed} unit checks failed`);
  process.exit(1);
}
console.log(
  `unit & building checks passed (courier:${COURIER_VERSIONS.length}, dart:${DART_VERSIONS.length}, rampart:${RAMPART_VERSIONS.length}, prism:${PRISM_VERSIONS.length}, bastion:${BASTION_VERSIONS.length}, warden:${WARDEN_VERSIONS.length}, skydrone:${SKYDRONE_VERSIONS.length}, foundry:${FOUNDRY_VERSIONS.length}, armory:${ARMORY_VERSIONS.length}, waystation:${WAYSTATION_VERSIONS.length}, spire:${SPIRE_VERSIONS.length})`,
);
