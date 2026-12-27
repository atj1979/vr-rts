import type * as THREE from 'three';
import type { AttachmentMap, MapFeatureKind } from '../../sim/defs.ts';
import { along, box, cone, cyl, sph, taperBox, torus, type BuiltModel } from '../rigkit.ts';
import { assembleStructure, crystalSpire, steppedPlinth, type StructurePart } from '../structkit.ts';

export const BLOOM_VERSIONS = ['v1', 'v2', 'v3'] as const;
export const BEETLE_VERSIONS = ['v1', 'v2', 'v3'] as const;
export const DORMANT_WARDEN_VERSIONS = ['v1', 'v2', 'v3'] as const;

export const APPROVED_BLOOM_VERSION = 'v3';
export const APPROVED_BEETLE_VERSION = 'v3';
export const APPROVED_DORMANT_WARDEN_VERSION = 'v3';

interface TierProfile {
  tier: 1 | 2 | 3;
  hullHex: string;
  hullAccent: string;
  glow: number;
}

const FEATURE_ATTACHMENTS: AttachmentMap = {
  muzzle: [0, 0.72, 0],
  carry: [0, 0.45, 0.25],
  selection_ring: [0, 0.03, 0],
};

const BLOOM_PROFILES: Record<string, TierProfile> = {
  v1: { tier: 1, hullHex: '#3f3834', hullAccent: '#564d47', glow: 1.0 },
  v2: { tier: 2, hullHex: '#333136', hullAccent: '#4a6b65', glow: 1.18 },
  v3: { tier: 3, hullHex: '#2c2f36', hullAccent: '#5e8880', glow: 1.32 },
};

const BEETLE_PROFILES: Record<string, TierProfile> = {
  v1: { tier: 1, hullHex: '#46392e', hullAccent: '#69533e', glow: 0.95 },
  v2: { tier: 2, hullHex: '#3c3027', hullAccent: '#826142', glow: 1.15 },
  v3: { tier: 3, hullHex: '#332822', hullAccent: '#996f46', glow: 1.28 },
};

const WARDEN_PROFILES: Record<string, TierProfile> = {
  v1: { tier: 1, hullHex: '#59544e', hullAccent: '#736c63', glow: 0.95 },
  v2: { tier: 2, hullHex: '#4c4b4e', hullAccent: '#7c7666', glow: 1.15 },
  v3: { tier: 3, hullHex: '#41444a', hullAccent: '#8f846b', glow: 1.3 },
};

/** Build Glassbloom Cluster flora (`v1`–`v3`): layered crystalline petals, root buttresses, and spore halo. */
export function buildBloom(version: string = APPROVED_BLOOM_VERSION): BuiltModel {
  const p = BLOOM_PROFILES[version];
  if (!p) throw new Error(`Unknown bloom version ${version}`);
  return assembleStructure({
    id: 'bloom',
    version,
    lod0Parts: makeBloomParts(p, 0),
    lod1Parts: makeBloomParts(p, 1),
    materials: {
      hullHex: p.hullHex,
      hullAccent: p.hullAccent,
      metalness: 0.25,
      roughness: 0.65,
      glassPattern: 'prism',
      glow: p.glow,
    },
    attachments: FEATURE_ATTACHMENTS,
    footprint: [1, 1],
  });
}

