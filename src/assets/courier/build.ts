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
  makeUnitMaterials,
  maxHipYForReach,
  poseModel,
  posTrack,
  quatTrack,
  sampleFootCycle,
  scaleTrack,
  smooth,
  solveSagittalLegIK,
  sph,
  taperBox,
  torus,
  type AssetStats,
  type BuiltModel,
  type Chunk as KitChunk,
  type TextureStat,
} from '../rigkit.ts';

export type { AssetStats, BuiltModel, TextureStat };
export const poseCourier = poseModel;

interface Profile {
  id: string;
  tier?: number;
  hullHex?: string;
  metalness?: number;
  roughness?: number;
  /** Radial segments on the stilts. */
  legSeg: number;
  /** Crucible segments (width, height). */
  crucible: [number, number];
  /** Glass plates around the crucible. */
  panels: number;
  panelOrbit: number;
  panelDepth: number;
  panelSize: [number, number, number];
  crucibleScale: [number, number, number];
  conduits: number;
  yoke: 'bar' | 'cradle' | 'basket';
  yokeAt: [number, number, number];
  crystalAt: [number, number, number];
  crystalSize: number;
  head: 'cap' | 'chimney' | 'lantern';
  tool: 'rod' | 'paddle' | 'iron';
  feet: 'peg' | 'pad';
  collar: boolean;
  core: boolean;
  neck: boolean;
  studs: boolean;
  basketLiner: boolean;
  headDrop: number;
  hullDark: boolean;
  equator: boolean;
  hoopSeg: [number, number];
  glassRough: number;
  /** When set, conduits end at the seated lamp instead of the old chimney height. */
  seatedConduits: boolean;
  lampStyle: 'pane' | 'core';
  glow: number;
  walkStride: number;
  gatherDip: number;
  buildSwing: number;
  bob: number;
}

const PROF_UNUSED_TEX = 512;
void PROF_UNUSED_TEX;

const PROFILES: Record<string, Profile> = {
  v1: {
    id: 'v1',
    legSeg: 9,
    crucible: [16, 12],
    panels: 4,
    panelOrbit: 0.145,
    panelDepth: 0.1,
    panelSize: [0.09, 0.16, 0.012],
    crucibleScale: [1, 1, 1],
    conduits: 3,
    yoke: 'cradle',
    yokeAt: [-0.3, 0.58, -0.08],
    crystalAt: [-0.3, 0.56, -0.08],
    crystalSize: 0.09,
    head: 'chimney',
    tool: 'paddle',
    feet: 'pad',
    collar: true,
    core: true,
    neck: false,
    studs: true,
    basketLiner: false,
    headDrop: 0,
    hullDark: false,
    equator: false,
    hoopSeg: [8, 12],
    glassRough: 0.16,
    seatedConduits: false,
    lampStyle: 'pane',
    glow: 0.62,
    walkStride: 0.55,
    gatherDip: 0.1,
    buildSwing: 0.85,
    bob: 0.02,
  },
  v2: {
    id: 'v2',
    legSeg: 9,
    crucible: [16, 12],
    panels: 5,
    panelOrbit: 0.22,
    panelDepth: 0.16,
    panelSize: [0.11, 0.2, 0.02],
    crucibleScale: [1.18, 0.78, 1.02],
    conduits: 4,
    yoke: 'basket',
    yokeAt: [-0.48, 0.5, 0.06],
    crystalAt: [-0.48, 0.5, 0.06],
    crystalSize: 0.12,
    head: 'lantern',
    tool: 'iron',
    feet: 'pad',
    collar: true,
    core: false,
    neck: true,
    studs: true,
    basketLiner: true,
    headDrop: 0,
    hullDark: false,
    equator: false,
    hoopSeg: [8, 12],
    glassRough: 0.16,
    seatedConduits: false,
    lampStyle: 'pane',
    glow: 0.95,
    walkStride: 0.72,
    gatherDip: 0.16,
    buildSwing: 1.35,
    bob: 0.028,
  },
  v3: {
    id: 'v3',
    legSeg: 9,
    crucible: [16, 12],
    panels: 4,
    panelOrbit: 0.22,
    panelDepth: 0.16,
    panelSize: [0.038, 0.24, 0.014],
    crucibleScale: [1.16, 0.8, 1.04],
    conduits: 4,
    yoke: 'basket',
    yokeAt: [-0.48, 0.5, 0.06],
    crystalAt: [-0.48, 0.5, 0.06],
    crystalSize: 0.12,
    head: 'lantern',
    tool: 'iron',
    feet: 'pad',
    collar: false,
    core: false,
    neck: true,
    studs: false,
    basketLiner: false,
    headDrop: 0.09,
    hullDark: true,
    equator: true,
    hoopSeg: [12, 18],
    glassRough: 0.08,
    seatedConduits: false,
    lampStyle: 'pane',
    glow: 1.2,
    walkStride: 0.72,
    gatherDip: 0.16,
    buildSwing: 1.35,
    bob: 0.028,
  },
  v4: {
    id: 'v4',
    legSeg: 9,
    crucible: [16, 12],
    panels: 3,
    panelOrbit: 0.21,
    panelDepth: 0.15,
    panelSize: [0.036, 0.15, 0.014],
    crucibleScale: [1.16, 0.8, 1.04],
    conduits: 4,
    yoke: 'basket',
    yokeAt: [-0.48, 0.5, 0.06],
    crystalAt: [-0.48, 0.5, 0.06],
    crystalSize: 0.12,
    head: 'lantern',
    tool: 'iron',
    feet: 'pad',
    collar: false,
    core: false,
    neck: true,
    studs: false,
    basketLiner: false,
    headDrop: 0.09,
    hullDark: true,
    equator: true,
    hoopSeg: [12, 18],
    glassRough: 0.08,
    seatedConduits: true,
    lampStyle: 'core',
    glow: 1.25,
    walkStride: 0.72,
    gatherDip: 0.16,
    buildSwing: 1.35,
    bob: 0.028,
  },
  v5: {
    id: 'v5',
    tier: 1,
    legSeg: 9,
    crucible: [16, 12],
    panels: 4,
    panelOrbit: 0.172,
    panelDepth: 0.145,
    panelSize: [0.026, 0.17, 0.036],
    crucibleScale: [1.14, 0.82, 1.04],
    conduits: 4,
    yoke: 'basket',
    yokeAt: [-0.46, 0.5, 0.05],
    crystalAt: [-0.46, 0.5, 0.05],
    crystalSize: 0.12,
    head: 'lantern',
    tool: 'iron',
    feet: 'pad',
    collar: true,
    core: false,
    neck: true,
    studs: false,
    basketLiner: true,
    headDrop: 0.08,
    hullDark: true,
    hullHex: '#939eaa',
    metalness: 0.56,
    roughness: 0.34,
    equator: true,
    hoopSeg: [12, 18],
    glassRough: 0.09,
    seatedConduits: true,
    lampStyle: 'core',
    glow: 1.32,
    walkStride: 0.74,
    gatherDip: 0.16,
    buildSwing: 1.35,
    bob: 0.028,
  },
  v6: {
    id: 'v6',
    tier: 2,
    legSeg: 9,
    crucible: [14, 10],
    panels: 4,
    panelOrbit: 0.165,
    panelDepth: 0.15,
    panelSize: [0.024, 0.115, 0.03],
    crucibleScale: [1.14, 0.82, 1.04],
    conduits: 4,
    yoke: 'basket',
    yokeAt: [-0.46, 0.5, 0.05],
    crystalAt: [-0.46, 0.5, 0.05],
    crystalSize: 0.12,
    head: 'lantern',
    tool: 'iron',
    feet: 'pad',
    collar: true,
    core: false,
    neck: true,
    studs: false,
    basketLiner: true,
    headDrop: 0.08,
    hullDark: true,
    hullHex: '#96a1ad',
    metalness: 0.55,
    roughness: 0.34,
    equator: true,
    hoopSeg: [10, 16],
    glassRough: 0.09,
    seatedConduits: true,
    lampStyle: 'core',
    glow: 1.34,
    walkStride: 0.74,
    gatherDip: 0.16,
    buildSwing: 1.35,
    bob: 0.028,
  },
  v7: {
    id: 'v7',
    tier: 3,
    legSeg: 9,
    crucible: [14, 10],
    panels: 4,
    panelOrbit: 0.165,
    panelDepth: 0.15,
    panelSize: [0.024, 0.115, 0.03],
    crucibleScale: [1.14, 0.82, 1.04],
    conduits: 4,
    yoke: 'basket',
    yokeAt: [-0.46, 0.5, 0.05],
    crystalAt: [-0.46, 0.5, 0.05],
    crystalSize: 0.12,
    head: 'lantern',
    tool: 'iron',
    feet: 'pad',
    collar: true,
    core: false,
    neck: true,
    studs: false,
    basketLiner: true,
    headDrop: 0.08,
    hullDark: true,
    hullHex: '#98a3af',
    metalness: 0.54,
    roughness: 0.34,
    equator: true,
    hoopSeg: [10, 16],
    glassRough: 0.09,
    seatedConduits: true,
    lampStyle: 'core',
    glow: 1.36,
    walkStride: 0.76,
    gatherDip: 0.16,
    buildSwing: 1.35,
    bob: 0.028,
  },
  v8: {
    id: 'v8',
    tier: 4,
    legSeg: 9,
    crucible: [14, 10],
    panels: 4,
    panelOrbit: 0.165,
    panelDepth: 0.15,
    panelSize: [0.024, 0.115, 0.03],
    crucibleScale: [1.14, 0.82, 1.04],
    conduits: 4,
    yoke: 'basket',
    yokeAt: [-0.45, 0.5, 0.05],
    crystalAt: [-0.45, 0.5, 0.05],
    crystalSize: 0.12,
    head: 'lantern',
    tool: 'iron',
    feet: 'pad',
    collar: true,
    core: false,
    neck: true,
    studs: false,
    basketLiner: false,
    headDrop: 0.08,
    hullDark: true,
    hullHex: '#9ba7b4',
    metalness: 0.54,
    roughness: 0.34,
    equator: true,
    hoopSeg: [10, 16],
    glassRough: 0.09,
    seatedConduits: true,
    lampStyle: 'core',
    glow: 1.38,
    walkStride: 0.76,
    gatherDip: 0.16,
    buildSwing: 1.35,
    bob: 0.028,
  },
  v9: {
    id: 'v9',
    tier: 5,
    legSeg: 9,
    crucible: [14, 10],
    panels: 4,
    panelOrbit: 0.165,
    panelDepth: 0.15,
    panelSize: [0.024, 0.115, 0.03],
    crucibleScale: [1.14, 0.82, 1.04],
    conduits: 4,
    yoke: 'basket',
    yokeAt: [-0.45, 0.5, 0.05],
    crystalAt: [-0.45, 0.5, 0.05],
    crystalSize: 0.12,
    head: 'lantern',
    tool: 'iron',
    feet: 'pad',
    collar: true,
    core: false,
    neck: true,
    studs: false,
    basketLiner: false,
    headDrop: 0.08,
    hullDark: true,
    hullHex: '#9da9b6',
    metalness: 0.52,
    roughness: 0.35,
    equator: true,
    hoopSeg: [10, 16],
    glassRough: 0.09,
    seatedConduits: true,
    lampStyle: 'core',
    glow: 1.4,
    walkStride: 0.78,
    gatherDip: 0.16,
    buildSwing: 1.35,
    bob: 0.028,
  },
};

