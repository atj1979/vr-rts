/**
 * Warden B (Aegis Warden) — Full Locomotion, Task & Death Animation Rig.
 *
 * - Grounded 2-bone analytical sagittal IK (`solveSagittalLegIK`, `sampleFootCycle`,
 *   `maxHipYForReach` from `../rigkit.ts`) so stance feet plant flat on `y = 0`
 *   with exact `groundSpeed` for zero-slide treadmill sync.
 * - Floating segmented halo hover/rotation & pulsing emerald-jade crystal FX
 *   modulated cleanly through `rig.root.userData.fxMaterials`.
 * - Tasks: `awaken` (dormant kneeling ruin rise + halo expansion + emerald surge),
 *   `channel` (quarantine field projection with twin raised lances), `attack`
 *   (alternating left/right + simultaneous dual lance thrust volley with recoil).
 * - 5 Death variants (`death`, `death_2`, `death_3`, `death_4`, `death_explode`),
 *   all resting bodies seated flush on `y = 0`; `death_explode` hides `'piston'`
 *   linkages and scatters parts in world space via `applyWorldBallistic`.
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
  DEATH_EXPLODE_AT,
  impactFall,
  maxHipYForReach,
  sampleFootCycle,
  smooth,
  solveSagittalLegIK,
} from '../rigkit.ts';
import type { WardenBFxMaterials, WardenBRig } from './build.ts';

export type WardenBClipName =
  | 'turnaround'
  | 'idle'
  | 'walk'
  | 'run'
  | 'awaken'
  | 'channel'
  | 'attack'
  | 'death'
  | 'death_2'
  | 'death_3'
  | 'death_4'
  | 'death_explode';

export interface WardenBClipMeta extends ForgeClipMeta {
  name: WardenBClipName;
}

const WALK_DUR = 1.04;
const WALK_STANCE = 0.62;
const WALK_HALF_STRIDE = 0.34;

const RUN_DUR = 0.64;
const RUN_STANCE = 0.50;
const RUN_HALF_STRIDE = 0.44;

export const WARDEN_B_CLIPS: readonly WardenBClipMeta[] = [
  { name: 'turnaround', label: 'Turnaround', category: 'ref', duration: 1.0, loop: true, groundSpeed: 0 },
  { name: 'idle', label: 'Idle', category: 'locomotion', duration: 3.2, loop: true, groundSpeed: 0 },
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
  { name: 'awaken', label: 'Awaken', category: 'task', duration: 2.6, loop: false, groundSpeed: 0 },
  { name: 'channel', label: 'Channel', category: 'task', duration: 2.8, loop: true, groundSpeed: 0 },
  { name: 'attack', label: 'Attack', category: 'task', duration: 1.3, loop: true, groundSpeed: 0 },
  { name: 'death', label: 'Fall Fwd', category: 'death', duration: 1.35, loop: false, groundSpeed: 0 },
  { name: 'death_2', label: 'Blowback', category: 'death', duration: 1.35, loop: false, groundSpeed: 0 },
  { name: 'death_3', label: 'Spin Out', category: 'death', duration: 1.35, loop: false, groundSpeed: 0 },
  { name: 'death_4', label: 'Crumple', category: 'death', duration: 1.35, loop: false, groundSpeed: 0 },
  { name: 'death_explode', label: 'Explode', category: 'death', duration: 1.45, loop: false, groundSpeed: 0 },
];

// Exact neutral rest leg geometry (relative to thigh hip pivot) measured from build.ts
const HIP_OFFSET_Y = -0.02;
const HIP_REST: readonly [number, number, number] = [0, 0, 0];
const KNEE_REST: readonly [number, number, number] = [0, -0.46, 0.015];
const FOOT_REST: readonly [number, number, number] = [0, -0.94, 0.005];
/** Vertical distance from foot pivot down to flat tripod talon sole plane. */
const SOLE_HEIGHT = 0.10;
const FRONT_TOE_LEN = 0.185;
const REAR_TOE_LEN = 0.14;

