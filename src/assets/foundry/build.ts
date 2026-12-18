import type * as THREE from 'three';
import { ATTACHMENTS } from '../../sim/defs.ts';
import { along, box, cone, cyl, sph, taperBox, torus, type BuiltModel } from '../rigkit.ts';
import { assembleStructure, crystalSpire, kilnSlit, pillarRing, steppedPlinth, type StructurePart } from '../structkit.ts';

export const FOUNDRY_VERSIONS = ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8'] as const;

interface Profile {
  tier: number;
  hullHex: string;
  hullAccent: string;
  metalness: number;
  roughness: number;
  glow: number;
}

const PROFILES: Record<string, Profile> = {
  v1: { tier: 1, hullHex: '#7d858e', hullAccent: '#9b7b4c', metalness: 0.72, roughness: 0.42, glow: 1.05 },
  v2: { tier: 2, hullHex: '#69727b', hullAccent: '#b48a4f', metalness: 0.72, roughness: 0.42, glow: 1.2 },
  v3: { tier: 3, hullHex: '#59616a', hullAccent: '#c49652', metalness: 0.72, roughness: 0.42, glow: 1.32 },
  v4: { tier: 4, hullHex: '#a3abb6', hullAccent: '#d6a456', metalness: 0.44, roughness: 0.42, glow: 1.48 },
  v5: { tier: 5, hullHex: '#a6aeb9', hullAccent: '#d8a658', metalness: 0.43, roughness: 0.41, glow: 1.5 },
  v6: { tier: 6, hullHex: '#a2aab6', hullAccent: '#d8a658', metalness: 0.4, roughness: 0.44, glow: 1.52 },
  v7: { tier: 7, hullHex: '#9fa8b4', hullAccent: '#dba95a', metalness: 0.38, roughness: 0.45, glow: 1.56 },
  v8: { tier: 8, hullHex: '#9da6b2', hullAccent: '#dca95b', metalness: 0.37, roughness: 0.46, glow: 1.58 },
};

/** Build a Foundry (`v1`–`v4`): `v1`–`v3` legacy tower; `v4+` open-bay glassworks hall housing furnace, mold pouring crane & quench trough. */
export function buildFoundry(version: string): BuiltModel {
  const p = PROFILES[version];
  if (!p) throw new Error(`Unknown foundry version ${version}`);
  return assembleStructure({
    id: 'foundry',
    version,
    lod0Parts: p.tier <= 3 ? makeLegacyParts(p, 0) : makeWorkshopParts(p, 0),
    lod1Parts: p.tier <= 3 ? makeLegacyParts(p, 1) : makeWorkshopParts(p, 1),
    materials: {
      hullHex: p.hullHex,
      hullAccent: p.hullAccent,
      metalness: p.metalness,
      roughness: p.roughness,
      glassPattern: 'kiln',
      glow: p.glow,
    },
    attachments: ATTACHMENTS.foundry,
    footprint: [3, 3],
  });
}

