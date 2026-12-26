import * as THREE from 'three';
import type { AttachmentMap } from '../../sim/defs.ts';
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
  maxHipYForReach,
  posTrack,
  quatTrack,
  sampleFootCycle,
  scaleTrack,
  smooth,
  solveSagittalLegIK,
  sph,
  sweptBlade,
  taperBox,
  torus,
  type BuiltModel,
  type Chunk as KitChunk,
} from '../rigkit.ts';

interface DartProfile {
  id: string;
  tier: number;
  sculpted: boolean;
  hullDark: boolean;
  hullHex?: string;
  metalness?: number;
  roughness?: number;
  glassRough: number;
  glow: number;
  lanceLen: number;
  lanceTipZ: number;
  vaneSpan: number;
  vaneSweep: number;
  vaneLift: number;
  stride: number;
  bob: number;
  coilPulse: number;
  stanceRoll: number;
}

const PROFILES: Record<string, DartProfile> = {
  v1: {
    id: 'v1',
    tier: 0,
    sculpted: false,
    hullDark: true,
    glassRough: 0.14,
    glow: 1.05,
    lanceLen: 0.72,
    lanceTipZ: 0.86,
    vaneSpan: 0.28,
    vaneSweep: -0.26,
    vaneLift: 0.04,
    stride: 0.82,
    bob: 0.026,
    coilPulse: 0.4,
    stanceRoll: 0,
  },
  v2: {
    id: 'v2',
    tier: 1,
    sculpted: true,
    hullDark: true,
    hullHex: '#94a0ad',
    metalness: 0.62,
    roughness: 0.34,
    glassRough: 0.1,
    glow: 1.32,
    lanceLen: 0.68,
    lanceTipZ: 0.82,
    vaneSpan: 0.29,
    vaneSweep: -0.23,
    vaneLift: 0.075,
    stride: 0.86,
    bob: 0.028,
    coilPulse: 0.24,
    stanceRoll: 0.12,
  },
  v3: {
    id: 'v3',
    tier: 2,
    sculpted: true,
    hullDark: true,
    hullHex: '#98a5b3',
    metalness: 0.58,
    roughness: 0.32,
    glassRough: 0.09,
    glow: 1.35,
    lanceLen: 0.68,
    lanceTipZ: 0.84,
    vaneSpan: 0.31,
    vaneSweep: -0.24,
    vaneLift: 0.08,
    stride: 0.88,
    bob: 0.028,
    coilPulse: 0.24,
    stanceRoll: 0.14,
  },
  v4: {
    id: 'v4',
    tier: 3,
    sculpted: true,
    hullDark: true,
    hullHex: '#9ba8b6',
    metalness: 0.56,
    roughness: 0.3,
    glassRough: 0.08,
    glow: 1.38,
    lanceLen: 0.68,
    lanceTipZ: 0.85,
    vaneSpan: 0.315,
    vaneSweep: -0.245,
    vaneLift: 0.085,
    stride: 0.9,
    bob: 0.03,
    coilPulse: 0.25,
    stanceRoll: 0.15,
  },
  v5: {
    id: 'v5',
    tier: 4,
    sculpted: true,
    hullDark: true,
    hullHex: '#9daab8',
    metalness: 0.54,
    roughness: 0.36,
    glassRough: 0.09,
    glow: 1.4,
    lanceLen: 0.68,
    lanceTipZ: 0.85,
    vaneSpan: 0.32,
    vaneSweep: -0.245,
    vaneLift: 0.085,
    stride: 0.9,
    bob: 0.03,
    coilPulse: 0.25,
    stanceRoll: 0.15,
  },
};

export const DART_VERSIONS: readonly string[] = Object.keys(PROFILES);

const BONE_NAMES = [
  'root',
  'pelvis',
  'spine',
  'chest',
  'head',
  'lance',
  'coil',
  'vaneL',
  'vaneR',
  'hipL',
  'kneeL',
  'footL',
  'hipR',
  'kneeR',
  'footR',
] as const;

type BoneName = (typeof BONE_NAMES)[number];
type Chunk = KitChunk<BoneName>;

const WORLD: Record<BoneName, [number, number, number]> = {
  root: [0, 0, 0],
  pelvis: [0, 0.36, -0.02],
  spine: [0, 0.41, 0.06],
  chest: [0, 0.47, 0.16],
  head: [0, 0.54, 0.3],
  lance: [0.02, 0.44, 0.24],
  coil: [0.02, 0.44, 0.56],
  vaneL: [-0.14, 0.51, 0.02],
  vaneR: [0.14, 0.51, 0.02],
  hipL: [-0.12, 0.35, -0.02],
  kneeL: [-0.13, 0.22, -0.11],
  footL: [-0.13, 0.035, 0.02],
  hipR: [0.12, 0.35, -0.02],
  kneeR: [0.13, 0.22, -0.11],
  footR: [0.13, 0.035, 0.02],
};

const PARENT: Record<BoneName, BoneName | null> = {
  root: null,
  pelvis: 'root',
  spine: 'pelvis',
  chest: 'spine',
  head: 'chest',
  lance: 'chest',
  coil: 'lance',
  vaneL: 'chest',
  vaneR: 'chest',
  hipL: 'pelvis',
  kneeL: 'hipL',
  footL: 'kneeL',
  hipR: 'pelvis',
  kneeR: 'hipR',
  footR: 'kneeR',
};

export function buildDart(version: string): BuiltModel {
  const profile = PROFILES[version];
  if (!profile) throw new Error(`Unknown dart version ${version}`);
  const { bones, index } = makeSkeleton(BONE_NAMES, PARENT, WORLD);
  const lod0Parts = meshParts(profile, 0);
  const lod1Parts = meshParts(profile, 1);
  const materials = makeUnitMaterials({
    hullDark: profile.hullDark,
    hullHex: profile.hullHex,
    hullAccent: '#74dfd2',
    metalness: profile.metalness,
    roughness: profile.roughness,
    glassRough: profile.glassRough,
    glow: profile.glow,
    glassPattern: 'prism',
  });
  const attachments: AttachmentMap = {
    muzzle: [0.02, 0.44, profile.lanceTipZ],
    carry: [0, 0.46, -0.04],
    selection_ring: [0, 0.03, 0],
  };
  return assembleSkinnedUnit({
    id: 'dart',
    version,
    bones,
    index,
    lod0Parts,
    lod1Parts,
    materials,
    clips: buildClips(profile),
    attachments,
  });
}

