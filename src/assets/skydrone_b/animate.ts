/**
 * Sky Relay (`skydrone_b`) — Complete Airborne Flight, Task & Crash-Death Animation Rig.
 *
 * Covers:
 * - Locomotion (smooth airborne hover/flight keeping chassis well above y = 0.65,
 *   continuous counter-rotating turbofans & sweeping relay dish):
 *   `idle` (figure-8 hover sway), `walk` (cruise pitch, tilted nacelles, groundSpeed: 1.8),
 *   `run` (banked fast dash, groundSpeed: 3.2).
 * - Tasks:
 *   `aura_pulse` (expanding holographic belly relay beacon ring + rapid radar sweep, `auraGlow`),
 *   `scan` (nose optic + turret sweep + dish tracking),
 *   `attack` (banked target lock + alternating twin-barrel pulse recoil bursts!).
 * - 5 Crash/Death variants (spiral/tumble cleanly down to rest flush on y = 0):
 *   `death` (nose-dive crash), `death_2` (rear thruster blowback flip),
 *   `death_3` (wing-rotor spiral spin-in), `death_4` (power-loss pancake drop),
 *   `death_explode` (mid-air overload flash + world-space ballistic scatter of
 *   nacelles, dish, turret, tailPod & hull resting cleanly on y = 0 with hidden pistons).
 * - Reference pose: `turnaround`.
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
  type ForgeUnitRig,
} from '../forge-kit.ts';
import { bell, impactFall, smooth } from '../rigkit.ts';
import type { SkydroneBRig } from './build.ts';

export type SkydroneBClipName =
  | 'turnaround'
  | 'idle'
  | 'walk'
  | 'run'
  | 'aura_pulse'
  | 'scan'
  | 'attack'
  | 'death'
  | 'death_2'
  | 'death_3'
  | 'death_4'
  | 'death_explode';

export const SKYDRONE_B_CLIPS: readonly ForgeClipMeta[] = [
  { name: 'turnaround', label: 'Turnaround', category: 'ref', duration: 1.0, loop: true, groundSpeed: 0 },
  { name: 'idle', label: 'Idle Hover', category: 'locomotion', duration: 3.2, loop: true, groundSpeed: 0 },
  { name: 'walk', label: 'Cruise', category: 'locomotion', duration: 1.4, loop: true, groundSpeed: 1.8 },
  { name: 'run', label: 'Dash', category: 'locomotion', duration: 1.0, loop: true, groundSpeed: 3.2 },
  { name: 'aura_pulse', label: 'Aura Pulse', category: 'task', duration: 2.4, loop: true, groundSpeed: 0 },
  { name: 'scan', label: 'Scan', category: 'task', duration: 2.6, loop: true, groundSpeed: 0 },
  { name: 'attack', label: 'Attack', category: 'task', duration: 1.2, loop: true, groundSpeed: 0 },
  { name: 'death', label: 'Nose Dive', category: 'death', duration: 1.45, loop: false, groundSpeed: 0 },
  { name: 'death_2', label: 'Blowback', category: 'death', duration: 1.45, loop: false, groundSpeed: 0 },
  { name: 'death_3', label: 'Spiral In', category: 'death', duration: 1.50, loop: false, groundSpeed: 0 },
  { name: 'death_4', label: 'Pancake', category: 'death', duration: 1.35, loop: false, groundSpeed: 0 },
  { name: 'death_explode', label: 'Explode', category: 'death', duration: 1.65, loop: false, groundSpeed: 0 },
];

const BASE_HOVER_Y = 1.06;
const EXPLODE_AT = 0.34;
const BARREL_REST_Z = 0.08;

function setEnergyFx(
  rig: SkydroneBRig,
  opts: {
    thruster?: number;
    optic?: number;
    downwash?: number;
    plume?: number;
    aura?: number;
    auraScale?: number;
    flashR?: number;
    flashL?: number;
  },
): void {
  const fx = rig.fx;
  if (!fx) return;
  const thr = opts.thruster ?? 2.15;
  fx.thrusterMat.emissiveIntensity = thr;
  fx.thrusterCoreMat.opacity = Math.min(1, Math.max(0, thr / 2.2));
  fx.opticMat.emissiveIntensity = opts.optic ?? 1.75;
  fx.downwashMat.opacity = opts.downwash ?? 0.68;
  fx.plumeOpacity.value = opts.plume ?? 0.36;
  fx.auraMat.opacity = opts.aura ?? 0.0;
  fx.auraConeMat.opacity = (opts.aura ?? 0.0) * 0.46;
  if (opts.auraScale !== undefined) {
    rig.joints.auraRing.scale.set(opts.auraScale, 1, opts.auraScale);
  }
  fx.muzzleFlashMatR.opacity = opts.flashR ?? 0.0;
  fx.muzzleFlashMatL.opacity = opts.flashL ?? 0.0;
}

export function resetSkydroneBToRest(rig: SkydroneBRig): void {
  snapshotRigRest(rig);
  resetRigToRest(rig);
  rig.joints.barrelR.position.z = BARREL_REST_Z;
  rig.joints.barrelL.position.z = BARREL_REST_Z;
  setEnergyFx(rig, {
    thruster: 2.15,
    optic: 1.75,
    downwash: 0.42,
    plume: 0.26,
    aura: 0.0,
    auraScale: 1.0,
    flashR: 0.0,
    flashL: 0.0,
  });
  rig.updatePistons();
}

export function evaluateSkydroneBClip(
  rig: SkydroneBRig,
  clipName: string,
  timeSec: number,
): ForgeFxState {
  resetSkydroneBToRest(rig);
  const j = rig.joints;
  const meta = SKYDRONE_B_CLIPS.find((c) => c.name === clipName) ?? SKYDRONE_B_CLIPS[0]!;
  const t = meta.loop
    ? ((timeSec % meta.duration) + meta.duration) % meta.duration
    : Math.max(0, Math.min(meta.duration, timeSec));
  const u = t / Math.max(1e-4, meta.duration);
  const w = u * Math.PI * 2;

  const fxState: ForgeFxState = {
    toolRpm: 0,
    muzzleGlow: 0,
    visorGlow: 0.45,
    explodeFlash: 0,
    auraGlow: 0,
  };

  if (clipName === 'turnaround') {
    rig.setPose('turnaround');
    setEnergyFx(rig, { thruster: 2.15, optic: 1.75, downwash: 0.68, plume: 0.36, aura: 0, auraScale: 1 });
    return fxState;
  }

  // Smooth continuous counter-rotating turbofans for live flight clips
  const spinFans = (rpm: number) => {
    const rate = (rpm / 60) * Math.PI * 2;
    j.rotorR.rotation.y = t * rate;
    j.rotorL.rotation.y = -t * rate;
    fxState.toolRpm = rpm;
  };

  // ============================================================
  // LOCOMOTION (airborne — chassis always well above y = 0.65!)
  // ============================================================
  if (clipName === 'idle') {
    spinFans(420);
    // Gentle figure-8 hover sway
    j.hull.position.set(
      Math.sin(w) * 0.055,
      BASE_HOVER_Y + 0.04 + Math.sin(w * 2) * 0.038,
      Math.sin(w * 2) * 0.025,
    );
    j.hull.rotation.set(
      0.025 + Math.cos(w * 2) * 0.028,
      Math.sin(w) * 0.045,
      -Math.cos(w) * 0.038,
    );
    j.nacelleR.rotation.x = Math.sin(w + 0.4) * 0.05;
    j.nacelleL.rotation.x = Math.sin(w - 0.4) * 0.05;
    j.dish.rotation.y = Math.sin(w) * 0.45;
    j.dishTilt.rotation.x = -0.62 + Math.cos(w * 2) * 0.06;
    j.noseSensor.rotation.y = Math.sin(w * 2) * 0.12;
    j.turretYaw.rotation.y = Math.sin(w) * 0.10;
    setEnergyFx(rig, {
      thruster: 2.1 + Math.sin(w * 2) * 0.2,
      optic: 1.75 + Math.sin(w * 2) * 0.15,
      downwash: 0.72 + Math.sin(w * 2) * 0.08,
      plume: 0.36 + Math.sin(w * 2) * 0.05,
    });
    rig.updatePistons();
    return fxState;
  }

  if (clipName === 'walk') {
    spinFans(640);
    // Steady cruising forward pitch with vectored forward-tilted nacelles
    j.hull.position.set(
      Math.sin(w) * 0.03,
      BASE_HOVER_Y + 0.05 + Math.sin(w * 2) * 0.042,
      0.02,
    );
    j.hull.rotation.set(
      0.16 + Math.sin(w * 2) * 0.025,
      Math.sin(w) * 0.03,
      -Math.cos(w) * 0.045,
    );
    j.nacelleR.rotation.x = 0.28 + Math.sin(w) * 0.04;
    j.nacelleL.rotation.x = 0.28 - Math.sin(w) * 0.04;
    j.dish.rotation.y = Math.sin(w) * 0.25;
    j.dishTilt.rotation.x = -0.68;
    j.turretPitch.rotation.x = -0.06;
    setEnergyFx(rig, {
      thruster: 2.45 + Math.sin(w * 4) * 0.18,
      optic: 1.85,
      downwash: 0.80,
      plume: 0.44,
    });
    rig.updatePistons();
    return fxState;
  }

  if (clipName === 'run') {
    spinFans(920);
    // Aggressive banked fast dash
    const bank = Math.sin(w) * 0.18;
    j.hull.position.set(
      Math.sin(w) * 0.08,
      BASE_HOVER_Y + 0.08 + Math.cos(w * 2) * 0.048,
      0.05,
    );
    j.hull.rotation.set(
      0.29 + Math.sin(w * 2) * 0.03,
      bank * 0.45,
      -bank,
    );
    j.nacelleR.rotation.x = 0.46 + bank * 0.22;
    j.nacelleL.rotation.x = 0.46 - bank * 0.22;
    j.dish.rotation.y = -bank * 0.6;
    j.dishTilt.rotation.x = -0.82;
    j.turretPitch.rotation.x = -0.14;
    j.antennaR.rotation.x = -0.68;
    j.antennaL.rotation.x = -0.68;
    fxState.visorGlow = 0.72;
    setEnergyFx(rig, {
      thruster: 2.95 + Math.sin(w * 6) * 0.22,
      optic: 2.15,
      downwash: 0.92,
      plume: 0.56,
    });
    rig.updatePistons();
    return fxState;
  }

  // ============================================================
  // TASKS (`aura_pulse`, `scan`, `attack`)
  // ============================================================
  if (clipName === 'aura_pulse') {
    spinFans(560);
    // Rising relay pulse hover + rapid 360° dish sweep + expanding holographic beacon ring!
    const pulse = smooth(u, 0.0, 0.18) * (1 - smooth(u, 0.78, 1.0));
    const ringWave = (u * 1.0) % 1.0;
    const ringOpacity = Math.sin(ringWave * Math.PI) * 0.92;
    const ringScale = 0.55 + ringWave * 0.92;

    j.hull.position.set(0, BASE_HOVER_Y + 0.12 + pulse * 0.09 + Math.sin(w * 2) * 0.025, 0);
    j.hull.rotation.set(0.02 * Math.sin(w), 0.04 * Math.sin(w), 0.02 * Math.cos(w));
    j.nacelleR.rotation.x = -0.06 + Math.sin(w) * 0.03;
    j.nacelleL.rotation.x = -0.06 + Math.cos(w) * 0.03;
    // Rapid full 360° radar relay sweep!
    j.dish.rotation.y = w * 2.0;
    j.dishTilt.rotation.x = -0.44 + Math.sin(w * 2) * 0.08;
    j.turretYaw.rotation.y = Math.sin(w) * 0.15;

    fxState.auraGlow = Math.max(pulse, ringOpacity);
    fxState.visorGlow = 0.85 + ringOpacity * 0.25;
    setEnergyFx(rig, {
      thruster: 2.35 + ringOpacity * 0.45,
      optic: 2.2 + ringOpacity * 0.5,
      downwash: 0.82,
      plume: 0.45,
      aura: ringOpacity,
      auraScale: ringScale,
    });
    rig.updatePistons();
    return fxState;
  }

  if (clipName === 'scan') {
    spinFans(460);
    const sweep = Math.sin(w);
    const sweep2 = Math.sin(w * 2);
    j.hull.position.set(sweep * 0.04, BASE_HOVER_Y + 0.05 + Math.cos(w * 2) * 0.03, 0);
    j.hull.rotation.set(0.04 + sweep2 * 0.03, sweep * 0.14, -sweep * 0.06);
    j.nacelleR.rotation.x = 0.05 + sweep * 0.06;
    j.nacelleL.rotation.x = 0.05 - sweep * 0.06;
    // Coordinated sensor nose, relay dish & turret sweep!
    j.noseSensor.rotation.set(sweep2 * 0.16, sweep * 0.34, 0);
    j.dish.rotation.y = -sweep * 1.15;
    j.dishTilt.rotation.x = -0.58 + sweep2 * 0.18;
    j.turretYaw.rotation.y = sweep * 0.62;
    j.turretPitch.rotation.x = 0.08 + sweep2 * 0.12;
    fxState.visorGlow = 0.78 + Math.abs(sweep2) * 0.22;
    setEnergyFx(rig, {
      thruster: 2.15,
      optic: 2.1 + Math.abs(sweep2) * 0.45,
      downwash: 0.74,
      plume: 0.38,
    });
    rig.updatePistons();
    return fxState;
  }

  if (clipName === 'attack') {
    spinFans(760);
    // Banked target lock + alternating twin-barrel light pulse bursts with crisp recoil!
    j.hull.position.set(Math.sin(w) * 0.03, BASE_HOVER_Y + 0.07 + Math.sin(w * 2) * 0.025, 0);
    j.hull.rotation.set(0.11 + Math.sin(w * 2) * 0.02, 0.05 * Math.sin(w), -0.09);
    j.nacelleR.rotation.x = 0.20;
    j.nacelleL.rotation.x = 0.15;
    j.dish.rotation.y = -0.25 + Math.sin(w) * 0.18;
    j.turretYaw.rotation.y = -0.08 + Math.sin(w) * 0.06;
    j.turretPitch.rotation.x = 0.16;

    // 4 rapid alternating shots across the 1.2s loop
    const shotR1 = bell(u, 0.04, 0.26);
    const shotL1 = bell(u, 0.28, 0.50);
    const shotR2 = bell(u, 0.54, 0.76);
    const shotL2 = bell(u, 0.78, 1.00);
    const fireR = Math.max(shotR1, shotR2);
    const fireL = Math.max(shotL1, shotL2);
    const recoilKick = fireR * 0.048 + fireL * 0.048;

    j.barrelR.position.z = BARREL_REST_Z - fireR * 0.048;
    j.barrelL.position.z = BARREL_REST_Z - fireL * 0.048;
    j.hull.position.z -= recoilKick * 0.22;
    j.hull.rotation.x -= recoilKick * 0.25;

    fxState.muzzleGlow = Math.max(fireR, fireL);
    fxState.visorGlow = 0.72 + fxState.muzzleGlow * 0.3;
    setEnergyFx(rig, {
      thruster: 2.4 + fxState.muzzleGlow * 0.25,
      optic: 2.0 + fxState.muzzleGlow * 0.35,
      downwash: 0.82,
      plume: 0.44,
      flashR: fireR * 0.96,
      flashL: fireL * 0.96,
    });
    rig.updatePistons();
    return fxState;
  }

  // ============================================================
  // 5 CRASH / DEATH VARIANTS (all settle flush on y = 0!)
  // ============================================================
  if (clipName === 'death') {
    // Nose-dive crash: pitch down, rotors wind down, hard ground impact & bounce
    const drop = impactFall(t, 0.10, 0.78, 0.12);
    const rotorSpin = Math.max(0, 1 - u * 1.15);
    j.rotorR.rotation.y = t * 14 * rotorSpin;
    j.rotorL.rotation.y = -t * 10 * rotorSpin;

    j.hull.position.set(0, BASE_HOVER_Y * (1 - drop * 0.82), drop * 0.38);
    j.hull.rotation.set(drop * 0.58, drop * 0.12, drop * 0.22);
    j.nacelleR.rotation.x = drop * 0.45;
    j.nacelleL.rotation.x = -drop * 0.28;
    j.dish.rotation.y = drop * 0.75;
    j.dishTilt.rotation.x = -0.66 - drop * 0.35;
    j.turretPitch.rotation.x = drop * 0.32;

    const pwr = Math.max(0, 1 - smooth(u, 0.0, 0.72));
    fxState.visorGlow = pwr * 0.5;
    setEnergyFx(rig, {
      thruster: pwr * 1.9,
      optic: pwr * 1.6,
      downwash: pwr * 0.55,
      plume: pwr * 0.30,
    });
    rig.updatePistons();
    seatDeathOnGround(rig, smooth(t, 0.55, 0.83));
    return fxState;
  }

  if (clipName === 'death_2') {
    // Rear thruster blowback flip: bucks upward then tumbles backward onto its roof/tail!
    const kick = bell(t, 0.0, 0.42);
    const drop = impactFall(t, 0.16, 0.88, 0.10);
    j.rotorR.rotation.y = t * 12 * Math.max(0, 1 - u);
    j.rotorL.rotation.y = -t * 16 * Math.max(0, 1 - u);

    j.hull.position.set(
      0,
      BASE_HOVER_Y + kick * 0.18 - drop * (BASE_HOVER_Y - 0.20),
      -drop * 0.42,
    );
    j.hull.rotation.set(-drop * 2.35, drop * 0.28, drop * 0.16);
    j.nacelleR.rotation.x = -drop * 0.6;
    j.nacelleL.rotation.x = drop * 0.35;
    j.dish.rotation.y = -drop * 1.1;
    j.turretYaw.rotation.y = drop * 0.55;

    const pwr = Math.max(0, 1 - smooth(u, 0.0, 0.65));
    fxState.explodeFlash = bell(t, 0.0, 0.24) * 0.6;
    fxState.visorGlow = pwr * 0.45;
    setEnergyFx(rig, {
      thruster: pwr * 2.2,
      optic: pwr * 1.5,
      downwash: pwr * 0.45,
      plume: pwr * 0.28,
    });
    rig.updatePistons();
    seatDeathOnGround(rig, smooth(t, 0.62, 0.90));
    return fxState;
  }

  if (clipName === 'death_3') {
    // Wing-rotor spiral spin-in: left rotor dies, drone corkscrews violently to floor!
    const drop = impactFall(t, 0.08, 0.96, 0.09);
    const spin = smooth(t, 0.0, 0.98) * Math.PI * 2.85;
    j.rotorR.rotation.y = t * 26 * Math.max(0, 1 - u * 0.95);
    j.rotorL.rotation.y = -t * 1.4; // seized!

    j.hull.position.set(
      Math.sin(spin) * 0.18 * (1 - drop * 0.65),
      BASE_HOVER_Y * (1 - drop * 0.84),
      Math.cos(spin) * 0.12 * (1 - drop * 0.65),
    );
    j.hull.rotation.set(0.28 * drop, spin, 0.52 * drop);
    j.nacelleR.rotation.x = 0.55 * drop;
    j.nacelleL.rotation.x = -0.78 * drop;
    j.dish.rotation.y = -spin * 0.5;

    const pwr = Math.max(0, 1 - smooth(u, 0.0, 0.78));
    fxState.visorGlow = pwr * 0.4;
    setEnergyFx(rig, {
      thruster: pwr * 1.8,
      optic: pwr * 1.4,
      downwash: pwr * 0.5,
      plume: pwr * 0.25,
    });
    rig.updatePistons();
    seatDeathOnGround(rig, smooth(t, 0.70, 1.00));
    return fxState;
  }

  if (clipName === 'death_4') {
    // Power-loss pancake drop: lights cut immediately, flat heavy drop + bounce & slump!
    const drop = impactFall(t, 0.06, 0.68, 0.15);
    const slump = smooth(t, 0.68, 1.13);
    j.rotorR.rotation.y = t * 5 * Math.max(0, 1 - u * 1.3);
    j.rotorL.rotation.y = -t * 4 * Math.max(0, 1 - u * 1.3);

    j.hull.position.set(0, BASE_HOVER_Y * (1 - drop * 0.80), 0);
    j.hull.rotation.set(slump * 0.12, 0, slump * -0.18);
    j.nacelleR.rotation.z = slump * 0.22;
    j.nacelleL.rotation.z = slump * -0.18;
    j.dishTilt.rotation.x = -0.66 - slump * 0.52;
    j.turretPitch.rotation.x = slump * 0.24;

    const flicker = t < 0.18 ? (Math.sin(t * 90) > 0 ? 1.2 : 0.15) : 0;
    fxState.visorGlow = flicker * 0.4;
    setEnergyFx(rig, {
      thruster: flicker * 1.4,
      optic: flicker * 1.4,
      downwash: flicker * 0.4,
      plume: flicker * 0.2,
    });
    rig.updatePistons();
    seatDeathOnGround(rig, smooth(t, 0.48, 0.70));
    return fxState;
  }

  if (clipName === 'death_explode') {
    // Mid-air overload flash + world-space ballistic scatter of nacelles, dish, turret & tailPod!
    const pre = Math.min(1, t / EXPLODE_AT);
    const tau = Math.max(0, t - EXPLODE_AT);
    const flash = bell(t, EXPLODE_AT - 0.08, EXPLODE_AT + 0.34);
    fxState.explodeFlash = flash;

    if (tau <= 0) {
      // Overload shudder right before detonation!
      const jitter = Math.sin(t * 110) * 0.045 * pre;
      j.rotorR.rotation.y = t * 44;
      j.rotorL.rotation.y = -t * 44;
      j.hull.position.set(jitter, BASE_HOVER_Y + pre * 0.10, jitter * 0.6);
      j.hull.rotation.set(jitter * 2.2, pre * 0.12, -jitter * 2.2);
      fxState.visorGlow = 1.0;
      fxState.auraGlow = pre * 0.9;
      setEnergyFx(rig, {
        thruster: 2.5 + pre * 4.0,
        optic: 2.5 + pre * 4.0,
        downwash: 0.9,
        plume: 0.6,
        aura: pre * 0.85,
        auraScale: 0.6 + pre * 0.8,
      });
      rig.updatePistons();
      return fxState;
    }

    // Post-detonation: hide pistons cleanly so zero stretched linkage rods spiderweb!
    setPistonsVisible(rig, false);
    setEnergyFx(rig, { thruster: 0, optic: 0, downwash: 0, plume: 0, aura: 0 });
    fxState.visorGlow = 0;

    // Central hull tumbles heavily down onto y = 0 (first seat hull, then scatter chunks in world space!)
    const hullDrop = impactFall(tau, 0.0, 0.56, 0.12);
    j.hull.position.set(0, BASE_HOVER_Y * (1 - hullDrop * 0.78), 0);
    j.hull.rotation.set(hullDrop * 0.42, hullDrop * 0.35, hullDrop * -0.58);
    rig.root.updateMatrixWorld(true);
    seatDeathOnGround(rig, smooth(tau, 0.0, 0.48));

    // World-space ballistic scatter of major assemblies resting cleanly on floor y >= minFloorY!
    applyWorldBallistic(j.nacelleR, tau, -1.75, 2.25, 0.65, 0.22, 2.8, 1.4, -1.9, 8.6);
    applyWorldBallistic(j.nacelleL, tau, 1.85, 2.45, -0.55, 0.22, -2.1, -1.8, 2.4, 8.6);
    applyWorldBallistic(j.dish, tau, -0.55, 3.05, 1.15, 0.24, 3.4, 2.6, 1.2, 8.8);
    applyWorldBallistic(j.turretYaw, tau, 0.65, 1.55, 1.45, 0.20, 2.1, -1.9, 0.9, 8.4);
    applyWorldBallistic(j.tailPod, tau, 0.25, 2.05, -1.65, 0.26, -1.9, 1.1, 0.8, 8.5);
    // Final ground seat guarantees zero sub-floor penetration across tilted wreckage!
    seatDeathOnGround(rig, smooth(tau, 0.20, 0.60));
    return fxState;
  }

  return fxState;
}

export function buildSkydroneBClips(rig: SkydroneBRig, fps = 16): THREE.AnimationClip[] {
  return bakeForgeClips(
    rig,
    SKYDRONE_B_CLIPS,
    (r: ForgeUnitRig, name: string, t: number) => evaluateSkydroneBClip(r as SkydroneBRig, name, t),
    fps,
  );
}
