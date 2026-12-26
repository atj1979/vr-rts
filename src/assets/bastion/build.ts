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
  quatListTrack,
  quatTrack,
  sampleFootCycle,
  scaleTrack,
  smooth,
  solve3DLegIK,
  sph,
  taperBox,
  torus,
  type BuiltModel,
  type Chunk as KitChunk,
} from '../rigkit.ts';

export const BASTION_VERSIONS: readonly string[] = ['v1', 'v2', 'v3', 'v4', 'v5'];

interface BastionProfile {
  tier: number;
  hullHex: string;
  hullAccent: string;
  metalness: number;
  roughness: number;
  glassRough: number;
  glow: number;
}

const PROFILES: Record<string, BastionProfile> = {
  v1: {
    tier: 1,
    hullHex: '#8d96a2',
    hullAccent: '#b48cff',
    metalness: 0.7,
    roughness: 0.36,
    glassRough: 0.1,
    glow: 1.38,
  },
  v2: {
    tier: 2,
    hullHex: '#a4aeb9',
    hullAccent: '#ffb84d',
    metalness: 0.54,
    roughness: 0.35,
    glassRough: 0.09,
    glow: 1.45,
  },
  v3: {
    tier: 3,
    hullHex: '#a9b3be',
    hullAccent: '#ffb84d',
    metalness: 0.5,
    roughness: 0.34,
    glassRough: 0.08,
    glow: 1.5,
  },
  v4: {
    tier: 4,
    hullHex: '#a2acb7',
    hullAccent: '#ffb84d',
    metalness: 0.44,
    roughness: 0.38,
    glassRough: 0.08,
    glow: 1.52,
  },
  v5: {
    tier: 5,
    hullHex: '#9fa9b5',
    hullAccent: '#ffb84d',
    metalness: 0.41,
    roughness: 0.41,
    glassRough: 0.08,
    glow: 1.54,
  },
};

const BONES = [
  'root',
  'chassis',
  'torso',
  'head',
  'armL',
  'armR',
  'legFL',
  'kneeFL',
  'footFL',
  'legFR',
  'kneeFR',
  'footFR',
  'legBL',
  'kneeBL',
  'footBL',
  'legBR',
  'kneeBR',
  'footBR',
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
  kneeFL: 'legFL',
  footFL: 'kneeFL',
  legFR: 'chassis',
  kneeFR: 'legFR',
  footFR: 'kneeFR',
  legBL: 'chassis',
  kneeBL: 'legBL',
  footBL: 'kneeBL',
  legBR: 'chassis',
  kneeBR: 'legBR',
  footBR: 'kneeBR',
};

const WORLD: Record<BoneName, [number, number, number]> = {
  root: [0, 0, 0],
  chassis: [0, 0.28, 0],
  torso: [0, 0.52, 0],
  head: [0, 0.78, 0.04],
  armL: [-0.34, 0.56, 0.08],
  armR: [0.34, 0.56, 0.08],
  legFL: [-0.22, 0.27, 0.19],
  kneeFL: [-0.36, 0.20, 0.28],
  footFL: [-0.34, 0.032, 0.27],
  legFR: [0.22, 0.27, 0.19],
  kneeFR: [0.36, 0.20, 0.28],
  footFR: [0.34, 0.032, 0.27],
  legBL: [-0.22, 0.27, -0.19],
  kneeBL: [-0.36, 0.20, -0.28],
  footBL: [-0.34, 0.032, -0.27],
  legBR: [0.22, 0.27, -0.19],
  kneeBR: [0.36, 0.20, -0.28],
  footBR: [0.34, 0.032, -0.27],
};

export function buildBastion(version = 'v1'): BuiltModel {
  const profile = PROFILES[version];
  if (!profile) throw new Error(`Unknown bastion version ${version}`);
  const { bones, index } = makeSkeleton(BONES, PARENT, WORLD);
  const materials = makeUnitMaterials({
    hullHex: profile.hullHex,
    hullAccent: profile.hullAccent,
    metalness: profile.metalness,
    roughness: profile.roughness,
    glassRough: profile.glassRough,
    glow: profile.glow,
    glassPattern: 'kiln',
  });
  const attachments: AttachmentMap = { ...ATTACHMENTS.bastion };
  return assembleSkinnedUnit({
    id: 'bastion',
    version,
    bones,
    index,
    lod0Parts: profile.tier === 1 ? buildV1(false) : profile.tier === 2 ? buildV2(false) : buildV3Plus(profile, false),
    lod1Parts: profile.tier === 1 ? buildV1(true) : profile.tier === 2 ? buildV2(true) : buildV3Plus(profile, true),
    materials,
    clips: buildClips(profile.tier),
    attachments,
    footprint: [1, 1],
  });
}

