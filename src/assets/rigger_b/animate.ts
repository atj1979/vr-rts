/**
 * Rigger B — Full Task, Locomotion & Death Animation Rig.
 *
 * Covers every in-game task + 5 death variants using analytical 2-bone sagittal leg IK
 * (`solveSagittalLegIK` / `sampleFootCycle` / `maxHipYForReach` from `rigkit.ts`) for
 * physically grounded footfalls with zero foot sliding, live hydraulic piston tracking,
 * FX telemetry (`sawRpm`, `muzzleGlow`, `visorGlow`, `explodeFlash`), and a standard
 * `THREE.AnimationClip[]` baker for drop-in `AnimationMixer` compatibility.
 */
import * as THREE from 'three';
import type { RiggerBRig } from './build.ts';
import {
  ballisticOffset,
  bell,
  impactFall,
  maxHipYForReach,
  sampleFootCycle,
  smooth,
  solveSagittalLegIK,
} from '../rigkit.ts';

export type RiggerBClipName =
  | 'turnaround'
  | 'idle'
  | 'walk'
  | 'run'
  | 'haul'
  | 'gather'
  | 'build'
  | 'work'
  | 'attack'
  | 'death'
  | 'death_2'
  | 'death_3'
  | 'death_4'
  | 'death_explode';

export interface RiggerBClipMeta {
  name: RiggerBClipName;
  label: string;
  category: 'locomotion' | 'task' | 'death' | 'ref';
  duration: number;
  loop: boolean;
  /** Exact stance-phase ground speed (world units/sec) matching foot cycle so treadmill has zero slide. */
  groundSpeed: number;
}

export interface RiggerBFxState {
  sawRpm: number;
  muzzleGlow: number;
  visorGlow: number;
  explodeFlash: number;
}

const WALK_DUR = 0.96;
const WALK_STANCE = 0.62;
const WALK_HALF_STRIDE = 0.32;

const RUN_DUR = 0.62;
const RUN_STANCE = 0.54;
const RUN_HALF_STRIDE = 0.40;

const HAUL_DUR = 1.12;
const HAUL_STANCE = 0.68;
const HAUL_HALF_STRIDE = 0.25;

export const RIGGER_B_CLIPS: readonly RiggerBClipMeta[] = [
  { name: 'turnaround', label: 'Turnaround', category: 'ref', duration: 1.0, loop: true, groundSpeed: 0 },
  { name: 'idle', label: 'Idle', category: 'locomotion', duration: 2.8, loop: true, groundSpeed: 0 },
  { name: 'walk', label: 'Walk', category: 'locomotion', duration: WALK_DUR, loop: true, groundSpeed: (2 * WALK_HALF_STRIDE) / (WALK_DUR * WALK_STANCE) },
  { name: 'run', label: 'Run', category: 'locomotion', duration: RUN_DUR, loop: true, groundSpeed: (2 * RUN_HALF_STRIDE) / (RUN_DUR * RUN_STANCE) },
  { name: 'haul', label: 'Haul', category: 'locomotion', duration: HAUL_DUR, loop: true, groundSpeed: (2 * HAUL_HALF_STRIDE) / (HAUL_DUR * HAUL_STANCE) },
  { name: 'gather', label: 'Gather', category: 'task', duration: 2.4, loop: true, groundSpeed: 0 },
  { name: 'build', label: 'Build', category: 'task', duration: 1.8, loop: true, groundSpeed: 0 },
  { name: 'work', label: 'Work', category: 'task', duration: 1.6, loop: true, groundSpeed: 0 },
  { name: 'attack', label: 'Attack', category: 'task', duration: 1.15, loop: true, groundSpeed: 0 },
  { name: 'death', label: 'Fall Fwd', category: 'death', duration: 1.35, loop: false, groundSpeed: 0 },
  { name: 'death_2', label: 'Blowback', category: 'death', duration: 1.35, loop: false, groundSpeed: 0 },
  { name: 'death_3', label: 'Spin Out', category: 'death', duration: 1.35, loop: false, groundSpeed: 0 },
  { name: 'death_4', label: 'Crumple', category: 'death', duration: 1.35, loop: false, groundSpeed: 0 },
  { name: 'death_explode', label: 'Explode', category: 'death', duration: 1.45, loop: false, groundSpeed: 0 },
];

// Exact neutral rest leg geometry (relative to thigh hip pivot) measured from build.ts
const HIP_OFFSET_Y = 0.02;
const HIP_REST: readonly [number, number, number] = [0, 0, 0];
const KNEE_REST: readonly [number, number, number] = [0, -0.45, 0.02];
const FOOT_REST: readonly [number, number, number] = [0, -0.89, 0.02];
/** Vertical distance from foot pivot down to flat armored sole plane (level foot). */
const SOLE_HEIGHT = 0.061;

interface RestTransform {
  p: [number, number, number];
  q: [number, number, number, number];
  s: [number, number, number];
}

