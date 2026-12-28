/**
 * Rampart B (Bulwark) — Grounded IK, Task & 5-Variant Death Animation Rig.
 *
 * Uses analytical 2-bone sagittal leg IK (`solveSagittalLegIK` / `sampleFootCycle` /
 * `maxHipYForReach` from `../rigkit.ts`) so stance feet plant dead flat on `y = 0`
 * with zero sliding. All 5 death variants settle flush onto `y = 0` via `seatDeathOnGround`,
 * and `death_explode` uses world-space `applyWorldBallistic` while hiding `'piston'` linkages.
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
import type { RampartBRig } from './build.ts';

export type RampartBClipName =
  | 'turnaround'
  | 'idle'
  | 'walk'
  | 'run'
  | 'brace'
  | 'work'
  | 'attack'
  | 'death'
  | 'death_2'
  | 'death_3'
  | 'death_4'
  | 'death_explode';

const WALK_DUR = 1.06;
const WALK_STANCE = 0.64;
const WALK_HALF_STRIDE = 0.26;

const RUN_DUR = 0.68;
const RUN_STANCE = 0.54;
const RUN_HALF_STRIDE = 0.34;

export const RAMPART_B_CLIPS: readonly ForgeClipMeta[] = [
  { name: 'turnaround', label: 'Turnaround', category: 'ref', duration: 1.0, loop: true, groundSpeed: 0 },
  { name: 'idle', label: 'Idle', category: 'locomotion', duration: 3.0, loop: true, groundSpeed: 0 },
  {
    name: 'walk',
    label: 'March',
    category: 'locomotion',
    duration: WALK_DUR,
    loop: true,
    groundSpeed: (2 * WALK_HALF_STRIDE) / (WALK_DUR * WALK_STANCE),
  },
  {
    name: 'run',
    label: 'Charge Jog',
    category: 'locomotion',
    duration: RUN_DUR,
    loop: true,
    groundSpeed: (2 * RUN_HALF_STRIDE) / (RUN_DUR * RUN_STANCE),
  },
  { name: 'brace', label: 'Shield Wall', category: 'task', duration: 2.2, loop: true, groundSpeed: 0 },
  { name: 'work', label: 'Shield Bash', category: 'task', duration: 1.45, loop: true, groundSpeed: 0 },
  { name: 'attack', label: 'Pile-Bunker', category: 'task', duration: 1.25, loop: true, groundSpeed: 0 },
  { name: 'death', label: 'Fall Fwd', category: 'death', duration: 1.40, loop: false, groundSpeed: 0 },
  { name: 'death_2', label: 'Blowback', category: 'death', duration: 1.40, loop: false, groundSpeed: 0 },
  { name: 'death_3', label: 'Spin Out', category: 'death', duration: 1.40, loop: false, groundSpeed: 0 },
  { name: 'death_4', label: 'Crumple', category: 'death', duration: 1.40, loop: false, groundSpeed: 0 },
  { name: 'death_explode', label: 'Explode', category: 'death', duration: 1.50, loop: false, groundSpeed: 0 },
];

// Exact neutral rest leg geometry measured directly from build.ts
const HIP_OFFSET_Y = -0.02;
const HIP_REST: readonly [number, number, number] = [0, 0, 0];
const KNEE_REST: readonly [number, number, number] = [0, -0.40, 0.03];
const FOOT_REST: readonly [number, number, number] = [0, -0.78, 0.01];
/** Vertical distance from foot pivot down to flat armored sole plane (level foot). */
const SOLE_HEIGHT = 0.090;
/** Extra foot clearance multiplier for heel-strike/toe-off edge tilt. */
const FOOT_HALF_LEN = 0.22;

const DETONATE_T = DEATH_EXPLODE_AT.rampart ?? 0.40;

export function resetRampartBToRest(rig: RampartBRig): void {
  resetRigToRest(rig);
}

const _ikBox = new THREE.Box3();
const _footTmpBox = new THREE.Box3();

