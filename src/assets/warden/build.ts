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
  sweptBlade,
  taperBox,
  torus,
  type BuiltModel,
  type Chunk as KitChunk,
} from '../rigkit.ts';

export const WARDEN_VERSIONS: readonly string[] = ['v1'];

const BONES = [
  'root',
  'plinth',
  'torso',
  'head',
  'halo',
  'mantleL',
  'mantleR',
  'lanceL',
  'lanceR',
] as const;

type BoneName = (typeof BONES)[number];
type Chunk = KitChunk<BoneName>;

const PARENT: Record<BoneName, BoneName | null> = {
  root: null,
  plinth: 'root',
  torso: 'plinth',
  head: 'torso',
  halo: 'torso',
  mantleL: 'torso',
  mantleR: 'torso',
  lanceL: 'mantleL',
  lanceR: 'mantleR',
};

const WORLD: Record<BoneName, [number, number, number]> = {
  root: [0, 0, 0],
  plinth: [0, 0.22, 0],
  torso: [0, 0.56, 0],
  head: [0, 0.88, 0.02],
  halo: [0, 0.84, -0.1],
  mantleL: [-0.28, 0.68, 0],
  mantleR: [0.28, 0.68, 0],
  lanceL: [-0.34, 0.62, 0.14],
  lanceR: [0.34, 0.62, 0.14],
};

