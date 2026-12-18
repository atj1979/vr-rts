import type * as THREE from 'three';
import { ATTACHMENTS } from '../../sim/defs.ts';
import { along, box, cone, cyl, taperBox, torus, type BuiltModel } from '../rigkit.ts';
import { assembleStructure, kilnSlit, steppedPlinth, type StructurePart } from '../structkit.ts';

export const ARMORY_VERSIONS = ['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8'] as const;

interface Profile {
  tier: number;
  hullHex: string;
  hullAccent: string;
  metalness: number;
  roughness: number;
  glow: number;
}

const PROFILES: Record<string, Profile> = {
  v1: { tier: 1, hullHex: '#737c85', hullAccent: '#94784d', metalness: 0.76, roughness: 0.38, glow: 1.05 },
  v2: { tier: 2, hullHex: '#636c76', hullAccent: '#b0894f', metalness: 0.76, roughness: 0.38, glow: 1.2 },
  v3: { tier: 3, hullHex: '#555e68', hullAccent: '#c49652', metalness: 0.76, roughness: 0.38, glow: 1.3 },
  v4: { tier: 4, hullHex: '#9da7b4', hullAccent: '#d6a456', metalness: 0.44, roughness: 0.4, glow: 1.48 },
  v5: { tier: 5, hullHex: '#a1abb8', hullAccent: '#d8a658', metalness: 0.43, roughness: 0.4, glow: 1.5 },
  v6: { tier: 6, hullHex: '#9da7b4', hullAccent: '#d8a658', metalness: 0.37, roughness: 0.46, glow: 1.52 },
  v7: { tier: 7, hullHex: '#949eab', hullAccent: '#dba95a', metalness: 0.34, roughness: 0.48, glow: 1.56 },
  v8: { tier: 8, hullHex: '#929ca9', hullAccent: '#dca95b', metalness: 0.34, roughness: 0.48, glow: 1.58 },
};

/** Build an Armory (`v1`–`v4`): `v1`–`v3` legacy hall; `v4+` open-colonnade weaponsmith forge housing anvil, lance rack, shield wall & tempering bath. */
export function buildArmory(version: string): BuiltModel {
  const p = PROFILES[version];
  if (!p) throw new Error(`Unknown armory version ${version}`);
  return assembleStructure({
    id: 'armory',
    version,
    lod0Parts: p.tier <= 3 ? makeLegacyParts(p, 0) : makeSmithyParts(p, 0),
    lod1Parts: p.tier <= 3 ? makeLegacyParts(p, 1) : makeSmithyParts(p, 1),
    materials: {
      hullHex: p.hullHex,
      hullAccent: p.hullAccent,
      metalness: p.metalness,
      roughness: p.roughness,
      glassPattern: 'prism',
      glow: p.glow,
    },
    attachments: ATTACHMENTS.armory,
    footprint: [3, 3],
  });
}

function makeLegacyParts(p: Profile, lod: 0 | 1): StructurePart[] {
  const parts: StructurePart[] = [];
  const add = (geo: THREE.BufferGeometry, team = false) => parts.push({ geo, team });

  for (const plinth of steppedPlinth(2.66, 2.48, 1, 0.24, 0)) add(plinth, false);
  add(taperBox(2.26, 0.56, 2.42, 0.62, 2.1, 0, 0.52, -0.04, 0, 0, 0), false);
  add(cyl(0.68, 0.68, 2.16, lod === 0 ? 8 : 6, 0, 0.98, -0.08, 0, 0, Math.PI / 2), false);

  add(box(0.34, 0.72, 0.38, -0.78, 1.32, -0.26), false);
  add(box(0.34, 0.72, 0.38, 0.78, 1.32, -0.26), false);
  add(kilnSlit(0.24, 0.14, 0.28, -0.78, 1.72, -0.26, 0), true);
  add(kilnSlit(0.24, 0.14, 0.28, 0.78, 1.72, -0.26, 0), true);

  add(taperBox(1.18, 0.5, 1.34, 0.56, 0.48, 0, 0.52, 1.05, 0, 0, 0), false);
  add(kilnSlit(1.42, 0.12, 0.14, 0, 0.84, 1.18, 0), true);
  add(kilnSlit(0.86, 0.32, 0.08, 0, 0.44, 1.28, 0), true);

  if (p.tier >= 2 && lod === 0) {
    for (const x of [-0.72, -0.24, 0.24, 0.72]) add(box(0.1, 0.64, 1.48, x, 1.06, -0.08), false);
    for (const sx of [-1, 1]) {
      add(taperBox(0.28, 0.44, 0.34, 0.52, 1.56, sx * 1.18, 0.46, 0, 0, 0, 0), false);
      add(kilnSlit(0.08, 0.18, 1.05, sx * 1.32, 0.54, 0, 0), true);
    }
    add(box(1.5, 0.1, 0.16, 0, 1.18, 1.02), false);
    add(along([-0.72, 0.8, 0.96], [-0.72, 1.18, 1.02], 0.05, 6), false);
    add(along([0.72, 0.8, 0.96], [0.72, 1.18, 1.02], 0.05, 6), false);
  }

  if (p.tier >= 3 && lod === 0) {
    add(taperBox(0.22, 0.12, 0.3, 0.14, 0.58, 0, 1.24, 1.08, -0.08, 0, 0), false);
    add(box(0.14, 0.08, 0.46, 0, 1.12, 1.24), true);
    for (const sx of [-1, 1]) {
      add(taperBox(0.2, 0.36, 0.28, 0.46, 0.38, sx * 1.12, 0.34, 1.04, 0, 0, 0), false);
      add(taperBox(0.24, 0.32, 0.32, 0.42, 0.42, sx * 0.92, 0.36, -1.1, 0, 0, 0), false);
      add(kilnSlit(0.16, 0.1, 0.08, sx * 0.78, 1.35, 0.04, 0), true);
    }
  }

  return parts;
}