function getNamedJoints(rig: RiggerBRig): [string, THREE.Object3D][] {
  const j = rig.joints;
  const list: [string, THREE.Object3D][] = [
    ['pelvis', j.pelvis],
    ['waist', j.waist],
    ['torso', j.torso],
    ['head', j.head],
    ['rack', j.rack],
    ['reactor', j.reactor],
    ['shoulderR', j.shoulderR],
    ['upperArmR', j.upperArmR],
    ['forearmR', j.forearmR],
    ['cutterR', j.cutterR],
    ['sawWheel', j.sawWheel],
    ['shoulderL', j.shoulderL],
    ['upperArmL', j.upperArmL],
    ['forearmL', j.forearmL],
    ['handL', j.handL],
    ['thumbL_base', j.thumbL.base],
    ['thumbL_tip', j.thumbL.tip],
    ['thighR', j.thighR],
    ['shinR', j.shinR],
    ['footR', j.footR],
    ['thighL', j.thighL],
    ['shinL', j.shinL],
    ['footL', j.footL],
  ];
  for (let i = 0; i < j.fingersL.length; i++) {
    list.push([`fingerL_${i}_base`, j.fingersL[i]!.base]);
    list.push([`fingerL_${i}_tip`, j.fingersL[i]!.tip]);
  }
  return list;
}

function ensureRestSnapshot(rig: RiggerBRig): Record<string, RestTransform> {
  const existing = rig.root.userData.riggerBRest as Record<string, RestTransform> | undefined;
  if (existing) return existing;
  const snap: Record<string, RestTransform> = {};
  for (const [name, obj] of getNamedJoints(rig)) {
    snap[name] = {
      p: [obj.position.x, obj.position.y, obj.position.z],
      q: [obj.quaternion.x, obj.quaternion.y, obj.quaternion.z, obj.quaternion.w],
      s: [obj.scale.x, obj.scale.y, obj.scale.z],
    };
  }
  rig.root.userData.riggerBRest = snap;
  return snap;
}

function setPistonsVisible(rig: RiggerBRig, visible: boolean): void {
  for (const child of rig.root.children) {
    if (child.name === 'piston') child.visible = visible;
  }
}

/** Restore exact rest positions, rotations, scales, and piston visibility (safe after death_explode). */
export function resetRiggerBToRest(rig: RiggerBRig): void {
  const snap = ensureRestSnapshot(rig);
  for (const [name, obj] of getNamedJoints(rig)) {
    const r = snap[name];
    if (!r) continue;
    obj.position.set(r.p[0], r.p[1], r.p[2]);
    obj.quaternion.set(r.q[0], r.q[1], r.q[2], r.q[3]);
    obj.scale.set(r.s[0], r.s[1], r.s[2]);
  }
  rig.root.position.set(0, 0, 0);
  rig.root.rotation.set(0, 0, 0);
  setPistonsVisible(rig, true);
}

function setClawCurl(rig: RiggerBRig, curl: number, spread = 0.08): void {
  const j = rig.joints;
  const c = Math.max(-0.25, Math.min(1.25, curl));
  for (let i = 0; i < j.fingersL.length; i++) {
    j.fingersL[i]!.base.rotation.set(c * 0.42 - 0.08, 0, (i - 1.5) * spread);
    j.fingersL[i]!.tip.rotation.set(c * 0.92 + 0.14, 0, 0);
  }
  j.thumbL.base.rotation.set(0.28 + c * 0.22, 0.42, -0.82 - c * 0.18);
  j.thumbL.tip.rotation.set(0.24 + c * 0.52, 0, 0);
}

function solveGroundedLegs(
  rig: RiggerBRig,
  pelvisY: number,
  pelvisZ: number,
  footRY: number,
  footRZ: number,
  footRPitch: number,
  footLY: number,
  footLZ: number,
  footLPitch: number,
  splay = 0.08,
): void {
  const j = rig.joints;
  const maxR = maxHipYForReach(HIP_REST, KNEE_REST, FOOT_REST, pelvisZ, footRZ, footRY, 0.99);
  const maxL = maxHipYForReach(HIP_REST, KNEE_REST, FOOT_REST, pelvisZ, footLZ, footLY, 0.99);
  const hipWorldY = Math.min(pelvisY + HIP_OFFSET_Y, maxR, maxL);
  j.pelvis.position.y = hipWorldY - HIP_OFFSET_Y;
  j.pelvis.position.z = pelvisZ;

  const ikR = solveSagittalLegIK(HIP_REST, KNEE_REST, FOOT_REST, hipWorldY, pelvisZ, footRY, footRZ, -1, footRPitch);
  const ikL = solveSagittalLegIK(HIP_REST, KNEE_REST, FOOT_REST, hipWorldY, pelvisZ, footLY, footLZ, -1, footLPitch);

  j.thighR.rotation.set(ikR.hipRx, splay, -0.02);
  j.shinR.rotation.set(ikR.kneeRx, 0, 0);
  j.footR.rotation.set(ikR.footRx, 0, 0.02);

  j.thighL.rotation.set(ikL.hipRx, -splay, 0.02);
  j.shinL.rotation.set(ikL.kneeRx, 0, 0);
  j.footL.rotation.set(ikL.footRx, 0, -0.02);
}