function meshParts(profile: DartProfile, lod: 0 | 1): Chunk[] {
  const parts: Chunk[] = [];
  limb(parts, -1, profile, lod);
  limb(parts, 1, profile, lod);
  chassis(parts, profile, lod);
  lance(parts, profile, lod);
  vanes(parts, profile, lod);
  return parts;
}

function limb(parts: Chunk[], side: -1 | 1, profile: DartProfile, lod: 0 | 1): void {
  const hip: BoneName = side < 0 ? 'hipL' : 'hipR';
  const knee: BoneName = side < 0 ? 'kneeL' : 'kneeR';
  const foot: BoneName = side < 0 ? 'footL' : 'footR';
  const x = side * 0.125;
  const seg = lod === 0 ? 8 : 5;
  if (!profile.sculpted) {
    if (lod === 0) {
      parts.push({ geo: along([x, 0.35, -0.02], [x, 0.22, -0.11], 0.044, seg), bone: hip, bone2: knee, weight: 0.72, team: false });
      parts.push({ geo: along([x, 0.22, -0.11], [x, 0.04, 0.02], 0.034, seg), bone: knee, bone2: foot, weight: 0.78, team: false });
      parts.push({ geo: sph(0.052, 8, 6, x, 0.22, -0.11), bone: knee, team: false });
      parts.push({ geo: cyl(0.046, 0.046, 0.04, 8, x, 0.35, -0.02, 0, 0, Math.PI / 2), bone: hip, team: false });
      parts.push({ geo: box(0.08, 0.036, 0.17, x, 0.02, 0.04), bone: foot, team: false });
      parts.push({ geo: cone(0.03, 0.09, 5, x, 0.025, 0.15, Math.PI / 2, 0, 0), bone: foot, team: true });
    } else {
      parts.push({ geo: cyl(0.038, 0.044, 0.19, 6, x, 0.28, -0.06, -0.58, 0, 0), bone: hip, team: false });
      parts.push({ geo: cyl(0.032, 0.036, 0.21, 6, x, 0.12, -0.04, 0.62, 0, 0), bone: knee, team: false });
      parts.push({ geo: sph(0.045, 6, 5, x, 0.22, -0.11), bone: knee, team: false });
      parts.push({ geo: box(0.075, 0.035, 0.16, x, 0.02, 0.04), bone: foot, team: false });
      parts.push({ geo: cone(0.028, 0.08, 5, x, 0.025, 0.15, Math.PI / 2, 0, 0), bone: foot, team: true });
    }
    return;
  }
  // Sculpted digitigrade raptor legs with armored knee fairing and forked talon toes
  if (lod === 0) {
    parts.push({ geo: along([x, 0.35, -0.02], [x, 0.22, -0.11], 0.038, seg), bone: hip, bone2: knee, weight: 0.72, team: false });
    parts.push({ geo: taperBox(0.056, 0.072, 0.07, 0.088, 0.15, x * 1.03, 0.285, -0.065, -0.62, 0, 0), bone: hip, bone2: knee, weight: 0.72, team: false });
    parts.push({ geo: along([x, 0.22, -0.11], [x, 0.04, 0.02], 0.028, seg), bone: knee, bone2: foot, weight: 0.78, team: false });
    parts.push({ geo: taperBox(0.048, 0.054, 0.032, 0.038, 0.19, x, 0.135, -0.045, 0.64, 0, 0), bone: knee, bone2: foot, weight: 0.8, team: false });
    parts.push({ geo: taperBox(0.064, 0.064, 0.046, 0.046, 0.07, x, 0.225, -0.125, -0.25, 0, 0), bone: knee, team: false });
    parts.push({ geo: cyl(0.042, 0.042, 0.046, 8, x, 0.35, -0.02, 0, 0, Math.PI / 2), bone: hip, team: false });
    parts.push({ geo: taperBox(0.054, 0.028, 0.072, 0.034, 0.12, x, 0.018, 0.02), bone: foot, team: false });
    parts.push({ geo: taperBox(0.02, 0.018, 0.032, 0.028, 0.09, x - side * 0.022, 0.015, 0.095, 0, -side * 0.22, 0), bone: foot, team: false });
    parts.push({ geo: taperBox(0.018, 0.018, 0.03, 0.026, 0.095, x + side * 0.022, 0.015, 0.095, 0, side * 0.22, 0), bone: foot, team: false });
    parts.push({ geo: taperBox(0.014, 0.016, 0.024, 0.022, 0.06, x, 0.024, 0.07), bone: foot, team: true });
    parts.push({ geo: taperBox(0.022, 0.022, 0.03, 0.028, 0.06, x, 0.016, -0.045), bone: foot, team: false });
    if (profile.tier >= 2) {
      parts.push({ geo: cyl(0.026, 0.03, 0.036, 7, x, 0.042, 0.015, 0, 0, Math.PI / 2), bone: foot, team: false });
    }
  } else {
    const gapPad = profile.tier >= 3 ? 0.025 : 0;
    if (profile.tier >= 4) {
      parts.push({ geo: along([x, 0.35, -0.02], [x, 0.22, -0.11], 0.036, 6), bone: hip, team: false });
      parts.push({ geo: along([x, 0.22, -0.11], [x, 0.03, 0.02], 0.028, 6), bone: knee, team: false });
      parts.push({ geo: cyl(0.034, 0.034, 0.055, 5, x * 0.82, 0.35, -0.02, 0, 0, Math.PI / 2), bone: hip, team: false });
    } else {
      parts.push({ geo: cyl(0.034, 0.044, 0.18 + gapPad, 6, x, 0.28, -0.065, -0.58, 0, 0), bone: hip, team: false });
      parts.push({ geo: cyl(0.026, 0.034, 0.2 + gapPad, 6, x, 0.125, -0.045, 0.62, 0, 0), bone: knee, team: false });
    }
    if (profile.tier >= 2) {
      parts.push({ geo: taperBox(0.056, 0.052, 0.044, 0.04, 0.06, x, 0.222, -0.12, -0.2, 0, 0), bone: knee, team: false });
    }
    if (profile.tier >= 3) {
      parts.push({ geo: cyl(0.028, 0.03, 0.04, 6, x, 0.04, 0.015, 0, 0, Math.PI / 2), bone: foot, team: false });
    }
    parts.push({ geo: taperBox(0.062, 0.026, 0.072, 0.034, 0.16, x, 0.018, 0.045), bone: foot, team: false });
    parts.push({ geo: taperBox(0.018, 0.018, 0.028, 0.022, 0.06, x, 0.022, 0.095), bone: foot, team: true });
  }
}