/**
 * Open-Colonnade Weaponsmith Armory (`v4+`):
 *  - Center courtyard: Huge sculpted power-anvil with glowing heated armor plate & poised overhead drop-hammer (`armory-hammer`).
 *  - Left wing (-X): Vertical glass-lance fitting rack holding 4 glowing glass lances (`armory-lance`) + recessed tempering oil bath (`armory-temper`).
 *  - Right wing (+X): Armored shield display rack pegging 3 bright faceted glass shields (`armory-rack`).
 *  - Rear (-Z): Twin-chimney forge hearth wall + open-ribbed arched nave trusses so VR players peer directly into the weaponsmith floor!
 */
function makeSmithyParts(p: Profile, lod: 0 | 1): StructurePart[] {
  const parts: StructurePart[] = [];
  const low = lod === 1;
  const add = (geo: THREE.BufferGeometry, team = false) => parts.push({ geo, team });

  // Broad armored smithy foundation plinth (2.82x2.66m inside 3x3 footprint)
  add(taperBox(2.76, 0.2, 2.84, 0.2, 2.66, 0, 0.1, 0, 0, 0, 0), false);
  add(box(2.58, 0.07, 2.42, 0, 0.23, 0), false);

  // === REAR FORGE HEARTH & TWIN ANGLED CHIMNEY STACKS (-Z) ===
  add(taperBox(2.4, 0.88, 2.52, 0.96, 0.66, 0, 0.7, -0.9, 0, 0, 0), false);
  // Central recessed glowing weapon-tempering hearth arch facing forward into the smithy courtyard
  add(kilnSlit(0.92, 0.46, 0.14, 0, 0.56, -0.56, 0), true);
  // Twin broad armored smithy chimney flues with glowing hearth louvers
  for (const sx of [-1, 1] as const) {
    add(taperBox(0.38, 0.82, 0.46, 0.86, 0.44, sx * 0.82, 1.48, -0.94, 0, 0, 0), false);
    add(kilnSlit(0.28, 0.14, 0.34, sx * 0.82, 1.94, -0.94, 0), true);
    if (!low) {
      add(box(0.46, 0.08, 0.52, sx * 0.82, 1.84, -0.94), false);
      if (p.tier >= 6) {
        // Rear masonry forge buttresses + twin exterior bellows pressure conduits on the -Z wall
        add(taperBox(0.24, 0.72, 0.34, 0.88, 0.26, sx * 0.86, 0.66, -1.28, 0, 0, 0), false);
        add(along([sx * 0.44, 0.68, -1.26], [sx * 0.74, 1.18, -1.16], 0.055, 6), false);
      }
    }
  }
  if (p.tier >= 6 && !low) {
    // Rear glowing forge draft vent & armored stone arch on -Z wall
    add(taperBox(0.62, 0.46, 0.72, 0.52, 0.16, 0, 0.54, -1.26, 0, 0, 0), false);
    add(kilnSlit(0.38, 0.26, 0.1, 0, 0.54, -1.32, 0), true);
  }

  // === OPEN-RIBBED ARCHED SMITHY COLONNADE & FRONT TRIUMPHAL GABLE ===
  // 4 heavy corner buttress piers + open arched steel roof trusses leaving the middle workshop bays clearly visible!
  for (const sx of [-1, 1] as const) {
    add(taperBox(0.24, 1.24, 0.28, 1.28, 0.28, sx * 1.18, 0.86, 1.02, 0, 0, 0), false);
    add(box(0.22, 1.18, 0.24, sx * 1.18, 0.84, 0.04), false);
    // Longitudinal eave beams tying rear forge masonry cleanly to front archway (flush at rear wall)
    const eaveLen = p.tier >= 8 ? 2.0 : 2.16;
    const eaveZ = p.tier >= 8 ? 0.1 : 0.02;
    add(box(0.16, 0.14, eaveLen, sx * 1.18, 1.44, eaveZ), false);
  }
  // Open peaked arched roof truss ribs over the rear & front (leaving the center work floor sunlit & visible!)
  for (const rz of [-0.58, 0.04, 1.02]) {
    const thick = rz > 0.5 ? 0.18 : 0.12;
    add(along([-1.18, 1.44, rz], [0, 1.82, rz], thick * 0.55, low ? 4 : 6), false);
    add(along([1.18, 1.44, rz], [0, 1.82, rz], thick * 0.55, low ? 4 : 6), false);
  }
  // Longitudinal ridge beam + pitched slate shelter roof over REAR half (-Z), keeping front anvil courtyard sunlit & open!
  add(box(0.16, 0.14, 2.08, 0, 1.82, 0.02), false);
  if (p.tier >= 5) {
    // Partial pitched smithy roof sheltering the rear hearth while leaving the front courtyard & weapon racks wide open
    for (const sx of [-1, 1] as const) {
      add(box(1.3, 0.07, 1.06, sx * 0.6, 1.63, -0.56, 0, 0, sx * -0.31), false);
      if (p.tier >= 6) {
        // Cast standing-seam roof battens across the pitched slate roof (kept in LOD1 at tier 7+ to kill specular glare!)
        const battens = low ? (p.tier >= 7 ? [-0.88, -0.24] : []) : [-0.94, -0.56, -0.18];
        for (const bz of battens) {
          add(box(1.32, 0.06, 0.07, sx * 0.6, 1.67, bz, 0, 0, sx * -0.31), false);
        }
        if (!low) {
          // Diagonal interior knee-braces supporting the open front smithy portal
          add(along([sx * 1.14, 1.06, 1.02], [sx * 0.82, 1.48, 1.02], 0.044, 5), false);
          add(along([sx * 1.14, 1.06, 0.04], [sx * 0.82, 1.48, 0.04], 0.04, 5), false);
        }
      }
    }
    if (p.tier >= 7) {
      // Glowing ridge skylight vent along the roof spine + inlaid anvil floor guide tracks for top-down contrast!
      add(kilnSlit(0.1, 0.09, 1.64, 0, 1.9, -0.02, 0), true);
      add(box(0.08, 0.04, 0.92, -0.32, 0.26, 0.56), true);
      add(box(0.08, 0.04, 0.92, 0.32, 0.26, 0.56), true);
      if (p.tier >= 8 && !low) {
        // Twin glowing forge-hall wall sconces flanking the front archway + rear ridge crest finial + corner anchor lugs
        for (const sx of [-1, 1] as const) {
          add(box(0.1, 0.08, 0.14, sx * 1.18, 0.94, 1.2), false);
          add(box(0.08, 0.16, 0.08, sx * 1.18, 1.06, 1.24), true);
          add(box(0.18, 0.2, 0.18, sx * 1.32, 0.12, 1.24), false);
          add(box(0.18, 0.2, 0.18, sx * 1.32, 0.12, -1.24), false);
        }
        add(cone(0.14, 0.32, 4, 0, 2.02, -0.82, 0, Math.PI / 4, 0), true);
      }
    }
    // Peaked glowing Armory chevron banner nested cleanly inside the front roof gable triangle (no cutting horizontal bar!)
    add(along([-0.92, 1.5, 1.06], [0, 1.8, 1.06], 0.052, low ? 4 : 6), true);
    add(along([0.92, 1.5, 1.06], [0, 1.8, 1.06], 0.052, low ? 4 : 6), true);
    add(cone(0.18, 0.42, 4, 0, 2.04, 1.02, 0, Math.PI / 4, 0), true);
  } else {
    add(kilnSlit(1.52, 0.14, 0.12, 0, 1.44, 1.08, 0), true);
    add(cone(0.18, 0.42, 4, 0, 2.04, 1.02, 0, Math.PI / 4, 0), true);
  }

  // === CENTER COURTYARD POWER-ANVIL & OVERHEAD DROP-HAMMER: "Strike Plates" drill station ===
  // Heavy iron anvil pedestal + horned anvil face + glowing hot armor plate right on the anvil!
  add(taperBox(0.36, 0.3, 0.46, 0.34, 0.38, 0, 0.4, 0.24, 0, 0, 0), false);
  add(taperBox(0.68, 0.18, 0.54, 0.18, 0.34, 0, 0.62, 0.24, 0, 0, 0), false);
  add(cone(0.12, 0.3, 5, -0.42, 0.63, 0.24, 0, 0, Math.PI / 2), false);
  // Glowing red-hot forged plate sitting on the anvil face!
  add(box(0.36, 0.055, 0.24, 0, 0.74, 0.24), true);
  if (!low) {
    // Overhead drop-hammer arm suspended from the ridge beam right above the anvil
    add(along([0, 1.78, 0.24], [0, 1.24, 0.24], 0.048, 6), false);
    add(taperBox(0.24, 0.22, 0.3, 0.24, 0.26, 0, 1.14, 0.24, 0, 0, 0), false);
    add(box(0.22, 0.05, 0.22, 0, 1.02, 0.24), true);
    if (p.tier >= 6) {
      // Blacksmith tool & tongs stand beside the central power-anvil
      add(cyl(0.09, 0.11, 0.34, 6, 0.44, 0.42, 0.52), false);
      add(along([0.42, 0.48, 0.52], [0.36, 0.8, 0.56], 0.018, 4), false);
      add(box(0.11, 0.06, 0.06, 0.35, 0.82, 0.56, 0, 0, 0.22), true);
    }
  }

  // === LEFT WING (-X): VERTICAL LANCE RACK ("Fit Lances") + TEMPERING OIL BATH ("Temper Blades") ===
  // Angled open rack holding 4 prominent glowing glass lances upright along the left colonnade!
  const lanceX = p.tier >= 5 ? -0.78 : -0.82;
  add(box(0.24, 0.18, 1.04, lanceX - 0.02, 0.34, -0.06), false);
  if (!low) {
    add(box(0.14, 0.06, 1.0, lanceX - 0.04, 0.84, -0.06), false);
    add(along([lanceX - 0.04, 0.36, -0.52], [lanceX - 0.04, 0.92, -0.52], 0.03, 5), false);
    add(along([lanceX - 0.04, 0.36, 0.4], [lanceX - 0.04, 0.92, 0.4], 0.03, 5), false);
  }
  for (const lz of [-0.42, -0.18, 0.06, 0.3]) {
    add(cone(p.tier >= 5 ? 0.062 : 0.052, p.tier >= 5 ? 0.98 : 0.88, low ? 4 : 6, lanceX, p.tier >= 5 ? 0.88 : 0.82, lz, 0, 0, -0.16), true);
  }
  // Forward-left recessed tempering oil-bath vat with glowing submerged tempered blade rising out of it!
  add(box(0.56, 0.24, 0.44, -0.74, 0.37, 0.74), false);
  add(box(0.42, 0.07, 0.3, -0.74, 0.49, 0.74), true);
  if (p.tier >= 5 && !low) {
    // Glowing tempered glass blade dipping diagonally into the oil bath ("Temper Blades"!)
    add(taperBox(0.03, 0.34, 0.05, 0.38, 0.09, -0.74, 0.66, 0.74, 0.18, 0, -0.22), true);
    add(box(0.14, 0.035, 0.05, -0.78, 0.83, 0.77, 0.18, 0, -0.22), false);
  }

  // === RIGHT WING (+X): OPEN-FRAME SHIELD DISPLAY RACK ("Rack Shields") ===
  if (p.tier >= 5) {
    // Open slatted steel rack (replaces solid wall!) mounting 3 angled glowing hexagonal shields visible from front, 3/4, top & right!
    add(box(0.18, 0.16, 1.32, 0.86, 0.34, 0.2), false);
    for (const pz of [-0.42, 0.2, 0.82]) {
      add(box(0.08, 0.86, 0.08, 0.88, 0.76, pz), false);
    }
    add(box(0.08, 0.07, 1.32, 0.88, 1.12, 0.2), false);
    add(box(0.08, 0.07, 1.32, 0.88, 0.64, 0.2), false);
    for (const sz of [-0.22, 0.2, 0.62]) {
      // Double-sided angled shield plaques visible from both courtyard interior AND right exterior!
      add(cyl(0.21, 0.21, 0.08, 6, 0.85, 0.82, sz, 0, 0, Math.PI / 2 - 0.18), true);
      if (!low) {
        add(torus(0.21, 0.026, 5, 10, 0.85, 0.82, sz, 0, Math.PI / 2, -0.18), false);
      }
    }
  } else {
    add(box(0.14, 0.94, 1.26, 0.92, 0.72, 0.2), false);
    for (const sz of [-0.22, 0.2, 0.62]) {
      add(cyl(0.19, 0.19, 0.07, 6, 0.82, 0.74, sz, 0, 0, Math.PI / 2), true);
      if (!low) {
        add(torus(0.19, 0.024, 5, 10, 0.82, 0.74, sz, 0, Math.PI / 2, 0), false);
      }
    }
  }
  // Forward exit apron steps (+Z)
  add(taperBox(1.36, 0.1, 1.56, 0.14, 0.34, 0, 0.1, 1.38, 0, 0, 0), false);

  return parts;
}
