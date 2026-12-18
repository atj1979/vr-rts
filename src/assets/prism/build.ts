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

export const PRISM_VERSIONS: readonly string[] = ['v1'];

const BONES = [
  'root',
  'base',
  'core',
  'gyroOuter',
  'gyroInner',
  'prongL',
  'prongR',
  'finL',
  'finR',
  'finBack',
] as const;

type BoneName = (typeof BONES)[number];
type Chunk = KitChunk<BoneName>;

const PARENT: Record<BoneName, BoneName | null> = {
  root: null,
  base: 'root',
  core: 'base',
  gyroOuter: 'core',
  gyroInner: 'core',
  prongL: 'core',
  prongR: 'core',
  finL: 'base',
  finR: 'base',
  finBack: 'base',
};

const WORLD: Record<BoneName, [number, number, number]> = {
  root: [0, 0, 0],
  base: [0, 0.16, 0],
  core: [0, 0.56, 0.02],
  gyroOuter: [0, 0.56, 0.02],
  gyroInner: [0, 0.56, 0.02],
  prongL: [-0.17, 0.52, 0.14],
  prongR: [0.17, 0.52, 0.14],
  finL: [-0.22, 0.22, 0.06],
  finR: [0.22, 0.22, 0.06],
  finBack: [0, 0.22, -0.24],
};

