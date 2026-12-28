import * as THREE from 'three';
import {
  APPROVED_ARMORY_VERSION,
  APPROVED_FOUNDRY_VERSION,
  APPROVED_SPIRE_VERSION,
  APPROVED_UNIT_VERSION,
  APPROVED_WAYSTATION_VERSION,
  type RiggedUnitKind,
} from '../src/assets/approved.ts';
import { ARMORY_VERSIONS, buildArmory } from '../src/assets/armory/build.ts';
import { FOUNDRY_VERSIONS, buildFoundry } from '../src/assets/foundry/build.ts';
import { SPIRE_VERSIONS, buildSpire } from '../src/assets/spire/build.ts';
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
import { UNIT_RIGS } from '../src/assets/catalog.ts';
import { DEATH_CLIP_NAMES, poseModel } from '../src/assets/rigkit.ts';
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

const ALL_UNITS: readonly RiggedUnitKind[] = ['courier', 'dart', 'rampart', 'prism', 'bastion', 'warden', 'skydrone'];
for (const kind of ALL_UNITS) {
  const approved = APPROVED_UNIT_VERSION[kind];
  const spec = UNIT_RIGS[kind];
  check(spec.versions.includes(approved), `approved ${kind} version ${approved} is buildable`);
  const model = spec.build(approved);
  const audit = auditModel(model);
  check(audit.passed, `${kind}@${approved} passes headless audit (${audit.issues.join(', ')})`);
  check(model.stats.footprint[0] === 1 && model.stats.footprint[1] === 1, `${kind} footprint 1x1`);
  for (const name of ['idle', 'walk', 'run', 'attack', 'build', 'gather', 'work', ...DEATH_CLIP_NAMES]) {
    check(model.clips.some((clip) => clip.name === name), `${kind}@${approved} clip ${name}`);
  }
  const names = new Set<string>();
  model.root.traverse((obj) => names.add(obj.name));
  check(names.has('carry') && names.has('muzzle') && names.has('selection_ring'), `${kind}@${approved} attachment empties`);
  check(names.has(`${kind}_lod0`) && names.has(`${kind}_lod1`), `${kind}@${approved} lod nodes`);

  const lod0 = model.root.getObjectByName(`${kind}_lod0`)!;
  model.root.updateMatrixWorld(true);
  const raw = new THREE.Vector3();
  const skinned = new THREE.Vector3();
  let drift = 0;
  lod0.traverse((obj) => {
    const sm = obj as THREE.SkinnedMesh;
    if (!sm.isSkinnedMesh) return;
    const pos = sm.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i += 23) {
      raw.fromBufferAttribute(pos, i);
      sm.getVertexPosition(i, skinned);
      drift = Math.max(drift, raw.distanceTo(skinned));
    }
  });
  check(drift < 0.01, `${kind}@${approved} rest pose is bound (${drift.toFixed(4)})`);
  poseModel(model, 'attack', 0.35);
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

if (failed) {
  console.error(`${failed} unit checks failed`);
  process.exit(1);
}
console.log(
  `unit & building checks passed (units:7 forge-b, foundry:${FOUNDRY_VERSIONS.length}, armory:${ARMORY_VERSIONS.length}, waystation:${WAYSTATION_VERSIONS.length}, spire:${SPIRE_VERSIONS.length})`,
);
