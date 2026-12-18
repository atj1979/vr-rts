import type * as THREE from 'three';
import { ATTACHMENTS } from '../../sim/defs.ts';
import { along, box, cone, cyl, place, taperBox, torus, type BuiltModel } from '../rigkit.ts';
import { assembleStructure, crystalSpire, kilnSlit, steppedPlinth, type StructurePart } from '../structkit.ts';

export const SPIRE_VERSIONS = ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8'] as const;

interface Profile {
  tier: number;
  hullHex: string;
  hullAccent: string;
  metalness: number;
  roughness: number;
  glow: number;
}

const PROFILES: Record<string, Profile> = {
  v1: { tier: 1, hullHex: '#6c7682', hullAccent: '#9c8357', metalness: 0.72, roughness: 0.36, glow: 1.15 },
  v2: { tier: 2, hullHex: '#5c6674', hullAccent: '#b49055', metalness: 0.72, roughness: 0.36, glow: 1.3 },
  v3: { tier: 3, hullHex: '#4f5a68', hullAccent: '#c99f58', metalness: 0.72, roughness: 0.36, glow: 1.45 },
  v4: { tier: 4, hullHex: '#a4aebc', hullAccent: '#d6a456', metalness: 0.44, roughness: 0.38, glow: 1.52 },
  v5: { tier: 5, hullHex: '#a7b1bf', hullAccent: '#d8a658', metalness: 0.43, roughness: 0.39, glow: 1.55 },
  v6: { tier: 6, hullHex: '#a3adbb', hullAccent: '#d8a658', metalness: 0.39, roughness: 0.42, glow: 1.56 },
  v7: { tier: 7, hullHex: '#9fa9b8', hullAccent: '#dba95a', metalness: 0.36, roughness: 0.44, glow: 1.58 },
  v8: { tier: 8, hullHex: '#9ca6b5', hullAccent: '#dca95b', metalness: 0.35, roughness: 0.45, glow: 1.6 },
};

/** Build a Prism Spire (`v1`–`v4`): `v1`–`v3` legacy tower; `v4+` armored watch-bastion & open refractive lens observatory. */
export function buildSpire(version: string): BuiltModel {
  const p = PROFILES[version];
  if (!p) throw new Error(`Unknown spire version ${version}`);
  return assembleStructure({
    id: 'spire',
    version,
    lod0Parts: p.tier <= 3 ? makeLegacyParts(p, 0) : makeObservatoryParts(p, 0),
    lod1Parts: p.tier <= 3 ? makeLegacyParts(p, 1) : makeObservatoryParts(p, 1),
    materials: {
      hullHex: p.hullHex,
      hullAccent: p.hullAccent,
      metalness: p.metalness,
      roughness: p.roughness,
      glassPattern: 'prism',
      glow: p.glow,
    },
    attachments: ATTACHMENTS.spire,
    footprint: [2, 2],
  });
}

function makeLegacyParts(p: Profile, lod: 0 | 1): StructurePart[] {
  const parts: StructurePart[] = [];
  const seg = lod === 0 ? 8 : 6;
  const add = (geo: THREE.BufferGeometry, team = false) => parts.push({ geo, team });

  for (const plinth of steppedPlinth(1.72, 1.72, 1, 0.18, 0)) add(plinth, false);
  add(cyl(0.58, 0.74, 0.24, seg, 0, 0.28, 0), false);
  add(cyl(0.28, 0.5, 0.94, seg, 0, 0.86, 0), false);
  add(torus(0.46, 0.055, lod === 0 ? 6 : 5, lod === 0 ? 14 : 8, 0, 1.44, 0, Math.PI / 2 - 0.22, 0, 0), true);
  add(crystalSpire(0.24, 0.62, lod === 0 ? 6 : 4, 0, 1.68, 0), true);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    add(box(0.11, 0.66, 0.32, Math.cos(a) * 0.5, 0.54, Math.sin(a) * 0.5, 0, -a, 0), false);
  }

  if (p.tier >= 2 && lod === 0) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      add(along([Math.cos(a) * 0.62, 0.24, Math.sin(a) * 0.62], [Math.cos(a) * 0.3, 1.18, Math.sin(a) * 0.3], 0.04, 6), false);
      add(kilnSlit(0.08, 0.44, 0.08, Math.cos(a) * 0.38, 0.82, Math.sin(a) * 0.38, -a), true);
    }
    add(torus(0.34, 0.032, 6, 12, 0, 1.16, 0, Math.PI / 2, 0, 0), false);
  }

  if (p.tier >= 3 && lod === 0) {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      add(along([Math.cos(a) * 0.3, 1.24, Math.sin(a) * 0.3], [Math.cos(a) * 0.42, 1.76, Math.sin(a) * 0.42], 0.036, 5), false);
      add(box(0.06, 0.14, 0.06, Math.cos(a) * 0.42, 1.82, Math.sin(a) * 0.42), true);
    }
    add(torus(0.54, 0.03, 6, 14, 0, 0.36, 0, Math.PI / 2, 0, 0), true);
  }

  return parts;
}

