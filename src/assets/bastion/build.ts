import * as THREE from 'three';
import { ATTACHMENTS, type AttachmentMap } from '../../sim/defs.ts';
import {
  along,
  assembleSkinnedUnit,
  bell,
  box,
  cone,
  cyl,
  frames,
  makeSkeleton,
  makeUnitMaterials,
  posTrack,
  quatTrack,
  scaleTrack,
  smooth,
  sph,
  taperBox,
  torus,
  type BuiltModel,
  type Chunk as KitChunk,
} from '../rigkit.ts';

export const BASTION_VERSIONS: readonly string[] = ['v1'];

const BONES = [
  'root',
  'chassis',
  'torso',
  'head',
  'armL',
  'armR',
  'legFL',
  'legFR',
  'legBL',
  'legBR',
] as const;

type BoneName = (typeof BONES)[number];
type Chunk = KitChunk<BoneName>;

const PARENT: Record<BoneName, BoneName | null> = {
  root: null,
  chassis: 'root',
  torso: 'chassis',
  head: 'torso',
  armL: 'torso',
  armR: 'torso',
  legFL: 'chassis',
  legFR: 'chassis',
  legBL: 'chassis',
  legBR: 'chassis',
};

const WORLD: Record<BoneName, [number, number, number]> = {
  root: [0, 0, 0],
  chassis: [0, 0.28, 0],
  torso: [0, 0.52, 0],
  head: [0, 0.78, 0.04],
  armL: [-0.34, 0.56, 0.08],
  armR: [0.34, 0.56, 0.08],
  legFL: [-0.26, 0.26, 0.22],
  legFR: [0.26, 0.26, 0.22],
  legBL: [-0.26, 0.26, -0.22],
  legBR: [0.26, 0.26, -0.22],
};