export const COURIER_VERSIONS: readonly string[] = Object.keys(PROFILES);

const BONE_NAMES = [
  'root',
  'pelvis',
  'spine',
  'chest',
  'head',
  'lamp',
  'tool',
  'yoke',
  'load',
  'hipL',
  'kneeL',
  'footL',
  'hipR',
  'kneeR',
  'footR',
] as const;

type BoneName = (typeof BONE_NAMES)[number];

const WORLD: Record<BoneName, [number, number, number]> = {
  root: [0, 0, 0],
  pelvis: [0, 0.42, 0],
  spine: [0, 0.54, 0.012],
  chest: [0, 0.68, 0.03],
  head: [0, 0.9, 0.02],
  lamp: [0, 1.05, 0.03],
  tool: [0.13, 0.7, 0.12],
  yoke: [-0.04, 0.66, -0.02],
  load: [-0.3, 0.56, -0.08],
  hipL: [-0.1, 0.4, 0.01],
  kneeL: [-0.1, 0.22, 0.02],
  footL: [-0.1, 0.045, 0.07],
  hipR: [0.1, 0.4, 0.01],
  kneeR: [0.1, 0.22, 0.02],
  footR: [0.1, 0.045, 0.07],
};

const PARENT: Record<BoneName, BoneName | null> = {
  root: null,
  pelvis: 'root',
  spine: 'pelvis',
  chest: 'spine',
  head: 'chest',
  lamp: 'head',
  tool: 'chest',
  yoke: 'chest',
  load: 'yoke',
  hipL: 'pelvis',
  kneeL: 'hipL',
  footL: 'kneeL',
  hipR: 'pelvis',
  kneeR: 'hipR',
  footR: 'kneeR',
};

type Chunk = KitChunk<BoneName>;

