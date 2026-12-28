/**
 * 3D Forge Builder for `fluxwell_b` (Fuel Well / Geothermal Flux Extractor).
 *
 * Canonical silhouette:
 * - Heavy octagonal dark cast-iron wellhead seated flush at `y = 0` with 8 flared bolted feet
 *   and 8 radially sloped armor buttress pilasters aligned to the 8 flat faces.
 * - Chunky riveted antique machined-brass upper octagonal containment collar framing a recessed
 *   bubbling magenta-violet plasma pool with raised sculpted bubble blisters.
 * - Central ribbed tapered cast-iron & brass geyser vent nozzle with 6 vertical reinforcement ribs
 *   and a recessed glowing magenta vent crater.
 * - 4 inward-curving beveled machined-brass containment cage ribs rising from bolted diagonal
 *   clamp brackets, terminating cleanly with flat capped tips framing a floating luminous orb.
 * - 2 opposite flanged machined-brass manifold pipe elbows (`+X` / `-X`) with bolted floor flanges
 *   and red-oxide spoked hand-wheel valves (`#9b3b30`).
 * - 2 analog brass pressure gauges with cream dial faces mounted centered on `+Z` and `-Z`.
 *
 * Zero `MeshPhysicalMaterial.transmission` (VR-safe). Fully Node-safe (no bare `document`/`window`).
 */
import * as THREE from 'three';
import { heightCanvasToNormalTex, makeRawCanvas, mulberry32, wrapCanvasTex } from '../forge-kit.ts';
import {
  clampDepletionFrac,
  createResourceBank,
  makeGlowingSeamMat,
  seatRigBaseOnGround,
  type ForgeResourceOptions,
  type ForgeResourceParts,
  type ForgeResourceRig,
  type ForgeResourceStyle,
  type ResourceMaterialBank,
} from '../resource-forge-kit.ts';

const OCT_ROT = Math.PI / 8; // Aligns flat faces to +X, +Z, -X, -Z and diagonals.
const CARDINAL_ANGLES = [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2];
const DIAGONAL_ANGLES = [Math.PI / 4, (Math.PI * 3) / 4, (Math.PI * 5) / 4, (Math.PI * 7) / 4];
const ALL_FACE_ANGLES = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i * Math.PI) / 4);

const ORB_BASE_Y = 1.13;
const ORB_RADIUS = 0.172;
const ORB_BOB_AMP = 0.055;
const ORB_BOB_FREQ = 2.4;

/** Creates a low-tri faceted rivet stud with NO buried bottom cap (4-sided pyramid = 4 tris, 4+ sides frustum = 2*sides+2). */
function makeStudGeo(radius: number, height: number, sides = 4, pointy = false): THREE.BufferGeometry {
  if (pointy) {
    // Low 4-sided faceted rivet dome (zero buried bottom face = only 4 tris!).
    const r = radius;
    const h = height;
    const verts = new Float32Array([
      r, 0, 0, 0, h, 0, 0, 0, -r,
      0, 0, -r, 0, h, 0, -r, 0, 0,
      -r, 0, 0, 0, h, 0, 0, 0, r,
      0, 0, r, 0, h, 0, r, 0, 0,
    ]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(24), 2));
    g.computeVertexNormals();
    return g;
  }
  const geo = new THREE.CylinderGeometry(radius * 0.72, radius, height, sides, 1, false);
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  const index = geo.getIndex();
  const kept: number[] = [];
  if (index) {
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i);
      const b = index.getX(i + 1);
      const c = index.getX(i + 2);
      if (norm.getY(a) < -0.5 && norm.getY(b) < -0.5 && norm.getY(c) < -0.5) continue;
      kept.push(a, b, c);
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', pos.clone());
    out.setAttribute('normal', norm.clone());
    if (uv) out.setAttribute('uv', uv.clone());
    out.setIndex(kept);
    out.translate(0, height * 0.5, 0);
    geo.dispose();
    return out;
  }
  geo.translate(0, height * 0.5, 0);
  return geo;
}

/**
 * Generates clean fine-grain weathered cast-iron PBR maps (subtle stipple & micro-pitting,
 * avoiding heavy corduroy streaks or blobby distortion on tapered cylinders).
 */
function createCastIronMaps(
  bank: ResourceMaterialBank,
  style: ForgeResourceStyle,
  seed = 31047,
): { normalMap: THREE.Texture | null; roughnessMap: THREE.Texture | null } {
  if (style !== 'realistic') return { normalMap: null, roughnessMap: null };
  const size = 128;
  const hgtRaw = makeRawCanvas(size);
  const rghRaw = makeRawCanvas(size);
  if (!hgtRaw || !rghRaw) return { normalMap: null, roughnessMap: null };

  const rand = mulberry32(seed);
  const hCtx = hgtRaw.ctx;
  const rCtx = rghRaw.ctx;
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#bdbdbd';
  rCtx.fillRect(0, 0, size, size);

  // Subtle hammered/sand-cast grain stipple
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.8 + rand() * 2.2;
    const bright = rand() > 0.45;
    hCtx.fillStyle = bright ? 'rgba(175,175,175,0.22)' : 'rgba(72,72,72,0.26)';
    hCtx.beginPath();
    hCtx.arc(x, y, r, 0, Math.PI * 2);
    hCtx.fill();

    rCtx.fillStyle = bright ? 'rgba(145,145,145,0.25)' : 'rgba(225,225,225,0.28)';
    rCtx.beginPath();
    rCtx.arc(x, y, r * 1.1, 0, Math.PI * 2);
    rCtx.fill();
  }
  return {
    normalMap: bank.ownTex(heightCanvasToNormalTex(hgtRaw.canvas, 0.9, 2, 2)),
    roughnessMap: bank.ownTex(wrapCanvasTex(rghRaw.canvas, false, 2, 2)),
  };
}

/**
 * Generates clean antique machined-brass PBR maps (subtle patina mottling + hairline brushing,
 * ZERO heavy corduroy ridges so flat chamfers and arches stay silky-machined).
 */
