import * as THREE from 'three';
import { ATTACHMENTS, type AttachmentMap } from '../../sim/defs.ts';
import {
  assembleSkinnedUnit,
  ballisticOffset,
  box,
  cone,
  cyl,
  DEATH_EXPLODE_AT,
  frames,
  impactFall,
  makeSkeleton,
  makeUnitMaterials,
  posTrack,
  quatTrack,
  scaleTrack,
  sph,
  sweptBlade,
  taperBox,
  torus,
  type BuiltModel,
  type Chunk as KitChunk,
} from '../rigkit.ts';

export const SKYDRONE_VERSIONS: readonly string[] = ['v1'];

const BONES = [
  'root',
  'hull',
  'wingL',
  'wingR',
  'rotorL',
  'rotorR',
  'dish',
  'tail',
] as const;

type BoneName = (typeof BONES)[number];
type Chunk = KitChunk<BoneName>;

const PARENT: Record<BoneName, BoneName | null> = {
  root: null,
  hull: 'root',
  wingL: 'hull',
  wingR: 'hull',
  rotorL: 'wingL',
  rotorR: 'wingR',
  dish: 'hull',
  tail: 'hull',
};

const WORLD: Record<BoneName, [number, number, number]> = {
  root: [0, 0, 0],
  hull: [0, 0.34, 0],
  wingL: [-0.18, 0.36, 0],
  wingR: [0.18, 0.36, 0],
  rotorL: [-0.42, 0.38, 0.04],
  rotorR: [0.42, 0.38, 0.04],
  dish: [0, 0.16, 0],
  tail: [0, 0.36, -0.26],
};

export function buildSkydrone(version = 'v1'): BuiltModel {
  if (!SKYDRONE_VERSIONS.includes(version)) throw new Error(`Unknown skydrone version ${version}`);
  const { bones, index } = makeSkeleton(BONES, PARENT, WORLD);
  const materials = makeUnitMaterials({
    hullHex: '#cfd8e4',
    hullAccent: '#63f0e4',
    metalness: 0.58,
    roughness: 0.32,
    glassRough: 0.08,
    glow: 1.55,
    glassPattern: 'lattice',
  });
  const attachments: AttachmentMap = { ...ATTACHMENTS.skydrone };
  return assembleSkinnedUnit({
    id: 'skydrone',
    version,
    bones,
    index,
    lod0Parts: buildGeometry(false),
    lod1Parts: buildGeometry(true),
    materials,
    clips: buildClips(),
    attachments,
    footprint: [1, 1],
  });
}

function buildGeometry(low: boolean): Chunk[] {
  const seg = low ? 5 : 10;
  const rSeg = low ? 4 : 8;
  const tSeg = low ? 10 : 18;
  const parts: Chunk[] = [];
  const push = (geo: THREE.BufferGeometry, bone: BoneName, team: boolean) => {
    parts.push({ geo, bone, team });
  };

  // Central fuselage + forward sensor prow + dorsal relay dome
  push(taperBox(0.18, 0.1, 0.28, 0.15, 0.54, 0, 0.34, 0.02), 'hull', false);
  push(taperBox(0.14, 0.06, 0.22, 0.08, 0.44, 0, 0.42, -0.02), 'hull', true);
  push(cone(0.085, 0.22, seg, 0, 0.34, 0.36, Math.PI / 2, 0, 0), 'hull', false);
  push(sph(0.095, low ? 6 : 12, low ? 4 : 8, 0, 0.46, 0.08, 1.0, 0.65, 1.15), 'hull', true);
  push(cyl(0.016, 0.024, 0.18, seg, 0, 0.55, -0.06), 'hull', false);

  // Twin side pulse barrels
  push(cyl(0.016, 0.022, 0.22, seg, -0.1, 0.28, 0.32, Math.PI / 2, 0, 0), 'hull', false);
  push(cyl(0.016, 0.022, 0.22, seg, 0.1, 0.28, 0.32, Math.PI / 2, 0, 0), 'hull', false);

  // Ventral relay emitter dish & luminous stabilizer collar
  push(torus(0.14, 0.026, rSeg, tSeg, 0, 0.16, 0, Math.PI / 2, 0, 0), 'dish', true);
  push(sph(0.065, low ? 6 : 10, low ? 4 : 8, 0, 0.14, 0, 1.0, 0.6, 1.0), 'dish', true);
  if (!low) {
    push(torus(0.2, 0.014, 6, 16, 0, 0.2, 0, Math.PI / 2, 0, 0), 'dish', false);
  }

  // Cantilevered wings & shrouded tilt-rotor ducts
  for (const side of [-1, 1] as const) {
    const wingBone: BoneName = side < 0 ? 'wingL' : 'wingR';
    const rotorBone: BoneName = side < 0 ? 'rotorL' : 'rotorR';
    const wx = side * 0.28;
    const rx = side * 0.42;
    push(sweptBlade(side, 0.2, 0.14, 0.24, 0.04, -0.04, 0.02, wx, 0.36, 0.02), wingBone, false);
    push(box(0.16, 0.025, 0.08, wx, 0.385, 0.06, 0, side * -0.12, 0), wingBone, true);
    // Shroud duct ring
    push(torus(0.16, 0.028, rSeg, tSeg, rx, 0.38, 0.04, Math.PI / 2, 0, 0), wingBone, false);
    if (!low) {
      push(torus(0.182, 0.012, 6, 14, rx, 0.38, 0.04, Math.PI / 2, 0, 0), wingBone, true);
    }
    // Rotor spinner & crossed blades
    push(cyl(0.032, 0.036, 0.06, seg, rx, 0.38, 0.04), rotorBone, false);
    push(box(0.26, 0.012, 0.036, rx, 0.385, 0.04), rotorBone, true);
    push(box(0.036, 0.012, 0.26, rx, 0.385, 0.04), rotorBone, false);
  }

  // Twin V-tail stabilizers
  push(box(0.14, 0.032, 0.16, 0, 0.36, -0.27), 'tail', false);
  push(box(0.028, 0.18, 0.14, -0.09, 0.43, -0.32, -0.25, 0, 0.36), 'tail', true);
  push(box(0.028, 0.18, 0.14, 0.09, 0.43, -0.32, -0.25, 0, -0.36), 'tail', true);

  return parts;
}