function makeLegacyParts(p: Profile, lod: 0 | 1): StructurePart[] {
  const parts: StructurePart[] = [];
  const seg = lod === 0 ? 8 : 6;
  const add = (geo: THREE.BufferGeometry, team = false) => parts.push({ geo, team });

  for (const plinth of steppedPlinth(2.68, 2.68, lod === 0 ? 2 : 1, 0.19, 0)) add(plinth, false);
  add(cyl(0.88, 1.06, 0.22, seg, 0, 0.46, 0), false);
  add(cyl(0.46, 0.68, 1.18, seg, 0, 1.12, 0), false);
  add(cyl(0.32, 0.42, 0.88, seg, 0, 1.16, 0), true);
  add(torus(0.62, 0.055, lod === 0 ? 6 : 5, lod === 0 ? 12 : 8, 0, 1.56, 0, Math.PI / 2, 0, 0), true);
  add(crystalSpire(0.22, 0.56, lod === 0 ? 6 : 4, 0, 1.92, 0), true);

  for (const pillar of pillarRing(4, 0.92, 0.1, 0.15, 0.96, 0.34, 0.16)) add(pillar, false);
  add(taperBox(1.05, 0.18, 1.25, 0.2, 0.56, 0, 0.12, 1.1, 0, 0, 0), false);
  add(kilnSlit(0.76, 0.07, 0.14, 0, 0.24, 1.26, 0), true);

  if (p.tier >= 2 && lod === 0) {
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      add(along([cx * 0.96, 0.5, cz * 0.96], [cx * 0.54, 1.56, cz * 0.54], 0.055, 6), false);
      add(kilnSlit(0.14, 0.54, 0.09, Math.sin(a + Math.PI / 4) * 0.56, 1.1, Math.cos(a + Math.PI / 4) * 0.56, a + Math.PI / 4), true);
    }
    add(cyl(0.68, 0.72, 0.09, 8, 0, 1.56, 0), false);
    add(box(0.24, 0.32, 0.24, -0.82, 0.45, 0.65), false);
    add(box(0.24, 0.32, 0.24, 0.82, 0.45, 0.65), false);
  }

  if (p.tier >= 3 && lod === 0) {
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      add(taperBox(0.08, 0.28, 0.14, 0.18, 0.24, Math.sin(a) * 0.48, 1.72, Math.cos(a) * 0.48, 0, a, 0), false);
    }
    add(torus(0.36, 0.032, 6, 12, 0, 2.08, 0, Math.PI / 2, 0, 0), false);
    add(sph(0.11, 8, 6, 0, 2.52, 0, 1, 1.25, 1), true);
    add(box(0.1, 0.22, 0.1, -0.52, 0.28, 1.28), false);
    add(box(0.1, 0.22, 0.1, 0.52, 0.28, 1.28), false);
    add(box(0.07, 0.08, 0.07, -0.52, 0.43, 1.28), true);
    add(box(0.07, 0.08, 0.07, 0.52, 0.43, 1.28), true);
  }

  return parts;
}

/**
 * Open-bay Glassworks Foundry (`v4+`):
 *  - Rear (-Z): Massive arched blast furnace with 3 glowing furnace mouths (`foundry-charge`), twin tall flue chimneys & glass cupola.
 *  - Center / Right (+X): Overhead bridge crane suspending a tilting molten-glass crucible pouring into 3 glowing ingot mold cradles (`foundry-pour`).
 *  - Left (-X): Recessed glowing quench bath trough with cooling manifold pipes (`foundry-quench`).
 *  - Front (+Z): Open stepped courier drop-off apron leading directly onto the active workshop floor.
 */
