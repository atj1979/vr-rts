/**
 * Biomechanical verification for analytical 2-bone IK footfall walk cycles:
 * - Zero ground penetration
 * - Grounded, level foot contact during stance
 * - Constant-velocity linear backward sweep matching WALK_STRIDE_CYCLE_LOCAL (zero skating)
 * - Clear vertical foot lift during swing
 * - Real dynamic knee bending range
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { APPROVED_UNIT_VERSION } from '../src/assets/approved.ts';
import { buildCourier } from '../src/assets/courier/build.ts';
import { buildDart } from '../src/assets/dart/build.ts';
import { buildRampart } from '../src/assets/rampart/build.ts';
import { buildBastion } from '../src/assets/bastion/build.ts';
import { poseModel, WALK_STRIDE_CYCLE_LOCAL, type BuiltModel } from '../src/assets/rigkit.ts';

interface LegSpec {
  hip: string;
  knee: string;
  foot: string;
  phase: number;
}

interface UnitSpec {
  kind: 'courier' | 'dart' | 'rampart' | 'bastion';
  build: () => BuiltModel;
  stanceFrac: number;
  legs: LegSpec[];
  bendMinRad: number;
}

const SPECS: UnitSpec[] = [
  {
    kind: 'courier',
    build: () => buildCourier(APPROVED_UNIT_VERSION.courier),
    stanceFrac: 0.50,
    legs: [
      { hip: 'hipL', knee: 'kneeL', foot: 'footL', phase: 0 },
      { hip: 'hipR', knee: 'kneeR', foot: 'footR', phase: 0.5 },
    ],
    bendMinRad: 0.25,
  },
  {
    kind: 'dart',
    build: () => buildDart(APPROVED_UNIT_VERSION.dart),
    stanceFrac: 0.46,
    legs: [
      { hip: 'hipL', knee: 'kneeL', foot: 'footL', phase: 0 },
      { hip: 'hipR', knee: 'kneeR', foot: 'footR', phase: 0.5 },
    ],
    bendMinRad: 0.25,
  },
  {
    kind: 'rampart',
    build: () => buildRampart(APPROVED_UNIT_VERSION.rampart),
    stanceFrac: 0.56,
    legs: [
      { hip: 'hipL', knee: 'kneeL', foot: 'footL', phase: 0 },
      { hip: 'hipR', knee: 'kneeR', foot: 'footR', phase: 0.5 },
    ],
    bendMinRad: 0.25,
  },
  {
    kind: 'bastion',
    build: () => buildBastion(APPROVED_UNIT_VERSION.bastion),
    stanceFrac: 0.62,
    legs: [
      { hip: 'legFL', knee: 'kneeFL', foot: 'footFL', phase: 0.25 },
      { hip: 'legFR', knee: 'kneeFR', foot: 'footFR', phase: 0.75 },
      { hip: 'legBL', knee: 'kneeBL', foot: 'footBL', phase: 0.0 },
      { hip: 'legBR', knee: 'kneeBR', foot: 'footBR', phase: 0.5 },
    ],
    bendMinRad: 0.25,
  },
];

const SAMPLES = 40;
const _hip = new THREE.Vector3();
const _knee = new THREE.Vector3();
const _foot = new THREE.Vector3();
const _up = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();

for (const spec of SPECS) {
  const model = spec.build();
  const clip = THREE.AnimationClip.findByName(model.clips, 'walk');
  assert.ok(clip, `${spec.kind}: missing walk clip`);

  // Capture rest foot heights before animation
  model.root.updateMatrixWorld(true);
  const restFootY: Record<string, number> = {};
  for (const leg of spec.legs) {
    const bone = model.root.getObjectByName(leg.foot);
    assert.ok(bone, `${spec.kind}: missing foot bone ${leg.foot}`);
    bone.getWorldPosition(_foot);
    restFootY[leg.foot] = _foot.y;
  }

  const samplesByLeg = new Map<string, { u: number; y: number; z: number; upY: number; kneeAngle: number }[]>();
  for (const leg of spec.legs) samplesByLeg.set(leg.foot, []);

  for (let i = 0; i < SAMPLES; i++) {
    const u = i / SAMPLES;
    poseModel(model, 'walk', u * clip.duration);
    for (const leg of spec.legs) {
      const hipBone = model.root.getObjectByName(leg.hip)!;
      const kneeBone = model.root.getObjectByName(leg.knee)!;
      const footBone = model.root.getObjectByName(leg.foot)!;
      hipBone.getWorldPosition(_hip);
      kneeBone.getWorldPosition(_knee);
      footBone.getWorldPosition(_foot);
      footBone.getWorldQuaternion(_q);
      _up.set(0, 1, 0).applyQuaternion(_q);
      _v1.subVectors(_hip, _knee).normalize();
      _v2.subVectors(_foot, _knee).normalize();
      const kneeAngle = Math.acos(Math.max(-1, Math.min(1, _v1.dot(_v2))));
      samplesByLeg.get(leg.foot)!.push({ u, y: _foot.y, z: _foot.z, upY: _up.y, kneeAngle });
    }
  }

  const expectedStrideLocal = WALK_STRIDE_CYCLE_LOCAL[spec.kind];
  assert.ok(expectedStrideLocal > 0, `${spec.kind}: missing WALK_STRIDE_CYCLE_LOCAL`);

  for (const leg of spec.legs) {
    const rows = samplesByLeg.get(leg.foot)!;
    const baseY = restFootY[leg.foot];
    let minY = Infinity;
    let maxY = -Infinity;
    let minKnee = Infinity;
    let maxKnee = -Infinity;

    // Collect strictly planted stance samples (margin away from heel-strike/toe-off edges)
    const stanceRows: { s: number; z: number; y: number; upY: number }[] = [];
    for (const r of rows) {
      if (r.y < minY) minY = r.y;
      if (r.y > maxY) maxY = r.y;
      if (r.kneeAngle < minKnee) minKnee = r.kneeAngle;
      if (r.kneeAngle > maxKnee) maxKnee = r.kneeAngle;
      const phaseU = ((r.u + leg.phase) % 1 + 1) % 1;
      if (phaseU >= 0.04 && phaseU <= spec.stanceFrac - 0.04) {
        stanceRows.push({ s: phaseU, z: r.z, y: r.y, upY: r.upY });
      }
    }

    // 1. Zero ground penetration
    assert.ok(
      minY >= baseY - 0.008,
      `${spec.kind}.${leg.foot}: ground penetration minY=${minY.toFixed(4)} < restY=${baseY.toFixed(4)} - 0.008`,
    );

    // 2. Grounded & level stance contact
    for (const st of stanceRows) {
      assert.ok(
        Math.abs(st.y - baseY) <= 0.010,
        `${spec.kind}.${leg.foot}: stance lift/sink |${st.y.toFixed(4)} - ${baseY.toFixed(4)}| > 0.010 at u=${st.s.toFixed(3)}`,
      );
      if (st.s >= spec.stanceFrac * 0.16 && st.s <= spec.stanceFrac * 0.80) {
        assert.ok(
          st.upY >= 0.96,
          `${spec.kind}.${leg.foot}: foot not level during flat stance (upY=${st.upY.toFixed(4)}) at u=${st.s.toFixed(3)}`,
        );
      }
    }

    // 3. Constant-velocity linear stance sweep (zero skating)
    assert.ok(stanceRows.length >= 6, `${spec.kind}.${leg.foot}: too few stance samples (${stanceRows.length})`);
    const meanS = stanceRows.reduce((acc, r) => acc + r.s, 0) / stanceRows.length;
    const meanZ = stanceRows.reduce((acc, r) => acc + r.z, 0) / stanceRows.length;
    let num = 0;
    let den = 0;
    for (const r of stanceRows) {
      num += (r.s - meanS) * (r.z - meanZ);
      den += (r.s - meanS) * (r.s - meanS);
    }
    const slope = num / den; // dz/du during stance (should equal -WALK_STRIDE_CYCLE_LOCAL)
    const intercept = meanZ - slope * meanS;
    let maxResidual = 0;
    for (const r of stanceRows) {
      maxResidual = Math.max(maxResidual, Math.abs(r.z - (slope * r.s + intercept)));
    }
    assert.ok(
      maxResidual <= 0.015,
      `${spec.kind}.${leg.foot}: non-linear stance sweep (maxResidual=${maxResidual.toFixed(4)})`,
    );
    const measuredCycleDist = -slope;
    const relErr = Math.abs(measuredCycleDist - expectedStrideLocal) / expectedStrideLocal;
    assert.ok(
      relErr <= 0.06,
      `${spec.kind}.${leg.foot}: stance speed mismatch measured=${measuredCycleDist.toFixed(4)} vs expected=${expectedStrideLocal.toFixed(4)} (err=${(relErr * 100).toFixed(1)}%)`,
    );

    // 4. Clear swing lift
    assert.ok(
      maxY >= baseY + 0.055,
      `${spec.kind}.${leg.foot}: insufficient swing lift maxY=${maxY.toFixed(4)} vs restY=${baseY.toFixed(4)}`,
    );

    // 5. True dynamic knee bend
    const kneeRange = maxKnee - minKnee;
    assert.ok(
      kneeRange >= spec.bendMinRad,
      `${spec.kind}.${leg.knee}: insufficient knee bend range=${kneeRange.toFixed(3)} rad < ${spec.bendMinRad}`,
    );
  }
}

console.log(`PASS locomotion.spec.ts (${SPECS.length} units verified: grounded IK, linear stance, knee bend)`);
