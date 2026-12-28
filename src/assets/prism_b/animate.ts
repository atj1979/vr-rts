/**
 * Prism B — Full Locomotion, Task & 5-Variant Death Animation Rig.
 *
 * - Grounded 2-bone sagittal leg IK (`solveSagittalLegIK`, `sampleFootCycle`,
 *   `maxHipYForReach` from `../rigkit.ts`) using exact `PRISM_B_LEG_GEOM`
 *   constants from `./build.ts`.
 * - Exact `groundSpeed = (2 * halfStride) / (duration * stanceFrac)` matching
 *   treadmill scroll speed for zero stance-foot sliding.
 * - Live FX telemetry (`ForgeFxState`) + emissive material modulation on the
 *   twin-rail plasma core, triple optics, collar LEDs, and hexagonal canisters.
 * - 5 distinct deaths settled flush to `y = 0`, including world-space ballistic
 *   `death_explode` hiding `'piston'` linkages cleanly.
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
  DEATH_EXPLODE_AT,
  bell,
  impactFall,
  maxHipYForReach,
  sampleFootCycle,
  smooth,
  solveSagittalLegIK,
} from '../rigkit.ts';
import { PRISM_B_LEG_GEOM, type PrismBFxMaterials, type PrismBRig } from './build.ts';

export type PrismBClipName =
  | 'turnaround'
  | 'idle'
  | 'walk'
  | 'run'
  | 'deploy'
  | 'reload'
  | 'attack'
  | 'death'
  | 'death_2'
  | 'death_3'
  | 'death_4'
  | 'death_explode';

const WALK_DUR = 0.96;
const WALK_STANCE = 0.60;
const WALK_HALF_STRIDE = 0.28;

const RUN_DUR = 0.64;
const RUN_STANCE = 0.52;
const RUN_HALF_STRIDE = 0.36;

export const PRISM_B_CLIPS: readonly ForgeClipMeta[] = [
  { name: 'turnaround', label: 'Turnaround', category: 'ref', duration: 1.0, loop: true, groundSpeed: 0 },
  { name: 'idle', label: 'Idle', category: 'locomotion', duration: 2.8, loop: true, groundSpeed: 0 },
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
  { name: 'deploy', label: 'Deploy', category: 'task', duration: 2.2, loop: true, groundSpeed: 0 },
  { name: 'reload', label: 'Reload', category: 'task', duration: 2.6, loop: true, groundSpeed: 0 },
  { name: 'attack', label: 'Attack', category: 'task', duration: 1.35, loop: true, groundSpeed: 0 },
  { name: 'death', label: 'Fall Fwd', category: 'death', duration: 1.35, loop: false, groundSpeed: 0 },
  { name: 'death_2', label: 'Blowback', category: 'death', duration: 1.35, loop: false, groundSpeed: 0 },
  { name: 'death_3', label: 'Spin Out', category: 'death', duration: 1.35, loop: false, groundSpeed: 0 },
  { name: 'death_4', label: 'Crumple', category: 'death', duration: 1.35, loop: false, groundSpeed: 0 },
  { name: 'death_explode', label: 'Explode', category: 'death', duration: 1.50, loop: false, groundSpeed: 0 },
];

const {
  hipOffsetY: HIP_OFFSET_Y,
  hipRest: HIP_REST,
  kneeRest: KNEE_REST,
  footRest: FOOT_REST,
  soleHeight: SOLE_HEIGHT,
  halfToeForward: HALF_TOE,
  halfHeelBack: HALF_HEEL,
} = PRISM_B_LEG_GEOM;

function applyEmissives(rig: PrismBRig, railPower: number, visorPower: number, canisterPower: number): void {
  const fxMats = rig.root.userData.fxMats as PrismBFxMaterials | undefined;
  if (!fxMats) return;
  fxMats.railCore.emissiveIntensity = 0.2 + 2.55 * railPower;
  fxMats.railPlasma.emissiveIntensity = 0.1 + 1.9 * railPower;
  fxMats.railPlasma.opacity = Math.min(0.86, 0.18 + 0.44 * railPower);
  fxMats.optic.emissiveIntensity = 0.1 + 2.15 * visorPower;
  fxMats.chestLed.emissiveIntensity = 0.1 + 1.85 * visorPower;
  fxMats.canisterCore.emissiveIntensity = 0.15 + 2.25 * canisterPower;
  fxMats.canisterGlow.emissiveIntensity = 0.08 + 1.35 * canisterPower;
}

/** Add exact vertical clearance so tilted toe/heel pads never dip underground. */
function pitchedSoleClearance(pitch: number): number {
  const s = Math.sin(pitch);
  if (s >= 0) return s * HALF_TOE * 0.92;
  return -s * HALF_HEEL * 0.92;
}

