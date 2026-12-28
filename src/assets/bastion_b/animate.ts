/**
 * Bastion B — Grounded 4-Legged IK Locomotion, Siege Task & 5-Variant Death Animation Rig.
 *
 * - Grounded alternating diagonal-pair quadruped gait (`FL+BR` vs `FR+BL`) using analytical
 *   `solve3DLegIK` + `sampleFootCycle` from `../rigkit.ts` so stance feet lock flat on `y = 0`
 *   with zero sliding even as pelvis bobs, pitches, and rolls.
 * - Stance-matched `groundSpeed = (2 * halfStride) / (duration * stanceFrac)`.
 * - Tasks: `siege_slam` (rear up + double ram smash + seismic shudder), `attack` (alternating
 *   demolition mortar recoil volley + core surge), `brace` (anchored siege crouch).
 * - 5 Death variants (`death`, `death_2`, `death_3`, `death_4`, `death_explode`) settled flush
 *   on `y = 0` via `seatDeathOnGround`; `death_explode` hides `'piston'` groups and scatters
 *   parts with world-space `applyWorldBallistic`.
 * - Exports `BASTION_B_CLIPS`, `evaluateBastionBClip`, `resetBastionBToRest`, `buildBastionBClips`.
 */
import * as THREE from 'three';
import {
  type ForgeClipMeta,
  type ForgeFxState,
  applyWorldBallistic,
  bakeForgeClips,
  resetRigToRest,
  seatDeathOnGround,
  setPistonsVisible,
  snapshotRigRest,
} from '../forge-kit.ts';
import {
  bell,
  impactFall,
  sampleFootCycle,
  smooth,
  solve3DLegIK,
} from '../rigkit.ts';
import {
  BASTION_B_LEGS,
  BASTION_B_PELVIS_Y,
  BASTION_B_SOLE_HEIGHT,
  type BastionBRig,
  type BastionLegId,
} from './build.ts';

export type BastionBClipName =
  | 'turnaround'
  | 'idle'
  | 'walk'
  | 'run'
  | 'siege_slam'
  | 'attack'
  | 'brace'
  | 'death'
  | 'death_2'
  | 'death_3'
  | 'death_4'
  | 'death_explode';

const WALK_DUR = 1.08;
const WALK_STANCE = 0.62;
const WALK_HALF_STRIDE = 0.24;

const RUN_DUR = 0.68;
const RUN_STANCE = 0.54;
const RUN_HALF_STRIDE = 0.30;

export const BASTION_B_CLIPS: readonly ForgeClipMeta[] = [
  { name: 'turnaround', label: 'Turnaround', category: 'ref', duration: 1.0, loop: true, groundSpeed: 0 },
  { name: 'idle', label: 'Idle', category: 'locomotion', duration: 3.0, loop: true, groundSpeed: 0 },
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
  { name: 'siege_slam', label: 'Siege Slam', category: 'task', duration: 2.0, loop: true, groundSpeed: 0 },
  { name: 'attack', label: 'Mortar Volley', category: 'task', duration: 1.2, loop: true, groundSpeed: 0 },
  { name: 'brace', label: 'Siege Brace', category: 'task', duration: 1.8, loop: true, groundSpeed: 0 },
  { name: 'death', label: 'Fall Fwd', category: 'death', duration: 1.4, loop: false, groundSpeed: 0 },
  { name: 'death_2', label: 'Blowback', category: 'death', duration: 1.4, loop: false, groundSpeed: 0 },
  { name: 'death_3', label: 'Side Roll', category: 'death', duration: 1.4, loop: false, groundSpeed: 0 },
  { name: 'death_4', label: 'Crumple', category: 'death', duration: 1.4, loop: false, groundSpeed: 0 },
  { name: 'death_explode', label: 'Explode', category: 'death', duration: 1.55, loop: false, groundSpeed: 0 },
];

const HALF_TOE_LEN = 0.24;
const EXPLODE_AT = 0.42;

const _pPos = new THREE.Vector3();
const _pQuat = new THREE.Quaternion();
const _pQuatInv = new THREE.Quaternion();
const _hLocal = new THREE.Vector3();
const _hWorld = new THREE.Vector3();