function makeBloomParts(p: TierProfile, lod: 0 | 1): StructurePart[] {
  const parts: StructurePart[] = [];
  const seg = lod === 0 ? 7 : 5;
  const add = (geo: THREE.BufferGeometry, team = false) => parts.push({ geo, team });

  // Basalt root mound
  add(cyl(0.28, 0.42, 0.12, seg, 0, 0.06, 0), false);
  add(cyl(0.18, 0.26, 0.12, seg, 0, 0.16, 0), false);

  // Outer 5 wide glass petals radiating outward
  const outerCount = lod === 0 ? 5 : 4;
  for (let i = 0; i < outerCount; i++) {
    const a = (i / outerCount) * Math.PI * 2;
    const x = Math.cos(a) * 0.2;
    const z = Math.sin(a) * 0.2;
    add(cone(0.11, 0.44, 4, x, 0.3, z, Math.sin(a) * 0.52, -a, -Math.cos(a) * 0.52), true);
  }
  add(sph(0.12, lod === 0 ? 8 : 6, lod === 0 ? 6 : 4, 0, 0.3, 0, 1, 1.15, 1), true);
  if (lod === 1 && p.tier >= 2) {
    // Preserve full vertical silhouette at low triangle cost (4-sided central crown spire)
    add(crystalSpire(0.085, 0.58, 4, 0, 0.30, 0), true);
  }

  if (p.tier >= 2 && lod === 0) {
    // Pass 2: Braided root buttresses + rotated inner crown of 6 slender crystalline petals + central calyx spire
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      add(along([Math.cos(a) * 0.42, 0.04, Math.sin(a) * 0.42], [Math.cos(a) * 0.14, 0.22, Math.sin(a) * 0.14], 0.045, 5), false);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const x = Math.cos(a) * 0.13;
      const z = Math.sin(a) * 0.13;
      add(cone(0.065, 0.38, 4, x, 0.42, z, Math.sin(a) * 0.26, -a, -Math.cos(a) * 0.26), true);
    }
    add(crystalSpire(0.08, 0.46, 5, 0, 0.28, 0), true);
  }

  if (p.tier >= 3 && lod === 0) {
    // Pass 3: Guarding stem ribs, curved tendril shoots & orbiting bioluminescent spore-beads
    add(torus(0.23, 0.026, 5, 12, 0, 0.25, 0, Math.PI / 2, 0, 0), false);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.25;
      add(along([Math.cos(a) * 0.16, 0.26, Math.sin(a) * 0.16], [Math.cos(a) * 0.36, 0.6, Math.sin(a) * 0.36], 0.022, 5), false);
      add(sph(0.052, 6, 5, Math.cos(a) * 0.37, 0.64, Math.sin(a) * 0.37), true);
    }
    // Bold upper stamen filaments & bright crown tips for tabletop readability
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      add(along([0, 0.54, 0], [Math.cos(a) * 0.14, 0.84, Math.sin(a) * 0.14], 0.018, 4), false);
      add(sph(0.042, 6, 5, Math.cos(a) * 0.14, 0.88, Math.sin(a) * 0.14), true);
    }
  }

  return parts;
}

/** Build Glassback Pack fauna (`v1`–`v3`): armored matriarch beetle, articulated legs, dorsal crystals & packmates. */
export function buildBeetle(version: string = APPROVED_BEETLE_VERSION): BuiltModel {
  const p = BEETLE_PROFILES[version];
  if (!p) throw new Error(`Unknown beetle version ${version}`);
  return assembleStructure({
    id: 'beetle',
    version,
    lod0Parts: makeBeetleParts(p, 0),
    lod1Parts: makeBeetleParts(p, 1),
    materials: {
      hullHex: p.hullHex,
      hullAccent: p.hullAccent,
      metalness: 0.4,
      roughness: 0.55,
      glassPattern: 'kiln',
      glow: p.glow,
    },
    attachments: FEATURE_ATTACHMENTS,
    footprint: [1, 1],
  });
}

