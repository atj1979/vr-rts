import * as THREE from 'three';
import type { AttachmentMap } from '../../sim/defs.ts';
import {
  along,
  assembleSkinnedUnit,
  ballisticOffset,
  bell,
  box,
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
  taperBox,
  torus,
  type BuiltModel,
  type Chunk as KitChunk,
} from '../rigkit.ts';

interface RampartProfile {
  id: string;
  tier: number;
  hullDark: boolean;
  hullHex?: string;
  metalness?: number;
  roughness?: number;
  glassRough: number;
  glow: number;
  shoulderW: number;
  shieldW: number;
  shieldH: number;
  shieldAngle: number;
  stride: number;
  bob: number;
}

const PROFILES: Record<string, RampartProfile> = {
  v1: {
    id: 'v1',
    tier: 0,
    hullDark: true,
    glassRough: 0.12,
    glow: 1.0,
    shoulderW: 0.64,
    shieldW: 0.3,
    shieldH: 0.44,
    shieldAngle: 0.22,
    stride: 0.5,
    bob: 0.018,
  },
  v2: {
    id: 'v2',
    tier: 1,
    hullDark: true,
    hullHex: '#929ba6',
    metalness: 0.56,
    roughness: 0.36,
    glassRough: 0.1,
    glow: 1.32,
    shoulderW: 0.62,
    shieldW: 0.32,
    shieldH: 0.46,
    shieldAngle: 0.26,
    stride: 0.56,
    bob: 0.02,
  },
  v3: {
    id: 'v3',
    tier: 2,
    hullDark: true,
    hullHex: '#96a0ac',
    metalness: 0.54,
    roughness: 0.34,
    glassRough: 0.09,
    glow: 1.36,
    shoulderW: 0.62,
    shieldW: 0.32,
    shieldH: 0.46,
    shieldAngle: 0.28,
    stride: 0.58,
    bob: 0.022,
  },
  v4: {
    id: 'v4',
    tier: 3,
    hullDark: true,
    hullHex: '#9ba5b1',
    metalness: 0.52,
    roughness: 0.34,
    glassRough: 0.09,
    glow: 1.38,
    shoulderW: 0.62,
    shieldW: 0.325,
    shieldH: 0.465,
    shieldAngle: 0.29,
    stride: 0.58,
    bob: 0.022,
  },
  v5: {
    id: 'v5',
    tier: 4,
    hullDark: true,
    hullHex: '#9ea8b4',
    metalness: 0.52,
    roughness: 0.35,
    glassRough: 0.09,
    glow: 1.4,
    shoulderW: 0.62,
    shieldW: 0.325,
    shieldH: 0.465,
    shieldAngle: 0.29,
    stride: 0.58,
    bob: 0.022,
  },
};

export const RAMPART_VERSIONS: readonly string[] = Object.keys(PROFILES);

const BONE_NAMES = [
  'root',
  'pelvis',
  'chest',
  'head',
  'core',
  'shieldL',
  'shieldR',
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
  pelvis: [0, 0.34, 0],
  chest: [0, 0.54, 0.02],
  head: [0, 0.78, 0.08],
  core: [0, 0.54, 0.14],
  shieldL: [-0.28, 0.5, 0.18],
  shieldR: [0.28, 0.5, 0.18],
  hipL: [-0.22, 0.34, 0],
  kneeL: [-0.23, 0.18, 0.03],
  footL: [-0.23, 0.04, 0.05],
  hipR: [0.22, 0.34, 0],
  kneeR: [0.23, 0.18, 0.03],
  footR: [0.23, 0.04, 0.05],
};

const PARENT: Record<BoneName, BoneName | null> = {
  root: null,
  pelvis: 'root',
  chest: 'pelvis',
  head: 'chest',
  core: 'chest',
  shieldL: 'chest',
  shieldR: 'chest',
  hipL: 'pelvis',
  kneeL: 'hipL',
  footL: 'kneeL',
  hipR: 'pelvis',
  kneeR: 'hipR',
  footR: 'kneeR',
};

