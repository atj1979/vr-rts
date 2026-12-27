/**
 * Automated kinematic, diversity, grounding, and explosion verification for all
 * 6 units x 5 death animation variants (30 clips total).
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { APPROVED_UNIT_VERSION } from '../src/assets/approved.ts';
import { buildCourier } from '../src/assets/courier/build.ts';
import { buildDart } from '../src/assets/dart/build.ts';
import { buildRampart } from '../src/assets/rampart/build.ts';
import { buildBastion } from '../src/assets/bastion/build.ts';
import { buildPrism } from '../src/assets/prism/build.ts';
import { buildWarden } from '../src/assets/warden/build.ts';
import { buildSkydrone } from '../src/assets/skydrone/build.ts';
import { DEATH_CLIP_NAMES, DEATH_EXPLODE_AT, poseModel, type BuiltModel } from '../src/assets/rigkit.ts';

interface UnitDef {
  kind: 'courier' | 'dart' | 'rampart' | 'bastion' | 'prism' | 'warden' | 'skydrone';
  build: () => BuiltModel;
}

const UNITS: UnitDef[] = [
  { kind: 'courier', build: () => buildCourier(APPROVED_UNIT_VERSION.courier) },
  { kind: 'dart', build: () => buildDart(APPROVED_UNIT_VERSION.dart) },
  { kind: 'rampart', build: () => buildRampart(APPROVED_UNIT_VERSION.rampart) },
  { kind: 'bastion', build: () => buildBastion(APPROVED_UNIT_VERSION.bastion) },
  { kind: 'prism', build: () => buildPrism(APPROVED_UNIT_VERSION.prism) },
  { kind: 'warden', build: () => buildWarden(APPROVED_UNIT_VERSION.warden) },
  { kind: 'skydrone', build: () => buildSkydrone(APPROVED_UNIT_VERSION.skydrone) },
];

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();

function sampleMeshBounds(model: BuiltModel, kind: string): { minY: number; maxY: number } {
  model.root.updateMatrixWorld(true);
  const lod0 = model.root.getObjectByName(`${kind}_lod0`)!;
  let minY = Infinity;
  let maxY = -Infinity;
  lod0.traverse((obj) => {
    const mesh = obj as THREE.SkinnedMesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i += 7) {
      mesh.getVertexPosition(i, _v);
      mesh.localToWorld(_v);
      if (_v.y < minY) minY = _v.y;
      if (_v.y > maxY) maxY = _v.y;
    }
  });
  return { minY, maxY };
}

function captureBoneSnapshot(model: BuiltModel): { name: string; pos: THREE.Vector3; quat: THREE.Quaternion }[] {
  model.root.updateMatrixWorld(true);
  const out: { name: string; pos: THREE.Vector3; quat: THREE.Quaternion }[] = [];
  model.root.traverse((obj) => {
    const bone = obj as THREE.Bone;
    if (!bone.isBone) return;
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    bone.getWorldPosition(p);
    bone.getWorldQuaternion(q);
    out.push({ name: bone.name, pos: p, quat: q });
  });
  return out;
}

function poseDiff(
  a: { name: string; pos: THREE.Vector3; quat: THREE.Quaternion }[],
  b: { name: string; pos: THREE.Vector3; quat: THREE.Quaternion }[],
): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += a[i].pos.distanceTo(b[i].pos);
    const dot = Math.min(1, Math.abs(a[i].quat.dot(b[i].quat)));
    sum += Math.acos(dot) * 0.25;
  }
  return sum;
}

function maxHorizontalSpread(snap: { pos: THREE.Vector3 }[]): number {
  let best = 0;
  for (const s of snap) {
    best = Math.max(best, Math.hypot(s.pos.x, s.pos.z));
  }
  return best;
}

let failures = 0;
function check(cond: boolean, msg: string): void {
  if (!cond) {
    failures++;
    console.error('FAIL', msg);
  }
}

for (const u of UNITS) {
  const model = u.build();
  const restBounds = sampleMeshBounds(model, u.kind);
  const restSnap = captureBoneSnapshot(model);
  const restSpread = maxHorizontalSpread(restSnap);
  const finalSnaps: Record<string, { name: string; pos: THREE.Vector3; quat: THREE.Quaternion }[]> = {};
  const report: string[] = [];

  for (const name of DEATH_CLIP_NAMES) {
    const clip = THREE.AnimationClip.findByName(model.clips, name);
    assert.ok(clip, `${u.kind}: missing clip ${name}`);

    // Stability check across 25 timestamps
    for (let i = 0; i < 24; i++) {
      const t = (i / 24) * clip.duration;
      poseModel(model, name, t);
      model.root.traverse((obj) => {
        const bone = obj as THREE.Bone;
        if (!bone.isBone) return;
        bone.getWorldPosition(_v);
        bone.getWorldQuaternion(_q);
        assert.ok(Number.isFinite(_v.x) && Number.isFinite(_v.y) && Number.isFinite(_v.z), `${u.kind}.${name}: NaN pos on ${bone.name}`);
        assert.ok(Math.abs(_q.length() - 1) < 0.02, `${u.kind}.${name}: invalid quat on ${bone.name}`);
      });
    }

    // Sample at 0.99 * duration to avoid LoopRepeat wrapping t === duration back to frame 0
    poseModel(model, name, clip.duration * 0.99);
    const snap = captureBoneSnapshot(model);
    finalSnaps[name] = snap;
    const endBounds = sampleMeshBounds(model, u.kind);

    if (name === 'death_explode') {
      const explodeAt = DEATH_EXPLODE_AT[u.kind];
      check(explodeAt > 0.2 && explodeAt < 0.6, `${u.kind}: invalid explodeAt ${explodeAt}`);
      const spread = maxHorizontalSpread(snap);
      check(
        spread >= restSpread + 0.35,
        `${u.kind}.death_explode: weak radial blast spread=${spread.toFixed(3)} vs rest=${restSpread.toFixed(3)}`,
      );
      const nonRootBones = snap.filter((b) => b.name !== 'root');
      const minBoneY = Math.min(...nonRootBones.map((b) => b.pos.y));
      check(
        minBoneY >= -0.10,
        `${u.kind}.death_explode: debris sunk below ground minBoneY=${minBoneY.toFixed(3)}`,
      );
      report.push(`explode(spread=${spread.toFixed(2)}, minBY=${minBoneY.toFixed(2)}, meshY=[${endBounds.minY.toFixed(2)},${endBounds.maxY.toFixed(2)}])`);
    } else {
      report.push(`${name}(y=[${endBounds.minY.toFixed(2)},${endBounds.maxY.toFixed(2)}])`);
      check(
        endBounds.minY >= -0.14 && endBounds.minY <= 0.14,
        `${u.kind}.${name}: resting minY=${endBounds.minY.toFixed(3)} outside [-0.14, 0.14]`,
      );
      const restCoreY = Math.max(...restSnap.filter((b) => ['pelvis', 'torso', 'chest', 'chassis', 'base', 'plinth'].includes(b.name)).map((b) => b.pos.y));
      const endCoreY = Math.max(...snap.filter((b) => ['pelvis', 'torso', 'chest', 'chassis', 'base', 'plinth'].includes(b.name)).map((b) => b.pos.y));
      const dropped = endBounds.maxY <= restBounds.maxY * 0.90 || endCoreY <= restCoreY - 0.04;
      check(
        dropped,
        `${u.kind}.${name}: did not drop low enough (maxY=${endBounds.maxY.toFixed(3)} vs rest=${restBounds.maxY.toFixed(3)}, coreY=${endCoreY.toFixed(3)} vs ${restCoreY.toFixed(3)})`,
      );
    }
  }

  // Pairwise distinctness across all 5 variants
  for (let i = 0; i < DEATH_CLIP_NAMES.length; i++) {
    for (let j = i + 1; j < DEATH_CLIP_NAMES.length; j++) {
      const a = DEATH_CLIP_NAMES[i];
      const b = DEATH_CLIP_NAMES[j];
      const diff = poseDiff(finalSnaps[a], finalSnaps[b]);
      check(
        diff >= 0.35,
        `${u.kind}: ${a} and ${b} are too similar (poseDiff=${diff.toFixed(3)})`,
      );
    }
  }

  console.log(`DEATH_AUDIT ${u.kind}: rest=[${restBounds.minY.toFixed(2)},${restBounds.maxY.toFixed(2)}] ${report.join(' ')}`);
}

if (failures > 0) {
  console.error(`${failures} death audit check(s) failed`);
  process.exit(1);
}
console.log(`PASS deaths.spec.ts (${UNITS.length} units x ${DEATH_CLIP_NAMES.length} variants = ${UNITS.length * DEATH_CLIP_NAMES.length} clips verified)`);
