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

export const PRISM_VERSIONS: readonly string[] = ['v1', 'v2', 'v3', 'v4', 'v5'];

interface PrismProfile {
  tier: number;
  hullHex: string;
  hullAccent: string;
  metalness: number;
  roughness: number;
  glassRough: number;
  glow: number;
  finSpan: number;
  prongX: number;
  prongLen: number;
}

const PROFILES: Record<string, PrismProfile> = {
  v1: {
    tier: 1,
    hullHex: '#c6cdd6',
    hullAccent: '#7ef0e4',
    metalness: 0.58,
    roughness: 0.34,
    glassRough: 0.07,
    glow: 1.45,
    finSpan: 0.26,
    prongX: 0.17,
    prongLen: 0.44,
  },
  v2: {
    tier: 2,
    hullHex: '#b8c3d0',
    hullAccent: '#7ef0e4',
    metalness: 0.52,
    roughness: 0.34,
    glassRough: 0.08,
    glow: 1.48,
    finSpan: 0.32,
    prongX: 0.23,
    prongLen: 0.48,
  },
  v3: {
    tier: 3,
    hullHex: '#bcc7d4',
    hullAccent: '#7ef0e4',
    metalness: 0.5,
    roughness: 0.32,
    glassRough: 0.07,
    glow: 1.52,
    finSpan: 0.28,
    prongX: 0.24,
    prongLen: 0.5,
  },
  v4: {
    tier: 4,
    hullHex: '#b5c1cf',
    hullAccent: '#7ef0e4',
    metalness: 0.45,
    roughness: 0.36,
    glassRough: 0.07,
    glow: 1.55,
    finSpan: 0.29,
    prongX: 0.24,
    prongLen: 0.52,
  },
  v5: {
    tier: 5,
    hullHex: '#b8c4d2',
    hullAccent: '#7ef0e4',
    metalness: 0.42,
    roughness: 0.38,
    glassRough: 0.07,
    glow: 1.58,
    finSpan: 0.3,
    prongX: 0.245,
    prongLen: 0.53,
  },
};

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
  prongL: 'base',
  prongR: 'base',
  finL: 'base',
  finR: 'base',
  finBack: 'base',
};

const WORLD: Record<BoneName, [number, number, number]> = {
  root: [0, 0, 0],
  base: [0, 0.16, 0],
  core: [0, 0.58, 0.0],
  gyroOuter: [0, 0.62, 0.0],
  gyroInner: [0, 0.58, 0.0],
  prongL: [-0.23, 0.44, 0.12],
  prongR: [0.23, 0.44, 0.12],
  finL: [-0.24, 0.2, 0.04],
  finR: [0.24, 0.2, 0.04],
  finBack: [0, 0.24, -0.24],
};

export function buildPrism(version = 'v1'): BuiltModel {
  const profile = PROFILES[version];
  if (!profile) throw new Error(`Unknown prism version ${version}`);
  const { bones, index } = makeSkeleton(BONES, PARENT, WORLD);
  const materials = makeUnitMaterials({
    hullHex: profile.hullHex,
    hullAccent: profile.hullAccent,
    metalness: profile.metalness,
    roughness: profile.roughness,
    glassRough: profile.glassRough,
    glow: profile.glow,
    glassPattern: 'prism',
  });
  const attachments: AttachmentMap = { ...ATTACHMENTS.prism };
  return assembleSkinnedUnit({
    id: 'prism',
    version,
    bones,
    index,
    lod0Parts: profile.tier === 1 ? buildV1(false) : buildV2Plus(profile, false),
    lod1Parts: profile.tier === 1 ? buildV1(true) : buildV2Plus(profile, true),
    materials,
    clips: buildClips(profile.tier),
    attachments,
    footprint: [1, 1],
  });
}

