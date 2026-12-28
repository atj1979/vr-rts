/**
 * Rampart B (Bulwark) — High-detail sculpted, dual-style, animation-ready Three.js heavy shock walker.
 *
 * Pass 2 refinements matched strictly to canonical concept (`rampart_b_concept_1798411033549.jpg`):
 * - Wide grounded juggernaut A-stance (thighs splayed ~12 deg, feet planted wide with toes out).
 * - Authentic dusty olive-drab (`#6a734a`) & muted weathered ochre-steel (`#c88e42` / `#d6933a`)
 *   with smooth organic enamel textures (no safety-orange neon, no blocky pixel noise).
 * - Curved C-arch domed shoulder pauldrons with bold diagonal hazard chevrons visible across
 *   front, side, 3/4, rear, and top-down views (no crate-box shoulders, no floating armpit bars).
 * - Sculpted horseshoe chest cowl framing a rounded helmet dome with continuous fierce amber V-visor.
 * - Compact chamfered dorsal radiator backpack with twin squat perforated exhaust stacks canted
 *   both backward (~16 deg) and outward (~16 deg).
 * - Towering beveled ballistic blast shield strictly on LEFT arm (+X) with ZERO fist/pauldron
 *   clipping, wide angled front-facing hazard chevron bevels, frosted ice-blue ballistic view-slit
 *   visible from both front and rear, and rich beveled steel H-ribs on rear face.
 * - Heavy pneumatic pile-bunker breach ram strictly on RIGHT arm (-X), resting low forward-downward
 *   in hero/turnaround pose and punching horizontally forward (0 deg pitch) in attack pose, with
 *   clean rear feed hose, top D-handle, 4 guide rods, recoil piston, and telescoping `ramHead`.
 * - Dual-style PBR (`'illustrated' | 'realistic'`), Node-safe canvas textures, `{ muzzle, carry, selection_ring }`,
 *   `updatePistons()`, `setPose()`, and `dispose()`.
 */
import * as THREE from 'three';
import {
  addMesh,
  addTube,
  createPistonTracker,
  disposeForgeRig,
  extrudePoly,
  heightCanvasToNormalTex,
  makeBevelArmor,
  makeCanvasTex,
  makeGlowTex,
  makeIllustratedHazard,
  makeIllustratedPewter,
  makeRawCanvas,
  makeRealisticHazardPBR,
  makeRealisticHosePBR,
  makeRealisticSteelPBR,
  mulberry32,
  normalizeBoxUV,
  wrapCanvasTex,
  type ForgeUnitOptions,
  type ForgeUnitRig,
} from '../forge-kit.ts';

export type RampartBPose = 'turnaround' | 'idle' | 'brace' | 'work' | 'attack';

export interface RampartBJoints extends Record<string, THREE.Object3D> {
  root: THREE.Group;
  pelvis: THREE.Group;
  waist: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  backpack: THREE.Group;
  stackR: THREE.Group;
  stackL: THREE.Group;
  shoulderR: THREE.Group;
  upperArmR: THREE.Group;
  forearmR: THREE.Group;
  bunkerR: THREE.Group;
  ramHead: THREE.Group;
  shoulderL: THREE.Group;
  upperArmL: THREE.Group;
  forearmL: THREE.Group;
  shieldL: THREE.Group;
  thighR: THREE.Group;
  shinR: THREE.Group;
  footR: THREE.Group;
  thighL: THREE.Group;
  shinL: THREE.Group;
  footL: THREE.Group;
}

export type RampartBRig = ForgeUnitRig<RampartBJoints>;

