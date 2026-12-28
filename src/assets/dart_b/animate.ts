/**
 * Dart B (Rifle Trooper) — Full Locomotion, Task & 5-Variant Death Animation Rig.
 *
 * Uses analytical 2-bone sagittal leg IK (`solveSagittalLegIK`, `sampleFootCycle`,
 * `maxHipYForReach` from `../rigkit.ts`) for physically grounded footfalls with zero
 * foot sliding, live hydraulic leg piston tracking, two-handed rifle grip locking (plus
 * detached drum-mag swap during `reload`), rapid ballistic bursts during `attack`,
 * 5 grounded/ballistic death variants (hiding `'piston'` linkage groups during scatter),
 * FX telemetry (`muzzleGlow`, `visorGlow`, `explodeFlash`, `auraGlow`), and a standard
 * `THREE.AnimationClip[]` baker via `bakeForgeClips`.
 */
import * as THREE from 'three';
import {
  applyWorldBallistic,
  bakeForgeClips,
  resetRigToRest,
  seatDeathOnGround,
  setPistonsVisible,
  snapshotRigRest,
  type ForgeClipMeta,
  type ForgeFxState,
} from '../forge-kit.ts';
import {
  bell,
  impactFall,
  maxHipYForReach,
  sampleFootCycle,
  smooth,
  solveSagittalLegIK,
} from '../rigkit.ts';
import {
  DART_B_FOOT_REST,
  DART_B_HALF_TOE_LEN,
  DART_B_HIP_OFFSET_Y,
  DART_B_HIP_REST,
  DART_B_KNEE_REST,
  DART_B_PELVIS_REST_Y,
  DART_B_SOLE_HEIGHT,
  type DartBFxRefs,
  type DartBRig,
} from './build.ts';

export type DartBClipName =
  | 'turnaround'
  | 'idle'
  | 'walk'
  | 'run'
  | 'aim'
  | 'reload'
  | 'attack'
  | 'death'
  | 'death_2'
  | 'death_3'
  | 'death_4'
  | 'death_explode';

// Exact locomotion parameters matching stance-phase ground speed for zero treadmill slide
const WALK_DUR = 0.90;
const WALK_STANCE = 0.60;
const WALK_HALF_STRIDE = 0.28;

const RUN_DUR = 0.56;
const RUN_STANCE = 0.50;
const RUN_HALF_STRIDE = 0.42;

export const DART_B_CLIPS: readonly ForgeClipMeta[] = [
  { name: 'turnaround', label: 'Turnaround', category: 'ref', duration: 1.0, loop: true, groundSpeed: 0 },
  { name: 'idle', label: 'Idle', category: 'locomotion', duration: 2.6, loop: true, groundSpeed: 0 },
  {
    name: 'walk',
    label: 'Walk',
    category: 'locomotion',
    duration: WALK_DUR,
    loop: true,
    groundSpeed: (2 * WALK_HALF_STRIDE) / (WALK_DUR * WALK_STANCE),
  },
  {
    name: 'run',
    label: 'Run',
    category: 'locomotion',
    duration: RUN_DUR,
    loop: true,
    groundSpeed: (2 * RUN_HALF_STRIDE) / (RUN_DUR * RUN_STANCE),
  },
  { name: 'aim', label: 'Kneeling Aim', category: 'task', duration: 2.2, loop: true, groundSpeed: 0 },
  { name: 'reload', label: 'Reload', category: 'task', duration: 1.8, loop: true, groundSpeed: 0 },
  { name: 'attack', label: 'Burst Fire', category: 'task', duration: 1.2, loop: true, groundSpeed: 0 },
  { name: 'death', label: 'Fall Forward', category: 'death', duration: 1.35, loop: false, groundSpeed: 0 },
  { name: 'death_2', label: 'Blowback', category: 'death', duration: 1.35, loop: false, groundSpeed: 0 },
  { name: 'death_3', label: 'Spin Out', category: 'death', duration: 1.35, loop: false, groundSpeed: 0 },
  { name: 'death_4', label: 'Crumple', category: 'death', duration: 1.35, loop: false, groundSpeed: 0 },
  { name: 'death_explode', label: 'Explode', category: 'death', duration: 1.45, loop: false, groundSpeed: 0 },
];