export function buildCourier(version: string): BuiltModel {
  const profile = PROFILES[version];
  if (!profile) throw new Error(`Unknown courier version ${version}`);
  const { bones, index } = makeBones(profile);
  const lod0Parts = meshParts(profile, 0);
  const lod1Parts = meshParts(profile, 1);
  const materials = makeUnitMaterials({
    hullDark: profile.hullDark,
    hullHex: profile.hullHex,
    hullAccent: profile.tier ? '#d4a052' : undefined,
    metalness: profile.metalness,
    roughness: profile.roughness,
    glassRough: profile.glassRough,
    glow: profile.glow,
    glassPattern: 'kiln',
  });
  const attachments: AttachmentMap = {
    muzzle: [0.04, 0.55, 0.52],
    carry: profile.crystalAt,
    selection_ring: [0, 0.03, 0.02],
  };
  return assembleSkinnedUnit({
    id: 'courier',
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

function makeBones(profile: Profile): { bones: THREE.Bone[]; index: Record<BoneName, number> } {
  const bones: THREE.Bone[] = [];
  const index = {} as Record<BoneName, number>;
  const byName = new Map<BoneName, THREE.Bone>();
  const world: Record<BoneName, [number, number, number]> = { ...WORLD, head: [...WORLD.head], lamp: [...WORLD.lamp] };
  world.head[1] -= profile.headDrop;
  world.lamp[1] -= profile.headDrop;
  for (const name of BONE_NAMES) {
    const bone = new THREE.Bone();
    bone.name = name;
    const parentName = PARENT[name];
    const parentWorld = parentName ? world[parentName] : [0, 0, 0];
    const at = world[name];
    bone.position.set(at[0] - parentWorld[0], at[1] - parentWorld[1], at[2] - parentWorld[2]);
    if (parentName) byName.get(parentName)?.add(bone);
    byName.set(name, bone);
    index[name] = bones.length;
    bones.push(bone);
  }
  return { bones, index };
}

function meshParts(profile: Profile, lod: 0 | 1): Chunk[] {
  const parts: Chunk[] = [];
  const leg = lod === 0 ? profile.legSeg : 5;
  limb(parts, -1, leg, profile, lod);
  limb(parts, 1, leg, profile, lod);
  body(parts, profile, lod);
  yoke(parts, profile, lod);
  tool(parts, profile, lod);
  loadCrystal(parts, profile, lod);
  return parts;
}

function limb(parts: Chunk[], side: -1 | 1, seg: number, profile: Profile, lod: 0 | 1): void {
  const hip: BoneName = side < 0 ? 'hipL' : 'hipR';
  const knee: BoneName = side < 0 ? 'kneeL' : 'kneeR';
  const foot: BoneName = side < 0 ? 'footL' : 'footR';
  const x = side * 0.1;
  const tier = profile.tier ?? 0;
  if (tier >= 3) {
    // Articulated armored limbs with knee greaves, ankle pistons, and splayed 2-toe kiln boots
    if (lod === 0) {
      parts.push({ geo: cyl(0.038, 0.048, 0.2, seg, x, 0.31, 0.012, 0.08, 0, side * 0.04), bone: hip, bone2: knee, weight: 0.72, team: false });
      parts.push({ geo: taperBox(0.068, 0.14, 0.082, 0.15, 0.075, x + side * 0.012, 0.31, 0.022, 0.08, 0, side * 0.04), bone: hip, bone2: knee, weight: 0.72, team: false });
      parts.push({ geo: cyl(0.032, 0.04, 0.18, seg, x, 0.13, 0.03, -0.12, 0, 0), bone: knee, bone2: foot, weight: 0.8, team: false });
      parts.push({ geo: along([x, 0.21, -0.025], [x, 0.07, 0.015], 0.016, 6), bone: knee, bone2: foot, weight: 0.78, team: false });
      parts.push({ geo: taperBox(0.064, 0.068, 0.082, 0.082, 0.065, x, 0.222, 0.046, -0.2, 0, 0), bone: knee, team: false });
      parts.push({ geo: taperBox(0.078, 0.032, 0.092, 0.038, 0.11, x, 0.018, 0.055), bone: foot, team: false });
      parts.push({ geo: taperBox(0.024, 0.02, 0.036, 0.028, 0.085, x - side * 0.026, 0.016, 0.125, 0, -side * 0.2, 0), bone: foot, team: false });
      parts.push({ geo: taperBox(0.024, 0.02, 0.036, 0.028, 0.085, x + side * 0.026, 0.016, 0.125, 0, side * 0.2, 0), bone: foot, team: false });
      parts.push({ geo: taperBox(0.018, 0.018, 0.028, 0.022, 0.055, x, 0.025, 0.1), bone: foot, team: true });
      parts.push({ geo: taperBox(0.026, 0.024, 0.034, 0.03, 0.05, x, 0.018, 0), bone: foot, team: false });
    } else {
      parts.push({ geo: taperBox(0.062, 0.2, 0.074, 0.2, 0.065, x, 0.31, 0.01), bone: hip, team: false });
      parts.push({ geo: taperBox(0.056, 0.18, 0.066, 0.18, 0.055, x, 0.13, 0.03), bone: knee, team: false });
      parts.push({ geo: taperBox(0.076, 0.032, 0.088, 0.038, 0.14, x, 0.02, 0.06), bone: foot, team: false });
      parts.push({ geo: taperBox(0.02, 0.018, 0.032, 0.022, 0.055, x, 0.025, 0.11), bone: foot, team: true });
    }
    return;
  }
  if (lod === 0) {
    parts.push({ geo: cyl(0.045, 0.055, 0.2, seg, x, 0.31, 0.012, 0.08, 0, side * 0.04), bone: hip, bone2: knee, weight: 0.72, team: false });
    parts.push({ geo: cyl(0.038, 0.048, 0.18, seg, x, 0.13, 0.03, -0.12, 0, 0), bone: knee, bone2: foot, weight: 0.8, team: false });
    parts.push({ geo: sph(0.055, 8, 6, x, 0.22, 0.02), bone: knee, team: false });
  } else {
    parts.push({ geo: box(0.07, 0.2, 0.07, x, 0.31, 0.01), bone: hip, team: false });
    parts.push({ geo: box(0.06, 0.18, 0.06, x, 0.13, 0.03), bone: knee, team: false });
  }
  if (profile.feet === 'pad' && lod === 0) {
    parts.push({ geo: box(0.1, 0.035, 0.18, x, 0.02, 0.07), bone: foot, team: false });
    parts.push({ geo: box(0.06, 0.02, 0.08, x, 0.045, 0.12), bone: foot, team: true });
  } else {
    parts.push({ geo: box(0.08, 0.04, 0.14, x, 0.02, 0.06), bone: foot, team: false });
  }
}

function body(parts: Chunk[], profile: Profile, lod: 0 | 1): void {
  const tier = profile.tier ?? 0;
  const [cw, ch] = lod === 0 ? profile.crucible : [6, 5];
  if (tier >= 2) {
    // Chamfered pelvis saddle + hip axle bar + articulated side hip skirts
    parts.push({ geo: taperBox(0.24, 0.095, 0.19, 0.085, 0.18, 0, 0.44, 0), bone: 'pelvis', team: false });
    parts.push({ geo: cyl(0.032, 0.032, 0.22, lod === 0 ? 8 : 5, 0, 0.4, 0.01, 0, 0, Math.PI / 2), bone: 'pelvis', team: false });
    if (lod === 0) {
      for (const s of [-1, 1] as const) {
        parts.push({ geo: taperBox(0.036, 0.08, 0.044, 0.095, 0.16, s * 0.13, 0.415, 0.01, 0, 0, s * -0.18), bone: 'pelvis', team: false });
      }
      parts.push({ geo: torus(0.072, 0.012, 6, 10, 0, 0.51, 0.015, Math.PI / 2, 0, 0), bone: 'spine', team: false });
    }
  } else {
    parts.push({ geo: box(0.22, 0.1, 0.16, 0, 0.44, 0), bone: 'pelvis', team: false });
  }
  parts.push({ geo: cyl(0.06, 0.08, 0.16, lod === 0 ? 8 : 5, 0, 0.54, 0.015), bone: 'spine', team: false });
  const [sx, sy, sz] = profile.crucibleScale;
  parts.push({ geo: sph(lod === 0 ? 0.155 : 0.15, cw, ch, 0, 0.7, 0.04, sx, sy, sz), bone: 'chest', team: true });
  if (profile.core) {
    parts.push({ geo: sph(0.07, lod === 0 ? 10 : 6, lod === 0 ? 8 : 5, 0, 0.7, 0.04), bone: 'chest', team: true });
  }
  if (profile.neck) {
    parts.push({ geo: cyl(0.045, 0.07, 0.16, lod === 0 ? 8 : 5, 0, 0.86, 0.03), bone: 'chest', bone2: 'head', weight: 0.55, team: true });
  }
  if (profile.collar) {
    if (tier >= 1) {
      parts.push({ geo: torus(0.118, 0.014, lod === 0 ? 7 : 5, lod === 0 ? 14 : 8, 0, 0.815, 0.035, Math.PI / 2, 0, 0), bone: 'chest', team: false });
      if (lod === 0) {
        parts.push({ geo: torus(0.115, 0.013, 6, 12, 0, 0.59, 0.035, Math.PI / 2, 0, 0), bone: 'chest', team: false });
      }
    } else {
      parts.push({ geo: torus(0.12, 0.018, lod === 0 ? 8 : 5, lod === 0 ? 14 : 8, 0, 0.84, 0.03, Math.PI / 2, 0, 0), bone: 'chest', team: false });
    }
  }
  if (profile.equator) {
    parts.push({
      geo: torus(tier >= 1 ? 0.184 : 0.2, tier >= 1 ? 0.015 : 0.012, lod === 0 ? 7 : 4, lod === 0 ? 16 : 8, 0, 0.7, 0.04, Math.PI / 2, 0, 0),
      bone: 'chest',
      team: tier >= 1 ? false : true,
    });
  }
  if (profile.studs && lod === 0) {
    parts.push({ geo: sph(0.05, 8, 6, 0.12, 0.66, 0.02), bone: 'chest', team: false });
    parts.push({ geo: sph(0.045, 8, 6, -0.08, 0.64, -0.02), bone: 'chest', team: false });
    parts.push({ geo: box(0.16, 0.04, 0.08, 0, 0.8, 0.02), bone: 'chest', team: false });
  }
  const plates = lod === 0 ? profile.panels : Math.min(profile.panels, 2);
  for (let i = 0; i < plates; i++) {
    if (tier >= 2 && lod === 0) {
      // Split upper & lower contoured containment ribs hugging collar -> equator -> waist tightly
      const ang = -1.05 + (i * 2.1) / Math.max(1, plates - 1);
      const topPos = [Math.sin(ang) * 0.145, 0.76, 0.038 + Math.cos(ang) * 0.14];
      const eqPos = [Math.sin(ang) * 0.178, 0.7, 0.04 + Math.cos(ang) * 0.17];
      const botPos = [Math.sin(ang) * 0.14, 0.64, 0.038 + Math.cos(ang) * 0.135];
      parts.push({ geo: along(topPos as [number, number, number], eqPos as [number, number, number], 0.013, 6), bone: 'chest', team: false });
      parts.push({ geo: along(eqPos as [number, number, number], botPos as [number, number, number], 0.013, 6), bone: 'chest', team: false });
      if (tier >= 3 && i === plates - 1) {
        // Rear meridian dorsal spine strut flush outside rear crucible dome
        const rzOff = tier >= 4 ? -0.025 : 0;
        parts.push({ geo: along([0, 0.77, -0.115 + rzOff], [0, 0.7, -0.145 + rzOff], 0.014, 6), bone: 'chest', team: false });
        parts.push({ geo: along([0, 0.7, -0.145 + rzOff], [0, 0.63, -0.11 + rzOff], 0.014, 6), bone: 'chest', team: false });
      }
    } else {
      if (lod === 1 && tier >= 4) continue;
      const ang = tier >= 1 ? -0.95 + (i * 1.9) / Math.max(1, plates - 1) : -0.7 + (i * 1.5) / Math.max(1, plates - 1);
      const px = Math.sin(ang) * profile.panelOrbit;
      const pz = 0.04 + Math.cos(ang) * profile.panelDepth;
      const [pw, ph, pd] = profile.panelSize;
      parts.push({
        geo: tier >= 1 ? taperBox(pw * 0.85, ph, pw * 1.15, ph * 0.9, pd, px, 0.7, pz, 0, ang, 0) : box(pw, ph, pd, px, 0.7, pz, 0, ang, 0),
        bone: 'chest',
        team: tier >= 1 ? false : true,
      });
    }
  }
  const pipes = lod === 0 ? profile.conduits : 1;
  const seat = profile.seatedConduits ? profile.headDrop : 0;
  if (pipes > 0) {
    const tipZ = profile.seatedConduits ? 0.03 : 0.025;
    parts.push({ geo: along([0, 0.8, 0.03], [0, 0.98 - seat, tipZ], 0.012, lod === 0 ? 6 : 4), bone: 'chest', bone2: 'head', weight: 0.6, team: true });
  }
  if (pipes > 1 && lod === 0) {
    parts.push({ geo: along([0.08, 0.72, 0.08], [0.14, 0.7, 0.16], 0.01, 5), bone: 'chest', team: true });
  }
  if (pipes > 2 && lod === 0) {
    if (profile.yoke === 'basket') {
      const [yx, yy, yz] = profile.yokeAt;
      parts.push({ geo: along([-0.08, 0.72, 0.02], [yx * 0.55, yy + 0.08, yz], 0.014, 6), bone: 'chest', team: true });
    } else {
      parts.push({ geo: along([-0.06, 0.7, 0], [-0.16, 0.62, -0.06], 0.01, 5), bone: 'chest', team: true });
    }
  }
  if (pipes > 3 && lod === 0) {
    const from: [number, number, number] = profile.seatedConduits ? [0.02, 0.82, 0.05] : [0.02, 0.82, 0.08];
    const to: [number, number, number] = profile.seatedConduits ? [0.01, 0.98 - seat, 0.035] : [0.02, 0.98, 0.1];
    parts.push({ geo: along(from, to, 0.01, 5), bone: 'head', team: true });
  }
  head(parts, profile, lod);
}

function head(parts: Chunk[], profile: Profile, lod: 0 | 1): void {
  const seg = lod === 0 ? 8 : 5;
  const drop = profile.headDrop;
  const tier = profile.tier ?? 0;
  if (profile.head === 'cap') {
    parts.push({ geo: box(0.12, 0.08, 0.12, 0, 0.94 - drop, 0.02), bone: 'head', team: false });
    parts.push({ geo: sph(0.045, seg, 5, 0, 1.02 - drop, 0.03), bone: 'lamp', team: true });
    return;
  }
  parts.push({ geo: cyl(0.07, 0.09, 0.14, seg, 0, 0.96 - drop, 0.02), bone: 'head', team: false });
  if (tier >= 2) {
    // Directional hooded optic visor + rear heat louver cowls
    parts.push({ geo: taperBox(0.064, 0.036, 0.11, 0.054, 0.1, 0, 0.965 - drop, 0.07, 0.12, 0, 0), bone: 'head', team: false });
    parts.push({ geo: taperBox(0.05, 0.018, 0.082, 0.022, 0.04, 0, 0.955 - drop, 0.11, 0.1, 0, 0), bone: 'head', team: true });
    if (lod === 0) {
      parts.push({ geo: taperBox(0.022, 0.06, 0.03, 0.08, 0.06, -0.052, 0.96 - drop, -0.05, -0.15, -0.18, 0), bone: 'head', team: false });
      parts.push({ geo: taperBox(0.022, 0.06, 0.03, 0.08, 0.06, 0.052, 0.96 - drop, -0.05, -0.15, 0.18, 0), bone: 'head', team: false });
    }
  }
  parts.push({ geo: cyl(0.045, 0.06, 0.08, seg, 0, 1.06 - drop, 0.03), bone: 'lamp', team: true });
  if (profile.head === 'lantern' && lod === 0 && profile.lampStyle === 'pane') {
    parts.push({ geo: box(0.11, 0.09, 0.02, 0, 1.05 - drop, 0.07), bone: 'lamp', team: true });
    parts.push({ geo: torus(0.06, 0.012, 5, 8, 0, 1.1 - drop, 0.03, Math.PI / 2, 0, 0), bone: 'lamp', team: false });
  } else if (profile.head === 'lantern' && profile.lampStyle === 'core') {
    parts.push({ geo: sph(lod === 0 ? 0.042 : 0.04, lod === 0 ? 8 : 5, lod === 0 ? 6 : 4, 0, 1.02 - drop, 0.03), bone: 'lamp', team: true });
    if (lod === 0) parts.push({ geo: torus(0.055, 0.01, 5, 10, 0, 1.08 - drop, 0.03, Math.PI / 2, 0, 0), bone: 'lamp', team: false });
  } else if (lod === 0) {
    parts.push({ geo: cone(0.07, 0.08, seg, 0, 1.12 - drop, 0.03), bone: 'lamp', team: false });
  }
}

function yoke(parts: Chunk[], profile: Profile, lod: 0 | 1): void {
  const seg = lod === 0 ? 6 : 4;
  const tier = profile.tier ?? 0;
  if (profile.yoke === 'bar') {
    parts.push({ geo: box(0.28, 0.04, 0.06, -0.16, 0.64, -0.04), bone: 'yoke', team: false });
    parts.push({ geo: box(0.08, 0.12, 0.1, -0.28, 0.56, -0.06), bone: 'yoke', team: true });
    return;
  }
  const [yx, yy, yz] = profile.yokeAt;
  if (profile.yoke === 'basket') {
    const [hoopR, hoopT] = profile.hoopSeg;
    if (tier >= 5) {
      // Weld upper/lower arm struts & radial capture bracket claws to exact hoop circumference (R=0.12, ry=0.6)
      const pt = (theta: number, r = 0.116): [number, number, number] => [
        yx + Math.cos(0.6) * r * Math.cos(theta),
        yy + r * Math.sin(theta),
        yz - Math.sin(0.6) * r * Math.cos(theta),
      ];
      parts.push({ geo: along([-0.04, 0.66, 0.02], pt(0.55, 0.118), 0.02, seg), bone: 'yoke', team: false });
      parts.push({ geo: along([-0.02, 0.5, 0.04], pt(-0.55, 0.118), 0.016, seg), bone: 'yoke', team: false });
      parts.push({
        geo: torus(lod === 0 ? 0.12 : 0.11, lod === 0 ? 0.016 : 0.024, lod === 0 ? hoopR : 4, lod === 0 ? hoopT : 6, yx, yy, yz, 0, 0.6, Math.PI / 2),
        bone: 'yoke',
        team: false,
      });
      if (lod === 0) {
        parts.push({ geo: taperBox(0.065, 0.075, 0.075, 0.085, 0.08, -0.09, 0.65, 0.02), bone: 'yoke', team: false });
        for (const [theta, teamFlag] of [
          [1.55, false],
          [3.2, false],
          [4.85, true],
        ] as const) {
          const [cx, cy, cz] = pt(theta, 0.115);
          parts.push({ geo: taperBox(0.026, 0.032, 0.032, 0.038, 0.042, cx, cy, cz, 0, 0.6, theta), bone: 'yoke', team: teamFlag });
        }
      }
      parts.push({ geo: box(0.16, 0.02, 0.16, yx, yy - 0.08, yz), bone: 'load', team: true });
      return;
    }
    parts.push({ geo: along([-0.04, 0.66, 0.02], [yx + 0.08, yy + 0.08, yz], 0.02, seg), bone: 'yoke', team: false });
    parts.push({ geo: along([-0.02, 0.5, 0.04], [yx + 0.06, yy - 0.02, yz], 0.016, seg), bone: 'yoke', team: false });
    parts.push({
      geo: torus(lod === 0 ? 0.12 : 0.11, lod === 0 ? (tier >= 4 ? 0.016 : 0.02) : 0.024, lod === 0 ? hoopR : 4, lod === 0 ? hoopT : 6, yx, yy, yz, 0, 0.6, Math.PI / 2),
      bone: 'yoke',
      team: false,
    });
    if (tier >= 4 && lod === 0) {
      // Shoulder yoke gimbal mount + three anchored crystal-capture bracket claws bolted to ring
      parts.push({ geo: taperBox(0.065, 0.075, 0.075, 0.085, 0.08, -0.09, 0.65, 0.02), bone: 'yoke', team: false });
      parts.push({ geo: taperBox(0.036, 0.04, 0.042, 0.05, 0.06, yx + 0.07, yy + 0.075, yz), bone: 'yoke', team: false });
      parts.push({ geo: taperBox(0.024, 0.06, 0.03, 0.07, 0.028, yx, yy + 0.085, yz + 0.055, 0.4, 0.6, 0), bone: 'yoke', team: false });
      parts.push({ geo: taperBox(0.024, 0.06, 0.03, 0.07, 0.028, yx - 0.05, yy - 0.08, yz - 0.04, -0.35, 0.6, 0), bone: 'yoke', team: false });
      parts.push({ geo: taperBox(0.024, 0.045, 0.03, 0.055, 0.026, yx + 0.04, yy - 0.09, yz + 0.03, 0.25, 0.6, 0), bone: 'yoke', team: true });
    }
    parts.push({ geo: box(0.16, 0.02, 0.16, yx, yy - 0.08, yz), bone: 'load', team: true });
    if (profile.basketLiner && lod === 0) parts.push({ geo: torus(0.08, 0.012, 5, 8, yx, yy, yz, Math.PI / 2, 0, 0), bone: 'yoke', team: true });
    return;
  }
  parts.push({ geo: along([-0.02, 0.68, -0.02], [-0.22, 0.7, -0.08], 0.016, seg), bone: 'yoke', team: false });
  parts.push({ geo: along([-0.02, 0.62, 0.02], [-0.24, 0.52, -0.02], 0.014, seg), bone: 'yoke', team: false });
  parts.push({ geo: torus(0.09, lod === 0 ? 0.016 : 0.02, lod === 0 ? 6 : 4, lod === 0 ? 8 : 6, -0.3, 0.58, -0.08, 0, 0.4, Math.PI / 2), bone: 'yoke', team: false });
  parts.push({ geo: box(0.1, 0.025, 0.1, -0.3, 0.5, -0.08), bone: 'load', team: true });
}

function tool(parts: Chunk[], profile: Profile, lod: 0 | 1): void {
  const seg = lod === 0 ? 6 : 4;
  const tier = profile.tier ?? 0;
  parts.push({ geo: along([0.13, 0.7, 0.12], [0.05, 0.58, 0.46], lod === 0 ? 0.016 : 0.02, seg), bone: 'tool', team: false });
  if (profile.tool === 'rod') {
    parts.push({ geo: sph(0.03, seg, 4, 0.05, 0.58, 0.46), bone: 'tool', team: true });
    return;
  }
  if (tier >= 4) {
    // Articulated tool boom sheath, wrist cuff, and dual extraction pincer jaws around glowing core blade
    parts.push({ geo: taperBox(0.042, 0.038, 0.056, 0.048, 0.14, 0.11, 0.675, 0.21, 0.35, 0.22, 0), bone: 'tool', team: false });
    parts.push({ geo: taperBox(0.024, 0.016, 0.046, 0.02, 0.11, 0.038, 0.558, 0.49, 0.38, 0.22, 0), bone: 'tool', team: true });
    if (lod === 0) {
      parts.push({ geo: cyl(0.024, 0.024, 0.038, 8, 0.062, 0.6, 0.4, 0, 0, Math.PI / 2), bone: 'tool', team: false });
      parts.push({ geo: taperBox(0.016, 0.016, 0.024, 0.022, 0.095, 0.015, 0.562, 0.485, 0.38, 0.36, 0), bone: 'tool', team: false });
      parts.push({ geo: taperBox(0.016, 0.016, 0.024, 0.022, 0.095, 0.062, 0.555, 0.478, 0.38, 0.08, 0), bone: 'tool', team: false });
    }
    return;
  }
  parts.push({ geo: box(0.07, 0.012, 0.1, 0.04, 0.56, 0.5, 0.4, 0.2, 0), bone: 'tool', team: true });
  if (profile.tool === 'iron' && lod === 0) {
    parts.push({ geo: box(0.045, 0.045, 0.08, 0.1, 0.69, 0.2), bone: 'tool', team: false });
    parts.push({ geo: cone(0.02, 0.08, 5, 0.02, 0.54, 0.56, Math.PI / 2, 0, 0), bone: 'tool', team: true });
  }
}

function loadCrystal(parts: Chunk[], profile: Profile, lod: 0 | 1): void {
  const size = lod === 0 ? profile.crystalSize : profile.crystalSize * 0.85;
  const geo = new THREE.OctahedronGeometry(size, lod === 0 ? 1 : 0);
  geo.translate(...profile.crystalAt);
  parts.push({ geo, bone: 'load', team: true });
  if (lod === 0 && profile.yoke === 'basket') {
    const chip = new THREE.OctahedronGeometry(size * 0.45, 0);
    chip.translate(profile.crystalAt[0] + 0.06, profile.crystalAt[1] + 0.04, profile.crystalAt[2] - 0.04);
    parts.push({ geo: chip, bone: 'load', team: true });
  }
}

function buildClips(profile: Profile): THREE.AnimationClip[] {
  const refine = (profile.tier ?? 0) >= 5;
  return [
    clipIdle(profile),
    clipWalk('walk', 0.8, profile.walkStride, profile.bob, refine),
    clipWalk('run', 0.48, profile.walkStride * 1.35, profile.bob * 1.8, refine),
    clipGather(profile),
    clipBuild(profile),
    clipWork(),
    ...buildDeathClips(refine),
    clipAttack(refine),
  ];
}

function clipIdle(profile: Profile): THREE.AnimationClip {
  const times = frames(2);
  const n = times.length;
  const chest: Array<[number, number, number]> = [];
  const head: Array<[number, number, number]> = [];
  const tool: Array<[number, number, number]> = [];
  const pelvis: number[] = [];
  const lamp: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const breath = Math.sin(t * Math.PI * 2);
    chest.push([breath * 0.05, 0, 0]);
    head.push([0, Math.sin(t * Math.PI * 2) * 0.18, 0]);
    tool.push([0.05, 0, Math.sin(t * Math.PI * 4) * 0.08]);
    pelvis.push(0, WORLD.pelvis[1] + breath * profile.bob * 0.6, 0);
    const s = 1 + breath * 0.05;
    lamp.push(s, s, s);
  }
  return new THREE.AnimationClip('idle', 2, [
    quatTrack('chest', times, chest),
    quatTrack('head', times, head),
    quatTrack('tool', times, tool),
    posTrack('pelvis', times, pelvis),
    scaleTrack('lamp', times, lamp),
    hiddenLoad(times),
  ]);
}

function clipWalk(name: string, duration: number, _stride: number, bob: number, refine: boolean): THREE.AnimationClip {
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
  const yokeRot: Array<[number, number, number]> = [];
  const tool: Array<[number, number, number]> = [];
  const pelvis: number[] = [];
  const pelvisRot: Array<[number, number, number]> = [];
  const gait = {
    stanceFrac: isRun ? 0.44 : 0.50,
    halfStride: isRun ? 0.22 : 0.19,
    centerZ: 0.025,
    restY: WORLD.footL[1],
    lift: isRun ? 0.12 : 0.095,
    heelStrikePitch: -0.18,
    toeOffPitch: 0.26,
  };
  const hipOffsetY = WORLD.hipL[1] - WORLD.pelvis[1];
  const hipOffsetZ = WORLD.hipL[2] - WORLD.pelvis[2];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const left = sampleFootCycle(t, gait);
    const right = sampleFootCycle(t + 0.5, gait);
    const pelvisZ = WORLD.pelvis[2];
    const hipZ = pelvisZ + hipOffsetZ;
    // Inverted-pendulum vertical bounce: lowest at double-support/contact, highest at mid-stance.
    const pendulum = 0.5 - 0.5 * Math.cos(t * Math.PI * 4);
    let desiredHipY = WORLD.hipL[1] - 0.028 + pendulum * (bob * 1.15);
    const maxReachL = maxHipYForReach(WORLD.hipL, WORLD.kneeL, WORLD.footL, hipZ, left.z, left.y, 0.992);
    const maxReachR = maxHipYForReach(WORLD.hipR, WORLD.kneeR, WORLD.footR, hipZ, right.z, right.y, 0.992);
    if (left.stance) desiredHipY = Math.min(desiredHipY, maxReachL);
    if (right.stance) desiredHipY = Math.min(desiredHipY, maxReachR);
    desiredHipY = Math.min(desiredHipY, maxReachL, maxReachR);
    const pelvisY = desiredHipY - hipOffsetY;
    const pelvisX = Math.sin(t * Math.PI * 2) * (isRun ? 0.015 : 0.012);

    const ikL = solveSagittalLegIK(WORLD.hipL, WORLD.kneeL, WORLD.footL, desiredHipY, hipZ, left.y, left.z, -1, left.pitch);
    const ikR = solveSagittalLegIK(WORLD.hipR, WORLD.kneeR, WORLD.footR, desiredHipY, hipZ, right.y, right.z, -1, right.pitch);
    hipL.push([ikL.hipRx, 0, 0]);
    kneeL.push([ikL.kneeRx, 0, 0]);
    footL.push([ikL.footRx, 0, 0]);
    hipR.push([ikR.hipRx, 0, 0]);
    kneeR.push([ikR.kneeRx, 0, 0]);
    footR.push([ikR.footRx, 0, 0]);

    const sway = Math.sin(t * Math.PI * 2);
    const doubleSway = Math.sin(t * Math.PI * 4);
    chest.push([isRun ? 0.14 : 0.07, sway * 0.16, doubleSway * 0.035]);
    head.push([isRun ? -0.1 : -0.05, -sway * 0.12, -doubleSway * 0.025]);
    yokeRot.push([0, -sway * 0.08, -doubleSway * 0.04]);
    tool.push([0.16 + doubleSway * 0.09, 0, 0]);
    pelvis.push(pelvisX, pelvisY, pelvisZ);
    // Keep pelvis unrotated so hip joints stay strictly sagittal and planted soles stay flat on the ground.
    pelvisRot.push([0, 0, 0]);
  }
  const tracks: THREE.KeyframeTrack[] = [
    quatTrack('hipL', times, hipL),
    quatTrack('hipR', times, hipR),
    quatTrack('kneeL', times, kneeL),
    quatTrack('kneeR', times, kneeR),
    quatTrack('footL', times, footL),
    quatTrack('footR', times, footR),
    quatTrack('chest', times, chest),
    quatTrack('tool', times, tool),
    quatTrack('pelvis', times, pelvisRot),
    posTrack('pelvis', times, pelvis),
    hiddenLoad(times),
  ];
  if (refine) tracks.push(quatTrack('head', times, head), quatTrack('yoke', times, yokeRot));
  return new THREE.AnimationClip(name, duration, tracks);
}

function clipGather(profile: Profile): THREE.AnimationClip {
  const duration = 2.4;
  const times = frames(duration);
  const n = times.length;
  const pelvis: number[] = [];
  const pelvisRot: Array<[number, number, number]> = [];
  const chest: Array<[number, number, number]> = [];
  const kneeL: Array<[number, number, number]> = [];
  const kneeR: Array<[number, number, number]> = [];
  const hipL: Array<[number, number, number]> = [];
  const hipR: Array<[number, number, number]> = [];
  const tool: Array<[number, number, number]> = [];
  const load: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const crouch = bell(t, 0.08, 0.78);
    const reach = bell(t, 0.22, 0.62);
    const show = smooth(t, 0.48, 0.66);
    pelvis.push(0, WORLD.pelvis[1] - crouch * profile.gatherDip, crouch * 0.03);
    pelvisRot.push([crouch * 0.2, 0, 0]);
    chest.push([crouch * 0.45, reach * 0.1, 0]);
    kneeL.push([crouch * 0.95, 0, 0]);
    kneeR.push([crouch * 0.95, 0, 0]);
    hipL.push([crouch * 0.35, 0, 0]);
    hipR.push([crouch * 0.35, 0, 0]);
    tool.push([0.1 + reach * 1.15, 0, reach * -0.15]);
    const s = 0.02 + show * 0.98;
    load.push(s, s, s);
  }
  return new THREE.AnimationClip('gather', duration, [
    posTrack('pelvis', times, pelvis),
    quatTrack('pelvis', times, pelvisRot),
    quatTrack('chest', times, chest),
    quatTrack('kneeL', times, kneeL),
    quatTrack('kneeR', times, kneeR),
    quatTrack('hipL', times, hipL),
    quatTrack('hipR', times, hipR),
    quatTrack('tool', times, tool),
    scaleTrack('load', times, load),
  ]);
}