function buildV1(low: boolean): Chunk[] {
  const seg = low ? 6 : 12;
  const rSeg = low ? 5 : 8;
  const tSeg = low ? 10 : 20;
  const parts: Chunk[] = [];
  const push = (geo: THREE.BufferGeometry, bone: BoneName, team: boolean) => {
    parts.push({ geo, bone, team });
  };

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

  push(sweptBlade(-1, 0.26, 0.1, 0.22, 0.04, -0.1, 0.12, -0.26, 0.24, 0.05, 0, 0.25, 0.24), 'finL', false);
  push(sweptBlade(1, 0.26, 0.1, 0.22, 0.04, -0.1, 0.12, 0.26, 0.24, 0.05, 0, -0.25, -0.24), 'finR', false);
  push(taperBox(0.05, 0.025, 0.28, 0.2, 0.1, 0, 0.27, -0.26, -0.35, 0, 0), 'finBack', false);
  if (!low) {
    push(box(0.03, 0.03, 0.18, -0.33, 0.31, -0.02, 0, 0.25, 0.24), 'finL', true);
    push(box(0.03, 0.03, 0.18, 0.33, 0.31, -0.02, 0, -0.25, -0.24), 'finR', true);
    push(box(0.035, 0.18, 0.035, 0, 0.33, -0.3, -0.35, 0, 0), 'finBack', true);
  }

  push(cone(0.16, 0.38, low ? 4 : 6, 0, 0.74, 0.02, 0, 0, 0), 'core', true);
  push(cone(0.16, 0.28, low ? 4 : 6, 0, 0.42, 0.02, Math.PI, 0, 0), 'core', true);
  push(sph(0.08, low ? 5 : 10, low ? 4 : 8, 0, 0.57, 0.02), 'core', true);
  if (!low) {
    push(cyl(0.11, 0.13, 0.05, 6, 0, 0.56, 0.02, 0, 0, 0), 'core', false);
    push(cone(0.05, 0.13, 4, 0, 0.98, 0.02, 0, 0, 0), 'core', true);
  }

  push(torus(0.28, 0.024, rSeg, tSeg, 0, 0.56, 0.02, Math.PI / 2 - 0.36, 0, 0.18), 'gyroOuter', false);
  push(torus(0.21, 0.018, rSeg, tSeg, 0, 0.56, 0.02, Math.PI / 2 + 0.44, 0.22, -0.24), 'gyroInner', true);
  if (!low) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      push(sph(0.032, 6, 5, Math.cos(a) * 0.28, 0.56 + Math.sin(a) * 0.1, 0.02 + Math.sin(a) * 0.26), 'gyroOuter', true);
    }
  }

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