function makeWorkshopParts(p: Profile, lod: 0 | 1): StructurePart[] {
  const parts: StructurePart[] = [];
  const seg = lod === 0 ? 8 : 5;
  const low = lod === 1;
  const add = (geo: THREE.BufferGeometry, team = false) => parts.push({ geo, team });

  // Broad stepped workshop foundation deck (2.78x2.78m inside 3x3 footprint)
  add(taperBox(2.74, 0.18, 2.82, 0.18, 2.78, 0, 0.09, 0, 0, 0, 0), false);
  add(box(2.56, 0.08, 2.52, 0, 0.22, -0.04), false);

  // Front courier delivery ramp (+Z) with glowing threshold bar & guide lanterns
  add(taperBox(1.16, 0.1, 1.38, 0.16, 0.42, 0, 0.11, 1.34, 0, 0, 0), false);
  add(kilnSlit(0.88, 0.06, 0.12, 0, 0.22, 1.3, 0), true);
  if (!low) {
    for (const sx of [-1, 1] as const) {
      add(box(0.12, 0.26, 0.12, sx * 0.68, 0.3, 1.28), false);
      add(box(0.08, 0.1, 0.08, sx * 0.68, 0.46, 1.28), true);
    }
  }

  // === REAR BLAST FURNACE WALL (-Z): "Charge Furnace" drill station ===
  // Main terraced masonry & steel kiln house spanning X=[-1.15, +1.15], Z=[-1.15, -0.35]
  add(taperBox(2.22, 0.96, 2.38, 1.06, 0.86, 0, 0.74, -0.78, 0, 0, 0), false);
  // Vaulted half-clerestory furnace roof canopy curving forward over the hearth
  add(cyl(0.54, 0.54, 2.18, low ? 5 : 8, 0, 1.26, -0.78, 0, 0, Math.PI / 2), false);
  // Three glowing arched furnace mouths facing +Z directly onto the workshop floor!
  for (const fx of [-0.66, 0, 0.66]) {
    add(box(0.42, 0.46, 0.12, fx, 0.58, -0.34), false);
    add(kilnSlit(0.28, 0.36, 0.14, fx, 0.56, -0.31, 0), true);
    if (!low) {
      // Cast hearth apron ledge + arched iron lintel crown over each furnace mouth
      add(box(0.46, 0.07, 0.2, fx, 0.33, -0.26), false);
      if (p.tier >= 5) {
        add(taperBox(0.38, 0.08, 0.46, 0.08, 0.16, fx, 0.82, -0.33, 0, 0, 0), false);
      }
    }
  }
  if (p.tier >= 5 && !low) {
    // Stacked raw glowing shardglass billets staged right outside the center furnace mouth ("Charge Furnace"!)
    add(box(0.28, 0.07, 0.22, -0.1, 0.3, -0.02), false);
    add(cyl(0.04, 0.04, 0.24, 6, -0.14, 0.37, -0.02, 0, 0, Math.PI / 2), true);
    add(cyl(0.04, 0.04, 0.24, 6, -0.14, 0.37, 0.06, 0, 0, Math.PI / 2), true);
    add(cyl(0.04, 0.04, 0.24, 6, -0.14, 0.44, 0.02, 0, 0, Math.PI / 2), true);
    // Heavy flanking masonry buttress ribs along left/right blast-furnace walls (clear of A-frame struts)
    const fz = p.tier >= 6 ? -0.88 : -0.78;
    for (const sx of [-1, 1] as const) {
      add(taperBox(0.14, 0.72, 0.2, 0.88, 0.24, sx * 1.18, 0.68, fz, 0, 0, 0), false);
      add(kilnSlit(0.06, 0.32, 0.14, sx * 1.24, 0.72, fz, 0), true);
    }
    if (p.tier >= 6) {
      // Rear boiler pressure drums, arched ash-pit vent & elevated chimney maintenance catwalk on -Z side!
      for (const sx of [-1, 1] as const) {
        add(cyl(0.18, 0.18, 0.76, 8, sx * 0.54, 0.64, -1.24), false);
        add(torus(0.19, 0.024, 5, 10, sx * 0.54, 0.64, -1.24, Math.PI / 2, 0, 0), true);
        add(along([sx * 0.54, 0.98, -1.24], [sx * 0.72, 1.32, -0.92], 0.04, 6), false);
      }
      add(kilnSlit(0.36, 0.34, 0.1, 0, 0.54, -1.21, 0), true);
      // Elevated catwalk deck & guardrail joining the twin blast-furnace chimneys behind the cupola
      add(box(1.56, 0.06, 0.26, 0, 1.82, -1.04), false);
      add(box(1.56, 0.035, 0.04, 0, 2.02, -1.15), false);
      for (const rx of [-0.62, -0.22, 0.22, 0.62]) {
        add(box(0.035, 0.22, 0.035, rx, 1.92, -1.15), false);
      }
      // Roof arch ribs crowning the vaulted blast-furnace barrel roof
      for (const bx of [-0.46, 0.46]) {
        add(torus(0.55, 0.038, 5, 12, bx, 1.26, -0.78, 0, Math.PI / 2, 0), false);
      }
    }
  }
  // Twin tall tapered blast-furnace flue chimneys flanking a central glowing crucible beacon dome
  for (const sx of [-1, 1] as const) {
    add(cyl(0.18, 0.28, 1.24, seg, sx * 0.78, 1.66, -0.82), false);
    add(cyl(0.14, 0.16, 0.14, seg, sx * 0.78, 2.32, -0.82), true);
    if (!low) {
      add(torus(0.22, 0.035, 5, 12, sx * 0.78, 2.12, -0.82, Math.PI / 2, 0, 0), false);
      add(torus(0.25, 0.032, 5, 12, sx * 0.78, 1.65, -0.82, Math.PI / 2, 0, 0), true);
    }
  }
  // Central kiln crown lantern & glowing molten glass collector spire between the chimneys
  add(cyl(0.32, 0.42, 0.36, seg, 0, 1.82, -0.78), false);
  add(crystalSpire(0.2, 0.54, low ? 4 : 6, 0, 2.02, -0.78), true);
  if (!low) {
    add(torus(0.34, 0.032, 5, 12, 0, 2.12, -0.78, Math.PI / 2, 0, 0), false);
  }

  // === OVERHEAD BRIDGE CRANE & MOLTEN POURING CRUCIBLE + MOLD CRADLES (+X): "Pour Molds" drill station ===
  const craneZ = p.tier >= 5 ? 0.42 : 0.32;
  // Heavy side steel A-frame gantry columns supporting the open-air pouring crane
  for (const sx of [-1, 1] as const) {
    add(box(0.16, 1.38, 0.18, sx * 1.16, 0.94, craneZ), false);
    if (!low || p.tier >= 7) {
      add(along([sx * 1.16, 0.36, 0.98], [sx * 1.16, 1.56, craneZ], 0.055, low ? 4 : 6), false);
      add(along([sx * 1.16, 0.36, -0.34], [sx * 1.16, 1.56, craneZ], 0.055, low ? 4 : 6), false);
    }
  }
  // Overhead I-beam gantry bridge spanning left-to-right across the open workshop
  add(box(2.44, 0.14, 0.22, 0, 1.6, craneZ), false);
  if (p.tier >= 6 && !low) {
    // Upper truss chord & diagonal web bracing across the gantry bridge + service ladder rungs up the left A-frame!
    add(box(2.44, 0.06, 0.14, 0, 1.8, craneZ), false);
    for (const tx of [-0.96, -0.48, 0, 0.48, 0.96]) {
      add(along([tx - 0.24, 1.62, craneZ], [tx, 1.79, craneZ], 0.022, 4), false);
      add(along([tx, 1.79, craneZ], [tx + 0.24, 1.62, craneZ], 0.022, 4), false);
    }
    for (let ry = 0.46; ry <= 1.38; ry += 0.22) {
      add(box(0.05, 0.03, 0.26, -1.25, ry, craneZ), false);
    }
  }
  // Trolley + suspended glowing tilting pouring crucible ladle aligned directly over the center ingot mold!
  const ladleX = p.tier >= 5 ? 0.42 : 0.34;
  add(box(0.32, 0.14, 0.28, ladleX, 1.48, craneZ), false);
  add(along([ladleX, 1.44, craneZ], [ladleX, 1.08, craneZ], 0.035, 5), false);
  // Crucible pot + glowing molten lip pouring a bright glowing glass stream straight into the center mold!
  add(cyl(0.22, 0.16, 0.32, seg, ladleX, 0.98, craneZ, 0, 0, -0.36), false);
  add(cyl(0.18, 0.14, 0.1, seg, ladleX + 0.05, 1.12, craneZ, 0, 0, -0.36), true);
  if (p.tier >= 5 && !low) {
    // Crucible yoke bail + pouring lip spout aligning directly into the falling molten stream
    add(torus(0.21, 0.025, 5, 10, ladleX, 1.0, craneZ, Math.PI / 2, 0, -0.36), false);
    add(taperBox(0.08, 0.06, 0.12, 0.08, 0.16, ladleX + 0.16, 1.04, craneZ, 0, Math.PI / 2, 0), false);
  }
  if (!low || p.tier >= 7) {
    // Glowing molten glass pour stream falling from tilted crucible spout straight into the center mold cradle!
    const streamX = p.tier >= 5 ? 0.6 : 0.52;
    add(cyl(0.03, 0.048, 0.6, low ? 4 : 6, streamX, 0.72, craneZ), true);
  }
  if (p.tier >= 7) {
    // Glowing inlaid molten floor runner channel + crane trolley beacon for unmistakable top-down & VR read!
    add(box(0.1, 0.04, 1.24, 0, 0.26, 0.42), true);
    add(box(0.14, 0.1, 0.14, ladleX, 1.62, craneZ), true);
    if (!low) {
      add(box(0.06, 0.04, 0.72, 0.24, 0.26, 0.42), false);
      add(box(0.06, 0.04, 0.72, -0.24, 0.26, 0.42), false);
      if (p.tier >= 8) {
        // Corner foundation anchor bumpers + glowing slag-drain floor grates + chimney cap crown fins
        for (const [cx, cz] of [[-1.32, 1.32], [1.32, 1.32], [-1.32, -1.32], [1.32, -1.32]] as const) {
          add(box(0.18, 0.2, 0.18, cx, 0.12, cz), false);
        }
        add(box(0.24, 0.04, 0.12, -0.34, 0.26, -0.14), true);
        add(box(0.24, 0.04, 0.12, 0.34, 0.26, -0.14), true);
        for (const sx of [-1, 1] as const) {
          add(box(0.42, 0.05, 0.06, sx * 0.78, 2.38, -0.82), false);
          add(box(0.06, 0.05, 0.42, sx * 0.78, 2.38, -0.82), false);
        }
      }
    }
  }
  // Row of 3 cast ingot mold cradles on the right work floor (+X = 0.62) with glowing freshly poured ingots!
  add(box(0.58, 0.16, 1.12, 0.62, 0.34, 0.42), false);
  for (const mz of [0.06, 0.42, 0.78]) {
    add(taperBox(0.34, 0.08, 0.38, 0.08, 0.22, 0.62, 0.44, mz, 0, 0, 0), true);
    if (!low) {
      add(box(0.42, 0.06, 0.05, 0.62, 0.44, mz - 0.13), false);
      add(box(0.42, 0.06, 0.05, 0.62, 0.44, mz + 0.13), false);
    }
  }

  // === LEFT-WING QUENCH BATH TROUGH (-X): "Quench Blanks" drill station ===
  // Recessed armored stone & steel cooling vat filled with glowing liquid quench bath + dip rail
  add(box(0.68, 0.26, 1.06, -0.64, 0.38, 0.44), false);
  add(box(0.48, 0.08, 0.86, -0.64, 0.51, 0.44), true);
  if (!low) {
    // Cooling radiator pipe linking the quench trough back into the furnace manifold + overhead blank dip bar
    add(along([-0.64, 0.42, -0.08], [-0.64, 0.62, -0.36], 0.045, 6), false);
    add(along([-0.92, 0.5, 0.04], [-0.92, 0.94, 0.04], 0.032, 5), false);
    add(along([-0.92, 0.5, 0.84], [-0.92, 0.94, 0.84], 0.032, 5), false);
    add(along([-0.92, 0.92, 0.04], [-0.92, 0.92, 0.84], 0.028, 5), false);
    if (p.tier >= 5) {
      // Twin cantilevered quench dip arms suspending two glowing glass blanks over the cooling bath + raised side curbs
      add(box(0.08, 0.08, 1.08, -0.34, 0.52, 0.44), false);
      add(box(0.08, 0.08, 1.08, -0.94, 0.52, 0.44), false);
      for (const qz of [0.22, 0.66]) {
        add(along([-0.92, 0.92, qz], [-0.64, 0.88, qz], 0.022, 5), false);
        add(along([-0.64, 0.88, qz], [-0.64, 0.72, qz], 0.016, 4), false);
        add(cone(0.058, 0.26, 4, -0.64, 0.64, qz, Math.PI, 0, 0), true);
      }
    } else {
      add(cone(0.06, 0.26, 4, -0.64, 0.64, 0.44, Math.PI, 0, 0), true);
    }
  }

  return parts;
}