function clipBuild(profile: Profile): THREE.AnimationClip {
  const duration = 1;
  const times = frames(duration);
  const n = times.length;
  const tool: Array<[number, number, number]> = [];
  const chest: Array<[number, number, number]> = [];
  const head: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const raised = t < 0.62 ? t / 0.62 : 1 - (t - 0.62) / 0.38;
    const down = (1 - raised) * profile.buildSwing;
    tool.push([-0.35 + down, 0, 0]);
    chest.push([down * 0.15, 0, 0]);
    head.push([down * 0.2, 0, 0]);
  }
  return new THREE.AnimationClip('build', duration, [
    quatTrack('tool', times, tool),
    quatTrack('chest', times, chest),
    quatTrack('head', times, head),
    hiddenLoad(times),
  ]);
}

function clipWork(): THREE.AnimationClip {
  const times = frames(1.4);
  const n = times.length;
  const tool: Array<[number, number, number]> = [];
  const chest: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const a = t * Math.PI * 2;
    tool.push([0.25 + Math.sin(a) * 0.35, 0, Math.cos(a) * 0.4]);
    chest.push([0.08, Math.sin(a) * 0.08, 0]);
  }
  return new THREE.AnimationClip('work', 1.4, [
    quatTrack('tool', times, tool),
    quatTrack('chest', times, chest),
    hiddenLoad(times),
  ]);
}