function addSingleBeetle(
  add: (geo: THREE.BufferGeometry, team?: boolean) => void,
  ox: number,
  oz: number,
  scale: number,
  yaw: number,
  detail: 1 | 2 | 3,
  lod: 0 | 1,
): void {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const pt = (lx: number, ly: number, lz: number): [number, number, number] => [
    ox + (lx * cos + lz * sin) * scale,
    ly * scale,
    oz + (-lx * sin + lz * cos) * scale,
  ];

  // Main domed armored carapace + thorax (elevated for miniature-scale silhouette pop)
  const [bx, by, bz] = pt(0, 0.24, -0.02);
  add(sph(0.24 * scale, lod === 0 ? 8 : 6, lod === 0 ? 6 : 4, bx, by, bz, 1.05, 0.76, 1.32), true);
  const [hx, hy, hz] = pt(0, 0.18, 0.23);
  add(box(0.18 * scale, 0.13 * scale, 0.16 * scale, hx, hy, hz, 0.12, yaw, 0), false);
  // Horn crest
  const [cx, cy, cz] = pt(0, 0.32, 0.28);
  add(cone(0.055 * scale, 0.24 * scale, 4, cx, cy, cz, 0.52, yaw, 0), true);

  if (detail >= 2 && lod === 0) {
    // 6 splayed articulated legs
    for (const side of [-1, 1] as const) {
      for (const zOff of [-0.14, 0.0, 0.14]) {
        const knee = pt(side * 0.26, 0.17, zOff);
        const foot = pt(side * 0.35, 0.02, zOff + 0.03);
        const hip = pt(side * 0.13, 0.19, zOff);
        add(along(hip, knee, 0.03 * scale, 4), false);
        add(along(knee, foot, 0.024 * scale, 4), false);
      }
      // Curved mandibles
      const mBase = pt(side * 0.06, 0.14, 0.28);
      const mTip = pt(side * 0.03, 0.12, 0.39);
      add(along(mBase, mTip, 0.022 * scale, 4), false);
    }
    // Layered dark shell collar across thorax
    const [tx, ty, tz] = pt(0, 0.28, 0.08);
    add(taperBox(0.25 * scale, 0.11 * scale, 0.34 * scale, 0.13 * scale, 0.17 * scale, tx, ty, tz, 0, yaw, 0), false);
  }

  if (detail >= 3 && lod === 1) {
    // Single 4-sided primary dorsal crystal spire keeps beetle LOD1 silhouette height aligned with LOD0
    const [sx, sy, sz] = pt(0, 0.35, -0.04);
    add(crystalSpire(0.065 * scale, 0.38 * scale, 4, sx, sy, sz, -0.16, yaw, 0), true);
  }
  if (detail >= 3 && lod === 0) {
    // Bold faceted dorsal crystal spines sprouting from carapace
    for (const [lx, lz, h] of [[0, -0.04, 0.38], [-0.1, -0.1, 0.27], [0.1, -0.1, 0.27], [0, -0.18, 0.22]] as const) {
      const [sx, sy, sz] = pt(lx, 0.35, lz);
      add(crystalSpire(0.052 * scale, h * scale, 4, sx, sy, sz, -0.16, yaw, lx * 2.2), true);
    }
    // Glowing eye beads
    for (const side of [-1, 1] as const) {
      const [ex, ey, ez] = pt(side * 0.07, 0.22, 0.28);
      add(sph(0.028 * scale, 5, 4, ex, ey, ez), true);
    }
  }
}

function makeBeetleParts(p: TierProfile, lod: 0 | 1): StructurePart[] {
  const parts: StructurePart[] = [];
  const add = (geo: THREE.BufferGeometry, team = false) => parts.push({ geo, team });

  // Rocky mineral burrow pad
  add(cyl(0.34, 0.44, 0.08, lod === 0 ? 7 : 5, 0, 0.04, 0), false);

  // Matriarch beetle
  addSingleBeetle(add, p.tier >= 2 ? -0.08 : 0, p.tier >= 2 ? 0.04 : 0, p.tier >= 2 ? 0.88 : 1.0, 0.35, p.tier, lod);

  if (p.tier >= 2 && lod === 0) {
    // Pass 2: Second juvenile beetle foraging beside matriarch
    addSingleBeetle(add, 0.24, -0.16, 0.56, -1.9, 2, lod);
  }

  if (p.tier >= 3 && lod === 0) {
    // Pass 3: Third small hatchling + crystal burrow cluster & egg pods
    addSingleBeetle(add, -0.22, -0.22, 0.48, 2.2, 2, lod);
    for (const [rx, rz] of [[0.24, 0.22], [0.14, 0.3], [-0.28, 0.18]] as const) {
      add(sph(0.055, 6, 5, rx, 0.1, rz, 1.1, 0.75, 1.1), true);
    }
    add(cone(0.09, 0.16, 5, 0.32, 0.11, 0.06, 0.1, 0.3, -0.2), false);
  }

  return parts;
}

/** Build Dormant Relic Warden ruin (`v1`–`v3`): stepped pedestal, buried sentinel hull, creeping vines & broken halo. */
export function buildDormantWarden(version: string = APPROVED_DORMANT_WARDEN_VERSION): BuiltModel {
  const p = WARDEN_PROFILES[version];
  if (!p) throw new Error(`Unknown dormant warden version ${version}`);
  return assembleStructure({
    id: 'dormant-warden',
    version,
    lod0Parts: makeDormantWardenParts(p, 0),
    lod1Parts: makeDormantWardenParts(p, 1),
    materials: {
      hullHex: p.hullHex,
      hullAccent: p.hullAccent,
      metalness: 0.55,
      roughness: 0.52,
      glassPattern: 'lattice',
      glow: p.glow,
    },
    attachments: FEATURE_ATTACHMENTS,
    footprint: [1, 1],
  });
}