const BASE_EMISSIVE = {
  illustrated: { eye: 0.92, heartOuter: 0.52, heartCore: 0.72, lanceOuter: 0.44, lanceCore: 0.66, halo: 0.68, spine: 0.76 },
  realistic: { eye: 1.35, heartOuter: 0.68, heartCore: 1.1, lanceOuter: 0.6, lanceCore: 1.0, halo: 0.95, spine: 1.1 },
} as const;

function applyGlowScale(rig: WardenBRig, energy: number, muzzleBoost = 0, auraBoost = 0): void {
  const fx = rig.root.userData.fxMaterials as WardenBFxMaterials | undefined;
  if (!fx) return;
  const b = rig.style === 'realistic' ? BASE_EMISSIVE.realistic : BASE_EMISSIVE.illustrated;
  const e = Math.max(0.0, energy);
  fx.eye.emissiveIntensity = b.eye * e;
  fx.heartOuter.emissiveIntensity = b.heartOuter * e * (1 + auraBoost * 0.65);
  fx.heartCore.emissiveIntensity = b.heartCore * e * (1 + auraBoost * 0.9);
  fx.lanceOuter.emissiveIntensity = b.lanceOuter * e * (1 + muzzleBoost * 1.15);
  fx.lanceCore.emissiveIntensity = b.lanceCore * e * (1 + muzzleBoost * 1.5);
  fx.haloGlow.emissiveIntensity = b.halo * e * (1 + auraBoost * 0.85);
  fx.haloGlow.opacity = Math.min(0.95, Math.max(0.04, (0.54 + auraBoost * 0.25) * Math.min(1, e * 1.15)));
  fx.spineGlow.emissiveIntensity = b.spine * e * (1 + auraBoost * 0.5);
}

function footPitchClearance(pitch: number): number {
  if (pitch >= 0) return Math.sin(pitch) * (FRONT_TOE_LEN + 0.02);
  return Math.sin(-pitch) * (REAR_TOE_LEN + 0.016);
}

function solveGroundedLeg(
  thigh: THREE.Object3D,
  shin: THREE.Object3D,
  foot: THREE.Object3D,
  hipWorldY: number,
  hipWorldZ: number,
  targetY: number,
  targetZ: number,
  pitch: number,
): void {
  const ik = solveSagittalLegIK(HIP_REST, KNEE_REST, FOOT_REST, hipWorldY, hipWorldZ, targetY, targetZ, -1, pitch);
  thigh.rotation.x = ik.hipRx;
  shin.rotation.x = ik.kneeRx;
  foot.rotation.x = ik.footRx;
}

export function resetWardenBToRest(rig: WardenBRig): void {
  resetRigToRest(rig);
  applyGlowScale(rig, 1, 0, 0);
}

