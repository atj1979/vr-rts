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

export const WARDEN_VERSIONS: readonly string[] = ['v1', 'v2', 'v3', 'v4', 'v5'];

interface WardenProfile {
  tier: number;
  hullHex: string;
  hullAccent: string;
  metalness: number;
  roughness: number;
  glassRough: number;
  glow: number;
}

const PROFILES: Record<string, WardenProfile> = {
  v1: {
    tier: 1,
    hullHex: '#c8bc9e',
    hullAccent: '#7dff9b',
    metalness: 0.64,
    roughness: 0.3,
    glassRough: 0.06,
    glow: 1.5,
  },
  v2: {
    tier: 2,
    hullHex: '#c4b698',
    hullAccent: '#7dff9b',
    metalness: 0.56,
    roughness: 0.32,
    glassRough: 0.07,
    glow: 1.52,
  },
  v3: {
    tier: 3,
    hullHex: '#cabda0',
    hullAccent: '#7dff9b',
    metalness: 0.52,
    roughness: 0.31,
    glassRough: 0.06,
    glow: 1.56,
  },
  v4: {
    tier: 4,
    hullHex: '#c0b295',
    hullAccent: '#7dff9b',
    metalness: 0.43,
    roughness: 0.38,
    glassRough: 0.07,
    glow: 1.55,
  },
  v5: {
    tier: 5,
    hullHex: '#bdb092',
    hullAccent: '#7dff9b',
    metalness: 0.39,
    roughness: 0.42,
    glassRough: 0.07,
    glow: 1.58,
  },
};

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
  halo: [0, 0.86, -0.1],
  mantleL: [-0.26, 0.68, 0],
  mantleR: [0.26, 0.68, 0],
  lanceL: [-0.34, 0.6, 0.14],
  lanceR: [0.34, 0.6, 0.14],
};