function legJoints(rig: BastionBRig, id: BastionLegId) {
  const j = rig.joints;
  return {
    thigh: j[`thigh${id}`],
    shin: j[`shin${id}`],
    foot: j[`foot${id}`],
  };
}

/**
 * Solve all 4 spider-mech legs in world space so stance feet stay pinned flat on `y = 0`
 * regardless of pelvis heave, pitch, roll, or yaw.
 */
function solveAllLegsIK(
  rig: BastionBRig,
  footTargets: Record<BastionLegId, { x: number; y: number; z: number; pitch: number }>,
): void {
  const pelvis = rig.joints.pelvis;
  _pPos.copy(pelvis.position);
  _pQuat.copy(pelvis.quaternion);
  _pQuatInv.copy(_pQuat).invert();

  for (const def of BASTION_B_LEGS) {
    const t = footTargets[def.id];
    _hLocal.set(def.hipWorld[0], def.hipWorld[1] - BASTION_B_PELVIS_Y, def.hipWorld[2]);
    _hWorld.copy(_hLocal).applyQuaternion(_pQuat).add(_pPos);
    const pitchClearance = Math.abs(Math.sin(t.pitch)) * HALF_TOE_LEN;
    const ik = solve3DLegIK(
      def.hipWorld,
      def.kneeWorld,
      def.footWorld,
      [_hWorld.x, _hWorld.y, _hWorld.z],
      [t.x, t.y + pitchClearance, t.z],
      def.poleDir,
      t.pitch,
    );
    const lg = legJoints(rig, def.id);
    lg.thigh.quaternion.copy(_pQuatInv).multiply(ik.qHip);
    lg.shin.quaternion.copy(ik.qKnee);
    lg.foot.quaternion.copy(ik.qFoot);
  }
}

function restFootTargets(): Record<BastionLegId, { x: number; y: number; z: number; pitch: number }> {
  return {
    FL: { x: BASTION_B_LEGS[0]!.footWorld[0], y: BASTION_B_SOLE_HEIGHT, z: BASTION_B_LEGS[0]!.footWorld[2], pitch: 0 },
    FR: { x: BASTION_B_LEGS[1]!.footWorld[0], y: BASTION_B_SOLE_HEIGHT, z: BASTION_B_LEGS[1]!.footWorld[2], pitch: 0 },
    BL: { x: BASTION_B_LEGS[2]!.footWorld[0], y: BASTION_B_SOLE_HEIGHT, z: BASTION_B_LEGS[2]!.footWorld[2], pitch: 0 },
    BR: { x: BASTION_B_LEGS[3]!.footWorld[0], y: BASTION_B_SOLE_HEIGHT, z: BASTION_B_LEGS[3]!.footWorld[2], pitch: 0 },
  };
}

export function resetBastionBToRest(rig: BastionBRig): void {
  resetRigToRest(rig);
  rig.updatePistons();
}