function createAntiqueBrassMaps(
  bank: ResourceMaterialBank,
  style: ForgeResourceStyle,
  seed = 77421,
): { normalMap: THREE.Texture | null; roughnessMap: THREE.Texture | null } {
  if (style !== 'realistic') return { normalMap: null, roughnessMap: null };
  const size = 128;
  const hgtRaw = makeRawCanvas(size);
  const rghRaw = makeRawCanvas(size);
  if (!hgtRaw || !rghRaw) return { normalMap: null, roughnessMap: null };

  const rand = mulberry32(seed);
  const hCtx = hgtRaw.ctx;
  const rCtx = rghRaw.ctx;
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#888888';
  rCtx.fillRect(0, 0, size, size);

  // Soft aged patina blotches
  for (let i = 0; i < 120; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 4 + rand() * 14;
    const dark = rand() > 0.4;
    rCtx.fillStyle = dark ? 'rgba(195,195,195,0.18)' : 'rgba(95,95,95,0.16)';
    rCtx.beginPath();
    rCtx.arc(x, y, r, 0, Math.PI * 2);
    rCtx.fill();
    hCtx.fillStyle = dark ? 'rgba(112,112,112,0.14)' : 'rgba(148,148,148,0.14)';
    hCtx.beginPath();
    hCtx.arc(x, y, r * 0.7, 0, Math.PI * 2);
    hCtx.fill();
  }
  // Very faint hairline machining grain
  for (let i = 0; i < 140; i++) {
    const y = rand() * size;
    hCtx.strokeStyle = rand() > 0.5 ? 'rgba(150,150,150,0.11)' : 'rgba(105,105,105,0.11)';
    hCtx.lineWidth = 1;
    hCtx.beginPath();
    hCtx.moveTo(0, y);
    hCtx.lineTo(size, y);
    hCtx.stroke();
  }
  return {
    normalMap: bank.ownTex(heightCanvasToNormalTex(hgtRaw.canvas, 0.55, 1, 1)),
    roughnessMap: bank.ownTex(wrapCanvasTex(rghRaw.canvas, false, 1, 1)),
  };
}

/**
 * Generates a rich, swirling magenta-violet bubbling plasma pool texture (`map` + `emissiveMap`).
 * Deep violet outer eddies give strong contrast so bright pink swirl veins & bubbles pop!
 */