export function buildPrism(version = 'v1'): BuiltModel {
  if (!PRISM_VERSIONS.includes(version)) throw new Error(`Unknown prism version ${version}`);
  const { bones, index } = makeSkeleton(BONES, PARENT, WORLD);
  const materials = makeUnitMaterials({
    hullHex: '#c6cdd6',
    hullAccent: '#7ef0e4',
    metalness: 0.58,
    roughness: 0.34,
    glassRough: 0.07,
    glow: 1.45,
    glassPattern: 'prism',
  });
  const attachments: AttachmentMap = { ...ATTACHMENTS.prism };
  return assembleSkinnedUnit({
    id: 'prism',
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
  const tSeg = low ? 10 : 20;
  const parts: Chunk[] = [];
  const push = (geo: THREE.BufferGeometry, bone: BoneName, team: boolean) => {
    parts.push({ geo, bone, team });
  };

  // Sculpted floating hex hover pedestal + recessed underside emitter glow
  push(cyl(0.24, 0.31, 0.1, seg, 0, 0.14, 0, 0, 0, 0), 'base', false);
  push(cyl(0.16, 0.24, 0.07, seg, 0, 0.22, 0, 0, 0, 0), 'base', false);
  push(cyl(0.18, 0.12, 0.05, seg, 0, 0.07, 0, 0, 0, 0), 'base', true);
  push(torus(0.27, 0.022, rSeg, tSeg, 0, 0.15, 0, Math.PI / 2, 0, 0), 'base', false);
  if (!low) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      push(
        along([Math.cos(a) * 0.26, 0.16, Math.sin(a) * 0.26], [Math.cos(a) * 0.15, 0.34, Math.sin(a) * 0.15], 0.018, 5),
        'base',
        false,
      );
    }
  }

  // Three swept aerodynamic stabilizer fins
  push(sweptBlade(-1, 0.26, 0.1, 0.22, 0.04, -0.1, 0.12, -0.26, 0.24, 0.05, 0, 0.25, 0.24), 'finL', false);
  push(sweptBlade(1, 0.26, 0.1, 0.22, 0.04, -0.1, 0.12, 0.26, 0.24, 0.05, 0, -0.25, -0.24), 'finR', false);
  push(taperBox(0.05, 0.025, 0.28, 0.2, 0.1, 0, 0.27, -0.26, -0.35, 0, 0), 'finBack', false);
  if (!low) {
    push(box(0.03, 0.03, 0.18, -0.33, 0.31, -0.02, 0, 0.25, 0.24), 'finL', true);
    push(box(0.03, 0.03, 0.18, 0.33, 0.31, -0.02, 0, -0.25, -0.24), 'finR', true);
    push(box(0.035, 0.18, 0.035, 0, 0.33, -0.3, -0.35, 0, 0), 'finBack', true);
  }

  // Suspended central faceted prism crystal core (bipyramid spire + floating crown jewel)
  push(cone(0.16, 0.38, low ? 4 : 6, 0, 0.74, 0.02, 0, 0, 0), 'core', true);
  push(cone(0.16, 0.28, low ? 4 : 6, 0, 0.42, 0.02, Math.PI, 0, 0), 'core', true);
  push(sph(0.08, low ? 5 : 10, low ? 4 : 8, 0, 0.57, 0.02), 'core', true);
  if (!low) {
    push(cyl(0.11, 0.13, 0.05, 6, 0, 0.56, 0.02, 0, 0, 0), 'core', false);
    push(cone(0.05, 0.13, 4, 0, 0.98, 0.02, 0, 0, 0), 'core', true);
  }

  // Dual orbiting cantilevered brass/glass gyro focusing rings
  push(torus(0.28, 0.024, rSeg, tSeg, 0, 0.56, 0.02, Math.PI / 2 - 0.36, 0, 0.18), 'gyroOuter', false);
  push(torus(0.21, 0.018, rSeg, tSeg, 0, 0.56, 0.02, Math.PI / 2 + 0.44, 0.22, -0.24), 'gyroInner', true);
  if (!low) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      push(sph(0.032, 6, 5, Math.cos(a) * 0.28, 0.56 + Math.sin(a) * 0.1, 0.02 + Math.sin(a) * 0.26), 'gyroOuter', true);
    }
  }

  // Twin forward refractive tuning prongs with glowing emitter tips
  for (const [side, bone] of [[-1, 'prongL'], [1, 'prongR']] as const) {
    const px = side * 0.17;
    push(taperBox(0.06, 0.036, 0.075, 0.26, 0.2, px, 0.51, 0.14, 0, side * -0.08, 0), bone, false);
    push(cone(0.048, 0.44, low ? 4 : 6, px * 0.92, 0.53, 0.4, Math.PI / 2, side * -0.06, 0), bone, true);
    if (!low) {
      push(box(0.022, 0.06, 0.22, px + side * 0.035, 0.52, 0.22, 0, side * -0.06, 0), bone, false);
      push(torus(0.046, 0.012, 5, 10, px * 0.94, 0.53, 0.31, 0, side * -0.06, 0), bone, false);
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

  const makeHoverClip = (name: string, dur: number, tilt: number, spinMul: number) => {
    const times = frames(dur);
    const basePos: number[] = [];
    const baseRot: [number, number, number][] = [];
    const outerRot: [number, number, number][] = [];
    const innerRot: [number, number, number][] = [];
    for (const t of times) {
      const p = (t / dur) * Math.PI * 2;
      basePos.push(...localPos('base', 0, Math.sin(p) * 0.035, 0));
      baseRot.push([tilt + Math.sin(p) * 0.04, 0, Math.cos(p) * 0.03]);
      outerRot.push([Math.sin(p) * 0.18, p * spinMul, Math.cos(p) * 0.14]);
      innerRot.push([Math.cos(p) * 0.25, -p * spinMul * 1.5, Math.sin(p) * 0.22]);
    }
    return new THREE.AnimationClip(name, dur, [
      posTrack('base', times, basePos),
      quatTrack('base', times, baseRot),
      quatTrack('gyroOuter', times, outerRot),
      quatTrack('gyroInner', times, innerRot),
    ]);
  };

  const attackClip = (() => {
    const dur = 0.72;
    const times = frames(dur);
    const coreScale: number[] = [];
    const prongLRot: [number, number, number][] = [];
    const prongRRot: [number, number, number][] = [];
    const outerRot: [number, number, number][] = [];
    for (const t of times) {
      const charge = bell(t, 0.05, 0.42);
      const fire = bell(t, 0.4, 0.68);
      const s = 1 + charge * 0.26 + fire * 0.18;
      coreScale.push(s, s, s);
      const flare = charge * 0.16 - fire * 0.14;
      prongLRot.push([0, flare, 0]);
      prongRRot.push([0, -flare, 0]);
      outerRot.push([0, (t / dur) * Math.PI * 4, 0]);
    }
    return new THREE.AnimationClip('attack', dur, [
      scaleTrack('core', times, coreScale),
      quatTrack('prongL', times, prongLRot),
      quatTrack('prongR', times, prongRRot),
      quatTrack('gyroOuter', times, outerRot),
    ]);
  })();

  const deathClip = (() => {
    const dur = 0.8;
    const times = frames(dur);
    const basePos: number[] = [];
    const baseRot: [number, number, number][] = [];
    const coreScale: number[] = [];
    for (const t of times) {
      const u = smooth(t, 0, dur);
      basePos.push(...localPos('base', 0, -u * 0.14, 0));
      baseRot.push([u * 0.42, u * 1.1, u * 0.35]);
      const s = Math.max(0.1, 1 - u * 0.85);
      coreScale.push(s, s, s);
    }
    return new THREE.AnimationClip('death', dur, [
      posTrack('base', times, basePos),
      quatTrack('base', times, baseRot),
      scaleTrack('core', times, coreScale),
    ]);
  })();

  return [
    makeHoverClip('idle', 1.6, 0, 1),
    makeHoverClip('walk', 0.9, 0.16, 1.5),
    makeHoverClip('run', 0.7, 0.24, 2.0),
    attackClip,
    deathClip,
    makeHoverClip('build', 1.2, 0.05, 1.4),
    makeHoverClip('gather', 1.2, 0.05, 1.4),
    makeHoverClip('work', 1.2, 0.05, 1.6),
  ];
}