function buildV1(low: boolean): Chunk[] {
  const seg = low ? 6 : 10;
  const parts: Chunk[] = [];
  const push = (geo: THREE.BufferGeometry, bone: BoneName, team: boolean) => {
    parts.push({ geo, bone, team });
  };

  push(taperBox(0.46, 0.36, 0.16, 0.46, 0.36, 0, 0.28, 0, 0, 0, 0), 'chassis', false);
  push(cyl(0.18, 0.22, 0.12, seg, 0, 0.38, 0, 0, 0, 0), 'chassis', false);

  const legs: Array<[BoneName, BoneName, BoneName, number, number]> = [
    ['legFL', 'kneeFL', 'footFL', -1, 1],
    ['legFR', 'kneeFR', 'footFR', 1, 1],
    ['legBL', 'kneeBL', 'footBL', -1, -1],
    ['legBR', 'kneeBR', 'footBR', 1, -1],
  ];
  for (const [hipBone, kneeBone, footBone, sx, sz] of legs) {
    const hx = sx * 0.24;
    const hz = sz * 0.2;
    const kx = sx * 0.34;
    const kz = sz * 0.28;
    const fx = sx * 0.32;
    const fz = sz * 0.26;
    parts.push({ geo: along([hx, 0.26, hz], [kx, 0.18, kz], 0.068, seg), bone: hipBone, team: false });
    parts.push({ geo: along([kx, 0.18, kz], [fx, 0.04, fz], 0.062, seg), bone: kneeBone, team: false });
    push(taperBox(0.13, 0.16, 0.06, 0.16, 0.18, fx, 0.035, fz, 0, 0, 0), footBone, false);
    if (!low) {
      push(sph(0.068, 6, 5, kx, 0.18, kz), kneeBone, true);
    }
  }

  push(taperBox(0.58, 0.44, 0.34, 0.44, 0.36, 0, 0.56, -0.02, 0, 0, 0), 'torso', false);
  push(box(0.32, 0.22, 0.12, 0, 0.56, 0.18, 0, 0, 0), 'torso', true);
  push(torus(0.14, 0.028, low ? 5 : 8, low ? 10 : 16, 0, 0.56, 0.21, 0, 0, 0), 'torso', false);
  for (const sx of [-1, 1] as const) {
    push(cyl(0.065, 0.085, 0.26, seg, sx * 0.18, 0.78, -0.14, -0.18, 0, 0), 'torso', false);
    if (!low) {
      push(cone(0.055, 0.1, 5, sx * 0.18, 0.93, -0.17, -0.18, 0, 0), 'torso', true);
    }
  }

  push(taperBox(0.28, 0.2, 0.18, 0.28, 0.22, 0, 0.8, 0.04, 0, 0, 0), 'head', false);
  push(box(0.22, 0.07, 0.09, 0, 0.8, 0.15, 0, 0, 0), 'head', true);
  if (!low) {
    push(cone(0.045, 0.14, 4, 0, 0.95, 0.02, 0, 0, 0), 'head', true);
  }

  for (const [sx, bone] of [[-1, 'armL'], [1, 'armR']] as const) {
    const ax = sx * 0.38;
    push(taperBox(0.18, 0.22, 0.2, 0.24, 0.24, ax, 0.62, 0.04, 0, 0, sx * -0.18), bone, false);
    push(box(0.08, 0.14, 0.16, ax + sx * 0.06, 0.62, 0.05, 0, 0, sx * -0.18), bone, true);
    push(cyl(0.055, 0.065, 0.28, seg, ax + sx * 0.03, 0.44, 0.18, 0.55, 0, 0), bone, false);
    push(taperBox(0.18, 0.22, 0.24, 0.24, 0.22, ax + sx * 0.02, 0.34, 0.32, 0.15, 0, 0), bone, false);
    push(box(0.16, 0.16, 0.12, ax + sx * 0.02, 0.32, 0.42, 0.15, 0, 0), bone, true);
    if (!low) {
      push(torus(0.085, 0.018, 5, 10, ax + sx * 0.02, 0.42, 0.26, Math.PI / 2, 0, 0), bone, true);
    }
  }

  return parts;
}