function chassis(parts: Chunk[], profile: DartProfile, lod: 0 | 1): void {
  const seg = lod === 0 ? 10 : 5;
  if (!profile.sculpted) {
    parts.push({ geo: box(0.22, 0.09, 0.2, 0, 0.36, -0.02), bone: 'pelvis', team: false });
    parts.push({ geo: box(0.16, 0.11, 0.22, 0, 0.42, 0.06, 0.25, 0, 0), bone: 'spine', team: false });
    parts.push({ geo: box(0.24, 0.14, 0.28, 0, 0.48, 0.16, 0.14, 0, 0), bone: 'chest', team: false });
    parts.push({ geo: cyl(0.065, 0.085, 0.26, seg, 0, 0.49, 0.12, Math.PI / 2 - 0.12, 0, 0), bone: 'chest', team: true });
    if (lod === 0) {
      parts.push({ geo: sph(0.08, 12, 8, 0, 0.48, 0.02, 1, 0.85, 1.3), bone: 'chest', team: true });
      parts.push({ geo: along([-0.08, 0.51, -0.04], [-0.08, 0.55, 0.22], 0.014, 6), bone: 'chest', team: true });
      parts.push({ geo: along([0.08, 0.51, -0.04], [0.08, 0.55, 0.22], 0.014, 6), bone: 'chest', team: true });
    }
    parts.push({ geo: box(0.13, 0.08, 0.18, 0, 0.55, 0.28, 0.12, 0, 0), bone: 'head', team: false });
    parts.push({ geo: box(0.11, 0.032, 0.05, 0, 0.55, 0.36), bone: 'head', team: true });
    if (lod === 0) {
      parts.push({ geo: sph(0.05, 10, 8, 0, 0.55, 0.32, 1.1, 0.65, 1.4), bone: 'head', team: true });
      parts.push({ geo: torus(profile.hullDark ? 0.055 : 0.05, 0.01, 6, 12, 0, 0.54, 0.24, 0, Math.PI / 2, 0), bone: 'head', team: false });
    }
    return;
  }
  // Aerodynamic arrow carapace + dorsal condenser ridge + streamlined sensor cowl
  parts.push({ geo: taperBox(0.2, 0.085, 0.14, 0.065, 0.21, 0, 0.36, -0.02), bone: 'pelvis', team: false });
  parts.push({ geo: taperBox(0.17, 0.105, 0.12, 0.075, 0.22, 0, 0.415, 0.06, 0.22, 0, 0), bone: 'spine', team: false });
  parts.push({ geo: taperBox(0.19, 0.125, 0.25, 0.115, 0.3, 0, 0.475, 0.14, 0.12, 0, 0), bone: 'chest', team: false });
  parts.push({ geo: cyl(0.034, 0.058, 0.26, seg, 0, 0.525, 0.08, Math.PI / 2 - 0.12, 0, 0), bone: 'chest', team: true });
  parts.push({ geo: taperBox(0.048, 0.038, 0.115, 0.072, 0.21, 0, 0.548, 0.28, 0.14, 0, 0), bone: 'head', team: false });
  if (profile.tier >= 4) {
    // Hooded raptor canopy brow enclosing recessed forward optic slit
    parts.push({ geo: taperBox(0.044, 0.015, 0.102, 0.022, 0.14, 0, 0.566, 0.305, 0.18, 0, 0), bone: 'head', team: false });
    parts.push({ geo: taperBox(0.038, 0.018, 0.074, 0.022, 0.06, 0, 0.538, 0.352, 0.14, 0, 0), bone: 'head', team: true });
    parts.push({ geo: taperBox(0.022, 0.03, 0.034, 0.046, 0.15, -0.052, 0.542, 0.26, 0.14, -0.18, 0), bone: 'head', team: false });
    parts.push({ geo: taperBox(0.022, 0.03, 0.034, 0.046, 0.15, 0.052, 0.542, 0.26, 0.14, 0.18, 0), bone: 'head', team: false });
  } else if (profile.tier >= 3) {
    // Sleek canted canopy optics with tapered side cheek cowls
    parts.push({ geo: taperBox(0.036, 0.02, 0.078, 0.026, 0.08, 0, 0.538, 0.352, 0.28, 0, 0), bone: 'head', team: true });
    parts.push({ geo: taperBox(0.022, 0.03, 0.034, 0.046, 0.15, -0.052, 0.542, 0.26, 0.14, -0.18, 0), bone: 'head', team: false });
    parts.push({ geo: taperBox(0.022, 0.03, 0.034, 0.046, 0.15, 0.052, 0.542, 0.26, 0.14, 0.18, 0), bone: 'head', team: false });
  } else {
    parts.push({ geo: taperBox(0.042, 0.018, 0.084, 0.022, 0.075, 0, 0.542, 0.355, 0.14, 0, 0), bone: 'head', team: true });
  }
  if (lod === 0) {
    // Intake shoulder cowls & rear stabilizer thruster
    parts.push({ geo: taperBox(0.058, 0.074, 0.042, 0.058, 0.22, -0.118, 0.48, 0.14, 0.1, -0.14, 0), bone: 'chest', team: false });
    parts.push({ geo: taperBox(0.058, 0.074, 0.042, 0.058, 0.22, 0.118, 0.48, 0.14, 0.1, 0.14, 0), bone: 'chest', team: false });
    parts.push({ geo: taperBox(0.024, 0.016, 0.024, 0.016, 0.2, -0.095, 0.532, 0.14, 0.1, -0.1, 0), bone: 'chest', team: true });
    parts.push({ geo: taperBox(0.024, 0.016, 0.024, 0.016, 0.2, 0.095, 0.532, 0.14, 0.1, 0.1, 0), bone: 'chest', team: true });
    if (profile.tier >= 4) {
      parts.push({ geo: taperBox(0.076, 0.06, 0.048, 0.04, 0.11, 0, 0.46, -0.06, -0.14, 0, 0), bone: 'chest', team: false });
      parts.push({ geo: cyl(0.022, 0.022, 0.024, 8, 0, 0.456, -0.104, Math.PI / 2 - 0.14, 0, 0), bone: 'chest', team: true });
      parts.push({ geo: taperBox(0.054, 0.042, 0.076, 0.056, 0.2, 0, 0.405, 0.14, 0.16, 0, 0), bone: 'chest', team: false });
      parts.push({ geo: taperBox(0.018, 0.03, 0.012, 0.018, 0.09, -0.034, 0.525, -0.06, 0.08, -0.14, 0), bone: 'chest', team: false });
      parts.push({ geo: taperBox(0.018, 0.03, 0.012, 0.018, 0.09, 0.034, 0.525, -0.06, 0.08, 0.14, 0), bone: 'chest', team: false });
    } else {
      parts.push({ geo: cone(0.038, 0.12, 8, 0, 0.46, -0.08, -Math.PI / 2 - 0.15, 0, 0), bone: 'chest', team: false });
      parts.push({ geo: sph(0.028, 8, 6, 0, 0.45, -0.12), bone: 'chest', team: true });
      if (profile.tier >= 3) {
        // Ventral sternum keel + twin dorsal thruster petals
        parts.push({ geo: taperBox(0.054, 0.042, 0.076, 0.056, 0.2, 0, 0.405, 0.14, 0.16, 0, 0), bone: 'chest', team: false });
        parts.push({ geo: taperBox(0.024, 0.012, 0.032, 0.018, 0.09, -0.036, 0.478, -0.08, -0.22, -0.18, 0), bone: 'chest', team: false });
        parts.push({ geo: taperBox(0.024, 0.012, 0.032, 0.018, 0.09, 0.036, 0.478, -0.08, -0.22, 0.18, 0), bone: 'chest', team: false });
      }
    }
  }
}

