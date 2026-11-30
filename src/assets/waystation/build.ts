import type * as THREE from 'three';
import { ATTACHMENTS } from '../../sim/defs.ts';
import { along, box, cyl, taperBox, torus, type BuiltModel } from '../rigkit.ts';
import { assembleStructure, crystalSpire, kilnSlit, steppedPlinth, type StructurePart } from '../structkit.ts';

export const WAYSTATION_VERSIONS = ['v1', 'v2', 'v3'] as const;

interface Profile {
  tier: 1 | 2 | 3;
  hullHex: string;
  hullAccent: string;
  glow: number;
}

const PROFILES: Record<string, Profile> = {
  v1: { tier: 1, hullHex: '#7d858e', hullAccent: '#94784d', glow: 1.05 },
  v2: { tier: 2, hullHex: '#6c757e', hullAccent: '#b0894f', glow: 1.2 },
  v3: { tier: 3, hullHex: '#5c6670', hullAccent: '#c49652', glow: 1.32 },
};

/** Build a Waystation (`v1`–`v3`) — compact 2×2 forward drop-off depot and beacon spire. */
export function buildWaystation(version: string): BuiltModel {
  const p = PROFILES[version];
  if (!p) throw new Error(`Unknown waystation version ${version}`);
  return assembleStructure({
    id: 'waystation',
    version,
    lod0Parts: makeParts(p, 0),
    lod1Parts: makeParts(p, 1),
    materials: {
      hullHex: p.hullHex,
      hullAccent: p.hullAccent,
      metalness: 0.7,
      roughness: 0.4,
      glassPattern: 'lattice',
      glow: p.glow,
    },
    attachments: ATTACHMENTS.waystation,
    footprint: [2, 2],
  });
}

function makeParts(p: Profile, lod: 0 | 1): StructurePart[] {
  const parts: StructurePart[] = [];
  const seg = lod === 0 ? 8 : 6;
  const add = (geo: THREE.BufferGeometry, team = false) => parts.push({ geo, team });

  // Compact octagonal/chamfered unloading pad inside 2x2m bounds.
  for (const plinth of steppedPlinth(1.78, 1.78, 1, 0.16, 0)) add(plinth, false);
  add(cyl(0.68, 0.76, 0.14, seg, 0, 0.22, 0), false);
  add(torus(0.56, 0.04, lod === 0 ? 6 : 5, lod === 0 ? 12 : 8, 0, 0.29, 0, Math.PI / 2, 0, 0), true);

  // Off-center bronze relay pylon leaving open deck space at +Z for cargo drop-off.
  add(cyl(0.08, 0.13, 1.24, 6, 0, 0.88, -0.28), false);
  add(crystalSpire(0.16, 0.44, lod === 0 ? 6 : 4, 0, 1.44, -0.28), true);

  // Forward dock bumper framing carry point (+Z).
  add(taperBox(0.92, 0.12, 1.06, 0.14, 0.34, 0, 0.12, 0.68, 0, 0, 0), false);
  add(kilnSlit(0.62, 0.06, 0.08, 0, 0.21, 0.82, 0), true);

  if (p.tier >= 2 && lod === 0) {
    // Tripod pylon struts + cantilevered crane boom overhanging the unloading pad.
    add(along([-0.48, 0.26, -0.46], [-0.06, 1.02, -0.28], 0.04, 6), false);
    add(along([0.48, 0.26, -0.46], [0.06, 1.02, -0.28], 0.04, 6), false);
    add(taperBox(0.1, 0.08, 0.14, 0.12, 0.72, 0, 1.18, 0.06, -0.14, 0, 0), false);
    add(along([0, 1.18, 0.36], [0, 0.82, 0.36], 0.025, 5), false);
    add(box(0.16, 0.16, 0.16, 0, 0.72, 0.36), true);
    // Side crate guide rails on the pad.
    add(box(0.12, 0.18, 0.66, -0.58, 0.26, 0.2), false);
    add(box(0.12, 0.18, 0.66, 0.58, 0.26, 0.2), false);
  }

  if (p.tier >= 3 && lod === 0) {
    // Open-cage prism crown + directional radar vanes around the beacon spire.
    add(torus(0.24, 0.028, 6, 10, 0, 1.54, -0.28, Math.PI / 2, 0, 0), false);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      add(box(0.035, 0.34, 0.08, Math.cos(a) * 0.22, 1.62, -0.28 + Math.sin(a) * 0.22, 0, -a, 0), false);
    }
    // Illuminated corner deck bollards.
    for (const [bx, bz] of [[-0.68, 0.68], [0.68, 0.68], [-0.68, -0.68], [0.68, -0.68]] as const) {
      add(box(0.1, 0.2, 0.1, bx, 0.22, bz), false);
      add(box(0.06, 0.06, 0.06, bx, 0.35, bz), true);
    }
  }

  return parts;
}
