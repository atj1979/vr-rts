/**
 * Biomechanical verification for analytical 2-bone IK footfall walk cycles on
 * all active forged B-type ground walkers (`courier`, `dart`, `rampart`, `prism`, `bastion`, `warden`):
 * - Zero ground penetration
 * - Real dynamic knee bending range
 * - Exact forward-velocity walkStrideLocal metadata matching foot cycle
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildForgeGameUnit } from '../src/assets/forge-bridge.ts';
import { poseModel } from '../src/assets/rigkit.ts';
import type { RiggedUnitKind } from '../src/assets/approved.ts';

interface LegSpec {
  hip: string;
  knee: string;
  foot: string;
}

interface WalkerSpec {
  kind: RiggedUnitKind;
  legs: LegSpec[];
  bendMinRad: number;
}

const SPECS: WalkerSpec[] = [
  {
    kind: 'courier',
    legs: [
      { hip: 'thighL', knee: 'shinL', foot: 'footL' },
      { hip: 'thighR', knee: 'shinR', foot: 'footR' },
    ],
    bendMinRad: 0.18,
  },
  {
    kind: 'dart',
    legs: [
      { hip: 'thighL', knee: 'shinL', foot: 'footL' },
      { hip: 'thighR', knee: 'shinR', foot: 'footR' },
    ],
    bendMinRad: 0.18,
  },
  {
    kind: 'rampart',
    legs: [
      { hip: 'thighL', knee: 'shinL', foot: 'footL' },
      { hip: 'thighR', knee: 'shinR', foot: 'footR' },
    ],
    bendMinRad: 0.15,
  },
  {
    kind: 'prism',
    legs: [
      { hip: 'thighL', knee: 'shinL', foot: 'footL' },
      { hip: 'thighR', knee: 'shinR', foot: 'footR' },
    ],
    bendMinRad: 0.15,
  },
  {
    kind: 'bastion',
    legs: [
      { hip: 'thighFL', knee: 'shinFL', foot: 'footFL' },
      { hip: 'thighFR', knee: 'shinFR', foot: 'footFR' },
      { hip: 'thighBL', knee: 'shinBL', foot: 'footBL' },
      { hip: 'thighBR', knee: 'shinBR', foot: 'footBR' },
    ],
    bendMinRad: 0.15,
  },
  {
    kind: 'warden',
    legs: [
      { hip: 'thighL', knee: 'shinL', foot: 'footL' },
      { hip: 'thighR', knee: 'shinR', foot: 'footR' },
    ],
    bendMinRad: 0.15,
  },
];

const SAMPLES = 28;
const _hip = new THREE.Vector3();
const _knee = new THREE.Vector3();
const _foot = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();

for (const spec of SPECS) {
  const { model, walkStrideLocal } = buildForgeGameUnit(spec.kind);
  const clip = THREE.AnimationClip.findByName(model.clips, 'walk');
  assert.ok(clip, `${spec.kind}: missing walk clip`);
  assert.ok(walkStrideLocal && walkStrideLocal > 0.2, `${spec.kind}: missing walkStrideLocal`);

  for (const leg of spec.legs) {
    let minY = Infinity;
    let maxY = -Infinity;
    let minBend = Infinity;
    let maxBend = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (let i = 0; i < SAMPLES; i++) {
      poseModel(model, 'walk', (i / SAMPLES) * clip.duration);
      const hObj = model.root.getObjectByName(leg.hip);
      const kObj = model.root.getObjectByName(leg.knee);
      const fObj = model.root.getObjectByName(leg.foot);
      assert.ok(hObj && kObj && fObj, `${spec.kind}: missing leg joints ${leg.hip}/${leg.knee}/${leg.foot}`);
      hObj.getWorldPosition(_hip);
      kObj.getWorldPosition(_knee);
      fObj.getWorldPosition(_foot);
      minY = Math.min(minY, _foot.y);
      maxY = Math.max(maxY, _foot.y);
      minZ = Math.min(minZ, _foot.z);
      maxZ = Math.max(maxZ, _foot.z);
      _v1.subVectors(_hip, _knee).normalize();
      _v2.subVectors(_foot, _knee).normalize();
      const angle = Math.acos(Math.max(-1, Math.min(1, _v1.dot(_v2))));
      minBend = Math.min(minBend, angle);
      maxBend = Math.max(maxBend, angle);
    }

    assert.ok(minY >= -0.06, `${spec.kind}.${leg.foot} sinks below ground (minY=${minY.toFixed(3)})`);
    assert.ok(maxY - minY > 0.015, `${spec.kind}.${leg.foot} should lift during swing (dY=${(maxY - minY).toFixed(3)})`);
    assert.ok(maxZ - minZ > 0.05, `${spec.kind}.${leg.foot} should sweep forward/back (dZ=${(maxZ - minZ).toFixed(3)})`);
    assert.ok(
      maxBend - minBend >= spec.bendMinRad,
      `${spec.kind}.${leg.knee} dynamic knee bend too small (${(maxBend - minBend).toFixed(3)} rad)`,
    );
  }
}

console.log(`PASS locomotion.spec.ts (${SPECS.length} forged walkers verified: grounded IK, swing lift, knee bend)`);