function lance(parts: Chunk[], profile: DartProfile, lod: 0 | 1): void {
  const seg = lod === 0 ? 12 : 7;
  const x = 0.02;
  const y = 0.44;
  if (!profile.sculpted) {
    parts.push({ geo: box(0.1, 0.09, 0.28, x, y, 0.24), bone: 'lance', team: false });
    parts.push({ geo: cyl(0.032, 0.052, profile.lanceLen, seg, x, y, 0.24 + profile.lanceLen * 0.45, Math.PI / 2, 0, 0), bone: 'lance', team: true });
    parts.push({ geo: cone(0.044, 0.22, lod === 0 ? 10 : 6, x, y, profile.lanceTipZ - 0.08, Math.PI / 2, 0, 0), bone: 'coil', team: true });
    if (lod === 0) {
      for (const zOff of [0.42, 0.58, 0.7]) {
        parts.push({ geo: torus(0.054, 0.01, 8, 14, x, y, zOff, 0, 0, 0), bone: zOff > 0.5 ? 'coil' : 'lance', team: false });
      }
      parts.push({ geo: box(0.022, 0.12, 0.44, x, y + 0.02, 0.44), bone: 'lance', team: false });
      parts.push({ geo: sph(0.035, 10, 8, x, y, profile.lanceTipZ - 0.02), bone: 'coil', team: true });
    } else {
      parts.push({ geo: torus(0.052, 0.01, 5, 8, x, y, 0.56, 0, 0, 0), bone: 'coil', team: false });
      parts.push({ geo: sph(0.032, 6, 5, x, y, profile.lanceTipZ - 0.02), bone: 'coil', team: true });
    }
    return;
  }
  // Tapered electromagnetic breech + streamlined barrel + razor muzzle spike (no blunt bulge)
  parts.push({ geo: taperBox(0.072, 0.07, 0.1, 0.092, 0.28, x, y, 0.24), bone: 'lance', team: false });
  if (profile.tier < 2) {
    parts.push({ geo: cyl(0.025, 0.046, profile.lanceLen * 0.74, seg, x, y, 0.25 + profile.lanceLen * 0.36, Math.PI / 2, 0, 0), bone: 'lance', team: true });
    parts.push({ geo: cone(0.026, 0.22, lod === 0 ? 10 : 6, x, y, profile.lanceTipZ - 0.09, Math.PI / 2, 0, 0), bone: 'coil', team: true });
    if (lod === 0) {
      for (const [zOff, r] of [
        [0.42, 0.046],
        [0.54, 0.041],
        [0.64, 0.035],
      ] as const) {
        parts.push({ geo: torus(r, 0.0085, 8, 14, x, y, zOff, 0, 0, 0), bone: zOff > 0.5 ? 'coil' : 'lance', team: false });
      }
      parts.push({ geo: taperBox(0.013, 0.015, 0.018, 0.02, 0.34, x - 0.026, y + 0.054, 0.44), bone: 'lance', team: false });
      parts.push({ geo: taperBox(0.013, 0.015, 0.018, 0.02, 0.34, x + 0.026, y + 0.054, 0.44), bone: 'lance', team: false });
      parts.push({ geo: taperBox(0.014, 0.032, 0.022, 0.048, 0.32, x, y - 0.046, 0.42), bone: 'lance', team: false });
    } else {
      parts.push({ geo: torus(0.042, 0.009, 5, 8, x, y, 0.54, 0, 0, 0), bone: 'coil', team: false });
    }
    return;
  }
  const muzzleBaseZ = profile.lanceTipZ - 0.21;
  const barrelLen = muzzleBaseZ - 0.35;
  parts.push({ geo: cyl(0.029, 0.047, barrelLen, seg, x, y, 0.35 + barrelLen * 0.5, Math.PI / 2, 0, 0), bone: 'lance', team: true });
  parts.push({ geo: cone(0.029, 0.22, lod === 0 ? 10 : 6, x, y, muzzleBaseZ + 0.11, Math.PI / 2, 0, 0), bone: 'coil', team: true });
  if (lod === 0) {
    for (const [zOff, r] of [
      [0.42, 0.048],
      [0.53, 0.041],
      [muzzleBaseZ, 0.034],
    ] as const) {
      parts.push({ geo: torus(r, 0.0085, 8, 14, x, y, zOff, 0, 0, 0), bone: zOff > 0.5 ? 'coil' : 'lance', team: false });
    }
    // Anchored lateral breech rails spanning smoothly to mid-coil, plus under-barrel fin
    parts.push({ geo: taperBox(0.012, 0.018, 0.016, 0.024, 0.2, x - 0.044, y + 0.022, 0.44), bone: 'lance', team: false });
    parts.push({ geo: taperBox(0.012, 0.018, 0.016, 0.024, 0.2, x + 0.044, y + 0.022, 0.44), bone: 'lance', team: false });
    parts.push({ geo: taperBox(0.022, 0.014, 0.032, 0.02, 0.2, x, y + 0.052, 0.3), bone: 'lance', team: false });
    parts.push({ geo: taperBox(0.014, 0.03, 0.022, 0.046, 0.26, x, y - 0.046, 0.39), bone: 'lance', team: false });
  } else {
    parts.push({ geo: torus(0.04, 0.009, 5, 8, x, y, 0.54, 0, 0, 0), bone: 'coil', team: false });
  }
}

