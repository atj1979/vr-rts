import type * as THREE from 'three';
import { ATTACHMENTS } from '../../sim/defs.ts';
import { along, box, cyl, torus, type BuiltModel } from '../rigkit.ts';
import { assembleStructure, crystalSpire, kilnSlit, steppedPlinth, type StructurePart } from '../structkit.ts';

export const SPIRE_VERSIONS = ['v1', 'v2', 'v3'] as const;

interface Profile {
  tier: 1 | 2 | 3;
  hullHex: string;
  hullAccent: string;
  glow: number;
}

const PROFILES: Record<string, Profile> = {
  v1: { tier: 1, hullHex: '#6c7682', hullAccent: '#9c8357', glow: 1.15 },
  v2: { tier: 2, hullHex: '#5c6674', hullAccent: '#b49055', glow: 1.3 },
  v3: { tier: 3, hullHex: '#4f5a68', hullAccent: '#c99f58', glow: 1.45 },
};

/** Build a Prism Spire (`v1`–`v3`) — 2×2 defensive refractive crystal turret. */
export function buildSpire(version: string): BuiltModel {
  const p = PROFILES[version];
  if (!p) throw new Error(`Unknown spire version ${version}`);
  return assembleStructure({
    id: 'spire',
    version,
    lod0Parts: makeParts(p, 0),
    lod1Parts: makeParts(p, 1),
    materials: {
      hullHex: p.hullHex,
      hullAccent: p.hullAccent,
      metalness: 0.72,
      roughness: 0.36,
      glassPattern: 'prism',
      glow: p.glow,
    },
    attachments: ATTACHMENTS.spire,
    footprint: [2, 2],
  });
}

function makeParts(p: Profile, lod: 0 | 1): StructurePart[] {
  const parts: StructurePart[] = [];
  const seg = lod === 0 ? 8 : 6;
  const add = (geo: THREE.BufferGeometry, team = false) => parts.push({ geo, team });

  // Armored hexagonal foundation + tapering turret column inside 2x2m footprint.
  for (const plinth of steppedPlinth(1.72, 1.72, 1, 0.18, 0)) add(plinth, false);
  add(cyl(0.58, 0.74, 0.24, seg, 0, 0.28, 0), false);
  add(cyl(0.28, 0.5, 0.94, seg, 0, 0.86, 0), false);
  // Floating refractive prism crystal core & focusing halo.
  add(torus(0.46, 0.055, lod === 0 ? 6 : 5, lod === 0 ? 14 : 8, 0, 1.44, 0, Math.PI / 2 - 0.22, 0, 0), true);
  add(crystalSpire(0.24, 0.62, lod === 0 ? 6 : 4, 0, 1.68, 0), true);

  // 4 armored buttress fins anchoring the tower.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    add(box(0.11, 0.66, 0.32, Math.cos(a) * 0.5, 0.54, Math.sin(a) * 0.5, 0, -a, 0), false);
  }

  if (p.tier >= 2 && lod === 0) {
    // Diagonal capacitor struts + glowing energy conduits up the shaft.
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      add(along([Math.cos(a) * 0.62, 0.24, Math.sin(a) * 0.62], [Math.cos(a) * 0.3, 1.18, Math.sin(a) * 0.3], 0.04, 6), false);
      add(kilnSlit(0.08, 0.44, 0.08, Math.cos(a) * 0.38, 0.82, Math.sin(a) * 0.38, -a), true);
    }
    add(torus(0.34, 0.032, 6, 12, 0, 1.16, 0, Math.PI / 2, 0, 0), false);
  }

  if (p.tier >= 3 && lod === 0) {
    // Upper tri-prong emitter cradle framing the hovering crystal.
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      add(along([Math.cos(a) * 0.3, 1.24, Math.sin(a) * 0.3], [Math.cos(a) * 0.42, 1.76, Math.sin(a) * 0.42], 0.036, 5), false);
      add(box(0.06, 0.14, 0.06, Math.cos(a) * 0.42, 1.82, Math.sin(a) * 0.42), true);
    }
    add(torus(0.54, 0.03, 6, 14, 0, 0.36, 0, Math.PI / 2, 0, 0), true);
  }

  return parts;
}