function localOff(bone: BoneName, dx: number, dy: number, dz: number): [number, number, number] {
  const p = PARENT[bone];
  const w = WORLD[bone];
  const pw = p ? WORLD[p] : [0, 0, 0];
  return [w[0] - pw[0] + dx, w[1] - pw[1] + dy, w[2] - pw[2] + dz];
}

function buildDeathClips(refine: boolean): THREE.AnimationClip[] {
  const dur = 1.25;
  const times = frames(dur);
  const n = times.length;
  const explodeAt = DEATH_EXPLODE_AT.courier;

  // 1. death — Forward kneel & faceplant
  const fwdClip = (() => {
    const pelvisPos: number[] = [];
    const pelvisRot: Array<[number, number, number]> = [];
    const chest: Array<[number, number, number]> = [];
    const head: Array<[number, number, number]> = [];
    const hipL: Array<[number, number, number]> = [];
    const hipR: Array<[number, number, number]> = [];
    const kneeL: Array<[number, number, number]> = [];
    const kneeR: Array<[number, number, number]> = [];
    const footL: Array<[number, number, number]> = [];
    const footR: Array<[number, number, number]> = [];
    const tool: Array<[number, number, number]> = [];
    const yoke: Array<[number, number, number]> = [];
    const lamp: number[] = [];
    for (let i = 0; i < n; i++) {
      const t = times[i];
      const f = impactFall(t, 0.08, 0.62, 0.1);
      pelvisPos.push(0, WORLD.pelvis[1] - f * 0.14, f * 0.08);
      pelvisRot.push([f * 1.08, 0, f * 0.06]);
      chest.push([f * 0.25, f * 0.12, f * 0.08]);
      head.push([-f * 0.18, f * 0.18, 0]);
      hipL.push([-f * 0.72, 0, f * 0.18]);
      hipR.push([-f * 0.65, 0, -f * 0.18]);
      kneeL.push([f * 1.05, 0, 0]);
      kneeR.push([f * 0.95, 0, 0]);
      footL.push([f * 0.25, 0, 0]);
      footR.push([f * 0.25, 0, 0]);
      tool.push([f * 0.75, 0, f * 0.55]);
      yoke.push([f * 0.22, f * 0.18, -f * 0.16]);
      const ls = Math.max(0.08, 1 - smooth(t, 0.45, 0.95) * 0.92);
      lamp.push(ls, ls, ls);
    }
    return new THREE.AnimationClip('death', dur, [
      posTrack('pelvis', times, pelvisPos),
      quatTrack('pelvis', times, pelvisRot),
      quatTrack('chest', times, chest),
      quatTrack('head', times, head),
      quatTrack('hipL', times, hipL),
      quatTrack('hipR', times, hipR),
      quatTrack('kneeL', times, kneeL),
      quatTrack('kneeR', times, kneeR),
      quatTrack('footL', times, footL),
      quatTrack('footR', times, footR),
      quatTrack('tool', times, tool),
      quatTrack('yoke', times, yoke),
      scaleTrack('lamp', times, lamp),
      hiddenLoad(times),
    ]);
  })();

  // 2. death_2 — Backward blowback sprawl
  const backClip = (() => {
    const pelvisPos: number[] = [];
    const pelvisRot: Array<[number, number, number]> = [];
    const chest: Array<[number, number, number]> = [];
    const head: Array<[number, number, number]> = [];
    const hipL: Array<[number, number, number]> = [];
    const hipR: Array<[number, number, number]> = [];
    const kneeL: Array<[number, number, number]> = [];
    const kneeR: Array<[number, number, number]> = [];
    const tool: Array<[number, number, number]> = [];
    const yoke: Array<[number, number, number]> = [];
    const lamp: number[] = [];
    for (let i = 0; i < n; i++) {
      const t = times[i];
      const f = impactFall(t, 0.05, 0.58, 0.09);
      const kick = bell(t, 0.05, 0.65);
      pelvisPos.push(0, WORLD.pelvis[1] - f * 0.27 + kick * 0.08, -f * 0.14);
      pelvisRot.push([-f * 1.42, f * 0.1, 0]);
      chest.push([-f * 0.08, -f * 0.12, 0]);
      head.push([-f * 0.22, -f * 0.35, f * 0.18]);
      hipL.push([-kick * 0.55 - f * 0.12, 0, -f * 0.2]);
      hipR.push([-kick * 0.35 - f * 0.08, 0, f * 0.22]);
      kneeL.push([kick * 0.72 + f * 0.18, 0, 0]);
      kneeR.push([kick * 0.58 + f * 0.28, 0, 0]);
      tool.push([-f * 0.85, f * 0.25, -f * 0.65]);
      yoke.push([-f * 0.15, -f * 0.22, f * 0.2]);
      const ls = Math.max(0.08, 1 - smooth(t, 0.35, 0.85) * 0.92);
      lamp.push(ls, ls, ls);
    }
    return new THREE.AnimationClip('death_2', dur, [
      posTrack('pelvis', times, pelvisPos),
      quatTrack('pelvis', times, pelvisRot),
      quatTrack('chest', times, chest),
      quatTrack('head', times, head),
      quatTrack('hipL', times, hipL),
      quatTrack('hipR', times, hipR),
      quatTrack('kneeL', times, kneeL),
      quatTrack('kneeR', times, kneeR),
      quatTrack('tool', times, tool),
      quatTrack('yoke', times, yoke),
      scaleTrack('lamp', times, lamp),
      hiddenLoad(times),
    ]);
  })();

  // 3. death_3 — Spin-out side collapse
  const spinClip = (() => {
    const pelvisPos: number[] = [];
    const pelvisRot: Array<[number, number, number]> = [];
    const chest: Array<[number, number, number]> = [];
    const head: Array<[number, number, number]> = [];
    const hipL: Array<[number, number, number]> = [];
    const hipR: Array<[number, number, number]> = [];
    const kneeL: Array<[number, number, number]> = [];
    const kneeR: Array<[number, number, number]> = [];
    const tool: Array<[number, number, number]> = [];
    const yoke: Array<[number, number, number]> = [];
    const lamp: number[] = [];
    for (let i = 0; i < n; i++) {
      const t = times[i];
      const f = impactFall(t, 0.08, 0.72, 0.08);
      const spin = smooth(t, 0.02, 0.68);
      pelvisPos.push(f * 0.08, WORLD.pelvis[1] + f * 0.04, 0);
      pelvisRot.push([f * 0.10, spin * 2.05, f * 1.38]);
      chest.push([f * 0.18, f * 0.18, f * 0.10]);
      head.push([f * 0.16, -f * 0.25, f * 0.14]);
      hipL.push([-f * 0.58, 0, f * 0.20]);
      hipR.push([-f * 0.20, 0, -f * 0.16]);
      kneeL.push([f * 1.05, 0, 0]);
      kneeR.push([f * 0.62, 0, 0]);
      tool.push([f * 0.32, 0, f * 0.45]);
      yoke.push([f * 0.18, 0, -f * 0.32]);
      const ls = Math.max(0.08, 1 - smooth(t, 0.4, 0.9) * 0.92);
      lamp.push(ls, ls, ls);
    }
    return new THREE.AnimationClip('death_3', dur, [
      posTrack('pelvis', times, pelvisPos),
      quatTrack('pelvis', times, pelvisRot),
      quatTrack('chest', times, chest),
      quatTrack('head', times, head),
      quatTrack('hipL', times, hipL),
      quatTrack('hipR', times, hipR),
      quatTrack('kneeL', times, kneeL),
      quatTrack('kneeR', times, kneeR),
      quatTrack('tool', times, tool),
      quatTrack('yoke', times, yoke),
      scaleTrack('lamp', times, lamp),
      hiddenLoad(times),
    ]);
  })();

  // 4. death_4 — Electrical power-down slump
  const slumpClip = (() => {
    const pelvisPos: number[] = [];
    const pelvisRot: Array<[number, number, number]> = [];
    const chest: Array<[number, number, number]> = [];
    const head: Array<[number, number, number]> = [];
    const hipL: Array<[number, number, number]> = [];
    const hipR: Array<[number, number, number]> = [];
    const kneeL: Array<[number, number, number]> = [];
    const kneeR: Array<[number, number, number]> = [];
    const tool: Array<[number, number, number]> = [];
    const yoke: Array<[number, number, number]> = [];
    const lamp: number[] = [];
    for (let i = 0; i < n; i++) {
      const t = times[i];
      const jitter = t < 0.32 ? Math.sin(t * 72) * (1 - t / 0.32) : 0;
      const slump = impactFall(t, 0.24, 0.85, 0.05);
      pelvisPos.push(jitter * 0.018, WORLD.pelvis[1] - slump * 0.10, -slump * 0.04);
      pelvisRot.push([slump * 0.14, jitter * 0.08, slump * -0.10]);
      chest.push([slump * 0.42 + jitter * 0.08, slump * -0.18, slump * -0.08]);
      head.push([slump * 0.58 + jitter * 0.14, slump * 0.24, slump * 0.18]);
      hipL.push([-slump * 0.95, 0, slump * 0.20]);
      hipR.push([-slump * 0.85, 0, -slump * 0.20]);
      kneeL.push([slump * 1.35, 0, 0]);
      kneeR.push([slump * 1.25, 0, 0]);
      tool.push([slump * 0.58 + jitter * 0.22, 0, slump * 0.24]);
      yoke.push([slump * 0.32, 0, -slump * 0.22]);
      const flicker = t < 0.32 ? 0.4 + 0.6 * Math.abs(Math.sin(t * 58)) : Math.max(0.06, 1 - smooth(t, 0.32, 0.65) * 0.94);
      lamp.push(flicker, flicker, flicker);
    }
    return new THREE.AnimationClip('death_4', dur, [
      posTrack('pelvis', times, pelvisPos),
      quatTrack('pelvis', times, pelvisRot),
      quatTrack('chest', times, chest),
      quatTrack('head', times, head),
      quatTrack('hipL', times, hipL),
      quatTrack('hipR', times, hipR),
      quatTrack('kneeL', times, kneeL),
      quatTrack('kneeR', times, kneeR),
      quatTrack('tool', times, tool),
      quatTrack('yoke', times, yoke),
      scaleTrack('lamp', times, lamp),
      hiddenLoad(times),
    ]);
  })();

  // 5. death_explode — Crucible overpressure detonation
  const explodeClip = (() => {
    const pelvisPos: number[] = [];
    const pelvisRot: Array<[number, number, number]> = [];
    const chestPos: number[] = [];
    const chestScale: number[] = [];
    const headPos: number[] = [];
    const headRot: Array<[number, number, number]> = [];
    const lampScale: number[] = [];
    const toolPos: number[] = [];
    const toolRot: Array<[number, number, number]> = [];
    const yokePos: number[] = [];
    const yokeRot: Array<[number, number, number]> = [];
    const hipL: Array<[number, number, number]> = [];
    const hipR: Array<[number, number, number]> = [];
    const kneeL: Array<[number, number, number]> = [];
    const kneeR: Array<[number, number, number]> = [];
    const dropOffset = WORLD.pelvis[1] - 0.28;
    for (let i = 0; i < n; i++) {
      const t = times[i];
      const pre = t < explodeAt;
      const vib = pre ? Math.sin(t * 88) * 0.02 * (t / explodeAt) : 0;
      const swell = pre ? 1 + (t / explodeAt) * 0.36 : 0.72;
      const tau = Math.max(0, t - explodeAt);
      const drop = impactFall(t, explodeAt, explodeAt + 0.34, 0.09);

      pelvisPos.push(vib, WORLD.pelvis[1] - drop * dropOffset, -drop * 0.06);
      pelvisRot.push([-drop * 0.25, 0, vib * 1.4]);
      hipL.push([-drop * 0.85, 0, drop * 0.48]);
      hipR.push([-drop * 0.72, 0, -drop * 0.46]);
      kneeL.push([drop * 1.15, 0, 0]);
      kneeR.push([drop * 1.05, 0, 0]);

      chestPos.push(...localOff('chest', 0, -drop * 0.08, 0));
      chestScale.push(swell, swell, swell);

      const hOff = ballisticOffset(tau, -0.42, 2.25, 0.68, 0.22);
      headPos.push(...localOff('head', hOff[0], hOff[1], hOff[2]));
      headRot.push([tau * 5.2, tau * 2.8, tau * 3.1]);
      const ls = pre ? 1 + (t / explodeAt) * 0.95 : Math.max(0.05, 1.8 - tau * 4.5);
      lampScale.push(ls, ls, ls);

      const tOff = ballisticOffset(tau, 1.05, 1.75, 0.72, 0.12);
      toolPos.push(...localOff('tool', tOff[0], tOff[1], tOff[2]));
      toolRot.push([tau * 6.4, tau * -2.2, tau * 5.1]);

      const yOff = ballisticOffset(tau, -1.02, 1.65, -0.68, 0.10);
      yokePos.push(...localOff('yoke', yOff[0], yOff[1], yOff[2]));
      yokeRot.push([tau * -4.2, tau * 4.8, tau * 3.6]);
    }
    if (refine) {
      return new THREE.AnimationClip('death_explode', dur, [
        posTrack('pelvis', times, pelvisPos),
        quatTrack('pelvis', times, pelvisRot),
        posTrack('chest', times, chestPos),
        scaleTrack('chest', times, chestScale),
        posTrack('head', times, headPos),
        quatTrack('head', times, headRot),
        scaleTrack('lamp', times, lampScale),
        posTrack('tool', times, toolPos),
        quatTrack('tool', times, toolRot),
        posTrack('yoke', times, yokePos),
        quatTrack('yoke', times, yokeRot),
        quatTrack('hipL', times, hipL),
        quatTrack('hipR', times, hipR),
        quatTrack('kneeL', times, kneeL),
        quatTrack('kneeR', times, kneeR),
        hiddenLoad(times),
      ]);
    }
    return new THREE.AnimationClip('death_explode', dur, [
      posTrack('pelvis', times, pelvisPos),
      quatTrack('pelvis', times, pelvisRot),
      scaleTrack('chest', times, chestScale),
      posTrack('head', times, headPos),
      quatTrack('head', times, headRot),
      posTrack('tool', times, toolPos),
      quatTrack('tool', times, toolRot),
      posTrack('yoke', times, yokePos),
      quatTrack('yoke', times, yokeRot),
      quatTrack('hipL', times, hipL),
      quatTrack('hipR', times, hipR),
      quatTrack('kneeL', times, kneeL),
      quatTrack('kneeR', times, kneeR),
      hiddenLoad(times),
    ]);
  })();

  return [fwdClip, backClip, spinClip, slumpClip, explodeClip];
}