function localPos(name: BoneName, dx: number, dy: number, dz: number): [number, number, number] {
  const parent = PARENT[name];
  const w = WORLD[name];
  if (!parent) return [w[0] + dx, w[1] + dy, w[2] + dz];
  const pw = WORLD[parent];
  return [w[0] - pw[0] + dx, w[1] - pw[1] + dy, w[2] - pw[2] + dz];
}

function buildClips(): THREE.AnimationClip[] {
  const makeHover = (name: string, dur: number, pitchFwd: number, spinMul: number) => {
    const times = frames(dur);
    const hullPos: number[] = [];
    const hullRot: [number, number, number][] = [];
    const rotorLRot: [number, number, number][] = [];
    const rotorRRot: [number, number, number][] = [];
    const dishRot: [number, number, number][] = [];
    const dishScale: number[] = [];
    for (const t of times) {
      const p = (t / dur) * Math.PI * 2;
      const bob = Math.sin(p) * 0.035;
      hullPos.push(...localPos('hull', 0, bob, 0));
      hullRot.push([pitchFwd + Math.sin(p) * 0.03, Math.cos(p) * 0.03, Math.sin(p * 0.5) * 0.04]);
      rotorLRot.push([0, p * 4 * spinMul, 0]);
      rotorRRot.push([0, -p * 4 * spinMul, 0]);
      dishRot.push([0, p * 1.5, 0]);
      const ds = 1 + Math.sin(p * 2) * 0.06;
      dishScale.push(ds, ds, ds);
    }
    return new THREE.AnimationClip(name, dur, [
      posTrack('hull', times, hullPos),
      quatTrack('hull', times, hullRot),
      quatTrack('rotorL', times, rotorLRot),
      quatTrack('rotorR', times, rotorRRot),
      quatTrack('dish', times, dishRot),
      scaleTrack('dish', times, dishScale),
    ]);
  };

  const attackClip = (() => {
    const dur = 0.45;
    const times = frames(dur);
    const hullPos: number[] = [];
    const hullRot: [number, number, number][] = [];
    const rotorLRot: [number, number, number][] = [];
    const rotorRRot: [number, number, number][] = [];
    for (const t of times) {
      const p = t / dur;
      const kick = Math.sin(p * Math.PI) * Math.exp(-p * 2.4);
      hullPos.push(...localPos('hull', 0, 0.015 * kick, -0.05 * kick));
      hullRot.push([-0.14 * kick, 0, 0]);
      rotorLRot.push([0, p * Math.PI * 10, 0]);
      rotorRRot.push([0, -p * Math.PI * 10, 0]);
    }
    return new THREE.AnimationClip('attack', dur, [
      posTrack('hull', times, hullPos),
      quatTrack('hull', times, hullRot),
      quatTrack('rotorL', times, rotorLRot),
      quatTrack('rotorR', times, rotorRRot),
    ]);
  })();

  const explodeAt = DEATH_EXPLODE_AT.skydrone ?? 0.34;
  const dur = 1.2;
  const times = frames(dur);

  const makeSpinCrash = (name: string, yawMul: number, rollDir: number) => {
    const hullPos: number[] = [];
    const hullRot: [number, number, number][] = [];
    const wingLRot: [number, number, number][] = [];
    const wingRRot: [number, number, number][] = [];
    for (const t of times) {
      const f = impactFall(t, 0, 0.72, 0.08);
      hullPos.push(...localPos('hull', f * rollDir * 0.14, -f * 0.06, 0));
      hullRot.push([f * 0.24, f * yawMul, f * rollDir * 0.42]);
      wingLRot.push([0, 0, -f * 0.18]);
      wingRRot.push([0, 0, f * 0.16]);
    }
    return new THREE.AnimationClip(name, dur, [
      posTrack('hull', times, hullPos),
      quatTrack('hull', times, hullRot),
      quatTrack('wingL', times, wingLRot),
      quatTrack('wingR', times, wingRRot),
    ]);
  };

  const explodeClip = (() => {
    const hullPos: number[] = [];
    const hullRot: [number, number, number][] = [];
    const wingLPos: number[] = [];
    const wingLRot: [number, number, number][] = [];
    const wingRPos: number[] = [];
    const wingRRot: [number, number, number][] = [];
    const dishPos: number[] = [];
    const dishScale: number[] = [];
    const tailPos: number[] = [];
    const tailRot: [number, number, number][] = [];
    for (const t of times) {
      const pre = t < explodeAt;
      const tau = Math.max(0, t - explodeAt);
      const drop = impactFall(t, explodeAt, explodeAt + 0.36, 0.06);
      hullPos.push(...localPos('hull', 0, -drop * 0.08, 0));
      hullRot.push([tau * 1.8, tau * 1.6, pre ? Math.sin(t * 24) * 0.14 : tau * 2.4]);
      const wl = ballisticOffset(tau, -1.1, 2.0, 0.25, 0.32);
      wingLPos.push(...localPos('wingL', wl[0], wl[1], wl[2]));
      wingLRot.push([tau * 4.2, tau * -2.8, tau * 5.0]);
      const wr = ballisticOffset(tau, 1.05, 1.9, -0.3, 0.32);
      wingRPos.push(...localPos('wingR', wr[0], wr[1], wr[2]));
      wingRRot.push([tau * -3.9, tau * 2.4, tau * -4.6]);
      const ds = pre ? 1 + (t / explodeAt) * 0.85 : Math.max(0.25, 1.65 - tau * 2.4);
      dishScale.push(ds, ds, ds);
      const dp = ballisticOffset(tau, 0.18, 1.35, 0.28, 0.22);
      dishPos.push(...localPos('dish', dp[0], dp[1], dp[2]));
      const tp = ballisticOffset(tau, -0.22, 1.75, -0.95, 0.32);
      tailPos.push(...localPos('tail', tp[0], tp[1], tp[2]));
      tailRot.push([tau * -4.5, tau * 1.9, tau * 3.2]);
    }
    return new THREE.AnimationClip('death_explode', dur, [
      posTrack('hull', times, hullPos),
      quatTrack('hull', times, hullRot),
      posTrack('wingL', times, wingLPos),
      quatTrack('wingL', times, wingLRot),
      posTrack('wingR', times, wingRPos),
      quatTrack('wingR', times, wingRRot),
      posTrack('dish', times, dishPos),
      scaleTrack('dish', times, dishScale),
      posTrack('tail', times, tailPos),
      quatTrack('tail', times, tailRot),
    ]);
  })();

  return [
    makeHover('idle', 1.6, 0, 1.0),
    makeHover('walk', 0.9, 0.18, 2.0),
    makeHover('run', 0.7, 0.26, 2.5),
    attackClip,
    makeSpinCrash('death', 3.4, 1),
    makeSpinCrash('death_2', -2.8, -1),
    makeSpinCrash('death_3', 5.2, 0.6),
    makeSpinCrash('death_4', -4.2, -0.8),
    explodeClip,
    makeHover('build', 1.2, 0.06, 1.4),
    makeHover('gather', 1.2, 0.06, 1.4),
    makeHover('work', 1.1, 0.08, 1.6),
  ];
}