/**
 * Armored Watch-Bastion & Refractive Crystal Observatory (`v4+`, 2×2m):
 *  - Lower half: Fluted octagonal defensive watch-bunker with sloped buttress shields, recessed arrow-slit windows & raised turret gallery deck.
 *  - Upper half: Open 4-rib parabolic brass observatory lantern cradling a giant faceted bipyramid lens crystal, twin canted reflector mirror dishes & harmonic condenser rings!
 */
function makeObservatoryParts(p: Profile, lod: 0 | 1): StructurePart[] {
  const parts: StructurePart[] = [];
  const seg = lod === 0 ? 8 : 6;
  const low = lod === 1;
  const add = (geo: THREE.BufferGeometry, team = false) => parts.push({ geo, team });

  // Broad armored octagonal fortress foundation (inside 2x2m bounds)
  add(cyl(0.84, 0.96, 0.2, 8, 0, 0.1, 0, 0, Math.PI / 8, 0), false);
  add(cyl(0.54, 0.72, 0.72, seg, 0, 0.56, 0), false);
  // Raised circular watch-gallery deck + parapet ring
  add(cyl(0.68, 0.62, 0.16, seg, 0, 0.98, 0), false);
  add(torus(0.64, 0.045, low ? 4 : 6, low ? 10 : 16, 0, 1.07, 0, Math.PI / 2, 0, 0), false);

  // 4 sloped armored corner flying buttresses + collared condenser cradles at the base
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const cx = Math.cos(a);
    const cz = Math.sin(a);
    add(taperBox(0.16, 0.62, 0.22, 0.8, 0.34, cx * 0.62, 0.5, cz * 0.62, 0, -a + Math.PI / 2, 0), false);
    if (!low) {
      if (p.tier >= 5) {
        // Seated armored condenser collar cradling a glowing power cell + smooth upward power conduit
        add(cyl(0.11, 0.13, 0.14, 6, cx * 0.72, 0.24, cz * 0.72), false);
        add(cyl(0.08, 0.08, 0.24, 6, cx * 0.72, 0.42, cz * 0.72), true);
        add(cyl(0.1, 0.1, 0.08, 6, cx * 0.72, 0.56, cz * 0.72), false);
        add(along([cx * 0.72, 0.6, cz * 0.72], [cx * 0.58, 1.02, cz * 0.58], 0.032, 5), false);
      } else {
        add(cyl(0.08, 0.1, 0.38, 6, cx * 0.74, 0.38, cz * 0.74), true);
        add(along([cx * 0.74, 0.56, cz * 0.74], [cx * 0.56, 1.04, cz * 0.56], 0.032, 5), false);
      }
    }
  }
  if (p.tier >= 5 && !low) {
    // Crenellated fortress parapet merlons around the circular watch-gallery deck + armored front entry portal (+Z)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      add(box(0.18, 0.14, 0.09, Math.sin(a) * 0.66, 1.14, Math.cos(a) * 0.66, 0, a, 0), false);
    }
    add(taperBox(0.34, 0.44, 0.42, 0.48, 0.2, 0, 0.36, 0.72, 0, 0, 0), false);
    add(kilnSlit(0.2, 0.3, 0.08, 0, 0.34, 0.81, 0), true);
    if (p.tier >= 6) {
      // Sculpted cornice corbel ring beneath the gallery overhang + twin vertical rear service ladders/conduits
      add(torus(0.6, 0.036, 5, 16, 0, 0.9, 0, Math.PI / 2, 0, 0), false);
      add(torus(0.56, 0.028, 5, 16, 0, 0.24, 0, Math.PI / 2, 0, 0), true);
      for (const sx of [-1, 1] as const) {
        add(along([sx * 0.14, 0.22, -0.68], [sx * 0.14, 1.0, -0.58], 0.022, 4), false);
      }
      for (let ly = 0.34; ly <= 0.86; ly += 0.16) {
        add(box(0.28, 0.026, 0.03, 0, ly, -0.64 + (ly - 0.22) * 0.12), false);
      }
    }
  }
  // 4 glowing recessed watch-slits on cardinal faces of the watchtower shaft
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    add(kilnSlit(0.12, 0.42, 0.1, Math.sin(a) * 0.58, 0.58, Math.cos(a) * 0.58, a), true);
  }

  // === OPEN OBSERVATORY LANTERN & REFRACTIVE CRYSTAL LENS TURRET ===
  // Central emitter pedestal on gallery deck
  add(cyl(0.24, 0.34, 0.22, seg, 0, 1.16, 0), false);
  if (p.tier >= 7) {
    // Glowing concentric gallery emitter power ring visible from top-down & VR angles + LOD1 apex finial
    add(torus(0.42, 0.026, low ? 4 : 5, low ? 10 : 14, 0, 1.08, 0, Math.PI / 2, 0, 0), true);
    if (low) {
      add(cone(0.08, 0.22, 4, 0, 2.36, 0, 0, 0, 0), true);
    }
  }
  // Giant faceted suspended refractive bipyramid prism core
  add(cone(0.28, 0.68, low ? 5 : 6, 0, 1.88, 0, 0, 0, 0), true);
  add(cone(0.28, 0.42, low ? 5 : 6, 0, 1.35, 0, Math.PI, 0, 0), true);
  // 4 sweeping arched brass observatory cradle ribs curving around the prism core into an upper crown ring!
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const cx = Math.cos(a);
    const cz = Math.sin(a);
    add(along([cx * 0.58, 1.08, cz * 0.58], [cx * 0.52, 1.62, cz * 0.52], 0.044, low ? 4 : 6), false);
    add(along([cx * 0.52, 1.62, cz * 0.52], [cx * 0.26, 2.08, cz * 0.26], 0.036, low ? 4 : 6), false);
    if (!low) {
      if (p.tier >= 5) {
        // Bold canted parabolic focusing mirror dishes on brass gimbal forks aimed uniformly inward at the crystal!
        add(along([cx * 0.54, 1.62, cz * 0.54], [cx * 0.64, 1.66, cz * 0.64], 0.026, 5), false);
        if (p.tier >= 8) {
          // Exact 4-way radial inward mirror tilt: pitch local geometry FIRST, THEN yaw around Y (`Ry * Rx`)!
          const yaw = Math.atan2(-cx, -cz);
          const backGeo = taperBox(0.24, 0.28, 0.16, 0.2, 0.08, 0, 0, 0, -0.26, 0, 0);
          add(place(backGeo, cx * 0.64, 1.66, cz * 0.64, 0, yaw, 0), false);
          const faceGeo = box(0.17, 0.21, 0.04, 0, 0, 0, -0.26, 0, 0);
          add(place(faceGeo, cx * 0.59, 1.67, cz * 0.59, 0, yaw, 0), true);
          // Delicate golden focal energy filament linking each mirror dish straight into the suspended prism crystal!
          add(along([cx * 0.54, 1.68, cz * 0.54], [cx * 0.18, 1.76, cz * 0.18], 0.012, 4), true);
        } else if (p.tier >= 7) {
          // Pure symmetric radial inward tilt (local +Z points inward along -radial, then pitch X tilts uniformly toward crystal apex!)
          const yaw = Math.atan2(-cx, -cz);
          const tilt = -0.24;
          add(taperBox(0.24, 0.28, 0.16, 0.2, 0.08, cx * 0.64, 1.66, cz * 0.64, tilt, yaw, 0), false);
          add(box(0.17, 0.21, 0.04, cx * 0.59, 1.67, cz * 0.59, tilt, yaw, 0), true);
        } else {
          const tilt = p.tier >= 6 ? 0.22 : 0;
          add(taperBox(0.26, 0.3, 0.18, 0.22, 0.08, cx * 0.64, 1.66, cz * 0.64, -cz * tilt, -a + Math.PI / 2, cx * tilt), false);
          add(box(0.18, 0.22, 0.04, cx * 0.59, 1.66, cz * 0.59, -cz * tilt, -a + Math.PI / 2, cx * tilt), true);
        }
        if (p.tier >= 6) {
          // Brass gimbal ring & glowing focal node crowning each observatory arch!
          add(box(0.08, 0.08, 0.08, cx * 0.28, 2.08, cz * 0.28), true);
        }
      } else {
        add(taperBox(0.18, 0.22, 0.14, 0.18, 0.05, cx * 0.56, 1.62, cz * 0.56, 0, -a + Math.PI / 2, 0), false);
        add(box(0.12, 0.14, 0.04, cx * 0.51, 1.62, cz * 0.51, 0, -a + Math.PI / 2, 0), true);
      }
    }
  }
  // Crown collimator ring + tilted harmonic focusing halo + apex focusing lens finial
  add(torus(0.28, 0.032, low ? 4 : 6, low ? 10 : 14, 0, 2.08, 0, Math.PI / 2, 0, 0), false);
  add(torus(0.46, 0.034, low ? 4 : 6, low ? 10 : 16, 0, 1.64, 0, Math.PI / 2 - 0.26, 0, 0.14), true);
  if (p.tier >= 5 && !low) {
    add(torus(0.16, 0.024, 5, 10, 0, 2.28, 0, Math.PI / 2, 0, 0), false);
    add(cone(0.08, 0.24, 6, 0, 2.38, 0, 0, 0, 0), true);
  }

  return parts;
}