export function evaluateBastionBClip(
  rig: BastionBRig,
  clipName: string,
  timeSec: number,
): ForgeFxState {
  snapshotRigRest(rig);
  resetRigToRest(rig);
  const j = rig.joints;
  const fx: ForgeFxState = { toolRpm: 0, muzzleGlow: 0, visorGlow: 0.45, explodeFlash: 0, auraGlow: 0.35 };

  const meta = BASTION_B_CLIPS.find((c) => c.name === clipName);
  const dur = meta?.duration ?? 1.0;
  const t = meta?.loop ? ((timeSec % dur) + dur) % dur : Math.max(0, Math.min(dur, timeSec));
  const phase = t / dur;

  if (clipName === 'turnaround') {
    rig.setPose('turnaround');
    return fx;
  }

  // ----------------------------------------------------------
  // LOCOMOTION: idle, walk, run
  // ----------------------------------------------------------
  if (clipName === 'idle') {
    const w = phase * Math.PI * 2;
    const bob = Math.sin(w) * 0.028;
    const sway = Math.sin(w * 0.5) * 0.045;
    j.pelvis.position.y = BASTION_B_PELVIS_Y + bob;
    j.pelvis.rotation.set(Math.sin(w) * 0.015, 0, Math.cos(w) * 0.012);
    j.waist.rotation.y = sway;
    j.torso.rotation.x = Math.sin(w - 0.5) * 0.018;
    j.ramL.rotation.x = 0.48 + Math.sin(w) * 0.025;
    j.ramR.rotation.x = 0.48 + Math.sin(w) * 0.025;
    solveAllLegsIK(rig, restFootTargets());
    fx.visorGlow = 0.45 + 0.15 * Math.sin(w * 2);
    fx.auraGlow = 0.38 + 0.14 * Math.sin(w);
    rig.updatePistons();
    return fx;
  }

  if (clipName === 'walk' || clipName === 'run') {
    const isRun = clipName === 'run';
    const stance = isRun ? RUN_STANCE : WALK_STANCE;
    const halfStride = isRun ? RUN_HALF_STRIDE : WALK_HALF_STRIDE;
    const lift = isRun ? 0.24 : 0.15;
    const crouch = isRun ? 0.10 : 0.04;
    const bodyBob = isRun ? 0.055 : 0.032;

    const w = phase * Math.PI * 2;
    // Diagonal alternating gait: FL+BR = 0.0, FR+BL = 0.5
    const sFL = sampleFootCycle(phase, {
      stanceFrac: stance, halfStride, centerZ: BASTION_B_LEGS[0]!.footWorld[2],
      restY: BASTION_B_SOLE_HEIGHT, lift, heelStrikePitch: -0.10, toeOffPitch: 0.12,
    });
    const sFR = sampleFootCycle(phase + 0.5, {
      stanceFrac: stance, halfStride, centerZ: BASTION_B_LEGS[1]!.footWorld[2],
      restY: BASTION_B_SOLE_HEIGHT, lift, heelStrikePitch: -0.10, toeOffPitch: 0.12,
    });
    const sBL = sampleFootCycle(phase + 0.5, {
      stanceFrac: stance, halfStride, centerZ: BASTION_B_LEGS[2]!.footWorld[2],
      restY: BASTION_B_SOLE_HEIGHT, lift, heelStrikePitch: -0.10, toeOffPitch: 0.12,
    });
    const sBR = sampleFootCycle(phase, {
      stanceFrac: stance, halfStride, centerZ: BASTION_B_LEGS[3]!.footWorld[2],
      restY: BASTION_B_SOLE_HEIGHT, lift, heelStrikePitch: -0.10, toeOffPitch: 0.12,
    });

    j.pelvis.position.set(
      Math.sin(w) * (isRun ? 0.04 : 0.025),
      BASTION_B_PELVIS_Y - crouch + Math.abs(Math.sin(w * 2)) * bodyBob,
      Math.sin(w * 2) * (isRun ? 0.025 : 0.012),
    );
    j.pelvis.rotation.set(
      (isRun ? 0.08 : 0.03) + Math.sin(w * 2) * (isRun ? 0.04 : 0.02),
      Math.sin(w) * (isRun ? 0.06 : 0.035),
      Math.cos(w) * (isRun ? 0.045 : 0.025),
    );
    j.waist.rotation.y = -Math.sin(w) * (isRun ? 0.07 : 0.04);
    j.torso.rotation.set(Math.sin(w * 2 - 0.6) * (isRun ? 0.04 : 0.02), 0, -Math.cos(w) * 0.02);

    const ramSwing = Math.sin(w) * (isRun ? 0.10 : 0.05);
    j.ramL.rotation.set((isRun ? 0.36 : 0.48) + ramSwing, 0.08, 0);
    j.ramR.rotation.set((isRun ? 0.36 : 0.48) - ramSwing, -0.08, 0);

    solveAllLegsIK(rig, {
      FL: { x: BASTION_B_LEGS[0]!.footWorld[0], y: sFL.y, z: sFL.z, pitch: sFL.pitch },
      FR: { x: BASTION_B_LEGS[1]!.footWorld[0], y: sFR.y, z: sFR.z, pitch: sFR.pitch },
      BL: { x: BASTION_B_LEGS[2]!.footWorld[0], y: sBL.y, z: sBL.z, pitch: sBL.pitch },
      BR: { x: BASTION_B_LEGS[3]!.footWorld[0], y: sBR.y, z: sBR.z, pitch: sBR.pitch },
    });

    fx.visorGlow = isRun ? 0.72 : 0.50;
    fx.auraGlow = isRun ? 0.62 + 0.15 * Math.sin(w * 2) : 0.42;
    rig.updatePistons();
    return fx;
  }

  // ----------------------------------------------------------
  // TASKS: siege_slam, attack, brace
  // ----------------------------------------------------------
  if (clipName === 'siege_slam') {
    const rear = smooth(t, 0.0, 0.48) * (1 - smooth(t, 0.48, 0.62));
    const slam = impactFall(t, 0.48, 0.62, 0.14);
    const recover = smooth(t, 1.15, 1.92);
    const kSlam = slam * (1 - recover);
    const tremor = bell(t, 0.62, 1.05) * Math.sin(t * 72) * 0.025;

    j.pelvis.position.set(
      0,
      BASTION_B_PELVIS_Y + rear * 0.18 - kSlam * 0.24 + tremor,
      -rear * 0.08 + kSlam * 0.08,
    );
    j.pelvis.rotation.set(-rear * 0.22 + kSlam * 0.18 + tremor * 1.4, 0, 0);
    j.torso.rotation.set(-rear * 0.10 + kSlam * 0.08, 0, tremor * 0.8);

    const ramPitch = 0.48 - rear * 0.62 + kSlam * 0.62;
    const ramExt = 0.48 + kSlam * 0.14 - rear * 0.06;
    j.ramL.rotation.set(ramPitch, 0.06, 0);
    j.ramR.rotation.set(ramPitch, -0.06, 0);
    j.ramSlideL.position.z = ramExt;
    j.ramSlideR.position.z = ramExt;

    const flash = bell(t, 0.56, 1.02);
    fx.muzzleGlow = flash * 1.0;
    fx.auraGlow = 0.45 + rear * 0.55 + flash * 0.8;
    fx.visorGlow = 0.6 + flash * 0.6;
    fx.toolRpm = rear * 0.5 + flash * 1.0;

    solveAllLegsIK(rig, restFootTargets());
    rig.updatePistons();
    return fx;
  }

  if (clipName === 'attack') {
    const fireL = bell(t, 0.14, 0.36);
    const fireR = bell(t, 0.62, 0.84);
    const kickL = Math.pow(fireL, 0.7);
    const kickR = Math.pow(fireR, 0.7);
    const recoil = (kickL + kickR) * 0.10;

    j.pelvis.position.set(0, BASTION_B_PELVIS_Y - 0.05 - recoil * 0.35, -recoil * 0.6);
    j.pelvis.rotation.set(-recoil * 0.55, (kickR - kickL) * 0.05, 0);
    j.waist.rotation.y = (kickL - kickR) * 0.09;
    j.torso.rotation.x = -recoil * 0.35;

    j.ramL.rotation.set(0.24 - kickL * 0.14, 0.06, 0);
    j.ramR.rotation.set(0.24 - kickR * 0.14, -0.06, 0);
    j.ramSlideL.position.z = 0.54 - kickL * 0.18;
    j.ramSlideR.position.z = 0.54 - kickR * 0.18;

    fx.muzzleGlow = Math.max(fireL, fireR);
    fx.auraGlow = 0.55 + Math.max(fireL, fireR) * 0.75;
    fx.visorGlow = 0.75 + Math.max(fireL, fireR) * 0.5;
    solveAllLegsIK(rig, restFootTargets());
    rig.updatePistons();
    return fx;
  }

  if (clipName === 'brace') {
    const w = phase * Math.PI * 2;
    const settle = 0.20 + Math.sin(w) * 0.015;
    j.pelvis.position.y = BASTION_B_PELVIS_Y - settle;
    j.pelvis.rotation.set(0.05, 0, 0);
    j.torso.position.y = 0.15;
    j.ramL.rotation.set(0.68, 0.12, 0);
    j.ramR.rotation.set(0.68, -0.12, 0);
    solveAllLegsIK(rig, restFootTargets());
    fx.auraGlow = 0.62 + 0.22 * Math.sin(w);
    fx.visorGlow = 0.58;
    rig.updatePistons();
    return fx;
  }

  // ----------------------------------------------------------
  // 5 DEATH VARIANTS (all settled flush on y = 0!)
  // ----------------------------------------------------------
  if (clipName === 'death') {
    const f = impactFall(t, 0.12, 0.78, 0.09);
    const buckle = smooth(t, 0.0, 0.60);
    j.pelvis.position.set(0, BASTION_B_PELVIS_Y - f * 0.52, f * 0.14);
    j.pelvis.rotation.set(f * 0.56, f * 0.08, f * 0.05);
    j.torso.rotation.set(f * 0.22, -f * 0.08, 0);
    j.ramL.rotation.x = 0.48 + f * 0.45;
    j.ramR.rotation.x = 0.48 + f * 0.42;
    for (const def of BASTION_B_LEGS) {
      const lg = legJoints(rig, def.id);
      lg.thigh.rotation.set(buckle * 0.15 * def.sz, 0, -buckle * 0.55 * def.sx);
      lg.shin.rotation.set(-buckle * 0.10, 0, buckle * 0.40 * def.sx);
    }
    fx.visorGlow = Math.max(0, 0.65 * (1 - smooth(t, 0.2, 0.95)));
    fx.auraGlow = Math.max(0, 0.45 * (1 - smooth(t, 0.3, 1.1)));
    rig.updatePistons();
    seatDeathOnGround(rig, Math.min(1, f * 1.1));
    return fx;
  }

  if (clipName === 'death_2') {
    const f = impactFall(t, 0.10, 0.76, 0.11);
    const kick = smooth(t, 0.08, 0.62);
    j.pelvis.position.set(0, BASTION_B_PELVIS_Y - f * 0.50, -f * 0.24);
    j.pelvis.rotation.set(-f * 0.68, -f * 0.12, f * 0.06);
    j.torso.rotation.set(-f * 0.25, f * 0.14, 0);
    j.ramL.rotation.x = 0.48 - f * 0.42;
    j.ramR.rotation.x = 0.48 - f * 0.36;
    for (const def of BASTION_B_LEGS) {
      const lg = legJoints(rig, def.id);
      if (def.sz > 0) {
        lg.thigh.rotation.set(-kick * 0.45, 0, -kick * 0.35 * def.sx);
        lg.shin.rotation.set(kick * 0.28, 0, 0);
      } else {
        lg.thigh.rotation.set(kick * 0.20, 0, -kick * 0.65 * def.sx);
        lg.shin.rotation.set(-kick * 0.20, 0, kick * 0.45 * def.sx);
      }
    }
    fx.visorGlow = Math.max(0, 0.55 * (1 - smooth(t, 0.15, 0.85)));
    fx.auraGlow = Math.max(0, 0.40 * (1 - smooth(t, 0.2, 1.0)));
    rig.updatePistons();
    seatDeathOnGround(rig, Math.min(1, f * 1.1));
    return fx;
  }

  if (clipName === 'death_3') {
    const f = impactFall(t, 0.14, 0.82, 0.10);
    j.pelvis.position.set(-f * 0.18, BASTION_B_PELVIS_Y - f * 0.42, 0);
    j.pelvis.rotation.set(f * 0.16, -f * 0.38, f * 1.12);
    j.torso.rotation.set(0, f * 0.24, f * 0.22);
    j.ramL.rotation.x = 0.48 + f * 0.22;
    j.ramR.rotation.x = 0.48 + f * 0.40;
    for (const def of BASTION_B_LEGS) {
      const lg = legJoints(rig, def.id);
      const side = def.sx < 0 ? 1 : -1;
      lg.thigh.rotation.set(f * 0.12 * def.sz, 0, f * side * 0.45);
      lg.shin.rotation.set(0, 0, -f * side * 0.30);
    }
    fx.visorGlow = Math.max(0, 0.6 * (1 - smooth(t, 0.25, 0.9)));
    fx.auraGlow = Math.max(0, 0.5 * (1 - smooth(t, 0.35, 1.05)));
    rig.updatePistons();
    seatDeathOnGround(rig, Math.min(1, f * 1.1));
    return fx;
  }

  if (clipName === 'death_4') {
    const shudder = bell(t, 0.0, 0.36) * Math.sin(t * 78) * 0.035;
    const f = impactFall(t, 0.30, 0.86, 0.08);
    j.pelvis.position.set(shudder, BASTION_B_PELVIS_Y - f * 0.56, 0);
    j.pelvis.rotation.set(shudder * 1.5, 0, -shudder * 1.2);
    j.torso.position.y = 0.18 - f * 0.08;
    j.torso.rotation.set(f * 0.08, f * 0.06, -f * 0.06);
    j.ramL.rotation.set(0.48 + f * 0.32, 0.22 * f, 0);
    j.ramR.rotation.set(0.48 + f * 0.30, -0.22 * f, 0);
    // All 4 legs splay outward symmetrically flat!
    for (const def of BASTION_B_LEGS) {
      const lg = legJoints(rig, def.id);
      lg.thigh.rotation.set(f * 0.28 * def.sz, 0, -f * 0.62 * def.sx);
      lg.shin.rotation.set(-f * 0.15 * def.sz, 0, f * 0.54 * def.sx);
    }
    fx.auraGlow = bell(t, 0.0, 0.38) * 1.4;
    fx.visorGlow = Math.max(0, 0.7 * (1 - smooth(t, 0.32, 0.88)));
    rig.updatePistons();
    seatDeathOnGround(rig, Math.min(1, f * 1.1));
    return fx;
  }

  if (clipName === 'death_explode') {
    const preShake = bell(t, 0.0, EXPLODE_AT) * Math.sin(t * 86) * 0.035;
    const tau = Math.max(0, t - EXPLODE_AT);
    fx.auraGlow = t < EXPLODE_AT ? 0.5 + (t / EXPLODE_AT) * 1.4 : 0;
    fx.explodeFlash = bell(t, EXPLODE_AT - 0.02, EXPLODE_AT + 0.36);
    fx.visorGlow = t < EXPLODE_AT ? 1.0 : 0;

    if (tau <= 0.001) {
      j.pelvis.position.set(preShake, BASTION_B_PELVIS_Y - 0.04, -preShake * 0.6);
      j.torso.rotation.z = preShake * 1.8;
      solveAllLegsIK(rig, restFootTargets());
      rig.updatePistons();
      return fx;
    }

    // Hide dynamic pistons once wreckage separates so rods never spiderweb!
    setPistonsVisible(rig, false);
    const f = impactFall(t, EXPLODE_AT, EXPLODE_AT + 0.58, 0.08);
    j.pelvis.position.set(0, BASTION_B_PELVIS_Y - f * 0.52, 0);
    j.pelvis.rotation.set(f * 0.24, f * 0.18, -f * 0.14);

    // World-space ballistic debris scatter clamped cleanly above floor y >= minFloorY
    applyWorldBallistic(j.torso, tau, 0.45, 3.8, -0.35, 0.24, 1.4, 2.2, -1.1);
    applyWorldBallistic(j.sensorPod, tau, 0.25, 2.6, 2.9, 0.12, 2.6, 1.1, 1.4);
    applyWorldBallistic(j.core, tau, -0.35, 4.9, 0.45, 0.22, 3.2, 4.0, 2.1);
    applyWorldBallistic(j.exhaust, tau, 2.2, 4.2, -2.4, 0.10, 4.5, 2.8, 3.2);
    applyWorldBallistic(j.drumL, tau, 2.8, 2.4, -0.9, 0.12, 2.2, 1.8, -2.6);
    applyWorldBallistic(j.drumR, tau, -2.7, 2.3, -1.1, 0.12, -2.4, 2.0, 2.8);
    applyWorldBallistic(j.ramL, tau, 1.7, 2.6, 3.2, 0.14, 1.8, 1.6, 0.9);
    applyWorldBallistic(j.ramR, tau, -1.8, 2.8, 3.0, 0.14, 2.1, -1.5, -0.8);

    for (const def of BASTION_B_LEGS) {
      const lg = legJoints(rig, def.id);
      applyWorldBallistic(
        lg.thigh,
        tau,
        def.sx * 2.4,
        1.8,
        def.sz * 2.0,
        0.16,
        def.sz * 1.1,
        def.sx * 0.8,
        -def.sx * 1.25,
      );
    }

    seatDeathOnGround(rig, Math.min(1, f));
    return fx;
  }

  // Fallback
  rig.updatePistons();
  return fx;
}

export function buildBastionBClips(rig: BastionBRig, fps = 16): THREE.AnimationClip[] {
  return bakeForgeClips(rig, BASTION_B_CLIPS, evaluateBastionBClip, fps);
}
