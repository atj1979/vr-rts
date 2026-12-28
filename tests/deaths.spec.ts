/**
 * Automated kinematic, diversity, grounding, and explosion verification for all
 * 7 active forged B-type units x 5 death animation variants (35 clips total).
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildForgeGameUnit } from '../src/assets/forge-bridge.ts';
import type { RiggedUnitKind } from '../src/assets/approved.ts';
import { DEATH_CLIP_NAMES, poseModel, type BuiltModel } from '../src/assets/rigkit.ts';

const UNITS: readonly RiggedUnitKind[] = ['courier', 'dart', 'rampart', 'bastion', 'prism', 'warden', 'skydrone'];

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();

function sampleMeshBounds(model: BuiltModel, kind: string): { minY: number; maxY: number } {
  model.root.updateMatrixWorld(true);
  const lod0 = model.root.getObjectByName(`${kind}_lod0`)!;
  let minY = Infinity;
  let maxY = -Infinity;
  lod0.traverse((obj) => {
    const mesh = obj as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const pos = mesh.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i += 19) {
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
  for (const s of snap) best = Math.max(best, Math.hypot(s.pos.x, s.pos.z));
  return best;
}

let failures = 0;
function check(cond: boolean, msg: string): void {
  if (!cond) {
    failures++;
    console.error('FAIL', msg);
  }
}

for (const kind of UNITS) {
  const { model } = buildForgeGameUnit(kind);
  const restBounds = sampleMeshBounds(model, kind);
  const restSnap = captureBoneSnapshot(model);
  const restSpread = maxHorizontalSpread(restSnap);
  const finalSnaps: Record<string, { name: string; pos: THREE.Vector3; quat: THREE.Quaternion }[]> = {};
  const report: string[] = [];

  for (const name of DEATH_CLIP_NAMES) {
    const clip = THREE.AnimationClip.findByName(model.clips, name);
    assert.ok(clip, `${kind}: missing clip ${name}`);

    for (let i = 0; i < 20; i++) {
      const t = (i / 20) * clip.duration;
      poseModel(model, name, t);
      model.root.traverse((obj) => {
        const bone = obj as THREE.Bone;
        if (!bone.isBone) return;
        bone.getWorldPosition(_v);
        bone.getWorldQuaternion(_q);
        assert.ok(Number.isFinite(_v.x) && Number.isFinite(_v.y) && Number.isFinite(_v.z), `${kind}.${name}: NaN pos on ${bone.name}`);
        assert.ok(Math.abs(_q.length() - 1) < 0.03, `${kind}.${name}: invalid quat on ${bone.name}`);
      });
    }

    const endT = Math.max(0, clip.duration - 0.01);
    const mixer = poseModel(model, name, endT);
    void mixer;
    const endBounds = sampleMeshBounds(model, kind);
    const endSnap = captureBoneSnapshot(model);
    finalSnaps[name] = endSnap;

    check(endBounds.minY >= -0.20, `${kind}.${name}: sinks below ground (minY=${endBounds.minY.toFixed(3)})`);
    if (name === 'death_explode') {
      const spread = maxHorizontalSpread(endSnap);
      check(spread > restSpread + 0.12, `${kind}.death_explode: fragments should scatter (spread=${spread.toFixed(2)} vs rest=${restSpread.toFixed(2)})`);
      report.push(`explode(spread=${spread.toFixed(2)}, meshY=[${endBounds.minY.toFixed(2)},${endBounds.maxY.toFixed(2)}])`);
    } else {
      report.push(`${name}(y=[${endBounds.minY.toFixed(2)},${endBounds.maxY.toFixed(2)}])`);
    }
  }

  for (let i = 0; i < DEATH_CLIP_NAMES.length; i++) {
    for (let j = i + 1; j < DEATH_CLIP_NAMES.length; j++) {
      const a = DEATH_CLIP_NAMES[i];
      const b = DEATH_CLIP_NAMES[j];
      const diff = poseDiff(finalSnaps[a], finalSnaps[b]);
      check(diff > 0.25, `${kind}: ${a} and ${b} should end in distinct poses (diff=${diff.toFixed(2)})`);
    }
  }

  console.log(`DEATH_AUDIT ${kind}: rest=[${restBounds.minY.toFixed(2)},${restBounds.maxY.toFixed(2)}] ${report.join(' ')}`);
}

if (failures > 0) {
  console.error(`${failures} death checks failed`);
  process.exit(1);
}
console.log(`PASS deaths.spec.ts (${UNITS.length} forged units x 5 variants = ${UNITS.length * 5} clips verified)`);