export function buildWarden(version = 'v1'): BuiltModel {
  if (!WARDEN_VERSIONS.includes(version)) throw new Error(`Unknown warden version ${version}`);
  const { bones, index } = makeSkeleton(BONES, PARENT, WORLD);
  const materials = makeUnitMaterials({
    hullHex: '#c8bc9e',
    hullAccent: '#7dff9b',
    metalness: 0.64,
    roughness: 0.3,
    glassRough: 0.06,
    glow: 1.5,
    glassPattern: 'lattice',
  });
  const attachments: AttachmentMap = { ...ATTACHMENTS.warden };
  return assembleSkinnedUnit({
    id: 'warden',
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
  const seg = low ? 6 : 12;
  const rSeg = low ? 5 : 8;
  const tSeg = low ? 12 : 22;
  const parts: Chunk[] = [];
  const push = (geo: THREE.BufferGeometry, bone: BoneName, team: boolean) => {
    parts.push({ geo, bone, team });
  };

  // Levitating tiered sentinel skirt & floating base ring
  push(cyl(0.18, 0.3, 0.24, seg, 0, 0.2, 0, 0, 0, 0), 'plinth', false);
  push(cyl(0.22, 0.12, 0.08, seg, 0, 0.07, 0, 0, 0, 0), 'plinth', true);
  push(torus(0.28, 0.022, rSeg, tSeg, 0, 0.16, 0, Math.PI / 2, 0, 0), 'plinth', true);

  // Regal fluted torso + faceted relic crystal core
  push(taperBox(0.32, 0.22, 0.38, 0.26, 0.22, 0, 0.56, 0, 0, 0, 0), 'torso', false);
  push(cone(0.13, 0.28, low ? 4 : 6, 0, 0.62, 0.14, Math.PI / 4, 0, 0), 'torso', true);
  push(cone(0.13, 0.22, low ? 4 : 6, 0, 0.44, 0.1, Math.PI + Math.PI / 4, 0, 0), 'torso', true);
  if (!low) {
    push(along([-0.18, 0.36, 0.06], [0.18, 0.36, 0.06], 0.022, 6), 'torso', false);
    push(along([-0.2, 0.72, 0.05], [0.2, 0.72, 0.05], 0.024, 6), 'torso', false);
  }

  // Tall crowned sentinel helm + luminous visor slit
  push(taperBox(0.18, 0.12, 0.22, 0.18, 0.14, 0, 0.88, 0.02, 0, 0, 0), 'head', false);
  push(cone(0.085, 0.18, low ? 4 : 6, 0, 1.06, 0.02, 0, 0, 0), 'head', true);
  push(box(0.15, 0.045, 0.07, 0, 0.88, 0.11, 0, 0, 0), 'head', true);

  // Iconic rotating Relic Warden halo ring behind the crown
  push(torus(0.32, 0.026, rSeg, tSeg, 0, 0.84, -0.1, 0, 0, 0), 'halo', false);
  push(torus(0.24, 0.018, rSeg, tSeg, 0, 0.84, -0.1, 0, 0, 0), 'halo', true);
  if (!low) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      push(cone(0.032, 0.12, 4, Math.cos(a) * 0.36, 0.84 + Math.sin(a) * 0.36, -0.1, 0, 0, a - Math.PI / 2), 'halo', true);
    }
  }

  // Swept winged mantle shoulders + twin cantilevered long-reach glass prism lances
  for (const [sx, mantleBone, lanceBone] of [
    [-1, 'mantleL', 'lanceL'],
    [1, 'mantleR', 'lanceR'],
  ] as const) {
    push(sweptBlade(sx, 0.24, 0.1, 0.26, 0.045, -0.12, 0.16, sx * 0.28, 0.72, -0.02, 0, sx * -0.18, sx * -0.22), mantleBone, false);
    if (!low) {
      push(sph(0.06, 6, 5, sx * 0.26, 0.68, 0.02), mantleBone, true);
    }
    const lx = sx * 0.34;
    push(cyl(0.038, 0.046, 0.42, seg, lx, 0.62, 0.16, Math.PI / 2, 0, 0), lanceBone, false);
    push(cone(0.052, 0.52, low ? 4 : 6, lx, 0.62, 0.56, Math.PI / 2, 0, 0), lanceBone, true);
    if (!low) {
      push(torus(0.056, 0.014, 5, 10, lx, 0.62, 0.32, 0, 0, 0), lanceBone, true);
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

  const makeFloat = (name: string, dur: number, lean: number, haloSpeed: number) => {
    const times = frames(dur);
    const plinthPos: number[] = [];
    const torsoRot: [number, number, number][] = [];
    const haloRot: [number, number, number][] = [];
    const mantleLRot: [number, number, number][] = [];
    const mantleRRot: [number, number, number][] = [];
    for (const t of times) {
      const p = (t / dur) * Math.PI * 2;
      plinthPos.push(...localPos('plinth', 0, Math.sin(p) * 0.04, 0));
      torsoRot.push([lean + Math.sin(p) * 0.03, 0, 0]);
      haloRot.push([0, 0, p * haloSpeed]);
      mantleLRot.push([0, 0, Math.sin(p) * 0.08]);
      mantleRRot.push([0, 0, -Math.sin(p) * 0.08]);
    }
    return new THREE.AnimationClip(name, dur, [
      posTrack('plinth', times, plinthPos),
      quatTrack('torso', times, torsoRot),
      quatTrack('halo', times, haloRot),
      quatTrack('mantleL', times, mantleLRot),
      quatTrack('mantleR', times, mantleRRot),
    ]);
  };

  const attackClip = (() => {
    const dur = 0.68;
    const times = frames(dur);
    const lanceLRot: [number, number, number][] = [];
    const lanceRRot: [number, number, number][] = [];
    const haloRot: [number, number, number][] = [];
    const haloScale: number[] = [];
    for (const t of times) {
      const charge = bell(t, 0, 0.42);
      const fire = bell(t, 0.38, 0.66);
      lanceLRot.push([0, -charge * 0.12 + fire * 0.16, 0]);
      lanceRRot.push([0, charge * 0.12 - fire * 0.16, 0]);
      haloRot.push([0, 0, (t / dur) * Math.PI * 4]);
      const s = 1 + (charge + fire) * 0.16;
      haloScale.push(s, s, s);
    }
    return new THREE.AnimationClip('attack', dur, [
      quatTrack('lanceL', times, lanceLRot),
      quatTrack('lanceR', times, lanceRRot),
      quatTrack('halo', times, haloRot),
      scaleTrack('halo', times, haloScale),
    ]);
  })();

  const deathClip = (() => {
    const dur = 0.85;
    const times = frames(dur);
    const plinthPos: number[] = [];
    const torsoRot: [number, number, number][] = [];
    const haloScale: number[] = [];
    for (const t of times) {
      const u = smooth(t, 0, dur);
      plinthPos.push(...localPos('plinth', 0, -u * 0.18, 0));
      torsoRot.push([u * 0.5, u * 0.7, u * 0.25]);
      const s = Math.max(0.08, 1 - u * 0.85);
      haloScale.push(s, s, s);
    }
    return new THREE.AnimationClip('death', dur, [
      posTrack('plinth', times, plinthPos),
      quatTrack('torso', times, torsoRot),
      scaleTrack('halo', times, haloScale),
    ]);
  })();

  return [
    makeFloat('idle', 1.8, 0, 1),
    makeFloat('walk', 0.95, 0.14, 1.5),
    makeFloat('run', 0.72, 0.22, 2.0),
    attackClip,
    deathClip,
    makeFloat('build', 1.3, 0.05, 1.4),
    makeFloat('gather', 1.3, 0.05, 1.4),
    makeFloat('work', 1.3, 0.05, 1.5),
  ];
}