export function evaluateWardenBClip(rig: WardenBRig, clipName: string, timeSec: number): ForgeFxState {
  snapshotRigRest(rig);
  resetRigToRest(rig);

  const meta = WARDEN_B_CLIPS.find((c) => c.name === clipName) ?? WARDEN_B_CLIPS[0]!;
  const tRaw = Math.max(0, timeSec);
  const t = meta.loop ? tRaw % meta.duration : Math.min(meta.duration, tRaw);
  const u = meta.duration > 0 ? t / meta.duration : 0;
  const tau = u * Math.PI * 2;
  const j = rig.joints;

  let fx: ForgeFxState = { toolRpm: 0, muzzleGlow: 0, visorGlow: 1.0, explodeFlash: 0, auraGlow: 0.25 };

  if (clipName === 'turnaround') {
    rig.setPose('turnaround');
    applyGlowScale(rig, 1, 0, 0);
    return fx;
  }

  // Default serene floating halo rest
  const haloBaseY = 0.42;
  const haloBaseZ = -0.195;

  if (clipName === 'idle') {
    const breath = Math.sin(tau);
    const pulse = 0.5 + 0.5 * Math.sin(tau * 2);
    const hipY = 1.035 + breath * 0.012;
    const footY = SOLE_HEIGHT;

    j.pelvis.position.set(0, hipY - HIP_OFFSET_Y, 0);
    j.pelvis.rotation.set(0, 0, 0);
    j.waist.rotation.set(breath * 0.015, Math.sin(tau * 0.5) * 0.02, Math.sin(tau) * 0.008);
    j.torso.rotation.set(0.03 + breath * 0.02, 0, 0);
    j.head.rotation.set(-0.03 - breath * 0.015, Math.sin(tau * 0.5) * 0.06, 0);

    // Floating halo slow hover + gentle segment counter-drift & energy arc rotation!
    j.halo.position.set(0, haloBaseY + Math.sin(tau) * 0.022, haloBaseZ);
    j.halo.rotation.z = Math.sin(tau * 0.5) * 0.055;
    j.haloTop.position.y = Math.sin(tau + 0.6) * 0.01;
    j.haloWingL.position.set(Math.sin(tau) * 0.01, Math.cos(tau) * 0.008, 0);
    j.haloWingR.position.set(-Math.sin(tau) * 0.01, Math.cos(tau) * 0.008, 0);
    j.haloRing.rotation.z = Math.sin(tau) * 0.08;
    j.heart.scale.setScalar(1 + pulse * 0.035);

    j.shoulderL.rotation.set(0.06 + breath * 0.015, 0, 0.22 + breath * 0.025);
    j.forearmL.rotation.set(-0.28 - breath * 0.03, 0, 0);
    j.shoulderR.rotation.set(0.06 + breath * 0.015, 0, -0.22 - breath * 0.025);
    j.forearmR.rotation.set(-0.28 - breath * 0.03, 0, 0);

    solveGroundedLeg(j.thighL, j.shinL, j.footL, hipY, 0, footY, 0.02, 0);
    solveGroundedLeg(j.thighR, j.shinR, j.footR, hipY, 0, footY, -0.02, 0);

    applyGlowScale(rig, 0.96 + pulse * 0.16, 0.05, 0.15 + pulse * 0.15);
    fx = { toolRpm: 12, muzzleGlow: 0.05, visorGlow: 0.96 + pulse * 0.16, explodeFlash: 0, auraGlow: 0.25 + pulse * 0.2 };
  } else if (clipName === 'walk' || clipName === 'run') {
    const isRun = clipName === 'run';
    const stanceFrac = isRun ? RUN_STANCE : WALK_STANCE;
    const halfStride = isRun ? RUN_HALF_STRIDE : WALK_HALF_STRIDE;
    const lift = isRun ? 0.19 : 0.12;
    const heelPitch = isRun ? -0.28 : -0.18;
    const toePitch = isRun ? 0.34 : 0.24;

    const fL = sampleFootCycle(u, {
      stanceFrac,
      halfStride,
      centerZ: 0,
      restY: SOLE_HEIGHT,
      lift,
      heelStrikePitch: heelPitch,
      toeOffPitch: toePitch,
    });
    const fR = sampleFootCycle(u + 0.5, {
      stanceFrac,
      halfStride,
      centerZ: 0,
      restY: SOLE_HEIGHT,
      lift,
      heelStrikePitch: heelPitch,
      toeOffPitch: toePitch,
    });

    const yL = fL.y + footPitchClearance(fL.pitch);
    const yR = fR.y + footPitchClearance(fR.pitch);

    const maxYL = maxHipYForReach(HIP_REST, KNEE_REST, FOOT_REST, 0, fL.z, yL, 0.985);
    const maxYR = maxHipYForReach(HIP_REST, KNEE_REST, FOOT_REST, 0, fR.z, yR, 0.985);
    const baseHip = isRun ? 0.955 : 0.995;
    const bob = isRun ? Math.abs(Math.sin(tau)) * 0.048 : Math.abs(Math.sin(tau)) * 0.022;
    const hipY = Math.min(maxYL, maxYR, baseHip + bob);

    j.pelvis.position.set(0, hipY - HIP_OFFSET_Y, 0);
    const yaw = Math.sin(tau) * (isRun ? 0.12 : 0.07);
    j.pelvis.rotation.set(0, 0, 0);
    j.waist.rotation.set(isRun ? 0.16 : 0.05, -yaw, Math.cos(tau) * (isRun ? 0.03 : 0.015));
    j.torso.rotation.set(isRun ? 0.12 : 0.03, -yaw * 0.65, -Math.cos(tau) * 0.015);
    j.head.rotation.set(isRun ? -0.18 : -0.04, yaw * 0.45, 0);

    // Halo bobs gently behind shoulders and lags slightly in roll
    j.halo.position.set(0, haloBaseY + bob * 0.35, haloBaseZ - (isRun ? 0.025 : 0.0));
    j.halo.rotation.z = -Math.cos(tau) * (isRun ? 0.08 : 0.04);
    j.halo.rotation.x = isRun ? -0.14 : -0.04;

    const armSwing = isRun ? 0.62 : 0.36;
    j.shoulderL.rotation.set(-Math.sin(tau) * armSwing, 0, 0.24 + (isRun ? 0.08 : 0.0));
    j.forearmL.rotation.set(isRun ? -0.68 : -0.34, 0, 0);
    j.shoulderR.rotation.set(Math.sin(tau) * armSwing, 0, -0.24 - (isRun ? 0.08 : 0.0));
    j.forearmR.rotation.set(isRun ? -0.68 : -0.34, 0, 0);

    solveGroundedLeg(j.thighL, j.shinL, j.footL, hipY, 0, yL, fL.z, fL.pitch);
    solveGroundedLeg(j.thighR, j.shinR, j.footR, hipY, 0, yR, fR.z, fR.pitch);

    const glow = isRun ? 1.18 : 1.04;
    applyGlowScale(rig, glow, isRun ? 0.2 : 0.05, isRun ? 0.35 : 0.15);
    fx = { toolRpm: isRun ? 42 : 20, muzzleGlow: isRun ? 0.2 : 0.05, visorGlow: glow, explodeFlash: 0, auraGlow: isRun ? 0.45 : 0.22 };
  } else if (clipName === 'awaken') {
    // Rises from dormant kneeling ruin pose with rising halo expansion & emerald glow surge!
    const rise = smooth(t, 0.45, 2.05);
    const surge = bell(t, 0.85, 2.15);
    const ignite = smooth(t, 0.3, 1.3);

    const hipY = 0.62 + (1.035 - 0.62) * rise;
    j.pelvis.position.set(0, hipY - HIP_OFFSET_Y, -0.04 * (1 - rise));
    j.waist.rotation.x = 0.24 * (1 - rise);
    j.torso.rotation.x = 0.3 * (1 - rise) - 0.08 * surge;
    j.head.rotation.x = -0.22 * (1 - rise) - 0.12 * surge;

    // Halo starts low/contracted/dimmed, rises & flares outward triumphantly!
    const haloScale = 0.72 + 0.36 * rise + surge * 0.12;
    j.halo.position.set(0, 0.36 + (haloBaseY - 0.36) * rise + surge * 0.06, haloBaseZ);
    j.halo.scale.setScalar(haloScale);
    j.halo.rotation.z = (1 - rise) * 0.28;
    const expand = surge * 0.045;
    j.haloTop.position.y = expand;
    j.haloWingL.position.x = expand * 0.9;
    j.haloWingR.position.x = -expand * 0.9;
    j.heart.scale.setScalar(1 + surge * 0.16);

    // Arms push off ground and open outward heroically
    j.shoulderR.rotation.set(-0.52 * (1 - rise) - 0.2 * surge, 0, -0.28 - 0.28 * surge);
    j.forearmR.rotation.set(-0.26 - 0.18 * surge, 0, 0);
    j.shoulderL.rotation.set(-0.26 * (1 - rise) - 0.2 * surge, 0.12 * (1 - rise), 0.36 + 0.28 * surge);
    j.forearmL.rotation.set(-0.34 - 0.16 * surge, 0, 0);

    // Blend kneeling legs smoothly into planted standing stance
    j.thighR.rotation.set(0.18 * (1 - rise) - 0.07 * rise, -0.08 * (1 - rise), -0.08 * (1 - rise));
    j.shinR.rotation.x = 1.54 * (1 - rise) + 0.14 * rise;
    j.footR.rotation.x = 0.52 * (1 - rise) - 0.07 * rise;

    j.thighL.rotation.set(-1.12 * (1 - rise) - 0.07 * rise, 0.14 * (1 - rise), 0.12 * (1 - rise));
    j.shinL.rotation.x = 1.38 * (1 - rise) + 0.14 * rise;
    j.footL.rotation.x = -0.26 * (1 - rise) - 0.07 * rise;

    const energy = 0.18 + 1.15 * ignite + surge * 0.75;
    applyGlowScale(rig, energy, surge * 0.65, surge * 1.1);
    fx = { toolRpm: surge * 95, muzzleGlow: surge * 0.65, visorGlow: energy, explodeFlash: 0, auraGlow: surge * 1.2 };
  } else if (clipName === 'channel') {
    // Raises twin lances to radiate a pulsing quarantine field
    const wave = Math.sin(tau);
    const pulse = 0.5 + 0.5 * Math.sin(tau * 2);
    const hipY = 1.01 + wave * 0.015;

    j.pelvis.position.set(0, hipY - HIP_OFFSET_Y, 0);
    j.torso.rotation.set(-0.08 + wave * 0.025, 0, 0);
    j.head.rotation.set(-0.14 - wave * 0.03, 0, 0);

    j.halo.position.set(0, haloBaseY + 0.035 + wave * 0.025, haloBaseZ);
    j.halo.scale.setScalar(1.12 + pulse * 0.06);
    j.halo.rotation.z = tau * 0.12;
    j.haloRing.rotation.z = -tau;
    j.haloTop.position.y = 0.022 + pulse * 0.018;
    j.haloWingL.position.x = 0.024 + pulse * 0.018;
    j.haloWingR.position.x = -0.024 - pulse * 0.018;
    j.heart.scale.setScalar(1.06 + pulse * 0.12);

    j.shoulderL.rotation.set(-0.98 + wave * 0.06, -0.18, 0.56 + wave * 0.05);
    j.forearmL.rotation.set(-0.46, 0, 0);
    j.lanceL.rotation.set(-0.08, 0, 0.08);
    j.shoulderR.rotation.set(-0.98 + wave * 0.06, 0.18, -0.56 - wave * 0.05);
    j.forearmR.rotation.set(-0.46, 0, 0);
    j.lanceR.rotation.set(-0.08, 0, -0.08);

    solveGroundedLeg(j.thighL, j.shinL, j.footL, hipY, 0, SOLE_HEIGHT, 0.06, 0);
    solveGroundedLeg(j.thighR, j.shinR, j.footR, hipY, 0, SOLE_HEIGHT, -0.04, 0);

    const energy = 1.22 + pulse * 0.58;
    applyGlowScale(rig, energy, 0.6 + pulse * 0.45, 0.8 + pulse * 0.65);
    fx = { toolRpm: 72, muzzleGlow: 0.6 + pulse * 0.45, visorGlow: energy, explodeFlash: 0, auraGlow: 0.85 + pulse * 0.6 };
  } else if (clipName === 'attack') {
    // Alternating left -> right -> simultaneous dual crystalline lance fire with recoil & glow spikes!
    const strikeL = bell(t, 0.08, 0.42);
    const strikeR = bell(t, 0.44, 0.78);
    const strikeBoth = bell(t, 0.84, 1.22);
    const recoilL = bell(t, 0.22, 0.42) * 0.18 + bell(t, 0.98, 1.22) * 0.22;
    const recoilR = bell(t, 0.58, 0.78) * 0.18 + bell(t, 0.98, 1.22) * 0.22;
    const peakMuzzle = Math.max(strikeL, strikeR, strikeBoth * 1.25);

    const hipY = 0.955 - strikeBoth * 0.04;
    j.pelvis.position.set(0, hipY - HIP_OFFSET_Y, -(strikeL + strikeR + strikeBoth) * 0.03);
    j.waist.rotation.y = (strikeL - strikeR) * 0.26;
    j.torso.rotation.set(0.14 + strikeBoth * 0.08, (strikeL - strikeR) * 0.18, 0);
    j.head.rotation.set(-0.14, -(strikeL - strikeR) * 0.28, 0);

    j.halo.position.set(0, haloBaseY + 0.02 + peakMuzzle * 0.03, haloBaseZ);
    j.halo.scale.setScalar(1.0 + peakMuzzle * 0.1);
    j.heart.scale.setScalar(1 + peakMuzzle * 0.14);

    // Arms extend forward aiming twin crystalline lances with recoil kick
    const extL = strikeL + strikeBoth;
    const extR = strikeR + strikeBoth;
    j.shoulderL.rotation.set(-1.12 - extL * 0.22 + recoilL, 0.22, 0.52 - extL * 0.18);
    j.forearmL.rotation.set(-0.32 + extL * 0.22 - recoilL * 0.6, 0, 0);
    j.lanceL.rotation.set(0.08, 0, 0.04);

    j.shoulderR.rotation.set(-1.12 - extR * 0.22 + recoilR, -0.22, -0.52 + extR * 0.18);
    j.forearmR.rotation.set(-0.32 + extR * 0.22 - recoilR * 0.6, 0, 0);
    j.lanceR.rotation.set(0.08, 0, -0.04);

    solveGroundedLeg(j.thighL, j.shinL, j.footL, hipY, j.pelvis.position.z, SOLE_HEIGHT, 0.18, 0);
    solveGroundedLeg(j.thighR, j.shinR, j.footR, hipY, j.pelvis.position.z, SOLE_HEIGHT, -0.14, 0);

    const energy = 1.05 + peakMuzzle * 0.85;
    applyGlowScale(rig, energy, peakMuzzle * 1.1, peakMuzzle * 0.7);
    fx = { toolRpm: 55 + peakMuzzle * 90, muzzleGlow: peakMuzzle, visorGlow: energy, explodeFlash: 0, auraGlow: 0.4 + peakMuzzle * 0.7 };
  } else if (clipName === 'death') {
    // Fall Forward face-down flush to ground
    const f = impactFall(t, 0.15, 0.92, 0.09);
    const dim = Math.max(0.04, 1 - smooth(t, 0.05, 0.88));
    rig.root.rotation.x = f * 1.54;
    j.pelvis.position.y = 1.06 * (1 - f * 0.35);
    j.waist.rotation.x = f * 0.15;
    j.torso.rotation.x = f * 0.12;
    j.head.rotation.x = -0.2 * f;
    j.halo.position.y = haloBaseY - f * 0.08;
    j.halo.rotation.x = f * 0.4;
    j.shoulderL.rotation.set(-0.3 * f, 0, 0.25 + f * 0.65);
    j.shoulderR.rotation.set(-0.3 * f, 0, -0.25 - f * 0.65);
    j.thighL.rotation.x = -0.15 * f;
    j.shinL.rotation.x = 0.25 * f;
    j.thighR.rotation.x = -0.1 * f;
    j.shinR.rotation.x = 0.18 * f;
    seatDeathOnGround(rig, smooth(t, 0.3, 1.05));
    applyGlowScale(rig, dim, 0, 0);
    fx = { toolRpm: 0, muzzleGlow: 0, visorGlow: dim, explodeFlash: 0, auraGlow: 0 };
  } else if (clipName === 'death_2') {
    // Blowback crash onto back
    const f = impactFall(t, 0.08, 0.82, 0.1);
    const dim = Math.max(0.04, 1 - smooth(t, 0.05, 0.82));
    rig.root.rotation.x = -f * 1.56;
    j.pelvis.position.y = 1.06 * (1 - f * 0.32);
    j.torso.rotation.x = -0.12 * f;
    j.head.rotation.x = 0.25 * f;
    j.halo.position.z = haloBaseZ - f * 0.1;
    j.shoulderL.rotation.set(-0.85 * f, 0, 0.25 + f * 0.9);
    j.shoulderR.rotation.set(-0.75 * f, 0, -0.25 - f * 0.85);
    j.thighL.rotation.x = -0.32 * f;
    j.shinL.rotation.x = 0.45 * f;
    j.thighR.rotation.x = -0.22 * f;
    j.shinR.rotation.x = 0.3 * f;
    seatDeathOnGround(rig, smooth(t, 0.25, 0.95));
    applyGlowScale(rig, dim, 0, 0);
    fx = { toolRpm: 0, muzzleGlow: 0, visorGlow: dim, explodeFlash: 0, auraGlow: 0 };
  } else if (clipName === 'death_3') {
    // Spin out sideways-back collapse
    const spin = smooth(t, 0.0, 0.65);
    const f = impactFall(t, 0.18, 0.95, 0.09);
    const dim = Math.max(0.04, 1 - smooth(t, 0.1, 0.9));
    rig.root.rotation.set(0, spin * 2.25, f * 1.5);
    j.pelvis.position.y = 1.06 * (1 - f * 0.28);
    j.shoulderL.rotation.set(-0.2 * f, 0, 0.25 + 0.55 * f);
    j.shoulderR.rotation.set(-0.55 * f, 0, -0.25 - 0.8 * f);
    j.thighL.rotation.x = -0.3 * f;
    j.shinL.rotation.x = 0.55 * f;
    j.thighR.rotation.x = 0.12 * f;
    j.shinR.rotation.x = 0.35 * f;
    seatDeathOnGround(rig, smooth(t, 0.28, 1.05));
    applyGlowScale(rig, dim, 0, 0);
    fx = { toolRpm: 0, muzzleGlow: 0, visorGlow: dim, explodeFlash: 0, auraGlow: 0 };
  } else if (clipName === 'death_4') {
    // Crumple downward into dormant kneeling ruin pose
    const f = impactFall(t, 0.1, 0.88, 0.06);
    const dim = Math.max(0.03, 1 - smooth(t, 0.0, 0.82));
    j.pelvis.position.set(0, 1.06 - f * 0.56, -0.05 * f);
    j.waist.rotation.x = f * 0.38;
    j.torso.rotation.x = f * 0.34;
    j.head.rotation.x = f * 0.42;
    j.halo.position.y = haloBaseY - f * 0.14;
    j.halo.scale.setScalar(1 - f * 0.22);
    j.shoulderL.rotation.set(-0.35 * f, 0, 0.2 + 0.2 * f);
    j.shoulderR.rotation.set(-0.45 * f, 0, -0.2 - 0.2 * f);
    j.thighR.rotation.set(0.2 * f, -0.1 * f, -0.1 * f);
    j.shinR.rotation.x = 1.62 * f;
    j.footR.rotation.x = 0.48 * f;
    j.thighL.rotation.set(-1.18 * f, 0.14 * f, 0.12 * f);
    j.shinL.rotation.x = 1.48 * f;
    j.footL.rotation.x = -0.3 * f;
    seatDeathOnGround(rig, smooth(t, 0.2, 0.96));
    applyGlowScale(rig, dim, 0, 0);
    fx = { toolRpm: 0, muzzleGlow: 0, visorGlow: dim, explodeFlash: 0, auraGlow: 0 };
  } else if (clipName === 'death_explode') {
    // Overload flash -> world-space ballistic scatter & hide piston linkages!
    const detAt = DEATH_EXPLODE_AT.warden ?? 0.4;
    const charge = smooth(t, 0.0, detAt);
    const tauExp = Math.max(0, t - detAt);
    const exploded = t >= detAt;
    const flash = bell(t, detAt - 0.04, detAt + 0.26);

    if (!exploded) {
      const jitter = Math.sin(t * 72) * 0.025 * charge;
      j.torso.rotation.set(-0.12 * charge, jitter, jitter * 0.7);
      j.halo.scale.setScalar(1 + charge * 0.24);
      j.heart.scale.setScalar(1 + charge * 0.35);
      j.shoulderL.rotation.set(-0.45 * charge, 0, 0.45 * charge);
      j.shoulderR.rotation.set(-0.45 * charge, 0, -0.45 * charge);
      applyGlowScale(rig, 1.2 + charge * 1.4, charge, charge * 1.4);
    } else {
      setPistonsVisible(rig, false);
      // Base pelvis & legs collapse down
      const f = impactFall(tauExp, 0.0, 0.65, 0.08);
      j.pelvis.position.y = Math.max(0.18, 1.06 - f * 0.82);
      j.pelvis.rotation.set(f * 1.2, f * 0.4, f * 0.2);

      // Scatter iconic floating segments, heart, mask, arms & lances in WORLD space!
      applyWorldBallistic(j.haloTop, tauExp, 0.2, 3.8, -0.9, 0.08, 2.8, 0.6, 1.8);
      applyWorldBallistic(j.haloWingL, tauExp, 2.1, 3.2, -0.5, 0.08, 1.4, 2.2, 2.6);
      applyWorldBallistic(j.haloWingR, tauExp, -2.0, 3.1, -0.6, 0.08, -1.6, -2.0, -2.4);
      applyWorldBallistic(j.haloRing, tauExp, -0.4, 3.6, -1.1, 0.06, 3.2, 1.2, 0.8);
      applyWorldBallistic(j.heart, tauExp, 0.3, 3.4, 2.4, 0.08, 3.5, 2.4, 1.8);
      applyWorldBallistic(j.head, tauExp, -0.5, 3.5, 1.2, 0.12, 2.2, 1.8, -1.2);
      applyWorldBallistic(j.shoulderL, tauExp, 2.4, 2.8, 0.7, 0.12, 1.6, 2.4, 2.1);
      applyWorldBallistic(j.shoulderR, tauExp, -2.5, 2.7, 0.5, 0.12, -1.4, -2.2, -2.0);
      applyWorldBallistic(j.lanceL, tauExp, 3.0, 2.4, 1.5, 0.07, 1.2, 3.2, 2.4);
      applyWorldBallistic(j.lanceR, tauExp, -3.1, 2.2, 1.4, 0.07, -1.4, -2.8, -2.2);

      // Seat settled wreckage flush on y = 0 near end
      seatDeathOnGround(rig, smooth(tauExp, 0.35, 0.95));
      const dim = Math.max(0.08, 1 - smooth(tauExp, 0.0, 0.75));
      applyGlowScale(rig, dim + flash * 1.6, flash * 1.4, flash * 1.6);
    }

    fx = {
      toolRpm: 0,
      muzzleGlow: flash,
      visorGlow: exploded ? Math.max(0.08, 1 - tauExp) : 1.4,
      explodeFlash: flash,
      auraGlow: flash * 1.5,
    };
  }

  rig.updatePistons();
  return fx;
}

export function buildWardenBClips(rig: WardenBRig, fps = 16): THREE.AnimationClip[] {
  return bakeForgeClips(rig, WARDEN_B_CLIPS, evaluateWardenBClip, fps);
}