export function buildBastion(version = 'v1'): BuiltModel {
  if (!BASTION_VERSIONS.includes(version)) throw new Error(`Unknown bastion version ${version}`);
  const { bones, index } = makeSkeleton(BONES, PARENT, WORLD);
  const materials = makeUnitMaterials({
    hullHex: '#8d96a2',
    hullAccent: '#b48cff',
    metalness: 0.7,
    roughness: 0.36,
    glassRough: 0.1,
    glow: 1.38,
    glassPattern: 'kiln',
  });
  const attachments: AttachmentMap = { ...ATTACHMENTS.bastion };
  return assembleSkinnedUnit({
    id: 'bastion',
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
  const seg = low ? 6 : 10;
  const parts: Chunk[] = [];
  const push = (geo: THREE.BufferGeometry, bone: BoneName, team: boolean) => {
    parts.push({ geo, bone, team });
  };

  // Heavy lower quad-walker pelvis chassis
  push(taperBox(0.46, 0.36, 0.16, 0.46, 0.36, 0, 0.28, 0, 0, 0, 0), 'chassis', false);
  push(cyl(0.18, 0.22, 0.12, seg, 0, 0.38, 0, 0, 0, 0), 'chassis', false);

  // Four stout armored walker legs with splayed foot pads
  const legs: Array<[BoneName, number, number]> = [
    ['legFL', -1, 1],
    ['legFR', 1, 1],
    ['legBL', -1, -1],
    ['legBR', 1, -1],
  ];
  for (const [bone, sx, sz] of legs) {
    const hx = sx * 0.24;
    const hz = sz * 0.2;
    const kx = sx * 0.34;
    const kz = sz * 0.28;
    const fx = sx * 0.32;
    const fz = sz * 0.26;
    push(along([hx, 0.26, hz], [kx, 0.18, kz], 0.068, seg), bone, false);
    push(along([kx, 0.18, kz], [fx, 0.04, fz], 0.062, seg), bone, false);
    push(taperBox(0.13, 0.16, 0.06, 0.16, 0.18, fx, 0.035, fz, 0, 0, 0), bone, false);
    if (!low) {
      push(sph(0.068, 6, 5, kx, 0.18, kz), bone, true);
    }
  }

  // Massive furnace torso + angled shoulder pauldrons + glowing kiln core
  push(taperBox(0.58, 0.44, 0.34, 0.44, 0.36, 0, 0.56, -0.02, 0, 0, 0), 'torso', false);
  push(box(0.32, 0.22, 0.12, 0, 0.56, 0.18, 0, 0, 0), 'torso', true);
  push(torus(0.14, 0.028, low ? 5 : 8, low ? 10 : 16, 0, 0.56, 0.21, 0, 0, 0), 'torso', false);
  // Twin terraced back chimney vents
  for (const sx of [-1, 1] as const) {
    push(cyl(0.065, 0.085, 0.26, seg, sx * 0.18, 0.78, -0.14, -0.18, 0, 0), 'torso', false);
    if (!low) {
      push(cone(0.055, 0.1, 5, sx * 0.18, 0.93, -0.17, -0.18, 0, 0), 'torso', true);
    }
  }

  // Armored turret head with wide visor slit
  push(taperBox(0.28, 0.2, 0.18, 0.28, 0.22, 0, 0.8, 0.04, 0, 0, 0), 'head', false);
  push(box(0.22, 0.07, 0.09, 0, 0.8, 0.15, 0, 0, 0), 'head', true);
  if (!low) {
    push(cone(0.045, 0.14, 4, 0, 0.95, 0.02, 0, 0, 0), 'head', true);
  }

  // Twin colossal hydraulic piston siege gauntlets (armL / armR)
  for (const [sx, bone] of [[-1, 'armL'], [1, 'armR']] as const) {
    const ax = sx * 0.38;
    // Heavy shoulder guard
    push(taperBox(0.18, 0.22, 0.2, 0.24, 0.24, ax, 0.62, 0.04, 0, 0, sx * -0.18), bone, false);
    push(box(0.08, 0.14, 0.16, ax + sx * 0.06, 0.62, 0.05, 0, 0, sx * -0.18), bone, true);
    // Piston strut + massive octagonal slam fist
    push(cyl(0.055, 0.065, 0.28, seg, ax + sx * 0.03, 0.44, 0.18, 0.55, 0, 0), bone, false);
    push(taperBox(0.18, 0.22, 0.24, 0.24, 0.22, ax + sx * 0.02, 0.34, 0.32, 0.15, 0, 0), bone, false);
    push(box(0.16, 0.16, 0.12, ax + sx * 0.02, 0.32, 0.42, 0.15, 0, 0), bone, true);
    if (!low) {
      push(torus(0.085, 0.018, 5, 10, ax + sx * 0.02, 0.42, 0.26, Math.PI / 2, 0, 0), bone, true);
    }
  }

  return parts;
}

function buildClips(): THREE.AnimationClip[] {
  const localPos = (bone: BoneName, dx: number, dy: number, dz: number): [number, number, number] => {
    const p = PARENT[bone];
    const w = WORLD[bone];
    const pw = p ? WORLD[p] : [0, 0, 0];
    return [w[0] - pw[0] + dx, w[1] - pw[1] + dy, w[2] - pw[2] + dz];
  };

  const idleClip = (() => {
    const dur = 1.8;
    const times = frames(dur);
    const torsoPos: number[] = [];
    const armLRot: [number, number, number][] = [];
    const armRRot: [number, number, number][] = [];
    for (const t of times) {
      const p = (t / dur) * Math.PI * 2;
      torsoPos.push(...localPos('torso', 0, Math.sin(p) * 0.018, 0));
      armLRot.push([Math.sin(p) * 0.06, 0, 0]);
      armRRot.push([Math.sin(p + 0.4) * 0.06, 0, 0]);
    }
    return new THREE.AnimationClip('idle', dur, [
      posTrack('torso', times, torsoPos),
      quatTrack('armL', times, armLRot),
      quatTrack('armR', times, armRRot),
    ]);
  })();

  const makeStride = (name: string, dur: number, swing: number) => {
    const times = frames(dur);
    const chassisPos: number[] = [];
    const fl: [number, number, number][] = [];
    const fr: [number, number, number][] = [];
    const bl: [number, number, number][] = [];
    const br: [number, number, number][] = [];
    const torsoRot: [number, number, number][] = [];
    for (const t of times) {
      const p = (t / dur) * Math.PI * 2;
      const s = Math.sin(p) * swing;
      chassisPos.push(...localPos('chassis', 0, Math.abs(Math.sin(p)) * 0.025, 0));
      fl.push([s, 0, 0]);
      br.push([s, 0, 0]);
      fr.push([-s, 0, 0]);
      bl.push([-s, 0, 0]);
      torsoRot.push([0.05, Math.sin(p) * 0.07, Math.cos(p) * 0.04]);
    }
    return new THREE.AnimationClip(name, dur, [
      posTrack('chassis', times, chassisPos),
      quatTrack('legFL', times, fl),
      quatTrack('legFR', times, fr),
      quatTrack('legBL', times, bl),
      quatTrack('legBR', times, br),
      quatTrack('torso', times, torsoRot),
    ]);
  };

  const attackClip = (() => {
    const dur = 0.9;
    const times = frames(dur);
    const torsoRot: [number, number, number][] = [];
    const armLRot: [number, number, number][] = [];
    const armRRot: [number, number, number][] = [];
    for (const t of times) {
      const wind = bell(t, 0, 0.44);
      const slam = bell(t, 0.42, 0.78);
      torsoRot.push([-wind * 0.24 + slam * 0.34, 0, 0]);
      const armX = -wind * 1.15 + slam * 0.72;
      armLRot.push([armX, 0, -wind * 0.14]);
      armRRot.push([armX, 0, wind * 0.14]);
    }
    return new THREE.AnimationClip('attack', dur, [
      quatTrack('torso', times, torsoRot),
      quatTrack('armL', times, armLRot),
      quatTrack('armR', times, armRRot),
    ]);
  })();

  const deathClip = (() => {
    const dur = 0.9;
    const times = frames(dur);
    const chassisPos: number[] = [];
    const chassisRot: [number, number, number][] = [];
    const armLRot: [number, number, number][] = [];
    const armRRot: [number, number, number][] = [];
    const torsoScale: number[] = [];
    for (const t of times) {
      const u = smooth(t, 0, dur);
      chassisPos.push(...localPos('chassis', 0, -u * 0.18, 0));
      chassisRot.push([u * 0.35, 0, u * 0.22]);
      armLRot.push([u * 0.65, 0, -u * 0.4]);
      armRRot.push([u * 0.65, 0, u * 0.4]);
      const s = 1 - u * 0.15;
      torsoScale.push(s, s, s);
    }
    return new THREE.AnimationClip('death', dur, [
      posTrack('chassis', times, chassisPos),
      quatTrack('chassis', times, chassisRot),
      quatTrack('armL', times, armLRot),
      quatTrack('armR', times, armRRot),
      scaleTrack('torso', times, torsoScale),
    ]);
  })();

  return [
    idleClip,
    makeStride('walk', 0.95, 0.34),
    makeStride('run', 0.72, 0.44),
    attackClip,
    deathClip,
    idleClip.clone().resetDuration(),
    new THREE.AnimationClip('gather', idleClip.duration, idleClip.tracks),
    new THREE.AnimationClip('work', idleClip.duration, idleClip.tracks),
  ].map((clip, i) => {
    const names = ['idle', 'walk', 'run', 'attack', 'death', 'build', 'gather', 'work'];
    clip.name = names[i];
    return clip;
  });
}