export function buildRampart(version: string): BuiltModel {
  const profile = PROFILES[version];
  if (!profile) throw new Error(`Unknown rampart version ${version}`);
  const { bones, index } = makeSkeleton(BONE_NAMES, PARENT, WORLD);
  const lod0Parts = meshParts(profile, 0);
  const lod1Parts = meshParts(profile, 1);
  const materials = makeUnitMaterials({
    hullDark: profile.hullDark,
    hullHex: profile.hullHex,
    hullAccent: '#d4a052',
    metalness: profile.metalness,
    roughness: profile.roughness,
    glassRough: profile.glassRough,
    glow: profile.glow,
    glassPattern: 'lattice',
  });
  const attachments: AttachmentMap = {
    muzzle: [0, 0.54, 0.62],
    carry: [0, 0.58, -0.06],
    selection_ring: [0, 0.03, 0],
  };
  return assembleSkinnedUnit({
    id: 'rampart',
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

function meshParts(profile: RampartProfile, lod: 0 | 1): Chunk[] {
  const parts: Chunk[] = [];
  leg(parts, -1, profile, lod);
  leg(parts, 1, profile, lod);
  hull(parts, profile, lod);
  shields(parts, profile, lod);
  return parts;
}

function leg(parts: Chunk[], side: -1 | 1, profile: RampartProfile, lod: 0 | 1): void {
  const hip: BoneName = side < 0 ? 'hipL' : 'hipR';
  const knee: BoneName = side < 0 ? 'kneeL' : 'kneeR';
  const foot: BoneName = side < 0 ? 'footL' : 'footR';
  const x = side * 0.225;
  if (profile.tier === 0) {
    const seg = lod === 0 ? 10 : 5;
    parts.push({ geo: cyl(0.08, 0.09, 0.18, seg, x, 0.26, 0.01), bone: hip, team: false });
    parts.push({ geo: cyl(0.07, 0.085, 0.16, seg, x, 0.11, 0.04), bone: knee, team: false });
    parts.push({ geo: box(0.18, 0.07, 0.25, x, 0.035, 0.05), bone: foot, team: false });
    parts.push({ geo: box(0.12, 0.03, 0.07, x, 0.045, 0.18), bone: foot, team: true });
    if (lod === 0) {
      parts.push({ geo: cyl(0.085, 0.085, 0.14, 8, x, 0.18, 0.03, 0, 0, Math.PI / 2), bone: knee, team: false });
      parts.push({ geo: cyl(0.09, 0.09, 0.06, 8, x, 0.34, 0, 0, 0, Math.PI / 2), bone: hip, team: false });
      parts.push({ geo: sph(0.075, 8, 6, x, 0.19, 0.08), bone: knee, team: false });
      parts.push({ geo: torus(0.082, 0.015, 6, 10, x, 0.27, 0.01, Math.PI / 2, 0, 0), bone: hip, team: false });
      parts.push({ geo: box(0.14, 0.14, 0.12, x, 0.2, 0.09), bone: knee, team: false });
    }
    return;
  }
  const seg = lod === 0 ? 12 : 5;
  parts.push({ geo: cyl(0.072, 0.086, 0.18, seg, x, 0.26, 0.01), bone: hip, team: false });
  parts.push({ geo: cyl(0.064, 0.078, 0.17, seg, x, 0.115, 0.04), bone: knee, team: false });
  parts.push({ geo: taperBox(0.15, 0.052, 0.18, 0.068, 0.18, x, 0.034, 0.025), bone: foot, team: false });
  parts.push({ geo: taperBox(0.07, 0.036, 0.11, 0.05, 0.11, x, 0.028, 0.125), bone: foot, team: false });
  parts.push({ geo: taperBox(0.038, 0.024, 0.064, 0.032, 0.07, x, 0.042, 0.11), bone: foot, team: true });
  if (lod === 0) {
    parts.push({ geo: cyl(0.078, 0.078, 0.13, 10, x, 0.18, 0.03, 0, 0, Math.PI / 2), bone: knee, team: false });
    parts.push({ geo: cyl(0.082, 0.082, 0.055, 10, x, 0.34, 0, 0, 0, Math.PI / 2), bone: hip, team: false });
    parts.push({ geo: torus(0.086, 0.014, 6, 12, x, 0.25, 0.01, Math.PI / 2, 0, 0), bone: hip, team: false });
    parts.push({ geo: along([x, 0.2, -0.05], [x, 0.07, -0.015], 0.022, 8), bone: knee, team: false });
    parts.push({ geo: taperBox(0.13, 0.12, 0.16, 0.14, 0.1, x, 0.195, 0.095, -0.18, 0, 0), bone: knee, team: false });
    parts.push({ geo: taperBox(0.042, 0.028, 0.056, 0.036, 0.09, x - side * 0.052, 0.022, 0.11, 0, -side * 0.28, 0), bone: foot, team: false });
    parts.push({ geo: taperBox(0.042, 0.028, 0.056, 0.036, 0.09, x + side * 0.052, 0.022, 0.11, 0, side * 0.28, 0), bone: foot, team: false });
  } else {
    parts.push({ geo: cyl(0.074, 0.074, 0.12, 6, x, 0.18, 0.03, 0, 0, Math.PI / 2), bone: knee, team: false });
    parts.push({ geo: taperBox(0.12, 0.1, 0.15, 0.12, 0.09, x, 0.19, 0.085, -0.15, 0, 0), bone: knee, team: false });
  }
}

function hull(parts: Chunk[], profile: RampartProfile, lod: 0 | 1): void {
  if (profile.tier === 0) {
    const seg = lod === 0 ? 12 : 6;
    parts.push({ geo: box(0.56, 0.14, 0.34, 0, 0.34, 0), bone: 'pelvis', team: false });
    parts.push({ geo: box(profile.shoulderW, 0.32, 0.44, 0, 0.56, 0), bone: 'chest', team: false });
    if (lod === 0) {
      parts.push({ geo: sph(0.28, 10, 7, 0, 0.62, -0.02, 1.15, 0.62, 0.9), bone: 'chest', team: false });
      parts.push({ geo: torus(0.2, 0.02, 6, 12, 0, 0.72, -0.01, Math.PI / 2, 0, 0), bone: 'chest', team: false });
    }
    for (const side of [-1, 1] as const) {
      parts.push({ geo: cyl(0.05, 0.065, 0.26, lod === 0 ? 10 : 5, side * 0.22, 0.78, -0.14, -0.22, 0, side * -0.1), bone: 'chest', team: false });
      parts.push({ geo: sph(0.045, lod === 0 ? 10 : 6, lod === 0 ? 8 : 5, side * 0.23, 0.89, -0.17), bone: 'chest', team: true });
      if (lod === 0) {
        parts.push({ geo: cyl(0.08, 0.1, 0.14, 10, side * 0.3, 0.64, 0.02, 0, 0, side * -0.4), bone: 'chest', team: false });
      }
    }
    parts.push({ geo: cyl(0.14, 0.15, 0.26, seg, 0, 0.54, 0.14, 0, 0, 0), bone: 'core', team: true });
    parts.push({ geo: sph(0.12, seg, 8, 0, 0.56, 0.22, 1.1, 1.0, 0.75), bone: 'core', team: true });
    if (lod === 0) {
      parts.push({ geo: torus(0.16, 0.018, 8, 16, 0, 0.54, 0.2, 0, 0, 0), bone: 'chest', team: false });
      parts.push({ geo: along([-0.24, 0.56, -0.06], [0.24, 0.56, -0.06], 0.04, 8), bone: 'chest', team: true });
    }
    parts.push({ geo: box(0.32, 0.13, 0.22, 0, 0.78, 0.08), bone: 'head', team: false });
    parts.push({ geo: box(0.24, 0.045, 0.05, 0, 0.78, 0.18), bone: 'head', team: true });
    return;
  }
  const seg = lod === 0 ? 12 : 6;
  // Faceted heavy pelvis & chamfered fortress torso
  parts.push({ geo: taperBox(0.5, 0.12, 0.44, 0.11, 0.32, 0, 0.34, 0), bone: 'pelvis', team: false });
  parts.push({ geo: taperBox(0.56, 0.28, 0.48, 0.26, 0.38, 0, 0.55, 0), bone: 'chest', team: false });
  if (lod === 0) {
    parts.push({ geo: taperBox(0.42, 0.09, 0.52, 0.12, 0.32, 0, 0.7, 0.01, 0.12, 0, 0), bone: 'chest', team: false });
  }
  // Chamfered rear reactor module with manifold bridges and twin heat-radiator louvers
  if (profile.tier >= 3) {
    parts.push({ geo: taperBox(0.46, 0.24, 0.36, 0.19, 0.16, 0, 0.54, -0.22), bone: 'chest', team: false });
    if (lod === 0 || profile.tier < 4) {
      parts.push({ geo: taperBox(0.32, 0.08, 0.26, 0.06, 0.1, 0, 0.66, -0.18, 0.22, 0, 0), bone: 'chest', team: false });
    }
    const ventZ = profile.tier >= 4 ? -0.278 : -0.285;
    for (const s of [-1, 1] as const) {
      parts.push({ geo: taperBox(0.055, 0.12, 0.048, 0.1, 0.036, s * 0.09, 0.54, ventZ), bone: 'chest', team: true });
      if (lod === 0) {
        parts.push({ geo: taperBox(0.075, 0.15, 0.062, 0.13, 0.05, s * 0.09, 0.54, -0.275), bone: 'chest', team: false });
        parts.push({ geo: along([s * 0.13, 0.61, -0.19], [s * 0.19, 0.72, -0.14], 0.036, 8), bone: 'chest', team: false });
        if (profile.tier >= 4) {
          parts.push({ geo: taperBox(0.076, 0.018, 0.068, 0.018, 0.02, s * 0.09, 0.57, -0.296), bone: 'chest', team: false });
          parts.push({ geo: taperBox(0.076, 0.018, 0.068, 0.018, 0.02, s * 0.09, 0.51, -0.296), bone: 'chest', team: false });
        }
      } else if (profile.tier < 4) {
        parts.push({ geo: taperBox(0.075, 0.15, 0.062, 0.13, 0.05, s * 0.09, 0.54, -0.275), bone: 'chest', team: false });
        parts.push({ geo: along([s * 0.13, 0.61, -0.19], [s * 0.19, 0.72, -0.14], 0.036, 5), bone: 'chest', team: false });
      }
    }
  } else {
    parts.push({ geo: taperBox(0.44, 0.24, 0.32, 0.2, 0.16, 0, 0.55, -0.22), bone: 'chest', team: false });
    parts.push({ geo: taperBox(0.22, 0.04, 0.18, 0.032, 0.04, 0, 0.57, -0.295), bone: 'chest', team: true });
  }
  for (const side of [-1, 1] as const) {
    if (profile.tier >= 2) {
      // Sculpted layered bastion pauldrons tapering outward & backward with thin recessed vent channels
      parts.push({ geo: taperBox(0.11, 0.14, 0.18, 0.2, 0.3, side * 0.3, 0.62, 0, 0.12, side * -0.14, side * -0.32), bone: 'chest', team: false });
      parts.push({ geo: taperBox(0.08, 0.055, 0.13, 0.08, 0.22, side * 0.31, 0.71, -0.02, 0.14, side * -0.12, side * -0.28), bone: 'chest', team: false });
      parts.push({ geo: taperBox(0.048, 0.016, 0.062, 0.016, 0.19, side * 0.305, 0.732, 0.01, 0.14, side * -0.12, side * -0.28), bone: 'chest', team: true });
    } else {
      parts.push({ geo: taperBox(0.17, 0.18, 0.19, 0.2, 0.28, side * 0.31, 0.62, 0, 0.1, side * -0.1, side * -0.25), bone: 'chest', team: false });
      parts.push({ geo: taperBox(0.11, 0.025, 0.12, 0.025, 0.22, side * 0.31, 0.72, 0.01, 0.1, side * -0.1, side * -0.25), bone: 'chest', team: true });
    }
    parts.push({ geo: cyl(0.045, 0.062, 0.25, seg, side * 0.19, 0.79, -0.15, -0.22, 0, side * -0.12), bone: 'chest', team: false });
    parts.push({ geo: cyl(0.036, 0.036, 0.03, seg, side * 0.205, 0.91, -0.18, -0.22, 0, side * -0.12), bone: 'chest', team: true });
    if (lod === 0) {
      parts.push({ geo: torus(0.054, 0.01, 6, 12, side * 0.19, 0.8, -0.15, Math.PI / 2 - 0.22, 0, side * -0.12), bone: 'chest', team: false });
      parts.push({ geo: sph(0.068, 8, 6, side * 0.27, 0.56, 0.02), bone: 'chest', team: false });
    }
  }
  // Caged furnace hearth core sunken cleanly inside armored chest cowl
  parts.push({ geo: cyl(0.105, 0.12, 0.19, seg, 0, 0.525, 0.125, 0, 0, 0), bone: 'core', team: true });
  if (lod === 0) {
    parts.push({ geo: sph(0.084, 10, 8, 0, 0.53, 0.185, 1.0, 0.84, 0.45), bone: 'core', team: true });
    if (profile.tier < 2) {
      parts.push({ geo: torus(0.145, 0.016, 6, 14, 0, 0.55, 0.22, 0, 0, 0), bone: 'chest', team: false });
    } else if (profile.tier === 2) {
      parts.push({ geo: torus(0.11, 0.014, 6, 12, 0, 0.54, 0.21, 0, 0, 0), bone: 'chest', team: false });
    } else {
      // Heavy chest hearth brow & neck turret ring framing core below upper deck
      parts.push({ geo: taperBox(0.24, 0.044, 0.28, 0.052, 0.08, 0, 0.625, 0.22, 0.24, 0, 0), bone: 'chest', team: false });
      parts.push({ geo: cyl(0.135, 0.15, 0.04, 10, 0, 0.72, 0.07), bone: 'chest', team: false });
    }
    parts.push({ geo: taperBox(0.28, 0.032, 0.26, 0.032, 0.04, 0, 0.585, 0.235), bone: 'chest', team: false });
    parts.push({ geo: taperBox(0.28, 0.032, 0.26, 0.032, 0.04, 0, 0.485, 0.235), bone: 'chest', team: false });
    parts.push({ geo: taperBox(0.04, 0.18, 0.04, 0.18, 0.045, -0.11, 0.535, 0.23), bone: 'chest', team: false });
    parts.push({ geo: taperBox(0.04, 0.18, 0.04, 0.18, 0.045, 0.11, 0.535, 0.23), bone: 'chest', team: false });
  }
  // Hooded turret helm + recessed slit visor
  parts.push({ geo: taperBox(0.2, 0.085, 0.28, 0.11, 0.24, 0, 0.77, 0.07, 0.08, 0, 0), bone: 'head', team: false });
  if (lod === 0) {
    parts.push({ geo: taperBox(0.22, 0.032, 0.26, 0.04, 0.18, 0, 0.815, 0.07, 0.1, 0, 0), bone: 'head', team: false });
    if (profile.tier >= 3) {
      parts.push({ geo: taperBox(0.042, 0.06, 0.056, 0.078, 0.14, -0.145, 0.77, 0.06, 0.08, -0.15, 0), bone: 'head', team: false });
      parts.push({ geo: taperBox(0.042, 0.06, 0.056, 0.078, 0.14, 0.145, 0.77, 0.06, 0.08, 0.15, 0), bone: 'head', team: false });
    }
  }
  parts.push({ geo: taperBox(0.15, 0.036, 0.19, 0.038, 0.06, 0, 0.765, 0.165), bone: 'head', team: true });
}

function shields(parts: Chunk[], profile: RampartProfile, lod: 0 | 1): void {
  for (const side of [-1, 1] as const) {
    const bone: BoneName = side < 0 ? 'shieldL' : 'shieldR';
    const sx = side * 0.295;
    if (profile.tier === 0) {
      parts.push({
        geo: along([side * 0.26, 0.54, 0.04], [sx, 0.5, 0.24], 0.05, lod === 0 ? 8 : 5),
        bone,
        team: false,
      });
      parts.push({
        geo: box(profile.shieldW, profile.shieldH, 0.075, sx, 0.48, 0.3, 0.06, -side * profile.shieldAngle, 0),
        bone,
        team: false,
      });
      parts.push({
        geo: box(profile.shieldW * 0.55, profile.shieldH * 0.65, 0.03, sx, 0.49, 0.335, 0.06, -side * profile.shieldAngle, 0),
        bone,
        team: true,
      });
      if (lod === 0) {
        parts.push({
          geo: cyl(0.06, 0.06, 0.14, 12, sx, 0.36, 0.34, Math.PI / 2, -side * profile.shieldAngle, 0),
          bone,
          team: false,
        });
        parts.push({
          geo: cyl(0.05, 0.05, 0.14, 10, sx, 0.64, 0.32, Math.PI / 2, -side * profile.shieldAngle, 0),
          bone,
          team: false,
        });
        parts.push({
          geo: sph(0.065, 10, 8, sx, 0.5, 0.34, 0.9, 1.3, 0.6),
          bone,
          team: true,
        });
      }
      continue;
    }
    const ry = -side * profile.shieldAngle;
    const rx = 0.08;
    // Heavy hydraulic ram arm + upper shoulder linkage
    parts.push({
      geo: along([side * 0.27, 0.56, 0.02], [sx, 0.5, 0.24], 0.044, lod === 0 ? 7 : 5),
      bone,
      team: false,
    });
    if (profile.tier >= 2) {
      // Transform shield components cleanly in shield-local frame so bezels and inlays never drift
      const shieldPart = (geo: THREE.BufferGeometry, team: boolean): void => {
        geo.applyMatrix4(
          new THREE.Matrix4().compose(
            new THREE.Vector3(sx, 0.495, 0.305),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)),
            new THREE.Vector3(1, 1, 1),
          ),
        );
        parts.push({ geo, bone, team });
      };
      if (lod === 0) {
        shieldPart(taperBox(profile.shieldW * 0.84, 0.11, profile.shieldW, 0.13, 0.08, 0, 0.145, -0.015, -0.12, 0, 0), false);
        shieldPart(taperBox(profile.shieldW * 0.92, profile.shieldH * 0.54, profile.shieldW, profile.shieldH * 0.56, 0.08, 0, 0, 0), false);
        shieldPart(taperBox(profile.shieldW * 0.8, 0.11, profile.shieldW * 0.96, 0.13, 0.085, 0, -0.15, 0, 0.14, 0, 0), false);
        // Split crisp viewport + chevron slits rather than bulky rectangular tile
        shieldPart(
          taperBox(
            profile.shieldW * 0.48,
            profile.tier >= 4 ? 0.028 : 0.036,
            profile.shieldW * 0.56,
            profile.tier >= 4 ? 0.032 : 0.042,
            0.022,
            0,
            profile.tier >= 4 ? 0.075 : 0.065,
            profile.tier >= 4 ? 0.033 : 0.036,
          ),
          true,
        );
        shieldPart(taperBox(profile.shieldW * 0.22, 0.12, profile.shieldW * 0.28, 0.14, 0.024, 0, -0.035, 0.036), true);
        shieldPart(taperBox(profile.shieldW * 0.68, 0.022, profile.shieldW * 0.72, 0.022, 0.048, 0, 0.205, -0.012, -0.12, 0, 0), true);
        shieldPart(taperBox(0.052, profile.shieldH * 0.78, 0.064, profile.shieldH * 0.8, 0.042, side * profile.shieldW * 0.42, 0, 0.015), false);
        if (profile.tier >= 3) {
          shieldPart(taperBox(0.026, 0.14, 0.034, 0.16, 0.032, -0.052, -0.025, 0.036), false);
          shieldPart(taperBox(0.026, 0.14, 0.034, 0.16, 0.032, 0.052, -0.025, 0.036), false);
          shieldPart(taperBox(profile.shieldW * 0.62, 0.022, profile.shieldW * 0.68, 0.024, 0.032, 0, -0.105, 0.036), false);
        } else {
          shieldPart(torus(0.062, 0.012, 6, 12, 0, -0.01, 0.036, 0, 0, 0), false);
        }
      } else {
        shieldPart(taperBox(profile.shieldW * 0.88, profile.shieldH, profile.shieldW, profile.shieldH, 0.08, 0, 0, 0), false);
        shieldPart(taperBox(profile.shieldW * 0.48, profile.shieldH * 0.52, profile.shieldW * 0.56, profile.shieldH * 0.56, 0.028, 0, 0, 0.034), true);
      }
      continue;
    }
    if (lod === 0) {
      // Beveled 3-piece faceted Aegis bastion shield (upper brow, main plate, lower plow)
      parts.push({
        geo: taperBox(profile.shieldW * 0.84, 0.11, profile.shieldW, 0.13, 0.08, sx, 0.64, 0.295, rx - 0.12, ry, 0),
        bone,
        team: false,
      });
      parts.push({
        geo: taperBox(profile.shieldW * 0.92, profile.shieldH * 0.54, profile.shieldW, profile.shieldH * 0.56, 0.08, sx, 0.49, 0.305, rx, ry, 0),
        bone,
        team: false,
      });
      parts.push({
        geo: taperBox(profile.shieldW * 0.8, 0.11, profile.shieldW * 0.96, 0.13, 0.085, sx, 0.34, 0.295, rx + 0.14, ry, 0),
        bone,
        team: false,
      });
      parts.push({
        geo: taperBox(profile.shieldW * 0.42, profile.shieldH * 0.48, profile.shieldW * 0.5, profile.shieldH * 0.54, 0.032, sx, 0.495, 0.338, rx, ry, 0),
        bone,
        team: true,
      });
      parts.push({
        geo: taperBox(profile.shieldW * 0.72, 0.024, profile.shieldW * 0.76, 0.024, 0.052, sx, 0.695, 0.29, rx - 0.12, ry, 0),
        bone,
        team: true,
      });
      parts.push({
        geo: taperBox(0.055, profile.shieldH * 0.78, 0.068, profile.shieldH * 0.8, 0.042, sx + side * profile.shieldW * 0.38, 0.49, 0.32, rx, ry, 0),
        bone,
        team: false,
      });
      parts.push({
        geo: torus(0.068, 0.013, 6, 10, sx, 0.5, 0.34, rx, ry, 0),
        bone,
        team: false,
      });
    } else {
      parts.push({
        geo: taperBox(profile.shieldW * 0.88, profile.shieldH, profile.shieldW, profile.shieldH, 0.08, sx, 0.49, 0.3, rx, ry, 0),
        bone,
        team: false,
      });
      parts.push({
        geo: taperBox(profile.shieldW * 0.5, profile.shieldH * 0.62, profile.shieldW * 0.58, profile.shieldH * 0.66, 0.03, sx, 0.495, 0.335, rx, ry, 0),
        bone,
        team: true,
      });
    }
  }
}

function buildClips(profile: RampartProfile): THREE.AnimationClip[] {
  return [
    clipIdle(profile),
    clipWalk('walk', 0.96, profile.stride, profile.bob),
    clipWalk('run', 0.68, profile.stride * 1.25, profile.bob * 1.35),
    clipAttack(profile),
    clipGather(),
    clipBuild(),
    clipWork(),
    ...buildDeathClips(),
  ];
}

function clipIdle(profile: RampartProfile): THREE.AnimationClip {
  const times = frames(2);
  const n = times.length;
  const chest: Array<[number, number, number]> = [];
  const shieldL: Array<[number, number, number]> = [];
  const shieldR: Array<[number, number, number]> = [];
  const pelvis: number[] = [];
  const core: number[] = [];
  for (let i = 0; i < n; i++) {
    const s = Math.sin((i / (n - 1)) * Math.PI * 2);
    chest.push([s * 0.03, 0, 0]);
    shieldL.push([0, s * 0.04, 0]);
    shieldR.push([0, -s * 0.04, 0]);
    pelvis.push(0, WORLD.pelvis[1] + s * profile.bob * 0.4, 0);
    const k = 1 + s * 0.08;
    core.push(k, k, k);
  }
  return new THREE.AnimationClip('idle', 2, [
    quatTrack('chest', times, chest),
    quatTrack('shieldL', times, shieldL),
    quatTrack('shieldR', times, shieldR),
    posTrack('pelvis', times, pelvis),
    scaleTrack('core', times, core),
  ]);
}

function clipWalk(name: string, duration: number, _stride: number, bob: number): THREE.AnimationClip {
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
  const shieldL: Array<[number, number, number]> = [];
  const shieldR: Array<[number, number, number]> = [];
  const pelvis: number[] = [];
  const gait = {
    stanceFrac: isRun ? 0.50 : 0.56,
    halfStride: isRun ? 0.16 : 0.135,
    centerZ: 0.02,
    restY: WORLD.footL[1],
    lift: isRun ? 0.08 : 0.062,
    heelStrikePitch: -0.10,
    toeOffPitch: 0.16,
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
    let desiredHipY = WORLD.hipL[1] - 0.024 + pendulum * (bob * 1.1);
    const maxReachL = maxHipYForReach(WORLD.hipL, WORLD.kneeL, WORLD.footL, hipZ, l.z, l.y, 0.992);
    const maxReachR = maxHipYForReach(WORLD.hipR, WORLD.kneeR, WORLD.footR, hipZ, r.z, r.y, 0.992);
    if (l.stance) desiredHipY = Math.min(desiredHipY, maxReachL);
    if (r.stance) desiredHipY = Math.min(desiredHipY, maxReachR);
    desiredHipY = Math.min(desiredHipY, maxReachL, maxReachR);
    const pelvisY = desiredHipY - hipOffsetY;
    const pelvisX = Math.sin(t * Math.PI * 2) * (isRun ? 0.02 : 0.018);

    const ikL = solveSagittalLegIK(WORLD.hipL, WORLD.kneeL, WORLD.footL, desiredHipY, hipZ, l.y, l.z, -1, l.pitch);
    const ikR = solveSagittalLegIK(WORLD.hipR, WORLD.kneeR, WORLD.footR, desiredHipY, hipZ, r.y, r.z, -1, r.pitch);
    hipL.push([ikL.hipRx, 0, 0]);
    kneeL.push([ikL.kneeRx, 0, 0]);
    footL.push([ikL.footRx, 0, 0]);
    hipR.push([ikR.hipRx, 0, 0]);
    kneeR.push([ikR.kneeRx, 0, 0]);
    footR.push([ikR.footRx, 0, 0]);

    const sway = Math.sin(t * Math.PI * 2);
    chest.push([isRun ? 0.08 : 0.05, -sway * 0.09, sway * 0.055]);
    shieldL.push([sway * 0.06, sway * 0.06, 0]);
    shieldR.push([-sway * 0.06, -sway * 0.06, 0]);
    pelvis.push(pelvisX, pelvisY, pelvisZ);
  }
  return new THREE.AnimationClip(name, duration, [
    quatTrack('hipL', times, hipL),
    quatTrack('hipR', times, hipR),
    quatTrack('kneeL', times, kneeL),
    quatTrack('kneeR', times, kneeR),
    quatTrack('footL', times, footL),
    quatTrack('footR', times, footR),
    quatTrack('chest', times, chest),
    quatTrack('shieldL', times, shieldL),
    quatTrack('shieldR', times, shieldR),
    posTrack('pelvis', times, pelvis),
  ]);
}

function clipAttack(profile: RampartProfile): THREE.AnimationClip {
  const times = frames(0.9);
  const n = times.length;
  const pelvis: number[] = [];
  const chest: Array<[number, number, number]> = [];
  const shieldL: Array<[number, number, number]> = [];
  const shieldR: Array<[number, number, number]> = [];
  const shieldRPos: number[] = [];
  const core: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const wind = bell(t, 0, 0.42);
    const smash = bell(t, 0.32, 0.82);
    if (profile.tier === 0) {
      chest.push([-wind * 0.14 + smash * 0.24, -wind * 0.2 + smash * 0.26, 0]);
      shieldL.push([0, wind * 0.25 - smash * 0.15, 0]);
      shieldR.push([-smash * 0.3, -wind * 0.25 + smash * 0.35, 0]);
    } else if (profile.tier === 1) {
      pelvis.push(0, WORLD.pelvis[1] - smash * 0.045, smash * 0.07 - wind * 0.03);
      chest.push([-wind * 0.12 + smash * 0.24, -wind * 0.22 + smash * 0.36, 0]);
      shieldL.push([-smash * 0.08, wind * 0.2 - smash * 0.24, 0]);
      shieldR.push([-smash * 0.24, -wind * 0.28 + smash * 0.38, -smash * 0.12]);
      shieldRPos.push(
        WORLD.shieldR[0] - WORLD.chest[0] - smash * 0.06,
        WORLD.shieldR[1] - WORLD.chest[1],
        WORLD.shieldR[2] - WORLD.chest[2] + smash * 0.15 - wind * 0.04,
      );
    } else {
      // Negative chest Y rotates +X right shoulder forward into a forceful bastion ram
      pelvis.push(0, WORLD.pelvis[1] - smash * 0.055, smash * 0.09 - wind * 0.04);
      chest.push([-wind * 0.14 + smash * 0.26, wind * 0.26 - smash * 0.42, smash * 0.08]);
      shieldL.push([wind * 0.1, wind * 0.18 - smash * 0.32, 0]);
      shieldR.push([smash * 0.14, wind * 0.22 - smash * 0.4, -smash * 0.16]);
      shieldRPos.push(
        WORLD.shieldR[0] - WORLD.chest[0] - smash * 0.09,
        WORLD.shieldR[1] - WORLD.chest[1] + smash * 0.03,
        WORLD.shieldR[2] - WORLD.chest[2] + smash * 0.19 - wind * 0.06,
      );
    }
    const s = 1 + smash * 0.38;
    core.push(s, s, s);
  }
  const tracks: THREE.KeyframeTrack[] = [
    quatTrack('chest', times, chest),
    quatTrack('shieldL', times, shieldL),
    quatTrack('shieldR', times, shieldR),
    scaleTrack('core', times, core),
  ];
  if (profile.tier >= 1) {
    tracks.push(posTrack('pelvis', times, pelvis), posTrack('shieldR', times, shieldRPos));
  }
  return new THREE.AnimationClip('attack', 0.9, tracks);
}

