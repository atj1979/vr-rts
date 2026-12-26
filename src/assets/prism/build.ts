import * as THREE from 'three';
import { ATTACHMENTS, type AttachmentMap } from '../../sim/defs.ts';
import {
  along,
  assembleSkinnedUnit,
  ballisticOffset,
  bell,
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

  const deathClips = (() => {
    const dur = 1.25;
    const times = frames(dur);
    const explodeAt = DEATH_EXPLODE_AT.prism;

    // 1. death — Grav-drive stall & crash
    const stallClip = (() => {
      const basePos: number[] = [];
      const baseRot: [number, number, number][] = [];
      const corePos: number[] = [];
      const coreRot: [number, number, number][] = [];
      const coreScale: number[] = [];
      const outerRot: [number, number, number][] = [];
      const finLRot: [number, number, number][] = [];
      const finRRot: [number, number, number][] = [];
      for (const t of times) {
        const f = impactFall(t, 0.06, 0.60, 0.1);
        basePos.push(...localPos('base', 0, -f * 0.055, 0));
        baseRot.push([f * 0.12, f * 0.28, f * 0.08]);
        corePos.push(...localPos('core', 0, -f * 0.18, f * 0.05));
        coreRot.push([f * 0.58, 0, f * 0.26]);
        const s = Math.max(0.24, 1 - smooth(t, 0.2, 0.85) * 0.76);
        coreScale.push(s, s, s);
        outerRot.push([f * 0.78, f * 0.42, f * 0.35]);
        finLRot.push([0, 0, -f * 0.28]);
        finRRot.push([0, 0, f * 0.28]);
      }
      return new THREE.AnimationClip('death', dur, [
        posTrack('base', times, basePos),
        quatTrack('base', times, baseRot),
        posTrack('core', times, corePos),
        quatTrack('core', times, coreRot),
        scaleTrack('core', times, coreScale),
        quatTrack('gyroOuter', times, outerRot),
        quatTrack('finL', times, finLRot),
        quatTrack('finR', times, finRRot),
      ]);
    })();

    // 2. death_2 — Gyro tailspin crash
    const spinClip = (() => {
      const basePos: number[] = [];
      const baseRot: [number, number, number][] = [];
      const outerRot: [number, number, number][] = [];
      const innerRot: [number, number, number][] = [];
      const coreScale: number[] = [];
      for (const t of times) {
        const f = impactFall(t, 0.04, 0.78, 0.08);
        const spin = smooth(t, 0.02, 0.82);
        basePos.push(...localPos('base', 0, -f * 0.03, f * 0.08));
        baseRot.push([f * 0.26, spin * 6.8, f * 0.12]);
        outerRot.push([f * 1.1, spin * 4.0, f * 0.45]);
        innerRot.push([-f * 1.2, -spin * 5.0, -f * 0.45]);
        const s = Math.max(0.18, 1 - smooth(t, 0.4, 1.0) * 0.82);
        coreScale.push(s, s, s);
      }
      return new THREE.AnimationClip('death_2', dur, [
        posTrack('base', times, basePos),
        quatTrack('base', times, baseRot),
        quatTrack('gyroOuter', times, outerRot),
        quatTrack('gyroInner', times, innerRot),
        scaleTrack('core', times, coreScale),
      ]);
    })();

    // 3. death_3 — Inverted turtle flip
    const flipClip = (() => {
      const basePos: number[] = [];
      const baseRot: [number, number, number][] = [];
      const prongLRot: [number, number, number][] = [];
      const prongRRot: [number, number, number][] = [];
      const outerRot: [number, number, number][] = [];
      const coreScale: number[] = [];
      for (const t of times) {
        const f = impactFall(t, 0.06, 0.68, 0.09);
        const hop = bell(t, 0.06, 0.56);
        basePos.push(...localPos('base', 0, hop * 0.24 + f * 0.30, 0));
        baseRot.push([f * 0.18, 0, f * 3.0]);
        prongLRot.push([0, f * 0.35, 0]);
        prongRRot.push([0, -f * 0.35, 0]);
        outerRot.push([f * 0.45, 0, f * 0.85]);
        const s = Math.max(0.18, 1 - smooth(t, 0.35, 0.9) * 0.82);
        coreScale.push(s, s, s);
      }
      return new THREE.AnimationClip('death_3', dur, [
        posTrack('base', times, basePos),
        quatTrack('base', times, baseRot),
        quatTrack('prongL', times, prongLRot),
        quatTrack('prongR', times, prongRRot),
        quatTrack('gyroOuter', times, outerRot),
        scaleTrack('core', times, coreScale),
      ]);
    })();

    // 4. death_4 — Core implosion shutdown
    const implodeClip = (() => {
      const basePos: number[] = [];
      const coreScale: number[] = [];
      const outerRot: [number, number, number][] = [];
      const innerRot: [number, number, number][] = [];
      const prongLRot: [number, number, number][] = [];
      const prongRRot: [number, number, number][] = [];
      for (const t of times) {
        const f = impactFall(t, 0.22, 0.82, 0.05);
        basePos.push(...localPos('base', 0, -f * 0.06, 0));
        outerRot.push([f * 1.35, 0, f * 0.78]);
        innerRot.push([-f * 1.35, 0, -f * 0.78]);
        prongLRot.push([0, -f * 0.42, 0]);
        prongRRot.push([0, f * 0.42, 0]);
        const s = t < 0.28 ? 1 + Math.sin(t * 26) * 0.14 : Math.max(0.06, 1 - smooth(t, 0.28, 0.72) * 0.94);
        coreScale.push(s, s, s);
      }
      return new THREE.AnimationClip('death_4', dur, [
        posTrack('base', times, basePos),
        scaleTrack('core', times, coreScale),
        quatTrack('gyroOuter', times, outerRot),
        quatTrack('gyroInner', times, innerRot),
        quatTrack('prongL', times, prongLRot),
        quatTrack('prongR', times, prongRRot),
      ]);
    })();

    // 5. death_explode — Refractive prism shatterburst
    const explodeClip = (() => {
      const basePos: number[] = [];
      const coreScale: number[] = [];
      const innerScale: number[] = [];
      const outerPos: number[] = [];
      const outerRot: [number, number, number][] = [];
      const innerPos: number[] = [];
      const innerRot: [number, number, number][] = [];
      const prongLPos: number[] = [];
      const prongLRot: [number, number, number][] = [];
      const prongRPos: number[] = [];
      const prongRRot: [number, number, number][] = [];
      const finLPos: number[] = [];
      const finLRot: [number, number, number][] = [];
      const finRPos: number[] = [];
      const finRRot: [number, number, number][] = [];
      const finBPos: number[] = [];
      const finBRot: [number, number, number][] = [];
      for (const t of times) {
        const pre = t < explodeAt;
        const tau = Math.max(0, t - explodeAt);
        const drop = impactFall(t, explodeAt, explodeAt + 0.34, 0.08);
        basePos.push(...localPos('base', 0, -drop * 0.055, 0));
        const cs = pre ? 1 + (t / explodeAt) * 0.85 : Math.max(0.04, 1.8 - tau * 5.0);
        coreScale.push(cs, cs, cs);
        innerScale.push(pre ? cs : 1, pre ? cs : 1, pre ? cs : 1);

        const oOff = ballisticOffset(tau, -0.45, 2.35, -0.65, 0.42);
        outerPos.push(...localPos('gyroOuter', oOff[0], oOff[1], oOff[2]));
        outerRot.push([tau * 5.5, pre ? t * 14 : tau * 4.2, tau * 3.1]);

        const iOff = ballisticOffset(tau, 0.55, 2.55, 0.52, 0.42);
        innerPos.push(...localPos('gyroInner', iOff[0], iOff[1], iOff[2]));
        innerRot.push([tau * -6.0, pre ? -t * 16 : tau * -4.8, tau * 4.4]);

        const plOff = ballisticOffset(tau, -0.92, 1.75, 0.78, 0.30);
        prongLPos.push(...localPos('prongL', plOff[0], plOff[1], plOff[2]));
        prongLRot.push([tau * 4.2, tau * -3.5, tau * 3.2]);

        const prOff = ballisticOffset(tau, 0.92, 1.8, 0.74, 0.30);
        prongRPos.push(...localPos('prongR', prOff[0], prOff[1], prOff[2]));
        prongRRot.push([tau * -4.4, tau * 3.6, tau * -3.4]);

        const flOff = ballisticOffset(tau, -1.05, 1.48, -0.22, 0.14);
        finLPos.push(...localPos('finL', flOff[0], flOff[1], flOff[2]));
        finLRot.push([tau * 3.2, tau * -2.8, tau * 5.1]);

        const frOff = ballisticOffset(tau, 1.05, 1.52, -0.25, 0.14);
        finRPos.push(...localPos('finR', frOff[0], frOff[1], frOff[2]));
        finRRot.push([tau * -3.4, tau * 2.9, tau * -5.2]);

        const fbOff = ballisticOffset(tau, 0.12, 1.65, -0.98, 0.16);
        finBPos.push(...localPos('finBack', fbOff[0], fbOff[1], fbOff[2]));
        finBRot.push([tau * 5.4, tau * 1.8, tau * 2.2]);
      }
      return new THREE.AnimationClip('death_explode', dur, [
        posTrack('base', times, basePos),
        scaleTrack('core', times, coreScale),
        scaleTrack('gyroInner', times, innerScale),
        posTrack('gyroOuter', times, outerPos),
        quatTrack('gyroOuter', times, outerRot),
        posTrack('gyroInner', times, innerPos),
        quatTrack('gyroInner', times, innerRot),
        posTrack('prongL', times, prongLPos),
        quatTrack('prongL', times, prongLRot),
        posTrack('prongR', times, prongRPos),
        quatTrack('prongR', times, prongRRot),
        posTrack('finL', times, finLPos),
        quatTrack('finL', times, finLRot),
        posTrack('finR', times, finRPos),
        quatTrack('finR', times, finRRot),
        posTrack('finBack', times, finBPos),
        quatTrack('finBack', times, finBRot),
      ]);
    })();

    return [stallClip, spinClip, flipClip, implodeClip, explodeClip];
  })();

  return [
    makeHoverClip('idle', 1.6, 0, 1),
    makeHoverClip('walk', 0.9, 0.14, 1.5),
    makeHoverClip('run', 0.7, 0.22, 2.0),
    attackClip,
    ...deathClips,
    makeHoverClip('build', 1.2, 0.05, 1.4),
    makeHoverClip('gather', 1.2, 0.05, 1.4),
    makeHoverClip('work', 1.2, 0.05, 1.6),
  ];
}
