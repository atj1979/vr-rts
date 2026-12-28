/**
 * `prismheart_b` — Rail Core Relic
 * Canonical dual-style (`realistic` & `illustrated`) Three.js builder.
 *
 * Anatomy:
 *  - Stepped octagonal dark slate-green basalt & antique machined-brass containment plinth (flush y = 0)
 *  - 4 heavy riveted bronze cardinal buttresses + 4 recessed diagonal emerald deck channels
 *  - Central circular brass-rimmed emerald emitter dish with radial glow texture
 *  - Twin arched machined-brass caliper cradle arms (-X / +X) with bolted trunnion hinges,
 *    dense burnished copper induction coil windings (watertight 6-rib lathe), curved I-beam
 *    arches, oversized bronze pivot drum housings, and angled emitter nozzle barrels aimed at the upper crystal
 *  - Floating elongated emerald hexagonal-prism bipyramid crystal heart (bobbing + pulsing)
 *  - Tilted spinning brass-and-emerald gyroscopic focusing ring with 6 notched bracket clamps
 *    & emerald node studs (inner `spinRing` inside static `tiltGroup` parent)
 */
import * as THREE from 'three';
import {
  makeFacetedGeo,
  makeRawCanvas,
  mulberry32,
  wrapCanvasTex,
} from '../forge-kit.ts';
import {
  addPart,
  applyResourceDepletion,
  createResourceBank,
  makeBasaltRockMat,
  makeBipyramidGeo,
  makeCastIronMat,
  makeCrystalCoreMat,
  makeGlowingSeamMat,
  makeMachinedBrassMat,
  seatRigBaseOnGround,
  stepResourceParts,
  type ForgeResourceOptions,
  type ForgeResourceParts,
  type ForgeResourceRig,
  type ForgeResourceStyle,
  type ResourceMaterialBank,
} from '../resource-forge-kit.ts';

const OCT_ROT = Math.PI / 8;
const CRYSTAL_BASE_Y = 0.79;