function clipGather(): THREE.AnimationClip {
  const times = frames(2.4);
  const n = times.length;
  const chest: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) chest.push([0.04, Math.sin((i / (n - 1)) * Math.PI * 2) * 0.08, 0]);
  return new THREE.AnimationClip('gather', 2.4, [quatTrack('chest', times, chest)]);
}

function clipBuild(): THREE.AnimationClip {
  const times = frames(1);
  const n = times.length;
  const shieldR: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) shieldR.push([Math.sin((i / (n - 1)) * Math.PI * 2) * 0.25, 0, 0]);
  return new THREE.AnimationClip('build', 1, [quatTrack('shieldR', times, shieldR)]);
}

function clipWork(): THREE.AnimationClip {
  const times = frames(1.4);
  const n = times.length;
  const chest: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) chest.push([0, Math.sin((i / (n - 1)) * Math.PI * 2) * 0.12, 0]);
  return new THREE.AnimationClip('work', 1.4, [quatTrack('chest', times, chest)]);
}

function localOff(bone: BoneName, dx: number, dy: number, dz: number): [number, number, number] {
  const p = PARENT[bone];
  const w = WORLD[bone];
  const pw = p ? WORLD[p] : [0, 0, 0];
  return [w[0] - pw[0] + dx, w[1] - pw[1] + dy, w[2] - pw[2] + dz];
}