function buildV2Plus(p: PrismProfile, low: boolean): Chunk[] {
  const seg = low ? 6 : 12;
  const rSeg = low ? 4 : 7;
  const tSeg = low ? 10 : 18;
  const parts: Chunk[] = [];
  const push = (geo: THREE.BufferGeometry, bone: BoneName, team: boolean) => {
    parts.push({ geo, bone, team });
  };

  // Sculpted tiered hexagonal hover skirt + glowing grav-ring underside
  push(cyl(0.24, 0.33, 0.09, seg, 0, 0.125, 0, 0, 0, 0), 'base', false);
  push(cyl(0.18, 0.25, 0.08, seg, 0, 0.21, 0, 0, 0, 0), 'base', false);
  push(cyl(0.2, 0.13, 0.05, seg, 0, 0.065, 0, 0, 0, 0), 'base', true);
  push(torus(0.29, 0.02, rSeg, tSeg, 0, 0.12, 0, Math.PI / 2, 0, 0), 'base', true);
  // Central emitter column + 3 arched cradle pylons visibly anchoring the crystal core to the hover deck
  push(cyl(0.065, 0.11, 0.16, seg, 0, 0.31, 0, 0, 0, 0), 'base', false);
  if (p.tier >= 4) {
    // Forward prow aiming optic cowl + luminous targeting crystal on front rim of hover deck
    push(taperBox(0.095, 0.065, 0.145, 0.09, 0.15, 0, 0.2, 0.26, 0.12, 0, 0), 'base', false);
    push(cone(0.036, 0.12, low ? 4 : 6, 0, 0.2, 0.36, Math.PI / 2, 0, 0), 'base', true);
    if (!low) {
      push(torus(0.044, 0.01, 5, 10, 0, 0.2, 0.32, 0, 0, 0), 'base', false);
    }
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    push(
      along([Math.cos(a) * 0.25, 0.18, Math.sin(a) * 0.25], [Math.cos(a) * 0.14, 0.44, Math.sin(a) * 0.14], 0.026, low ? 4 : 6),
      'base',
      false,
    );
    if (!low) {
      push(
        along([Math.cos(a) * 0.14, 0.44, Math.sin(a) * 0.14], [Math.cos(a) * 0.17, 0.56, Math.sin(a) * 0.17], 0.02, 5),
        'base',
        false,
      );
    }
  }

  // Wide swept forward-raked stabilizer wings + sculpted dorsal tail fin (no boxy tail block!)
  if (p.tier >= 3) {
    for (const [side, finBone] of [[-1, 'finL'], [1, 'finR']] as const) {
      // Swept stabilizer wing seated cleanly on hover rim + flush leading-edge crystal strip + wingtip pod
      push(sweptBlade(side, 0.22, 0.075, p.finSpan, 0.036, -0.1, 0.1, side * 0.32, 0.21, 0.01, 0, 0, 0), finBone, false);
      if (!low) {
        const rootX = side * (0.32 - p.finSpan * 0.5);
        const tipX = side * (0.32 + p.finSpan * 0.5);
        push(along([rootX, 0.22, 0.11], [tipX, 0.31, -0.055], 0.014, 5), finBone, true);
        push(cyl(0.022, 0.028, 0.12, 6, tipX, 0.31, -0.09, Math.PI / 2, 0, 0), finBone, false);
        push(sph(0.024, 6, 5, tipX, 0.31, -0.02), finBone, true);
      }
    }
    // Sharp raked dorsal tail fin + glowing rear vernier thruster
    if (p.tier >= 4) {
      // Swept vertical triangular dorsal blade + twin angled tail stabilizer vanes + thruster bell
      push(taperBox(0.036, 0.06, 0.016, 0.24, 0.25, 0, 0.31, -0.26, -0.32, 0, 0), 'finBack', false);
      push(cyl(0.048, 0.074, 0.18, low ? 6 : 8, 0, 0.2, -0.25, Math.PI / 2, 0, 0), 'finBack', false);
      if (!low) {
        push(torus(0.048, 0.013, 5, 10, 0, 0.2, -0.34, 0, 0, 0), 'finBack', true);
        push(along([0, 0.28, -0.15], [0, 0.44, -0.38], 0.012, 5), 'finBack', true);
        for (const sx of [-1, 1] as const) {
          push(sweptBlade(sx, 0.14, 0.04, 0.13, 0.022, -0.09, 0.08, sx * 0.12, 0.22, -0.27, 0, sx * -0.15, sx * -0.45), 'finBack', false);
        }
      }
    } else {
      push(taperBox(0.042, 0.2, 0.022, 0.13, 0.26, 0, 0.3, -0.27, 0.22, 0, 0), 'finBack', false);
      if (!low) {
        push(cyl(0.052, 0.074, 0.18, 8, 0, 0.21, -0.25, Math.PI / 2, 0, 0), 'finBack', false);
        push(torus(0.052, 0.013, 5, 10, 0, 0.21, -0.34, 0, 0, 0), 'finBack', true);
        push(along([0, 0.39, -0.16], [0, 0.35, -0.39], 0.012, 5), 'finBack', true);
      }
    }
  } else {
    push(sweptBlade(-1, p.finSpan, 0.08, 0.24, 0.036, -0.12, 0.14, -0.24, 0.21, 0.02, 0, 0.22, 0.2), 'finL', false);
    push(sweptBlade(1, p.finSpan, 0.08, 0.24, 0.036, -0.12, 0.14, 0.24, 0.21, 0.02, 0, -0.22, -0.2), 'finR', false);
    push(sweptBlade(-1, 0.22, 0.06, 0.18, 0.03, -0.14, 0.22, 0, 0.25, -0.22, 0, Math.PI / 2, 0), 'finBack', false);
    if (!low) {
      push(cyl(0.045, 0.075, 0.22, 8, 0, 0.25, -0.24, Math.PI / 2 - 0.15, 0, 0), 'finBack', false);
      push(cone(0.04, 0.1, 6, 0, 0.23, -0.37, -Math.PI / 2 + 0.15, 0, 0), 'finBack', true);
      push(along([-0.26, 0.23, 0.08], [-0.46, 0.31, -0.06], 0.015, 5), 'finL', true);
      push(along([0.26, 0.23, 0.08], [0.46, 0.31, -0.06], 0.015, 5), 'finR', true);
    }
  }

  // Integrated faceted hexagonal prism crystal spire framed by a sculpted equatorial bezel & crown prongs
  push(cone(0.15, 0.42, low ? 5 : 6, 0, 0.78, 0, 0, 0, 0), 'core', true);
  push(cone(0.15, 0.24, low ? 5 : 6, 0, 0.46, 0, Math.PI, 0, 0), 'core', true);
  push(cyl(0.155, 0.155, 0.06, low ? 5 : 6, 0, 0.57, 0, 0, 0, 0), 'core', false);
  if (!low) {
    // Three sleek vertical brass ribs hugging the spire into an integrated crown collar (replaces tacked-on arrowhead)
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
      push(
        along([Math.cos(a) * 0.155, 0.58, Math.sin(a) * 0.155], [Math.cos(a) * 0.07, 0.86, Math.sin(a) * 0.07], 0.015, 5),
        'core',
        false,
      );
    }
    push(torus(0.085, 0.014, 5, 12, 0, 0.84, 0, Math.PI / 2, 0, 0), 'core', false);
    if (p.tier >= 5) {
      // Final sculpted crown collar petals + gleaming focus ring hugging the upper prism spire
      push(torus(0.165, 0.014, 5, 12, 0, 0.57, 0, Math.PI / 2, 0, 0), 'core', true);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
        push(sph(0.02, 5, 4, Math.cos(a) * 0.085, 0.85, Math.sin(a) * 0.085), 'core', true);
      }
    }
  }

  // Clearance-checked dual orbital focusing rings (outer ring sits high around upper crystal, inner ring hugs upper waist)
  const outerEuler = new THREE.Euler(Math.PI / 2 - 0.28, 0, 0.14);
  const innerY = p.tier >= 5 ? 0.645 : 0.62;
  push(torus(0.28, 0.02, rSeg, tSeg, 0, 0.68, 0, outerEuler.x, outerEuler.y, outerEuler.z), 'gyroOuter', false);
  push(torus(0.195, 0.014, rSeg, tSeg, 0, innerY, 0, Math.PI / 2 + 0.3, 0.14, -0.16), 'gyroInner', true);
  if (!low) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      if (p.tier >= 3) {
        const pt = new THREE.Vector3(Math.cos(a) * 0.28, Math.sin(a) * 0.28, 0).applyEuler(outerEuler);
        push(sph(0.028, 6, 5, pt.x, 0.68 + pt.y, pt.z), 'gyroOuter', true);
      } else {
        const rx = Math.cos(a) * 0.28;
        const rz = Math.sin(a) * 0.28;
        push(sph(0.026, 6, 5, rx, 0.68 - Math.sin(a) * 0.075, rz * 0.96), 'gyroOuter', true);
      }
    }
  }

  // Twin side-outrigger refractive emitter cannons mounted below the orbital ring arc (zero clipping!)
  for (const [side, bone] of [[-1, 'prongL'], [1, 'prongR']] as const) {
    const px = side * p.prongX;
    // Outrigger arm bridging hover deck to cannon housing
    push(along([side * 0.15, 0.26, 0.05], [px, 0.42, 0.11], 0.032, low ? 4 : 6), bone, false);
    // Sleek chamfered emitter housing + elongated glowing focus lance
    if (p.tier >= 3) {
      push(taperBox(0.062, 0.066, 0.088, 0.092, 0.24, px, 0.44, 0.13, 0, side * -0.04, 0), bone, false);
    } else {
      push(taperBox(0.068, 0.044, 0.072, 0.24, 0.18, px, 0.44, 0.14, 0, side * -0.05, 0), bone, false);
    }
    push(cone(0.044, p.prongLen, low ? 4 : 6, px * 0.94, 0.45, 0.42, Math.PI / 2, side * -0.04, 0), bone, true);
    if (!low) {
      push(torus(0.048, 0.012, 5, 12, px * 0.96, 0.45, 0.28, 0, side * -0.04, 0), bone, false);
      push(torus(0.036, 0.01, 5, 10, px * 0.95, 0.45, 0.4, 0, side * -0.04, 0), bone, true);
      push(box(0.018, 0.055, 0.2, px + side * 0.04, 0.44, 0.14, 0, side * -0.04, 0), bone, false);
    }
  }

  return parts;
}