const _tmpBox = new THREE.Box3();
const _wPos = new THREE.Vector3();
const _lPos = new THREE.Vector3();
/** Shift rig root Y so the lowest point of a collapsed body rests flush on y = 0. */
function seatDeathOnGround(rig: RiggerBRig, settleFactor: number): void {
  if (settleFactor <= 0.01) return;
  rig.root.updateMatrixWorld(true);
  _tmpBox.setFromObject(rig.root);
  if (Number.isFinite(_tmpBox.min.y)) {
    rig.root.position.y -= _tmpBox.min.y * settleFactor;
  }
}

/** Add a world-space ballistic offset safely inside an arbitrary rotated parent space, clamped to floor y >= minFloorY. */
function applyWorldBallistic(
  obj: THREE.Object3D,
  tauExp: number,
  vx: number,
  vy: number,
  vz: number,
  minFloorY: number,
  rx: number,
  ry: number,
  rz: number,
): void {
  if (!obj.parent) return;
  obj.parent.updateMatrixWorld(true);
  obj.getWorldPosition(_wPos);
  const drop = Math.max(0.0, _wPos.y - minFloorY);
  const [dx, dy, dz] = ballisticOffset(tauExp, vx, vy, vz, drop, 8.2);
  _wPos.x += dx;
  _wPos.y = Math.max(minFloorY, _wPos.y + dy);
  _wPos.z += dz;
  obj.parent.worldToLocal(_lPos.copy(_wPos));
  obj.position.copy(_lPos);
  const spin = Math.min(1, tauExp * 1.45);
  obj.rotation.set(rx * spin, ry * spin, rz * spin);
}

/**
 * Evaluate any Rigger B clip at `timeSec` (continuous).
 * Returns FX telemetry for driving spinning saw speed & welding/plasma/explosion lights.
 */