// ============================================================
// CUSTOM SMOOTH NODE-SAFE PROCEDURAL TEXTURES
// ============================================================
function makeSmoothEnamelTex(
  seed: number,
  topHex: string,
  midHex: string,
  botHex: string,
  realistic: boolean,
  texList: THREE.Texture[],
): {
  map: THREE.Texture | null;
  normalMap: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
  metalnessMap: THREE.Texture | null;
} {
  const s = 512;
  const col = makeRawCanvas(s);
  const hgt = makeRawCanvas(s);
  const rgh = makeRawCanvas(s);
  const met = makeRawCanvas(s);
  if (!col || !hgt || !rgh || !met) {
    return { map: null, normalMap: null, roughnessMap: null, metalnessMap: null };
  }
  const rand = mulberry32(seed);

  const bg = col.ctx.createLinearGradient(0, 0, 0, s);
  bg.addColorStop(0.0, topHex);
  bg.addColorStop(0.55, midHex);
  bg.addColorStop(1.0, botHex);
  col.ctx.fillStyle = bg;
  col.ctx.fillRect(0, 0, s, s);

  hgt.ctx.fillStyle = '#888888';
  hgt.ctx.fillRect(0, 0, s, s);
  rgh.ctx.fillStyle = '#cbcbcb';
  rgh.ctx.fillRect(0, 0, s, s);
  met.ctx.fillStyle = '#080808';
  met.ctx.fillRect(0, 0, s, s);

  // Smooth multi-octave soft painterly mottling (zero blocky square pixels!)
  for (let i = 0; i < 90; i++) {
    const r = 28 + rand() * 72;
    const x = rand() * s;
    const y = rand() * s;
    const warm = rand() > 0.45;
    const g = col.ctx.createRadialGradient(x, y, 0, x, y, r);
    const tone = warm ? '238,226,198' : '46,38,28';
    g.addColorStop(0, `rgba(${tone},${0.032 + rand() * 0.038})`);
    g.addColorStop(1, `rgba(${tone},0)`);
    col.ctx.fillStyle = g;
    col.ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Subtle vertical grime & dust streaks
  for (let i = 0; i < 24; i++) {
    const x = rand() * s;
    const y = rand() * s * 0.55;
    const len = 40 + rand() * 160;
    const dg = col.ctx.createLinearGradient(x, y, x, y + len);
    const rust = rand() > 0.65;
    dg.addColorStop(0, rust ? 'rgba(130,82,42,0.12)' : 'rgba(34,28,22,0.12)');
    dg.addColorStop(1, 'rgba(34,28,22,0)');
    col.ctx.fillStyle = dg;
    col.ctx.beginPath();
    col.ctx.ellipse(x, y + len * 0.5, 2.5 + rand() * 4, len * 0.5, 0, 0, Math.PI * 2);
    col.ctx.fill();
  }

  // Fine perimeter bevel seam
  const inset = 16;
  col.ctx.strokeStyle = 'rgba(34,28,22,0.52)';
  col.ctx.lineWidth = 3.5;
  col.ctx.strokeRect(inset, inset, s - inset * 2, s - inset * 2);
  col.ctx.strokeStyle = 'rgba(248,238,214,0.20)';
  col.ctx.lineWidth = 2;
  col.ctx.strokeRect(inset + 4, inset + 4, s - (inset + 4) * 2, s - (inset + 4) * 2);
  hgt.ctx.strokeStyle = '#383838';
  hgt.ctx.lineWidth = 4;
  hgt.ctx.strokeRect(inset, inset, s - inset * 2, s - inset * 2);

  // Subtle corner rivets
  const p = inset + 16;
  for (const [rx, ry] of [[p, p], [s - p, p], [p, s - p], [s - p, s - p], [s * 0.5, p], [s * 0.5, s - p]]) {
    col.ctx.fillStyle = 'rgba(42,36,30,0.55)';
    col.ctx.beginPath(); col.ctx.arc(rx, ry, 4.8, 0, Math.PI * 2); col.ctx.fill();
    col.ctx.fillStyle = '#aba69c';
    col.ctx.beginPath(); col.ctx.arc(rx - 0.8, ry - 0.8, 3.2, 0, Math.PI * 2); col.ctx.fill();
    hgt.ctx.fillStyle = '#eeeeee';
    hgt.ctx.beginPath(); hgt.ctx.arc(rx, ry, 4.2, 0, Math.PI * 2); hgt.ctx.fill();
    rgh.ctx.fillStyle = '#484848';
    rgh.ctx.beginPath(); rgh.ctx.arc(rx, ry, 4.2, 0, Math.PI * 2); rgh.ctx.fill();
    met.ctx.fillStyle = '#e5e5e5';
    met.ctx.beginPath(); met.ctx.arc(rx, ry, 4.2, 0, Math.PI * 2); met.ctx.fill();
  }

  // Organic fine brushed edge scratches (thin diagonal hairlines, no pixel blocks!)
  col.ctx.lineCap = 'round';
  for (let i = 0; i < 65; i++) {
    const side = Math.floor(rand() * 4);
    let x = side === 0 ? rand() * 26 : side === 1 ? s - rand() * 26 : rand() * s;
    let y = side === 2 ? rand() * 26 : side === 3 ? s - rand() * 26 : rand() * s;
    const len = 5 + rand() * 16;
    const ang = rand() * Math.PI;
    const ex = x + Math.cos(ang) * len;
    const ey = y + Math.sin(ang) * len;
    col.ctx.strokeStyle = rand() > 0.35 ? 'rgba(182,178,166,0.42)' : 'rgba(66,60,52,0.34)';
    col.ctx.lineWidth = 1.1 + rand() * 1.6;
    col.ctx.beginPath(); col.ctx.moveTo(x, y); col.ctx.lineTo(ex, ey); col.ctx.stroke();
    rgh.ctx.strokeStyle = '#464646';
    rgh.ctx.lineWidth = 2.0;
    rgh.ctx.beginPath(); rgh.ctx.moveTo(x, y); rgh.ctx.lineTo(ex, ey); rgh.ctx.stroke();
    met.ctx.strokeStyle = '#e0e0e0';
    met.ctx.lineWidth = 2.0;
    met.ctx.beginPath(); met.ctx.moveTo(x, y); met.ctx.lineTo(ex, ey); met.ctx.stroke();
  }

  // Gentle lower dust fade
  const dust = col.ctx.createLinearGradient(0, s * 0.72, 0, s);
  dust.addColorStop(0, 'rgba(130,110,80,0)');
  dust.addColorStop(1, 'rgba(92,76,54,0.18)');
  col.ctx.fillStyle = dust;
  col.ctx.fillRect(0, s * 0.72, s, s * 0.28);

  const map = wrapCanvasTex(col.canvas, true);
  texList.push(map);
  const normalMap = realistic ? heightCanvasToNormalTex(hgt.canvas, 2.4) : null;
  if (normalMap) texList.push(normalMap);
  const roughnessMap = realistic ? wrapCanvasTex(rgh.canvas, false) : null;
  if (roughnessMap) texList.push(roughnessMap);
  const metalnessMap = realistic ? wrapCanvasTex(met.canvas, false) : null;
  if (metalnessMap) texList.push(metalnessMap);
  return { map, normalMap, roughnessMap, metalnessMap };
}

function makeShieldFaceTex(realistic: boolean, texList: THREE.Texture[]): {
  map: THREE.Texture | null;
  normalMap: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
  metalnessMap: THREE.Texture | null;
} {
  const s = 512;
  const col = makeRawCanvas(s);
  const hgt = makeRawCanvas(s);
  const rgh = makeRawCanvas(s);
  const met = makeRawCanvas(s);
  if (!col || !hgt || !rgh || !met) {
    return { map: null, normalMap: null, roughnessMap: null, metalnessMap: null };
  }
  const rand = mulberry32(9911);

  const bg = col.ctx.createLinearGradient(0, 0, 0, s);
  bg.addColorStop(0.0, '#858d64');
  bg.addColorStop(0.5, '#717a52');
  bg.addColorStop(1.0, '#5a6140');
  col.ctx.fillStyle = bg;
  col.ctx.fillRect(0, 0, s, s);
  hgt.ctx.fillStyle = '#888888'; hgt.ctx.fillRect(0, 0, s, s);
  rgh.ctx.fillStyle = '#c8c8c8'; rgh.ctx.fillRect(0, 0, s, s);
  met.ctx.fillStyle = '#080808'; met.ctx.fillRect(0, 0, s, s);

  // Soft rust & weathering patches
  for (let i = 0; i < 85; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const r = 24 + rand() * 68;
    const rust = rand() > 0.62;
    const g = col.ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rust ? `rgba(146,96,52,${0.08 + rand() * 0.14})` : `rgba(235,228,200,${0.03 + rand() * 0.04})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    col.ctx.fillStyle = g;
    col.ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Vertical subtle rust streaks
  for (let i = 0; i < 18; i++) {
    const x = 50 + rand() * (s - 100);
    const y = 30 + rand() * (s * 0.60);
    const len = 45 + rand() * 145;
    const dg = col.ctx.createLinearGradient(x, y, x, y + len);
    dg.addColorStop(0, `rgba(130,82,42,${0.18 + rand() * 0.18})`);
    dg.addColorStop(1, 'rgba(130,82,42,0)');
    col.ctx.fillStyle = dg;
    col.ctx.beginPath();
    col.ctx.ellipse(x, y + len * 0.5, 3 + rand() * 5, len * 0.5, 0, 0, Math.PI * 2);
    col.ctx.fill();
  }

  // Subtle horizontal armor panel seam + perimeter seam & rivets
  col.ctx.strokeStyle = 'rgba(30,24,18,0.58)';
  col.ctx.lineWidth = 4;
  col.ctx.beginPath(); col.ctx.moveTo(22, s * 0.56); col.ctx.lineTo(s - 22, s * 0.56); col.ctx.stroke();
  col.ctx.strokeRect(18, 18, s - 36, s - 36);
  hgt.ctx.strokeStyle = '#383838'; hgt.ctx.lineWidth = 5;
  hgt.ctx.beginPath(); hgt.ctx.moveTo(22, s * 0.56); hgt.ctx.lineTo(s - 22, s * 0.56); hgt.ctx.stroke();
  hgt.ctx.strokeRect(18, 18, s - 36, s - 36);

  const rivetYs = [0.09, 0.22, 0.36, 0.50, 0.62, 0.76, 0.90].map((v) => v * s);
  for (const ry of rivetYs) {
    for (const rx of [38, s - 38]) {
      col.ctx.fillStyle = '#48443d';
      col.ctx.beginPath(); col.ctx.arc(rx, ry, 6.2, 0, Math.PI * 2); col.ctx.fill();
      col.ctx.fillStyle = '#b4b0a6';
      col.ctx.beginPath(); col.ctx.arc(rx - 1, ry - 1, 4.4, 0, Math.PI * 2); col.ctx.fill();
      hgt.ctx.fillStyle = '#f0f0f0';
      hgt.ctx.beginPath(); hgt.ctx.arc(rx, ry, 5.2, 0, Math.PI * 2); hgt.ctx.fill();
      rgh.ctx.fillStyle = '#484848';
      rgh.ctx.beginPath(); rgh.ctx.arc(rx, ry, 5.2, 0, Math.PI * 2); rgh.ctx.fill();
      met.ctx.fillStyle = '#e5e5e5';
      met.ctx.beginPath(); met.ctx.arc(rx, ry, 5.2, 0, Math.PI * 2); met.ctx.fill();
    }
  }

  // Fine ballistic scratches & scuffs (smooth strokes, zero pixel blocks!)
  col.ctx.lineCap = 'round';
  for (let i = 0; i < 65; i++) {
    const x = 16 + rand() * (s - 32);
    const y = 16 + rand() * (s - 32);
    const len = 6 + rand() * 20;
    const ang = rand() * Math.PI;
    col.ctx.strokeStyle = rand() > 0.35 ? 'rgba(186,184,174,0.48)' : 'rgba(62,58,50,0.40)';
    col.ctx.lineWidth = 1.2 + rand() * 2.0;
    col.ctx.beginPath();
    col.ctx.moveTo(x, y);
    col.ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    col.ctx.stroke();
  }

  const map = wrapCanvasTex(col.canvas, true);
  texList.push(map);
  const normalMap = realistic ? heightCanvasToNormalTex(hgt.canvas, 2.5) : null;
  if (normalMap) texList.push(normalMap);
  const roughnessMap = realistic ? wrapCanvasTex(rgh.canvas, false) : null;
  if (roughnessMap) texList.push(roughnessMap);
  const metalnessMap = realistic ? wrapCanvasTex(met.canvas, false) : null;
  if (metalnessMap) texList.push(metalnessMap);
  return { map, normalMap, roughnessMap, metalnessMap };
}

function makePerforatedShroudTex(realistic: boolean, texList: THREE.Texture[]): {
  map: THREE.Texture | null;
  normalMap: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
} {
  const s = 256;
  const col = makeRawCanvas(s);
  const hgt = makeRawCanvas(s);
  const rgh = makeRawCanvas(s);
  if (!col || !hgt || !rgh) return { map: null, normalMap: null, roughnessMap: null };

  const rand = mulberry32(4404);
  col.ctx.fillStyle = '#aba69c';
  col.ctx.fillRect(0, 0, s, s);
  hgt.ctx.fillStyle = '#c8c8c8';
  hgt.ctx.fillRect(0, 0, s, s);
  rgh.ctx.fillStyle = '#888888';
  rgh.ctx.fillRect(0, 0, s, s);

  for (let i = 0; i < 140; i++) {
    const x = rand() * s;
    const tone = rand() > 0.5 ? '234,228,214' : '46,42,36';
    col.ctx.fillStyle = `rgba(${tone},${0.06 + rand() * 0.08})`;
    col.ctx.fillRect(x, 0, 1 + rand() * 3, s);
  }
  const soot = col.ctx.createLinearGradient(0, 0, 0, s * 0.5);
  soot.addColorStop(0, 'rgba(42,30,22,0.44)');
  soot.addColorStop(1, 'rgba(42,30,22,0)');
  col.ctx.fillStyle = soot;
  col.ctx.fillRect(0, 0, s, s * 0.5);

  const cols = 10;
  const rows = 4;
  for (let r = 0; r < rows; r++) {
    const cy = s * (0.20 + r * 0.20);
    const offset = (r % 2) * (s / cols) * 0.5;
    for (let c = 0; c < cols; c++) {
      const cx = (c * (s / cols) + offset + s) % s;
      // Metallic chamfered rim around perforation
      col.ctx.fillStyle = '#d4cfc4';
      col.ctx.beginPath(); col.ctx.arc(cx - 0.8, cy - 0.8, 8.6, 0, Math.PI * 2); col.ctx.fill();
      col.ctx.fillStyle = '#5a554c';
      col.ctx.beginPath(); col.ctx.arc(cx, cy, 8.0, 0, Math.PI * 2); col.ctx.fill();
      hgt.ctx.fillStyle = '#202020';
      hgt.ctx.beginPath(); hgt.ctx.arc(cx, cy, 7.6, 0, Math.PI * 2); hgt.ctx.fill();
      rgh.ctx.fillStyle = '#e0e0e0';
      rgh.ctx.beginPath(); rgh.ctx.arc(cx, cy, 7.6, 0, Math.PI * 2); rgh.ctx.fill();
      col.ctx.fillStyle = r === 0 ? '#422818' : '#24201c';
      col.ctx.beginPath(); col.ctx.arc(cx, cy, 6.2, 0, Math.PI * 2); col.ctx.fill();
    }
  }
  col.ctx.fillStyle = 'rgba(48,44,36,0.52)';
  col.ctx.fillRect(0, 0, s, 8);
  col.ctx.fillRect(0, s - 8, s, 8);

  const map = wrapCanvasTex(col.canvas, true);
  texList.push(map);
  const normalMap = realistic ? heightCanvasToNormalTex(hgt.canvas, 3.0) : null;
  if (normalMap) texList.push(normalMap);
  const roughnessMap = realistic ? wrapCanvasTex(rgh.canvas, false) : null;
  if (roughnessMap) texList.push(roughnessMap);
  return { map, normalMap, roughnessMap };
}

function makeIceBlueSlitTex(texList: THREE.Texture[]): THREE.Texture | null {
  const tex = makeCanvasTex(256, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0.0, '#6a96a8');
    g.addColorStop(0.35, '#9ec6d4');
    g.addColorStop(0.55, '#c9e3ec');
    g.addColorStop(0.82, '#7baab9');
    g.addColorStop(1.0, '#4a6e7c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    // Frosted ballistic glass specular streaks
    ctx.fillStyle = 'rgba(255,255,255,0.36)';
    ctx.beginPath();
    ctx.moveTo(s * 0.16, s); ctx.lineTo(s * 0.40, 0); ctx.lineTo(s * 0.52, 0); ctx.lineTo(s * 0.28, s);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.moveTo(s * 0.62, s); ctx.lineTo(s * 0.78, 0); ctx.lineTo(s * 0.84, 0); ctx.lineTo(s * 0.68, s);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(28,46,56,0.72)';
    ctx.lineWidth = 16;
    ctx.strokeRect(8, 8, s - 16, s - 16);
  });
  if (tex) texList.push(tex);
  return tex;
}

function makeVisorTex(texList: THREE.Texture[]): THREE.Texture | null {
  const tex = makeGlowTex('#fff2be', '#f7a83c', '#7e3a10');
  if (tex) texList.push(tex);
  return tex;
}

// Shield octagonal beveled armor slab
function makeShieldSlabGeo(
  topW: number,
  midW: number,
  botW: number,
  h: number,
  d: number,
  bevel = 0.032,
): THREE.ExtrudeGeometry {
  const hh = h / 2 - bevel;
  const tw = topW / 2 - bevel;
  const mw = midW / 2 - bevel;
  const bw = botW / 2 - bevel;
  const pts: [number, number][] = [
    [-bw, -hh],
    [bw, -hh],
    [mw, -hh * 0.66],
    [mw, hh * 0.66],
    [tw, hh],
    [-tw, hh],
    [-mw, hh * 0.66],
    [-mw, -hh * 0.66],
  ];
  return normalizeBoxUV(extrudePoly(pts, d, bevel, 2)) as THREE.ExtrudeGeometry;
}

// Sculpted curved C-arch domed pauldron geometry WITHOUT recentering so concentric layers NEVER drift!
function makeConcentricArcGeo(
  innerR: number,
  outerR: number,
  widthZ: number,
  startAngle: number,
  endAngle: number,
  segs = 14,
  bevel = 0.020,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i <= segs; i++) {
    const a = startAngle + (endAngle - startAngle) * (i / segs);
    const x = Math.cos(a) * outerR;
    const y = Math.sin(a) * outerR;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = startAngle + (endAngle - startAngle) * (i / segs);
    shape.lineTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
  }
  shape.closePath();
  const depth = Math.max(0.02, widthZ - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  // Center ONLY along Z so radial origin stays exact for concentric bands!
  geo.translate(0, 0, -depth * 0.5);
  return normalizeBoxUV(geo) as THREE.ExtrudeGeometry;
}

// Sculpted hexagonal chamfered bunker cowl arch (tightly hugs helmet so twin exhaust stacks stand proud!)
function makeBunkerCowlGeo(widthZ: number, bevel = 0.026): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  // Tighter, lower faceted bunker collar (~18% lower than Pass 3!)
  shape.moveTo(-0.44, 0.0);
  shape.lineTo(-0.42, 0.20);
  shape.lineTo(-0.24, 0.34);
  shape.lineTo(0.24, 0.34);
  shape.lineTo(0.42, 0.20);
  shape.lineTo(0.44, 0.0);
  // Inner collar cutout framing helmet snugly
  shape.lineTo(0.27, 0.0);
  shape.lineTo(0.26, 0.16);
  shape.lineTo(0.15, 0.24);
  shape.lineTo(-0.15, 0.24);
  shape.lineTo(-0.26, 0.16);
  shape.lineTo(-0.27, 0.0);
  shape.closePath();
  const depth = Math.max(0.04, widthZ - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -depth * 0.5);
  return normalizeBoxUV(geo) as THREE.ExtrudeGeometry;
}

// ============================================================
// MAIN BUILDER
// ============================================================
export function buildRampartB(options: ForgeUnitOptions = {}): RampartBRig {
  const style = options.style ?? 'illustrated';
  const realistic = style === 'realistic';
  const texList: THREE.Texture[] = [];
  const track = <T extends THREE.Texture | null>(t: T): T => {
    if (t) texList.push(t);
    return t;
  };

  // --- Materials (tuned to exact canonical dusty olive + muted ochre-steel + readable pewter!) ---
  const oliveSet = makeSmoothEnamelTex(101, '#848c60', '#70784f', '#585f3e', realistic, texList);
  const oliveDarkSet = makeSmoothEnamelTex(107, '#6f7750', '#5d6442', '#484e33', realistic, texList);
  // Muted industrial olive-ochre-steel (authentic dusty bronze-ochre, zero safety-orange!)
  const ochreSet = makeSmoothEnamelTex(205, '#c99c5e', '#b38648', '#8c6633', realistic, texList);
  const shieldSet = makeShieldFaceTex(realistic, texList);
  const shroudSet = makePerforatedShroudTex(realistic, texList);

  let matOlive: THREE.Material;
  let matOliveDark: THREE.Material;
  let matOchre: THREE.Material;
  let matHazardA: THREE.Material;
  let matHazardB: THREE.Material;
  let matSteel: THREE.Material;
  let matDarkSteel: THREE.Material;
  let matChrome: THREE.Material;
  let matHose: THREE.Material;
  let matShroud: THREE.Material;
  let matShieldCenter: THREE.Material;

  if (realistic) {
    const hazAPbr = makeRealisticHazardPBR('slash', 4, '#c49438', '#2a2824');
    const hazBPbr = makeRealisticHazardPBR('backslash', 4, '#c49438', '#2a2824');
    const steelPbr = makeRealisticSteelPBR('#b8bcc2', false, 707);
    const darkSteelPbr = makeRealisticSteelPBR('#90949a', false, 808);
    const ramPbr = makeRealisticSteelPBR('#b2b7be', true, 909);
    const hosePbr = makeRealisticHosePBR();
    for (const s of [hazAPbr, hazBPbr, steelPbr, darkSteelPbr, ramPbr, hosePbr]) {
      track(s.map); track(s.normalMap); track(s.roughnessMap); track(s.metalnessMap);
    }

    matOlive = new THREE.MeshPhysicalMaterial({
      color: '#ffffff', map: oliveSet.map, normalMap: oliveSet.normalMap,
      roughnessMap: oliveSet.roughnessMap, metalnessMap: oliveSet.metalnessMap,
      roughness: 1.0, metalness: 1.0, clearcoat: 0.06, clearcoatRoughness: 0.72,
    });
    matOliveDark = new THREE.MeshPhysicalMaterial({
      color: '#ffffff', map: oliveDarkSet.map, normalMap: oliveDarkSet.normalMap,
      roughnessMap: oliveDarkSet.roughnessMap, metalnessMap: oliveDarkSet.metalnessMap,
      roughness: 1.0, metalness: 1.0,
    });
    matOchre = new THREE.MeshPhysicalMaterial({
      color: '#ffffff', map: ochreSet.map, normalMap: ochreSet.normalMap,
      roughnessMap: ochreSet.roughnessMap, metalnessMap: ochreSet.metalnessMap,
      roughness: 1.0, metalness: 1.0, clearcoat: 0.08, clearcoatRoughness: 0.65,
    });
    matHazardA = new THREE.MeshStandardMaterial({
      color: '#ffffff', map: hazAPbr.map, normalMap: hazAPbr.normalMap,
      roughnessMap: hazAPbr.roughnessMap, metalnessMap: hazAPbr.metalnessMap,
      roughness: 1.0, metalness: 1.0,
    });
    matHazardB = new THREE.MeshStandardMaterial({
      color: '#ffffff', map: hazBPbr.map, normalMap: hazBPbr.normalMap,
      roughnessMap: hazBPbr.roughnessMap, metalnessMap: hazBPbr.metalnessMap,
      roughness: 1.0, metalness: 1.0,
    });
    matSteel = new THREE.MeshStandardMaterial({
      color: '#ffffff', map: steelPbr.map, normalMap: steelPbr.normalMap,
      roughnessMap: steelPbr.roughnessMap, roughness: 1.0, metalness: 0.85,
    });
    matDarkSteel = new THREE.MeshStandardMaterial({
      color: '#ffffff', map: darkSteelPbr.map, normalMap: darkSteelPbr.normalMap,
      roughnessMap: darkSteelPbr.roughnessMap, roughness: 1.0, metalness: 0.78,
    });
    matChrome = new THREE.MeshStandardMaterial({
      color: '#e8ecf2', map: ramPbr.map, normalMap: ramPbr.normalMap,
      roughness: 0.24, metalness: 0.92,
    });
    matHose = new THREE.MeshStandardMaterial({
      color: '#ffffff', map: hosePbr.map, normalMap: hosePbr.normalMap,
      roughnessMap: hosePbr.roughnessMap, roughness: 1.0, metalness: 0.16,
    });
    matShroud = new THREE.MeshStandardMaterial({
      color: '#ffffff', map: shroudSet.map, normalMap: shroudSet.normalMap,
      roughnessMap: shroudSet.roughnessMap, roughness: 1.0, metalness: 0.62,
    });
    matShieldCenter = new THREE.MeshPhysicalMaterial({
      color: '#ffffff', map: shieldSet.map, normalMap: shieldSet.normalMap,
      roughnessMap: shieldSet.roughnessMap, metalnessMap: shieldSet.metalnessMap,
      roughness: 1.0, metalness: 1.0, clearcoat: 0.05, clearcoatRoughness: 0.78,
    });
  } else {
    const texHazA = track(makeIllustratedHazard('slash', 4, '#c9993c', '#2e2b26'));
    const texHazB = track(makeIllustratedHazard('backslash', 4, '#c9993c', '#2e2b26'));
    // Bright calibrated pewter avoiding sRGB double-linearization crush!
    const texPewter = track(makeIllustratedPewter(707, '#c2bdb2'));
    const texDarkPewter = track(makeIllustratedPewter(808, '#aca69c'));

    matOlive = new THREE.MeshStandardMaterial({ color: '#ffffff', map: oliveSet.map, roughness: 0.84, metalness: 0.06 });
    matOliveDark = new THREE.MeshStandardMaterial({ color: '#ffffff', map: oliveDarkSet.map, roughness: 0.86, metalness: 0.06 });
    matOchre = new THREE.MeshStandardMaterial({ color: '#ffffff', map: ochreSet.map, roughness: 0.80, metalness: 0.08 });
    matHazardA = new THREE.MeshStandardMaterial({ color: '#ffffff', map: texHazA, roughness: 0.80, metalness: 0.05 });
    matHazardB = new THREE.MeshStandardMaterial({ color: '#ffffff', map: texHazB, roughness: 0.80, metalness: 0.05 });
    matSteel = new THREE.MeshStandardMaterial({ color: '#ccc7bc', map: texPewter, roughness: 0.62, metalness: 0.22 });
    matDarkSteel = new THREE.MeshStandardMaterial({ color: '#aba59a', map: texDarkPewter, roughness: 0.68, metalness: 0.20 });
    matChrome = new THREE.MeshStandardMaterial({ color: '#ddd9d0', map: texPewter, roughness: 0.36, metalness: 0.38 });
    matHose = new THREE.MeshStandardMaterial({ color: '#787268', map: texDarkPewter, roughness: 0.82, metalness: 0.10 });
    matShroud = new THREE.MeshStandardMaterial({ color: '#c8c3b8', map: shroudSet.map, roughness: 0.66, metalness: 0.22 });
    matShieldCenter = new THREE.MeshStandardMaterial({ color: '#ffffff', map: shieldSet.map, roughness: 0.84, metalness: 0.06 });
  }

  const visorTex = makeVisorTex(texList);
  const matVisor = new THREE.MeshStandardMaterial({
    color: '#ffce6b',
    map: visorTex,
    emissive: new THREE.Color('#f59a28'),
    emissiveIntensity: 1.45,
    roughness: 0.18,
    metalness: 0.05,
  });

  // Frosted muted ballistic steel-blue viewport glass (zero neon cyan!)
  const iceTex = makeIceBlueSlitTex(texList);
  const matIceSlit = new THREE.MeshStandardMaterial({
    color: '#9dbdc9',
    map: iceTex,
    emissive: new THREE.Color('#476e80'),
    emissiveIntensity: 0.24,
    roughness: 0.18,
    metalness: 0.20,
  });

  const matEmber = new THREE.MeshStandardMaterial({
    color: '#f2b15a',
    emissive: new THREE.Color('#e87c24'),
    emissiveIntensity: 1.15,
    roughness: 0.35,
    metalness: 0.05,
  });

  const matRecess = new THREE.MeshStandardMaterial({ color: '#38342e', roughness: 0.88, metalness: 0.12 });
  const matBrass = new THREE.MeshStandardMaterial({ color: '#bc9654', roughness: 0.46, metalness: realistic ? 0.78 : 0.28 });

  // --- Root & piston tracker ---
  const root = new THREE.Group();
  root.name = 'rampart_b_root';
  const { makeAnchor, createPiston, updatePistons } = createPistonTracker(
    root, matDarkSteel, matSteel, matChrome,
  );

  // ============================================================
  // PELVIS & LOWER HIPS (wide juggernaut base ~0.88m)
  // ============================================================
  const pelvis = new THREE.Group();
  pelvis.name = 'pelvis';
  pelvis.position.set(0, 0.88, 0);
  root.add(pelvis);

  // Solid unified hip core block
  addMesh(pelvis, makeBevelArmor(0.72, 0.24, 0.46, 0.90, 0.024), matDarkSteel, { y: 0.04 });
  // Unified ochre waist belt armor wrap
  addMesh(pelvis, makeBevelArmor(0.68, 0.11, 0.44, 0.94, 0.018), matOchre, { y: 0.13, z: 0.02 });
  // Sculpted olive front codpiece wedge
  addMesh(pelvis, makeBevelArmor(0.28, 0.32, 0.20, 0.76, 0.024), matOlive, { y: -0.02, z: 0.20, rx: 0.12 });
  addMesh(pelvis, makeBevelArmor(0.18, 0.12, 0.08, 0.82, 0.014), matOchre, { y: 0.09, z: 0.28, rx: -0.10 });
  // Angled side hip skirts & chunky hip drums
  for (const s of [-1, 1]) {
    addMesh(pelvis, makeBevelArmor(0.13, 0.28, 0.40, 0.84, 0.020), matOlive, {
      x: s * 0.41, y: 0.0, z: 0.01, rz: s * 0.28,
    });
    addMesh(pelvis, new THREE.CylinderGeometry(0.135, 0.135, 0.20, 16), matSteel, {
      x: s * 0.36, y: -0.02, z: 0, rz: Math.PI / 2,
    });
    addMesh(pelvis, new THREE.CylinderGeometry(0.082, 0.082, 0.23, 14), matDarkSteel, {
      x: s * 0.36, y: -0.02, z: 0, rz: Math.PI / 2,
    });
  }
  // Contoured rear pelvis armor
  addMesh(pelvis, makeBevelArmor(0.60, 0.26, 0.20, 0.84, 0.022), matOliveDark, { y: 0.02, z: -0.22, rx: -0.12 });
  addMesh(pelvis, makeBevelArmor(0.32, 0.10, 0.08, 0.86, 0.012), matSteel, { y: -0.02, z: -0.32 });

  // ============================================================
  // WAIST & TORSO (solid armored abdomen + ochre breastplate + horseshoe cowl)
  // ============================================================
  const waist = new THREE.Group();
  waist.name = 'waist';
  waist.position.set(0, 0.17, 0);
  pelvis.add(waist);

  // Thick armored mechanical waist core (eliminates spindly gap!)
  addMesh(waist, makeBevelArmor(0.56, 0.24, 0.40, 0.90, 0.020), matDarkSteel, { y: 0.10, z: 0 });
  // Stacked armored abdominal rib plates (front + back)
  for (let i = 0; i < 3; i++) {
    addMesh(waist, makeBevelArmor(0.34 + i * 0.04, 0.065, 0.12, 0.88, 0.012), i === 1 ? matOchre : matSteel, {
      y: 0.03 + i * 0.072, z: 0.18 + i * 0.01, rx: -0.08,
    });
    addMesh(waist, makeBevelArmor(0.38, 0.06, 0.10, 0.90, 0.010), matDarkSteel, {
      y: 0.03 + i * 0.072, z: -0.18,
    });
  }
  // Waist->Torso hydraulic stabilizer pistons
  const wAnchAR = makeAnchor(pelvis, -0.29, 0.11, 0.06, 0.034);
  const wAnchAL = makeAnchor(pelvis, 0.29, 0.11, 0.06, 0.034);
  const wAnchABackR = makeAnchor(pelvis, -0.24, 0.11, -0.19, 0.032);
  const wAnchABackL = makeAnchor(pelvis, 0.24, 0.11, -0.19, 0.032);

  const torso = new THREE.Group();
  torso.name = 'torso';
  torso.position.set(0, 0.22, 0.02);
  waist.add(torso);

  const wAnchBR = makeAnchor(torso, -0.35, 0.08, 0.08, 0.034);
  const wAnchBL = makeAnchor(torso, 0.35, 0.08, 0.08, 0.034);
  const wAnchBBackR = makeAnchor(torso, -0.28, 0.06, -0.22, 0.032);
  const wAnchBBackL = makeAnchor(torso, 0.28, 0.06, -0.22, 0.032);
  createPiston(wAnchAR, wAnchBR, 0.048, 0.028);
  createPiston(wAnchAL, wAnchBL, 0.048, 0.028);
  createPiston(wAnchABackR, wAnchBBackR, 0.044, 0.026);
  createPiston(wAnchABackL, wAnchBBackL, 0.044, 0.026);

  // Broad rounded-beveled armored torso hull
  addMesh(torso, makeBevelArmor(0.96, 0.56, 0.62, 0.92, 0.036), matOliveDark, { y: 0.25, z: -0.02 });
  // Broad iconic OCHRE-STEEL main upper breastplate (canonical hero palette!)
  addMesh(torso, makeBevelArmor(0.84, 0.32, 0.24, 0.90, 0.032), matOchre, { y: 0.35, z: 0.26, rx: 0.22 });
  // Lower central chamfered olive-drab sternum armor plate meeting the ochre chest cleanly
  addMesh(torso, makeBevelArmor(0.56, 0.28, 0.20, 0.80, 0.028), matOlive, { y: 0.14, z: 0.31, rx: 0.14 });
  // Subtle lower ochre rib trim flanges angling into torso sides
  for (const s of [-1, 1]) {
    addMesh(torso, makeBevelArmor(0.24, 0.26, 0.28, 0.82, 0.024), matOlive, {
      x: s * 0.36, y: 0.18, z: 0.22, ry: s * -0.45,
    });
    // Heavy beveled steel collar socket + armored braided hose emerging DIRECTLY out of socket center!
    addMesh(torso, new THREE.CylinderGeometry(0.072, 0.082, 0.09, 16), matSteel, {
      x: s * 0.29, y: 0.16, z: 0.34, rx: Math.PI / 2, ry: s * 0.22,
    });
    addMesh(torso, new THREE.CylinderGeometry(0.046, 0.046, 0.105, 14), matDarkSteel, {
      x: s * 0.29, y: 0.16, z: 0.34, rx: Math.PI / 2, ry: s * 0.22,
    });
    addTube(torso, [
      [s * 0.29, 0.16, 0.36],
      [s * 0.40, 0.14, 0.34],
      [s * 0.48, 0.11, 0.22],
      [s * 0.48, 0.10, -0.02],
      [s * 0.38, 0.13, -0.25],
    ], 0.036, matHose, 22, 10);
    // Corner rivets on ochre breastplate
    for (const ry of [0.29, 0.42]) {
      addMesh(torso, new THREE.CylinderGeometry(0.020, 0.020, 0.03, 8), matSteel, {
        x: s * 0.30, y: ry, z: 0.36, rx: Math.PI / 2 + 0.22,
      });
    }
  }

  // --- Sculpted Faceted Hexagonal Bunker Chest Cowl / Gorget Collar ---
  // Tight lower chamfered armored collar letting twin perforated stacks rise proud!
  addMesh(torso, makeBunkerCowlGeo(0.36, 0.026), matOlive, { y: 0.44, z: 0.03, rx: 0.10 });
  addMesh(torso, makeBevelArmor(0.62, 0.28, 0.22, 0.72, 0.028), matOlive, { y: 0.60, z: -0.12, rx: 0.16 });
  addMesh(torso, makeBevelArmor(0.38, 0.032, 0.18, 0.84, 0.010), matOliveDark, { y: 0.76, z: -0.02, rx: 0.10 });
  for (const s of [-1, 1]) {
    addMesh(torso, new THREE.CylinderGeometry(0.030, 0.030, 0.036, 10), matSteel, {
      x: s * 0.26, y: 0.74, z: 0.03, rz: s * 0.48,
    });
  }
  addMesh(torso, makeBevelArmor(0.46, 0.20, 0.16, 0.80, 0.014), matRecess, { y: 0.54, z: -0.04 });

  // ============================================================
  // HEAD (rounded domed helmet + continuous fierce amber V-visor slit)
  // ============================================================
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.60, 0.12);
  torso.add(head);

  // Armored neck ring
  addMesh(head, new THREE.CylinderGeometry(0.16, 0.19, 0.10, 14), matDarkSteel, { y: -0.10 });
  // Smooth domed armored helmet
  const domeGeo = new THREE.SphereGeometry(0.195, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.76);
  domeGeo.scale(1.02, 0.96, 1.12);
  addMesh(head, domeGeo, matOlive, { y: 0.03, z: -0.01 });
  // Low flush chamfered center crest seam (no protruding top knob!)
  addMesh(head, makeBevelArmor(0.075, 0.045, 0.26, 0.72, 0.010), matOliveDark, { y: 0.195, z: 0.01, rx: 0.10 });
  // Ear sensor pods
  for (const s of [-1, 1]) {
    addMesh(head, new THREE.CylinderGeometry(0.068, 0.068, 0.06, 14), matSteel, {
      x: s * 0.195, y: 0.01, z: 0.01, rz: Math.PI / 2,
    });
  }
  // Curved dark visor recess band
  addMesh(head, new THREE.CylinderGeometry(0.188, 0.182, 0.072, 18, 1, false, -0.78, 1.56), matRecess, {
    y: 0.028, z: 0.035, rx: 0.08,
  });
  // Fierce V-angled glowing amber visor slit hugging brow curve!
  for (const s of [-1, 1]) {
    addMesh(head, new THREE.BoxGeometry(0.118, 0.028, 0.045), matVisor, {
      x: s * 0.054, y: 0.028, z: 0.198, ry: s * -0.24, rz: s * 0.14,
    });
  }
  // Angled fierce brow ridge over visor
  addMesh(head, new THREE.CylinderGeometry(0.200, 0.194, 0.050, 18, 1, false, -0.74, 1.48), matOlive, {
    y: 0.072, z: 0.036, rx: 0.18,
  });
  // Rounded chin respirator block + ochre cheek plates
  addMesh(head, new THREE.CylinderGeometry(0.135, 0.115, 0.12, 12), matOliveDark, { y: -0.055, z: 0.10, rx: 0.12 });
  for (const s of [-1, 1]) {
    addMesh(head, makeBevelArmor(0.065, 0.08, 0.12, 0.80, 0.014), matOchre, {
      x: s * 0.125, y: -0.035, z: 0.11, ry: s * -0.40, rz: s * 0.15,
    });
  }
  // Respirator chin grille slits
  addMesh(head, new THREE.BoxGeometry(0.115, 0.052, 0.04), matRecess, { y: -0.068, z: 0.195, rx: -0.08 });
  for (const gx of [-0.030, 0, 0.030]) {
    addMesh(head, new THREE.BoxGeometry(0.013, 0.054, 0.046), matSteel, { x: gx, y: -0.068, z: 0.198, rx: -0.08 });
  }

  // ============================================================
  // COMPACT DORSAL BACKPACK & CANTED TWIN EXHAUST STACKS
  // ============================================================
  const backpack = new THREE.Group();
  backpack.name = 'backpack';
  backpack.position.set(0, 0.28, -0.28);
  torso.add(backpack);

  // Compact chamfered dorsal power unit tucked tightly against upper back (lets cowl shine!)
  addMesh(backpack, makeBevelArmor(0.72, 0.50, 0.28, 0.82, 0.032), matOlive, { y: 0.02, z: -0.05 });
  // Recessed cooling louver bay
  addMesh(backpack, new THREE.BoxGeometry(0.40, 0.34, 0.08), matRecess, { y: 0.03, z: -0.17 });
  for (let i = 0; i < 5; i++) {
    addMesh(backpack, new THREE.BoxGeometry(0.36, 0.028, 0.075), matSteel, {
      y: -0.09 + i * 0.058, z: -0.185, rx: 0.35,
    });
  }
  for (const s of [-1, 1]) {
    addMesh(backpack, makeBevelArmor(0.052, 0.38, 0.07, 0.88, 0.010), matOchre, { x: s * 0.215, y: 0.03, z: -0.18 });
    // Lower compact cylindrical coolant drums
    addMesh(backpack, new THREE.CylinderGeometry(0.074, 0.074, 0.22, 14), matSteel, {
      x: s * 0.22, y: -0.19, z: -0.13, rz: Math.PI / 2,
    });
    addMesh(backpack, new THREE.CylinderGeometry(0.082, 0.082, 0.035, 14), matDarkSteel, {
      x: s * 0.16, y: -0.19, z: -0.13, rz: Math.PI / 2,
    });
    addMesh(backpack, new THREE.CylinderGeometry(0.082, 0.082, 0.035, 14), matDarkSteel, {
      x: s * 0.28, y: -0.19, z: -0.13, rz: Math.PI / 2,
    });
    // Exhaust collar flange canted backward & outward
    addMesh(backpack, new THREE.CylinderGeometry(0.140, 0.160, 0.09, 16), matDarkSteel, {
      x: s * 0.28, y: 0.25, z: -0.02, rx: -0.28, rz: s * -0.26,
    });
  }
  // Subtle slim hoist handle loop
  addTube(backpack, [
    [-0.12, 0.26, -0.06],
    [-0.12, 0.34, -0.08],
    [0.12, 0.34, -0.08],
    [0.12, 0.26, -0.06],
  ], 0.018, matSteel, 14, 8);
  addMesh(backpack, new THREE.BoxGeometry(0.16, 0.04, 0.03), matEmber, { y: -0.19, z: -0.20 });

  const buildExhaustStack = (side: -1 | 1): THREE.Group => {
    const stack = new THREE.Group();
    stack.name = side < 0 ? 'stackR' : 'stackL';
    stack.position.set(side * 0.28, 0.26, -0.02);
    // Canted ~16 deg BACKWARD (-0.28 rx) and ~15 deg OUTWARD (±0.26 rz)!
    stack.rotation.set(-0.28, 0, side * -0.26);
    backpack.add(stack);

    // Slightly taller exhaust stack standing clearly proud above lower cowl!
    addMesh(stack, new THREE.CylinderGeometry(0.115, 0.128, 0.22, 16), matDarkSteel, { y: 0.09 });
    for (const fy of [0.07, 0.13, 0.19]) {
      addMesh(stack, new THREE.CylinderGeometry(0.136, 0.136, 0.022, 16), matSteel, { y: fy });
    }
    addMesh(stack, new THREE.CylinderGeometry(0.130, 0.130, 0.32, 20), matShroud, { y: 0.35 });
    addMesh(stack, new THREE.TorusGeometry(0.114, 0.022, 10, 20), matSteel, { y: 0.51, rx: Math.PI / 2 });
    addMesh(stack, new THREE.CylinderGeometry(0.094, 0.094, 0.08, 16), matRecess, { y: 0.48 });
    addMesh(stack, new THREE.CylinderGeometry(0.072, 0.072, 0.02, 16), matEmber, { y: 0.475 });
    return stack;
  };
  const stackR = buildExhaustStack(-1);
  const stackL = buildExhaustStack(1);

  // ============================================================
  // RIGHT ARM (-X) — PILE-BUNKER BREACH RAM + HYDRAULIC PISTON
  // ============================================================
  const shoulderR = new THREE.Group();
  shoulderR.name = 'shoulderR';
  shoulderR.position.set(-0.52, 0.38, 0.02);
  torso.add(shoulderR);

  // Shoulder actuator drum tucked neatly inside pauldron arch
  addMesh(shoulderR, new THREE.CylinderGeometry(0.155, 0.155, 0.22, 16), matSteel, { rz: Math.PI / 2 });
  addMesh(shoulderR, new THREE.CylinderGeometry(0.10, 0.10, 0.25, 14), matDarkSteel, { rz: Math.PI / 2 });

  // Sculpted concentric curved C-arch domed pauldron wrapping smoothly over right shoulder (-X outer)!
  const pauldronR = new THREE.Group();
  pauldronR.position.set(-0.04, -0.02, 0.0);
  shoulderR.add(pauldronR);
  // Deep thick concentric curved shoulder dome hugging drum tightly (zero daylight gap!)
  addMesh(pauldronR, makeConcentricArcGeo(0.13, 0.30, 0.50, Math.PI * 0.06, Math.PI * 1.12, 18, 0.024), matOlive);
  addMesh(pauldronR, makeConcentricArcGeo(0.296, 0.320, 0.36, Math.PI * 0.44, Math.PI * 0.84, 12, 0.008), matHazardA);
  addMesh(pauldronR, makeConcentricArcGeo(0.286, 0.322, 0.52, Math.PI * 0.86, Math.PI * 1.10, 8, 0.010), matOchre);
  addMesh(pauldronR, makeConcentricArcGeo(0.16, 0.308, 0.52, Math.PI * 0.04, Math.PI * 0.26, 6, 0.012), matOliveDark);
  // Side armor cheek caps omitted so clean beveled extruded arch faces show cleanly!

  const upperArmR = new THREE.Group();
  upperArmR.name = 'upperArmR';
  upperArmR.position.set(-0.14, -0.10, 0);
  shoulderR.add(upperArmR);

  addMesh(upperArmR, new THREE.CylinderGeometry(0.112, 0.102, 0.36, 14), matDarkSteel, { y: -0.16 });
  addMesh(upperArmR, makeBevelArmor(0.24, 0.22, 0.24, 0.88, 0.022), matOlive, { x: -0.02, y: -0.13 });
  addMesh(upperArmR, new THREE.CylinderGeometry(0.112, 0.112, 0.22, 16), matSteel, { y: -0.34, rz: Math.PI / 2 });
  addMesh(upperArmR, new THREE.CylinderGeometry(0.068, 0.068, 0.25, 12), matDarkSteel, { y: -0.34, rz: Math.PI / 2 });

  const forearmR = new THREE.Group();
  forearmR.name = 'forearmR';
  forearmR.position.set(0, -0.34, 0.02);
  upperArmR.add(forearmR);

  // Weathered muted ochre-steel armored forearm gauntlet
  addMesh(forearmR, makeBevelArmor(0.25, 0.32, 0.27, 0.86, 0.024), matOchre, { y: -0.17, z: 0.02 });
  addMesh(forearmR, new THREE.BoxGeometry(0.27, 0.055, 0.29), matDarkSteel, { y: -0.05, z: 0.02 });
  addMesh(forearmR, new THREE.BoxGeometry(0.27, 0.052, 0.29), matSteel, { y: -0.28, z: 0.02 });
  // Armored fist gripping top D-handle of pile-bunker
  addMesh(forearmR, makeBevelArmor(0.17, 0.14, 0.19, 0.88, 0.018), matDarkSteel, { y: -0.38, z: 0.04 });
  for (let i = 0; i < 4; i++) {
    addMesh(forearmR, new THREE.BoxGeometry(0.034, 0.058, 0.068), matSteel, {
      x: -0.055 + i * 0.037, y: -0.40, z: 0.135, rx: 0.35,
    });
  }

  // --- Heavy Pneumatic Pile-Bunker Breach Ram (local +Z = forward barrel!) ---
  const bunkerR = new THREE.Group();
  bunkerR.name = 'bunkerR';
  bunkerR.position.set(-0.02, -0.42, 0.08);
  forearmR.add(bunkerR);

  // Canonical top tubular D-handle / knuckle guard gripped by fist
  addTube(bunkerR, [
    [0, -0.01, -0.22],
    [0, 0.12, -0.19],
    [0, 0.12, 0.05],
    [0, -0.01, 0.09],
  ], 0.026, matSteel, 14, 8);
  // Compact sculpted breech receiver housing (clean readable pewter + olive)
  addMesh(bunkerR, makeBevelArmor(0.24, 0.22, 0.38, 0.88, 0.024), matSteel, { y: -0.09, z: -0.08 });
  addMesh(bunkerR, makeBevelArmor(0.26, 0.14, 0.22, 0.88, 0.018), matOlive, { y: -0.05, z: -0.04 });
  // Brass/ochre pressure valve collar & rear pressure end cap
  addMesh(bunkerR, new THREE.CylinderGeometry(0.098, 0.108, 0.09, 14), matBrass, { y: -0.09, z: -0.29, rx: Math.PI / 2 });
  addMesh(bunkerR, new THREE.CylinderGeometry(0.074, 0.074, 0.07, 12), matDarkSteel, { y: -0.09, z: -0.34, rx: Math.PI / 2 });
  // Clean self-contained braided hydraulic loop tucked right behind receiver into breech manifold (zero antenna poke!)
  addTube(bunkerR, [
    [-0.08, -0.09, -0.32],
    [-0.18, -0.02, -0.36],
    [-0.18, 0.06, -0.22],
    [-0.12, 0.04, -0.08],
  ], 0.026, matHose, 16, 9);

  // Mid collar flange & forward muzzle guide ring
  addMesh(bunkerR, new THREE.CylinderGeometry(0.140, 0.140, 0.08, 18), matSteel, { y: -0.09, z: 0.12, rx: Math.PI / 2 });
  addMesh(bunkerR, new THREE.CylinderGeometry(0.148, 0.148, 0.07, 18), matDarkSteel, { y: -0.09, z: 0.44, rx: Math.PI / 2 });

  // 4 parallel pneumatic guide rods
  for (const [rx, ry] of [[-0.102, -0.09], [0.102, -0.09], [0, 0.014], [0, -0.194]]) {
    addMesh(bunkerR, new THREE.CylinderGeometry(0.018, 0.018, 0.40, 10), matChrome, {
      x: rx, y: ry, z: 0.27, rx: Math.PI / 2,
    });
  }
  // Outer hydraulic recoil piston cylinder
  addMesh(bunkerR, new THREE.CylinderGeometry(0.044, 0.044, 0.32, 12), matSteel, {
    x: -0.148, y: -0.05, z: 0.03, rx: Math.PI / 2,
  });
  addMesh(bunkerR, new THREE.CylinderGeometry(0.028, 0.028, 0.26, 10), matChrome, {
    x: -0.148, y: -0.05, z: 0.28, rx: Math.PI / 2,
  });

  // Dynamic tracked hydraulic stabilizer piston (forearm -> breech)
  const ramAnchA = makeAnchor(forearmR, -0.11, -0.14, -0.06, 0.026);
  const ramAnchB = makeAnchor(bunkerR, -0.11, -0.04, -0.20, 0.026);
  createPiston(ramAnchA, ramAnchB, 0.032, 0.019);

  // Heavy telescoping impact ram shaft + solid machined steel breach hammer head!
  const ramHead = new THREE.Group();
  ramHead.name = 'ramHead';
  ramHead.position.set(0, -0.09, 0.46);
  bunkerR.add(ramHead);

  addMesh(ramHead, new THREE.CylinderGeometry(0.070, 0.070, 0.54, 16), matChrome, { z: -0.25, rx: Math.PI / 2 });
  // Massive stepped cylindrical breach hammer head
  addMesh(ramHead, new THREE.CylinderGeometry(0.142, 0.138, 0.21, 20), matSteel, { z: 0.10, rx: Math.PI / 2 });
  // Solid machined steel beveled face cap (NO bright white circle!)
  addMesh(ramHead, new THREE.TorusGeometry(0.122, 0.020, 10, 20), matSteel, { z: 0.202 });
  addMesh(ramHead, new THREE.CylinderGeometry(0.112, 0.112, 0.028, 18), matDarkSteel, { z: 0.202, rx: Math.PI / 2 });
  addMesh(ramHead, new THREE.CylinderGeometry(0.060, 0.068, 0.022, 14), matSteel, { z: 0.208, rx: Math.PI / 2 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    addMesh(ramHead, new THREE.CylinderGeometry(0.014, 0.014, 0.032, 8), matDarkSteel, {
      x: Math.cos(a) * 0.142, y: Math.sin(a) * 0.142, z: 0.06, rz: a + Math.PI / 2,
    });
  }

  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';
  muzzle.position.set(0, 0, 0.24);
  ramHead.add(muzzle);

  // ============================================================
  // LEFT ARM (+X) — TOWERING BEVELED BALLISTIC BLAST SHIELD
  // ZERO clipping: shield sits cleanly OUTSIDE forearm & fist!
  // ============================================================
  const shoulderL = new THREE.Group();
  shoulderL.name = 'shoulderL';
  shoulderL.position.set(0.52, 0.38, 0.02);
  torso.add(shoulderL);

  addMesh(shoulderL, new THREE.CylinderGeometry(0.155, 0.155, 0.22, 16), matSteel, { rz: Math.PI / 2 });
  addMesh(shoulderL, new THREE.CylinderGeometry(0.10, 0.10, 0.25, 14), matDarkSteel, { rz: Math.PI / 2 });

  // Matching sculpted concentric curved C-arch domed pauldron (mirrored cleanly to +X outer!)
  const pauldronL = new THREE.Group();
  pauldronL.position.set(0.04, -0.02, 0.0);
  pauldronL.scale.x = -1;
  shoulderL.add(pauldronL);
  addMesh(pauldronL, makeConcentricArcGeo(0.13, 0.30, 0.50, Math.PI * 0.06, Math.PI * 1.12, 18, 0.024), matOlive);
  addMesh(pauldronL, makeConcentricArcGeo(0.296, 0.320, 0.36, Math.PI * 0.44, Math.PI * 0.84, 12, 0.008), matHazardB);
  addMesh(pauldronL, makeConcentricArcGeo(0.286, 0.322, 0.52, Math.PI * 0.86, Math.PI * 1.10, 8, 0.010), matOchre);
  addMesh(pauldronL, makeConcentricArcGeo(0.16, 0.308, 0.52, Math.PI * 0.04, Math.PI * 0.26, 6, 0.012), matOliveDark);

  const upperArmL = new THREE.Group();
  upperArmL.name = 'upperArmL';
  upperArmL.position.set(0.14, -0.10, 0);
  shoulderL.add(upperArmL);

  addMesh(upperArmL, new THREE.CylinderGeometry(0.112, 0.102, 0.36, 14), matDarkSteel, { y: -0.16 });
  addMesh(upperArmL, makeBevelArmor(0.24, 0.22, 0.24, 0.88, 0.022), matOlive, { x: 0.02, y: -0.13 });
  addMesh(upperArmL, new THREE.CylinderGeometry(0.112, 0.112, 0.22, 16), matSteel, { y: -0.34, rz: Math.PI / 2 });
  addMesh(upperArmL, new THREE.CylinderGeometry(0.068, 0.068, 0.25, 12), matDarkSteel, { y: -0.34, rz: Math.PI / 2 });

  const forearmL = new THREE.Group();
  forearmL.name = 'forearmL';
  forearmL.position.set(0, -0.34, 0.02);
  upperArmL.add(forearmL);

  addMesh(forearmL, makeBevelArmor(0.25, 0.32, 0.27, 0.86, 0.024), matOlive, { y: -0.17, z: 0.02 });
  addMesh(forearmL, new THREE.BoxGeometry(0.27, 0.055, 0.29), matDarkSteel, { y: -0.05, z: 0.02 });
  addMesh(forearmL, makeBevelArmor(0.23, 0.11, 0.25, 0.88, 0.016), matOchre, { y: -0.26, z: 0.02 });
  addMesh(forearmL, makeBevelArmor(0.17, 0.14, 0.19, 0.88, 0.018), matDarkSteel, { y: -0.38, z: 0.03 });

  // --- Towering Beveled Ballistic Blast Shield ---
  // Offset generously forward/outward so fist & forearm ALWAYS remain strictly behind (-Z) the shield plate!
  const shieldL = new THREE.Group();
  shieldL.name = 'shieldL';
  shieldL.position.set(0.32, -0.20, 0.18);
  forearmL.add(shieldL);

  const SH_H = 1.62;
  const SH_W = 0.72;
  // Thick outer pewter chamfered frame slab (readable mid-tone, NEVER black crushed!)
  const frameGeo = makeShieldSlabGeo(0.56, SH_W, 0.56, SH_H, 0.11, 0.034);
  addMesh(shieldL, frameGeo, matDarkSteel, { z: 0 });
  // Bolted olive-drab front armor slab
  const faceGeo = makeShieldSlabGeo(0.46, SH_W - 0.14, 0.46, SH_H - 0.14, 0.070, 0.026);
  addMesh(shieldL, faceGeo, matShieldCenter, { z: 0.045 });
  // Top & bottom riveted steel bumper caps
  addMesh(shieldL, makeBevelArmor(0.44, 0.10, 0.13, 0.88, 0.018), matSteel, { y: SH_H * 0.5 - 0.05, z: 0.02 });
  addMesh(shieldL, makeBevelArmor(0.44, 0.10, 0.13, 0.88, 0.018), matSteel, { y: -SH_H * 0.5 + 0.05, z: 0.02 });

  // Flush angled hazard-chevron bevel flanks (thin flush armor plates integrated into chamfered edges!)
  for (const s of [-1, 1]) {
    addMesh(shieldL, makeBevelArmor(0.14, 1.06, 0.11, 0.94, 0.018), matDarkSteel, {
      x: s * (SH_W * 0.5 - 0.015), y: 0.02, z: -0.01, ry: s * -0.26,
    });
    // Flush low-profile chamfer hazard decal strip sitting tightly along outer bevel edge!
    addMesh(shieldL, new THREE.BoxGeometry(0.115, 0.46, 0.018), s < 0 ? matHazardA : matHazardB, {
      x: s * (SH_W * 0.5 - 0.068), y: -0.14, z: 0.072, ry: s * -0.28,
    });
    // Corner clamp bumper lugs
    for (const ly of [-0.50, 0.48]) {
      addMesh(shieldL, new THREE.BoxGeometry(0.068, 0.088, 0.115), matSteel, {
        x: s * (SH_W * 0.5 - 0.015), y: ly, z: 0.015, ry: s * -0.24,
      });
    }
  }

  // Frosted pale ICE-BLUE armored ballistic view-slit (visible from BOTH front and rear!)
  const slitY = 0.44;
  // Front bolted bezel frame
  addMesh(shieldL, makeBevelArmor(0.46, 0.24, 0.085, 0.96, 0.020), matSteel, { y: slitY, z: 0.075 });
  addMesh(shieldL, new THREE.BoxGeometry(0.35, 0.13, 0.036), matRecess, { y: slitY, z: 0.105 });
  addMesh(shieldL, new THREE.BoxGeometry(0.33, 0.11, 0.026), matIceSlit, { y: slitY, z: 0.113, isCrystal: true });
  for (const bx of [-0.185, 0.185]) {
    for (const by of [-0.080, 0.080]) {
      addMesh(shieldL, new THREE.CylinderGeometry(0.015, 0.015, 0.03, 8), matDarkSteel, {
        x: bx, y: slitY + by, z: 0.118, rx: Math.PI / 2,
      });
    }
  }

  // Rich REAR shield face (H-frame structural ribs + rear viewport frame + clamp cradle!)
  for (const sx of [-0.19, 0.19]) {
    addMesh(shieldL, makeBevelArmor(0.068, 1.32, 0.065, 0.94, 0.012), matSteel, { x: sx, y: 0, z: -0.072 });
  }
  for (const ry of [-0.46, -0.02, 0.28]) {
    addMesh(shieldL, makeBevelArmor(0.48, 0.068, 0.060, 0.94, 0.012), matSteel, { y: ry, z: -0.070 });
  }
  // Rear olive inner liner plate adding color contrast against steel ribs!
  addMesh(shieldL, makeShieldSlabGeo(0.42, 0.56, 0.42, 1.40, 0.028, 0.012), matOliveDark, { z: -0.056 });
  // Rear armored viewport bezel + translucent ice-blue inner glass!
  addMesh(shieldL, makeBevelArmor(0.44, 0.22, 0.065, 0.96, 0.016), matSteel, { y: slitY, z: -0.078 });
  addMesh(shieldL, new THREE.BoxGeometry(0.32, 0.105, 0.026), matIceSlit, { y: slitY, z: -0.105, isCrystal: true });
  // Forearm clamp cradle & grip handle lowered cleanly onto left fist!
  addMesh(shieldL, makeBevelArmor(0.20, 0.24, 0.10, 0.90, 0.016), matSteel, { x: -0.12, y: -0.14, z: -0.115 });
  addTube(shieldL, [
    [-0.18, -0.32, -0.10],
    [-0.18, -0.32, -0.22],
    [-0.18, 0.02, -0.22],
    [-0.18, 0.02, -0.10],
  ], 0.024, matSteel, 14, 8);
  // Subtle lower rear spare canister / counterweight box
  addMesh(shieldL, makeBevelArmor(0.30, 0.24, 0.08, 0.88, 0.016), matOlive, { y: -0.44, z: -0.092 });

  // ============================================================
  // ULTRA-THICK HYDRAULIC LEGS & WIDE ANCHOR FEET
  // Hip world Y = 0.85, knee = -0.40, foot = -0.78, sole = 0.09
  // ============================================================
  const buildLeg = (side: -1 | 1) => {
    const thigh = new THREE.Group();
    thigh.name = side < 0 ? 'thighR' : 'thighL';
    thigh.position.set(side * 0.40, -0.02, 0);
    pelvis.add(thigh);

    // Massive beveled olive-drab thigh armor wrapping heavy inner cylinder
    addMesh(thigh, new THREE.CylinderGeometry(0.14, 0.13, 0.42, 14), matDarkSteel, { y: -0.20 });
    addMesh(thigh, makeBevelArmor(0.32, 0.36, 0.33, 0.88, 0.028), matOlive, { x: side * 0.02, y: -0.19, z: 0.02 });
    addMesh(thigh, new THREE.CylinderGeometry(0.046, 0.046, 0.32, 10), matSteel, { x: -side * 0.10, y: -0.18, z: 0.09 });
    addMesh(thigh, new THREE.CylinderGeometry(0.028, 0.028, 0.26, 8), matChrome, { x: -side * 0.10, y: -0.28, z: 0.09 });
    addMesh(thigh, new THREE.CylinderGeometry(0.072, 0.072, 0.06, 12), matSteel, { x: side * 0.18, y: -0.15, z: 0, rz: Math.PI / 2 });

    const shin = new THREE.Group();
    shin.name = side < 0 ? 'shinR' : 'shinL';
    shin.position.set(0, -0.40, 0.03);
    thigh.add(shin);

    // Knee clevis cheek brackets seating the drum flush (no floating disc!)
    addMesh(shin, new THREE.CylinderGeometry(0.122, 0.122, 0.26, 16), matSteel, { y: 0, rz: Math.PI / 2 });
    addMesh(shin, new THREE.CylinderGeometry(0.074, 0.074, 0.29, 12), matDarkSteel, { y: 0, rz: Math.PI / 2 });

    // Iconic boxy beveled YELLOW-BLACK HAZARD CHEVRON KNEE PAD
    addMesh(shin, makeBevelArmor(0.27, 0.25, 0.13, 0.86, 0.022), matOliveDark, { y: 0.03, z: 0.13, rx: -0.06 });
    addMesh(shin, makeBevelArmor(0.22, 0.19, 0.048, 0.88, 0.012), side < 0 ? matHazardA : matHazardB, {
      y: 0.03, z: 0.188, rx: -0.06,
    });
    // Contoured flush ochre knee cheek hinge plate (no protruding cube!)
    addMesh(shin, makeBevelArmor(0.055, 0.18, 0.22, 0.80, 0.014), matOchre, {
      x: side * 0.145, y: 0.01, z: 0.02,
    });

    // Ultra-thick lower shin / contoured armored greave boot
    addMesh(shin, new THREE.CylinderGeometry(0.135, 0.150, 0.36, 14), matDarkSteel, { y: -0.20, z: -0.02 });
    addMesh(shin, makeBevelArmor(0.34, 0.34, 0.32, 0.78, 0.028), matOlive, { x: side * 0.01, y: -0.22, z: 0.03, rx: -0.08 });
    // Flush wrap-around muted ochre-steel lower ankle cuff greave (zero floating orange bricks!)
    addMesh(shin, makeBevelArmor(0.36, 0.19, 0.34, 0.84, 0.024), matOchre, {
      y: -0.29, z: 0.035, rx: 0.04,
    });
    // Rear knee-pit armored bellows guard closing daylight gap cleanly!
    addMesh(shin, new THREE.CylinderGeometry(0.112, 0.112, 0.22, 12), matDarkSteel, { y: -0.02, z: -0.06, rz: Math.PI / 2 });
    // Rear calf armored shield plate
    addMesh(shin, makeBevelArmor(0.28, 0.26, 0.14, 0.84, 0.020), matOliveDark, { y: -0.18, z: -0.14, rx: 0.10 });

    const foot = new THREE.Group();
    foot.name = side < 0 ? 'footR' : 'footL';
    foot.position.set(0, -0.38, -0.02);
    shin.add(foot);

    addMesh(foot, new THREE.CylinderGeometry(0.095, 0.095, 0.28, 14), matSteel, { y: 0.01, rz: Math.PI / 2 });
    addMesh(foot, makeBevelArmor(0.36, 0.12, 0.44, 0.86, 0.020), matDarkSteel, { y: -0.030, z: 0.04 });
    for (const tx of [-0.10, 0.10]) {
      addMesh(foot, makeBevelArmor(0.16, 0.10, 0.22, 0.78, 0.016), matSteel, { x: tx, y: -0.040, z: 0.22, rx: 0.10 });
      addMesh(foot, new THREE.BoxGeometry(0.16, 0.042, 0.26), matDarkSteel, { x: tx, y: -0.069, z: 0.18 });
    }
    addMesh(foot, makeBevelArmor(0.18, 0.09, 0.18, 0.84, 0.014), matOchre, { y: -0.005, z: 0.14, rx: 0.18 });
    addMesh(foot, makeBevelArmor(0.30, 0.10, 0.18, 0.84, 0.014), matSteel, { y: -0.040, z: -0.17 });
    addMesh(foot, new THREE.BoxGeometry(0.32, 0.042, 0.18), matDarkSteel, { y: -0.069, z: -0.17 });

    const aAnkleTop = makeAnchor(shin, 0, -0.08, -0.17, 0.030);
    const aAnkleBot = makeAnchor(foot, 0, 0.01, -0.22, 0.030);
    createPiston(aAnkleTop, aAnkleBot, 0.038, 0.022);

    return { thigh, shin, foot };
  };
  const legR = buildLeg(-1);
  const legL = buildLeg(1);

  // ============================================================
  // ATTACHMENTS
  // ============================================================
  const carry = new THREE.Object3D();
  carry.name = 'carry';
  carry.position.set(0, 0.24, -0.40);
  torso.add(carry);

  const selection_ring = new THREE.Object3D();
  selection_ring.name = 'selection_ring';
  selection_ring.position.set(0, 0.03, 0);
  root.add(selection_ring);

  // ============================================================
  // STATIC POSE PRESETS (verified world-space barrel & shield angles!)
  // Remember: +rx pitches local +Z DOWNWARD, -rx pitches local +Z UPWARD!
  // ============================================================
  const setPose = (poseName: string) => {
    root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    pelvis.position.set(0, 0.86, 0);
    pelvis.rotation.set(0, 0, 0);
    waist.rotation.set(0, 0, 0);
    torso.rotation.set(0, 0, 0);
    head.rotation.set(0, 0, 0);
    backpack.rotation.set(0, 0, 0);
    stackR.rotation.set(-0.28, 0, 0.26);
    stackL.rotation.set(-0.28, 0, -0.26);
    ramHead.position.set(0, -0.09, 0.46);

    // Wide heroic A-stance: thighs splayed ~12 deg outward, feet flat and turned out ~12 deg!
    legR.thigh.rotation.set(-0.14, 0.18, -0.21);
    legR.shin.rotation.set(0.28, 0, 0);
    legR.foot.rotation.set(-0.14, 0, 0.21);

    legL.thigh.rotation.set(-0.14, -0.18, 0.21);
    legL.shin.rotation.set(0.28, 0, 0);
    legL.foot.rotation.set(-0.14, 0, -0.21);

    if (poseName === 'turnaround' || poseName === 'idle') {
      waist.rotation.set(0.05, 0, 0);
      head.rotation.set(0.03, 0, 0);

      // Right arm: pile-bunker slung LOW FORWARD-DOWN (~32 deg below horizontal, canonical hero pose!)
      shoulderR.rotation.set(0, 0.08, -0.14);
      upperArmR.rotation.set(0.06, 0.14, -0.18);
      forearmR.rotation.set(-0.56, -0.08, -0.04);
      // Parent X sum ≈ -0.45 rad; add +1.00 => world pitch ≈ +0.55 rad (~31 deg DOWNWARD forward!)
      bunkerR.rotation.set(1.00, -0.16, 0.06);

      // Left arm: towering blast shield held clearly OUT & FORWARD, ZERO clipping!
      shoulderL.rotation.set(0, -0.08, 0.14);
      upperArmL.rotation.set(-0.08, -0.08, 0.20);
      forearmL.rotation.set(-0.68, 0.14, 0.04);
      // Parent X sum ≈ -0.71; add +0.71 => shield stands UPRIGHT facing forward!
      shieldL.rotation.set(0.71, 0.24, -0.06);
    } else if (poseName === 'brace') {
      // Dramatic low crouched shield-wall stance behind blast shield (concept top-right!)
      pelvis.position.set(0, 0.72, -0.04);
      waist.rotation.set(0.18, 0.36, 0);
      head.rotation.set(-0.10, -0.32, 0);

      legR.thigh.rotation.set(-0.52, 0.24, -0.22);
      legR.shin.rotation.set(0.86, 0, 0);
      legR.foot.rotation.set(-0.34, 0, 0.22);

      legL.thigh.rotation.set(-0.56, -0.14, 0.22);
      legL.shin.rotation.set(0.92, 0, 0);
      legL.foot.rotation.set(-0.36, 0, -0.22);

      // Shield swung cleanly across FRONT-LEFT torso guarding body (ZERO forearm clipping!)
      shoulderL.rotation.set(-0.22, -0.26, 0.14);
      upperArmL.rotation.set(-0.34, 0.22, 0.16);
      forearmL.rotation.set(-0.74, 0.18, 0.04);
      shieldL.rotation.set(0.68, 0.12, -0.06);

      // Pile-bunker tucked low forward-downward behind shield flank
      shoulderR.rotation.set(0, 0.12, -0.16);
      upperArmR.rotation.set(0.12, 0.16, -0.22);
      forearmR.rotation.set(-0.62, -0.10, -0.06);
      bunkerR.rotation.set(0.96, -0.18, 0.06);
    } else if (poseName === 'work') {
      // Defensive shield bash / sweep forward
      pelvis.position.set(0, 0.80, 0.04);
      waist.rotation.set(0.14, -0.28, 0);
      head.rotation.set(-0.06, 0.24, 0);

      shoulderL.rotation.set(-0.28, 0.18, 0.12);
      upperArmL.rotation.set(-0.74, -0.22, 0.10);
      forearmL.rotation.set(-0.68, 0.10, 0.04);
      shieldL.rotation.set(1.42, 0.04, -0.04);

      shoulderR.rotation.set(0.10, -0.08, -0.14);
      upperArmR.rotation.set(0.14, 0, -0.18);
      forearmR.rotation.set(-0.68, 0, -0.06);
      bunkerR.rotation.set(0.96, -0.12, 0.04);
    } else if (poseName === 'attack') {
      // Lunging HORIZONTAL forward pile-bunker punch thrust (0 deg pitch, concept bottom-right!)
      pelvis.position.set(0, 0.74, 0.06);
      waist.rotation.set(0.22, -0.32, 0);
      head.rotation.set(-0.14, 0.28, 0);

      legR.thigh.rotation.set(-0.34, 0.22, -0.20);
      legR.shin.rotation.set(0.64, 0, 0);
      legR.foot.rotation.set(-0.30, 0, 0.20);

      legL.thigh.rotation.set(-0.56, -0.16, 0.22);
      legL.shin.rotation.set(0.86, 0, 0);
      legL.foot.rotation.set(-0.30, 0, -0.22);

      // Right arm drives horizontally straight forward along +Z!
      shoulderR.rotation.set(-0.12, -0.18, -0.08);
      upperArmR.rotation.set(-0.78, -0.12, -0.10);
      forearmR.rotation.set(-0.46, 0.08, 0.04);
      // Parent X sum: waist 0.22 + shoulder -0.12 + upper -0.78 + forearm -0.46 = -1.14 rad
      // Add +1.14 rad => world pitch = 0.0 rad (DEAD HORIZONTAL forward punch!)
      bunkerR.rotation.set(1.14, 0.22, -0.04);
      ramHead.position.set(0, -0.09, 0.72);

      // Left shield braces cleanly back-left without clipping
      shoulderL.rotation.set(0.10, 0.16, 0.16);
      upperArmL.rotation.set(-0.14, 0.10, 0.24);
      forearmL.rotation.set(-0.72, 0.10, 0.06);
      shieldL.rotation.set(0.54, 0.34, -0.08);
    }

    updatePistons();
  };

  setPose('turnaround');

  const joints: RampartBJoints = {
    root,
    pelvis,
    waist,
    torso,
    head,
    backpack,
    stackR,
    stackL,
    shoulderR,
    upperArmR,
    forearmR,
    bunkerR,
    ramHead,
    shoulderL,
    upperArmL,
    forearmL,
    shieldL,
    thighR: legR.thigh,
    shinR: legR.shin,
    footR: legR.foot,
    thighL: legL.thigh,
    shinL: legL.shin,
    footL: legL.foot,
  };

  return {
    id: 'rampart_b',
    style,
    root,
    joints,
    attachments: { muzzle, carry, selection_ring },
    updatePistons,
    setPose,
    dispose: () => disposeForgeRig(root, texList),
  };
}
