import { ATTACHMENTS } from '../../sim/defs.ts';
import { along, box, cyl, sph, taperBox, torus, type BuiltModel } from '../rigkit.ts';
import { assembleStructure, crystalSpire, kilnSlit, pillarRing, steppedPlinth, type StructurePart } from '../structkit.ts';

export const FOUNDRY_VERSIONS = ['v1', 'v2', 'v3'] as const;

interface Profile {
  tier: 1 | 2 | 3;
  hullHex: string;
  hullAccent: string;
  glow: number;
}

const PROFILES: Record<string, Profile> = {
  v1: { tier: 1, hullHex: '#7d858e', hullAccent: '#9b7b4c', glow: 1.05 },
  v2: { tier: 2, hullHex: '#69727b', hullAccent: '#b48a4f', glow: 1.2 },
  v3: { tier: 3, hullHex: '#59616a', hullAccent: '#c49652', glow: 1.32 },
};

/** Build a Foundry (`v1`–`v3`) using shared `structkit` primitives. */
export function buildFoundry(version: string): BuiltModel {
  const p = PROFILES[version];
  if (!p) throw new Error(`Unknown foundry version ${version}`);
  return assembleStructure({
    id: 'foundry',
    version,
    lod0Parts: makeParts(p, 0),
    lod1Parts: makeParts(p, 1),
    materials: {
      hullHex: p.hullHex,
      hullAccent: p.hullAccent,
      metalness: 0.72,
      roughness: 0.42,
      glassPattern: 'kiln',
      glow: p.glow,
    },
    attachments: ATTACHMENTS.foundry,
    footprint: [3, 3],
  });
}

function makeParts(p: Profile, lod: 0 | 1): StructurePart[] {
  const parts: StructurePart[] = [];
  const seg = lod === 0 ? 8 : 6;
  const add = (geo: THREE.BufferGeometry, team = false) => parts.push({ geo, team });

  // Stepped octagonal foundation apron (stays inside 3x3m bounds).
  for (const plinth of steppedPlinth(2.68, 2.68, lod === 0 ? 2 : 1, 0.19, 0)) add(plinth, false);
  add(cyl(0.88, 1.06, 0.22, seg, 0, 0.46, 0), false);

  // Central furnace tower + glowing glass crucible core.
  add(cyl(0.46, 0.68, 1.18, seg, 0, 1.12, 0), false);
  add(cyl(0.32, 0.42, 0.88, seg, 0, 1.16, 0), true);
  add(torus(0.62, 0.055, lod === 0 ? 6 : 5, lod === 0 ? 12 : 8, 0, 1.56, 0, Math.PI / 2, 0, 0), true);
  add(crystalSpire(0.22, 0.56, lod === 0 ? 6 : 4, 0, 1.92, 0), true);

  // Four corner buttress pylons clasping the crucible.
  for (const pillar of pillarRing(4, 0.92, 0.1, 0.15, 0.96, 0.34, 0.16)) add(pillar, false);

  // Forward courier drop-off hearth (+Z).
  add(taperBox(1.05, 0.18, 1.25, 0.2, 0.56, 0, 0.12, 1.1, 0, 0, 0), false);
  add(kilnSlit(0.76, 0.07, 0.14, 0, 0.24, 1.26, 0), true);

  if (p.tier >= 2 && lod === 0) {
    // Diagonal brace ribs & vertical kiln slits around the central stack.
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      add(along([cx * 0.96, 0.5, cz * 0.96], [cx * 0.54, 1.56, cz * 0.54], 0.055, 6), false);
      add(kilnSlit(0.14, 0.54, 0.09, Math.sin(a + Math.PI / 4) * 0.56, 1.1, Math.cos(a + Math.PI / 4) * 0.56, a + Math.PI / 4), true);
    }
    // Flanking cooling ducts + collar brackets.
    add(cyl(0.68, 0.72, 0.09, 8, 0, 1.56, 0), false);
    add(box(0.24, 0.32, 0.24, -0.82, 0.45, 0.65), false);
    add(box(0.24, 0.32, 0.24, 0.82, 0.45, 0.65), false);
  }

  if (p.tier >= 3 && lod === 0) {
    // Upper crown fins, floating containment halo, and illuminated pouring channels.
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      add(taperBox(0.08, 0.28, 0.14, 0.18, 0.24, Math.sin(a) * 0.48, 1.72, Math.cos(a) * 0.48, 0, a, 0), false);
    }
    add(torus(0.36, 0.032, 6, 12, 0, 2.08, 0, Math.PI / 2, 0, 0), false);
    add(sph(0.11, 8, 6, 0, 2.52, 0, 1, 1.25, 1), true);
    // Side delivery guide lanterns on forward hearth apron.
    add(box(0.1, 0.22, 0.1, -0.52, 0.28, 1.28), false);
    add(box(0.1, 0.22, 0.1, 0.52, 0.28, 1.28), false);
    add(box(0.07, 0.08, 0.07, -0.52, 0.43, 1.28), true);
    add(box(0.07, 0.08, 0.07, 0.52, 0.43, 1.28), true);
  }

  return parts;
}

import type * as THREE from 'three';