function makeDormantWardenParts(p: TierProfile, lod: 0 | 1): StructurePart[] {
  const parts: StructurePart[] = [];
  const add = (geo: THREE.BufferGeometry, team = false) => parts.push({ geo, team });

  // Stepped ancient ruin plinth + circular stone socket
  for (const plinth of steppedPlinth(0.84, 0.84, p.tier >= 2 && lod === 0 ? 2 : 1, 0.1, 0)) add(plinth, false);
  add(cyl(0.32, 0.38, 0.08, lod === 0 ? 8 : 5, 0, 0.14, 0), false);

  // Slanted dormant armored sentinel torso half-buried in the pedestal
  add(taperBox(0.3, 0.42, 0.38, 0.44, 0.26, 0, 0.36, -0.02, 0.08, 0.1, 0.16), false);
  add(box(0.42, 0.12, 0.22, -0.02, 0.54, -0.02, 0.08, 0.1, 0.16), false);
  // Recessed glowing power core
  add(crystalSpire(0.09, 0.24, lod === 0 ? 6 : 4, -0.02, 0.34, 0.13, Math.PI / 2, 0, 0), true);
  if (lod === 1 && p.tier >= 2) {
    // Simplified head + crest silhouette so dormant-warden LOD1 height matches LOD0
    add(box(0.18, 0.22, 0.18, -0.06, 0.67, 0, 0.12, 0.1, 0.22), false);
    add(cone(0.08, 0.28, 4, -0.09, 0.86, 0.02, 0.1, 0, 0.24), true);
  }

  if (p.tier >= 2 && lod === 0) {
    // Pass 2: Armored head crest, winged pauldrons, and powered-down twin emitter arms
    add(box(0.18, 0.2, 0.18, -0.06, 0.66, 0, 0.12, 0.1, 0.22), false);
    add(cone(0.07, 0.22, 4, -0.09, 0.82, 0.02, 0.1, 0, 0.24), true);
    add(cone(0.12, 0.38, 5, -0.26, 0.56, -0.02, 0, 0, 0.48), false);
    add(cone(0.12, 0.38, 5, 0.24, 0.48, -0.04, 0, 0, -0.26), false);
    // Resting arc-emitter arms
    add(along([-0.24, 0.44, 0.02], [-0.28, 0.2, 0.28], 0.045, 5), false);
    add(along([0.22, 0.4, 0.0], [0.3, 0.18, 0.22], 0.045, 5), false);
    add(cyl(0.032, 0.04, 0.22, 5, -0.28, 0.16, 0.34, Math.PI / 2, 0.15, 0), true);
    add(cyl(0.032, 0.04, 0.22, 5, 0.3, 0.15, 0.28, Math.PI / 2, -0.2, 0), true);
  }

  if (p.tier >= 3 && lod === 0) {
    // Pass 3: Fractured stone arch ribs framing the ruin, creeping glass-vines, and tilted broken halo crown
    add(along([-0.38, 0.14, -0.3], [-0.26, 0.78, -0.2], 0.045, 5), false);
    add(along([0.38, 0.14, -0.3], [0.28, 0.62, -0.18], 0.045, 5), false);
    // Tilted ancient halo ring behind head (thickened & raised for tabletop contrast)
    add(torus(0.27, 0.034, 6, 14, -0.06, 0.76, -0.08, 0.24, 0.14, 0.26), true);
    // Glowing shoulder trim accents so the buried torso reads against dark basalt
    add(box(0.46, 0.04, 0.08, -0.02, 0.58, 0.08, 0.08, 0.1, 0.16), true);
    // Overgrown crystal vine tendrils climbing the plinth & chest
    add(along([-0.34, 0.12, 0.32], [-0.14, 0.36, 0.14], 0.024, 4), true);
    add(along([0.32, 0.12, 0.28], [0.16, 0.32, 0.12], 0.024, 4), true);
    // Corner rubble stones
    for (const [rx, rz] of [[-0.36, 0.32], [0.36, 0.34], [0.34, -0.34]] as const) {
      add(box(0.11, 0.09, 0.1, rx, 0.12, rz, 0.2, rx * 3, 0.15), false);
    }
  }

  return parts;
}

/** Build the approved `v3` model for any interactive landscape feature kind. */
export function buildFeatureModel(kind: MapFeatureKind, version = 'v3'): BuiltModel {
  if (kind === 'bloom') return buildBloom(version);
  if (kind === 'beetle') return buildBeetle(version);
  return buildDormantWarden(version);
}