function buildV2(low: boolean): Chunk[] {
  const seg = low ? 5 : 10;
  const parts: Chunk[] = [];
  const push = (geo: THREE.BufferGeometry, bone: BoneName, team: boolean) => {
    parts.push({ geo, bone, team });
  };

  // Sculpted armored octagonal lower pelvis + waist turret ring
  push(cyl(0.24, 0.29, 0.14, low ? 6 : 8, 0, 0.27, 0, 0, Math.PI / 8, 0), 'chassis', false);
  push(taperBox(0.26, 0.16, 0.14, 0.36, 0.22, 0, 0.24, 0.14, 0.2, 0, 0), 'chassis', false);
  push(cyl(0.19, 0.23, 0.11, seg, 0, 0.38, 0, 0, 0, 0), 'chassis', false);
  if (!low) {
    push(torus(0.21, 0.022, 6, 14, 0, 0.38, 0, Math.PI / 2, 0, 0), 'chassis', true);
  }

  // Heavy articulated quad walker legs with armored thigh shields, glowing knee drums & splayed anchor toes
  const legs: Array<[BoneName, BoneName, BoneName, number, number]> = [
    ['legFL', 'kneeFL', 'footFL', -1, 1],
    ['legFR', 'kneeFR', 'footFR', 1, 1],
    ['legBL', 'kneeBL', 'footBL', -1, -1],
    ['legBR', 'kneeBR', 'footBR', 1, -1],
  ];
  for (const [hipBone, kneeBone, footBone, sx, sz] of legs) {
    const hx = sx * 0.22;
    const hz = sz * 0.19;
    const kx = sx * 0.35;
    const kz = sz * 0.28;
    const fx = sx * 0.34;
    const fz = sz * 0.27;
    parts.push({ geo: along([hx, 0.27, hz], [kx, 0.2, kz], 0.072, low ? 4 : 8), bone: hipBone, team: false });
    parts.push({ geo: along([kx, 0.2, kz], [fx, 0.05, fz], 0.068, low ? 4 : 8), bone: kneeBone, team: false });
    // Beveled armored shin greave & splayed siege foot
    if (!low) {
      push(taperBox(0.105, 0.11, 0.12, 0.12, 0.14, fx, 0.125, fz + sz * 0.02, sz * 0.1, 0, sx * -0.08), kneeBone, false);
    }
    push(taperBox(0.13, 0.17, 0.055, 0.18, 0.21, fx, 0.032, fz + sz * 0.02, 0, 0, 0), footBone, false);
    if (!low) {
      push(cyl(0.058, 0.058, 0.1, 8, kx, 0.2, kz, 0, 0, Math.PI / 2), kneeBone, true);
      push(box(0.08, 0.04, 0.05, fx, 0.035, fz + sz * 0.11, 0, 0, 0), footBone, true);
    }
  }

  // Sloped fortress glacis chest carapace (replaces boxy cube!) + recessed armored kiln furnace core
  push(taperBox(0.46, 0.56, 0.3, 0.36, 0.44, 0, 0.54, -0.02, 0, 0, 0), 'torso', false);
  // Sloped armored breastplate prow + side bevel glacis
  push(taperBox(0.28, 0.42, 0.24, 0.16, 0.2, 0, 0.55, 0.16, -0.16, 0, 0), 'torso', false);
  // Recessed glowing hexagonal kiln furnace core framed by angled armor ribs (no flat orange sticky-note!)
  push(cyl(0.115, 0.125, 0.09, low ? 5 : 6, 0, 0.55, 0.22, Math.PI / 2, 0, 0), 'torso', true);
  if (!low) {
    push(torus(0.13, 0.026, 7, 16, 0, 0.55, 0.23, 0, 0, 0), 'torso', false);
  }
  if (!low) {
    // Protective horizontal kiln grate bars over the furnace heart
    push(box(0.2, 0.024, 0.03, 0, 0.59, 0.26, 0, 0, 0), 'torso', false);
    push(box(0.2, 0.024, 0.03, 0, 0.51, 0.26, 0, 0, 0), 'torso', false);
    // Upper chest collar hood
    push(taperBox(0.36, 0.48, 0.08, 0.26, 0.32, 0, 0.71, -0.02, 0, 0, 0), 'torso', false);
  }
  // Twin raked armored exhaust stacks with glowing kiln crowns
  for (const sx of [-1, 1] as const) {
    push(cyl(0.058, 0.082, 0.26, seg, sx * 0.18, 0.78, -0.15, -0.22, 0, sx * -0.12), 'torso', false);
    if (!low) {
      push(torus(0.068, 0.015, 5, 10, sx * 0.19, 0.87, -0.18, Math.PI / 2 - 0.22, 0, sx * -0.12), 'torso', true);
      push(cyl(0.042, 0.052, 0.06, 6, sx * 0.19, 0.9, -0.19, -0.22, 0, sx * -0.12), 'torso', true);
    }
  }

  // Sculpted armored siege-turret helm with sloped brow & recessed visor slit
  push(cyl(0.11, 0.15, 0.17, low ? 6 : 8, 0, 0.8, 0.04, 0, Math.PI / 8, 0), 'head', false);
  push(taperBox(0.18, 0.22, 0.06, 0.12, 0.16, 0, 0.89, 0.04, 0.12, 0, 0), 'head', false);
  push(box(0.19, 0.052, 0.09, 0, 0.8, 0.14, 0, 0, 0), 'head', true);
  if (!low) {
    // Sloped brow visor shield over the optic glow
    push(taperBox(0.22, 0.24, 0.036, 0.08, 0.1, 0, 0.84, 0.14, 0.24, 0, 0), 'head', false);
  }

  // Massive tiered sloped pauldrons + hydraulic ram arms + beveled octagonal siege gauntlets
  for (const [sx, bone] of [[-1, 'armL'], [1, 'armR']] as const) {
    const ax = sx * 0.37;
    // Layered beveled pauldron dome
    push(taperBox(0.14, 0.24, 0.18, 0.2, 0.28, ax, 0.63, 0.03, 0, 0, sx * -0.24), bone, false);
    push(taperBox(0.12, 0.18, 0.06, 0.16, 0.22, ax + sx * 0.02, 0.72, 0.03, 0, 0, sx * -0.24), bone, true);
    // Hydraulic upper piston + elbow joint
    push(along([ax, 0.56, 0.05], [ax + sx * 0.04, 0.39, 0.21], 0.058, seg), bone, false);
    // Beveled octagonal siege battering-ram gauntlet
    push(cyl(0.11, 0.135, 0.28, low ? 6 : 8, ax + sx * 0.03, 0.34, 0.31, Math.PI / 2 + 0.12, 0, 0), bone, false);
    // Glowing recessed knuckle impact anvil
    push(cyl(0.085, 0.098, 0.07, low ? 5 : 6, ax + sx * 0.03, 0.32, 0.45, Math.PI / 2 + 0.12, 0, 0), bone, true);
    if (!low) {
      push(torus(0.115, 0.018, 5, 10, ax + sx * 0.03, 0.36, 0.24, 0.12, 0, 0), bone, true);
      push(box(0.055, 0.15, 0.22, ax + sx * 0.12, 0.35, 0.32, 0.12, 0, 0), bone, false);
    }
  }

  return parts;
}