function clipAttack(refine: boolean): THREE.AnimationClip {
  const times = frames(0.7);
  const n = times.length;
  const tool: Array<[number, number, number]> = [];
  const chest: Array<[number, number, number]> = [];
  const yoke: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const jab = Math.sin(t * Math.PI);
    if (refine) {
      const wind = bell(t, 0, 0.38);
      const hit = bell(t, 0.28, 0.85);
      tool.push([-0.38 * wind + 0.72 * hit, hit * -0.28, hit * 0.25]);
      chest.push([-wind * 0.1 + hit * 0.24, wind * 0.18 - hit * 0.34, 0]);
      yoke.push([hit * 0.1, hit * -0.22, -hit * 0.18]);
    } else {
      tool.push([0.2 - jab * 0.9, 0, 0]);
      chest.push([jab * 0.25, 0, 0]);
    }
  }
  const tracks: THREE.KeyframeTrack[] = [
    quatTrack('tool', times, tool),
    quatTrack('chest', times, chest),
    hiddenLoad(times),
  ];
  if (refine) tracks.push(quatTrack('yoke', times, yoke));
  return new THREE.AnimationClip('attack', 0.7, tracks);
}

function hiddenLoad(times: number[]): THREE.VectorKeyframeTrack {
  const values: number[] = [];
  for (let i = 0; i < times.length; i++) values.push(0.001, 0.001, 0.001);
  return scaleTrack('load', times, values);
}