function vanes(parts: Chunk[], profile: DartProfile, lod: 0 | 1): void {
  for (const side of [-1, 1] as const) {
    const bone: BoneName = side < 0 ? 'vaneL' : 'vaneR';
    if (!profile.sculpted) {
      const x = side * profile.vaneSpan * 0.65;
      const z = profile.vaneSweep * 0.5;
      parts.push({
        geo: box(profile.vaneSpan, 0.025, 0.2, x, 0.51, z, 0.08, -side * 0.48, -side * 0.2),
        bone,
        team: false,
      });
      parts.push({
        geo: box(profile.vaneSpan * 0.85, 0.018, 0.08, x * 1.05, 0.515, z - 0.06, 0.08, -side * 0.48, -side * 0.2),
        bone,
        team: true,
      });
      if (lod === 0) {
        parts.push({ geo: sph(0.036, 8, 6, side * 0.14, 0.51, 0.02), bone, team: false });
      }
      continue;
    }
    const rootX = side * (0.14 + profile.vaneSpan * 0.45);
    parts.push({
      geo: sweptBlade(side, 0.23, 0.082, profile.vaneSpan, 0.026, profile.vaneSweep, profile.vaneLift, rootX, 0.51, 0.01),
      bone,
      team: false,
    });
    const stripZ = profile.tier >= 2 ? (profile.tier >= 4 ? 0.074 : 0.078) : -0.065;
    const stripRoot = profile.tier >= 2 ? (profile.tier >= 4 ? 0.074 : 0.064) : 0.055;
    const stripTip = profile.tier >= 2 ? (profile.tier >= 4 ? 0.042 : 0.036) : 0.036;
    const stripSweep = profile.tier >= 2 ? profile.vaneSweep - 0.05 : profile.vaneSweep * 1.02;
    const stripThick = profile.tier >= 2 ? 0.029 : 0.018;
    parts.push({
      geo: sweptBlade(
        side,
        stripRoot,
        stripTip,
        profile.vaneSpan * (profile.tier >= 2 ? 0.99 : 0.94),
        stripThick,
        stripSweep,
        profile.vaneLift,
        profile.tier >= 2 ? rootX : rootX + side * 0.008,
        profile.tier >= 2 ? 0.511 : 0.518,
        stripZ,
      ),
      bone,
      team: true,
    });
    if (lod === 0) {
      if (profile.tier >= 2) {
        parts.push({
          geo: taperBox(0.046, 0.044, 0.064, 0.054, 0.17, side * 0.135, 0.51, 0.02, 0.06, -side * 0.16, 0),
          bone,
          team: false,
        });
      } else {
        parts.push({ geo: cyl(0.028, 0.028, 0.05, 8, side * 0.135, 0.51, 0.02, 0, 0, Math.PI / 2), bone, team: false });
      }
    }
  }
}

function buildClips(profile: DartProfile): THREE.AnimationClip[] {
  return [
    clipIdle(profile),
    clipWalk('walk', 0.64, profile.stride, profile.bob, profile.stanceRoll, profile.tier >= 3),
    clipWalk('run', 0.42, profile.stride * 1.28, profile.bob * 1.6, profile.stanceRoll * 1.3, profile.tier >= 3),
    clipAttack(profile),
    clipGather(),
    clipBuild(),
    clipWork(),
    ...buildDeathClips(profile),
  ];
}

function clipIdle(profile: DartProfile): THREE.AnimationClip {
  const times = frames(2);
  const n = times.length;
  const chest: Array<[number, number, number]> = [];
  const head: Array<[number, number, number]> = [];
  const vaneL: Array<[number, number, number]> = [];
  const vaneR: Array<[number, number, number]> = [];
  const pelvis: number[] = [];
  const coil: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const s = Math.sin(t * Math.PI * 2);
    chest.push([s * 0.04, 0, 0]);
    head.push([0, s * 0.12, 0]);
    vaneL.push([0, 0, s * 0.06]);
    vaneR.push([0, 0, -s * 0.06]);
    pelvis.push(0, WORLD.pelvis[1] + s * profile.bob * 0.5, -0.02);
    const c = 1 + s * 0.07;
    coil.push(c, c, c);
  }
  return new THREE.AnimationClip('idle', 2, [
    quatTrack('chest', times, chest),
    quatTrack('head', times, head),
    quatTrack('vaneL', times, vaneL),
    quatTrack('vaneR', times, vaneR),
    posTrack('pelvis', times, pelvis),
    scaleTrack('coil', times, coil),
  ]);
}