function buildV3Plus(p: BastionProfile, low: boolean): Chunk[] {
  const seg = low ? 5 : 10;
  const parts: Chunk[] = [];
  const push = (geo: THREE.BufferGeometry, bone: BoneName, team: boolean) => {
    parts.push({ geo, bone, team });
  };

  // Sculpted armored octagonal lower pelvis + waist turret ring + front codpiece glacis
  push(cyl(0.24, 0.29, 0.14, low ? 6 : 8, 0, 0.27, 0, 0, Math.PI / 8, 0), 'chassis', false);
  push(taperBox(0.22, 0.12, 0.3, 0.15, 0.16, 0, 0.26, 0.14, 0.18, 0, 0), 'chassis', false);
  push(cyl(0.2, 0.23, 0.11, seg, 0, 0.38, 0, 0, 0, 0), 'chassis', false);
  if (!low) {
    push(torus(0.22, 0.022, 6, 14, 0, 0.38, 0, Math.PI / 2, 0, 0), 'chassis', true);
  }

  // Heavy articulated quad walker legs with armored shin plates, glowing knees & splayed anchor toes
  const legs: Array<[BoneName, BoneName, BoneName, number, number]> = [
    ['legFL', 'kneeFL', 'footFL', -1, 1],
    ['legFR', 'kneeFR', 'footFR', 1, 1],
    ['legBL', 'kneeBL', 'footBL', -1, -1],
    ['legBR', 'kneeBR', 'footBR', 1, -1],
  ];
  for (const [hipBone, kneeBone, footBone, sx, sz] of legs) {
    const hx = sx * (p.tier >= 5 ? 0.17 : 0.22);
    const hz = sz * (p.tier >= 5 ? 0.14 : 0.19);
    const kx = sx * 0.36;
    const kz = sz * 0.28;
    const fx = sx * 0.34;
    const fz = sz * 0.27;
    parts.push({ geo: along([hx, 0.27, hz], [kx, 0.2, kz], 0.072, low ? 4 : 8), bone: hipBone, team: false });
    parts.push({ geo: along([kx, 0.2, kz], [fx, 0.05, fz], 0.068, low ? 4 : 8), bone: kneeBone, team: false });
    if (!low) {
      // Sloped outer shin shield + glowing knee drum + toe claw bumper
      push(taperBox(0.1, 0.095, 0.125, 0.115, 0.1, fx, 0.132, fz + sz * 0.025, sz * 0.1, 0, sx * -0.08), kneeBone, false);
      push(cyl(0.056, 0.056, 0.1, 8, kx, 0.2, kz, 0, 0, Math.PI / 2), kneeBone, true);
      push(box(0.08, 0.04, 0.05, fx, 0.035, fz + sz * 0.11, 0, 0, 0), footBone, true);
    }
    push(taperBox(0.15, 0.05, 0.17, 0.06, 0.2, fx, 0.032, fz + sz * 0.02, 0, 0, 0), footBone, false);
  }

  // Broad, muscular sloped fortress torso (true wFront/hFront/wBack/hBack/depth -> sits cleanly under the head!)
  push(taperBox(0.46, 0.28, 0.54, 0.32, 0.36, 0, 0.54, -0.02, 0, 0, 0), 'torso', false);
  // Angled armored glacis prow plate (V-bevel narrowing toward front furnace face)
  push(taperBox(0.32, 0.2, 0.46, 0.27, 0.14, 0, 0.54, 0.18, 0, 0, 0), 'torso', false);
  // Recessed glowing hexagonal kiln furnace core framed by octagonal ring & armored grill ribs
  push(cyl(0.1, 0.11, 0.08, low ? 5 : 6, 0, 0.54, 0.24, Math.PI / 2, 0, 0), 'torso', true);
  if (!low) {
    push(torus(0.115, 0.022, 6, 14, 0, 0.54, 0.25, 0, 0, 0), 'torso', false);
    push(box(0.18, 0.02, 0.03, 0, 0.575, 0.28, 0, 0, 0), 'torso', false);
    push(box(0.18, 0.02, 0.03, 0, 0.505, 0.28, 0, 0, 0), 'torso', false);
    // Sloped upper shoulder collar deck framing the turret neck
    push(taperBox(0.38, 0.06, 0.48, 0.08, 0.28, 0, 0.71, -0.02, 0, 0, 0), 'torso', false);
    if (p.tier >= 4) {
      // Diagonal forged chest glacis braces + side flank armor plates + rear kiln reactor drum & cooling grille
      for (const sx of [-1, 1] as const) {
        push(along([sx * 0.22, 0.67, 0.16], [sx * 0.12, 0.46, 0.25], 0.024, 5), 'torso', false);
        push(taperBox(0.04, 0.18, 0.055, 0.22, 0.26, sx * 0.265, 0.54, -0.03, 0, 0, 0), 'torso', false);
        push(box(0.022, 0.036, 0.16, sx * 0.29, 0.54, -0.03, 0, 0, 0), 'torso', true);
      }
      // Rear armored furnace reactor drum + glowing dorsal vent core
      push(cyl(0.13, 0.145, 0.16, 8, 0, 0.56, -0.22, Math.PI / 2, 0, 0), 'torso', false);
      push(cyl(0.08, 0.08, 0.05, 6, 0, 0.56, -0.29, Math.PI / 2, 0, 0), 'torso', true);
      push(box(0.16, 0.022, 0.03, 0, 0.59, -0.31, 0, 0, 0), 'torso', false);
      push(box(0.16, 0.022, 0.03, 0, 0.53, -0.31, 0, 0, 0), 'torso', false);
    }
  }
  // Twin raked dorsal kiln exhaust chimneys behind the head
  for (const sx of [-1, 1] as const) {
    push(cyl(0.056, 0.08, 0.26, seg, sx * 0.2, 0.78, -0.15, -0.22, 0, sx * -0.14), 'torso', false);
    if (!low) {
      push(torus(0.064, 0.015, 5, 10, sx * 0.21, 0.87, -0.18, Math.PI / 2 - 0.22, 0, sx * -0.14), 'torso', true);
      push(cyl(0.04, 0.05, 0.06, 6, sx * 0.21, 0.9, -0.19, -0.22, 0, sx * -0.14), 'torso', true);
    }
  }

  // Proud, unmistakable armored juggernaut turret head with prominent glowing cyclops visor & sloped brow!
  push(taperBox(0.22, 0.14, 0.28, 0.17, 0.24, 0, 0.8, 0.04, 0, 0, 0), 'head', false);
  // Wide bright glowing horizontal visor slit cleanly visible from front, 3/4, and tabletop height
  push(taperBox(0.18, 0.052, 0.21, 0.052, 0.07, 0, 0.8, 0.15, 0, 0, 0), 'head', true);
  // Sloped overhanging armored brow plate + top crest fin
  push(taperBox(0.23, 0.038, 0.29, 0.055, 0.24, 0, 0.88, 0.06, 0.14, 0, 0), 'head', false);
  if (!low) {
    push(taperBox(0.04, 0.07, 0.06, 0.09, 0.18, 0, 0.92, 0.02, 0, 0, 0), 'head', true);
    for (const sx of [-1, 1] as const) {
      push(box(0.04, 0.09, 0.14, sx * 0.135, 0.79, 0.09, 0, sx * -0.16, 0), 'head', false);
    }
    if (p.tier >= 5) {
      // Sculpted armored visor nose-bridge & twin rear turret antenna stubs
      push(box(0.032, 0.06, 0.045, 0, 0.81, 0.185, 0, 0, 0), 'head', false);
      for (const sx of [-1, 1] as const) {
        push(along([sx * 0.11, 0.89, -0.04], [sx * 0.13, 0.96, -0.08], 0.012, 5), 'head', false);
      }
    }
  }

  // Bridged shoulder drums + layered sloped pauldrons + beveled octagonal siege battering-ram gauntlets
  for (const [sx, bone] of [[-1, 'armL'], [1, 'armR']] as const) {
    const ax = sx * 0.37;
    // Heavy armored shoulder hinge drum bridging torso (x=±0.24) seamlessly to pauldron (zero daylight gap!)
    push(cyl(0.085, 0.085, 0.16, seg, sx * 0.29, 0.6, 0.02, 0, 0, Math.PI / 2), bone, false);
    // Broad sloped armored pauldron shell + glowing recessed crest channel
    const tilt = p.tier >= 5 ? -0.27 : -0.22;
    push(taperBox(0.18, 0.15, 0.22, 0.18, 0.26, ax, 0.64, 0.02, 0, 0, sx * tilt), bone, false);
    if (p.tier >= 4 && !low) {
      // Twin cast armor ribs framing a recessed glowing shoulder stripe (eliminates flat top specular glare)
      push(taperBox(0.09, 0.032, 0.11, 0.036, 0.2, ax + sx * 0.015, 0.72, 0.02, 0, 0, sx * tilt), bone, true);
      push(box(0.032, 0.046, 0.23, ax - sx * 0.055, 0.725, 0.02, 0, 0, sx * tilt), bone, false);
      push(box(0.032, 0.046, 0.23, ax + sx * 0.075, 0.695, 0.02, 0, 0, sx * tilt), bone, false);
      // Forward shoulder running light jewel
      push(box(0.055, 0.045, 0.035, ax + sx * 0.01, 0.65, 0.15, 0, 0, 0), bone, true);
    } else {
      push(taperBox(0.13, 0.045, 0.16, 0.05, 0.22, ax + sx * 0.02, 0.73, 0.02, 0, 0, sx * tilt), bone, true);
    }
    // Hydraulic piston arm + beveled octagonal ram gauntlet + recessed glowing impact face
    push(along([ax, 0.56, 0.04], [ax + sx * 0.03, 0.39, 0.2], 0.058, seg), bone, false);
    push(cyl(0.11, 0.135, 0.28, low ? 6 : 8, ax + sx * 0.03, 0.34, 0.31, Math.PI / 2 + 0.12, 0, 0), bone, false);
    push(cyl(0.088, 0.098, 0.075, low ? 5 : 6, ax + sx * 0.03, 0.32, 0.45, Math.PI / 2 + 0.12, 0, 0), bone, true);
    if (!low) {
      push(torus(0.118, 0.018, 5, 10, ax + sx * 0.03, 0.36, 0.24, 0.12, 0, 0), bone, true);
      push(taperBox(0.045, 0.11, 0.055, 0.14, 0.22, ax + sx * 0.125, 0.34, 0.31, 0.12, 0, 0), bone, false);
      if (p.tier >= 5) {
        push(torus(0.108, 0.014, 5, 10, ax + sx * 0.03, 0.33, 0.38, 0.12, 0, 0), bone, false);
      }
    }
  }

  return parts;
}

