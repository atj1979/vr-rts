import type * as THREE from 'three';
import { ATTACHMENTS } from '../../sim/defs.ts';
import { along, box, cyl, taperBox, torus, type BuiltModel } from '../rigkit.ts';
import { assembleStructure, crystalSpire, kilnSlit, steppedPlinth, type StructurePart } from '../structkit.ts';

export const WAYSTATION_VERSIONS = ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8'] as const;

interface Profile {
  tier: number;
  hullHex: string;
  hullAccent: string;
  metalness: number;
  roughness: number;
  glow: number;
}

const PROFILES: Record<string, Profile> = {
  v1: { tier: 1, hullHex: '#7d858e', hullAccent: '#94784d', metalness: 0.7, roughness: 0.4, glow: 1.05 },
  v2: { tier: 2, hullHex: '#6c757e', hullAccent: '#b0894f', metalness: 0.7, roughness: 0.4, glow: 1.2 },
  v3: { tier: 3, hullHex: '#5c6670', hullAccent: '#c49652', metalness: 0.7, roughness: 0.4, glow: 1.32 },
  v4: { tier: 4, hullHex: '#a5afb9', hullAccent: '#d6a456', metalness: 0.42, roughness: 0.4, glow: 1.48 },
  v5: { tier: 5, hullHex: '#a7b1bc', hullAccent: '#d8a658', metalness: 0.41, roughness: 0.4, glow: 1.5 },
  v6: { tier: 6, hullHex: '#a3adb8', hullAccent: '#d8a658', metalness: 0.38, roughness: 0.44, glow: 1.54 },
  v7: { tier: 7, hullHex: '#9fa9b5', hullAccent: '#dba95a', metalness: 0.36, roughness: 0.45, glow: 1.56 },
  v8: { tier: 8, hullHex: '#9da7b3', hullAccent: '#dca95b', metalness: 0.35, roughness: 0.46, glow: 1.58 },
};

/** Build a Waystation (`v1`–`v4`): `v1`–`v3` legacy beacon pad; `v4+` covered courier depot housing crate shelves, sorting bins & flux pump valve. */
export function buildWaystation(version: string): BuiltModel {
  const p = PROFILES[version];
  if (!p) throw new Error(`Unknown waystation version ${version}`);
  return assembleStructure({
    id: 'waystation',
    version,
    lod0Parts: p.tier <= 3 ? makeLegacyParts(p, 0) : makeDepotParts(p, 0),
    lod1Parts: p.tier <= 3 ? makeLegacyParts(p, 1) : makeDepotParts(p, 1),
    materials: {
      hullHex: p.hullHex,
      hullAccent: p.hullAccent,
      metalness: p.metalness,
      roughness: p.roughness,
      glassPattern: 'lattice',
      glow: p.glow,
    },
    attachments: ATTACHMENTS.waystation,
    footprint: [2, 2],
  });
}

function makeLegacyParts(p: Profile, lod: 0 | 1): StructurePart[] {
  const parts: StructurePart[] = [];
  const seg = lod === 0 ? 8 : 6;
  const add = (geo: THREE.BufferGeometry, team = false) => parts.push({ geo, team });

  for (const plinth of steppedPlinth(1.78, 1.78, 1, 0.16, 0)) add(plinth, false);
  add(cyl(0.68, 0.76, 0.14, seg, 0, 0.22, 0), false);
  add(torus(0.56, 0.04, lod === 0 ? 6 : 5, lod === 0 ? 12 : 8, 0, 0.29, 0, Math.PI / 2, 0, 0), true);
  add(cyl(0.08, 0.13, 1.24, 6, 0, 0.88, -0.28), false);
  add(crystalSpire(0.16, 0.44, lod === 0 ? 6 : 4, 0, 1.44, -0.28), true);
  add(taperBox(0.92, 0.12, 1.06, 0.14, 0.34, 0, 0.12, 0.68, 0, 0, 0), false);
  add(kilnSlit(0.62, 0.06, 0.08, 0, 0.21, 0.82, 0), true);

  if (p.tier >= 2 && lod === 0) {
    add(along([-0.48, 0.26, -0.46], [-0.06, 1.02, -0.28], 0.04, 6), false);
    add(along([0.48, 0.26, -0.46], [0.06, 1.02, -0.28], 0.04, 6), false);
    add(taperBox(0.1, 0.08, 0.14, 0.12, 0.72, 0, 1.18, 0.06, -0.14, 0, 0), false);
    add(along([0, 1.18, 0.36], [0, 0.82, 0.36], 0.025, 5), false);
    add(box(0.16, 0.16, 0.16, 0, 0.72, 0.36), true);
    add(box(0.12, 0.18, 0.66, -0.58, 0.26, 0.2), false);
    add(box(0.12, 0.18, 0.66, 0.58, 0.26, 0.2), false);
  }

  if (p.tier >= 3 && lod === 0) {
    add(torus(0.24, 0.028, 6, 10, 0, 1.54, -0.28, Math.PI / 2, 0, 0), false);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      add(box(0.035, 0.34, 0.08, Math.cos(a) * 0.22, 1.62, -0.28 + Math.sin(a) * 0.22, 0, -a, 0), false);
    }
    for (const [bx, bz] of [[-0.68, 0.68], [0.68, 0.68], [-0.68, -0.68], [0.68, -0.68]] as const) {
      add(box(0.1, 0.2, 0.1, bx, 0.22, bz), false);
      add(box(0.06, 0.06, 0.06, bx, 0.35, bz), true);
    }
  }

  return parts;
}