export function buildWarden(version = 'v1'): BuiltModel {
  const profile = PROFILES[version];
  if (!profile) throw new Error(`Unknown warden version ${version}`);
  const { bones, index } = makeSkeleton(BONES, PARENT, WORLD);
  const materials = makeUnitMaterials({
    hullHex: profile.hullHex,
    hullAccent: profile.hullAccent,
    metalness: profile.metalness,
    roughness: profile.roughness,
    glassRough: profile.glassRough,
    glow: profile.glow,
    glassPattern: 'lattice',
  });
  const attachments: AttachmentMap = { ...ATTACHMENTS.warden };
  return assembleSkinnedUnit({
    id: 'warden',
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
  const seg = low ? 6 : 12;
  const rSeg = low ? 5 : 8;
  const tSeg = low ? 12 : 22;
  const parts: Chunk[] = [];
  const push = (geo: THREE.BufferGeometry, bone: BoneName, team: boolean) => {
    parts.push({ geo, bone, team });
  };

  push(cyl(0.18, 0.3, 0.24, seg, 0, 0.2, 0, 0, 0, 0), 'plinth', false);
  push(cyl(0.22, 0.12, 0.08, seg, 0, 0.07, 0, 0, 0, 0), 'plinth', true);
  push(torus(0.28, 0.022, rSeg, tSeg, 0, 0.16, 0, Math.PI / 2, 0, 0), 'plinth', true);

  push(taperBox(0.32, 0.22, 0.38, 0.26, 0.22, 0, 0.56, 0, 0, 0, 0), 'torso', false);
  push(cone(0.13, 0.28, low ? 4 : 6, 0, 0.62, 0.14, Math.PI / 4, 0, 0), 'torso', true);
  push(cone(0.13, 0.22, low ? 4 : 6, 0, 0.44, 0.1, Math.PI + Math.PI / 4, 0, 0), 'torso', true);
  if (!low) {
    push(along([-0.18, 0.36, 0.06], [0.18, 0.36, 0.06], 0.022, 6), 'torso', false);
    push(along([-0.2, 0.72, 0.05], [0.2, 0.72, 0.05], 0.024, 6), 'torso', false);
  }

  push(taperBox(0.18, 0.12, 0.22, 0.18, 0.14, 0, 0.88, 0.02, 0, 0, 0), 'head', false);
  push(cone(0.085, 0.18, low ? 4 : 6, 0, 1.06, 0.02, 0, 0, 0), 'head', true);
  push(box(0.15, 0.045, 0.07, 0, 0.88, 0.11, 0, 0, 0), 'head', true);

  push(torus(0.32, 0.026, rSeg, tSeg, 0, 0.84, -0.1, 0, 0, 0), 'halo', false);
  push(torus(0.24, 0.018, rSeg, tSeg, 0, 0.84, -0.1, 0, 0, 0), 'halo', true);
  if (!low) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      push(cone(0.032, 0.12, 4, Math.cos(a) * 0.36, 0.84 + Math.sin(a) * 0.36, -0.1, 0, 0, a - Math.PI / 2), 'halo', true);
    }
  }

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

function buildV2(low: boolean): Chunk[] {
  const seg = low ? 6 : 12;
  const rSeg = low ? 4 : 7;
  const tSeg = low ? 10 : 18;
  const parts: Chunk[] = [];
  const push = (geo: THREE.BufferGeometry, bone: BoneName, team: boolean) => {
    parts.push({ geo, bone, team });
  };

  // Levitating tiered sentinel skirt + floating gilded ring + fluted waist spine column (zero air gap!)
  push(cyl(0.19, 0.31, 0.22, seg, 0, 0.19, 0, 0, 0, 0), 'plinth', false);
  push(cyl(0.22, 0.13, 0.07, seg, 0, 0.065, 0, 0, 0, 0), 'plinth', true);
  push(torus(0.29, 0.02, rSeg, tSeg, 0, 0.15, 0, Math.PI / 2, 0, 0), 'plinth', true);
  // Sculpted waist/pelvis conduit bridging plinth (y=0.28) smoothly into lower cuirass (y=0.45)
  push(cyl(0.11, 0.17, 0.18, seg, 0, 0.36, 0, 0, 0, 0), 'plinth', false);
  push(cyl(0.08, 0.095, 0.15, low ? 5 : 8, 0, 0.41, 0.02, 0, 0, 0), 'torso', true);
  if (!low) {
    for (const sx of [-1, 1] as const) {
      push(along([sx * 0.15, 0.29, 0.04], [sx * 0.12, 0.47, 0.05], 0.022, 5), 'plinth', false);
    }
  }

  // Regal V-tapered filigree cuirass (narrow waist, broad armored chest) + nested diamond relic heart
  push(taperBox(0.36, 0.2, 0.34, 0.24, 0.16, 0, 0.59, 0, 0, 0, 0), 'torso', false);
  // Layered armored gorget & neck column visibly supporting the helm (zero neck gap!)
  push(cyl(0.1, 0.15, 0.14, seg, 0, 0.79, 0.01, 0, 0, 0), 'torso', false);
  push(torus(0.145, 0.02, rSeg, tSeg, 0, 0.75, 0.01, Math.PI / 2, 0, 0), 'torso', true);
  // Nested faceted diamond chest core framed by twin chevron ribs
  push(cone(0.095, 0.18, low ? 4 : 6, 0, 0.66, 0.13, 0.15, 0, 0), 'torso', true);
  push(cone(0.095, 0.16, low ? 4 : 6, 0, 0.51, 0.12, Math.PI - 0.15, 0, 0), 'torso', true);
  if (!low) {
    push(along([-0.17, 0.68, 0.12], [0, 0.48, 0.16], 0.02, 5), 'torso', false);
    push(along([0.17, 0.68, 0.12], [0, 0.48, 0.16], 0.02, 5), 'torso', false);
    // Dorsal spine bridge linking torso cleanly into the halo hub
    push(along([0, 0.66, -0.09], [0, 0.84, -0.1], 0.032, 6), 'torso', false);
  }

  // Sculpted elongated faceted reliquary sentinel helm + crown crest (replaces boxy cube + cone hat)
  push(cyl(0.085, 0.115, 0.2, 6, 0, 0.9, 0.02, 0, Math.PI / 6, 0), 'head', false);
  push(cone(0.088, 0.17, low ? 4 : 6, 0, 1.07, 0.01, -0.1, 0, 0), 'head', true);
  // Glowing vertical reliquary visor strip + brow arch
  push(taperBox(0.09, 0.06, 0.11, 0.04, 0.03, 0, 0.9, 0.11, 0, 0, 0), 'head', true);
  if (!low) {
    for (const sx of [-1, 1] as const) {
      push(sweptBlade(sx, 0.11, 0.04, 0.14, 0.022, -0.04, 0.1, sx * 0.07, 0.96, 0.01, 0, sx * -0.25, sx * -0.3), 'head', false);
    }
  }

  // Iconic rotating Relic Warden halo ring anchored behind the crown
  push(torus(0.32, 0.024, rSeg, tSeg, 0, 0.86, -0.1, 0, 0, 0), 'halo', false);
  push(torus(0.23, 0.016, rSeg, tSeg, 0, 0.86, -0.1, 0, 0, 0), 'halo', true);
  if (!low) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      push(cone(0.028, 0.12, 4, Math.cos(a) * 0.36, 0.86 + Math.sin(a) * 0.36, -0.1, 0, 0, a - Math.PI / 2), 'halo', true);
    }
  }

  // Anchored shoulder yokes + winged mantle pauldrons + sculpted vambrace twin relic lances (zero air gaps!)
  for (const [sx, mantleBone, lanceBone] of [
    [-1, 'mantleL', 'lanceL'],
    [1, 'mantleR', 'lanceR'],
  ] as const) {
    // Structural yoke joining torso shoulder to mantle & arm pivot
    push(along([sx * 0.14, 0.68, 0.0], [sx * 0.28, 0.67, 0.02], 0.042, low ? 5 : 6), mantleBone, false);
    push(sweptBlade(sx, 0.25, 0.09, 0.24, 0.04, -0.1, 0.18, sx * 0.22, 0.72, -0.01, 0, sx * -0.16, sx * -0.2), mantleBone, false);
    push(sph(0.056, low ? 5 : 7, low ? 4 : 6, sx * 0.27, 0.66, 0.03), mantleBone, true);
    // Upper arm strut descending to sculpted vambrace lance housing
    const lx = sx * 0.34;
    push(along([sx * 0.27, 0.66, 0.03], [lx, 0.6, 0.12], 0.034, low ? 5 : 6), lanceBone, false);
    // Tapered vambrace gauntlet housing + elongated hexagonal relic crystal lance
    push(taperBox(0.072, 0.055, 0.078, 0.32, 0.24, lx, 0.6, 0.18, 0, 0, 0), lanceBone, false);
    push(cone(0.052, 0.56, low ? 4 : 6, lx, 0.6, 0.58, Math.PI / 2, 0, 0), lanceBone, true);
    if (!low) {
      push(torus(0.058, 0.014, 5, 10, lx, 0.6, 0.33, 0, 0, 0), lanceBone, true);
      push(torus(0.042, 0.01, 5, 10, lx, 0.6, 0.45, 0, 0, 0), lanceBone, false);
      push(sweptBlade(sx, 0.11, 0.035, 0.22, 0.02, -0.05, 0.06, lx + sx * 0.04, 0.6, 0.22, 0, 0, sx * -0.15), lanceBone, false);
    }
  }

  return parts;
}