function solveGroundedLegs(
  rig: RampartBRig,
  pelvisY: number,
  pelvisZ: number,
  footRY: number,
  footRZ: number,
  footRPitch: number,
  footLY: number,
  footLZ: number,
  footLPitch: number,
  splayY = 0.16,
  splayZ = 0.16,
): void {
  const j = rig.joints;
  const cosSplay = Math.cos(splayZ);
  // Adjust target height cleanly for leg abduction splay so soles match y = 0 exactly
  const adjRY = footRY / Math.max(0.85, cosSplay);
  const adjLY = footLY / Math.max(0.85, cosSplay);
  const maxR = maxHipYForReach(HIP_REST, KNEE_REST, FOOT_REST, pelvisZ, footRZ, adjRY, 0.985);
  const maxL = maxHipYForReach(HIP_REST, KNEE_REST, FOOT_REST, pelvisZ, footLZ, adjLY, 0.985);
  const hipWorldY = Math.min(pelvisY + HIP_OFFSET_Y, maxR, maxL);
  j.pelvis.position.y = hipWorldY - HIP_OFFSET_Y;
  j.pelvis.position.z = pelvisZ;

  const ikR = solveSagittalLegIK(HIP_REST, KNEE_REST, FOOT_REST, hipWorldY, pelvisZ, adjRY, footRZ, -1, footRPitch);
  const ikL = solveSagittalLegIK(HIP_REST, KNEE_REST, FOOT_REST, hipWorldY, pelvisZ, adjLY, footLZ, -1, footLPitch);

  j.thighR.rotation.set(ikR.hipRx, splayY, -splayZ);
  j.shinR.rotation.set(ikR.kneeRx, 0, 0);
  j.footR.rotation.set(ikR.footRx, 0, splayZ);

  j.thighL.rotation.set(ikL.hipRx, -splayY, splayZ);
  j.shinL.rotation.set(ikL.kneeRx, 0, 0);
  j.footL.rotation.set(ikL.footRx, 0, -splayZ);

  // Pin lowest foot sole plane strictly >= 0.0 so rolled pelvis/splay/toe pitch NEVER sinks underground!
  rig.root.updateMatrixWorld(true);
  _footTmpBox.setFromObject(j.footR);
  _ikBox.setFromObject(j.footL);
  const minFootY = Math.min(_footTmpBox.min.y, _ikBox.min.y);
  if (Number.isFinite(minFootY) && minFootY < 0) {
    j.pelvis.position.y -= minFootY;
  }
}

/**
 * Evaluate any Rampart B animation clip continuously at `timeSec`.
 * Returns FX telemetry (`toolRpm`, `muzzleGlow`, `visorGlow`, `explodeFlash`).
 */