/**
 * Covered Courier Logistics Depot (`v4+`, 2×2m):
 *  - Rear (-Z): Open 3-tier industrial cargo shelving bay loaded with glowing courier crates (`waystation-crates`) under a cantilevered awning roof.
 *  - Left bay (-X): Dual angled sorting hopper bins side-by-side (`waystation-sort`).
 *  - Right bay (+X): Pressurized vertical glass flux-accumulator tank piped to a brass pump-valve manifold & angled lever (`waystation-valve`).
 *  - Back-right corner: Relay beacon mast + compact swinging overhead cargo crane arm over the open `+Z` roll-in pad!
 */
function makeDepotParts(p: Profile, lod: 0 | 1): StructurePart[] {
  const parts: StructurePart[] = [];
  const seg = lod === 0 ? 8 : 5;
  const low = lod === 1;
  const add = (geo: THREE.BufferGeometry, team = false) => parts.push({ geo, team });

  // Compact chamfered depot foundation platform (1.92x1.92m inside 2x2 footprint)
  add(taperBox(1.88, 0.16, 1.94, 0.16, 1.92, 0, 0.08, 0, 0, 0, 0), false);
  add(box(1.76, 0.06, 1.72, 0, 0.19, 0), false);

  // Open front courier unloading pad (+Z) with glowing docking strip & corner bumper bollards
  add(taperBox(0.96, 0.08, 1.12, 0.12, 0.28, 0, 0.08, 0.96, 0, 0, 0), false);
  add(kilnSlit(0.76, 0.05, 0.1, 0, 0.22, 0.82, 0), true);
  if (p.tier >= 7) {
    // Glowing inlaid courier cargo docking ring right beneath the jib hoist arm for crisp top-down & VR read!
    add(torus(0.28, 0.024, low ? 4 : 5, low ? 10 : 14, 0.02, 0.22, 0.26, Math.PI / 2, 0, 0), true);
    if (!low) {
      add(cyl(0.24, 0.26, 0.03, 8, 0.02, 0.22, 0.26), false);
    }
  }
  if (!low) {
    for (const sx of [-1, 1] as const) {
      add(box(0.1, 0.2, 0.1, sx * 0.78, 0.28, 0.8), false);
      add(box(0.06, 0.06, 0.06, sx * 0.78, 0.41, 0.8), true);
    }
  }

  // === REAR MULTI-TIER CRATE SHELVING BAY (-Z): "Shelve Crates" drill station ===
  // Open steel shelving rack with 3 upright posts, 3 shelf decks & glowing stocked courier crates!
  for (const px of [-0.74, 0, 0.74]) {
    add(box(0.09, 1.06, 0.1, px, 0.72, -0.76), false);
  }
  // Back lattice frame & 3 shelf tiers
  add(box(1.56, 0.06, 0.42, 0, 0.48, -0.64), false);
  add(box(1.56, 0.06, 0.42, 0, 0.82, -0.64), false);
  // Sloped cantilevered shed awning roof protecting the shelving & sorting bays while keeping the front deck open!
  add(taperBox(1.72, 0.08, 1.76, 0.1, 0.78, 0, 1.24, -0.5, 0.14, 0, 0), false);
  add(kilnSlit(1.48, 0.06, 0.06, 0, 1.29, -0.11, 0), true);
  if (p.tier >= 6 && !low) {
    // Cast awning rafters & corner gusset brackets + rear depot wall cladding louvers
    for (const rx of [-0.74, -0.25, 0.25, 0.74]) {
      add(box(0.06, 0.06, 0.82, rx, 1.29, -0.5, 0.14, 0, 0), false);
    }
    for (const sx of [-1, 1] as const) {
      add(along([sx * 0.74, 0.96, -0.76], [sx * 0.74, 1.24, -0.24], 0.032, 5), false);
    }
    // Pressurized overhead flux conduit piping linking the flux tank across the shed roof into the corner beacon mast!
    add(along([0.64, 1.0, 0.12], [0.64, 1.18, -0.32], 0.032, 5), false);
    add(along([0.64, 1.18, -0.32], [0.72, 1.32, -0.72], 0.032, 5), false);
    if (p.tier >= 8) {
      // Hanging overhead depot work-lantern under front awning + top flux-tank pressure gauge dial + staged arrival parcel!
      add(along([-0.36, 1.24, -0.18], [-0.36, 1.08, -0.18], 0.014, 4), false);
      add(box(0.09, 0.09, 0.09, -0.36, 1.04, -0.18), true);
      add(cyl(0.06, 0.06, 0.03, 8, 0.64, 1.05, 0.2, Math.PI / 2, 0, 0), false);
      add(cyl(0.042, 0.042, 0.035, 8, 0.64, 1.05, 0.21, Math.PI / 2, 0, 0), true);
      // Staged glowing parcel crate queued right beside the sorting roller rail
      add(box(0.16, 0.14, 0.16, -0.38, 0.29, 0.72, 0, 0.22, 0), true);
      add(box(0.18, 0.03, 0.18, -0.38, 0.29, 0.72, 0, 0.22, 0), false);
    }
  }
  // Stocked glowing courier crates on the lower and upper shelf bays!
  for (const [cx, cy] of [[-0.44, 0.62], [-0.14, 0.62], [0.34, 0.62], [-0.36, 0.96], [0.22, 0.96]] as const) {
    add(box(0.22, 0.2, 0.24, cx, cy, -0.6), true);
    if (!low) {
      // Strapping rib around each courier crate
      add(box(0.24, 0.04, 0.26, cx, cy, -0.6), false);
    }
  }

  // === LEFT BAY (-X): DUAL SORTING HOPPER BINS: "Sort Bins" drill station ===
  // Two side-by-side open-mouthed sorting hoppers exposing glowing sorted cargo inside!
  for (const bz of [0.06, 0.48]) {
    add(taperBox(0.38, 0.26, 0.34, 0.24, 0.34, -0.66, 0.35, bz, 0, 0, 0), false);
    if (p.tier >= 6) {
      // Hollow 4-wall open flared hopper rim framing a vivid recessed glowing cargo core + angled chute lip!
      add(box(0.28, 0.11, 0.24, -0.66, 0.52, bz), true);
      if (!low) {
        add(box(0.42, 0.08, 0.05, -0.66, 0.52, bz - 0.16), false);
        add(box(0.42, 0.08, 0.05, -0.66, 0.52, bz + 0.16), false);
        add(box(0.05, 0.08, 0.36, -0.84, 0.52, bz), false);
        add(box(0.05, 0.08, 0.36, -0.48, 0.52, bz), false);
        // Angled parcel slide chute leading from roller conveyor into each bin
        add(taperBox(0.18, 0.04, 0.16, 0.04, 0.16, -0.42, 0.43, bz, 0, 0, -0.35), false);
      }
    } else {
      add(box(0.26, 0.08, 0.24, -0.66, 0.51, bz), true);
      if (p.tier >= 5 && !low) {
        add(taperBox(0.44, 0.09, 0.42, 0.09, 0.38, -0.66, 0.53, bz, 0, 0, 0), false);
      }
    }
  }
  if (!low) {
    // Mini roller sorting guide rail + overhead twin-bin sorting arch
    add(along([-0.42, 0.32, -0.08], [-0.42, 0.32, 0.64], 0.032, 5), false);
    if (p.tier >= 5) {
      add(along([-0.82, 0.54, -0.1], [-0.82, 0.92, -0.1], 0.028, 5), false);
      add(along([-0.82, 0.54, 0.64], [-0.82, 0.92, 0.64], 0.028, 5), false);
      add(box(0.1, 0.07, 0.78, -0.82, 0.92, 0.27), false);
      add(box(0.06, 0.06, 0.24, -0.78, 0.92, 0.08), true);
      add(box(0.06, 0.06, 0.24, -0.78, 0.92, 0.46), true);
    }
  }

  // === RIGHT BAY (+X): PRESSURIZED FLUX TANK & PUMP-VALVE MANIFOLD: "Pump Valve" drill station ===
  // Ribbed vertical glowing glass flux-accumulator tank + brass pressure cage + twin-stop pump lever!
  add(cyl(0.2, 0.22, 0.68, seg, 0.64, 0.56, 0.12), true);
  add(cyl(0.22, 0.24, 0.1, seg, 0.64, 0.24, 0.12), false);
  add(cyl(0.22, 0.22, 0.1, seg, 0.64, 0.9, 0.12), false);
  if (!low) {
    add(torus(0.22, 0.025, 5, 10, 0.64, 0.56, 0.12, Math.PI / 2, 0, 0), false);
    if (p.tier >= 5) {
      // 4 vertical protective brass cage struts around the glass flux tank + top pressure dome
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        add(along([0.64 + Math.cos(a) * 0.22, 0.26, 0.12 + Math.sin(a) * 0.22], [0.64 + Math.cos(a) * 0.22, 0.9, 0.12 + Math.sin(a) * 0.22], 0.018, 4), false);
      }
      add(cyl(0.1, 0.16, 0.1, 6, 0.64, 0.99, 0.12), false);
      // Twin upper & lower valve-stop bumper blocks framing the pump lever travel!
      add(box(0.09, 0.05, 0.09, 0.42, 0.78, 0.58), false);
      add(box(0.09, 0.05, 0.09, 0.42, 0.36, 0.58), false);
    }
    // Brass valve body + angled pump lever handle facing the work floor!
    add(cyl(0.08, 0.09, 0.26, 6, 0.56, 0.4, 0.52), false);
    add(along([0.64, 0.44, 0.3], [0.56, 0.44, 0.52], 0.035, 5), false);
    add(along([0.56, 0.48, 0.52], [0.36, 0.66, 0.58], 0.026, 5), false);
    add(cyl(0.036, 0.036, 0.14, 6, 0.34, 0.68, 0.58, Math.PI / 2, 0, 0), true);
  }

  // === BACK-RIGHT RELAY BEACON MAST & OVERHEAD CARGO HOIST ARM ===
  // Corner beacon mast rising cleanly above the depot roof frame with elevated jib swivel (ZERO roof clipping!)
  const mastH = p.tier >= 5 ? 1.56 : 1.38;
  add(cyl(0.075, 0.11, mastH, low ? 5 : 6, 0.72, 0.22 + mastH * 0.5, -0.72), false);
  add(crystalSpire(0.14, 0.42, low ? 4 : 6, 0.72, 0.22 + mastH, -0.72), true);
  if (p.tier >= 7 && low) {
    // Keep lightweight pump lever & jib crane boom + hoisted crate on LOD1 for full Quest VR silhouette parity!
    add(along([0.56, 0.44, 0.52], [0.36, 0.66, 0.58], 0.028, 4), false);
    add(along([0.72, 1.48, -0.72], [0.02, 1.48, 0.26], 0.042, 4), false);
    add(along([0.02, 1.48, 0.26], [0.02, 1.0, 0.26], 0.024, 4), false);
    add(box(0.18, 0.18, 0.18, 0.02, 0.9, 0.26), true);
  }
  if (!low) {
    add(torus(0.2, 0.026, 5, 10, 0.72, 0.28 + mastH, -0.72, Math.PI / 2, 0, 0), false);
    if (p.tier >= 5) {
      // Swivel collar cleanly ABOVE the awning roof (y=1.48) + horizontal jib boom + tie cable -> hoisted crate!
      add(cyl(0.12, 0.12, 0.1, 8, 0.72, 1.48, -0.72), false);
      add(along([0.72, 1.48, -0.72], [0.02, 1.48, 0.26], 0.042, 6), false);
      add(along([0.72, 1.66, -0.72], [0.02, 1.48, 0.26], 0.016, 4), false);
      add(along([0.02, 1.48, 0.26], [0.02, 1.0, 0.26], 0.022, 5), false);
      add(box(0.18, 0.18, 0.18, 0.02, 0.9, 0.26), true);
      // Diagonal X-brace on the rear shelving rack
      add(along([-0.74, 0.26, -0.78], [0.74, 1.18, -0.78], 0.02, 4), false);
      add(along([0.74, 0.26, -0.78], [-0.74, 1.18, -0.78], 0.02, 4), false);
    } else {
      add(along([0.72, 1.32, -0.72], [0.02, 1.36, 0.26], 0.042, 6), false);
      add(along([0.02, 1.36, 0.26], [0.02, 0.98, 0.26], 0.022, 5), false);
      add(box(0.18, 0.18, 0.18, 0.02, 0.88, 0.26), true);
    }
  }

  return parts;
}