export function evaluateRiggerBClip(
  rig: RiggerBRig,
  clipName: RiggerBClipName,
  timeSec: number,
): RiggerBFxState {
  ensureRestSnapshot(rig);
  resetRiggerBToRest(rig);
  const j = rig.joints;
  const fx: RiggerBFxState = { sawRpm: 1.0, muzzleGlow: 0.65, visorGlow: 1.0, explodeFlash: 0 };

  if (clipName === 'turnaround') {
    rig.setPose('turnaround');
    return fx;
  }

  const meta = RIGGER_B_CLIPS.find((c) => c.name === clipName) ?? RIGGER_B_CLIPS[1]!;
  const dur = meta.duration;
  const t = meta.loop ? ((timeSec % dur) + dur) % dur : Math.max(0, Math.min(dur, timeSec));
  const u = dur > 0 ? t / dur : 0;
  const tau = u * Math.PI * 2;

  if (clipName === 'idle') {
    const breath = Math.sin(tau);
    const scan = Math.sin(tau * 1.0 - 0.5) * 0.24 + Math.sin(tau * 2.0) * 0.06;
    const pelY = 0.90 + breath * 0.016;
    j.pelvis.position.set(0, pelY, 0);
    j.waist.rotation.set(0.05 + breath * 0.025, scan * 0.14, 0);
    j.head.rotation.set(-0.04 + Math.sin(tau * 1.5) * 0.05, scan, 0);
    solveGroundedLegs(rig, pelY, 0, SOLE_HEIGHT, 0.01, 0, SOLE_HEIGHT, 0.01, 0, 0.14);

    j.shoulderR.rotation.set(0, 0, -0.14);
    j.upperArmR.rotation.set(-0.10 + breath * 0.03, 0, -0.24);
    j.forearmR.rotation.set(-0.84 - breath * 0.04, 0, -0.12);
    j.shoulderL.rotation.set(0, 0, 0.14);
    j.upperArmL.rotation.set(0.02 + breath * 0.03, 0, 0.20);
    j.forearmL.rotation.set(-0.86 - breath * 0.04, 0, 0.12);
    j.handL.rotation.set(0.14, -0.45, 0.12);
    setClawCurl(rig, 0.52 + Math.sin(tau * 2.0) * 0.14, 0.09);
    fx.sawRpm = 0.6;
    fx.muzzleGlow = 0.45 + 0.12 * Math.sin(tau * 3);
  } else if (clipName === 'walk' || clipName === 'run' || clipName === 'haul') {
    const isRun = clipName === 'run';
    const isHaul = clipName === 'haul';
    const stance = isRun ? RUN_STANCE : isHaul ? HAUL_STANCE : WALK_STANCE;
    const halfStride = isRun ? RUN_HALF_STRIDE : isHaul ? HAUL_HALF_STRIDE : WALK_HALF_STRIDE;
    const lift = isRun ? 0.20 : isHaul ? 0.11 : 0.14;
    const heelPitch = isRun ? -0.22 : isHaul ? -0.10 : -0.16;
    const toePitch = isRun ? 0.30 : isHaul ? 0.16 : 0.22;

    const rFoot = sampleFootCycle(u, {
      stanceFrac: stance, halfStride, centerZ: 0.01, restY: SOLE_HEIGHT, lift, heelStrikePitch: heelPitch, toeOffPitch: toePitch,
    });
    const lFoot = sampleFootCycle(u + 0.5, {
      stanceFrac: stance, halfStride, centerZ: 0.01, restY: SOLE_HEIGHT, lift, heelStrikePitch: heelPitch, toeOffPitch: toePitch,
    });

    const bob = Math.cos(tau * 2) * (isRun ? 0.038 : isHaul ? 0.022 : 0.026);
    const basePelY = isRun ? 0.84 : isHaul ? 0.80 : 0.86;
    const lean = isRun ? 0.26 : isHaul ? 0.20 : 0.09;
    const sway = Math.sin(tau) * (isRun ? 0.09 : isHaul ? 0.11 : 0.06);
    const roll = Math.sin(tau) * (isRun ? 0.065 : isHaul ? 0.075 : 0.042);

    j.pelvis.position.set(Math.sin(tau) * (isHaul ? 0.035 : 0.022), basePelY + bob, 0);
    j.pelvis.rotation.set(0, -sway * 0.6, roll * 0.5);
    j.waist.rotation.set(lean + Math.cos(tau * 2) * 0.025, sway * 1.4, -roll * 0.8);
    j.head.rotation.set(-lean * 0.68, -sway * 0.85, roll * 0.35);

    const rLift = Math.abs(Math.sin(rFoot.pitch)) * 0.14;
    const lLift = Math.abs(Math.sin(lFoot.pitch)) * 0.14;
    solveGroundedLegs(
      rig,
      basePelY + bob,
      isRun ? 0.04 : 0.0,
      rFoot.y + rLift, rFoot.z, rFoot.pitch,
      lFoot.y + lLift, lFoot.z, lFoot.pitch,
      isHaul ? 0.12 : 0.06,
    );

    const swing = Math.sin(tau);
    const armAmp = isRun ? 0.44 : isHaul ? 0.20 : 0.30;
    j.shoulderR.rotation.set(0, 0, isHaul ? -0.22 : -0.14);
    j.upperArmR.rotation.set(-swing * armAmp + (isRun ? -0.26 : -0.12), 0, isHaul ? -0.34 : -0.24);
    j.forearmR.rotation.set((isRun ? -0.95 : isHaul ? -0.78 : -0.86) - Math.max(0, swing) * 0.16, 0, -0.10);

    j.shoulderL.rotation.set(0, 0, isHaul ? 0.22 : 0.14);
    j.upperArmL.rotation.set(swing * armAmp + (isRun ? -0.20 : -0.02), 0, isHaul ? 0.34 : 0.22);
    j.forearmL.rotation.set((isRun ? -1.0 : isHaul ? -0.88 : -0.86) - Math.max(0, -swing) * 0.16, 0, 0.10);
    j.handL.rotation.set(0.12, -0.42, 0.10);
    setClawCurl(rig, isHaul ? 0.82 : isRun ? 0.72 : 0.56, 0.08);

    // Subtle cargo inertia wobble when hauling
    if (isHaul) {
      j.rack.rotation.x = -0.12 + Math.cos(tau * 2) * 0.045;
      j.rack.rotation.z = Math.sin(tau) * 0.05;
    }
    fx.sawRpm = isRun ? 1.8 : isHaul ? 0.5 : 0.9;
    fx.muzzleGlow = isRun ? 0.85 : 0.5;
  } else if (clipName === 'gather') {
    // Phase 0.0-0.55: deep braced saw-cutting sweep into crystal vein
    // Phase 0.55-1.0: left claw grabs crystal chunk & heaves it toward dorsal cargo rack
    const cut = bell(u, 0.04, 0.58);
    const vib = cut * Math.sin(u * Math.PI * 36) * 0.018;
    const sweep = Math.sin(u * Math.PI * 6) * cut * 0.18;
    const scoop = bell(u, 0.46, 0.82);
    const heave = bell(u, 0.68, 0.98);

    const pelY = 0.80 - cut * 0.07 - scoop * 0.06 + heave * 0.05;
    j.pelvis.position.set(0, pelY, 0);
    j.waist.rotation.set(0.24 + cut * 0.16 + scoop * 0.18 - heave * 0.14, -cut * 0.22 + scoop * 0.28 + heave * 0.34, 0);
    j.head.rotation.set(-0.18 + cut * 0.08 + scoop * 0.12 - heave * 0.16, cut * 0.18 - scoop * 0.24 - heave * 0.18, 0);
    solveGroundedLegs(rig, pelY, cut * 0.03, SOLE_HEIGHT, 0.12, 0, SOLE_HEIGHT, -0.06, 0, 0.16);

    // Right cutter arm drives into rock face with vibration
    j.shoulderR.rotation.set(0, 0, -0.14);
    j.upperArmR.rotation.set(-0.42 - cut * 0.52 + vib, cut * 0.16, -0.22);
    j.forearmR.rotation.set(-0.62 - cut * 0.18 + sweep, 0, 0.08);
    j.cutterR.rotation.set(vib * 2.5, 0, vib * 2.0);

    // Left grapple claw scoops chunk then swings upward/over shoulder toward cargo rack
    j.shoulderL.rotation.set(-heave * 0.55, 0, 0.16 + heave * 0.28);
    j.upperArmL.rotation.set(-0.14 - scoop * 0.62 - heave * 1.15, -scoop * 0.26, 0.22 + heave * 0.18);
    j.forearmL.rotation.set(-0.84 + scoop * 0.32 - heave * 0.65, 0, -0.16);
    j.handL.rotation.set(0.18 - scoop * 0.35, -0.40, 0.10);
    const grip = smooth(u, 0.58, 0.68) * (1 - smooth(u, 0.90, 0.98));
    setClawCurl(rig, 0.18 + grip * 0.88 - bell(u, 0.44, 0.58) * 0.28, 0.14 - grip * 0.08);

    fx.sawRpm = 1.0 + cut * 5.2;
    fx.muzzleGlow = 0.5 + cut * (1.8 + 0.6 * Math.sin(u * Math.PI * 28));
  } else if (clipName === 'build') {
    // Left claw clamps beam steady; right plasma cutter welds a crisp back-and-forth seam!
    const pelY = 0.85 + Math.sin(tau) * 0.015;
    const weldArc = Math.sin(tau * 3.0);
    const weldFlicker = 0.65 + 0.35 * Math.sin(u * Math.PI * 30) * Math.sin(u * Math.PI * 19);
    const dip = bell(u, 0.10, 0.90);

    j.pelvis.position.set(0, pelY, 0);
    j.waist.rotation.set(0.18 + dip * 0.05, -0.06 + weldArc * 0.08, 0);
    j.head.rotation.set(-0.08 + dip * 0.10, 0.04 - weldArc * 0.12, 0);
    solveGroundedLegs(rig, pelY, 0, SOLE_HEIGHT, 0.06, 0, SOLE_HEIGHT, -0.02, 0, 0.14);

    // Steady holding clamp on left arm
    j.shoulderL.rotation.set(0, 0, 0.14);
    j.upperArmL.rotation.set(-0.68, -0.34, 0.12);
    j.forearmL.rotation.set(-0.88, 0, -0.26);
    j.handL.rotation.set(0.08, -0.25, 0.18);
    setClawCurl(rig, 0.96, 0.06);

    // Precision welding pass on right cutter arm
    j.shoulderR.rotation.set(0, 0, -0.14);
    j.upperArmR.rotation.set(-0.68 - Math.sin(tau * 2) * 0.08, 0.32 + weldArc * 0.12, -0.14);
    j.forearmR.rotation.set(-0.86 + Math.cos(tau * 3) * 0.08, 0, 0.24 + weldArc * 0.10);

    fx.sawRpm = 0.3;
    fx.muzzleGlow = 1.4 + dip * 1.4 * weldFlicker;
  } else if (clipName === 'work') {
    // Cooperative field-drill servicing: alternating claw torque twist & cutter precision trim
    const a = tau;
    const pelY = 0.84 + Math.sin(a * 2) * 0.018;
    const twist = Math.sin(a * 2.0);

    j.pelvis.position.set(0, pelY, 0);
    j.waist.rotation.set(0.20, Math.sin(a) * 0.14, 0);
    j.head.rotation.set(-0.08 + Math.cos(a * 2) * 0.06, -Math.sin(a) * 0.18, 0);
    solveGroundedLegs(rig, pelY, 0, SOLE_HEIGHT, 0.04, 0, SOLE_HEIGHT, 0.02, 0, 0.14);

    j.shoulderR.rotation.set(0, 0, -0.16);
    j.upperArmR.rotation.set(-0.56 + Math.sin(a) * 0.18, 0.22 + Math.cos(a) * 0.10, -0.16);
    j.forearmR.rotation.set(-0.86 - Math.cos(a) * 0.18, 0, 0.22);

    j.shoulderL.rotation.set(0, 0, 0.16);
    j.upperArmL.rotation.set(-0.58 - Math.sin(a) * 0.14, -0.22, 0.16);
    j.forearmL.rotation.set(-0.88 + Math.cos(a) * 0.16, 0, -0.20);
    j.handL.rotation.set(0.10, -0.25, twist * 0.52);
    setClawCurl(rig, 0.45 + Math.abs(twist) * 0.48, 0.10);

    fx.sawRpm = 2.0 + Math.max(0, Math.sin(a)) * 2.6;
    fx.muzzleGlow = 0.85 + Math.max(0, Math.sin(a)) * 1.1;
  } else if (clipName === 'attack') {
    // Rhythmic plasma cutter fire + recoil + heavy left claw defensive/melee swipe!
    const shot1 = bell(u, 0.08, 0.34);
    const shot2 = bell(u, 0.52, 0.78);
    const recoil = Math.max(shot1, shot2);
    const swipe = bell(u, 0.32, 0.84);
    const swipeSwing = Math.sin(smooth(u, 0.32, 0.84) * Math.PI);

    const pelY = 0.83 - recoil * 0.03;
    j.pelvis.position.set(0, pelY, -recoil * 0.04);
    j.waist.rotation.set(0.12 - recoil * 0.06, 0.24 - swipeSwing * 0.42, 0);
    j.head.rotation.set(-0.08, -0.22 + swipeSwing * 0.28, 0);
    solveGroundedLegs(rig, pelY, -recoil * 0.03, SOLE_HEIGHT, 0.16, 0, SOLE_HEIGHT, -0.10, 0, 0.16);

    // Right plasma cutter leveled straight forward with crisp recoil kickback
    j.shoulderR.rotation.set(0, 0, -0.14);
    j.upperArmR.rotation.set(-0.98 + recoil * 0.24, -0.14, -0.18);
    j.forearmR.rotation.set(-0.56 + recoil * 0.16, 0, 0.06);

    // Left heavy claw sweeps across chest in combat swipe
    j.shoulderL.rotation.set(0, 0, 0.18 + swipe * 0.14);
    j.upperArmL.rotation.set(-0.92 + swipeSwing * 0.28, -0.45 + swipeSwing * 0.65, 0.26);
    j.forearmL.rotation.set(-0.92 + swipeSwing * 0.42, -0.25, -0.42 + swipeSwing * 0.35);
    j.handL.rotation.set(0.20, -0.45, 0.12);
    setClawCurl(rig, 0.25 + swipe * 0.48, 0.14);

    fx.sawRpm = 4.2 + recoil * 3.8;
    fx.muzzleGlow = 0.9 + recoil * 2.8;
  } else if (clipName === 'death') {
    // 1. Forward kneel & faceplant
    const f = impactFall(t, 0.08, 0.72, 0.09);
    const knee = smooth(t, 0.0, 0.42);
    j.pelvis.position.set(0, 0.90 - knee * 0.34 - f * 0.32, f * 0.16);
    j.pelvis.rotation.set(f * 1.24, 0, f * 0.06);
    j.waist.rotation.set(f * 0.22, f * 0.10, f * 0.06);
    j.head.rotation.set(-f * 0.28, f * 0.18, 0);
    j.thighR.rotation.set(-knee * 0.85 + f * 0.25, 0.18, -0.10);
    j.shinR.rotation.set(knee * 1.25 - f * 0.20, 0, 0);
    j.footR.rotation.set(f * 0.35, 0, 0);
    j.thighL.rotation.set(-knee * 0.72 + f * 0.20, -0.18, 0.10);
    j.shinL.rotation.set(knee * 1.15 - f * 0.18, 0, 0);
    j.footL.rotation.set(f * 0.35, 0, 0);
    j.upperArmR.rotation.set(-f * 0.65, 0, -0.26 - f * 0.38);
    j.forearmR.rotation.set(-0.55 + f * 0.45, 0, 0);
    j.upperArmL.rotation.set(-f * 0.78, 0, 0.24 + f * 0.32);
    j.forearmL.rotation.set(-0.62 + f * 0.45, 0, 0);
    setClawCurl(rig, 0.18, 0.12);
    fx.sawRpm = Math.max(0, 1 - f * 1.1);
    fx.muzzleGlow = Math.max(0, 0.5 * (1 - f));
    fx.visorGlow = Math.max(0.05, 1 - smooth(t, 0.45, 1.05));
    seatDeathOnGround(rig, smooth(t, 0.25, 0.72));
  } else if (clipName === 'death_2') {
    // 2. Backward blast blowback sprawl
    const f = impactFall(t, 0.05, 0.66, 0.10);
    const kick = bell(t, 0.04, 0.68);
    j.pelvis.position.set(0, 0.90 - f * 0.62 + kick * 0.10, -f * 0.18);
    j.pelvis.rotation.set(-f * 1.42, f * 0.10, 0);
    j.waist.rotation.set(-f * 0.08, -f * 0.14, 0);
    j.head.rotation.set(-f * 0.20, -f * 0.32, f * 0.16);
    j.thighR.rotation.set(-kick * 0.65 - f * 0.12, 0.20, -0.18);
    j.shinR.rotation.set(kick * 0.75 + f * 0.22, 0, 0);
    j.thighL.rotation.set(-kick * 0.45 - f * 0.06, -0.22, 0.20);
    j.shinL.rotation.set(kick * 0.62 + f * 0.26, 0, 0);
    j.upperArmR.rotation.set(-f * 0.42, 0, -0.28 - f * 0.72);
    j.forearmR.rotation.set(-0.45, 0, -f * 0.2);
    j.upperArmL.rotation.set(-f * 0.58, 0, 0.26 + f * 0.76);
    j.forearmL.rotation.set(-0.48, 0, f * 0.2);
    setClawCurl(rig, 0.10, 0.14);
    fx.sawRpm = Math.max(0, 1 - f * 1.2);
    fx.muzzleGlow = Math.max(0, 0.8 * (1 - f));
    fx.visorGlow = Math.max(0.05, 1 - smooth(t, 0.35, 0.90));
    seatDeathOnGround(rig, smooth(t, 0.20, 0.68));
  } else if (clipName === 'death_3') {
    // 3. Spin-out side collapse (both arms fold close so final silhouette rests flat on its side!)
    const f = impactFall(t, 0.08, 0.80, 0.08);
    const spin = smooth(t, 0.02, 0.75);
    j.pelvis.position.set(f * 0.12, 0.90 - f * 0.48, 0);
    j.pelvis.rotation.set(f * 0.08, spin * 1.95, f * 1.54);
    j.waist.rotation.set(f * 0.16, f * 0.22, f * 0.08);
    j.head.rotation.set(f * 0.14, -f * 0.28, f * 0.18);
    j.thighR.rotation.set(-f * 0.48, 0.14, -f * 0.12);
    j.shinR.rotation.set(f * 0.82, 0, 0);
    j.thighL.rotation.set(-f * 0.22, -0.14, f * 0.10);
    j.shinL.rotation.set(f * 0.55, 0, 0);
    j.upperArmR.rotation.set(f * 0.32, 0, -0.22 + f * 0.14);
    j.forearmR.rotation.set(-0.65 - f * 0.25, 0, 0);
    j.upperArmL.rotation.set(-f * 0.48, 0, 0.18 - f * 0.42);
    j.forearmL.rotation.set(-0.65 - f * 0.35, 0, 0);
    setClawCurl(rig, 0.32, 0.10);
    fx.sawRpm = Math.max(0, 1 - f * 1.15);
    fx.muzzleGlow = Math.max(0, 0.6 * (1 - f));
    fx.visorGlow = Math.max(0.05, 1 - smooth(t, 0.50, 1.05));
    seatDeathOnGround(rig, smooth(t, 0.25, 0.78));
  } else if (clipName === 'death_4') {
    // 4. Hydraulic leg-buckle crumple
    const f = impactFall(t, 0.06, 0.68, 0.07);
    const twitch = bell(t, 0.78, 1.02) * Math.sin(t * 28) * 0.22;
    j.pelvis.position.set(-f * 0.06, 0.90 - f * 0.56, f * 0.04);
    j.pelvis.rotation.set(f * 0.42, -f * 0.18, -f * 0.28);
    j.waist.rotation.set(f * 0.56, -f * 0.22, -f * 0.16);
    j.head.rotation.set(f * 0.38, -f * 0.26, -f * 0.12);
    j.thighR.rotation.set(-0.36 - f * 0.92, 0.26, -0.14);
    j.shinR.rotation.set(0.60 + f * 1.48, 0, 0);
    j.footR.rotation.set(-0.24 - f * 0.25, 0, 0.12);
    j.thighL.rotation.set(-0.36 - f * 0.78, -0.26, 0.14);
    j.shinL.rotation.set(0.60 + f * 1.38, 0, 0);
    j.footL.rotation.set(-0.24 - f * 0.22, 0, -0.12);
    j.upperArmR.rotation.set(-0.14 + f * 0.48, 0, -0.24 - f * 0.24);
    j.forearmR.rotation.set(-0.82 + f * 0.55, 0, 0);
    j.upperArmL.rotation.set(0.02 + f * 0.52, 0, 0.20 + f * 0.18);
    j.forearmL.rotation.set(-0.86 + f * 0.48 + twitch, 0, 0);
    setClawCurl(rig, 0.42 + twitch, 0.08);
    fx.sawRpm = Math.max(0, 1 - f * 1.4);
    fx.muzzleGlow = Math.max(0, 0.4 * (1 - f));
    fx.visorGlow = Math.max(0.05, 1 - smooth(t, 0.55, 1.10));
    seatDeathOnGround(rig, smooth(t, 0.18, 0.68));
  } else if (clipName === 'death_explode') {
    // 5. Core overload shudder + ballistic radial wreckage burst!
    const explodeAt = 0.30;
    const sh = t < explodeAt ? Math.sin(t * 78) * 0.045 * (t / explodeAt) : 0;
    const tauExp = Math.max(0, t - explodeAt);
    const burst = smooth(t, explodeAt, explodeAt + 0.18);

    fx.explodeFlash = t < explodeAt
      ? (t / explodeAt) * 1.5
      : Math.max(0, 5.5 * Math.exp(-tauExp * 6.5));
    fx.sawRpm = t < explodeAt ? 5.5 : Math.max(0, 4.0 * Math.exp(-tauExp * 2.2));
    fx.muzzleGlow = t < explodeAt ? 2.5 : Math.max(0, 3.0 * Math.exp(-tauExp * 4.0));
    fx.visorGlow = t < explodeAt ? 2.2 : 0.05;

    j.pelvis.position.set(sh, 0.90 - smooth(tauExp, 0, 0.55) * 0.38, sh * 0.6);
    j.pelvis.rotation.set(-smooth(tauExp, 0, 0.65) * 0.42, smooth(tauExp, 0, 0.65) * 0.25, smooth(tauExp, 0, 0.65) * 0.32);
    j.thighR.rotation.set(-0.36 - smooth(tauExp, 0, 0.55) * 0.58, 0.24, -0.18);
    j.shinR.rotation.set(0.60 + smooth(tauExp, 0, 0.55) * 0.92, 0, 0);
    j.thighL.rotation.set(-0.36 - smooth(tauExp, 0, 0.55) * 0.42, -0.26, 0.24);
    j.shinL.rotation.set(0.60 + smooth(tauExp, 0, 0.55) * 0.72, 0, 0);

    if (tauExp > 0.01) {
      setPistonsVisible(rig, false);
      applyWorldBallistic(j.head, tauExp, 0.28, 2.35, 1.45, 0.18, 2.4, 1.6, 0.9);
      applyWorldBallistic(j.rack, tauExp, -0.32, 2.05, -1.55, 0.24, -2.1, 0.9, 0.8);
      applyWorldBallistic(j.reactor, tauExp, 0.18, 1.55, -1.85, 0.18, -1.8, -0.7, 0.5);
      applyWorldBallistic(j.shoulderR, tauExp, -1.65, 1.75, 0.48, 0.22, 1.4, -1.2, 2.6);
      applyWorldBallistic(j.shoulderL, tauExp, 1.72, 1.68, -0.35, 0.22, -1.1, 1.3, -2.4);
      j.waist.position.y += ballisticOffset(tauExp, 0, 0.95, 0.15, 0.34, 8.5)[1];
      j.waist.rotation.set(burst * 0.30, -burst * 0.36, burst * 0.24);
      setClawCurl(rig, 0.14, 0.14);
      seatDeathOnGround(rig, smooth(tauExp, 0.05, 0.40));
    }
  }

  // Update dynamic hydraulic pistons (only when connected — hidden during scattered explosion!)
  if (clipName !== 'death_explode' || t <= 0.31) {
    rig.updatePistons();
  }
  return fx;
}