function buildClips(tier: number): THREE.AnimationClip[] {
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
    const liftBias = name === 'walk' || name === 'run' ? 0.025 : 0;
    for (const t of times) {
      const p = (t / dur) * Math.PI * 2;
      basePos.push(...localPos('base', 0, liftBias + Math.sin(p) * 0.03, 0));
      baseRot.push([tilt + Math.sin(p) * 0.035, 0, Math.cos(p) * 0.025]);
      outerRot.push([Math.sin(p) * 0.14, p * spinMul, Math.cos(p) * 0.12]);
      innerRot.push([Math.cos(p) * 0.2, -p * spinMul * 1.5, Math.sin(p) * 0.18]);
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
    const baseRot: [number, number, number][] = [];
    const coreScale: number[] = [];
    const innerScale: number[] = [];
    const prongLRot: [number, number, number][] = [];
    const prongRRot: [number, number, number][] = [];
    const outerRot: [number, number, number][] = [];
    for (const t of times) {
      const charge = bell(t, 0.05, 0.42);
      const fire = bell(t, 0.4, 0.68);
      const s = 1 + charge * 0.22 + fire * 0.16;
      coreScale.push(s, s, s);
      const is = tier >= 5 ? 1 + charge * 0.16 + fire * 0.14 : 1 + charge * 0.28 + fire * 0.22;
      innerScale.push(is, is, is);
      baseRot.push([tier >= 4 ? -charge * 0.1 + fire * 0.16 : 0, 0, 0]);
      const flare = charge * (tier >= 4 ? 0.2 : 0.14) - fire * (tier >= 4 ? 0.22 : 0.12);
      prongLRot.push([tier >= 4 ? -charge * 0.08 + fire * 0.1 : 0, flare, 0]);
      prongRRot.push([tier >= 4 ? -charge * 0.08 + fire * 0.1 : 0, -flare, 0]);
      outerRot.push([0, (t / dur) * Math.PI * 4, 0]);
    }
    return new THREE.AnimationClip('attack', dur, [
      quatTrack('base', times, baseRot),
      scaleTrack('core', times, coreScale),
      scaleTrack('gyroInner', times, innerScale),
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
    const corePos: number[] = [];
    const coreRot: [number, number, number][] = [];
    const coreScale: number[] = [];
    const outerRot: [number, number, number][] = [];
    for (const t of times) {
      const u = smooth(t, 0, dur);
      if (tier === 1) {
        basePos.push(...localPos('base', 0, -u * 0.14, 0));
        baseRot.push([u * 0.42, u * 1.1, u * 0.35]);
        const s = Math.max(0.1, 1 - u * 0.85);
        coreScale.push(s, s, s);
      } else {
        // Settle flat onto the mesa while the crystal core collapses & tilts into the cradle
        basePos.push(...localPos('base', 0, -u * 0.06, 0));
        baseRot.push([u * 0.08, u * 0.28, u * 0.06]);
        corePos.push(...localPos('core', 0, -u * 0.18, u * 0.05));
        coreRot.push([u * 0.58, 0, u * 0.26]);
        const s = Math.max(0.28, 1 - u * 0.65);
        coreScale.push(s, s, s);
        outerRot.push([u * 0.72, u * 0.4, u * 0.35]);
      }
    }
    if (tier === 1) {
      return new THREE.AnimationClip('death', dur, [
        posTrack('base', times, basePos),
        quatTrack('base', times, baseRot),
        scaleTrack('core', times, coreScale),
      ]);
    }
    return new THREE.AnimationClip('death', dur, [
      posTrack('base', times, basePos),
      quatTrack('base', times, baseRot),
      posTrack('core', times, corePos),
      quatTrack('core', times, coreRot),
      scaleTrack('core', times, coreScale),
      quatTrack('gyroOuter', times, outerRot),
    ]);
  })();

  return [
    makeHoverClip('idle', 1.6, 0, 1),
    makeHoverClip('walk', 0.9, 0.14, 1.5),
    makeHoverClip('run', 0.7, 0.22, 2.0),
    attackClip,
    deathClip,
    makeHoverClip('build', 1.2, 0.05, 1.4),
    makeHoverClip('gather', 1.2, 0.05, 1.4),
    makeHoverClip('work', 1.2, 0.05, 1.6),
  ];
}