function clipWalk(name: string, duration: number, _stride: number, bob: number, roll: number, levelHead: boolean): THREE.AnimationClip {
  const isRun = name === 'run';
  const times = frames(duration);
  const n = times.length;
  const hipL: Array<[number, number, number]> = [];
  const hipR: Array<[number, number, number]> = [];
  const kneeL: Array<[number, number, number]> = [];
  const kneeR: Array<[number, number, number]> = [];
  const footL: Array<[number, number, number]> = [];
  const footR: Array<[number, number, number]> = [];
  const chest: Array<[number, number, number]> = [];
  const head: Array<[number, number, number]> = [];
  const lance: Array<[number, number, number]> = [];
  const vaneL: Array<[number, number, number]> = [];
  const vaneR: Array<[number, number, number]> = [];
  const pelvis: number[] = [];
  const gait = {
    stanceFrac: isRun ? 0.40 : 0.46,
    halfStride: isRun ? 0.25 : 0.22,
    centerZ: 0.01,
    restY: WORLD.footL[1],
    lift: isRun ? 0.135 : 0.115,
    heelStrikePitch: -0.16,
    toeOffPitch: 0.30,
  };
  const hipOffsetY = WORLD.hipL[1] - WORLD.pelvis[1];
  const hipOffsetZ = WORLD.hipL[2] - WORLD.pelvis[2];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const l = sampleFootCycle(t, gait);
    const r = sampleFootCycle(t + 0.5, gait);
    const pelvisZ = WORLD.pelvis[2];
    const hipZ = pelvisZ + hipOffsetZ;
    const pendulum = 0.5 - 0.5 * Math.cos(t * Math.PI * 4);
    let desiredHipY = WORLD.hipL[1] - 0.02 + pendulum * (bob * 1.15);
    const maxReachL = maxHipYForReach(WORLD.hipL, WORLD.kneeL, WORLD.footL, hipZ, l.z, l.y, 0.992);
    const maxReachR = maxHipYForReach(WORLD.hipR, WORLD.kneeR, WORLD.footR, hipZ, r.z, r.y, 0.992);
    if (l.stance) desiredHipY = Math.min(desiredHipY, maxReachL);
    if (r.stance) desiredHipY = Math.min(desiredHipY, maxReachR);
    desiredHipY = Math.min(desiredHipY, maxReachL, maxReachR);
    const pelvisY = desiredHipY - hipOffsetY;
    const pelvisX = Math.sin(t * Math.PI * 2) * (isRun ? 0.014 : 0.011);

    // Digitigrade reverse knee bends toward -Z (bendSign = +1).
    const ikL = solveSagittalLegIK(WORLD.hipL, WORLD.kneeL, WORLD.footL, desiredHipY, hipZ, l.y, l.z, 1, l.pitch);
    const ikR = solveSagittalLegIK(WORLD.hipR, WORLD.kneeR, WORLD.footR, desiredHipY, hipZ, r.y, r.z, 1, r.pitch);
    hipL.push([ikL.hipRx, 0, 0]);
    kneeL.push([ikL.kneeRx, 0, 0]);
    footL.push([ikL.footRx, 0, 0]);
    hipR.push([ikR.hipRx, 0, 0]);
    kneeR.push([ikR.kneeRx, 0, 0]);
    footR.push([ikR.footRx, 0, 0]);

    const bounce = Math.abs(Math.sin(t * Math.PI * 2));
    const sway = Math.sin(t * Math.PI * 2);
    chest.push([(isRun ? 0.16 : 0.11) + bounce * 0.04, sway * 0.11, sway * roll * 0.35]);
    head.push([(isRun ? -0.14 : -0.09) - bounce * 0.035, -sway * 0.09, 0]);
    lance.push([-0.06, -sway * 0.08, 0]);
    vaneL.push([0, 0, bounce * roll * 0.85]);
    vaneR.push([0, 0, -bounce * roll * 0.85]);
    pelvis.push(pelvisX, pelvisY, pelvisZ);
  }
  const tracks: THREE.KeyframeTrack[] = [
    quatTrack('hipL', times, hipL),
    quatTrack('hipR', times, hipR),
    quatTrack('kneeL', times, kneeL),
    quatTrack('kneeR', times, kneeR),
    quatTrack('footL', times, footL),
    quatTrack('footR', times, footR),
    quatTrack('chest', times, chest),
    quatTrack('lance', times, lance),
    quatTrack('vaneL', times, vaneL),
    quatTrack('vaneR', times, vaneR),
    posTrack('pelvis', times, pelvis),
  ];
  if (levelHead) tracks.push(quatTrack('head', times, head));
  return new THREE.AnimationClip(name, duration, tracks);
}

function clipAttack(profile: DartProfile): THREE.AnimationClip {
  const times = frames(0.72);
  const n = times.length;
  const chest: Array<[number, number, number]> = [];
  const lancePos: number[] = [];
  const vaneL: Array<[number, number, number]> = [];
  const vaneR: Array<[number, number, number]> = [];
  const coil: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const thrust = bell(t, 0.15, 0.55);
    const flare = bell(t, 0.22, 0.72);
    const reach = profile.sculpted ? 0.075 : 0.14;
    const pitch = profile.sculpted ? 0.1 : 0.22;
    chest.push([thrust * pitch, 0, 0]);
    lancePos.push(
      WORLD.lance[0] - WORLD.chest[0],
      WORLD.lance[1] - WORLD.chest[1],
      WORLD.lance[2] - WORLD.chest[2] + thrust * reach - bell(t, 0.55, 0.9) * 0.05,
    );
    vaneL.push([0, flare * 0.22, flare * 0.18]);
    vaneR.push([0, -flare * 0.22, -flare * 0.18]);
    const c = 1 + flare * profile.coilPulse;
    coil.push(c, c, c);
  }
  return new THREE.AnimationClip('attack', 0.72, [
    quatTrack('chest', times, chest),
    posTrack('lance', times, lancePos),
    quatTrack('vaneL', times, vaneL),
    quatTrack('vaneR', times, vaneR),
    scaleTrack('coil', times, coil),
  ]);
}

function clipGather(): THREE.AnimationClip {
  const times = frames(2.4);
  const n = times.length;
  const head: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) head.push([Math.sin((i / (n - 1)) * Math.PI * 2) * 0.12, 0, 0]);
  return new THREE.AnimationClip('gather', 2.4, [quatTrack('head', times, head)]);
}

function clipBuild(): THREE.AnimationClip {
  const times = frames(1);
  const n = times.length;
  const chest: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) chest.push([Math.sin((i / (n - 1)) * Math.PI * 2) * 0.08, 0, 0]);
  return new THREE.AnimationClip('build', 1, [quatTrack('chest', times, chest)]);
}

function clipWork(): THREE.AnimationClip {
  const times = frames(1.4);
  const n = times.length;
  const vaneL: Array<[number, number, number]> = [];
  const vaneR: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) {
    const s = Math.sin((i / (n - 1)) * Math.PI * 2);
    vaneL.push([0, 0, s * 0.15]);
    vaneR.push([0, 0, -s * 0.15]);
  }
  return new THREE.AnimationClip('work', 1.4, [quatTrack('vaneL', times, vaneL), quatTrack('vaneR', times, vaneR)]);
}