function buildClips(_tier: number): THREE.AnimationClip[] {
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

  const makeStride = (name: string, dur: number, swingScale: number) => {
    const isRun = name === 'run';
    const times = frames(dur);
    const chassisPos: number[] = [];
    const torsoRot: [number, number, number][] = [];
    const armLRot: [number, number, number][] = [];
    const armRRot: [number, number, number][] = [];
    type LegBone =
      | 'legFL' | 'kneeFL' | 'footFL'
      | 'legFR' | 'kneeFR' | 'footFR'
      | 'legBL' | 'kneeBL' | 'footBL'
      | 'legBR' | 'kneeBR' | 'footBR';
    const qTracks: Record<LegBone, THREE.Quaternion[]> = {
      legFL: [], kneeFL: [], footFL: [],
      legFR: [], kneeFR: [], footFR: [],
      legBL: [], kneeBL: [], footBL: [],
      legBR: [], kneeBR: [], footBR: [],
    };
    const legSpecs: Array<[LegBone, LegBone, LegBone, number, number, number]> = [
      ['legFL', 'kneeFL', 'footFL', -1, 1, 0.25],
      ['legFR', 'kneeFR', 'footFR', 1, 1, 0.75],
      ['legBL', 'kneeBL', 'footBL', -1, -1, 0.0],
      ['legBR', 'kneeBR', 'footBR', 1, -1, 0.5],
    ];
    const halfStride = 0.11 * (isRun ? 1.12 : swingScale / 0.34);
    const stanceFrac = isRun ? 0.56 : 0.62;
    const lift = isRun ? 0.082 : 0.068;
    for (let i = 0; i < times.length; i++) {
      const u = i / (times.length - 1);
      const p = u * Math.PI * 2;
      const heave = Math.sin(p * 2) * 0.014;
      const chassisDy = -0.022 + heave;
      chassisPos.push(...localPos('chassis', 0, chassisDy, 0));
      for (const [hipBone, kneeBone, footBone, sx, sz, phase] of legSpecs) {
        const footRest = WORLD[footBone];
        const sample = sampleFootCycle(u + phase, {
          stanceFrac,
          halfStride,
          centerZ: footRest[2] + sz * 0.02,
          restY: footRest[1],
          lift,
          heelStrikePitch: -0.08,
          toeOffPitch: 0.10,
        });
        const hipRest = WORLD[hipBone];
        const hipCur: [number, number, number] = [hipRest[0], hipRest[1] + chassisDy, hipRest[2]];
        const footTarget: [number, number, number] = [footRest[0], sample.y, sample.z];
        const poleDir: [number, number, number] = [sx * 0.75, 0.90, sz * 0.55];
        const ik = solve3DLegIK(hipRest, WORLD[kneeBone], footRest, hipCur, footTarget, poleDir, sample.pitch);
        qTracks[hipBone].push(ik.qHip);
        qTracks[kneeBone].push(ik.qKnee);
        qTracks[footBone].push(ik.qFoot);
      }
      torsoRot.push([0.045, Math.sin(p) * 0.055, Math.cos(p) * 0.032]);
      armLRot.push([Math.sin(p) * 0.08, 0, -0.04]);
      armRRot.push([-Math.sin(p) * 0.08, 0, 0.04]);
    }
    const tracks: THREE.KeyframeTrack[] = [
      posTrack('chassis', times, chassisPos),
      quatTrack('torso', times, torsoRot),
      quatTrack('armL', times, armLRot),
      quatTrack('armR', times, armRRot),
    ];
    for (const [hipBone, kneeBone, footBone] of legSpecs) {
      tracks.push(
        quatListTrack(hipBone, times, qTracks[hipBone]),
        quatListTrack(kneeBone, times, qTracks[kneeBone]),
        quatListTrack(footBone, times, qTracks[footBone]),
      );
    }
    return new THREE.AnimationClip(name, dur, tracks);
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

  const deathClips = (() => {
    const dur = 1.25;
    const times = frames(dur);
    const explodeAt = DEATH_EXPLODE_AT.bastion;

    // 1. death — Hydraulic 4-leg splay collapse
    const splayClip = (() => {
      const chassisPos: number[] = [];
      const chassisRot: [number, number, number][] = [];
      const torsoRot: [number, number, number][] = [];
      const armLRot: [number, number, number][] = [];
      const armRRot: [number, number, number][] = [];
      const flRot: [number, number, number][] = [];
      const frRot: [number, number, number][] = [];
      const blRot: [number, number, number][] = [];
      const brRot: [number, number, number][] = [];
      const kflRot: [number, number, number][] = [];
      const kfrRot: [number, number, number][] = [];
      for (const t of times) {
        const f = impactFall(t, 0.08, 0.68, 0.08);
        chassisPos.push(...localPos('chassis', 0, -f * 0.10, 0));
        chassisRot.push([f * 0.12, 0, f * 0.06]);
        torsoRot.push([-f * 0.12, 0, f * 0.06]);
        armLRot.push([f * 0.35, 0, -f * 0.35]);
        armRRot.push([f * 0.35, 0, f * 0.35]);
        flRot.push([-f * 0.48, 0, -f * 0.45]);
        frRot.push([-f * 0.48, 0, f * 0.45]);
        blRot.push([f * 0.42, 0, -f * 0.42]);
        brRot.push([f * 0.42, 0, f * 0.42]);
        kflRot.push([f * 0.55, 0, 0]);
        kfrRot.push([f * 0.55, 0, 0]);
      }
      return new THREE.AnimationClip('death', dur, [
        posTrack('chassis', times, chassisPos),
        quatTrack('chassis', times, chassisRot),
        quatTrack('torso', times, torsoRot),
        quatTrack('armL', times, armLRot),
        quatTrack('armR', times, armRRot),
        quatTrack('legFL', times, flRot),
        quatTrack('legFR', times, frRot),
        quatTrack('legBL', times, blRot),
        quatTrack('legBR', times, brRot),
        quatTrack('kneeFL', times, kflRot),
        quatTrack('kneeFR', times, kfrRot),
      ]);
    })();

    // 2. death_2 — Flank roll-over
    const rollClip = (() => {
      const chassisPos: number[] = [];
      const chassisRot: [number, number, number][] = [];
      const torsoRot: [number, number, number][] = [];
      const armLRot: [number, number, number][] = [];
      const armRRot: [number, number, number][] = [];
      const frRot: [number, number, number][] = [];
      const brRot: [number, number, number][] = [];
      for (const t of times) {
        const f = impactFall(t, 0.08, 0.74, 0.09);
        chassisPos.push(...localPos('chassis', f * 0.14, f * 0.14, 0));
        chassisRot.push([0, f * 0.18, -f * 1.48]);
        torsoRot.push([f * 0.08, -f * 0.35, -f * 0.1]);
        armLRot.push([f * 0.55, 0, f * 1.35]);
        armRRot.push([f * 0.45, 0, f * 0.32]);
        frRot.push([0, 0, f * 0.65]);
        brRot.push([0, 0, f * 0.65]);
      }
      return new THREE.AnimationClip('death_2', dur, [
        posTrack('chassis', times, chassisPos),
        quatTrack('chassis', times, chassisRot),
        quatTrack('torso', times, torsoRot),
        quatTrack('armL', times, armLRot),
        quatTrack('armR', times, armRRot),
        quatTrack('legFR', times, frRot),
        quatTrack('legBR', times, brRot),
      ]);
    })();

    // 3. death_3 — Forward battering-ram faceplant
    const fwdClip = (() => {
      const chassisPos: number[] = [];
      const chassisRot: [number, number, number][] = [];
      const torsoRot: [number, number, number][] = [];
      const armLRot: [number, number, number][] = [];
      const armRRot: [number, number, number][] = [];
      const flRot: [number, number, number][] = [];
      const frRot: [number, number, number][] = [];
      const blRot: [number, number, number][] = [];
      const brRot: [number, number, number][] = [];
      for (const t of times) {
        const f = impactFall(t, 0.06, 0.64, 0.08);
        chassisPos.push(...localPos('chassis', 0, f * 0.08, f * 0.14));
        chassisRot.push([f * 0.92, 0, 0]);
        torsoRot.push([f * 0.48, 0, 0]);
        armLRot.push([f * 0.22, 0, -f * 0.28]);
        armRRot.push([f * 0.22, 0, f * 0.28]);
        flRot.push([-f * 0.65, 0, 0]);
        frRot.push([-f * 0.65, 0, 0]);
        blRot.push([f * 0.32, 0, 0]);
        brRot.push([f * 0.32, 0, 0]);
      }
      return new THREE.AnimationClip('death_3', dur, [
        posTrack('chassis', times, chassisPos),
        quatTrack('chassis', times, chassisRot),
        quatTrack('torso', times, torsoRot),
        quatTrack('armL', times, armLRot),
        quatTrack('armR', times, armRRot),
        quatTrack('legFL', times, flRot),
        quatTrack('legFR', times, frRot),
        quatTrack('legBL', times, blRot),
        quatTrack('legBR', times, brRot),
      ]);
    })();

    // 4. death_4 — Waist-turret spin-out shutdown
    const spinClip = (() => {
      const chassisPos: number[] = [];
      const torsoRot: [number, number, number][] = [];
      const headRot: [number, number, number][] = [];
      const armLRot: [number, number, number][] = [];
      const armRRot: [number, number, number][] = [];
      const flRot: [number, number, number][] = [];
      const frRot: [number, number, number][] = [];
      const blRot: [number, number, number][] = [];
      const brRot: [number, number, number][] = [];
      for (const t of times) {
        const spin = smooth(t, 0.02, 0.85);
        const drop = impactFall(t, 0.28, 0.88, 0.06);
        const flail = Math.sin(t * 24) * (1 - smooth(t, 0.62, 0.92));
        chassisPos.push(...localPos('chassis', 0, -drop * 0.10, 0));
        torsoRot.push([drop * 0.04, spin * 2.85, 0]);
        headRot.push([drop * 0.58, 0, 0]);
        armLRot.push([flail * 0.65 + drop * 0.55, 0, -0.32]);
        armRRot.push([-flail * 0.65 + drop * 0.55, 0, 0.32]);
        flRot.push([-drop * 0.35, 0, -drop * 0.35]);
        frRot.push([-drop * 0.35, 0, drop * 0.35]);
        blRot.push([drop * 0.35, 0, -drop * 0.35]);
        brRot.push([drop * 0.35, 0, drop * 0.35]);
      }
      return new THREE.AnimationClip('death_4', dur, [
        posTrack('chassis', times, chassisPos),
        quatTrack('torso', times, torsoRot),
        quatTrack('head', times, headRot),
        quatTrack('armL', times, armLRot),
        quatTrack('armR', times, armRRot),
        quatTrack('legFL', times, flRot),
        quatTrack('legFR', times, frRot),
        quatTrack('legBL', times, blRot),
        quatTrack('legBR', times, brRot),
      ]);
    })();

    // 5. death_explode — Kiln boiler cook-off (turret head pops skyward, gauntlets blast wide)
    const explodeClip = (() => {
      const chassisPos: number[] = [];
      const torsoScale: number[] = [];
      const headPos: number[] = [];
      const headRot: [number, number, number][] = [];
      const armLPos: number[] = [];
      const armLRot: [number, number, number][] = [];
      const armRPos: number[] = [];
      const armRRot: [number, number, number][] = [];
      const flRot: [number, number, number][] = [];
      const frRot: [number, number, number][] = [];
      const blRot: [number, number, number][] = [];
      const brRot: [number, number, number][] = [];
      for (const t of times) {
        const pre = t < explodeAt;
        const vib = pre ? Math.sin(t * 78) * 0.022 * (t / explodeAt) : 0;
        const tau = Math.max(0, t - explodeAt);
        const drop = impactFall(t, explodeAt, explodeAt + 0.36, 0.09);
        chassisPos.push(...localPos('chassis', vib, -drop * 0.14, 0));
        flRot.push([-drop * 0.48, 0, -drop * 0.45]);
        frRot.push([-drop * 0.48, 0, drop * 0.45]);
        blRot.push([drop * 0.48, 0, -drop * 0.45]);
        brRot.push([drop * 0.48, 0, drop * 0.45]);
        const ts = pre ? 1 + (t / explodeAt) * 0.18 : Math.max(0.84, 1.12 - tau * 0.5);
        torsoScale.push(ts, ts, ts);

        const hOff = ballisticOffset(tau, -0.2, 2.55, 0.35, 0.52);
        headPos.push(...localPos('head', hOff[0], hOff[1], hOff[2]));
        headRot.push([tau * 5.2, tau * 3.8, tau * -2.9]);

        const alOff = ballisticOffset(tau, -0.95, 1.65, 0.42, 0.38);
        armLPos.push(...localPos('armL', alOff[0], alOff[1], alOff[2]));
        armLRot.push([tau * 4.2, tau * -2.6, tau * -4.8]);

        const arOff = ballisticOffset(tau, 0.95, 1.72, -0.35, 0.38);
        armRPos.push(...localPos('armR', arOff[0], arOff[1], arOff[2]));
        armRRot.push([tau * -4.0, tau * 2.8, tau * 4.8]);
      }
      return new THREE.AnimationClip('death_explode', dur, [
        posTrack('chassis', times, chassisPos),
        scaleTrack('torso', times, torsoScale),
        posTrack('head', times, headPos),
        quatTrack('head', times, headRot),
        posTrack('armL', times, armLPos),
        quatTrack('armL', times, armLRot),
        posTrack('armR', times, armRPos),
        quatTrack('armR', times, armRRot),
        quatTrack('legFL', times, flRot),
        quatTrack('legFR', times, frRot),
        quatTrack('legBL', times, blRot),
        quatTrack('legBR', times, brRot),
      ]);
    })();

    return [splayClip, rollClip, fwdClip, spinClip, explodeClip];
  })();

  const baseNames = ['idle', 'walk', 'run', 'attack', 'build', 'gather', 'work'];
  const baseClips = [
    idleClip,
    makeStride('walk', 0.95, 0.34),
    makeStride('run', 0.72, 0.44),
    attackClip,
    idleClip.clone().resetDuration(),
    new THREE.AnimationClip('gather', idleClip.duration, idleClip.tracks),
    new THREE.AnimationClip('work', idleClip.duration, idleClip.tracks),
  ].map((clip, i) => {
    clip.name = baseNames[i];
    return clip;
  });
  return [...baseClips, ...deathClips];
}