export function evaluateRampartBClip(
  rig: RampartBRig,
  clipName: RampartBClipName | string,
  timeSec: number,
): ForgeFxState {
  snapshotRigRest(rig);
  resetRigToRest(rig);
  const j = rig.joints;
  const fx: ForgeFxState = { toolRpm: 0, muzzleGlow: 0.15, visorGlow: 1.0, explodeFlash: 0 };

  if (clipName === 'turnaround') {
    rig.setPose('turnaround');
    return fx;
  }

  const meta = RAMPART_B_CLIPS.find((c) => c.name === clipName) ?? RAMPART_B_CLIPS[1]!;
  const dur = meta.duration;
  const t = meta.loop ? ((timeSec % dur) + dur) % dur : Math.max(0, Math.min(dur, timeSec));
  const u = dur > 0 ? t / dur : 0;
  const tau = u * Math.PI * 2;

  if (clipName === 'idle') {
    const breath = Math.sin(tau);
    const scan = Math.sin(tau - 0.6) * 0.20 + Math.sin(tau * 2) * 0.05;
    const pelY = 0.86 + breath * 0.015;
    j.waist.rotation.set(0.05 + breath * 0.022, scan * 0.16, 0);
    j.head.rotation.set(0.02 + Math.sin(tau * 1.5) * 0.03, scan * 0.85, 0);
    solveGroundedLegs(rig, pelY, 0, SOLE_HEIGHT, 0.01, 0, SOLE_HEIGHT, 0.01, 0, 0.18, 0.18);

    // Hero resting pile-bunker low forward-downward
    j.shoulderR.rotation.set(0, 0.08, -0.14);
    j.upperArmR.rotation.set(0.06 + breath * 0.025, 0.14, -0.18);
    j.forearmR.rotation.set(-0.56 - breath * 0.03, -0.08, -0.04);
    j.bunkerR.rotation.set(1.00, -0.16, 0.06);
    j.ramHead.position.set(0, -0.09, 0.46);

    // Towering blast shield breathing gently on LEFT arm
    j.shoulderL.rotation.set(0, -0.08, 0.14);
    j.upperArmL.rotation.set(-0.08 + breath * 0.025, -0.08, 0.20);
    j.forearmL.rotation.set(-0.68 - breath * 0.03, 0.14, 0.04);
    j.shieldL.rotation.set(0.71, 0.24, -0.06);

    fx.visorGlow = 0.95 + Math.sin(tau * 2) * 0.08;
    fx.muzzleGlow = 0.10;
  } else if (clipName === 'walk' || clipName === 'run') {
    const isRun = clipName === 'run';
    const stance = isRun ? RUN_STANCE : WALK_STANCE;
    const halfStride = isRun ? RUN_HALF_STRIDE : WALK_HALF_STRIDE;
    const lift = isRun ? 0.17 : 0.11;
    const heelPitch = isRun ? -0.18 : -0.12;
    const toePitch = isRun ? 0.24 : 0.16;

    const rFoot = sampleFootCycle(u, {
      stanceFrac: stance,
      halfStride,
      centerZ: 0.01,
      restY: SOLE_HEIGHT,
      lift,
      heelStrikePitch: heelPitch,
      toeOffPitch: toePitch,
    });
    const lFoot = sampleFootCycle(u + 0.5, {
      stanceFrac: stance,
      halfStride,
      centerZ: 0.01,
      restY: SOLE_HEIGHT,
      lift,
      heelStrikePitch: heelPitch,
      toeOffPitch: toePitch,
    });

    const bob = Math.cos(tau * 2) * (isRun ? 0.032 : 0.022);
    const basePelY = isRun ? 0.80 : 0.83;
    const lean = isRun ? 0.22 : 0.10;
    const sway = Math.sin(tau) * (isRun ? 0.085 : 0.065);
    const roll = Math.sin(tau) * (isRun ? 0.06 : 0.048);

    j.pelvis.position.x = Math.sin(tau) * (isRun ? 0.028 : 0.024);
    j.pelvis.rotation.set(0, -sway * 0.65, roll * 0.45);
    j.waist.rotation.set(lean + Math.cos(tau * 2) * 0.022, sway * 1.35, -roll * 0.75);
    j.head.rotation.set(-lean * 0.62, -sway * 0.85, roll * 0.30);

    const rClear = Math.abs(Math.sin(rFoot.pitch)) * FOOT_HALF_LEN;
    const lClear = Math.abs(Math.sin(lFoot.pitch)) * FOOT_HALF_LEN;
    solveGroundedLegs(
      rig,
      basePelY + bob,
      0,
      rFoot.y + rClear,
      rFoot.z,
      rFoot.pitch,
      lFoot.y + lClear,
      lFoot.z,
      lFoot.pitch,
      isRun ? 0.14 : 0.16,
      isRun ? 0.11 : 0.12,
    );

    const swing = Math.sin(tau) * (isRun ? 0.28 : 0.16);
    // Heavy right pile-bunker pumps opposite left foot
    j.shoulderR.rotation.set(0, 0.06, -0.14);
    j.upperArmR.rotation.set(0.08 - swing, 0.12, -0.18);
    j.forearmR.rotation.set(isRun ? -0.78 : -0.58, -0.06, -0.04);
    j.bunkerR.rotation.set(isRun ? 1.12 : 1.00, -0.14, 0.06);
    j.ramHead.position.set(0, -0.09, 0.46 + (isRun ? Math.abs(Math.sin(tau * 2)) * 0.03 : 0));

    // Left blast shield stays raised guarding forward with weighty counter-swing
    j.shoulderL.rotation.set(0, -0.12, 0.14);
    j.upperArmL.rotation.set((isRun ? -0.24 : -0.10) + swing * 0.55, -0.06, 0.20);
    j.forearmL.rotation.set(isRun ? -0.82 : -0.68, 0.14, 0.04);
    j.shieldL.rotation.set(isRun ? 0.88 : 0.71, 0.18, -0.06);
    fx.visorGlow = isRun ? 1.15 : 1.0;
    fx.toolRpm = isRun ? 0.4 : 0.15;
  } else if (clipName === 'brace') {
    // Low crouched shield-wall stance with periodic incoming-round impact shudder!
    const impact = bell(u, 0.22, 0.34) * 1.0 + bell(u, 0.62, 0.72) * 0.7;
    const breath = Math.sin(tau) * 0.012;
    const pelY = 0.72 + breath - impact * 0.018;
    solveGroundedLegs(rig, pelY, -0.04, SOLE_HEIGHT, -0.08, 0, SOLE_HEIGHT, 0.10, 0, 0.20, 0.18);

    j.waist.rotation.set(0.18 - impact * 0.05, 0.36 + impact * 0.06, 0);
    j.head.rotation.set(-0.10 + impact * 0.04, -0.32, 0);

    j.shoulderL.rotation.set(-0.22, -0.26, 0.14);
    j.upperArmL.rotation.set(-0.34 + impact * 0.08, 0.22, 0.16);
    j.forearmL.rotation.set(-0.74 - impact * 0.06, 0.18, 0.04);
    j.shieldL.rotation.set(0.68 + impact * 0.08, 0.12 - impact * 0.06, -0.06);

    j.shoulderR.rotation.set(0, 0.12, -0.16);
    j.upperArmR.rotation.set(0.12, 0.16, -0.22);
    j.forearmR.rotation.set(-0.62, -0.10, -0.06);
    j.bunkerR.rotation.set(0.96, -0.18, 0.06);

    fx.muzzleGlow = 0.15 + impact * 0.85;
    fx.visorGlow = 1.15 + impact * 0.25;
  } else if (clipName === 'work') {
    // Heavy defensive shield bash / horizontal sweep slam!
    const wind = smooth(u, 0.0, 0.32) * (1 - smooth(u, 0.32, 0.44));
    const bash = smooth(u, 0.32, 0.48) * (1 - smooth(u, 0.62, 0.96));
    const pelY = 0.80 - bash * 0.04 + wind * 0.02;
    solveGroundedLegs(rig, pelY, bash * 0.08 - wind * 0.04, SOLE_HEIGHT, -0.06, 0, SOLE_HEIGHT, 0.10, 0, 0.20, 0.17);

    j.waist.rotation.set(0.12 + bash * 0.16 - wind * 0.08, -wind * 0.38 + bash * 0.44, 0);
    j.head.rotation.set(-0.08, wind * 0.30 - bash * 0.36, 0);

    j.shoulderL.rotation.set(-0.20 * bash, -0.28 * bash + 0.18 * wind, 0.14);
    j.upperArmL.rotation.set(-0.18 - bash * 0.62 + wind * 0.18, 0.22 * bash - 0.18 * wind, 0.18);
    j.forearmL.rotation.set(-0.68 - bash * 0.14, 0.14, 0.04);
    j.shieldL.rotation.set(0.70 + bash * 0.22, 0.24 - bash * 0.24, -0.06);

    j.shoulderR.rotation.set(0.10 * bash, 0.08, -0.16);
    j.upperArmR.rotation.set(0.10 + bash * 0.18, 0.12, -0.22);
    j.forearmR.rotation.set(-0.62, -0.08, -0.06);
    j.bunkerR.rotation.set(0.98, -0.14, 0.06);

    fx.toolRpm = bash * 1.2;
    fx.visorGlow = 1.05 + bash * 0.30;
  } else if (clipName === 'attack') {
    // Massive right-arm pile-bunker horizontal punch thrust + telescoping ram slam + recoil!
    const wind = smooth(u, 0.0, 0.30) * (1 - smooth(u, 0.30, 0.42));
    const punch = smooth(u, 0.30, 0.42) * (1 - smooth(u, 0.54, 0.88));
    const snap = bell(u, 0.36, 0.52);

    const pelY = 0.78 - punch * 0.05 + wind * 0.02;
    solveGroundedLegs(rig, pelY, punch * 0.10 - wind * 0.05, SOLE_HEIGHT, -0.06, 0, SOLE_HEIGHT, 0.10, 0, 0.20, 0.17);

    j.waist.rotation.set(0.16 + punch * 0.14 - wind * 0.06, wind * 0.36 - punch * 0.44, 0);
    j.head.rotation.set(-0.10, -wind * 0.26 + punch * 0.34, 0);

    // Right arm drives straight forward horizontally (world pitch ~ 0 deg at peak!)
    const sRx = -0.12 * punch;
    const uRx = 0.06 + wind * 0.24 - punch * 0.84;
    const fRx = -0.58 + punch * 0.12;
    const parentPitch = j.waist.rotation.x + sRx + uRx + fRx;
    j.shoulderR.rotation.set(sRx, -0.18 * punch + 0.12 * wind, -0.10);
    j.upperArmR.rotation.set(uRx, -0.14 * punch, -0.12);
    j.forearmR.rotation.set(fRx, 0.08 * punch, 0.04);
    j.bunkerR.rotation.set(-parentPitch * punch + 1.00 * (1 - punch), 0.22 * punch - 0.12 * (1 - punch), -0.04 * punch);
    // Massive pneumatic ram piston spike extension on impact!
    j.ramHead.position.set(0, -0.09, 0.46 + snap * 0.34);

    // Left shield braces cleanly back-left as counterweight
    j.shoulderL.rotation.set(0.08 * punch, 0.16 * punch, 0.16);
    j.upperArmL.rotation.set(-0.14, 0.10, 0.24);
    j.forearmL.rotation.set(-0.72, 0.10, 0.06);
    j.shieldL.rotation.set(0.58, 0.34, -0.08);

    fx.muzzleGlow = 0.2 + snap * 2.4;
    fx.toolRpm = snap * 3.0;
    fx.visorGlow = 1.15 + snap * 0.35;
  } else if (clipName === 'death') {
    // Fall Forward — shield & chest slam onto floor, heavy settle flush at y = 0
    const hit = bell(u, 0.0, 0.20);
    const f = impactFall(t, 0.18, 0.86, 0.08);
    j.pelvis.position.set(0, 0.86 - f * 0.56, f * 0.18);
    j.pelvis.rotation.set(f * 1.48 - hit * 0.12, 0, f * 0.14);
    j.waist.rotation.set(0.14 + f * 0.12, 0, 0);
    j.head.rotation.set(-0.22 * f, 0.25 * f, 0);
    j.thighR.rotation.set(-0.45 * f, 0.18, -0.18);
    j.shinR.rotation.set(0.65 * f, 0, 0);
    j.thighL.rotation.set(-0.25 * f, -0.18, 0.18);
    j.shinL.rotation.set(0.42 * f, 0, 0);
    j.upperArmR.rotation.set(-0.40 * f, 0.10, -0.52 * f);
    j.bunkerR.rotation.set(1.0 + f * 0.35, 0, 0);
    j.upperArmL.rotation.set(-0.55 * f, 0, 0.62 * f);
    j.shieldL.rotation.set(0.75 + f * 0.40, 0.22, 0);
    fx.visorGlow = Math.max(0, 1 - u * 1.6);
    seatDeathOnGround(rig, Math.min(1, f));
  } else if (clipName === 'death_2') {
    // Blowback — staggers backward, slams onto rear dorsal radiator exhausts!
    const kick = bell(u, 0.0, 0.24);
    const f = impactFall(t, 0.20, 0.84, 0.09);
    j.pelvis.position.set(0, 0.86 - f * 0.58, -f * 0.26);
    j.pelvis.rotation.set(-f * 1.50 + kick * 0.15, 0, -f * 0.08);
    j.waist.rotation.set(-0.18 * f, 0, 0);
    j.head.rotation.set(0.28 * f, -0.22 * f, 0);
    j.thighR.rotation.set(-0.35 * f, 0.22, -0.22);
    j.shinR.rotation.set(0.55 * f, 0, 0);
    j.thighL.rotation.set(-0.48 * f, -0.22, 0.22);
    j.shinL.rotation.set(0.72 * f, 0, 0);
    j.upperArmR.rotation.set(-0.65 * f, 0, -0.68 * f);
    j.bunkerR.rotation.set(1.10, 0, 0);
    j.upperArmL.rotation.set(-0.75 * f, 0, 0.72 * f);
    j.shieldL.rotation.set(0.70, 0.18, 0);
    fx.visorGlow = Math.max(0, 1 - u * 1.5);
    seatDeathOnGround(rig, Math.min(1, f));
  } else if (clipName === 'death_3') {
    // Spin Out — twisted side collapse onto right pile-bunker arm
    const f = impactFall(t, 0.16, 0.88, 0.07);
    j.pelvis.position.set(-f * 0.10, 0.86 - f * 0.58, 0);
    j.pelvis.rotation.set(f * 0.26, -f * 1.45, -f * 1.46);
    j.waist.rotation.set(0.10, -f * 0.35, 0);
    j.head.rotation.set(0.12 * f, 0.32 * f, 0.20 * f);
    j.thighR.rotation.set(-0.20 * f, 0.16, -0.28 * f);
    j.shinR.rotation.set(0.55 * f, 0, 0);
    j.thighL.rotation.set(-0.52 * f, -0.18, 0.20);
    j.shinL.rotation.set(0.85 * f, 0, 0);
    j.upperArmR.rotation.set(-0.32 * f, 0, -0.28);
    j.upperArmL.rotation.set(-0.48 * f, 0.24 * f, 0.44 * f);
    j.shieldL.rotation.set(0.92, 0.12, 0);
    fx.visorGlow = Math.max(0, 1 - u * 1.7);
    seatDeathOnGround(rig, Math.min(1, f));
  } else if (clipName === 'death_4') {
    // Crumple — hydraulic failure kneeling straight down into a slumped wreck!
    const f = impactFall(t, 0.12, 0.80, 0.06);
    const slump = smooth(u, 0.42, 0.90);
    j.pelvis.position.set(0, 0.86 - f * 0.46, 0);
    j.thighR.rotation.set(-1.18 * f, 0.22, -0.18);
    j.shinR.rotation.set(1.88 * f, 0, 0);
    j.footR.rotation.set(-0.70 * f, 0, 0.18);
    j.thighL.rotation.set(-1.18 * f, -0.22, 0.18);
    j.shinL.rotation.set(1.88 * f, 0, 0);
    j.footL.rotation.set(-0.70 * f, 0, -0.18);
    j.waist.rotation.set(0.10 + slump * 0.62, slump * 0.14, slump * 0.08);
    j.head.rotation.set(0.35 * slump, -0.18 * slump, 0.15 * slump);
    j.upperArmR.rotation.set(-0.22 * slump, 0, -0.22);
    j.forearmR.rotation.set(-0.56 - slump * 0.24, 0, 0);
    j.bunkerR.rotation.set(1.0 + slump * 0.30, -0.15, 0);
    j.upperArmL.rotation.set(-0.34 * slump, 0.10, 0.24);
    j.shieldL.rotation.set(0.72 + slump * 0.38, 0.24, 0);
    fx.visorGlow = Math.max(0, 1 - u * 1.4);
    seatDeathOnGround(rig, Math.min(1, f));
  } else if (clipName === 'death_explode') {
    // Catastrophic core detonation: hides hydraulic piston linkages, scatters heavy armor world-space!
    const pre = smooth(t, 0, DETONATE_T);
    const tauExp = Math.max(0, t - DETONATE_T);
    if (t >= DETONATE_T) {
      setPistonsVisible(rig, false);
      fx.explodeFlash = Math.exp(-tauExp * 8.0) * 3.8;
      fx.visorGlow = 0;

      // Collapse core pelvis/legs flat
      const dropF = impactFall(tauExp, 0.0, 0.45, 0.08);
      j.pelvis.position.set(0, 0.86 - dropF * 0.60, 0);
      j.pelvis.rotation.set(-dropF * 1.38, 0, dropF * 0.24);
      j.thighR.rotation.set(-0.4 * dropF, 0.24, -0.45 * dropF);
      j.thighL.rotation.set(-0.5 * dropF, -0.24, 0.45 * dropF);

      // World-space ballistic scatter clamped cleanly to y >= minFloorY!
      applyWorldBallistic(j.shieldL, tauExp, 2.8, 2.6, 1.4, 0.10, 1.3, 0.8, -0.9);
      applyWorldBallistic(j.bunkerR, tauExp, -2.6, 2.2, 1.6, 0.16, 0.8, -1.2, 0.9);
      applyWorldBallistic(j.ramHead, tauExp, -3.6, 3.0, 2.4, 0.15, 2.2, 1.8, -1.1);
      applyWorldBallistic(j.backpack, tauExp, 0.2, 3.4, -2.8, 0.22, -1.5, 0.6, 0.4);
      applyWorldBallistic(j.stackR, tauExp, -1.8, 4.2, -2.6, 0.13, 2.6, -1.2, 1.8);
      applyWorldBallistic(j.stackL, tauExp, 1.9, 4.0, -2.4, 0.13, -2.2, 1.4, -1.6);
      applyWorldBallistic(j.head, tauExp, 0.4, 4.6, 1.2, 0.18, 2.8, 1.2, 0.9);
      applyWorldBallistic(j.shoulderR, tauExp, -2.2, 3.2, -0.6, 0.18, -1.2, 0.8, -2.0);
      applyWorldBallistic(j.shoulderL, tauExp, 2.4, 3.1, -0.4, 0.18, 1.2, -0.9, 1.8);
      seatDeathOnGround(rig, Math.min(1, dropF));
    } else {
      // Overheating shiver right before detonation!
      const jitter = Math.sin(t * 72) * 0.025 * pre;
      j.pelvis.position.set(jitter, 0.86 - pre * 0.06, jitter * 0.5);
      j.waist.rotation.set(-0.08 * pre, 0, jitter * 1.4);
      j.head.rotation.set(-0.18 * pre, 0, 0);
      solveGroundedLegs(rig, 0.86 - pre * 0.06, 0, SOLE_HEIGHT, 0.01, 0, SOLE_HEIGHT, 0.01, 0, 0.18, 0.18);
      fx.visorGlow = 1.2 + pre * 2.5;
      fx.muzzleGlow = pre * 1.8;
    }
  }

  rig.updatePistons();
  return fx;
}

/** Bake all Rampart B clips into standard `THREE.AnimationClip[]` for `AnimationMixer`. */
export function buildRampartBClips(rig: RampartBRig, fps = 24): THREE.AnimationClip[] {
  return bakeForgeClips(rig, RAMPART_B_CLIPS, evaluateRampartBClip, fps);
}