const _wGrip = new THREE.Vector3();
const _wElbowR = new THREE.Vector3();
const _wElbowL = new THREE.Vector3();
const _wFore = new THREE.Vector3();
const _wMag = new THREE.Vector3();
const _qWorld = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();

function getFx(rig: DartBRig): DartBFxRefs | undefined {
  return rig.root.userData.dartBFx as DartBFxRefs | undefined;
}

function lockRifleHands(
  rig: DartBRig,
  fx: DartBFxRefs | undefined,
  gripWorld: [number, number, number],
  aimEuler: [number, number, number],
  elbowRWorld: [number, number, number],
  elbowLWorld: [number, number, number],
  leftTargetOverride?: THREE.Vector3,
): void {
  const j = rig.joints;
  if (!fx) return;
  rig.root.updateMatrixWorld(true);
  _wGrip.set(...gripWorld);
  _wElbowR.set(...elbowRWorld);
  _wElbowL.set(...elbowLWorld);
  fx.rightHandIK(_wGrip, _wElbowR);

  rig.root.updateMatrixWorld(true);
  _qWorld.setFromEuler(new THREE.Euler(aimEuler[0], aimEuler[1], aimEuler[2], 'YXZ'));
  j.handR.quaternion.identity();
  j.forearmR.updateMatrixWorld(true);
  j.forearmR.getWorldQuaternion(_qParentInv).invert();
  j.handR.quaternion.copy(_qParentInv.multiply(_qWorld));
  j.rifle.quaternion.identity();

  rig.root.updateMatrixWorld(true);
  const lt = leftTargetOverride ?? fx.foregripAnchor.getWorldPosition(_wFore);
  fx.leftHandIK(lt, _wElbowL);
  j.handL.quaternion.set(-0.22, -0.32, 0.14, 0.91).normalize();
}

function solveGroundedBiped(
  rig: DartBRig,
  phase: number,
  stanceFrac: number,
  halfStride: number,
  lift: number,
  heelStrikePitch: number,
  toeOffPitch: number,
  desiredHipDrop: number,
  bobAmp: number,
  swayX: number,
): void {
  const j = rig.joints;
  const fL = sampleFootCycle(phase, {
    stanceFrac,
    halfStride,
    centerZ: 0.0,
    restY: DART_B_SOLE_HEIGHT,
    lift,
    heelStrikePitch,
    toeOffPitch,
  });
  const fR = sampleFootCycle(phase + 0.5, {
    stanceFrac,
    halfStride,
    centerZ: 0.0,
    restY: DART_B_SOLE_HEIGHT,
    lift,
    heelStrikePitch,
    toeOffPitch,
  });

  // Add pitch clearance so tilted heel-strike / toe-off sole edges never dip below y = 0
  const yL = fL.y + Math.abs(Math.sin(fL.pitch)) * DART_B_HALF_TOE_LEN;
  const yR = fR.y + Math.abs(Math.sin(fR.pitch)) * DART_B_HALF_TOE_LEN;

  const hipZ = 0.0;
  const maxY_L = maxHipYForReach(DART_B_HIP_REST, DART_B_KNEE_REST, DART_B_FOOT_REST, hipZ, fL.z, yL, 0.988);
  const maxY_R = maxHipYForReach(DART_B_HIP_REST, DART_B_KNEE_REST, DART_B_FOOT_REST, hipZ, fR.z, yR, 0.988);
  const hipTargetY = Math.min(maxY_L, maxY_R, DART_B_PELVIS_REST_Y + DART_B_HIP_OFFSET_Y - desiredHipDrop + bobAmp * Math.cos(phase * Math.PI * 4));

  j.pelvis.position.set(swayX * Math.sin(phase * Math.PI * 2), hipTargetY - DART_B_HIP_OFFSET_Y, hipZ);
  j.pelvis.rotation.set(0, -0.06 * Math.sin(phase * Math.PI * 2), -0.025 * Math.sin(phase * Math.PI * 2));

  // Forward humanoid knees use bendSign = -1 in solveSagittalLegIK
  const ikL = solveSagittalLegIK(DART_B_HIP_REST, DART_B_KNEE_REST, DART_B_FOOT_REST, hipTargetY, hipZ, yL, fL.z, -1, fL.pitch);
  const ikR = solveSagittalLegIK(DART_B_HIP_REST, DART_B_KNEE_REST, DART_B_FOOT_REST, hipTargetY, hipZ, yR, fR.z, -1, fR.pitch);

  j.thighL.rotation.set(ikL.hipRx, 0, 0.04);
  j.shinL.rotation.set(ikL.kneeRx, 0, 0);
  j.footL.rotation.set(ikL.footRx, 0, -0.04);

  j.thighR.rotation.set(ikR.hipRx, 0, -0.04);
  j.shinR.rotation.set(ikR.kneeRx, 0, 0);
  j.footR.rotation.set(ikR.footRx, 0, 0.04);
}