function createPlasmaPoolTextures(
  bank: ResourceMaterialBank,
  style: ForgeResourceStyle,
): { map: THREE.Texture | null; emissiveMap: THREE.Texture | null } {
  const size = 256;
  const colRaw = makeRawCanvas(size);
  const emiRaw = makeRawCanvas(size);
  if (!colRaw || !emiRaw) return { map: null, emissiveMap: null };

  const rand = mulberry32(84217);
  const isReal = style === 'realistic';
  const cx = size * 0.5;
  const cy = size * 0.5;
  const maxR = size * 0.5;

  const drawBase = (ctx: CanvasRenderingContext2D, emissive: boolean) => {
    const g = ctx.createRadialGradient(cx, cy, maxR * 0.24, cx, cy, maxR);
    if (emissive) {
      g.addColorStop(0.0, '#f478e2');
      g.addColorStop(0.36, '#b8269e');
      g.addColorStop(0.66, '#6e1674');
      g.addColorStop(0.88, '#360a40');
      g.addColorStop(1.0, '#1e0626');
    } else {
      g.addColorStop(0.0, '#ffc4f4');
      g.addColorStop(0.34, '#d84ab8');
      g.addColorStop(0.64, '#882482');
      g.addColorStop(0.86, '#4c1452');
      g.addColorStop(1.0, '#2c0b34');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    // Rich swirling dark & bright plasma eddies
    const swirlCount = isReal ? 32 : 20;
    for (let i = 0; i < swirlCount; i++) {
      const a0 = rand() * Math.PI * 2;
      const r0 = maxR * (0.30 + rand() * 0.54);
      const span = 0.65 + rand() * 1.5;
      ctx.beginPath();
      for (let s = 0; s <= 12; s++) {
        const t = s / 12;
        const a = a0 + t * span;
        const rr = r0 + Math.sin(t * Math.PI * 2 + i) * maxR * 0.055;
        const px = cx + Math.cos(a) * rr;
        const py = cy + Math.sin(a) * rr;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      const bright = rand() > 0.42;
      ctx.strokeStyle = bright
        ? emissive
          ? 'rgba(248,118,228,0.52)'
          : 'rgba(255,156,240,0.56)'
        : 'rgba(54,10,66,0.58)';
      ctx.lineWidth = isReal ? 3.5 + rand() * 8 : 5 + rand() * 7;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Hot luminous ring lapping around the central vent nozzle base
    const ringG = ctx.createRadialGradient(cx, cy, maxR * 0.34, cx, cy, maxR * 0.58);
    ringG.addColorStop(0.0, emissive ? 'rgba(255,180,246,0.85)' : 'rgba(255,205,248,0.88)');
    ringG.addColorStop(0.55, 'rgba(218,74,194,0.42)');
    ringG.addColorStop(1.0, 'rgba(120,20,120,0.0)');
    ctx.fillStyle = ringG;
    ctx.beginPath();
    ctx.arc(cx, cy, maxR * 0.58, 0, Math.PI * 2);
    ctx.fill();

    // Glowing bubble rings & caustic highlights
    const bubbleCount = isReal ? 38 : 22;
    for (let i = 0; i < bubbleCount; i++) {
      const a = rand() * Math.PI * 2;
      const rr = maxR * (0.36 + rand() * 0.50);
      const bx = cx + Math.cos(a) * rr;
      const by = cy + Math.sin(a) * rr;
      const br = 2.8 + rand() * (isReal ? 10 : 9);
      const bg = ctx.createRadialGradient(bx - br * 0.25, by - br * 0.25, br * 0.1, bx, by, br);
      bg.addColorStop(0.0, emissive ? 'rgba(255,212,250,0.92)' : 'rgba(255,224,252,0.94)');
      bg.addColorStop(0.55, 'rgba(215,62,190,0.48)');
      bg.addColorStop(1.0, 'rgba(80,14,88,0.0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  drawBase(colRaw.ctx, false);
  drawBase(emiRaw.ctx, true);

  return {
    map: bank.ownTex(wrapCanvasTex(colRaw.canvas, true, 1, 1)),
    emissiveMap: bank.ownTex(wrapCanvasTex(emiRaw.canvas, true, 1, 1)),
  };
}

/** Rich jewel-like swirling magenta-violet energy texture for the hovering flux orb. */
function createFluxOrbTexture(bank: ResourceMaterialBank, style: ForgeResourceStyle): THREE.Texture | null {
  const raw = makeRawCanvas(256);
  if (!raw) return null;
  const ctx = raw.ctx;
  const s = 256;
  const rand = mulberry32(55109);

  const g = ctx.createLinearGradient(0, 0, 0, s);
  g.addColorStop(0.0, '#ee78e0');
  g.addColorStop(0.30, '#cc36b8');
  g.addColorStop(0.68, '#9e2096');
  g.addColorStop(1.0, '#df5ed2');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);

  const wisps = style === 'realistic' ? 28 : 16;
  for (let i = 0; i < wisps; i++) {
    const cx = rand() * s;
    const cy = rand() * s;
    const r = 18 + rand() * 42;
    const bright = rand() > 0.38;
    // Wrap horizontally across x-s, x, x+s so sphere equirectangular UV seam is 100% invisible!
    for (const ox of [-s, 0, s]) {
      const wg = ctx.createRadialGradient(cx + ox, cy, 2, cx + ox, cy, r);
      wg.addColorStop(0, bright ? 'rgba(255,190,248,0.68)' : 'rgba(98,14,102,0.44)');
      wg.addColorStop(1, 'rgba(180,38,162,0)');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.arc(cx + ox, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return bank.ownTex(wrapCanvasTex(raw.canvas, true, 1, 1));
}

/** Antique cream analog pressure gauge dial face with ticks, red zone, and needle. */
function createGaugeDialTexture(bank: ResourceMaterialBank): THREE.Texture | null {
  const size = 128;
  const raw = makeRawCanvas(size);
  if (!raw) return null;
  const ctx = raw.ctx;
  const c = size * 0.5;
  const r = size * 0.46;

  const bg = ctx.createRadialGradient(c, c - 4, r * 0.12, c, c, r * 1.05);
  bg.addColorStop(0.0, '#f4eedd');
  bg.addColorStop(0.76, '#e3d7bc');
  bg.addColorStop(1.0, '#b5a687');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(c, c, r + 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(54,48,40,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(c, c, r * 0.78, Math.PI * 0.75, Math.PI * 2.25);
  ctx.stroke();

  ctx.strokeStyle = '#a83428';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(c, c, r * 0.75, Math.PI * 1.82, Math.PI * 2.25);
  ctx.stroke();

  const ticks = 11;
  for (let i = 0; i < ticks; i++) {
    const t = i / (ticks - 1);
    const a = Math.PI * 0.75 + t * Math.PI * 1.5;
    const major = i % 2 === 0;
    const r0 = r * (major ? 0.58 : 0.68);
    const r1 = r * 0.86;
    ctx.strokeStyle = i >= 8 ? '#8f271e' : '#26231f';
    ctx.lineWidth = major ? 3.2 : 1.8;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    ctx.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
    ctx.stroke();
  }

  const na = Math.PI * 0.75 + 0.62 * Math.PI * 1.5;
  ctx.strokeStyle = '#1f1c18';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(c - Math.cos(na) * 10, c - Math.sin(na) * 10);
  ctx.lineTo(c + Math.cos(na) * (r * 0.72), c + Math.sin(na) * (r * 0.72));
  ctx.stroke();

  ctx.fillStyle = '#4e3c24';
  ctx.beginPath();
  ctx.arc(c, c, 6, 0, Math.PI * 2);
  ctx.fill();

  return bank.ownTex(wrapCanvasTex(raw.canvas, true, 1, 1));
}

/** Merges multiple non-indexed or indexed BufferGeometries sharing one material into 1 draw call. */
function mergeGeometriesSimple(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  const nonIndexed = geos.map((src) => {
    const g = src.index ? src.toNonIndexed() : src;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    totalVerts += g.getAttribute('position').count;
    return g;
  });
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (let i = 0; i < nonIndexed.length; i++) {
    const g = nonIndexed[i]!;
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const n = g.getAttribute('normal') as THREE.BufferAttribute;
    const u = g.getAttribute('uv') as THREE.BufferAttribute | undefined;
    positions.set(p.array as Float32Array, offset * 3);
    normals.set(n.array as Float32Array, offset * 3);
    if (u) uvs.set(u.array as Float32Array, offset * 2);
    offset += p.count;
    if (g !== geos[i]) g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Watertight 2D `ExtrudeGeometry` helper for the 4 inward-curving containment cage ribs.
 * Smooth 10-point arch profile with clean flat capped tips facing inward toward the floating orb.
 */
function makeCageRibExtrudeGeo(halfWidth: number): THREE.BufferGeometry {
  const segs = 8;
  const outerPts: [number, number][] = [];
  const innerPts: [number, number][] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    // Smooth elliptical arch rising vertically from rim (r=0.575, y=0.448) and sweeping inward
    // to terminate cleanly horizontally (r=0.246, y=0.938) facing the floating orb.
    const a = t * (Math.PI * 0.49);
    const ox = 0.246 + Math.cos(a) * 0.362;
    const oy = 0.448 + Math.sin(a) * 0.520;
    const ix = 0.246 + Math.cos(a) * 0.298;
    const iy = 0.448 + Math.sin(a) * 0.456;
    outerPts.push([ox, oy]);
    innerPts.push([ix, iy]);
  }

  const shape = new THREE.Shape();
  shape.moveTo(outerPts[0]![0], outerPts[0]![1]);
  for (let i = 1; i < outerPts.length; i++) {
    shape.lineTo(outerPts[i]![0], outerPts[i]![1]);
  }
  // Flat capped tip facing straight inward toward the floating orb
  for (let i = innerPts.length - 1; i >= 0; i--) {
    shape.lineTo(innerPts[i]![0], innerPts[i]![1]);
  }
  shape.closePath();

  const depth = halfWidth * 2;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geo.translate(0, 0, -halfWidth);
  geo.computeVertexNormals();
  return geo;
}

/** Thin curved inner bounce strip lying snugly along the concave underside of the cage rib. */
function makeInnerRibBounceGeo(halfWidth: number): THREE.BufferGeometry {
  const segs = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const a = t * (Math.PI * 0.49);
    const x = 0.248 + Math.cos(a) * 0.294;
    const y = 0.452 + Math.sin(a) * 0.452;
    positions.push(x, y, -halfWidth, x, y, halfWidth);
    uvs.push(0, t, 1, t);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, d, a, d, b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Helper accumulating transformed clones of static base geometry per material for lean draw calls. */
class StaticBatcher {
  private buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();

  add(geo: THREE.BufferGeometry, mat: THREE.Material, matrix: THREE.Matrix4): void {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(matrix);
    g.computeVertexNormals();
    const list = this.buckets.get(mat);
    if (list) list.push(g);
    else this.buckets.set(mat, [g]);
  }

  flush(parent: THREE.Object3D, bank: ResourceMaterialBank, castShadow = true, receiveShadow = true): void {
    let idx = 0;
    for (const [mat, geos] of this.buckets.entries()) {
      const merged = bank.ownGeo(mergeGeometriesSimple(geos));
      for (const g of geos) g.dispose();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = `fluxwell_static_${mat.name || idx}`;
      mesh.castShadow = castShadow && mat.name !== 'well_inner_rib_bounce';
      mesh.receiveShadow = receiveShadow && mat.name !== 'well_inner_rib_bounce';
      parent.add(mesh);
      idx++;
    }
    this.buckets.clear();
  }
}

export function buildFluxwellB(opts: ForgeResourceOptions = {}): ForgeResourceRig {
  const style: ForgeResourceStyle = opts.style === 'illustrated' ? 'illustrated' : 'realistic';
  const isReal = style === 'realistic';
  const bank = createResourceBank();

  const root = new THREE.Group();
  root.name = 'fluxwell_b_root';
  const base = new THREE.Group();
  base.name = 'fluxwell_b_base';
  const core = new THREE.Group();
  core.name = 'fluxwell_b_core';
  root.add(base);
  root.add(core);

  const animSpinners: THREE.Object3D[] = [];
  const animBobbers: THREE.Object3D[] = [];
  const animPulses: THREE.Mesh[] = [];

  // ---- Clean Node-Safe Materials ----
  const ironMaps = createCastIronMaps(bank, style, 31047);
  const brassMaps = createAntiqueBrassMaps(bank, style, 77421);

  const makeIron = (hex: string, roughness: number, metalness: number, name: string) =>
    bank.ownMat(
      new THREE.MeshStandardMaterial({
        name,
        color: new THREE.Color(hex),
        ...(ironMaps.normalMap
          ? { normalMap: ironMaps.normalMap, normalScale: new THREE.Vector2(0.28, 0.28) }
          : {}),
        ...(ironMaps.roughnessMap ? { roughnessMap: ironMaps.roughnessMap } : {}),
        roughness,
        metalness,
      }),
    );

  const makeBrass = (hex: string, roughness: number, metalness: number, name: string) =>
    bank.ownMat(
      new THREE.MeshStandardMaterial({
        name,
        color: new THREE.Color(hex),
        ...(brassMaps.normalMap
          ? { normalMap: brassMaps.normalMap, normalScale: new THREE.Vector2(0.16, 0.16) }
          : {}),
        ...(brassMaps.roughnessMap ? { roughnessMap: brassMaps.roughnessMap } : {}),
        roughness,
        metalness,
      }),
    );

  const castIronMat = makeIron(isReal ? '#43454a' : '#4d5057', isReal ? 0.68 : 0.66, isReal ? 0.56 : 0.34, 'well_cast_iron');
  const ironDarkMat = makeIron(isReal ? '#33363b' : '#3d4047', isReal ? 0.72 : 0.70, isReal ? 0.50 : 0.30, 'well_iron_trim');
  const brassMat = makeBrass(isReal ? '#a97f3c' : '#ba8d44', isReal ? 0.54 : 0.56, isReal ? 0.74 : 0.44, 'well_machined_brass');
  const brassDarkMat = makeBrass(isReal ? '#7d5c2b' : '#8e6833', isReal ? 0.58 : 0.58, isReal ? 0.68 : 0.38, 'well_aged_brass');

  // Subtle magenta plasma bounce along inner concave underside of cage ribs
  const innerRibBounceMat = bank.ownMat(
    new THREE.MeshStandardMaterial({
      name: 'well_inner_rib_bounce',
      color: new THREE.Color(isReal ? '#9c547c' : '#b25e8c'),
      emissive: new THREE.Color('#c22da2'),
      emissiveIntensity: isReal ? 0.28 : 0.24,
      roughness: 0.48,
      metalness: 0.45,
      side: THREE.DoubleSide,
    }),
  );

  // Nozzle dark bronze-iron catching subtle magenta bounce light from plasma pool below
  const nozzleIronMat = makeIron(isReal ? '#4c404b' : '#594a58', isReal ? 0.58 : 0.56, isReal ? 0.58 : 0.34, 'well_nozzle_iron');

  const valveRedMat = bank.ownMat(
    new THREE.MeshStandardMaterial({
      name: 'well_valve_red_oxide',
      color: new THREE.Color(isReal ? '#98392e' : '#b24236'),
      roughness: isReal ? 0.56 : 0.48,
      metalness: isReal ? 0.24 : 0.14,
    }),
  );

  const innerLipMat = bank.ownMat(
    new THREE.MeshStandardMaterial({
      name: 'well_inner_caldera_wall',
      color: new THREE.Color('#4b3549'),
      emissive: new THREE.Color('#8f1e7e'),
      emissiveIntensity: 0.22,
      roughness: 0.65,
      metalness: 0.36,
      side: THREE.BackSide,
    }),
  );

  // Plasma pool textured emissive material (rich violet-magenta eddies!)
  const poolTex = createPlasmaPoolTextures(bank, style);
  const poolMat = bank.ownMat(
    new THREE.MeshStandardMaterial({
      name: 'well_plasma_pool',
      color: poolTex.map ? new THREE.Color('#ffffff') : new THREE.Color('#c93aa8'),
      ...(poolTex.map ? { map: poolTex.map } : {}),
      emissive: new THREE.Color('#cc2eaa'),
      ...(poolTex.emissiveMap ? { emissiveMap: poolTex.emissiveMap } : {}),
      emissiveIntensity: isReal ? 0.68 : 0.60,
      roughness: 0.18,
      metalness: 0.06,
    }),
  );
  const bubbleMat = makeGlowingSeamMat(
    bank,
    style,
    isReal ? '#f06ed8' : '#f682e0',
    '#cc2ca8',
    isReal ? 0.72 : 0.64,
    'well_plasma_bubble',
  );
  const ventGlowMat = makeGlowingSeamMat(
    bank,
    style,
    '#ffbcf2',
    '#e43ec2',
    isReal ? 1.05 : 0.90,
    'well_vent_glow',
  );

  const dialTex = createGaugeDialTexture(bank);
  const dialMat = bank.ownMat(
    new THREE.MeshStandardMaterial({
      name: 'well_gauge_dial',
      color: dialTex ? new THREE.Color('#ffffff') : new THREE.Color('#ede4cd'),
      ...(dialTex ? { map: dialTex } : {}),
      roughness: 0.42,
      metalness: 0.04,
    }),
  );

  // Batcher merges static base parts cleanly by material for lean VR draw calls
  const batch = new StaticBatcher();
  const mTmp = new THREE.Matrix4();
  const pTmp = new THREE.Vector3();
  const qTmp = new THREE.Quaternion();
  const eTmp = new THREE.Euler();
  const sTmp = new THREE.Vector3(1, 1, 1);
  const put = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    sx = 1,
    sy = 1,
    sz = 1,
    parentMat?: THREE.Matrix4,
  ) => {
    pTmp.set(x, y, z);
    eTmp.set(rx, ry, rz, 'YXZ');
    qTmp.setFromEuler(eTmp);
    sTmp.set(sx, sy, sz);
    mTmp.compose(pTmp, qTmp, sTmp);
    if (parentMat) mTmp.premultiply(parentMat);
    batch.add(geo, mat, mTmp);
  };

  // ---- 1. Heavy Octagonal Cast-Iron Wellhead Base ----
  const baseProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.67, 0.0),
    new THREE.Vector2(0.67, 0.052),
    new THREE.Vector2(0.635, 0.072),
    new THREE.Vector2(0.585, 0.320),
    new THREE.Vector2(0.618, 0.340),
    new THREE.Vector2(0.455, 0.340),
    new THREE.Vector2(0.0, 0.305),
  ];
  const baseGeo = bank.ownGeo(new THREE.LatheGeometry(baseProfile, 8, OCT_ROT));
  put(baseGeo, castIronMat);

  // ---- 2. Chunky Riveted Antique Machined-Brass Upper Octagonal Containment Collar ----
  const collarProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.612, 0.338),
    new THREE.Vector2(0.640, 0.354),
    new THREE.Vector2(0.642, 0.440),
    new THREE.Vector2(0.612, 0.466),
    new THREE.Vector2(0.494, 0.466),
    new THREE.Vector2(0.466, 0.446),
    new THREE.Vector2(0.466, 0.344),
  ];
  const collarGeo = bank.ownGeo(new THREE.LatheGeometry(collarProfile, 8, OCT_ROT));
  put(collarGeo, brassMat);

  // Recessed darker inner rim lip lining the caldera wall
  const innerLipGeo = bank.ownGeo(new THREE.CylinderGeometry(0.466, 0.458, 0.095, 8, 1, true));
  put(innerLipGeo, innerLipMat, 0, 0.398, 0, 0, OCT_ROT, 0);

  // Shared geometries for feet, pilasters, rivets
  const footGeo = bank.ownGeo(new THREE.BoxGeometry(0.145, 0.068, 0.185));
  const footSlopeGeo = bank.ownGeo(new THREE.BoxGeometry(0.105, 0.044, 0.155));
  // Local +X = radial outward; Box(depthRadial, height, widthTangential) so Z-rot leans straight INWARD!
  const pilasterGeo = bank.ownGeo(new THREE.BoxGeometry(0.068, 0.252, 0.118));
  const pilasterCapGeo = bank.ownGeo(new THREE.BoxGeometry(0.086, 0.042, 0.132));
  const rivetSmallGeo = bank.ownGeo(makeStudGeo(0.017, 0.015, 4, true));
  rivetSmallGeo.rotateY(Math.PI / 4);
  const rivetBoltGeo = bank.ownGeo(makeStudGeo(0.022, 0.022, 4));
  rivetBoltGeo.rotateY(Math.PI / 4);
  const seamStripGeo = bank.ownGeo(new THREE.BoxGeometry(0.024, 0.092, 0.030));

  const cosOct = Math.cos(Math.PI / 8);
  const footDist = 0.652;
  const wallApothemMid = 0.558;
  const collarApothem = 0.640 * cosOct; // ~0.591m

  for (const ang of ALL_FACE_ANGLES) {
    const faceMat = new THREE.Matrix4().makeRotationY(ang);
    const isCardinal = CARDINAL_ANGLES.some((ca) => Math.abs(ca - ang) < 0.05);

    // Bolted mounting foot seated flush at y = 0
    put(footGeo, castIronMat, footDist, 0.034, 0, 0, 0, 0, 1, 1, 1, faceMat);
    put(footSlopeGeo, ironDarkMat, footDist - 0.030, 0.072, 0, 0, 0, 0, 1, 1, 1, faceMat);
    put(rivetBoltGeo, brassDarkMat, footDist + 0.016, 0.068, 0, 0, 0, 0, 1, 1, 1, faceMat);

    // Radially sloped vertical cast-iron buttress pilaster leaning INWARD (+0.16 rad around +Z tilts +Y -> -X!)
    const isGaugeFace = Math.abs(ang - Math.PI / 2) < 0.05 || Math.abs(ang - (Math.PI * 3) / 2) < 0.05;
    if (isGaugeFace) {
      // Stop pilaster cleanly below the centered analog pressure gauge!
      put(pilasterGeo, ironDarkMat, wallApothemMid + 0.026, 0.160, 0, 0, 0, 0.16, 1, 0.72, 1, faceMat);
      put(pilasterCapGeo, castIronMat, wallApothemMid + 0.014, 0.258, 0, 0, 0, 0, 1, 1, 1, faceMat);
      put(rivetBoltGeo, brassDarkMat, wallApothemMid + 0.052, 0.205, 0, 0, 0, -Math.PI / 2, 1, 1, 1, faceMat);
    } else {
      put(pilasterGeo, ironDarkMat, wallApothemMid + 0.022, 0.188, 0, 0, 0, 0.16, 1, 1, 1, faceMat);
      put(pilasterCapGeo, castIronMat, wallApothemMid + 0.008, 0.305, 0, 0, 0, 0, 1, 1, 1, faceMat);
      put(rivetBoltGeo, brassDarkMat, wallApothemMid + 0.044, 0.258, 0, 0, 0, -Math.PI / 2, 1, 1, 1, faceMat);
    }

    // Crisp riveted brass collar plates on open cardinal faces
    if (isCardinal) {
      for (const zOff of [-0.175, -0.115, 0.115, 0.175]) {
        put(rivetSmallGeo, brassDarkMat, collarApothem + 0.001, 0.422, zOff, 0, 0, -Math.PI / 2, 1, 1, 1, faceMat);
      }
      for (const zOff of [-0.175, 0.175]) {
        put(rivetSmallGeo, brassDarkMat, collarApothem + 0.001, 0.376, zOff, 0, 0, -Math.PI / 2, 1, 1, 1, faceMat);
      }
    }
  }

  // Brass corner seam divider strips on the collar edges
  for (let i = 0; i < 8; i++) {
    const a = OCT_ROT + (i * Math.PI) / 4;
    const r = 0.634;
    put(seamStripGeo, brassDarkMat, Math.cos(a) * r, 0.400, Math.sin(a) * r, 0, -a, 0);
  }

  // ---- 3. Central Ribbed Tapered Geyser Vent Nozzle ----
  const nozzleBaseProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.246, 0.335),
    new THREE.Vector2(0.246, 0.382),
    new THREE.Vector2(0.222, 0.422),
    new THREE.Vector2(0.198, 0.436),
  ];
  put(bank.ownGeo(new THREE.LatheGeometry(nozzleBaseProfile, 12)), brassDarkMat);

  const nozzleBodyProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.200, 0.430),
    new THREE.Vector2(0.184, 0.468),
    new THREE.Vector2(0.148, 0.696),
    new THREE.Vector2(0.132, 0.715),
  ];
  put(bank.ownGeo(new THREE.LatheGeometry(nozzleBodyProfile, 12)), nozzleIronMat);

  const nozzleRimProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.128, 0.692),
    new THREE.Vector2(0.152, 0.706),
    new THREE.Vector2(0.152, 0.752),
    new THREE.Vector2(0.135, 0.766),
    new THREE.Vector2(0.098, 0.766),
    new THREE.Vector2(0.090, 0.750),
    new THREE.Vector2(0.088, 0.680),
  ];
  put(bank.ownGeo(new THREE.LatheGeometry(nozzleRimProfile, 12)), brassMat);

  // Subtle magenta inner crater glow cylinder inside mouth rim
  const craterHaloGeo = bank.ownGeo(new THREE.CylinderGeometry(0.094, 0.086, 0.056, 12, 1, true));
  const craterHaloMat = bank.ownMat(
    new THREE.MeshStandardMaterial({
      name: 'vent_inner_glow_wall',
      color: new THREE.Color('#ff9ce9'),
      emissive: new THREE.Color('#e238be'),
      emissiveIntensity: 0.96,
      roughness: 0.2,
      side: THREE.BackSide,
    }),
  );
  put(craterHaloGeo, craterHaloMat, 0, 0.736, 0);

  // 6 vertical cooling / reinforcement ribs bridging base flange to upper mouth lip
  const ribShape = new THREE.Shape();
  ribShape.moveTo(0.155, 0.425);
  ribShape.lineTo(0.222, 0.425);
  ribShape.lineTo(0.194, 0.485);
  ribShape.lineTo(0.168, 0.695);
  ribShape.lineTo(0.132, 0.710);
  ribShape.lineTo(0.155, 0.425);
  const nozzleRibGeo = bank.ownGeo(
    new THREE.ExtrudeGeometry(ribShape, { depth: 0.036, bevelEnabled: false }),
  );
  nozzleRibGeo.translate(0, 0, -0.018);

  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6 + Math.PI / 6;
    const rMat = new THREE.Matrix4().makeRotationY(a);
    put(nozzleRibGeo, brassDarkMat, 0, 0, 0, 0, 0, 0, 1, 1, 1, rMat);
    put(rivetSmallGeo, brassMat, 0.226, 0.402, 0, 0, 0, -Math.PI / 2, 1, 1, 1, rMat);
  }

  // ---- 4. 4 Inward-Curving Beveled Machined-Brass Containment Cage Ribs ----
  const cageRibGeo = bank.ownGeo(makeCageRibExtrudeGeo(0.042));
  const cageBounceGeo = bank.ownGeo(makeInnerRibBounceGeo(0.032));

  // Heavy bolted brass clamp bracket straddling the diagonal collar rim (clean 8-pt U-strap)
  const bracketShape = new THREE.Shape();
  bracketShape.moveTo(0.598, 0.314);
  bracketShape.lineTo(0.638, 0.326);
  bracketShape.lineTo(0.638, 0.494);
  bracketShape.lineTo(0.432, 0.494);
  bracketShape.lineTo(0.432, 0.402);
  bracketShape.lineTo(0.464, 0.402);
  bracketShape.lineTo(0.464, 0.456);
  bracketShape.lineTo(0.598, 0.456);
  bracketShape.closePath();
  const bracketGeo = bank.ownGeo(
    new THREE.ExtrudeGeometry(bracketShape, { depth: 0.146, bevelEnabled: false }),
  );
  bracketGeo.translate(0, 0, -0.073);

  for (let i = 0; i < DIAGONAL_ANGLES.length; i++) {
    const a = DIAGONAL_ANGLES[i]!;
    const rMat = new THREE.Matrix4().makeRotationY(a);
    put(bracketGeo, brassMat, 0, 0, 0, 0, 0, 0, 1, 1, 1, rMat);
    for (const zOff of [-0.042, 0.042]) {
      put(rivetSmallGeo, brassDarkMat, 0.638, 0.415, zOff, 0, 0, -Math.PI / 2, 1, 1, 1, rMat);
      put(rivetSmallGeo, brassDarkMat, 0.638, 0.352, zOff, 0, 0, -Math.PI / 2, 1, 1, 1, rMat);
    }
    put(cageRibGeo, brassMat, 0, 0, 0, 0, 0, 0, 1, 1, 1, rMat);
    put(cageBounceGeo, innerRibBounceMat, 0, 0, 0, 0, 0, 0, 1, 1, 1, rMat);
  }

  // ---- 5. 2 Opposite Flanged Machined-Brass Manifold Pipe Elbows (+X and -X) ----
  const pipeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.565, 0.305, 0),
    new THREE.Vector3(0.710, 0.305, 0),
    new THREE.Vector3(0.790, 0.295, 0),
    new THREE.Vector3(0.835, 0.245, 0),
    new THREE.Vector3(0.840, 0.165, 0),
    new THREE.Vector3(0.840, 0.036, 0),
  ]);
  const pipeGeo = bank.ownGeo(new THREE.TubeGeometry(pipeCurve, 7, 0.048, 7, false));
  const wallFlangeGeo = bank.ownGeo(new THREE.CylinderGeometry(0.088, 0.088, 0.038, 6));
  const collarRingGeo = bank.ownGeo(new THREE.CylinderGeometry(0.070, 0.070, 0.032, 6));
  const floorFlangeGeo = bank.ownGeo(new THREE.CylinderGeometry(0.092, 0.098, 0.042, 8));
  const stemGeo = bank.ownGeo(new THREE.CylinderGeometry(0.015, 0.017, 0.125, 6));
  const stemNutGeo = bank.ownGeo(new THREE.CylinderGeometry(0.032, 0.034, 0.030, 6));
  const wheelRimGeo = bank.ownGeo(new THREE.TorusGeometry(0.074, 0.013, 4, 10));
  const spokeGeo = bank.ownGeo(new THREE.BoxGeometry(0.146, 0.012, 0.014));
  const wheelHubGeo = bank.ownGeo(new THREE.CylinderGeometry(0.020, 0.022, 0.024, 6));

  for (const side of [1, -1]) {
    const pMat = new THREE.Matrix4().makeRotationY(side > 0 ? 0 : Math.PI);
    put(wallFlangeGeo, brassDarkMat, 0.592, 0.305, 0, 0, 0, Math.PI / 2, 1, 1, 1, pMat);
    put(pipeGeo, brassMat, 0, 0, 0, 0, 0, 0, 1, 1, 1, pMat);
    put(collarRingGeo, brassDarkMat, 0.708, 0.305, 0, 0, 0, Math.PI / 2, 1, 1, 1, pMat);
    put(collarRingGeo, brassDarkMat, 0.840, 0.132, 0, 0, 0, 0, 1, 1, 1, pMat);
    put(floorFlangeGeo, brassDarkMat, 0.840, 0.021, 0, 0, 0, 0, 1, 1, 1, pMat);
    for (let bi = 0; bi < 4; bi++) {
      const ba = (bi * Math.PI) / 2 + Math.PI / 4;
      put(
        rivetSmallGeo,
        brassMat,
        0.840 + Math.cos(ba) * 0.070,
        0.042,
        Math.sin(ba) * 0.070,
        0,
        0,
        0,
        1,
        1,
        1,
        pMat,
      );
    }
    put(stemNutGeo, brassDarkMat, 0.785, 0.348, 0, 0, 0, 0, 1, 1, 1, pMat);
    put(stemGeo, ironDarkMat, 0.785, 0.405, 0, 0, 0, 0, 1, 1, 1, pMat);
    put(wheelRimGeo, valveRedMat, 0.785, 0.466, 0, Math.PI / 2, 0, 0, 1, 1, 1, pMat);
    put(spokeGeo, valveRedMat, 0.785, 0.466, 0, 0, 0, 0, 1, 1, 1, pMat);
    put(spokeGeo, valveRedMat, 0.785, 0.466, 0, 0, Math.PI / 2, 0, 1, 1, 1, pMat);
    put(wheelHubGeo, brassDarkMat, 0.785, 0.466, 0, 0, 0, 0, 1, 1, 1, pMat);
  }

  // ---- 6. 2 Round Analog Brass Pressure Gauges (+Z and -Z) ----
  const gaugeStubGeo = bank.ownGeo(new THREE.CylinderGeometry(0.022, 0.024, 0.068, 6, 1, true));
  const gaugeBodyGeo = bank.ownGeo(new THREE.CylinderGeometry(0.068, 0.062, 0.036, 10));
  const gaugeBezelGeo = bank.ownGeo(new THREE.TorusGeometry(0.063, 0.009, 4, 10));
  const gaugeFaceGeo = bank.ownGeo(new THREE.CircleGeometry(0.056, 10));

  for (const side of [1, -1]) {
    const gMat = new THREE.Matrix4().makeRotationY(side > 0 ? 0 : Math.PI);
    put(gaugeStubGeo, brassDarkMat, 0, 0.348, 0.598, Math.PI / 2, 0, 0, 1, 1, 1, gMat);
    put(gaugeBodyGeo, brassMat, 0, 0.354, 0.626, Math.PI / 2, 0, 0, 1, 1, 1, gMat);
    put(gaugeBezelGeo, brassDarkMat, 0, 0.354, 0.644, 0, 0, 0, 1, 1, 1, gMat);
    put(gaugeFaceGeo, dialMat, 0, 0.354, 0.646, 0, 0, 0, 1, 1, 1, gMat);
  }

  // ---- 7. Raised Sculpted Bubble Blisters on Plasma Pool ----
  const bubbleSpecs: [number, number, number, number][] = [
    [0.32, 0.12, 0.054, 0.48],
    [-0.29, 0.18, 0.048, 0.52],
    [0.14, -0.31, 0.052, 0.46],
    [-0.18, -0.26, 0.042, 0.56],
    [0.24, -0.15, 0.038, 0.60],
    [-0.35, -0.05, 0.045, 0.50],
  ];
  const bubbleUnitGeo = bank.ownGeo(new THREE.SphereGeometry(1, 8, 2, 0, Math.PI * 2, 0, Math.PI * 0.5));
  for (const [bx, bz, br, ySquash] of bubbleSpecs) {
    put(bubbleUnitGeo, bubbleMat, bx, 0.350, bz, 0, 0, 0, br, br * ySquash, br);
  }

  // Flush all batched static base meshes into `base`
  batch.flush(base, bank, true, true);

  // ---- 8. Animated Pulsing Plasma Pool & Vent Crater Discs ----
  const poolGeo = bank.ownGeo(new THREE.CircleGeometry(0.478, 16));
  const poolMesh = new THREE.Mesh(poolGeo, poolMat);
  poolMesh.name = 'plasma_pool';
  poolMesh.position.y = 0.354;
  poolMesh.rotation.x = -Math.PI / 2;
  poolMesh.userData.pulseBase = isReal ? 0.68 : 0.60;
  poolMesh.userData.pulseAmp = 0.12;
  base.add(poolMesh);
  animPulses.push(poolMesh);

  const craterGeo = bank.ownGeo(new THREE.CircleGeometry(0.095, 12));
  const craterMesh = new THREE.Mesh(craterGeo, ventGlowMat);
  craterMesh.name = 'vent_mouth_glow';
  craterMesh.position.y = 0.718;
  craterMesh.rotation.x = -Math.PI / 2;
  craterMesh.userData.pulseBase = isReal ? 1.05 : 0.90;
  craterMesh.userData.pulseAmp = 0.22;
  base.add(craterMesh);
  animPulses.push(craterMesh);

  // ---- 9. Hero Floating Luminous Magenta Flux Orb (`parts.core`) ----
  const orbGroup = new THREE.Group();
  orbGroup.name = 'flux_orb';
  orbGroup.position.set(0, ORB_BASE_Y, 0);
  orbGroup.userData.bob = true;
  orbGroup.userData.baseY = ORB_BASE_Y;
  orbGroup.userData.bobAmp = ORB_BOB_AMP;
  orbGroup.userData.bobFreq = ORB_BOB_FREQ;

  const orbTex = createFluxOrbTexture(bank, style);

  // Soft luminous hot-pink inner core seamlessly melting into the outer plasma orb
  const innerCoreMat = bank.ownMat(
    new THREE.MeshStandardMaterial({
      name: 'flux_orb_inner_core',
      color: new THREE.Color('#ffccf6'),
      emissive: new THREE.Color('#ff7ce8'),
      emissiveIntensity: isReal ? 0.92 : 0.85,
      roughness: 0.20,
      metalness: 0.0,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    }),
  );
  const innerOrb = new THREE.Mesh(
    bank.ownGeo(new THREE.SphereGeometry(ORB_RADIUS * 0.58, 10, 7)),
    innerCoreMat,
  );
  innerOrb.name = 'flux_orb_inner';
  innerOrb.userData.pulseBase = isReal ? 0.92 : 0.85;
  innerOrb.userData.pulseAmp = 0.18;
  orbGroup.add(innerOrb);
  animPulses.push(innerOrb);

  // Rich glossy translucent magenta-violet outer energy shell (NO transmission — VR-safe!)
  const outerOrbMat = bank.ownMat(
    new THREE.MeshStandardMaterial({
      name: 'flux_orb_outer_shell',
      color: orbTex ? new THREE.Color('#ffffff') : new THREE.Color('#cf3cb8'),
      ...(orbTex ? { map: orbTex } : {}),
      emissive: new THREE.Color('#be28a8'),
      emissiveIntensity: isReal ? 0.68 : 0.62,
      roughness: 0.14,
      metalness: 0.04,
      transparent: true,
      opacity: isReal ? 0.80 : 0.84,
      depthWrite: false,
    }),
  );
  const outerOrb = new THREE.Mesh(
    bank.ownGeo(new THREE.SphereGeometry(ORB_RADIUS, 14, 10)),
    outerOrbMat,
  );
  outerOrb.name = 'flux_orb_outer';
  outerOrb.userData.pulseBase = isReal ? 0.68 : 0.62;
  outerOrb.userData.pulseAmp = 0.14;
  orbGroup.add(outerOrb);
  animPulses.push(outerOrb);

  core.add(orbGroup);
  animBobbers.push(orbGroup);

  seatRigBaseOnGround(root, 0);

  const parts: ForgeResourceParts = {
    base,
    core,
    animSpinners,
    animBobbers,
    animPulses,
  };

  let depletionFrac = 1.0;

  const update = (timeSec: number): void => {
    const f = depletionFrac;
    const baseY = 1.01 + (ORB_BASE_Y - 1.01) * f;
    orbGroup.userData.baseY = baseY;
    orbGroup.position.y = baseY + Math.sin(timeSec * ORB_BOB_FREQ) * ORB_BOB_AMP * (0.45 + 0.55 * f);
    outerOrb.rotation.y = timeSec * 0.52;
    outerOrb.rotation.x = Math.sin(timeSec * 0.7) * 0.16;

    const powerMul = 0.28 + 0.72 * f;
    for (let i = 0; i < animPulses.length; i++) {
      const m = animPulses[i]!;
      const mat = m.material;
      if (mat instanceof THREE.MeshStandardMaterial) {
        const pb = typeof m.userData.pulseBase === 'number' ? m.userData.pulseBase : 0.68;
        const pa = typeof m.userData.pulseAmp === 'number' ? m.userData.pulseAmp : 0.14;
        mat.emissiveIntensity = Math.max(0.08, (pb + Math.sin(timeSec * 2.6 + i * 0.9) * pa) * powerMul);
      }
    }
  };

  const setDepletion = (frac: number): void => {
    depletionFrac = clampDepletionFrac(frac);
    const orbScale = 0.34 + 0.66 * depletionFrac;
    orbGroup.scale.setScalar(orbScale);
    const baseY = 1.01 + (ORB_BASE_Y - 1.01) * depletionFrac;
    orbGroup.userData.baseY = baseY;
    orbGroup.position.y = baseY;
    const powerMul = 0.28 + 0.72 * depletionFrac;
    for (const m of animPulses) {
      const mat = m.material;
      if (mat instanceof THREE.MeshStandardMaterial) {
        const pb = typeof m.userData.pulseBase === 'number' ? m.userData.pulseBase : 0.68;
        mat.emissiveIntensity = pb * powerMul;
      }
    }
  };

  const setPose = (pose: string): void => {
    if (pose === 'depleted') {
      setDepletion(0.2);
      return;
    }
    if (pose === 'half') {
      setDepletion(0.55);
      return;
    }
    if (pose === 'active' || pose === 'idle' || pose === 'full' || !pose) {
      setDepletion(1.0);
      update(0);
    }
  };

  update(0);

  return {
    id: 'fluxwell_b',
    style,
    root,
    parts,
    update,
    setDepletion,
    setPose,
    dispose: () => bank.disposeAll(),
  };
}

export default buildFluxwellB;