function localOff(bone: BoneName, dx: number, dy: number, dz: number): [number, number, number] {
  const p = PARENT[bone];
  const w = WORLD[bone];
  const pw = p ? WORLD[p] : [0, 0, 0];
  return [w[0] - pw[0] + dx, w[1] - pw[1] + dy, w[2] - pw[2] + dz];
}

function buildDeathClips(profile: DartProfile): THREE.AnimationClip[] {
  const dur = 1.25;
  const times = frames(dur);
  const n = times.length;
  const explodeAt = DEATH_EXPLODE_AT.dart;

  // 1. death — Skidding forward nose-dive
  const diveClip = (() => {
    const pelvisPos: number[] = [];
    const pelvisRot: Array<[number, number, number]> = [];
    const chest: Array<[number, number, number]> = [];
    const hipL: Array<[number, number, number]> = [];
    const hipR: Array<[number, number, number]> = [];
    const kneeL: Array<[number, number, number]> = [];
    const kneeR: Array<[number, number, number]> = [];
    const vaneL: Array<[number, number, number]> = [];
    const vaneR: Array<[number, number, number]> = [];
    for (let i = 0; i < n; i++) {
      const t = times[i];
      const f = impactFall(t, 0.06, 0.56, 0.08);
      pelvisPos.push(0, WORLD.pelvis[1] - f * 0.16, -0.02 + f * 0.14);
      pelvisRot.push([f * 0.08, f * 0.12, f * 0.12]);
      chest.push([f * 0.10, f * 0.10, f * 0.08]);
      hipL.push([f * 0.62, 0, f * 0.22]);
      hipR.push([f * 0.48, 0, -f * 0.2]);
      kneeL.push([-f * 0.72, 0, 0]);
      kneeR.push([-f * 0.62, 0, 0]);
      vaneL.push([0, 0, f * 0.28]);
      vaneR.push([0, 0, -f * 0.28]);
    }
    const tracks = [
      posTrack('pelvis', times, pelvisPos),
      quatTrack('pelvis', times, pelvisRot),
      quatTrack('chest', times, chest),
      quatTrack('hipL', times, hipL),
      quatTrack('hipR', times, hipR),
      quatTrack('kneeL', times, kneeL),
      quatTrack('kneeR', times, kneeR),
    ];
    if (profile.sculpted) tracks.push(quatTrack('vaneL', times, vaneL), quatTrack('vaneR', times, vaneR));
    return new THREE.AnimationClip('death', dur, tracks);
  })();

  // 2. death_2 — Lateral flank roll
  const sideClip = (() => {
    const pelvisPos: number[] = [];
    const pelvisRot: Array<[number, number, number]> = [];
    const chest: Array<[number, number, number]> = [];
    const hipL: Array<[number, number, number]> = [];
    const hipR: Array<[number, number, number]> = [];
    const kneeL: Array<[number, number, number]> = [];
    const kneeR: Array<[number, number, number]> = [];
    const vaneL: Array<[number, number, number]> = [];
    const vaneR: Array<[number, number, number]> = [];
    for (let i = 0; i < n; i++) {
      const t = times[i];
      const f = impactFall(t, 0.06, 0.62, 0.09);
      pelvisPos.push(-f * 0.08, WORLD.pelvis[1] - f * 0.12, -0.02);
      pelvisRot.push([f * 0.04, -f * 0.25, -f * 1.15]);
      chest.push([-f * 0.04, f * 0.18, -f * 0.10]);
      hipL.push([-f * 0.48, 0, f * 0.18]);
      hipR.push([f * 0.32, 0, -f * 0.16]);
      kneeL.push([f * 0.60, 0, 0]);
      kneeR.push([-f * 0.42, 0, 0]);
      vaneL.push([0, 0, f * 0.95]);
      vaneR.push([0, 0, f * 0.45]);
    }
    return new THREE.AnimationClip('death_2', dur, [
      posTrack('pelvis', times, pelvisPos),
      quatTrack('pelvis', times, pelvisRot),
      quatTrack('chest', times, chest),
      quatTrack('hipL', times, hipL),
      quatTrack('hipR', times, hipR),
      quatTrack('kneeL', times, kneeL),
      quatTrack('kneeR', times, kneeR),
      quatTrack('vaneL', times, vaneL),
      quatTrack('vaneR', times, vaneR),
    ]);
  })();

  // 3. death_3 — Inverted turtle flip onto dorsal carapace
  const flipClip = (() => {
    const pelvisPos: number[] = [];
    const pelvisRot: Array<[number, number, number]> = [];
    const chest: Array<[number, number, number]> = [];
    const hipL: Array<[number, number, number]> = [];
    const hipR: Array<[number, number, number]> = [];
    const kneeL: Array<[number, number, number]> = [];
    const kneeR: Array<[number, number, number]> = [];
    const vaneL: Array<[number, number, number]> = [];
    const vaneR: Array<[number, number, number]> = [];
    for (let i = 0; i < n; i++) {
      const t = times[i];
      const f = impactFall(t, 0.04, 0.62, 0.1);
      const hop = bell(t, 0.04, 0.52);
      pelvisPos.push(0, WORLD.pelvis[1] - f * 0.10 + hop * 0.22, -0.02 - f * 0.14);
      pelvisRot.push([f * 0.08, f * 0.14, f * 2.95]);
      chest.push([f * 0.08, -f * 0.1, 0]);
      hipL.push([-f * 0.42, 0, -f * 0.22]);
      hipR.push([-f * 0.35, 0, f * 0.22]);
      kneeL.push([-f * 0.48, 0, 0]);
      kneeR.push([-f * 0.55, 0, 0]);
      vaneL.push([0, 0, f * 0.22]);
      vaneR.push([0, 0, -f * 0.22]);
    }
    return new THREE.AnimationClip('death_3', dur, [
      posTrack('pelvis', times, pelvisPos),
      quatTrack('pelvis', times, pelvisRot),
      quatTrack('chest', times, chest),
      quatTrack('hipL', times, hipL),
      quatTrack('hipR', times, hipR),
      quatTrack('kneeL', times, kneeL),
      quatTrack('kneeR', times, kneeR),
      quatTrack('vaneL', times, vaneL),
      quatTrack('vaneR', times, vaneR),
    ]);
  })();

  // 4. death_4 — Coil short-circuit & kneel-collapse
  const shortClip = (() => {
    const pelvisPos: number[] = [];
    const pelvisRot: Array<[number, number, number]> = [];
    const chest: Array<[number, number, number]> = [];
    const head: Array<[number, number, number]> = [];
    const coilScale: number[] = [];
    const hipL: Array<[number, number, number]> = [];
    const hipR: Array<[number, number, number]> = [];
    const kneeL: Array<[number, number, number]> = [];
    const kneeR: Array<[number, number, number]> = [];
    const vaneL: Array<[number, number, number]> = [];
    const vaneR: Array<[number, number, number]> = [];
    for (let i = 0; i < n; i++) {
      const t = times[i];
      const stutter = t < 0.38 ? Math.sin(t * 76) * (1 - t / 0.38) : 0;
      const f = impactFall(t, 0.26, 0.84, 0.06);
      pelvisPos.push(stutter * 0.016, WORLD.pelvis[1] - f * 0.10, -0.02);
      pelvisRot.push([f * 0.04, stutter * 0.12, f * -0.06]);
      chest.push([f * 0.06 + stutter * 0.08, -f * 0.14, 0]);
      head.push([f * 0.12 + stutter * 0.1, f * 0.22, 0]);
      hipL.push([-f * 0.25, 0, f * 0.55]);
      hipR.push([-f * 0.25, 0, -f * 0.55]);
      kneeL.push([f * 0.45, 0, 0]);
      kneeR.push([f * 0.45, 0, 0]);
      vaneL.push([0, 0, f * 0.45]);
      vaneR.push([0, 0, -f * 0.45]);
      const cs = t < 0.42 ? 0.55 + Math.abs(Math.sin(t * 48)) * 0.95 : Math.max(0.08, 1 - smooth(t, 0.42, 0.72) * 0.92);
      coilScale.push(cs, cs, cs);
    }
    return new THREE.AnimationClip('death_4', dur, [
      posTrack('pelvis', times, pelvisPos),
      quatTrack('pelvis', times, pelvisRot),
      quatTrack('chest', times, chest),
      quatTrack('head', times, head),
      scaleTrack('coil', times, coilScale),
      quatTrack('hipL', times, hipL),
      quatTrack('hipR', times, hipR),
      quatTrack('kneeL', times, kneeL),
      quatTrack('kneeR', times, kneeR),
      quatTrack('vaneL', times, vaneL),
      quatTrack('vaneR', times, vaneR),
    ]);
  })();

  // 5. death_explode — Rail-coil meltdown detonation
  const explodeClip = (() => {
    const pelvisPos: number[] = [];
    const pelvisRot: Array<[number, number, number]> = [];
    const chestPos: number[] = [];
    const coilScale: number[] = [];
    const lancePos: number[] = [];
    const lanceRot: Array<[number, number, number]> = [];
    const headPos: number[] = [];
    const headRot: Array<[number, number, number]> = [];
    const vaneLPos: number[] = [];
    const vaneLRot: Array<[number, number, number]> = [];
    const vaneRPos: number[] = [];
    const vaneRRot: Array<[number, number, number]> = [];
    const hipL: Array<[number, number, number]> = [];
    const hipR: Array<[number, number, number]> = [];
    const kneeL: Array<[number, number, number]> = [];
    const kneeR: Array<[number, number, number]> = [];
    for (let i = 0; i < n; i++) {
      const t = times[i];
      const pre = t < explodeAt;
      const vib = pre ? Math.sin(t * 92) * 0.022 * (t / explodeAt) : 0;
      const tau = Math.max(0, t - explodeAt);
      const drop = impactFall(t, explodeAt, explodeAt + 0.34, 0.08);
      pelvisPos.push(vib, WORLD.pelvis[1] - drop * 0.08, -0.02 - drop * 0.14);
      pelvisRot.push([-drop * 0.14, 0, vib * 1.4]);
      hipL.push([-drop * 0.42, 0, drop * 0.44]);
      hipR.push([-drop * 0.38, 0, -drop * 0.44]);
      kneeL.push([drop * 0.62, 0, 0]);
      kneeR.push([drop * 0.58, 0, 0]);
      chestPos.push(...localOff('chest', 0, -drop * 0.06, 0));

      const cs = pre ? 1 + (t / explodeAt) * 1.25 : Math.max(0.05, 1.8 - tau * 5.0);
      coilScale.push(cs, cs, cs);

      const lOff = ballisticOffset(tau, 0.12, 1.85, 0.92, 0.04);
      lancePos.push(...localOff('lance', lOff[0], lOff[1], lOff[2]));
      lanceRot.push([tau * 4.5, tau * 2.1, tau * 3.8]);

      const hOff = ballisticOffset(tau, -0.22, 2.05, 0.35, 0.06);
      headPos.push(...localOff('head', hOff[0], hOff[1], hOff[2]));
      headRot.push([tau * -5.4, tau * 3.6, tau * 4.1]);

      const vlOff = ballisticOffset(tau, -1.12, 1.65, -0.25, 0.06);
      vaneLPos.push(...localOff('vaneL', vlOff[0], vlOff[1], vlOff[2]));
      vaneLRot.push([tau * 3.6, tau * -4.2, pre ? (t / explodeAt) * 0.5 : tau * -6.0]);

      const vrOff = ballisticOffset(tau, 1.12, 1.7, -0.32, 0.06);
      vaneRPos.push(...localOff('vaneR', vrOff[0], vrOff[1], vrOff[2]));
      vaneRRot.push([tau * -3.8, tau * 4.4, pre ? -(t / explodeAt) * 0.5 : tau * 6.0]);
    }
    return new THREE.AnimationClip('death_explode', dur, [
      posTrack('pelvis', times, pelvisPos),
      quatTrack('pelvis', times, pelvisRot),
      posTrack('chest', times, chestPos),
      scaleTrack('coil', times, coilScale),
      posTrack('lance', times, lancePos),
      quatTrack('lance', times, lanceRot),
      posTrack('head', times, headPos),
      quatTrack('head', times, headRot),
      posTrack('vaneL', times, vaneLPos),
      quatTrack('vaneL', times, vaneLRot),
      posTrack('vaneR', times, vaneRPos),
      quatTrack('vaneR', times, vaneRRot),
      quatTrack('hipL', times, hipL),
      quatTrack('hipR', times, hipR),
      quatTrack('kneeL', times, kneeL),
      quatTrack('kneeR', times, kneeR),
    ]);
  })();

  return [diveClip, sideClip, flipClip, shortClip, explodeClip];
}