function solveBothLegsGrounded(
  rig: PrismBRig,
  hipWorldY: number,
  hipWorldZ: number,
  footRY: number,
  footRZ: number,
  footRPitch: number,
  footLY: number,
  footLZ: number,
  footLPitch: number,
  pelvisSwayX = 0,
  pelvisRollZ = 0,
  hipSplayZ = 0.0,
): void {
  const j = rig.joints;
  const maxR = maxHipYForReach(HIP_REST, KNEE_REST, FOOT_REST, hipWorldZ, footRZ, footRY, 0.992);
  const maxL = maxHipYForReach(HIP_REST, KNEE_REST, FOOT_REST, hipWorldZ, footLZ, footLY, 0.992);
  const clampedHipY = Math.min(hipWorldY, maxR - HIP_OFFSET_Y, maxL - HIP_OFFSET_Y);

  j.pelvis.position.set(pelvisSwayX, clampedHipY, hipWorldZ);
  j.pelvis.rotation.set(0, 0, pelvisRollZ);

  const curHipY = clampedHipY + HIP_OFFSET_Y;
  // bendSign = -1 because kneeRest z=+0.17 bends forward (+Z)
  const ikR = solveSagittalLegIK(HIP_REST, KNEE_REST, FOOT_REST, curHipY, hipWorldZ, footRY, footRZ, -1, footRPitch);
  const ikL = solveSagittalLegIK(HIP_REST, KNEE_REST, FOOT_REST, curHipY, hipWorldZ, footLY, footLZ, -1, footLPitch);

  j.thighR.rotation.set(ikR.hipRx, 0, -hipSplayZ);
  j.shinR.rotation.set(ikR.kneeRx, 0, 0);
  j.footR.rotation.set(ikR.footRx, -0.05 * Math.sign(hipSplayZ || 1), hipSplayZ - pelvisRollZ * 0.65);

  j.thighL.rotation.set(ikL.hipRx, 0, hipSplayZ);
  j.shinL.rotation.set(ikL.kneeRx, 0, 0);
  j.footL.rotation.set(ikL.footRx, 0.05 * Math.sign(hipSplayZ || 1), -hipSplayZ - pelvisRollZ * 0.65);
}

export function resetPrismBToRest(rig: PrismBRig): void {
  resetRigToRest(rig);
  applyEmissives(rig, 0.92, 0.92, 0.92);
  rig.updatePistons();
}