function buildDeathClips(): THREE.AnimationClip[] {
  const dur = 1.25;
  const times = frames(dur);
  const n = times.length;
  const explodeAt = DEATH_EXPLODE_AT.rampart;

  // 1. death — Heavy forward shield-wall crash
  const fwdClip = (() => {
    const pelvisPos: number[] = [];
    const pelvisRot: Array<[number, number, number]> = [];
    const chest: Array<[number, number, number]> = [];
    const shieldL: Array<[number, number, number]> = [];
    const shieldR: Array<[number, number, number]> = [];
    const hipL: Array<[number, number, number]> = [];
    const hipR: Array<[number, number, number]> = [];
    const kneeL: Array<[number, number, number]> = [];
    const kneeR: Array<[number, number, number]> = [];
    for (let i = 0; i < n; i++) {
      const t = times[i];
      const f = impactFall(t, 0.14, 0.72, 0.08);
      const stag = bell(t, 0, 0.28);
      pelvisPos.push(0, WORLD.pelvis[1] - f * 0.06, stag * -0.04 + f * 0.14);
      pelvisRot.push([f * 1.18 - stag * 0.14, 0, f * 0.05]);
      chest.push([f * 0.14, 0, 0]);
      shieldL.push([0, f * 0.28, f * 0.55]);
      shieldR.push([0, -f * 0.28, -f * 0.55]);
      hipL.push([-f * 0.28, 0, f * 0.18]);
      hipR.push([-f * 0.18, 0, -f * 0.18]);
      kneeL.push([f * 0.52, 0, 0]);
      kneeR.push([f * 0.42, 0, 0]);
    }
    return new THREE.AnimationClip('death', dur, [
      posTrack('pelvis', times, pelvisPos),
      quatTrack('pelvis', times, pelvisRot),
      quatTrack('chest', times, chest),
      quatTrack('shieldL', times, shieldL),
      quatTrack('shieldR', times, shieldR),
      quatTrack('hipL', times, hipL),
      quatTrack('hipR', times, hipR),
      quatTrack('kneeL', times, kneeL),
      quatTrack('kneeR', times, kneeR),
    ]);
  })();

  // 2. death_2 — Monolith backward timber-fall
  const backClip = (() => {
    const pelvisPos: number[] = [];
    const pelvisRot: Array<[number, number, number]> = [];
    const chest: Array<[number, number, number]> = [];
    const shieldL: Array<[number, number, number]> = [];
    const shieldR: Array<[number, number, number]> = [];
    const hipL: Array<[number, number, number]> = [];
    const hipR: Array<[number, number, number]> = [];
    const kneeL: Array<[number, number, number]> = [];
    const kneeR: Array<[number, number, number]> = [];
    for (let i = 0; i < n; i++) {
      const t = times[i];
      const f = impactFall(t, 0.1, 0.72, 0.08);
      pelvisPos.push(0, WORLD.pelvis[1] - f * 0.10, -f * 0.18);
      pelvisRot.push([-f * 1.42, f * 0.08, 0]);
      chest.push([-f * 0.08, 0, 0]);
      shieldL.push([-f * 0.2, -f * 0.52, f * 0.65]);
      shieldR.push([-f * 0.2, f * 0.52, -f * 0.65]);
      hipL.push([f * 0.16, 0, -f * 0.14]);
      hipR.push([f * 0.22, 0, f * 0.14]);
      kneeL.push([f * 0.25, 0, 0]);
      kneeR.push([f * 0.18, 0, 0]);
    }
    return new THREE.AnimationClip('death_2', dur, [
      posTrack('pelvis', times, pelvisPos),
      quatTrack('pelvis', times, pelvisRot),
      quatTrack('chest', times, chest),
      quatTrack('shieldL', times, shieldL),
      quatTrack('shieldR', times, shieldR),
      quatTrack('hipL', times, hipL),
      quatTrack('hipR', times, hipR),
      quatTrack('kneeL', times, kneeL),
      quatTrack('kneeR', times, kneeR),
    ]);
  })();

  // 3. death_3 — Heavy one-knee last stand
  const kneelClip = (() => {
    const pelvisPos: number[] = [];
    const pelvisRot: Array<[number, number, number]> = [];
    const chest: Array<[number, number, number]> = [];
    const head: Array<[number, number, number]> = [];
    const coreScale: number[] = [];
    const shieldL: Array<[number, number, number]> = [];
    const shieldR: Array<[number, number, number]> = [];
    const hipL: Array<[number, number, number]> = [];
    const hipR: Array<[number, number, number]> = [];
    const kneeL: Array<[number, number, number]> = [];
    const kneeR: Array<[number, number, number]> = [];
    for (let i = 0; i < n; i++) {
      const t = times[i];
      const f = impactFall(t, 0.12, 0.78, 0.05);
      pelvisPos.push(0, WORLD.pelvis[1] - f * 0.11, f * 0.02);
      pelvisRot.push([f * 0.30, f * 0.15, f * -0.05]);
      chest.push([f * 0.62, -f * 0.14, 0]);
      head.push([f * 0.58, f * 0.12, 0]);
      shieldL.push([f * 0.18, f * 0.15, f * 0.2]);
      shieldR.push([f * 0.28, -f * 0.22, -f * 0.52]);
      hipL.push([-f * 0.85, 0, f * 0.12]);
      kneeL.push([f * 1.0, 0, 0]);
      hipR.push([f * 0.35, 0, -f * 0.14]);
      kneeR.push([f * 1.05, 0, 0]);
      const cs = Math.max(0.08, 1 - smooth(t, 0.35, 0.9) * 0.92);
      coreScale.push(cs, cs, cs);
    }
    return new THREE.AnimationClip('death_3', dur, [
      posTrack('pelvis', times, pelvisPos),
      quatTrack('pelvis', times, pelvisRot),
      quatTrack('chest', times, chest),
      quatTrack('head', times, head),
      scaleTrack('core', times, coreScale),
      quatTrack('shieldL', times, shieldL),
      quatTrack('shieldR', times, shieldR),
      quatTrack('hipL', times, hipL),
      quatTrack('hipR', times, hipR),
      quatTrack('kneeL', times, kneeL),
      quatTrack('kneeR', times, kneeR),
    ]);
  })();

  // 4. death_4 — Side-topple shield roll
  const sideClip = (() => {
    const pelvisPos: number[] = [];
    const pelvisRot: Array<[number, number, number]> = [];
    const chest: Array<[number, number, number]> = [];
    const shieldL: Array<[number, number, number]> = [];
    const shieldR: Array<[number, number, number]> = [];
    const hipL: Array<[number, number, number]> = [];
    const hipR: Array<[number, number, number]> = [];
    const kneeL: Array<[number, number, number]> = [];
    const kneeR: Array<[number, number, number]> = [];
    for (let i = 0; i < n; i++) {
      const t = times[i];
      const f = impactFall(t, 0.1, 0.72, 0.08);
      pelvisPos.push(f * 0.1, WORLD.pelvis[1] + f * 0.10, 0);
      pelvisRot.push([f * 0.06, f * 0.2, f * 1.54]);
      chest.push([f * 0.14, -f * 0.18, f * 0.08]);
      shieldL.push([0, f * 0.22, f * 0.3]);
      shieldR.push([f * 0.85, -f * 0.42, f * 0.55]);
      hipL.push([-f * 0.48, 0, f * 0.15]);
      hipR.push([f * 0.22, 0, -f * 0.15]);
      kneeL.push([f * 0.85, 0, 0]);
      kneeR.push([f * 0.35, 0, 0]);
    }
    return new THREE.AnimationClip('death_4', dur, [
      posTrack('pelvis', times, pelvisPos),
      quatTrack('pelvis', times, pelvisRot),
      quatTrack('chest', times, chest),
      quatTrack('shieldL', times, shieldL),
      quatTrack('shieldR', times, shieldR),
      quatTrack('hipL', times, hipL),
      quatTrack('hipR', times, hipR),
      quatTrack('kneeL', times, kneeL),
      quatTrack('kneeR', times, kneeR),
    ]);
  })();

  // 5. death_explode — Reactor core breach (blast doors blow outward)
  const explodeClip = (() => {
    const pelvisPos: number[] = [];
    const pelvisRot: Array<[number, number, number]> = [];
    const coreScale: number[] = [];
    const shieldLPos: number[] = [];
    const shieldLRot: Array<[number, number, number]> = [];
    const shieldRPos: number[] = [];
    const shieldRRot: Array<[number, number, number]> = [];
    const headPos: number[] = [];
    const headRot: Array<[number, number, number]> = [];
    const hipL: Array<[number, number, number]> = [];
    const hipR: Array<[number, number, number]> = [];
    const kneeL: Array<[number, number, number]> = [];
    const kneeR: Array<[number, number, number]> = [];
    for (let i = 0; i < n; i++) {
      const t = times[i];
      const pre = t < explodeAt;
      const vib = pre ? Math.sin(t * 82) * 0.02 * (t / explodeAt) : 0;
      const tau = Math.max(0, t - explodeAt);
      const drop = impactFall(t, explodeAt, explodeAt + 0.36, 0.08);
      pelvisPos.push(vib, WORLD.pelvis[1] - drop * 0.19, 0);
      pelvisRot.push([drop * 0.18, 0, vib * 1.1]);
      hipL.push([-drop * 0.72, 0, drop * 0.32]);
      hipR.push([-drop * 0.72, 0, -drop * 0.32]);
      kneeL.push([drop * 0.98, 0, 0]);
      kneeR.push([drop * 0.98, 0, 0]);

      const cs = pre ? 1 + (t / explodeAt) * 1.15 : Math.max(0.05, 1.8 - tau * 4.5);
      coreScale.push(cs, cs, cs);

      const slOff = ballisticOffset(tau, -0.95, 1.65, 0.45, 0.18);
      shieldLPos.push(...localOff('shieldL', slOff[0], slOff[1], slOff[2]));
      shieldLRot.push([tau * 3.8, tau * -4.2, pre ? -0.18 * (t / explodeAt) : tau * 3.2]);

      const srOff = ballisticOffset(tau, 0.95, 1.72, 0.42, 0.18);
      shieldRPos.push(...localOff('shieldR', srOff[0], srOff[1], srOff[2]));
      shieldRRot.push([tau * -3.6, tau * 4.4, pre ? 0.18 * (t / explodeAt) : tau * -3.4]);

      const hOff = ballisticOffset(tau, 0.15, 2.25, -0.58, 0.42);
      headPos.push(...localOff('head', hOff[0], hOff[1], hOff[2]));
      headRot.push([tau * 5.8, tau * 2.4, tau * 3.1]);
    }
    return new THREE.AnimationClip('death_explode', dur, [
      posTrack('pelvis', times, pelvisPos),
      quatTrack('pelvis', times, pelvisRot),
      scaleTrack('core', times, coreScale),
      posTrack('shieldL', times, shieldLPos),
      quatTrack('shieldL', times, shieldLRot),
      posTrack('shieldR', times, shieldRPos),
      quatTrack('shieldR', times, shieldRRot),
      posTrack('head', times, headPos),
      quatTrack('head', times, headRot),
      quatTrack('hipL', times, hipL),
      quatTrack('hipR', times, hipR),
      quatTrack('kneeL', times, kneeL),
      quatTrack('kneeR', times, kneeR),
    ]);
  })();

  return [fwdClip, backClip, kneelClip, sideClip, explodeClip];
}