function buildV3Plus(p: WardenProfile, low: boolean): Chunk[] {
  const seg = low ? (p.tier >= 5 ? 5 : 6) : 12;
  const rSeg = low ? 4 : 7;
  const tSeg = low ? (p.tier >= 5 ? 8 : 10) : 18;
  const parts: Chunk[] = [];
  const push = (geo: THREE.BufferGeometry, bone: BoneName, team: boolean) => {
    parts.push({ geo, bone, team });
  };

  // Ornate fluted ceremonial hover plinth skirt + glowing vertical energy slits + waist spine column
  push(cyl(0.18, 0.31, 0.22, seg, 0, 0.19, 0, 0, 0, 0), 'plinth', false);
  push(cyl(0.22, 0.13, 0.07, seg, 0, 0.065, 0, 0, 0, 0), 'plinth', true);
  push(torus(0.29, 0.02, rSeg, tSeg, 0, 0.14, 0, Math.PI / 2, 0, 0), 'plinth', true);
  // Sculpted hourglass waist column joining plinth smoothly to cuirass
  push(cyl(0.105, 0.165, 0.18, seg, 0, 0.36, 0, 0, 0, 0), 'plinth', false);
  push(cyl(0.075, 0.09, 0.14, low ? 5 : 8, 0, 0.42, 0.015, 0, 0, 0), 'torso', true);
  if (!low) {
    // 6 sculpted vertical gilded flute ribs around the ceremonial skirt + 3 radiant energy seams
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      push(
        along([Math.cos(a) * 0.295, 0.1, Math.sin(a) * 0.295], [Math.cos(a) * 0.185, 0.3, Math.sin(a) * 0.185], 0.017, 5),
        'plinth',
        i % 2 === 0,
      );
    }
    for (const sx of [-1, 1] as const) {
      push(along([sx * 0.145, 0.3, 0.04], [sx * 0.125, 0.48, 0.05], 0.02, 5), 'plinth', false);
    }
  }

  // Regal V-tapered filigree breastplate cuirass (true wFront/hFront/wBack/hBack/depth)
  push(taperBox(0.3, 0.25, 0.34, 0.24, 0.22, 0, 0.59, 0.0, 0, 0, 0), 'torso', false);
  // Narrow armored neck column + wide flared gorget collar (creates crisp silhouette break below the helm!)
  push(cyl(0.068, 0.11, 0.11, low ? 5 : 8, 0, 0.77, 0.01, 0, 0, 0), 'torso', false);
  push(torus(0.15, 0.022, rSeg, tSeg, 0, 0.73, 0.01, Math.PI / 2, 0, 0), 'torso', true);
  // Faceted diamond relic heart nested cleanly inside twin breastplate chevrons
  push(cone(0.09, 0.17, low ? 4 : 6, 0, 0.64, 0.125, 0.12, 0, 0), 'torso', true);
  push(cone(0.09, 0.15, low ? 4 : 6, 0, 0.51, 0.12, Math.PI - 0.12, 0, 0), 'torso', true);
  if (!low) {
    push(along([-0.16, 0.69, 0.115], [0, 0.49, 0.15], 0.018, 5), 'torso', false);
    push(along([0.16, 0.69, 0.115], [0, 0.49, 0.15], 0.018, 5), 'torso', false);
    push(along([0, 0.65, -0.09], [0, 0.86, -0.1], 0.03, 6), 'torso', false);
    if (p.tier >= 4) {
      // Sculpted dorsal spine reliquary cowl + twin layered hip fauld skirts for deep side & 3/4-rear silhouette
      push(taperBox(0.14, 0.24, 0.09, 0.28, 0.12, 0, 0.61, -0.13, -0.12, 0, 0), 'torso', false);
      push(box(0.042, 0.18, 0.04, 0, 0.62, -0.185, -0.12, 0, 0), 'torso', true);
      for (const sx of [-1, 1] as const) {
        const fx = p.tier >= 5 ? sx * 0.135 : sx * 0.16;
        push(taperBox(0.065, 0.15, 0.095, 0.17, 0.14, fx, 0.43, 0.0, 0, 0, sx * -0.18), 'torso', false);
        push(box(0.022, 0.1, 0.055, fx + sx * 0.032, 0.43, 0.02, 0, 0, sx * -0.18), 'torso', true);
      }
    }
  }

  // Sculpted noble crowned sentinel helm (crisp faceplate, twin angel-wing brow crests, glowing T-visor — NOT a cone!)
  push(taperBox(0.14, 0.15, 0.18, 0.17, 0.19, 0, 0.9, 0.02, 0, 0, 0), 'head', false);
  // Recessed glowing T-shaped reliquary optic faceplate
  push(box(0.13, 0.036, 0.04, 0, 0.91, 0.115, 0, 0, 0), 'head', true);
  push(box(0.036, 0.105, 0.04, 0, 0.89, 0.118, 0, 0, 0), 'head', true);
  // Central reliquary crown spire + twin sweeping wing-crest brow horns
  push(cone(0.055, 0.16, low ? 4 : 6, 0, 1.05, 0.01, -0.1, 0, 0), 'head', true);
  if (!low) {
    for (const sx of [-1, 1] as const) {
      if (p.tier >= 4) {
        // Thicker beveled winged crown fins pitched cleanly back so they reflect warm bronze without white specular hotspots
        push(taperBox(0.04, 0.06, 0.025, 0.15, 0.15, sx * 0.115, 0.98, -0.01, -0.35, sx * -0.2, sx * -0.42), 'head', false);
      } else {
        push(sweptBlade(sx, 0.11, 0.032, 0.15, 0.02, -0.06, 0.11, sx * 0.12, 0.96, 0.01, 0, sx * -0.15, sx * -0.18), 'head', false);
      }
    }
    push(taperBox(0.15, 0.028, 0.19, 0.035, 0.18, 0, 0.96, 0.04, 0.16, 0, 0), 'head', false);
  }

  // Iconic rotating Relic Warden halo ring anchored behind the crown
  push(torus(0.32, 0.023, rSeg, tSeg, 0, 0.88, -0.1, 0, 0, 0), 'halo', false);
  push(torus(0.23, 0.015, rSeg, tSeg, 0, 0.88, -0.1, 0, 0, 0), 'halo', true);
  if (!low) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      push(cone(0.026, 0.12, 4, Math.cos(a) * 0.36, 0.88 + Math.sin(a) * 0.36, -0.1, 0, 0, a - Math.PI / 2), 'halo', true);
    }
  }

  // Anchored shoulder yokes + swept winged mantles + sleek faceted twin relic lances (NO bulky elbow wedges!)
  for (const [sx, mantleBone, lanceBone] of [
    [-1, 'mantleL', 'lanceL'],
    [1, 'mantleR', 'lanceR'],
  ] as const) {
    push(along([sx * 0.14, 0.68, 0.0], [sx * 0.28, 0.67, 0.02], 0.04, low ? 4 : 6), mantleBone, false);
    push(sweptBlade(sx, 0.22, 0.075, 0.24, 0.036, -0.1, 0.16, sx * 0.25, 0.72, -0.01, 0, sx * -0.14, sx * -0.18), mantleBone, false);
    if (!low) {
      push(sph(0.052, 6, 5, sx * 0.27, 0.66, 0.03), mantleBone, true);
      if (p.tier >= 5) {
        // Recessed faceted gilded jewel emblem mounted flush on each swept mantle pauldron
        push(taperBox(0.08, 0.022, 0.06, 0.022, 0.12, sx * 0.25, 0.74, -0.02, 0, sx * -0.14, sx * -0.18), mantleBone, true);
      }
    }
    const lx = sx * 0.34;
    push(along([sx * 0.27, 0.66, 0.03], [lx, 0.6, 0.12], 0.032, low ? 4 : 6), lanceBone, false);
    // Sleek tapered hexagonal vambrace sleeve (true wFront/hFront/wBack/hBack/depth -> streamlined & regal!)
    push(taperBox(0.068, 0.072, 0.088, 0.092, 0.34, lx, 0.6, 0.18, 0, 0, 0), lanceBone, false);
    // Elongated faceted relic crystal lance spear
    push(cone(0.048, 0.58, low ? 4 : 6, lx, 0.6, 0.59, Math.PI / 2, 0, 0), lanceBone, true);
    if (!low) {
      push(torus(0.056, 0.013, 5, 10, lx, 0.6, 0.34, 0, 0, 0), lanceBone, true);
      push(torus(0.042, 0.01, 5, 10, lx, 0.6, 0.46, 0, 0, 0), lanceBone, false);
      // Twin slender forward guard vanes hugging the lance barrel
      push(taperBox(0.014, 0.032, 0.022, 0.052, 0.26, lx + sx * 0.046, 0.6, 0.28, 0, 0, 0), lanceBone, false);
      push(taperBox(0.014, 0.032, 0.022, 0.052, 0.2, lx - sx * 0.044, 0.6, 0.25, 0, 0, 0), lanceBone, false);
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

  const makeFloat = (name: string, dur: number, lean: number, haloSpeed: number) => {
    const times = frames(dur);
    const plinthPos: number[] = [];
    const torsoRot: [number, number, number][] = [];
    const haloRot: [number, number, number][] = [];
    const mantleLRot: [number, number, number][] = [];
    const mantleRRot: [number, number, number][] = [];
    for (const t of times) {
      const p = (t / dur) * Math.PI * 2;
      plinthPos.push(...localPos('plinth', 0, Math.sin(p) * 0.036, 0));
      torsoRot.push([lean + Math.sin(p) * 0.03, 0, 0]);
      haloRot.push([0, 0, p * haloSpeed]);
      mantleLRot.push([0, 0, Math.sin(p) * 0.07]);
      mantleRRot.push([0, 0, -Math.sin(p) * 0.07]);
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
    const torsoRot: [number, number, number][] = [];
    const lanceLRot: [number, number, number][] = [];
    const lanceRRot: [number, number, number][] = [];
    const haloRot: [number, number, number][] = [];
    const haloScale: number[] = [];
    for (const t of times) {
      const charge = bell(t, 0, 0.42);
      const fire = bell(t, 0.38, 0.66);
      torsoRot.push([tier >= 4 ? -charge * 0.1 + fire * 0.2 : 0, 0, 0]);
      lanceLRot.push([tier >= 4 ? -charge * 0.12 + fire * 0.14 : 0, -charge * (tier >= 4 ? 0.18 : 0.12) + fire * (tier >= 4 ? 0.22 : 0.16), 0]);
      lanceRRot.push([tier >= 4 ? -charge * 0.12 + fire * 0.14 : 0, charge * (tier >= 4 ? 0.18 : 0.12) - fire * (tier >= 4 ? 0.22 : 0.16), 0]);
      haloRot.push([0, 0, (t / dur) * Math.PI * 4]);
      const s = 1 + (charge + fire) * (tier >= 4 ? 0.22 : 0.16);
      haloScale.push(s, s, s);
    }
    return new THREE.AnimationClip('attack', dur, [
      quatTrack('torso', times, torsoRot),
      quatTrack('lanceL', times, lanceLRot),
      quatTrack('lanceR', times, lanceRRot),
      quatTrack('halo', times, haloRot),
      scaleTrack('halo', times, haloScale),
    ]);
  })();

  const deathClips = (() => {
    const dur = 1.25;
    const times = frames(dur);
    const explodeAt = DEATH_EXPLODE_AT.warden;

    // 1. death — Fallen-guardian bow
    const bowClip = (() => {
      const plinthPos: number[] = [];
      const torsoRot: [number, number, number][] = [];
      const headRot: [number, number, number][] = [];
      const lanceLRot: [number, number, number][] = [];
      const lanceRRot: [number, number, number][] = [];
      const haloRot: [number, number, number][] = [];
      const haloScale: number[] = [];
      for (const t of times) {
        const f = impactFall(t, 0.08, 0.74, 0.06);
        plinthPos.push(...localPos('plinth', 0, -f * 0.01, 0));
        torsoRot.push([f * 0.62, f * 0.18, f * 0.06]);
        headRot.push([f * 0.36, 0, 0]);
        lanceLRot.push([f * 0.08, 0, -f * 0.42]);
        lanceRRot.push([f * 0.08, 0, f * 0.42]);
        haloRot.push([-f * 0.82, 0, f * 0.9]);
        const s = Math.max(0.14, 1 - smooth(t, 0.3, 0.95) * 0.86);
        haloScale.push(s, s, s);
      }
      return new THREE.AnimationClip('death', dur, [
        posTrack('plinth', times, plinthPos),
        quatTrack('torso', times, torsoRot),
        quatTrack('head', times, headRot),
        quatTrack('lanceL', times, lanceLRot),
        quatTrack('lanceR', times, lanceRRot),
        quatTrack('halo', times, haloRot),
        scaleTrack('halo', times, haloScale),
      ]);
    })();

    // 2. death_2 — Backward ascension collapse
    const backClip = (() => {
      const plinthPos: number[] = [];
      const plinthRot: [number, number, number][] = [];
      const torsoRot: [number, number, number][] = [];
      const mantleLRot: [number, number, number][] = [];
      const mantleRRot: [number, number, number][] = [];
      const lanceLRot: [number, number, number][] = [];
      const lanceRRot: [number, number, number][] = [];
      const haloScale: number[] = [];
      for (const t of times) {
        const f = impactFall(t, 0.08, 0.72, 0.08);
        plinthPos.push(...localPos('plinth', 0, f * 0.06, -f * 0.08));
        plinthRot.push([-f * 1.28, 0, 0]);
        torsoRot.push([-f * 0.28, 0, 0]);
        mantleLRot.push([0, 0, f * 0.42]);
        mantleRRot.push([0, 0, -f * 0.42]);
        lanceLRot.push([f * 1.42, -f * 0.25, -f * 0.35]);
        lanceRRot.push([f * 1.42, f * 0.25, f * 0.35]);
        const s = Math.max(0.12, 1 - smooth(t, 0.35, 0.9) * 0.88);
        haloScale.push(s, s, s);
      }
      return new THREE.AnimationClip('death_2', dur, [
        posTrack('plinth', times, plinthPos),
        quatTrack('plinth', times, plinthRot),
        quatTrack('torso', times, torsoRot),
        quatTrack('mantleL', times, mantleLRot),
        quatTrack('mantleR', times, mantleRRot),
        quatTrack('lanceL', times, lanceLRot),
        quatTrack('lanceR', times, lanceRRot),
        scaleTrack('halo', times, haloScale),
      ]);
    })();

    // 3. death_3 — Corkscrew flank fall
    const corkClip = (() => {
      const plinthPos: number[] = [];
      const plinthRot: [number, number, number][] = [];
      const torsoRot: [number, number, number][] = [];
      const mantleLRot: [number, number, number][] = [];
      const mantleRRot: [number, number, number][] = [];
      const haloScale: number[] = [];
      for (const t of times) {
        const f = impactFall(t, 0.06, 0.74, 0.08);
        const spin = smooth(t, 0.02, 0.72);
        plinthPos.push(...localPos('plinth', f * 0.08, f * 0.12, 0));
        plinthRot.push([f * 0.14, spin * 3.15, f * 1.38]);
        torsoRot.push([f * 0.18, 0, f * 0.16]);
        mantleLRot.push([0, 0, -f * 0.38]);
        mantleRRot.push([0, 0, f * 0.52]);
        const s = Math.max(0.14, 1 - smooth(t, 0.4, 0.95) * 0.86);
        haloScale.push(s, s, s);
      }
      return new THREE.AnimationClip('death_3', dur, [
        posTrack('plinth', times, plinthPos),
        quatTrack('plinth', times, plinthRot),
        quatTrack('torso', times, torsoRot),
        quatTrack('mantleL', times, mantleLRot),
        quatTrack('mantleR', times, mantleRRot),
        scaleTrack('halo', times, haloScale),
      ]);
    })();

    // 4. death_4 — Halo fracture & statue lock
    const statueClip = (() => {
      const plinthPos: number[] = [];
      const haloPos: number[] = [];
      const haloRot: [number, number, number][] = [];
      const headRot: [number, number, number][] = [];
      const mantleLRot: [number, number, number][] = [];
      const mantleRRot: [number, number, number][] = [];
      const lanceLRot: [number, number, number][] = [];
      const lanceRRot: [number, number, number][] = [];
      for (const t of times) {
        const f = impactFall(t, 0.16, 0.76, 0.07);
        const vib = t < 0.25 ? Math.sin(t * 72) * 0.015 : 0;
        plinthPos.push(...localPos('plinth', 0, -f * 0.09, 0));
        haloPos.push(...localPos('halo', vib, -f * 0.24, f * 0.06));
        haloRot.push([f * 1.48, f * 0.25, vib * 2.0]);
        headRot.push([f * 0.52, 0, 0]);
        mantleLRot.push([0, 0, -f * 0.34]);
        mantleRRot.push([0, 0, f * 0.34]);
        lanceLRot.push([f * 0.42, f * 0.18, 0]);
        lanceRRot.push([f * 0.42, -f * 0.18, 0]);
      }
      return new THREE.AnimationClip('death_4', dur, [
        posTrack('plinth', times, plinthPos),
        posTrack('halo', times, haloPos),
        quatTrack('halo', times, haloRot),
        quatTrack('head', times, headRot),
        quatTrack('mantleL', times, mantleLRot),
        quatTrack('mantleR', times, mantleRRot),
        quatTrack('lanceL', times, lanceLRot),
        quatTrack('lanceR', times, lanceRRot),
      ]);
    })();

    // 5. death_explode — Aegis relic supernova
    const explodeClip = (() => {
      const plinthPos: number[] = [];
      const haloPos: number[] = [];
      const haloRot: [number, number, number][] = [];
      const haloScale: number[] = [];
      const headPos: number[] = [];
      const headRot: [number, number, number][] = [];
      const mantleLPos: number[] = [];
      const mantleLRot: [number, number, number][] = [];
      const mantleRPos: number[] = [];
      const mantleRRot: [number, number, number][] = [];
      const lanceLPos: number[] = [];
      const lanceLRot: [number, number, number][] = [];
      const lanceRPos: number[] = [];
      const lanceRRot: [number, number, number][] = [];
      for (const t of times) {
        const pre = t < explodeAt;
        const tau = Math.max(0, t - explodeAt);
        const drop = impactFall(t, explodeAt, explodeAt + 0.36, 0.08);
        plinthPos.push(...localPos('plinth', 0, -drop * 0.09, 0));

        const hs = pre ? 1 + (t / explodeAt) * 1.0 : Math.max(0.28, 1.8 - tau * 2.4);
        haloScale.push(hs, hs, hs);
        const ho = ballisticOffset(tau, -0.28, 2.55, -0.58, 0.42);
        haloPos.push(...localPos('halo', ho[0], ho[1], ho[2]));
        haloRot.push([tau * 4.8, tau * 2.4, pre ? t * 18 : tau * 6.0]);

        const hd = ballisticOffset(tau, 0.22, 2.15, 0.42, 0.44);
        headPos.push(...localPos('head', hd[0], hd[1], hd[2]));
        headRot.push([tau * 5.2, tau * -3.1, tau * 4.2]);

        const ml = ballisticOffset(tau, -0.98, 1.65, 0.28, 0.30);
        mantleLPos.push(...localPos('mantleL', ml[0], ml[1], ml[2]));
        mantleLRot.push([tau * 3.8, tau * -3.2, pre ? (t / explodeAt) * -0.25 : tau * 4.4]);

        const mr = ballisticOffset(tau, 0.98, 1.68, -0.28, 0.30);
        mantleRPos.push(...localPos('mantleR', mr[0], mr[1], mr[2]));
        mantleRRot.push([tau * -3.8, tau * 3.2, pre ? (t / explodeAt) * 0.25 : tau * -4.4]);

        const ll = ballisticOffset(tau, -0.32, 1.35, 0.85, 0.06);
        lanceLPos.push(...localPos('lanceL', ll[0], ll[1], ll[2]));
        lanceLRot.push([tau * 5.1, tau * -2.2, tau * 2.9]);

        const lr = ballisticOffset(tau, 0.32, 1.42, 0.82, 0.06);
        lanceRPos.push(...localPos('lanceR', lr[0], lr[1], lr[2]));
        lanceRRot.push([tau * -4.9, tau * 2.5, tau * -2.8]);
      }
      return new THREE.AnimationClip('death_explode', dur, [
        posTrack('plinth', times, plinthPos),
        posTrack('halo', times, haloPos),
        quatTrack('halo', times, haloRot),
        scaleTrack('halo', times, haloScale),
        posTrack('head', times, headPos),
        quatTrack('head', times, headRot),
        posTrack('mantleL', times, mantleLPos),
        quatTrack('mantleL', times, mantleLRot),
        posTrack('mantleR', times, mantleRPos),
        quatTrack('mantleR', times, mantleRRot),
        posTrack('lanceL', times, lanceLPos),
        quatTrack('lanceL', times, lanceLRot),
        posTrack('lanceR', times, lanceRPos),
        quatTrack('lanceR', times, lanceRRot),
      ]);
    })();

    return [bowClip, backClip, corkClip, statueClip, explodeClip];
  })();

  return [
    makeFloat('idle', 1.8, 0, 1),
    makeFloat('walk', 0.95, 0.14, 1.5),
    makeFloat('run', 0.72, 0.22, 2.0),
    attackClip,
    ...deathClips,
    makeFloat('build', 1.3, 0.05, 1.4),
    makeFloat('gather', 1.3, 0.05, 1.4),
    makeFloat('work', 1.3, 0.05, 1.5),
  ];
}
