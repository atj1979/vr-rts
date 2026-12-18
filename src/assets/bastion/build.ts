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
  const legs: Array<[BoneName, number, number]> = [
    ['legFL', -1, 1],
    ['legFR', 1, 1],
    ['legBL', -1, -1],
    ['legBR', 1, -1],
  ];
  for (const [bone, sx, sz] of legs) {
    const hx = sx * 0.22;
    const hz = sz * 0.19;
    const kx = sx * 0.35;
    const kz = sz * 0.28;
    const fx = sx * 0.34;
    const fz = sz * 0.27;
    push(along([hx, 0.27, hz], [kx, 0.2, kz], 0.072, low ? 4 : 8), bone, false);
    push(along([kx, 0.2, kz], [fx, 0.05, fz], 0.068, low ? 4 : 8), bone, false);
    // Beveled armored shin greave & splayed siege foot
    if (!low) {
      push(taperBox(0.11, 0.15, 0.12, 0.15, 0.17, fx, 0.09, fz + sz * 0.02, sz * 0.14, 0, sx * -0.1), bone, false);
    }
    push(taperBox(0.13, 0.17, 0.055, 0.18, 0.21, fx, 0.032, fz + sz * 0.02, 0, 0, 0), bone, false);
    if (!low) {
      push(cyl(0.058, 0.058, 0.1, 8, kx, 0.2, kz, 0, 0, Math.PI / 2), bone, true);
      push(box(0.08, 0.04, 0.05, fx, 0.035, fz + sz * 0.11, 0, 0, 0), bone, true);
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
  const legs: Array<[BoneName, number, number]> = [
    ['legFL', -1, 1],
    ['legFR', 1, 1],
    ['legBL', -1, -1],
    ['legBR', 1, -1],
  ];
  for (const [bone, sx, sz] of legs) {
    const hx = sx * (p.tier >= 5 ? 0.17 : 0.22);
    const hz = sz * (p.tier >= 5 ? 0.14 : 0.19);
    const kx = sx * 0.36;
    const kz = sz * 0.28;
    const fx = sx * 0.34;
    const fz = sz * 0.27;
    push(along([hx, 0.27, hz], [kx, 0.2, kz], 0.072, low ? 4 : 8), bone, false);
    push(along([kx, 0.2, kz], [fx, 0.05, fz], 0.068, low ? 4 : 8), bone, false);
    if (!low) {
      // Sloped outer shin shield + glowing knee drum + toe claw bumper
      push(taperBox(0.1, 0.11, 0.13, 0.14, 0.11, fx, 0.11, fz + sz * 0.03, sz * 0.14, 0, sx * -0.1), bone, false);
      push(cyl(0.056, 0.056, 0.1, 8, kx, 0.2, kz, 0, 0, Math.PI / 2), bone, true);
      push(box(0.08, 0.04, 0.05, fx, 0.035, fz + sz * 0.11, 0, 0, 0), bone, true);
    }
    push(taperBox(0.15, 0.05, 0.17, 0.06, 0.2, fx, 0.032, fz + sz * 0.02, 0, 0, 0), bone, false);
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

function buildClips(tier: number): THREE.AnimationClip[] {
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
    const torsoRot: [number, number, number][] = [];
    const armLRot: [number, number, number][] = [];
    const armRRot: [number, number, number][] = [];
    const flRot: [number, number, number][] = [];
    const frRot: [number, number, number][] = [];
    const torsoScale: number[] = [];
    for (const t of times) {
      const u = smooth(t, 0, dur);
      if (tier === 1) {
        chassisPos.push(...localPos('chassis', 0, -u * 0.18, 0));
        chassisRot.push([u * 0.35, 0, u * 0.22]);
        armLRot.push([u * 0.65, 0, -u * 0.4]);
        armRRot.push([u * 0.65, 0, u * 0.4]);
        const s = 1 - u * 0.15;
        torsoScale.push(s, s, s);
      } else {
        // Dramatic heavy siege collapse: pelvis drops, front legs buckle, torso slams forward, gauntlets hit ground
        chassisPos.push(...localPos('chassis', 0, -u * 0.17, u * 0.05));
        chassisRot.push([u * 0.22, u * 0.12, u * 0.18]);
        torsoRot.push([u * 0.62, 0, u * 0.14]);
        armLRot.push([u * 0.85, 0, -u * 0.45]);
        armRRot.push([u * 0.85, 0, u * 0.45]);
        flRot.push([-u * 0.55, 0, -u * 0.32]);
        frRot.push([-u * 0.55, 0, u * 0.32]);
        const s = 1 - u * 0.1;
        torsoScale.push(s, s, s);
      }
    }
    if (tier === 1) {
      return new THREE.AnimationClip('death', dur, [
        posTrack('chassis', times, chassisPos),
        quatTrack('chassis', times, chassisRot),
        quatTrack('armL', times, armLRot),
        quatTrack('armR', times, armRRot),
        scaleTrack('torso', times, torsoScale),
      ]);
    }
    return new THREE.AnimationClip('death', dur, [
      posTrack('chassis', times, chassisPos),
      quatTrack('chassis', times, chassisRot),
      quatTrack('torso', times, torsoRot),
      quatTrack('armL', times, armLRot),
      quatTrack('armR', times, armRRot),
      quatTrack('legFL', times, flRot),
      quatTrack('legFR', times, frRot),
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