export function evaluatePrismBClip(rig: PrismBRig, clipName: string, timeSec: number): ForgeFxState {
  snapshotRigRest(rig);
  resetRigToRest(rig);

  const j = rig.joints;
  const meta = PRISM_B_CLIPS.find((c) => c.name === clipName) ?? PRISM_B_CLIPS[0]!;
  const dur = meta.duration;
  const t = meta.loop ? ((timeSec % dur) + dur) % dur : Math.max(0, Math.min(dur, timeSec));
  const u = t / dur;
  const TAU = Math.PI * 2;

  const fx: ForgeFxState = {
    toolRpm: 0,
    muzzleGlow: 0.25,
    visorGlow: 0.72,
    explodeFlash: 0,
    auraGlow: 0.45,
  };

  if (clipName === 'turnaround') {
    rig.setPose('turnaround');
    applyEmissives(rig, 0.95, 0.95, 0.95);
    rig.updatePistons();
    return fx;
  }

  // -------------------------------------------------------------------------
  // LOCOMOTION: IDLE
  // -------------------------------------------------------------------------
  if (clipName === 'idle') {
    const breath = Math.sin(u * TAU);
    const scan = Math.sin(u * TAU * 0.5 + 0.3);
    const sway = Math.sin(u * TAU) * 0.014;
    solveBothLegsGrounded(rig, 0.985 + breath * 0.016, 0, SOLE_HEIGHT, 0, 0, SOLE_HEIGHT, 0, 0, sway, -sway * 0.4, 0.11);
    j.waist.rotation.set(0.02 + breath * 0.015, scan * 0.05, 0);
    j.torso.rotation.set(0.04 + breath * 0.025, scan * 0.04, 0);
    j.head.rotation.set(-0.02 - breath * 0.02, scan * 0.14, 0);
    j.antenna.rotation.x = Math.sin(u * TAU * 2) * 0.03;

    j.shoulderR.rotation.set(-0.06 + breath * 0.02, -0.22, -0.18);
    j.upperArmR.rotation.set(0.10, 0.04, -0.08);
    j.forearmR.rotation.set(0.12 - breath * 0.03, -0.16, 0);
    j.railgunR.rotation.set(0.02 + breath * 0.015, -0.06, 0);

    j.shoulderL.rotation.set(-0.04 - breath * 0.02, 0.08, 0.18);
    j.upperArmL.rotation.set(-0.08, 0, 0.10);
    j.forearmL.rotation.set(-0.42 + breath * 0.04, 0, -0.06);

    const pulse = 0.78 + 0.18 * Math.sin(u * TAU * 2);
    fx.muzzleGlow = 0.25 + 0.12 * pulse;
    fx.visorGlow = 0.72 + 0.16 * pulse;
    fx.auraGlow = 0.4 + 0.15 * pulse;
    applyEmissives(rig, pulse * 0.85, fx.visorGlow, pulse * 0.88);
    rig.updatePistons();
    return fx;
  }

  // -------------------------------------------------------------------------
  // LOCOMOTION: WALK (Grounded 2-Bone Sagittal IK)
  // -------------------------------------------------------------------------
  if (clipName === 'walk') {
    const fR = sampleFootCycle(u, {
      stanceFrac: WALK_STANCE,
      halfStride: WALK_HALF_STRIDE,
      centerZ: 0.0,
      restY: SOLE_HEIGHT,
      lift: 0.135,
      heelStrikePitch: -0.18,
      toeOffPitch: 0.24,
    });
    const fL = sampleFootCycle((u + 0.5) % 1, {
      stanceFrac: WALK_STANCE,
      halfStride: WALK_HALF_STRIDE,
      centerZ: 0.0,
      restY: SOLE_HEIGHT,
      lift: 0.135,
      heelStrikePitch: -0.18,
      toeOffPitch: 0.24,
    });
    const bob = Math.cos(u * TAU * 2) * 0.032;
    const sway = Math.sin(u * TAU) * 0.028;
    const hipY = 0.965 + bob;
    solveBothLegsGrounded(
      rig,
      hipY,
      0.01 * Math.cos(u * TAU * 2),
      fR.y + pitchedSoleClearance(fR.pitch),
      fR.z,
      fR.pitch,
      fL.y + pitchedSoleClearance(fL.pitch),
      fL.z,
      fL.pitch,
      sway,
      -sway * 0.9,
      0.06,
    );
    const twist = Math.sin(u * TAU) * 0.11;
    j.waist.rotation.set(0.05, twist * 0.45, -sway * 0.5);
    j.torso.rotation.set(0.06 + Math.abs(bob) * 0.6, twist * 0.7, 0);
    j.head.rotation.set(-0.04, -twist * 0.85, 0);
    j.antenna.rotation.x = -0.05 + Math.sin(u * TAU * 2) * 0.06;

    // Right arm carries heavy railgun with damped vertical mass lag
    j.shoulderR.rotation.set(-0.10 - twist * 0.25, -0.22, -0.18);
    j.upperArmR.rotation.set(0.12 - bob * 0.9, 0.02, -0.08);
    j.forearmR.rotation.set(0.14 + bob * 0.5, -0.16, 0);
    j.railgunR.rotation.set(0.02 + Math.sin(u * TAU * 2 - 0.5) * 0.04, -0.06, 0);

    // Left stabilizing counter-arm swings oppositely
    j.shoulderL.rotation.set(-0.06 + Math.sin(u * TAU) * 0.34, 0.06, 0.16);
    j.upperArmL.rotation.set(-0.06, 0, 0.10);
    j.forearmL.rotation.set(-0.46 + Math.sin(u * TAU) * 0.14, 0, -0.05);

    fx.muzzleGlow = 0.28;
    fx.visorGlow = 0.78;
    applyEmissives(rig, 0.80, 0.82, 0.85);
    rig.updatePistons();
    return fx;
  }

  // -------------------------------------------------------------------------
  // LOCOMOTION: RUN (Aggressive Leaning Stride, Grounded IK)
  // -------------------------------------------------------------------------
  if (clipName === 'run') {
    const fR = sampleFootCycle(u, {
      stanceFrac: RUN_STANCE,
      halfStride: RUN_HALF_STRIDE,
      centerZ: -0.02,
      restY: SOLE_HEIGHT,
      lift: 0.20,
      heelStrikePitch: -0.24,
      toeOffPitch: 0.32,
    });
    const fL = sampleFootCycle((u + 0.5) % 1, {
      stanceFrac: RUN_STANCE,
      halfStride: RUN_HALF_STRIDE,
      centerZ: -0.02,
      restY: SOLE_HEIGHT,
      lift: 0.20,
      heelStrikePitch: -0.24,
      toeOffPitch: 0.32,
    });
    const bob = Math.cos(u * TAU * 2) * 0.052;
    const sway = Math.sin(u * TAU) * 0.036;
    const hipY = 0.925 + bob;
    solveBothLegsGrounded(
      rig,
      hipY,
      0.03,
      fR.y + pitchedSoleClearance(fR.pitch),
      fR.z,
      fR.pitch,
      fL.y + pitchedSoleClearance(fL.pitch),
      fL.z,
      fL.pitch,
      sway,
      -sway * 1.1,
      0.05,
    );
    const twist = Math.sin(u * TAU) * 0.18;
    j.waist.rotation.set(0.14, twist * 0.5, 0);
    j.torso.rotation.set(0.16, twist * 0.85, 0);
    j.head.rotation.set(-0.20, -twist * 1.0, 0);
    j.antenna.rotation.x = -0.18 + Math.sin(u * TAU * 2) * 0.10;

    j.shoulderR.rotation.set(-0.20 - twist * 0.35, -0.20, -0.16);
    j.upperArmR.rotation.set(0.10, 0, -0.06);
    j.forearmR.rotation.set(0.08 + Math.sin(u * TAU * 2) * 0.05, -0.12, 0);

    j.shoulderL.rotation.set(-0.12 + Math.sin(u * TAU) * 0.62, 0.08, 0.14);
    j.forearmL.rotation.set(-0.78 + Math.sin(u * TAU) * 0.20, 0, -0.04);

    fx.muzzleGlow = 0.35;
    fx.visorGlow = 0.88;
    applyEmissives(rig, 0.90, 0.92, 0.96);
    rig.updatePistons();
    return fx;
  }

  // -------------------------------------------------------------------------
  // TASK: DEPLOY (Deep braced sniper crouch, stabilizer lock & rail charge!)
  // -------------------------------------------------------------------------
  if (clipName === 'deploy') {
    const k = u < 0.36 ? smooth(u, 0, 0.36) : u > 0.82 ? 1 - smooth(u, 0.82, 1.0) : 1;
    const charge = u > 0.32 && u < 0.84 ? smooth(u, 0.32, 0.72) : 0;
    const hum = Math.sin(u * TAU * 6) * 0.012 * charge;
    const hipY = 0.985 - 0.185 * k + hum;
    solveBothLegsGrounded(
      rig,
      hipY,
      -0.06 * k,
      SOLE_HEIGHT,
      -0.08 * k,
      0,
      SOLE_HEIGHT,
      0.10 * k,
      0,
      0,
      0,
      0.11 + 0.05 * k,
    );
    j.torso.rotation.set(0.05 + 0.11 * k, 0.28 * k, 0);
    j.head.rotation.set(-0.03 - 0.09 * k, -0.28 * k, 0);
    j.shoulderR.rotation.set(-0.06 - 0.16 * k, -0.22, -0.18 + 0.12 * k);
    j.upperArmR.rotation.set(0.10 - 0.22 * k, 0, -0.08 + 0.06 * k);
    j.forearmR.rotation.set(0.12 + 0.02 * k, -0.16 + 0.28 * k, 0);
    j.railgunR.rotation.set(0.02 - 0.06 * k, -0.06 + 0.12 * k, 0);
    // Left arm crosses firmly to brace the under-rail foregrip
    j.shoulderL.rotation.set(-0.04 - 0.58 * k, 0.08 + 0.48 * k, 0.18 - 0.06 * k);
    j.upperArmL.rotation.set(-0.08 - 0.24 * k, 0.24 * k, 0.10 - 0.36 * k);
    j.forearmL.rotation.set(-0.42 - 0.20 * k, 0.42 * k, -0.06 + 0.16 * k);
    j.handL.rotation.set(0, 0.25 * k, -0.42 * k);

    fx.muzzleGlow = 0.25 + 0.72 * charge;
    fx.visorGlow = 0.78 + 0.22 * charge;
    fx.auraGlow = 0.45 + 0.55 * charge;
    applyEmissives(rig, 0.8 + 0.55 * charge, 0.85 + 0.3 * charge, 0.85 + 0.45 * charge);
    rig.updatePistons();
    return fx;
  }

  // -------------------------------------------------------------------------
  // TASK: RELOAD (Hexagonal Rail Core canister eject, cycle & vent)
  // -------------------------------------------------------------------------
  if (clipName === 'reload') {
    const pull = u < 0.28 ? smooth(u, 0, 0.28) : u < 0.68 ? 1 : 1 - smooth(u, 0.68, 0.92);
    const vent = bell(u, 0.22, 0.55);
    const lock = bell(u, 0.82, 0.96);
    solveBothLegsGrounded(rig, 0.94 - 0.03 * pull, 0, SOLE_HEIGHT, 0, 0, SOLE_HEIGHT, 0, 0, 0, 0, 0.11);
    j.torso.rotation.set(0.08 + 0.06 * pull, -0.18 * pull, 0);
    j.head.rotation.set(0.22 * pull, 0.14 * pull, 0);
    // Right gun dips safely down
    j.shoulderR.rotation.set(0.12 * pull, -0.18, -0.20);
    j.forearmR.rotation.set(0.32 * pull, -0.12, 0);
    // Left arm reaches up to swap canister
    j.shoulderL.rotation.set(-0.68 * pull + 0.10 * lock, 0.28 * pull, 0.16);
    j.upperArmL.rotation.set(-0.28 * pull, 0.15 * pull, 0);
    j.forearmL.rotation.set(-0.56 * pull, -0.22 * pull, 0);
    // Canister lifts out of right/left V-bay socket cleanly and clicks back in!
    j.canisterL.position.set(0.235 + 0.14 * pull, 0.145 + 0.28 * pull - 0.04 * lock, -0.06 + 0.08 * pull);
    j.canisterL.rotation.set(-0.28 - 0.26 * pull, 0.25 * pull, -0.42 - 0.35 * pull);

    const canPower = Math.max(0.22, 0.95 - 0.72 * vent + 0.45 * lock);
    fx.muzzleGlow = 0.20 + 0.35 * lock;
    fx.visorGlow = 0.74;
    fx.auraGlow = 0.35 + 0.45 * vent;
    applyEmissives(rig, 0.32 + 0.65 * lock, 0.85, canPower);
    rig.updatePistons();
    return fx;
  }

  // -------------------------------------------------------------------------
  // TASK: ATTACK (Charge glow surge + sharp twin-rail electromagnetic recoil!)
  // -------------------------------------------------------------------------
  if (clipName === 'attack') {
    const charge = u < 0.34 ? smooth(u, 0, 0.34) : u < 0.42 ? 1 : 0;
    const kick = u >= 0.40 && u < 0.64 ? bell(u, 0.40, 0.64) : 0;
    const snap = u >= 0.40 ? Math.exp(-(u - 0.40) * 14) * smooth(u, 0.40, 0.43) : 0;
    const hipY = 0.89 - 0.025 * snap;
    solveBothLegsGrounded(
      rig,
      hipY,
      -0.06 - 0.04 * snap,
      SOLE_HEIGHT,
      -0.07,
      0,
      SOLE_HEIGHT,
      0.08,
      0,
      0,
      0,
      0.12,
    );
    j.torso.rotation.set(0.08 - 0.14 * snap, 0.30, 0);
    j.head.rotation.set(-0.04 + 0.08 * snap, -0.30, 0);
    j.shoulderR.rotation.set(-0.22 - 0.12 * snap, -0.20, -0.04);
    j.upperArmR.rotation.set(-0.14 - 0.06 * snap, 0, 0);
    j.forearmR.rotation.set(0.14 + 0.10 * snap, 0.10, 0);
    // Sharp twin-rail electromagnetic barrel kickback!
    j.railSlide.position.set(0, 0, -0.22 * snap - 0.06 * kick);
    j.railgunR.rotation.set(-0.02 - 0.10 * snap, 0.08, 0);
    // Stabilizing left arm holds foregrip & rides recoil
    j.shoulderL.rotation.set(-0.64 - 0.08 * snap, 0.56, 0.12);
    j.upperArmL.rotation.set(-0.34, 0.24, -0.26);
    j.forearmL.rotation.set(-0.56 + 0.10 * snap, 0.40, 0.08);

    fx.muzzleGlow = Math.min(1, 0.30 + 0.70 * charge + 1.0 * snap);
    fx.visorGlow = 0.86 + 0.14 * charge;
    fx.explodeFlash = snap * 0.75;
    fx.auraGlow = 0.55 + 0.45 * charge + 0.35 * snap;
    applyEmissives(rig, 0.85 + 0.85 * charge + 1.25 * snap, 0.9 + 0.35 * snap, 0.95 + 0.55 * charge);
    rig.updatePistons();
    return fx;
  }

  // -------------------------------------------------------------------------
  // 5 DEATH VARIANTS (Settled flush to y = 0!)
  // -------------------------------------------------------------------------
  if (clipName === 'death') {
    // Fall Forward onto railgun shoulder
    const stagger = bell(t, 0.0, 0.34);
    const fall = impactFall(t, 0.24, 0.88, 0.08);
    const settle = smooth(t, 0.65, 1.15);
    j.pelvis.position.set(0, 0.98 - 0.60 * fall, 0.20 * fall);
    j.pelvis.rotation.set(1.48 * fall, 0.12 * fall, 0);
    j.torso.rotation.set(-0.18 * stagger + 0.14 * fall, 0.18 * fall, 0);
    j.head.rotation.set(0.26 * stagger + 0.12 * fall, -0.25 * fall, 0);
    j.shoulderR.rotation.set(-0.20 * fall, -0.26, -0.34 * fall);
    j.shoulderL.rotation.set(-0.55 * fall, 0.14, 0.42 * fall);
    j.thighR.rotation.set(-0.35 * fall, 0, -0.16);
    j.shinR.rotation.set(0.45 * fall, 0, 0);
    j.thighL.rotation.set(-0.28 * fall, 0, 0.16);
    j.shinL.rotation.set(0.40 * fall, 0, 0);
    applyEmissives(rig, (1 - fall) * 0.7, (1 - fall) * 0.8, (1 - fall) * 0.75);
    rig.updatePistons();
    seatDeathOnGround(rig, settle);
    return { toolRpm: 0, muzzleGlow: 0, visorGlow: (1 - fall) * 0.6, explodeFlash: 0 };
  }

  if (clipName === 'death_2') {
    // Blowback flat onto backpack canisters
    const snap = bell(t, 0.0, 0.26);
    const fall = impactFall(t, 0.12, 0.78, 0.10);
    const settle = smooth(t, 0.60, 1.10);
    j.pelvis.position.set(0, 0.98 - 0.56 * fall, -0.34 * fall);
    j.pelvis.rotation.set(-1.52 * fall, -0.10 * fall, 0);
    j.torso.rotation.set(-0.32 * snap - 0.10 * fall, -0.18 * fall, 0);
    j.head.rotation.set(-0.26 * fall, 0.22 * fall, 0);
    j.shoulderR.rotation.set(0.45 * fall, -0.36, -0.58 * fall);
    j.shoulderL.rotation.set(0.40 * fall, 0.20, 0.65 * fall);
    j.thighR.rotation.set(-0.18 * fall, 0, -0.18);
    j.shinR.rotation.set(0.28 * fall, 0, 0);
    j.thighL.rotation.set(-0.12 * fall, 0, 0.20);
    j.shinL.rotation.set(0.22 * fall, 0, 0);
    applyEmissives(rig, (1 - fall) * 0.65, (1 - fall) * 0.75, (1 - fall) * 0.65);
    rig.updatePistons();
    seatDeathOnGround(rig, settle);
    return { toolRpm: 0, muzzleGlow: 0, visorGlow: (1 - fall) * 0.5, explodeFlash: bell(t, 0, 0.18) * 0.45 };
  }

  if (clipName === 'death_3') {
    // Spin out sideways onto left stabilizing arm
    const fall = impactFall(t, 0.16, 0.86, 0.09);
    const settle = smooth(t, 0.64, 1.15);
    j.pelvis.position.set(0.18 * fall, 0.98 - 0.58 * fall, -0.06 * fall);
    j.pelvis.rotation.set(0.24 * fall, 0.95 * fall, -1.46 * fall);
    j.torso.rotation.set(0.16 * fall, 0.35 * fall, -0.14 * fall);
    j.head.rotation.set(0.18 * fall, -0.35 * fall, 0.22 * fall);
    j.shoulderR.rotation.set(0.32 * fall, -0.25, -0.68 * fall);
    j.shoulderL.rotation.set(-0.42 * fall, 0.22, 0.32 * fall);
    j.thighR.rotation.set(-0.32 * fall, 0, -0.14);
    j.shinR.rotation.set(0.55 * fall, 0, 0);
    j.thighL.rotation.set(-0.18 * fall, 0, 0.14);
    j.shinL.rotation.set(0.40 * fall, 0, 0);
    applyEmissives(rig, (1 - fall) * 0.6, (1 - fall) * 0.65, (1 - fall) * 0.65);
    rig.updatePistons();
    seatDeathOnGround(rig, settle);
    return { toolRpm: 0, muzzleGlow: 0, visorGlow: (1 - fall) * 0.5, explodeFlash: 0 };
  }

  if (clipName === 'death_4') {
    // Hydraulic knee failure crumple
    const fall = impactFall(t, 0.10, 0.84, 0.06);
    const settle = smooth(t, 0.62, 1.12);
    j.pelvis.position.set(0, 0.98 - 0.64 * fall, -0.10 * fall);
    j.pelvis.rotation.set(0.28 * fall, 0.10 * fall, 0.08 * fall);
    j.torso.rotation.set(0.62 * fall, 0.16 * fall, 0.12 * fall);
    j.head.rotation.set(0.58 * fall, -0.22 * fall, 0.14 * fall);
    j.shoulderR.rotation.set(0.42 * fall, -0.28, -0.34 * fall);
    j.forearmR.rotation.set(0.42 * fall, -0.12, 0);
    j.shoulderL.rotation.set(0.36 * fall, 0.24, 0.32 * fall);
    j.thighR.rotation.set(-1.12 * fall, 0, -0.18);
    j.shinR.rotation.set(1.82 * fall, 0, 0);
    j.footR.rotation.set(-0.52 * fall, 0, 0.18);
    j.thighL.rotation.set(-1.05 * fall, 0, 0.18);
    j.shinL.rotation.set(1.76 * fall, 0, 0);
    j.footL.rotation.set(-0.52 * fall, 0, -0.18);
    applyEmissives(rig, (1 - fall) * 0.55, (1 - fall) * 0.6, (1 - fall) * 0.55);
    rig.updatePistons();
    seatDeathOnGround(rig, settle);
    return { toolRpm: 0, muzzleGlow: 0, visorGlow: (1 - fall) * 0.45, explodeFlash: 0 };
  }

  // -------------------------------------------------------------------------
  // DEATH_EXPLODE (Core overload + world-space ballistic scatter, hides pistons!)
  // -------------------------------------------------------------------------
  const expAt = DEATH_EXPLODE_AT.prism ?? 0.36;
  const swell = smooth(t, 0, expAt);
  const tau = Math.max(0, t - expAt);

  if (tau <= 0.001) {
    solveBothLegsGrounded(rig, 0.96 - 0.04 * swell, 0, SOLE_HEIGHT, 0, 0, SOLE_HEIGHT, 0, 0, Math.sin(t * 60) * 0.015 * swell, 0, 0.12);
    j.torso.rotation.set(-0.18 * swell, 0, 0);
    j.canisterR.position.set(-0.235 - 0.04 * swell, 0.145 + 0.04 * swell, -0.06);
    j.canisterL.position.set(0.235 + 0.04 * swell, 0.145 + 0.04 * swell, -0.06);
    applyEmissives(rig, 1.0 + 1.8 * swell, 1.0 + 1.2 * swell, 1.2 + 2.0 * swell);
    rig.updatePistons();
    return {
      toolRpm: 0,
      muzzleGlow: 0.4 + 0.6 * swell,
      visorGlow: 1.0,
      explodeFlash: swell * 0.45,
      auraGlow: 1.0,
    };
  }

  setPistonsVisible(rig, false);
  const flash = Math.exp(-tau * 7.5);
  const settle = smooth(tau, 0.55, 1.0);

  applyWorldBallistic(j.torso, tau, -0.25, 2.2, -0.85, 0.32, -1.6, 0.8, 0.9);
  applyWorldBallistic(j.head, tau, 0.55, 3.8, 0.65, 0.16, 2.4, -1.9, 1.6);
  applyWorldBallistic(j.canisterR, tau, -1.85, 3.4, -0.95, 0.15, 2.6, 1.4, -2.2);
  applyWorldBallistic(j.canisterL, tau, 1.95, 3.6, -1.10, 0.15, -2.2, -1.6, 2.4);
  applyWorldBallistic(j.shoulderR, tau, -2.15, 2.1, 1.25, 0.18, 1.2, -1.1, -1.8);
  applyWorldBallistic(j.shoulderL, tau, 2.05, 2.5, 0.85, 0.16, -1.5, 1.2, 2.1);
  applyWorldBallistic(j.thighR, tau, -0.85, 1.2, 0.65, 0.12, -1.2, -0.8, -0.6);
  applyWorldBallistic(j.thighL, tau, 0.95, 1.4, -0.55, 0.12, 1.4, 0.9, 0.7);
  applyWorldBallistic(j.pelvis, tau, 0.05, 0.9, -0.15, 0.14, 0.85, 0.4, -0.35);

  applyEmissives(rig, flash * 1.4, flash * 1.0, flash * 1.8);
  seatDeathOnGround(rig, settle);
  return { toolRpm: 0, muzzleGlow: flash * 0.6, visorGlow: flash * 0.5, explodeFlash: flash };
}

export function buildPrismBClips(rig: PrismBRig, fps = 16): THREE.AnimationClip[] {
  return bakeForgeClips(rig, PRISM_B_CLIPS, evaluatePrismBClip, fps);
}
