import type * as THREE from 'three';
import { ATTACHMENTS } from '../../sim/defs.ts';
import { along, box, cyl, taperBox, type BuiltModel } from '../rigkit.ts';
import { assembleStructure, kilnSlit, steppedPlinth, type StructurePart } from '../structkit.ts';

export const ARMORY_VERSIONS = ['v1', 'v2', 'v3'] as const;

interface Profile {
  tier: 1 | 2 | 3;
  hullHex: string;
  hullAccent: string;
  glow: number;
}

const PROFILES: Record<string, Profile> = {
  v1: { tier: 1, hullHex: '#737c85', hullAccent: '#94784d', glow: 1.05 },
  v2: { tier: 2, hullHex: '#636c76', hullAccent: '#b0894f', glow: 1.2 },
  v3: { tier: 3, hullHex: '#555e68', hullAccent: '#c49652', glow: 1.3 },
};

/** Build an Armory (`v1`–`v3`) — broad, heavy-shouldered forge hall. */
export function buildArmory(version: string): BuiltModel {
  const p = PROFILES[version];
  if (!p) throw new Error(`Unknown armory version ${version}`);
  return assembleStructure({
    id: 'armory',
    version,
    lod0Parts: makeParts(p, 0),
    lod1Parts: makeParts(p, 1),
    materials: {
      hullHex: p.hullHex,
      hullAccent: p.hullAccent,
      metalness: 0.76,
      roughness: 0.38,
      glassPattern: 'prism',
      glow: p.glow,
    },
    attachments: ATTACHMENTS.armory,
    footprint: [3, 3],
  });
}

function makeParts(p: Profile, lod: 0 | 1): StructurePart[] {
  const parts: StructurePart[] = [];
  const add = (geo: THREE.BufferGeometry, team = false) => parts.push({ geo, team });

  // Broad armored plinth & twin shoulder bastions.
  for (const plinth of steppedPlinth(2.66, 2.48, 1, 0.24, 0)) add(plinth, false);
  add(taperBox(2.26, 0.56, 2.42, 0.62, 2.1, 0, 0.52, -0.04, 0, 0, 0), false);

  // Vaulted furnace crown running X-axis so silhouette stays wide & heavy.
  add(cyl(0.68, 0.68, 2.16, lod === 0 ? 8 : 6, 0, 0.98, -0.08, 0, 0, Math.PI / 2), false);

  // Twin side forge chimneys & glowing hearth strips.
  add(box(0.34, 0.72, 0.38, -0.78, 1.32, -0.26), false);
  add(box(0.34, 0.72, 0.38, 0.78, 1.32, -0.26), false);
  add(kilnSlit(0.24, 0.14, 0.28, -0.78, 1.72, -0.26, 0), true);
  add(kilnSlit(0.24, 0.14, 0.28, 0.78, 1.72, -0.26, 0), true);

  // Forward production bay (+Z muzzle exit) with radiant header bar.
  add(taperBox(1.18, 0.5, 1.34, 0.56, 0.48, 0, 0.52, 1.05, 0, 0, 0), false);
  add(kilnSlit(1.42, 0.12, 0.14, 0, 0.84, 1.18, 0), true);
  add(kilnSlit(0.86, 0.32, 0.08, 0, 0.44, 1.28, 0), true);

  if (p.tier >= 2 && lod === 0) {
    // Ribbed armored roof arches & side cooling louvres.
    for (const x of [-0.72, -0.24, 0.24, 0.72]) {
      add(box(0.1, 0.64, 1.48, x, 1.06, -0.08), false);
    }
    for (const sx of [-1, 1]) {
      add(taperBox(0.28, 0.44, 0.34, 0.52, 1.56, sx * 1.18, 0.46, 0, 0, 0, 0), false);
      add(kilnSlit(0.08, 0.18, 1.05, sx * 1.32, 0.54, 0, 0), true);
    }
    // Overhanging lance-forge gantry rail over the front exit.
    add(box(1.5, 0.1, 0.16, 0, 1.18, 1.02), false);
    add(along([-0.72, 0.8, 0.96], [-0.72, 1.18, 1.02], 0.05, 6), false);
    add(along([0.72, 0.8, 0.96], [0.72, 1.18, 1.02], 0.05, 6), false);
  }

  if (p.tier >= 3 && lod === 0) {
    // Cantilevered forge anvil arm + glowing tempered lance blanks in the bay mouth.
    add(taperBox(0.22, 0.12, 0.3, 0.14, 0.58, 0, 1.24, 1.08, -0.08, 0, 0), false);
    add(box(0.14, 0.08, 0.46, 0, 1.12, 1.24), true);
    // Corner buttress spurs & rear exhaust vents.
    for (const sx of [-1, 1]) {
      add(taperBox(0.2, 0.36, 0.28, 0.46, 0.38, sx * 1.12, 0.34, 1.04, 0, 0, 0), false);
      add(taperBox(0.24, 0.32, 0.32, 0.42, 0.42, sx * 0.92, 0.36, -1.1, 0, 0, 0), false);
      add(kilnSlit(0.16, 0.1, 0.08, sx * 0.78, 1.35, 0.04, 0), true);
    }
  }

  return parts;
}