/** Bake all 14 Rigger B clips into standard Three.js `AnimationClip[]` for `AnimationMixer`. */
export function buildRiggerBClips(rig: RiggerBRig, fps = 24): THREE.AnimationClip[] {
  const clips: THREE.AnimationClip[] = [];
  for (const meta of RIGGER_B_CLIPS) {
    const count = Math.max(2, Math.ceil(meta.duration * fps) + 1);
    const times: number[] = [];
    const posBuf = new Map<string, number[]>();
    const quatBuf = new Map<string, number[]>();

    for (const [name] of getNamedJoints(rig)) {
      posBuf.set(name, []);
      quatBuf.set(name, []);
    }

    for (let i = 0; i < count; i++) {
      const t = (i / (count - 1)) * meta.duration;
      times.push(t);
      evaluateRiggerBClip(rig, meta.name, t);
      for (const [name, obj] of getNamedJoints(rig)) {
        posBuf.get(name)!.push(obj.position.x, obj.position.y, obj.position.z);
        quatBuf.get(name)!.push(obj.quaternion.x, obj.quaternion.y, obj.quaternion.z, obj.quaternion.w);
      }
    }

    const tracks: THREE.KeyframeTrack[] = [];
    for (const [name, obj] of getNamedJoints(rig)) {
      const targetName = obj.name || name;
      if (!obj.name) obj.name = targetName;
      tracks.push(new THREE.VectorKeyframeTrack(`${targetName}.position`, times, posBuf.get(name)!));
      tracks.push(new THREE.QuaternionKeyframeTrack(`${targetName}.quaternion`, times, quatBuf.get(name)!));
    }
    clips.push(new THREE.AnimationClip(meta.name, meta.duration, tracks));
  }
  resetRiggerBToRest(rig);
  evaluateRiggerBClip(rig, 'turnaround', 0);
  return clips;
}