export function resetDartBToRest(rig: DartBRig): void {
  resetRigToRest(rig);
  const fx = getFx(rig);
  if (fx) {
    fx.muzzleFlash.visible = false;
    for (const f of fx.thrusterFlames) f.visible = false;
    fx.thrusterGlowMat.emissiveIntensity = 0.45;
    fx.visorMat.emissiveIntensity = 1.35;
    fx.ventMat.emissiveIntensity = 0.85;
    fx.muzzleTipMat.emissiveIntensity = 0.85;
  }
  rig.joints.drumMag.position.set(0, -0.048, 0.175);
  rig.joints.drumMag.rotation.set(0, 0, 0);
}

export function evaluateDartBClip(rig: DartBRig, clipName: string, timeSec: number): ForgeFxState {
  snapshotRigRest(rig);
  resetDartBToRest(rig);
  const j = rig.joints;
  const fx = getFx(rig);

  const fxState: ForgeFxState = {
    toolRpm: 0,
    muzzleGlow: 0,
    visorGlow: 1.0,
    explodeFlash: 0,
    auraGlow: 0,
  };

  if (clipName === 'turnaround') {
    rig.setPose('turnaround');
    return fxState;
  }

  if (clipName === 'idle') {
    const p = ((timeSec / 2.6) % 1 + 1) % 1;
    const breath = Math.sin(p * Math.PI * 2);
    const look = Math.sin(p * Math.PI * 2 + 0.8);
    rig.setPose('idle');
    j.pelvis.position.y += breath * 0.012;
    j.torso.rotation.x += breath * 0.018;
    j.head.rotation.y += look * 0.14;
    j.head.rotation.x += breath * 0.025;
    j.wingR.rotation.z = -0.02 + breath * 0.015;
    j.wingL.rotation.z = 0.02 - breath * 0.015;
    // Re-lock rifle slightly bobbing with breathing
    lockRifleHands(
      rig,
      fx,
      [-0.16, 1.15 + breath * 0.014, 0.29],
      [0.22 - breath * 0.02, 0.64, 0],
      [-0.48, 1.14, -0.02],
      [0.42, 1.12, 0.24],
    );
    fxState.visorGlow = 0.92 + 0.12 * breath;
    rig.updatePistons();
    return fxState;
  }

  if (clipName === 'walk') {
    const phase = ((timeSec / WALK_DUR) % 1 + 1) % 1;
    const bob = Math.cos(phase * Math.PI * 4);
    solveGroundedBiped(rig, phase, WALK_STANCE, WALK_HALF_STRIDE, 0.13, -0.22, 0.26, 0.045, 0.024, 0.022);
    j.waist.rotation.set(0.08, 0.06 * Math.sin(phase * Math.PI * 2), 0);
    j.torso.rotation.set(0.07, 0.05 * Math.sin(phase * Math.PI * 2), 0);
    j.head.rotation.set(-0.10, -0.06 * Math.sin(phase * Math.PI * 2), 0);
    j.wingR.rotation.set(0.05, -0.05, -0.02 + bob * 0.015);
    j.wingL.rotation.set(0.05, 0.05, 0.02 - bob * 0.015);
    const hipY = j.pelvis.position.y;
    lockRifleHands(
      rig,
      fx,
      [-0.15, hipY + 0.22 + bob * 0.015, 0.30],
      [0.20, 0.60 + 0.04 * Math.sin(phase * Math.PI * 2), 0],
      [-0.46, hipY + 0.20, 0.0],
      [0.40, hipY + 0.19, 0.26],
    );
    rig.updatePistons();
    return fxState;
  }

  if (clipName === 'run') {
    const phase = ((timeSec / RUN_DUR) % 1 + 1) % 1;
    const bob = Math.cos(phase * Math.PI * 4);
    solveGroundedBiped(rig, phase, RUN_STANCE, RUN_HALF_STRIDE, 0.22, -0.32, 0.38, 0.095, 0.042, 0.032);
    j.waist.rotation.set(0.18, 0.11 * Math.sin(phase * Math.PI * 2), 0);
    j.torso.rotation.set(0.22, 0.08 * Math.sin(phase * Math.PI * 2), 0);
    j.head.rotation.set(-0.30, -0.10 * Math.sin(phase * Math.PI * 2), 0);
    j.wingR.rotation.set(0.12, -0.14, -0.05 + bob * 0.02);
    j.wingL.rotation.set(0.12, 0.14, 0.05 - bob * 0.02);
    const hipY = j.pelvis.position.y;
    lockRifleHands(
      rig,
      fx,
      [-0.14, hipY + 0.22 + bob * 0.02, 0.36],
      [0.20, 0.50 + 0.05 * Math.sin(phase * Math.PI * 2), 0],
      [-0.46, hipY + 0.21, 0.06],
      [0.42, hipY + 0.21, 0.30],
    );
    if (fx) {
      for (const f of fx.thrusterFlames) {
        f.visible = true;
        const flick = 0.85 + 0.22 * Math.sin(timeSec * 36);
        f.scale.set(0.85, flick * 1.15, 0.85);
      }
      fx.thrusterGlowMat.emissiveIntensity = 1.9;
    }
    fxState.auraGlow = 0.85;
    rig.updatePistons();
    return fxState;
  }

  if (clipName === 'aim') {
    const p = ((timeSec / 2.2) % 1 + 1) % 1;
    const sweep = Math.sin(p * Math.PI * 2);
    const breath = Math.sin(p * Math.PI * 4);
    rig.setPose('aim');
    j.waist.rotation.y += sweep * 0.12;
    j.torso.rotation.x += breath * 0.008;
    j.head.rotation.y += sweep * 0.10;
    lockRifleHands(
      rig,
      fx,
      [-0.18 + sweep * 0.02, 0.90 + breath * 0.006, 0.28],
      [breath * 0.01, 0.05 + sweep * 0.18, 0],
      [-0.48, 0.80, 0.05],
      [0.32, 0.84, 0.36],
    );
    fxState.visorGlow = 1.25;
    rig.updatePistons();
    return fxState;
  }

  if (clipName === 'reload') {
    const t = Math.max(0, Math.min(1.8, timeSec % 1.8));
    rig.setPose('idle');
    const detach = smooth(t, 0.25, 0.65);
    const drop = bell(t, 0.45, 1.05);
    const seat = 1 - smooth(t, 1.05, 1.48);
    const magOut = Math.max(detach * (1 - smooth(t, 0.72, 1.18)), seat * smooth(t, 0.65, 1.05));
    const slap = bell(t, 1.46, 1.66);

    j.torso.rotation.x = 0.12 * magOut;
    j.head.rotation.x = 0.24 * magOut;
    j.head.rotation.y = 0.18 * magOut;

    // Drum mag physically detaches downward-left, disappears briefly for swap, seats back with slap!
    j.drumMag.position.set(-0.04 * drop, -0.048 - 0.24 * magOut - 0.16 * drop, 0.175 + 0.05 * drop);
    j.drumMag.rotation.set(0.55 * magOut, 0, -0.45 * magOut);

    rig.root.updateMatrixWorld(true);
    let leftTarget: THREE.Vector3 | undefined;
    if (t > 0.18 && t < 1.56) {
      j.drumMag.getWorldPosition(_wMag);
      _wMag.y -= 0.04;
      leftTarget = _wMag;
    }
    lockRifleHands(
      rig,
      fx,
      [-0.14, 1.17 + 0.04 * slap, 0.30],
      [0.26 - 0.22 * magOut + 0.08 * slap, 0.56, 0.14 * magOut],
      [-0.46, 1.14, -0.02],
      [0.36, 1.08 - 0.14 * drop, 0.26],
      leftTarget,
    );
    fxState.visorGlow = 1.0;
    rig.updatePistons();
    return fxState;
  }

  if (clipName === 'attack') {
    const t = ((timeSec % 1.2) + 1.2) % 1.2;
    rig.setPose('aim');
    // 3-round rapid ballistic burst!
    const b1 = bell(t, 0.12, 0.28);
    const b2 = bell(t, 0.38, 0.54);
    const b3 = bell(t, 0.64, 0.80);
    const kick = Math.max(b1, b2, b3);
    const kickBack = kick * 0.075;
    const muzzleUp = kick * 0.06;

    j.torso.rotation.x -= kick * 0.045;
    j.head.rotation.x -= kick * 0.02;
    lockRifleHands(
      rig,
      fx,
      [-0.18, 0.90 + kick * 0.018, 0.28 - kickBack],
      [-muzzleUp, 0.05, 0],
      [-0.48, 0.80, 0.05 - kickBack * 0.5],
      [0.32, 0.84, 0.36 - kickBack * 0.6],
    );
    if (fx) {
      fx.muzzleFlash.visible = kick > 0.22;
      const fs = 0.72 + kick * 0.65;
      fx.muzzleFlash.scale.set(fs, fs, fs * (0.9 + 0.35 * Math.sin(timeSec * 80)));
      fx.muzzleTipMat.emissiveIntensity = 0.85 + kick * 2.4;
      fx.ventMat.emissiveIntensity = 0.85 + kick * 1.6;
      for (const f of fx.thrusterFlames) {
        f.visible = true;
        f.scale.set(0.55 + kick * 0.25, 0.65 + kick * 0.35, 0.55 + kick * 0.25);
      }
      fx.thrusterGlowMat.emissiveIntensity = 1.2 + kick * 0.8;
    }
    fxState.muzzleGlow = kick;
    fxState.visorGlow = 1.3 + kick * 0.4;
    fxState.auraGlow = 0.35 + kick * 0.4;
    rig.updatePistons();
    return fxState;
  }

  // ============================================================
  // 5 DEATH VARIANTS (all settled flush on y = 0)
  // ============================================================
  if (clipName === 'death') {
    // Fall Forward face-first
    const fall = impactFall(timeSec, 0.14, 0.72, 0.07);
    const collapse = smooth(timeSec, 0.0, 0.35);
    j.pelvis.position.set(0, 0.91 - fall * 0.76, fall * 0.45);
    j.pelvis.rotation.set(fall * 1.48, 0, 0.06 * fall);
    j.waist.rotation.set(0.18 * fall, 0, 0);
    j.torso.rotation.set(0.12 * collapse, 0, 0);
    j.head.rotation.set(-0.28 * fall, 0.25 * fall, 0);
    j.thighL.rotation.set(-0.45 * collapse + 0.38 * fall, 0, 0.12 * fall);
    j.shinL.rotation.set(0.52 * collapse, 0, 0);
    j.thighR.rotation.set(-0.25 * collapse + 0.18 * fall, 0, -0.10 * fall);
    j.shinR.rotation.set(0.45 * collapse, 0, 0);
    j.upperArmR.rotation.set(-0.6 * fall, 0, -0.45 * fall);
    j.upperArmL.rotation.set(-0.9 * fall, 0, 0.45 * fall);
    fxState.visorGlow = Math.max(0.08, 1 - smooth(timeSec, 0.35, 0.95));
    rig.updatePistons();
    seatDeathOnGround(rig, smooth(timeSec, 0.48, 0.78));
    return fxState;
  }

  if (clipName === 'death_2') {
    // Heavy Blowback onto back
    const fall = impactFall(timeSec, 0.08, 0.68, 0.09);
    const recoil = bell(timeSec, 0.0, 0.28);
    j.pelvis.position.set(0, 0.91 - fall * 0.74, -fall * 0.52);
    j.pelvis.rotation.set(-fall * 1.54, 0, -0.05 * fall);
    j.waist.rotation.set(-0.22 * recoil, 0, 0);
    j.torso.rotation.set(-0.18 * recoil, 0, 0);
    j.head.rotation.set(-0.35 * recoil + 0.22 * fall, -0.35 * fall, 0);
    j.thighL.rotation.set(-0.28 * fall, 0, 0.18 * fall);
    j.shinL.rotation.set(0.32 * fall, 0, 0);
    j.thighR.rotation.set(-0.16 * fall, 0, -0.22 * fall);
    j.shinR.rotation.set(0.24 * fall, 0, 0);
    j.upperArmR.rotation.set(-1.1 * fall, 0, -0.55 * fall);
    j.upperArmL.rotation.set(-1.3 * fall, 0, 0.62 * fall);
    fxState.visorGlow = Math.max(0.05, 1 - smooth(timeSec, 0.20, 0.75));
    rig.updatePistons();
    seatDeathOnGround(rig, smooth(timeSec, 0.42, 0.72));
    return fxState;
  }

  if (clipName === 'death_3') {
    // Spin Out collapse to side
    const fall = impactFall(timeSec, 0.16, 0.78, 0.06);
    const spin = smooth(timeSec, 0.0, 0.78);
    j.pelvis.position.set(0.28 * fall, 0.91 - fall * 0.75, -0.10 * fall);
    j.pelvis.rotation.set(0.25 * fall, spin * 2.15, fall * 1.48);
    j.torso.rotation.set(0.20 * fall, 0.22 * spin, 0.10 * fall);
    j.head.rotation.set(0.25 * fall, -0.4 * spin, 0.25 * fall);
    j.thighL.rotation.set(-0.42 * fall, 0, 0.24 * fall);
    j.shinL.rotation.set(0.65 * fall, 0, 0);
    j.thighR.rotation.set(0.22 * fall, 0, -0.12 * fall);
    j.shinR.rotation.set(0.42 * fall, 0, 0);
    j.upperArmR.rotation.set(-0.4 * fall, 0, -0.6 * fall);
    j.upperArmL.rotation.set(-0.8 * fall, 0, 0.75 * fall);
    fxState.visorGlow = Math.max(0.05, 1 - smooth(timeSec, 0.30, 0.88));
    rig.updatePistons();
    seatDeathOnGround(rig, smooth(timeSec, 0.50, 0.82));
    return fxState;
  }

  if (clipName === 'death_4') {
    // Kneeling Crumple slump
    const kneel = smooth(timeSec, 0.0, 0.42);
    const slump = impactFall(timeSec, 0.36, 0.96, 0.05);
    j.pelvis.position.set(0, 0.91 - kneel * 0.38 - slump * 0.36, slump * 0.22);
    j.pelvis.rotation.set(0.18 * kneel + 0.95 * slump, 0, -0.35 * slump);
    j.waist.rotation.set(0.32 * kneel + 0.24 * slump, 0, 0);
    j.torso.rotation.set(0.28 * kneel + 0.22 * slump, 0, 0);
    j.head.rotation.set(0.45 * kneel + 0.18 * slump, 0.3 * slump, 0);
    j.thighL.rotation.set(-1.12 * kneel, 0, 0.12);
    j.shinL.rotation.set(1.42 * kneel, 0, 0);
    j.thighR.rotation.set(-0.98 * kneel, 0, -0.12);
    j.shinR.rotation.set(1.38 * kneel, 0, 0);
    j.upperArmR.rotation.set(-0.35 * slump, 0, -0.32 * slump);
    j.upperArmL.rotation.set(-0.55 * slump, 0, 0.42 * slump);
    fxState.visorGlow = Math.max(0.04, 1 - smooth(timeSec, 0.42, 1.0));
    rig.updatePistons();
    seatDeathOnGround(rig, smooth(timeSec, 0.45, 0.98));
    return fxState;
  }

  if (clipName === 'death_explode') {
    const detAt = 0.34;
    const pre = smooth(timeSec, 0.0, detAt);
    const tau = Math.max(0, timeSec - detAt);
    const flash = bell(timeSec, detAt - 0.04, detAt + 0.24);
    fxState.explodeFlash = flash;
    fxState.visorGlow = timeSec < detAt ? 1.8 : 0.0;

    j.pelvis.position.set(0, 0.91 - pre * 0.08, 0);
    j.torso.rotation.set(-0.22 * pre, 0, 0);

    if (tau > 0) {
      // Hide piston linkage groups cleanly so detached limbs never spiderweb stretched rods!
      setPistonsVisible(rig, false);
      j.pelvis.position.set(0, Math.max(0.14, 0.83 - tau * 2.2), 0);
      j.pelvis.rotation.set(Math.min(1.45, tau * 3.1), 0.3 * Math.min(1, tau), 0.25 * Math.min(1, tau));
      applyWorldBallistic(j.head, tau, 0.35, 3.6, 0.85, 0.14, 4.2, 2.4, 3.1);
      applyWorldBallistic(j.jumpPack, tau, -0.45, 3.2, -1.65, 0.18, -3.5, 2.8, 1.8);
      applyWorldBallistic(j.wingR, tau, -1.85, 2.9, -0.95, 0.08, 2.6, 4.4, -3.8);
      applyWorldBallistic(j.wingL, tau, 1.95, 2.7, -0.80, 0.08, -2.4, -4.1, 3.4);
      applyWorldBallistic(j.upperArmR, tau, -1.65, 2.8, 0.95, 0.12, 3.2, -2.6, 2.9);
      applyWorldBallistic(j.upperArmL, tau, 1.72, 2.5, 1.12, 0.12, -2.9, 3.2, -2.4);
      applyWorldBallistic(j.thighR, tau, -0.95, 1.8, 0.55, 0.14, 2.1, -1.2, 1.8);
      applyWorldBallistic(j.thighL, tau, 0.98, 1.7, -0.45, 0.14, -2.0, 1.5, -1.7);
      seatDeathOnGround(rig, smooth(tau, 0.35, 0.95));
    } else {
      rig.updatePistons();
    }
    return fxState;
  }

  return fxState;
}

export function buildDartBClips(rig: DartBRig, fps = 16): THREE.AnimationClip[] {
  return bakeForgeClips(rig, DART_B_CLIPS, (r, name, t) => evaluateDartBClip(r as DartBRig, name, t), fps);
}