/** Recomputes clean world-scale box-projected UVs so stone & extruded brass never stretch. */
function applyBoxUVs(geo: THREE.BufferGeometry, uvScale = 1.6): THREE.BufferGeometry {
  geo.computeVertexNormals();
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(nrm.getX(i));
    const ay = Math.abs(nrm.getY(i));
    const az = Math.abs(nrm.getZ(i));
    if (ax >= ay && ax >= az) {
      uvs[i * 2] = z * uvScale;
      uvs[i * 2 + 1] = y * uvScale;
    } else if (ay >= ax && ay >= az) {
      uvs[i * 2] = x * uvScale;
      uvs[i * 2 + 1] = z * uvScale;
    } else {
      uvs[i * 2] = x * uvScale;
      uvs[i * 2 + 1] = y * uvScale;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

/** Node-safe subtle mottled weathered-bronze roughness map (avoids harsh brushed-metal striping). */
function makePatinaRoughnessTex(
  bank: ResourceMaterialBank,
  seed = 73,
  baseGray = 148,
): THREE.Texture | null {
  const raw = makeRawCanvas(128);
  if (!raw) return null;
  const { ctx, canvas } = raw;
  const rand = mulberry32(seed);
  ctx.fillStyle = `rgb(${baseGray},${baseGray},${baseGray})`;
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 180; i++) {
    const x = rand() * 128;
    const y = rand() * 128;
    const r = 4 + rand() * 14;
    const v = Math.max(92, Math.min(212, Math.round(baseGray + (rand() - 0.5) * 68)));
    ctx.fillStyle = `rgba(${v},${v},${v},0.22)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return bank.ownTex(wrapCanvasTex(canvas, false, 1, 1));
}

/** Node-safe radial glow canvas texture for the central emerald emitter dish. */
function makeEmitterDishTex(
  bank: ResourceMaterialBank,
  style: ForgeResourceStyle,
): THREE.Texture | null {
  const raw = makeRawCanvas(256);
  if (!raw) return null;
  const { ctx, canvas } = raw;
  const c = 128;
  const g = ctx.createRadialGradient(c, c, 4, c, c, 124);
  if (style === 'realistic') {
    g.addColorStop(0.0, '#e8fff1');
    g.addColorStop(0.24, '#88ffb4');
    g.addColorStop(0.55, '#22d968');
    g.addColorStop(0.84, '#0f7a38');
    g.addColorStop(1.0, '#07361a');
  } else {
    g.addColorStop(0.0, '#f7fffa');
    g.addColorStop(0.30, '#96ffbe');
    g.addColorStop(0.62, '#2ee875');
    g.addColorStop(1.0, '#128540');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(200, 255, 222, 0.42)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(c, c, 54, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(12, 68, 34, 0.48)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(c, c, 94, 0, Math.PI * 2);
  ctx.stroke();

  return bank.ownTex(wrapCanvasTex(canvas, true, 1, 1));
}

/**
 * Node-safe canvas albedo + emissive heart textures for the emerald crystal bipyramid.
 * Gives rich jewel-like emerald facets with a luminous pale-mint core — zero VR transmission cost.
 */
function makeEmeraldCrystalMaps(
  bank: ResourceMaterialBank,
  style: ForgeResourceStyle,
): { map: THREE.Texture | null; emissiveMap: THREE.Texture | null } {
  const isReal = style === 'realistic';
  const aRaw = makeRawCanvas(256);
  const eRaw = makeRawCanvas(256);
  if (!aRaw || !eRaw) return { map: null, emissiveMap: null };

  const ag = aRaw.ctx.createLinearGradient(0, 0, 0, 256);
  ag.addColorStop(0.0, isReal ? '#0b5427' : '#126e35');
  ag.addColorStop(0.24, isReal ? '#149645' : '#20b557');
  ag.addColorStop(0.44, '#45ee83');
  ag.addColorStop(0.50, '#ccffe2');
  ag.addColorStop(0.56, '#42ea7f');
  ag.addColorStop(0.76, isReal ? '#149143' : '#1fa850');
  ag.addColorStop(1.0, isReal ? '#094a22' : '#116932');
  aRaw.ctx.fillStyle = ag;
  aRaw.ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 6; i++) {
    const x0 = (i / 6) * 256;
    const w = 256 / 6;
    const fg = aRaw.ctx.createLinearGradient(x0, 0, x0 + w, 0);
    fg.addColorStop(0.0, 'rgba(215,255,232,0.36)');
    fg.addColorStop(0.14, 'rgba(255,255,255,0.08)');
    fg.addColorStop(0.52, 'rgba(0,36,14,0.24)');
    fg.addColorStop(0.86, 'rgba(0,48,20,0.12)');
    fg.addColorStop(1.0, 'rgba(205,255,226,0.32)');
    aRaw.ctx.fillStyle = fg;
    aRaw.ctx.fillRect(x0, 0, w, 256);
  }

  aRaw.ctx.strokeStyle = 'rgba(220, 255, 236, 0.28)';
  aRaw.ctx.lineWidth = 2;
  for (const [x1, y1, x2, y2] of [
    [22, 68, 64, 134],
    [82, 165, 132, 108],
    [152, 86, 198, 148],
    [212, 160, 240, 104],
  ] as [number, number, number, number][]) {
    aRaw.ctx.beginPath();
    aRaw.ctx.moveTo(x1, y1);
    aRaw.ctx.lineTo(x2, y2);
    aRaw.ctx.stroke();
  }

  eRaw.ctx.fillStyle = '#062612';
  eRaw.ctx.fillRect(0, 0, 256, 256);
  const eg = eRaw.ctx.createLinearGradient(0, 0, 0, 256);
  eg.addColorStop(0.0, '#09401f');
  eg.addColorStop(0.24, '#169647');
  eg.addColorStop(0.42, '#5ef792');
  eg.addColorStop(0.50, '#e2ffed');
  eg.addColorStop(0.58, '#5ef792');
  eg.addColorStop(0.76, '#169647');
  eg.addColorStop(1.0, '#0b4a24');
  eRaw.ctx.fillStyle = eg;
  eRaw.ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 6; i++) {
    const cx = ((i + 0.5) / 6) * 256;
    const rg = eRaw.ctx.createRadialGradient(cx, 128, 3, cx, 128, 36);
    rg.addColorStop(0.0, 'rgba(255,255,255,0.68)');
    rg.addColorStop(0.48, 'rgba(110,255,162,0.28)');
    rg.addColorStop(1.0, 'rgba(0,0,0,0)');
    eRaw.ctx.fillStyle = rg;
    eRaw.ctx.fillRect(cx - 38, 90, 76, 76);
  }

  return {
    map: bank.ownTex(wrapCanvasTex(aRaw.canvas, true, 1, 1)),
    emissiveMap: bank.ownTex(wrapCanvasTex(eRaw.canvas, true, 1, 1)),
  };
}

/**
 * Builds the elongated hexagonal prism-bipyramid crystal heart matching the concept art.
 * Outward CCW triangle winding verified so all exterior facets face outward.
 */
function makeEmeraldPrismHeartGeo(
  radiusX: number,
  radiusZ: number,
  waistHalfH: number,
  tipH: number,
  sides = 6,
): THREE.BufferGeometry {
  const ringBot: [number, number, number][] = [];
  const ringTop: [number, number, number][] = [];
  const wobbles = [1.03, 0.96, 1.02, 0.97, 1.01, 0.95];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + Math.PI / 6;
    const w = wobbles[i % wobbles.length]!;
    ringBot.push([Math.cos(a) * radiusX * w, -waistHalfH, Math.sin(a) * radiusZ * w]);
    ringTop.push([Math.cos(a) * radiusX * w * 0.98, waistHalfH, Math.sin(a) * radiusZ * w * 0.98]);
  }
  const top: [number, number, number] = [0, waistHalfH + tipH, 0];
  const bot: [number, number, number] = [0, -(waistHalfH + tipH), 0];

  const positions: number[] = [];
  const uvs: number[] = [];
  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    ua: [number, number],
    ub: [number, number],
    uc: [number, number],
  ) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  };

  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const u0 = i / sides;
    const u1 = (i + 1) / sides;
    const um = (u0 + u1) * 0.5;
    const b0 = ringBot[i]!;
    const b1 = ringBot[j]!;
    const t0 = ringTop[i]!;
    const t1 = ringTop[j]!;

    pushTri(b0, t0, t1, [u0, 0.25], [u0, 0.75], [u1, 0.75]);
    pushTri(b0, t1, b1, [u0, 0.25], [u1, 0.75], [u1, 0.25]);
    pushTri(t0, top, t1, [u0, 0.75], [um, 1.0], [u1, 0.75]);
    pushTri(b1, bot, b0, [u1, 0.25], [um, 0.0], [u0, 0.25]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Watertight 6-rib copper induction coil stack via `LatheGeometry` (lean, crisp, smooth shading).
 */
function makeCopperCoilStackGeo(
  innerR = 0.054,
  outerR = 0.076,
  coils = 6,
  height = 0.156,
  radialSegs = 8,
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const step = height / coils;
  pts.push(new THREE.Vector2(innerR, 0));
  for (let i = 0; i < coils; i++) {
    const y0 = i * step;
    pts.push(new THREE.Vector2(outerR, y0 + step * 0.35));
    pts.push(new THREE.Vector2(outerR, y0 + step * 0.65));
    pts.push(new THREE.Vector2(innerR, y0 + step));
  }
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a crisp un-beveled curved ribbon-strip `ExtrudeGeometry` centered around z = 0
 * along a 2D Bezier curve with box-projected UVs.
 */
function makeCurvedStripGeo(
  curve: THREE.CubicBezierCurve,
  segments: number,
  innerOffset: number,
  outerOffset: number,
  depth: number,
): THREE.BufferGeometry {
  const outerPts: THREE.Vector2[] = [];
  const innerPts: THREE.Vector2[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t).normalize();
    const nrm = new THREE.Vector2(tan.y, -tan.x);
    outerPts.push(new THREE.Vector2(p.x + nrm.x * outerOffset, p.y + nrm.y * outerOffset));
    innerPts.push(new THREE.Vector2(p.x + nrm.x * innerOffset, p.y + nrm.y * innerOffset));
  }
  const shape = new THREE.Shape();
  shape.moveTo(outerPts[0]!.x, outerPts[0]!.y);
  for (let i = 1; i < outerPts.length; i++) shape.lineTo(outerPts[i]!.x, outerPts[i]!.y);
  for (let i = innerPts.length - 1; i >= 0; i--) shape.lineTo(innerPts[i]!.x, innerPts[i]!.y);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geo.translate(0, 0, -depth * 0.5);
  return applyBoxUVs(geo, 1.5);
}

/** Creates an un-beveled annular flat ring centered at local y = 0 with clean box UVs. */
function makeAnnularRingGeo(
  innerR: number,
  outerR: number,
  height: number,
  segments = 16,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: segments,
  });
  geo.translate(0, 0, -height * 0.5);
  geo.rotateX(Math.PI / 2);
  return applyBoxUVs(geo, 1.8);
}

export function buildPrismheartB(opts: ForgeResourceOptions = {}): ForgeResourceRig {
  const style: ForgeResourceStyle = opts.style ?? 'realistic';
  const isReal = style === 'realistic';
  const bank = createResourceBank();

  const root = new THREE.Group();
  root.name = 'prismheart_b';

  const base = new THREE.Group();
  base.name = 'base';
  const core = new THREE.Group();
  core.name = 'core';
  root.add(base, core);

  const parts: ForgeResourceParts = {
    base,
    core,
    animSpinners: [],
    animBobbers: [],
    animPulses: [],
  };

  // === MATERIALS ===
  const patinaRough = isReal ? makePatinaRoughnessTex(bank, 73, 152) : null;

  const slateMat = makeBasaltRockMat(bank, style, isReal ? '#465f56' : '#506d62', 417, {
    roughness: isReal ? 0.9 : 0.92,
    metalness: 0.1,
    seamColor: 'rgba(72,165,112,0.22)',
    normalScale: isReal ? 0.42 : 0.3,
    name: 'slate_basalt',
  });

  // Seasoned olive-antique machined brass with clean mottled patina (zero zebra striping)
  const brassMat = makeMachinedBrassMat(bank, style, isReal ? '#997e4b' : '#bc9856', {
    roughness: isReal ? 0.48 : 0.38,
    metalness: isReal ? 0.78 : 0.48,
    name: 'aged_brass',
  });
  if (isReal) {
    brassMat.normalMap = null;
    brassMat.roughnessMap = patinaRough;
  }

  const brassBrightMat = makeMachinedBrassMat(bank, style, isReal ? '#b09158' : '#d2ad66', {
    roughness: isReal ? 0.44 : 0.34,
    metalness: isReal ? 0.8 : 0.5,
    name: 'rivet_brass',
  });
  if (isReal) {
    brassBrightMat.normalMap = null;
    brassBrightMat.roughnessMap = patinaRough;
  }

  const bronzeDarkMat = makeMachinedBrassMat(bank, style, isReal ? '#635135' : '#76603f', {
    roughness: isReal ? 0.58 : 0.46,
    metalness: isReal ? 0.74 : 0.44,
    name: 'dark_bronze',
  });
  if (isReal) {
    bronzeDarkMat.normalMap = null;
    bronzeDarkMat.roughnessMap = patinaRough;
  }

  // Distinct warm burnished metallic copper for induction coil windings
  const copperMat = makeMachinedBrassMat(bank, style, isReal ? '#b05c34' : '#c76e42', {
    roughness: isReal ? 0.32 : 0.28,
    metalness: isReal ? 0.88 : 0.62,
    name: 'induction_copper',
  });
  if (isReal) {
    copperMat.normalMap = null;
    copperMat.roughnessMap = patinaRough;
  }

  const muzzleDarkMat = makeCastIronMat(bank, style, '#393f44', {
    roughness: 0.68,
    metalness: 0.66,
    name: 'muzzle_bore',
  });

  const glowMat = makeGlowingSeamMat(
    bank,
    style,
    '#4ef58a',
    '#1ee064',
    isReal ? 1.15 : 1.0,
    'emerald_channel_glow',
  );

  const dishTex = makeEmitterDishTex(bank, style);
  const dishMat = bank.ownMat(
    new THREE.MeshStandardMaterial({
      name: 'emerald_emitter_dish',
      color: dishTex ? new THREE.Color('#ffffff') : new THREE.Color('#5ef792'),
      ...(dishTex ? { map: dishTex, emissiveMap: dishTex } : {}),
      emissive: new THREE.Color('#2ce870'),
      emissiveIntensity: isReal ? 1.28 : 1.1,
      roughness: 0.16,
      metalness: 0.08,
    }),
  );

  const crystalMaps = makeEmeraldCrystalMaps(bank, style);
  const crystalMat = makeCrystalCoreMat(
    bank,
    style,
    crystalMaps.map ? '#eafff2' : '#4ef58a',
    '#2be66d',
    isReal ? 0.82 : 0.74,
    {
      roughness: isReal ? 0.24 : 0.2,
      metalness: isReal ? 0.22 : 0.12,
      flatShading: true,
      name: 'emerald_crystal_heart',
    },
  );
  // Drop horizontal normal striping from shared crystal facet map for crisp smooth jewel planes
  crystalMat.normalMap = null;
  if (crystalMaps.map) crystalMat.map = crystalMaps.map;
  if (crystalMaps.emissiveMap) crystalMat.emissiveMap = crystalMaps.emissiveMap;

  const innerCoreMat = makeGlowingSeamMat(
    bank,
    style,
    '#eafff2',
    '#5ef792',
    1.25,
    'emerald_inner_bipyramid',
  );

  // =========================================================================
  // 1. STEPPED OCTAGONAL BASALT & MACHINED-BRASS PLINTH
  // =========================================================================
  const bottomLipGeo = bank.ownGeo(makeFacetedGeo(new THREE.CylinderGeometry(0.875, 0.895, 0.056, 8)));
  addPart(base, bottomLipGeo, brassMat, 0, 0.028, 0, 0, OCT_ROT, 0, 'plinth_bottom_lip');

  const lowerSlabGeo = bank.ownGeo(
    applyBoxUVs(makeFacetedGeo(new THREE.CylinderGeometry(0.775, 0.838, 0.145, 8)), 1.35),
  );
  addPart(base, lowerSlabGeo, slateMat, 0, 0.124, 0, 0, OCT_ROT, 0, 'plinth_lower_slate');

  const midBandGeo = bank.ownGeo(makeFacetedGeo(new THREE.CylinderGeometry(0.708, 0.730, 0.092, 8)));
  addPart(base, midBandGeo, brassMat, 0, 0.236, 0, 0, OCT_ROT, 0, 'plinth_mid_brass_band');

  const upperBezelGeo = bank.ownGeo(makeFacetedGeo(new THREE.CylinderGeometry(0.665, 0.696, 0.052, 8)));
  addPart(base, upperBezelGeo, bronzeDarkMat, 0, 0.304, 0, 0, OCT_ROT, 0, 'plinth_upper_bezel');

  const upperDeckGeo = bank.ownGeo(
    applyBoxUVs(makeFacetedGeo(new THREE.CylinderGeometry(0.602, 0.618, 0.032, 8)), 1.2),
  );
  addPart(base, upperDeckGeo, slateMat, 0, 0.326, 0, 0, OCT_ROT, 0, 'plinth_upper_slate_deck');

  // Raised octagonal machined-brass perimeter border rim on the top deck
  const rimSegGeo = bank.ownGeo(new THREE.BoxGeometry(0.468, 0.026, 0.044));
  const rimApothem = 0.566;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addPart(
      base,
      rimSegGeo,
      brassBrightMat,
      Math.cos(a) * rimApothem,
      0.344,
      Math.sin(a) * rimApothem,
      0,
      -a + Math.PI / 2,
      0,
      `deck_rim_${i}`,
    );
  }

  // Lean square-headed rivets on the 4 diagonal mid-band faces + lower corners
  const rivetGeo = bank.ownGeo(new THREE.BoxGeometry(0.022, 0.022, 0.018));
  const bandApothem = 0.668;
  for (let i = 0; i < 4; i++) {
    const faceAng = (i * Math.PI) / 2 + Math.PI / 4;
    const tx = -Math.sin(faceAng);
    const tz = Math.cos(faceAng);
    for (const off of [-0.155, 0.155]) {
      addPart(
        base,
        rivetGeo,
        brassBrightMat,
        Math.cos(faceAng) * bandApothem + tx * off,
        0.236,
        Math.sin(faceAng) * bandApothem + tz * off,
        0,
        -faceAng + Math.PI / 2,
        0,
        `mid_rivet_${i}_${off}`,
      );
    }
  }

  // =========================================================================
  // 2. FOUR HEAVY RIVETED BRONZE BUTTRESSES (CARDINAL: +X, -X, +Z, -Z)
  // =========================================================================
  const buttShape = new THREE.Shape();
  buttShape.moveTo(0.47, 0.27);
  buttShape.lineTo(0.47, 0.365);
  buttShape.lineTo(0.625, 0.365);
  buttShape.lineTo(0.755, 0.258);
  buttShape.lineTo(0.852, 0.115);
  buttShape.lineTo(0.895, 0.088);
  buttShape.lineTo(0.902, 0.0);
  buttShape.lineTo(0.618, 0.0);
  buttShape.closePath();

  const buttGeo = bank.ownGeo(
    applyBoxUVs(
      new THREE.ExtrudeGeometry(buttShape, {
        depth: 0.164,
        bevelEnabled: false,
      }).translate(0, 0, -0.082),
      1.6,
    ),
  );
  const footPadGeo = bank.ownGeo(new THREE.BoxGeometry(0.115, 0.096, 0.194));
  const buttStrapGeo = bank.ownGeo(new THREE.BoxGeometry(0.132, 0.024, 0.198));
  const buttRivetGeo = bank.ownGeo(new THREE.BoxGeometry(0.020, 0.016, 0.020));

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const bg = new THREE.Group();
    bg.name = `buttress_${i}`;
    bg.rotation.y = a;

    addPart(bg, buttGeo, brassMat, 0, 0, 0);
    addPart(bg, footPadGeo, bronzeDarkMat, 0.838, 0.048, 0);
    addPart(bg, buttStrapGeo, brassBrightMat, 0.550, 0.358, 0);

    for (const [rx, ry, rzAng] of [
      [0.695, 0.308, -0.68],
      [0.808, 0.184, -0.94],
    ] as [number, number, number][]) {
      addPart(bg, buttRivetGeo, brassBrightMat, rx, ry, -0.044, 0, 0, rzAng);
      addPart(bg, buttRivetGeo, brassBrightMat, rx, ry, 0.044, 0, 0, rzAng);
    }

    base.add(bg);
  }

  // =========================================================================
  // 3. CENTRAL CIRCULAR EMITTER DISH & 4 DIAGONAL EMERALD ENERGY CHANNELS
  // =========================================================================
  const dishBaseGeo = bank.ownGeo(new THREE.CylinderGeometry(0.244, 0.274, 0.036, 10));
  addPart(base, dishBaseGeo, brassMat, 0, 0.352, 0, 0, 0, 0, 'dish_base');

  const dishRimGeo = bank.ownGeo(new THREE.TorusGeometry(0.184, 0.022, 4, 10));
  addPart(base, dishRimGeo, brassBrightMat, 0, 0.368, 0, Math.PI / 2, 0, 0, 'dish_rim');

  const dishGlowGeo = bank.ownGeo(new THREE.CylinderGeometry(0.162, 0.162, 0.014, 10));
  const dishGlow = addPart(base, dishGlowGeo, dishMat, 0, 0.365, 0, 0, 0, 0, 'dish_emerald_lens');
  dishGlow.userData.pulseBase = isReal ? 1.28 : 1.1;
  dishGlow.userData.pulseAmp = 0.22;
  parts.animPulses.push(dishGlow);

  // 4 diagonal glowing emerald recessed deck channels + vertical side overflow slits
  const chanGlowGeo = bank.ownGeo(new THREE.BoxGeometry(0.365, 0.012, 0.042));
  const chanRailGeo = bank.ownGeo(new THREE.BoxGeometry(0.365, 0.020, 0.015));
  const vSlitGlowGeo = bank.ownGeo(new THREE.BoxGeometry(0.016, 0.132, 0.038));
    const vSlitTrimGeo = bank.ownGeo(new THREE.BoxGeometry(0.014, 0.144, 0.064));

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const cg = new THREE.Group();
    cg.rotation.y = a;

    const strip = addPart(cg, chanGlowGeo, glowMat, 0.398, 0.340, 0, 0, 0, 0, `deck_channel_${i}`);
    strip.userData.pulseBase = isReal ? 1.15 : 1.0;
    strip.userData.pulseAmp = 0.2;
    parts.animPulses.push(strip);

    addPart(cg, chanRailGeo, brassBrightMat, 0.398, 0.346, -0.028);
    addPart(cg, chanRailGeo, brassBrightMat, 0.398, 0.346, 0.028);

    const vSlit = addPart(cg, vSlitGlowGeo, glowMat, 0.676, 0.258, 0, 0, 0, 0.32, `side_slit_${i}`);
    vSlit.userData.pulseBase = isReal ? 1.12 : 0.98;
    vSlit.userData.pulseAmp = 0.18;
    parts.animPulses.push(vSlit);

    addPart(cg, vSlitTrimGeo, brassMat, 0.672, 0.258, 0, 0, 0, 0.32);

    base.add(cg);
  }

  // 4 cardinal glowing feeder slits running from dish to buttress/arm mounts
  const feederGeo = bank.ownGeo(new THREE.BoxGeometry(0.245, 0.011, 0.032));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const fStrip = addPart(
      base,
      feederGeo,
      glowMat,
      Math.cos(a) * 0.355,
      0.340,
      Math.sin(a) * 0.355,
      0,
      -a,
      0,
      `feeder_channel_${i}`,
    );
    fStrip.userData.pulseBase = isReal ? 1.08 : 0.94;
    fStrip.userData.pulseAmp = 0.18;
    parts.animPulses.push(fStrip);
  }

  // =========================================================================
  // 4. TWIN ARCHED MACHINED-BRASS CALIPER CRADLE ARMS (-X & +X)
  // =========================================================================
  const mountPlateGeo = bank.ownGeo(new THREE.BoxGeometry(0.222, 0.038, 0.222));
  const mountBoltGeo = bank.ownGeo(new THREE.BoxGeometry(0.022, 0.018, 0.022));

  const clevisGeo = bank.ownGeo(new THREE.BoxGeometry(0.122, 0.118, 0.034));
  const trunnionAxleGeo = bank.ownGeo(new THREE.CylinderGeometry(0.056, 0.056, 0.198, 8));
  const trunnionCapGeo = bank.ownGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.214, 6));

  const stalkCoreGeo = bank.ownGeo(new THREE.CylinderGeometry(0.050, 0.054, 0.258, 8));
  const collarLowGeo = bank.ownGeo(new THREE.CylinderGeometry(0.088, 0.084, 0.038, 8));
  const collarHighGeo = bank.ownGeo(new THREE.CylinderGeometry(0.095, 0.090, 0.046, 8));
  const coilStackGeo = bank.ownGeo(makeCopperCoilStackGeo(0.054, 0.076, 6, 0.156, 7));
  const busRodGeo = bank.ownGeo(new THREE.BoxGeometry(0.013, 0.190, 0.013));

  const archCurve = new THREE.CubicBezierCurve(
    new THREE.Vector2(0.642, 0.652),
    new THREE.Vector2(0.782, 0.900),
    new THREE.Vector2(0.682, 1.280),
    new THREE.Vector2(0.382, 1.370),
  );
  const archWebGeo = bank.ownGeo(makeCurvedStripGeo(archCurve, 7, -0.032, 0.032, 0.052));
  const archOuterFlangeGeo = bank.ownGeo(makeCurvedStripGeo(archCurve, 7, 0.028, 0.062, 0.096));
  const archInnerFlangeGeo = bank.ownGeo(makeCurvedStripGeo(archCurve, 7, -0.058, -0.026, 0.096));
  const archRivetGeo = bank.ownGeo(new THREE.BoxGeometry(0.018, 0.018, 0.070));

  const drumMainGeo = bank.ownGeo(new THREE.CylinderGeometry(0.090, 0.090, 0.146, 8));
  const drumRingGeo = bank.ownGeo(new THREE.CylinderGeometry(0.066, 0.066, 0.178, 6));
  const drumHubGeo = bank.ownGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.200, 6));

  const nozBossGeo = bank.ownGeo(new THREE.CylinderGeometry(0.060, 0.058, 0.050, 6));
  const nozFlangeGeo = bank.ownGeo(new THREE.CylinderGeometry(0.068, 0.066, 0.020, 6));
  const nozBarrelGeo = bank.ownGeo(new THREE.CylinderGeometry(0.054, 0.044, 0.076, 6));
  const nozTipRingGeo = bank.ownGeo(new THREE.CylinderGeometry(0.050, 0.050, 0.020, 6));
  const nozBoreGeo = bank.ownGeo(new THREE.CylinderGeometry(0.030, 0.030, 0.014, 6));

  for (const side of [1, -1] as const) {
    const arm = new THREE.Group();
    arm.name = side > 0 ? 'caliper_arm_right' : 'caliper_arm_left';
    if (side < 0) arm.rotation.y = Math.PI;

    addPart(arm, mountPlateGeo, bronzeDarkMat, 0.515, 0.356, 0);
    for (const bz of [-0.078, 0.078]) {
      addPart(arm, mountBoltGeo, brassBrightMat, 0.435, 0.376, bz);
    }

    for (const cz of [-0.070, 0.070]) {
      addPart(arm, clevisGeo, brassMat, 0.515, 0.422, cz);
    }
    addPart(arm, trunnionAxleGeo, bronzeDarkMat, 0.515, 0.442, 0, Math.PI / 2, 0, 0);
    addPart(arm, trunnionCapGeo, brassBrightMat, 0.515, 0.442, 0, Math.PI / 2, 0, 0);

    const stalkDx = 0.642 - 0.515;
    const stalkDy = 0.652 - 0.442;
    const stalkAng = -Math.atan2(stalkDx, stalkDy);
    const stalk = new THREE.Group();
    stalk.position.set(0.515, 0.442, 0);
    stalk.rotation.z = stalkAng;

    addPart(stalk, stalkCoreGeo, bronzeDarkMat, 0, 0.125, 0);
    addPart(stalk, collarLowGeo, brassMat, 0, 0.044, 0);
    addPart(stalk, coilStackGeo, copperMat, 0, 0.062, 0, 0, 0, 0, 'copper_coil_stack');
    addPart(stalk, busRodGeo, copperMat, 0, 0.138, -0.076);
    addPart(stalk, busRodGeo, copperMat, 0, 0.138, 0.076);
    addPart(stalk, collarHighGeo, brassBrightMat, 0, 0.232, 0);
    arm.add(stalk);

    addPart(arm, archWebGeo, bronzeDarkMat, 0, 0, 0, 0, 0, 0, 'arch_web');
    addPart(arm, archOuterFlangeGeo, brassMat, 0, 0, 0, 0, 0, 0, 'arch_outer_flange');
    addPart(arm, archInnerFlangeGeo, brassBrightMat, 0, 0, 0, 0, 0, 0, 'arch_inner_flange');

    for (const t of [0.30, 0.70]) {
      const p = archCurve.getPoint(t);
      addPart(arm, archRivetGeo, brassBrightMat, p.x, p.y, 0);
    }

    const drumX = 0.382;
    const drumY = 1.370;
    addPart(arm, drumMainGeo, brassMat, drumX, drumY, 0, Math.PI / 2, 0, 0, 'pivot_drum');
    addPart(arm, drumRingGeo, bronzeDarkMat, drumX, drumY, 0, Math.PI / 2, 0, 0);
    addPart(arm, drumHubGeo, brassBrightMat, drumX, drumY, 0, Math.PI / 2, 0, 0);

    const ndx = 0 - drumX;
    const ndy = 0.96 - drumY;
    const nozzleAng = Math.atan2(ndx, -ndy);
    const nozzle = new THREE.Group();
    nozzle.name = 'emitter_nozzle';
    nozzle.position.set(drumX, drumY, 0);
    nozzle.rotation.z = nozzleAng;

    addPart(nozzle, nozBossGeo, bronzeDarkMat, 0, -0.078, 0);
    addPart(nozzle, nozFlangeGeo, brassBrightMat, 0, -0.110, 0);
    addPart(nozzle, nozBarrelGeo, brassMat, 0, -0.148, 0);
    addPart(nozzle, nozTipRingGeo, brassBrightMat, 0, -0.186, 0);
    addPart(nozzle, nozBoreGeo, muzzleDarkMat, 0, -0.192, 0);

    arm.add(nozzle);
    base.add(arm);
  }

  // =========================================================================
  // 5. HERO CORE: FLOATING EMERALD CRYSTAL HEART + TILTED GYROSCOPIC RING
  // =========================================================================
  const crystalGroup = new THREE.Group();
  crystalGroup.name = 'emerald_crystal_heart_group';
  crystalGroup.position.set(0, CRYSTAL_BASE_Y, 0);
  crystalGroup.userData.bob = true;
  crystalGroup.userData.baseY = CRYSTAL_BASE_Y;
  crystalGroup.userData.bobAmp = 0.055;
  crystalGroup.userData.bobFreq = 2.2;

  const crystalGeo = bank.ownGeo(makeEmeraldPrismHeartGeo(0.158, 0.148, 0.168, 0.178, 6));
  const crystalMesh = addPart(crystalGroup, crystalGeo, crystalMat, 0, 0, 0, 0, 0, 0, 'emerald_crystal_heart');
  crystalMesh.userData.pulseBase = isReal ? 0.82 : 0.74;
  crystalMesh.userData.pulseAmp = 0.16;
  parts.animPulses.push(crystalMesh);

  const innerHeartGeo = bank.ownGeo(makeBipyramidGeo(0.045, 0.045, 0.11, 0.11, 4));
  addPart(crystalGroup, innerHeartGeo, innerCoreMat, 0, 0, 0, 0, 0, 0, 'inner_bipyramid_core');

  core.add(crystalGroup);
  parts.animBobbers.push(crystalGroup);

  // Tilted spinning brass-and-emerald gyroscopic focusing ring
  const tiltGroup = new THREE.Group();
  tiltGroup.name = 'gyro_ring_tilt_parent';
  tiltGroup.position.set(0, CRYSTAL_BASE_Y - 0.015, 0);
  tiltGroup.rotation.set(0.30, 0, 0.32);

  const spinRing = new THREE.Group();
  spinRing.name = 'gyro_spin_ring';
  spinRing.userData.spin = 1.4;

  const ringTopGeo = bank.ownGeo(makeAnnularRingGeo(0.282, 0.336, 0.020, 14));
  const ringBotGeo = bank.ownGeo(makeAnnularRingGeo(0.282, 0.336, 0.020, 14));
  const ringGlowGeo = bank.ownGeo(makeAnnularRingGeo(0.286, 0.328, 0.024, 14));

  addPart(spinRing, ringTopGeo, brassBrightMat, 0, 0.020, 0, 0, 0, 0, 'gyro_brass_top');
  addPart(spinRing, ringBotGeo, brassMat, 0, -0.020, 0, 0, 0, 0, 'gyro_brass_bot');

  const ringGlow = addPart(spinRing, ringGlowGeo, glowMat, 0, 0, 0, 0, 0, 0, 'gyro_emerald_band');
  ringGlow.userData.pulseBase = isReal ? 1.18 : 1.02;
  ringGlow.userData.pulseAmp = 0.22;
  parts.animPulses.push(ringGlow);

  // 6 notched machined-brass bracket clamps each holding a glowing emerald node stud
  const clampMainGeo = bank.ownGeo(new THREE.BoxGeometry(0.072, 0.074, 0.074));
  const clampLipGeo = bank.ownGeo(new THREE.BoxGeometry(0.080, 0.014, 0.086));
  const nodeStudGeo = bank.ownGeo(new THREE.BoxGeometry(0.020, 0.028, 0.028));

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const cg = new THREE.Group();
    cg.name = `gyro_clamp_${i}`;
    cg.rotation.y = a;

    addPart(cg, clampMainGeo, brassMat, 0.312, 0, 0);
    addPart(cg, clampLipGeo, brassBrightMat, 0.312, 0.036, 0);
    addPart(cg, clampLipGeo, brassBrightMat, 0.312, -0.036, 0);
    const node = addPart(cg, nodeStudGeo, glowMat, 0.348, 0, 0, Math.PI / 4, 0, 0, `gyro_node_${i}`);
    node.userData.pulseBase = isReal ? 1.24 : 1.06;
    node.userData.pulseAmp = 0.25;
    parts.animPulses.push(node);

    spinRing.add(cg);
  }

  tiltGroup.add(spinRing);
  core.add(tiltGroup);
  parts.animSpinners.push(spinRing);

  seatRigBaseOnGround(root, 0);

  let currentDepletion = 1;
  let currentPose = 'idle';

  const rig: ForgeResourceRig = {
    id: 'prismheart_b',
    style,
    root,
    parts,
    update(timeSec: number) {
      const rateMul = currentPose === 'harvest' || currentPose === 'active' ? 1.55 : 1.0;
      stepResourceParts(parts, timeSec * rateMul, isReal ? 1.05 : 0.94);
    },
    setDepletion(frac: number) {
      currentDepletion = frac;
      applyResourceDepletion(parts, frac);
    },
    setPose(pose: string) {
      currentPose = pose;
      if (pose === 'depleted') {
        applyResourceDepletion(parts, 0.25);
      } else {
        applyResourceDepletion(parts, currentDepletion);
      }
    },
    dispose() {
      bank.disposeAll();
    },
  };

  return rig;
}

export default buildPrismheartB;
