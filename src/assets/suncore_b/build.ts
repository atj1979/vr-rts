/**
 * Canonical 3D forge builder for `suncore_b` (Ember Core Relic).
 *
 * Dual-style (`'realistic'` | `'illustrated'`), Node-safe (no direct DOM assumptions),
 * zero `MeshPhysicalMaterial.transmission`, seated flush at `y = 0` inside a `[2, 2]` cell.
 *
 * Structural breakdown:
 * - `parts.base`: heavy stepped octagonal dark cast-iron & antique bronze pedestal,
 *   riveted bevel facets, raised riveted bronze drum collar with recessed dark basin well,
 *   8 radiating beveled bronze heat-sink cooling buttress fins with twin cooling slots,
 *   and twin vertical bronze gimbal fork pylons terminating in turned cylindrical trunnion
 *   pivot bearings cradling the outer armillary ring.
 * - `parts.core`: counter-rotating machined-brass outer & inner armillary rings with
 *   stepped beveled groove profiles and riveted trim ticks, cradling a blazing
 *   flat-faceted golden-amber solar core sphere with soft pulsing radial corona glow.
 */
import * as THREE from 'three';
import {
  heightCanvasToNormalTex,
  makeFacetedGeo,
  makeRawCanvas,
  mulberry32,
  wrapCanvasTex,
} from '../forge-kit.ts';
import {
  addPart,
  clampDepletionFrac,
  createResourceBank,
  seatRigBaseOnGround,
  type ForgeResourceOptions,
  type ForgeResourceParts,
  type ForgeResourceRig,
  type ForgeResourceStyle,
  type ResourceMaterialBank,
} from '../resource-forge-kit.ts';

const PIVOT_Y = 0.90;
const OUTER_RING_R = 0.535;
const OUTER_RING_INNER = 0.460;
const INNER_RING_R = 0.412;
const INNER_RING_INNER = 0.348;
const CORE_RADIUS = 0.268;

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function parseRgb(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
}

/**
 * Lightweight Node-safe geometry merger for static repeated details (rivets, ribs, studs)
 * so draw calls stay lean without extra module dependencies.
 */
function mergeGeometriesLocal(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.getAttribute('position').count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let vOffset = 0;
  for (const g of nonIndexed) {
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const pos = g.getAttribute('position');
    const nrm = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    const count = pos.count;
    for (let i = 0; i < count; i++) {
      const i3 = (vOffset + i) * 3;
      const i2 = (vOffset + i) * 2;
      positions[i3] = pos.getX(i);
      positions[i3 + 1] = pos.getY(i);
      positions[i3 + 2] = pos.getZ(i);
      normals[i3] = nrm.getX(i);
      normals[i3 + 1] = nrm.getY(i);
      normals[i3 + 2] = nrm.getZ(i);
      if (uv) {
        uvs[i2] = uv.getX(i);
        uvs[i2 + 1] = uv.getY(i);
      }
    }
    vOffset += count;
    g.dispose();
  }
  for (const g of geos) {
    if (g.index) g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  out.computeBoundingSphere();
  return out;
}

/** Creates an open-bottom low-poly bolt/rivet stud (`8` tris at 4 sides, crisp forged silhouette!). */
function makeRivetGeo(rTop: number, rBot: number, height: number, sides = 4): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(rTop, rBot, height, sides, 1, false);
  geo.translate(0, height * 0.5, 0);
  const src = geo.toNonIndexed();
  geo.dispose();
  const pos = src.getAttribute('position');
  const keepCount = sides * 3 * 3; // sides quads + top cap (drops hidden bottom cap)
  if (pos.count <= keepCount) return src;
  const kept = new Float32Array(keepCount * 3);
  const keptUv = new Float32Array(keepCount * 2);
  const uv = src.getAttribute('uv');
  for (let i = 0; i < keepCount; i++) {
    kept[i * 3] = pos.getX(i);
    kept[i * 3 + 1] = pos.getY(i);
    kept[i * 3 + 2] = pos.getZ(i);
    if (uv) {
      keptUv[i * 2] = uv.getX(i);
      keptUv[i * 2 + 1] = uv.getY(i);
    }
  }
  src.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(kept, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(keptUv, 2));
  out.computeVertexNormals();
  return out;
}

/**
 * Generates clean mottled forged metal PBR maps (antique olive-taupe bronze, machined brass,
 * or matte dark cast-iron) without distracting horizontal banding or oversized blotch rings.
 */
function makeWeatheredMetalMat(
  bank: ResourceMaterialBank,
  style: ForgeResourceStyle,
  baseHex: string,
  patinaHex: string,
  highlightHex: string,
  seed: number,
  options: {
    roughness: number;
    metalness: number;
    normalScale?: number;
    name: string;
    flatShading?: boolean;
    gritCount?: number;
  },
): THREE.MeshStandardMaterial {
  const isReal = style === 'realistic';
  const size = 256;
  const colRaw = makeRawCanvas(size);
  const hgtRaw = makeRawCanvas(size);
  const rghRaw = makeRawCanvas(size);

  let map: THREE.Texture | null = null;
  let normalMap: THREE.Texture | null = null;
  let roughnessMap: THREE.Texture | null = null;

  if (colRaw && hgtRaw && rghRaw) {
    const rand = mulberry32(seed);
    const [br, bg, bb] = parseRgb(baseHex);
    const [pr, pg, pb] = parseRgb(patinaHex);
    const [hr, hg, hb] = parseRgb(highlightHex);
    const cCtx = colRaw.ctx;
    const hCtx = hgtRaw.ctx;
    const rCtx = rghRaw.ctx;

    cCtx.fillStyle = `rgb(${br},${bg},${bb})`;
    cCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, size, size);
    const baseRByte = clampByte(options.roughness * 255);
    rCtx.fillStyle = `rgb(${baseRByte},${baseRByte},${baseRByte})`;
    rCtx.fillRect(0, 0, size, size);

    // Subtle organic tarnished patina & burnished wear mottling
    const blotches = isReal ? 110 : 48;
    for (let i = 0; i < blotches; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 14 + rand() * 44;
      const isDark = rand() < 0.46;
      const r = isDark ? pr : hr;
      const g = isDark ? pg : hg;
      const b = isDark ? pb : hb;
      const alpha = isReal ? 0.08 + rand() * 0.14 : 0.09 + rand() * 0.12;
      const grad = cCtx.createRadialGradient(x, y, 2, x, y, rad);
      grad.addColorStop(0, `rgba(${r},${g},${b},${alpha})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      cCtx.fillStyle = grad;
      cCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);

      const hShift = isDark ? 114 : 142;
      const hGrad = hCtx.createRadialGradient(x, y, 2, x, y, rad);
      hGrad.addColorStop(0, `rgba(${hShift},${hShift},${hShift},0.20)`);
      hGrad.addColorStop(1, 'rgba(128,128,128,0)');
      hCtx.fillStyle = hGrad;
      hCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);

      const rv = clampByte((options.roughness + (isDark ? 0.12 : -0.10)) * 255);
      const rGrad = rCtx.createRadialGradient(x, y, 2, x, y, rad);
      rGrad.addColorStop(0, `rgba(${rv},${rv},${rv},0.28)`);
      rGrad.addColorStop(1, `rgba(${baseRByte},${baseRByte},${baseRByte},0)`);
      rCtx.fillStyle = rGrad;
      rCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    // Fine isotropic cast-metal micro-grain + delicate random wear scratches
    if (isReal) {
      const grit = options.gritCount ?? 460;
      for (let i = 0; i < grit; i++) {
        const px = rand() * size;
        const py = rand() * size;
        const bright = rand() > 0.48;
        cCtx.fillStyle = bright
          ? `rgba(${hr},${hg},${hb},0.14)`
          : `rgba(${pr},${pg},${pb},0.18)`;
        cCtx.fillRect(px, py, 1.6, 1.6);
        hCtx.fillStyle = bright ? 'rgba(146,146,146,0.24)' : 'rgba(108,108,108,0.24)';
        hCtx.fillRect(px, py, 1.6, 1.6);
      }
      for (let i = 0; i < 42; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const ang = rand() * Math.PI * 2;
        const len = 5 + rand() * 18;
        cCtx.strokeStyle = `rgba(${hr},${hg},${hb},0.16)`;
        cCtx.lineWidth = 0.8;
        cCtx.beginPath();
        cCtx.moveTo(x, y);
        cCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
        cCtx.stroke();
      }
    }

    map = bank.ownTex(wrapCanvasTex(colRaw.canvas, true, 1, 1));
    normalMap = bank.ownTex(heightCanvasToNormalTex(hgtRaw.canvas, isReal ? 1.55 : 0.75, 1, 1));
    roughnessMap = bank.ownTex(wrapCanvasTex(rghRaw.canvas, false, 1, 1));
  }

  const ns = options.normalScale ?? (isReal ? 0.45 : 0.22);
  return bank.ownMat(
    new THREE.MeshStandardMaterial({
      name: options.name,
      color: map ? new THREE.Color('#ffffff') : new THREE.Color(baseHex),
      ...(map ? { map } : {}),
      ...(normalMap ? { normalMap, normalScale: new THREE.Vector2(ns, ns) } : {}),
      ...(roughnessMap ? { roughnessMap } : {}),
      roughness: options.roughness,
      metalness: options.metalness,
      flatShading: options.flatShading ?? false,
    }),
  );
}

/**
 * Generates an incandescent golden-yellow & warm amber cellular plasma material.
 * Tuned toward luminous gold (`#ffdf68` / `#ffbd20`) with subtle amber pockets (`#cf7406`)
 * and zero metallic specular glare.
 */
function makeSolarCoreMat(
  bank: ResourceMaterialBank,
  style: ForgeResourceStyle,
): THREE.MeshStandardMaterial {
  const isReal = style === 'realistic';
  const size = 256;
  const colRaw = makeRawCanvas(size);
  const emRaw = makeRawCanvas(size);

  let map: THREE.Texture | null = null;
  let emissiveMap: THREE.Texture | null = null;

  if (colRaw && emRaw) {
    const rand = mulberry32(55213);
    const cCtx = colRaw.ctx;
    const eCtx = emRaw.ctx;

    cCtx.fillStyle = '#f0a61c';
    cCtx.fillRect(0, 0, size, size);
    eCtx.fillStyle = '#d9880c';
    eCtx.fillRect(0, 0, size, size);

    // Radiant golden convection cells
    for (let i = 0; i < 52; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const rad = 16 + rand() * 32;
      const g1 = cCtx.createRadialGradient(cx, cy, 1, cx, cy, rad);
      g1.addColorStop(0, 'rgba(255,248,176,0.84)');
      g1.addColorStop(0.45, 'rgba(255,212,64,0.54)');
      g1.addColorStop(0.85, 'rgba(226,132,12,0.18)');
      g1.addColorStop(1, 'rgba(210,112,6,0)');
      cCtx.fillStyle = g1;
      cCtx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);

      const g2 = eCtx.createRadialGradient(cx, cy, 1, cx, cy, rad);
      g2.addColorStop(0, 'rgba(255,242,148,0.88)');
      g2.addColorStop(0.48, 'rgba(248,188,36,0.54)');
      g2.addColorStop(1, 'rgba(186,98,4,0)');
      eCtx.fillStyle = g2;
      eCtx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }

    // Warm amber marble pockets for crisp facet depth
    for (let i = 0; i < 30; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const rad = 10 + rand() * 20;
      const g = cCtx.createRadialGradient(cx, cy, 1, cx, cy, rad);
      g.addColorStop(0, 'rgba(198,98,6,0.40)');
      g.addColorStop(1, 'rgba(198,98,6,0)');
      cCtx.fillStyle = g;
      cCtx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }

    // Delicate organic plasma veins
    for (let i = 0; i < (isReal ? 44 : 26); i++) {
      let x = rand() * size;
      let y = rand() * size;
      let dir = rand() * Math.PI * 2;
      const steps = 7 + Math.floor(rand() * 8);
      const pts: [number, number][] = [[x, y]];
      for (let s = 0; s < steps; s++) {
        dir += (rand() - 0.5) * 1.4;
        x += Math.cos(dir) * (5 + rand() * 10);
        y += Math.sin(dir) * (5 + rand() * 10);
        pts.push([x, y]);
      }
      const stroke = (ctx: CanvasRenderingContext2D, color: string, width: number) => {
        ctx.beginPath();
        pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
      };
      stroke(cCtx, 'rgba(255,224,88,0.48)', 3.0);
      stroke(cCtx, 'rgba(255,252,202,0.82)', 1.2);
      stroke(eCtx, 'rgba(255,216,70,0.56)', 3.4);
      stroke(eCtx, 'rgba(255,248,190,0.86)', 1.3);
    }

    map = bank.ownTex(wrapCanvasTex(colRaw.canvas, true, 1, 1));
    emissiveMap = bank.ownTex(wrapCanvasTex(emRaw.canvas, true, 1, 1));
  }

  return bank.ownMat(
    new THREE.MeshStandardMaterial({
      name: 'solar_core_plasma',
      color: map ? new THREE.Color('#ffdf78') : new THREE.Color('#ffcf48'),
      ...(map ? { map } : {}),
      emissive: new THREE.Color('#ffb818'),
      ...(emissiveMap ? { emissiveMap } : {}),
      emissiveIntensity: isReal ? 0.90 : 0.85,
      roughness: 0.78,
      metalness: 0.0,
      vertexColors: true,
      flatShading: true,
    }),
  );
}

/** Soft radial glow texture for the solar corona sprite (zero hard polygonal edges!). */
function makeCoronaSpriteMat(bank: ResourceMaterialBank, style: ForgeResourceStyle): THREE.SpriteMaterial {
  const size = 128;
  const raw = makeRawCanvas(size);
  let map: THREE.Texture | null = null;
  if (raw) {
    const ctx = raw.ctx;
    ctx.clearRect(0, 0, size, size);
    const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.49);
    g.addColorStop(0, 'rgba(255, 232, 128, 0.70)');
    g.addColorStop(0.36, 'rgba(255, 192, 54, 0.34)');
    g.addColorStop(0.7, 'rgba(242, 138, 18, 0.10)');
    g.addColorStop(1, 'rgba(242, 118, 0, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    map = bank.ownTex(wrapCanvasTex(raw.canvas, true, 1, 1));
  }
  return bank.ownMat(
    new THREE.SpriteMaterial({
      name: 'solar_corona_sprite',
      ...(map ? { map } : {}),
      color: new THREE.Color('#ffd458'),
      transparent: true,
      opacity: style === 'realistic' ? 0.50 : 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
}

/** Flat-faceted icosahedron with seamless spherical UVs & per-facet golden-amber shading. */
function makeFacetedSolarCoreGeo(radius: number): THREE.BufferGeometry {
  const geo = makeFacetedGeo(new THREE.IcosahedronGeometry(radius, 1));
  const pos = geo.getAttribute('position');
  const uvs = new Float32Array(pos.count * 2);
  const colors = new Float32Array(pos.count * 3);
  const rand = mulberry32(9917);

  const cHot = new THREE.Color('#fff2a6');
  const cMid = new THREE.Color('#ffd244');
  const cDeep = new THREE.Color('#e08b10');
  const tmp = new THREE.Color();

  for (let t = 0; t < pos.count; t += 3) {
    const cx = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3;
    const cy = (pos.getY(t) + pos.getY(t + 1) + pos.getY(t + 2)) / 3;
    const cz = (pos.getZ(t) + pos.getZ(t + 1) + pos.getZ(t + 2)) / 3;
    const shade = 0.14 + rand() * 0.74 + (cy / radius) * 0.12 + (cz / radius) * 0.06;
    const s = Math.max(0, Math.min(1, shade));
    if (s < 0.5) tmp.copy(cDeep).lerp(cMid, s * 2);
    else tmp.copy(cMid).lerp(cHot, (s - 0.5) * 2);

    const faceU = 0.5 + Math.atan2(cz, cx) / (Math.PI * 2);
    for (let k = 0; k < 3; k++) {
      const idx = t + k;
      const vx = pos.getX(idx);
      const vy = pos.getY(idx);
      const vz = pos.getZ(idx);
      let u = 0.5 + Math.atan2(vz, vx) / (Math.PI * 2);
      const v = 0.5 + Math.asin(Math.max(-1, Math.min(1, vy / radius))) / Math.PI;
      if (u - faceU > 0.5) u -= 1;
      if (u - faceU < -0.5) u += 1;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;

      colors[idx * 3] = tmp.r;
      colors[idx * 3 + 1] = tmp.g;
      colors[idx * 3 + 2] = tmp.b;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Lean, crisp stepped chamfered machined-brass armillary ring (`LatheGeometry`).
 * 9-point cross-section profile gives razor-sharp flat bevel faces + recessed outer groove
 * at less than half the triangle count of a high-res profile!
 */
function makeMachinedRingGeo(
  rOuter: number,
  rInner: number,
  halfWidth: number,
  radialSegs: number,
  grooveDepth = 0.011,
): THREE.BufferGeometry {
  const ch = 0.010;
  const gw = halfWidth * 0.34;
  const rMidO = rOuter - grooveDepth;
  const pts = [
    new THREE.Vector2(rInner, -halfWidth + ch),
    new THREE.Vector2(rInner + ch, -halfWidth),
    new THREE.Vector2(rOuter - ch, -halfWidth),
    new THREE.Vector2(rOuter, -gw),
    new THREE.Vector2(rMidO, 0),
    new THREE.Vector2(rOuter, gw),
    new THREE.Vector2(rOuter - ch, halfWidth),
    new THREE.Vector2(rInner + ch, halfWidth),
    new THREE.Vector2(rInner, halfWidth - ch),
    new THREE.Vector2(rInner, -halfWidth + ch),
  ];
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  geo.computeVertexNormals();
  return geo;
}

/** Crisp stepped heat-sink buttress fin silhouette (`(radius, y)` plane around Y). */
function makeButtressFinShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0.425, 0.255);
  s.lineTo(0.688, 0.205);
  s.lineTo(0.688, 0.292);
  s.lineTo(0.625, 0.345);
  s.lineTo(0.552, 0.422);
  s.lineTo(0.495, 0.440);
  s.lineTo(0.425, 0.440);
  s.closePath();
  return s;
}

/** Extruded side profile of a single gimbal fork pylon (`+X` side). */
function makePylonShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0.575, 0.09);
  s.lineTo(0.805, 0.09);
  s.lineTo(0.805, 0.235);
  s.lineTo(0.756, 0.300);
  s.lineTo(0.742, 0.840);
  s.lineTo(0.700, 0.900);
  s.lineTo(0.642, 0.900);
  s.lineTo(0.620, 0.840);
  s.lineTo(0.624, 0.378);
  s.lineTo(0.575, 0.298);
  s.closePath();
  return s;
}

export function buildSuncoreB(opts?: ForgeResourceOptions): ForgeResourceRig {
  const style: ForgeResourceStyle = opts?.style === 'illustrated' ? 'illustrated' : 'realistic';
  const isReal = style === 'realistic';
  const bank = createResourceBank();

  const root = new THREE.Group();
  root.name = 'suncore_b';
  const base = new THREE.Group();
  base.name = 'base';
  const core = new THREE.Group();
  core.name = 'core';
  root.add(base, core);

  const animSpinners: THREE.Object3D[] = [];
  const animBobbers: THREE.Object3D[] = [];
  const animPulses: THREE.Mesh[] = [];

  // ── Materials (neutral antique olive-umber bronze & sandy machined brass!) ──
  const matIron = makeWeatheredMetalMat(
    bank,
    style,
    isReal ? '#414242' : '#4b4c4d',
    isReal ? '#292a2a' : '#333436',
    isReal ? '#5e6060' : '#696b6c',
    6011,
    {
      roughness: isReal ? 0.78 : 0.72,
      metalness: isReal ? 0.38 : 0.24,
      normalScale: isReal ? 0.36 : 0.16,
      gritCount: 380,
      name: 'cast_iron_base',
    },
  );
  const matBronze = makeWeatheredMetalMat(
    bank,
    style,
    isReal ? '#7c6950' : '#8a7559',
    isReal ? '#4c3f30' : '#584938',
    isReal ? '#a58e6e' : '#b29b7a',
    10247,
    {
      roughness: isReal ? 0.56 : 0.50,
      metalness: isReal ? 0.54 : 0.36,
      name: 'antique_bronze',
    },
  );
  const matBronzeDark = makeWeatheredMetalMat(
    bank,
    style,
    isReal ? '#564736' : '#63523f',
    isReal ? '#342a20' : '#3f3327',
    isReal ? '#7a664d' : '#877156',
    20351,
    {
      roughness: isReal ? 0.66 : 0.60,
      metalness: isReal ? 0.44 : 0.28,
      name: 'dark_bronze',
    },
  );
  const matBrass = makeWeatheredMetalMat(
    bank,
    style,
    isReal ? '#bda266' : '#cbb072',
    isReal ? '#7b653c' : '#8a7346',
    isReal ? '#e8d49c' : '#f0dda8',
    30917,
    {
      roughness: isReal ? 0.40 : 0.36,
      metalness: isReal ? 0.66 : 0.44,
      name: 'machined_brass',
    },
  );
  const matGroove = makeWeatheredMetalMat(
    bank,
    style,
    isReal ? '#4f402a' : '#5d4b32',
    isReal ? '#2f2518' : '#3a2e1e',
    isReal ? '#715c3c' : '#806845',
    40129,
    {
      roughness: 0.74,
      metalness: 0.40,
      name: 'ring_groove',
    },
  );
  const matSolarCore = makeSolarCoreMat(bank, style);
  const matCoronaSprite = makeCoronaSpriteMat(bank, style);

  const baseBronzeGeos: THREE.BufferGeometry[] = [];
  const baseDarkBronzeGeos: THREE.BufferGeometry[] = [];
  const baseBrassRivetGeos: THREE.BufferGeometry[] = [];
  const outerBrassStudGeos: THREE.BufferGeometry[] = [];
  const innerBrassStudGeos: THREE.BufferGeometry[] = [];

  const pushTransformed = (
    pool: THREE.BufferGeometry[],
    src: THREE.BufferGeometry,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    sx = 1,
    sy = 1,
    sz = 1,
    order: THREE.EulerOrder = 'XYZ',
  ) => {
    const g = src.clone();
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, order)),
      new THREE.Vector3(sx, sy, sz),
    );
    g.applyMatrix4(m);
    pool.push(g);
  };

  // ── A. Stepped Octagonal Pedestal Base ─────────────────────────────────────
  const OCT_YAW = Math.PI / 8;

  // Dark cast-iron ground skirt lip (y = 0 .. 0.096)
  const lipGeo = bank.ownGeo(new THREE.CylinderGeometry(0.902, 0.916, 0.068, 8));
  addPart(base, lipGeo, matIron, 0, 0.034, 0, 0, OCT_YAW, 0, 'oct_lip_lower');
  const lipBevelGeo = bank.ownGeo(new THREE.CylinderGeometry(0.865, 0.902, 0.028, 8));
  addPart(base, lipBevelGeo, matIron, 0, 0.082, 0, 0, OCT_YAW, 0, 'oct_lip_bevel');

  // Sloped antique-bronze octagonal armor deck (y = 0.095 .. 0.258)
  const deckGeo = bank.ownGeo(makeFacetedGeo(new THREE.CylinderGeometry(0.635, 0.855, 0.163, 8)));
  addPart(base, deckGeo, matBronze, 0, 0.1765, 0, 0, OCT_YAW, 0, 'oct_bronze_deck');

  // Matte dark cast-iron recessed octagonal deck step
  const stepGeo = bank.ownGeo(new THREE.CylinderGeometry(0.585, 0.625, 0.034, 8));
  addPart(base, stepGeo, matIron, 0, 0.270, 0, 0, OCT_YAW, 0, 'oct_inner_step');

  // 8 corner seam ribs along the sloped octagonal edges
  const seamRibProto = new THREE.BoxGeometry(0.036, 0.024, 0.276);
  const slopeAngle = Math.atan2(0.163, 0.855 - 0.635);
  for (let i = 0; i < 8; i++) {
    const a = OCT_YAW + (i / 8) * Math.PI * 2;
    const midR = 0.742;
    pushTransformed(
      baseDarkBronzeGeos,
      seamRibProto,
      Math.cos(a) * midR,
      0.184,
      Math.sin(a) * midR,
      slopeAngle,
      Math.PI / 2 - a,
      0,
      1,
      1,
      1,
      'YXZ',
    );
  }
  seamRibProto.dispose();

  // Brass rivets along every octagonal bevel facet (3 per facet, 4-sided lean studs!)
  const facetRivetProto = makeRivetGeo(0.016, 0.021, 0.020, 4);
  for (let i = 0; i < 8; i++) {
    const faceAngle = (i / 8) * Math.PI * 2;
    const nx = Math.cos(faceAngle);
    const nz = Math.sin(faceAngle);
    const tx = -nz;
    const tz = nx;
    const apothemBase = 0.818 * Math.cos(Math.PI / 8);
    for (const off of [-0.175, 0, 0.175]) {
      pushTransformed(
        baseBrassRivetGeos,
        facetRivetProto,
        nx * apothemBase + tx * off,
        0.130,
        nz * apothemBase + tz * off,
        slopeAngle,
        Math.PI / 2 - faceAngle,
        0,
        1,
        1,
        1,
        'YXZ',
      );
    }
  }
  facetRivetProto.dispose();

  // Raised circular riveted bronze drum collar (outward CCW winding!)
  const drumPts = [
    new THREE.Vector2(0.476, 0.258),
    new THREE.Vector2(0.476, 0.296),
    new THREE.Vector2(0.446, 0.305),
    new THREE.Vector2(0.446, 0.402),
    new THREE.Vector2(0.468, 0.415),
    new THREE.Vector2(0.464, 0.456),
    new THREE.Vector2(0.366, 0.456),
    new THREE.Vector2(0.376, 0.412),
    new THREE.Vector2(0.352, 0.298),
    new THREE.Vector2(0.0, 0.298),
  ];
  const drumGeo = bank.ownGeo(new THREE.LatheGeometry(drumPts, 18));
  addPart(base, drumGeo, matBronze, 0, 0, 0, 0, 0, 0, 'drum_collar');

  // Dark iron recessed basin floor & central stepped emitter hub puck
  const basinGeo = bank.ownGeo(new THREE.CylinderGeometry(0.348, 0.335, 0.014, 14));
  addPart(base, basinGeo, matIron, 0, 0.301, 0, 0, 0, 0, 'basin_floor');
  const hubRingGeo = bank.ownGeo(new THREE.CylinderGeometry(0.212, 0.242, 0.022, 10));
  addPart(base, hubRingGeo, matBronzeDark, 0, 0.316, 0, 0, 0, 0, 'basin_hub_ring');
  const hubCapGeo = bank.ownGeo(new THREE.CylinderGeometry(0.110, 0.142, 0.026, 8));
  addPart(base, hubCapGeo, matIron, 0, 0.334, 0, 0, 0, 0, 'basin_hub_cap');

  // Drum flange rivets (12 crisp top studs + 8 outer bolts)
  const smallRivetProto = makeRivetGeo(0.013, 0.016, 0.015, 4);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
    pushTransformed(
      baseBrassRivetGeos,
      smallRivetProto,
      Math.cos(a) * 0.416,
      0.456,
      Math.sin(a) * 0.416,
    );
  }
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 8 + (i / 8) * Math.PI * 2;
    pushTransformed(
      baseBrassRivetGeos,
      smallRivetProto,
      Math.cos(a) * 0.466,
      0.432,
      Math.sin(a) * 0.466,
      0,
      -a,
      -Math.PI / 2,
    );
  }
  smallRivetProto.dispose();

  // ── B. 8 Radiating Beveled Bronze Heat-Sink Cooling Buttress Fins ──────────
  const finShape = makeButtressFinShape();
  const finCoreProto = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.088,
    bevelEnabled: false,
  });
  finCoreProto.translate(0, 0, -0.044);

  const finRibProto = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.022,
    bevelEnabled: false,
  });
  finRibProto.translate(0, 0, -0.011);

  const finBoltProto = makeRivetGeo(0.014, 0.017, 0.016, 4);
  finBoltProto.rotateZ(-Math.PI / 2);

  for (let i = 0; i < 8; i++) {
    const ang = Math.PI / 8 + (i / 8) * Math.PI * 2;
    pushTransformed(baseDarkBronzeGeos, finCoreProto, 0, 0, 0, 0, ang, 0, 0.985, 0.975, 1);

    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    // Twin side bronze cheeks + recessed dark center slot (crisp heat-sink look, leaner tris!)
    for (const zOff of [-0.042, 0.042]) {
      pushTransformed(baseBronzeGeos, finRibProto, sin * zOff, 0, cos * zOff, 0, ang, 0);
    }
    pushTransformed(
      baseBrassRivetGeos,
      finBoltProto,
      cos * 0.688,
      0.248,
      -sin * 0.688,
      0,
      ang,
      0,
    );
  }
  finCoreProto.dispose();
  finRibProto.dispose();
  finBoltProto.dispose();

  // ── C. Twin Vertical Bronze Gimbal Fork Pylons & Trunnion Bearings ─────────
  const pylonShape = makePylonShape();
  const pylonGeo = bank.ownGeo(
    new THREE.ExtrudeGeometry(pylonShape, {
      depth: 0.148,
      bevelEnabled: true,
      bevelThickness: 0.010,
      bevelSize: 0.009,
      bevelSegments: 1,
    }),
  );
  pylonGeo.translate(0, 0, -0.074);

  const pylonPanelProto = new THREE.BoxGeometry(0.022, 0.44, 0.086);
  const pylonFootCapProto = new THREE.BoxGeometry(0.032, 0.125, 0.194);
  const pylonRivetProto = makeRivetGeo(0.015, 0.018, 0.018, 4);
  pylonRivetProto.rotateZ(-Math.PI / 2);

  // Turned cylindrical trunnion bearing housings (X-axis)
  const bearingDrumGeo = bank.ownGeo(new THREE.CylinderGeometry(0.106, 0.106, 0.165, 12));
  bearingDrumGeo.rotateZ(Math.PI / 2);
  const bearingRimGeo = bank.ownGeo(new THREE.CylinderGeometry(0.082, 0.090, 0.042, 10));
  bearingRimGeo.rotateZ(Math.PI / 2);
  const bearingCapGeo = bank.ownGeo(new THREE.CylinderGeometry(0.045, 0.052, 0.036, 8));
  bearingCapGeo.rotateZ(Math.PI / 2);
  const bearingStubGeo = bank.ownGeo(new THREE.CylinderGeometry(0.068, 0.076, 0.072, 8));
  bearingStubGeo.rotateZ(Math.PI / 2);

  for (const side of [-1, 1] as const) {
    const ry = side < 0 ? Math.PI : 0;
    const s = side;
    addPart(base, pylonGeo, matBronze, 0, 0, 0, 0, ry, 0, side < 0 ? 'pylon_left' : 'pylon_right');
    pushTransformed(baseDarkBronzeGeos, pylonPanelProto, s * 0.742, 0.565, 0);
    pushTransformed(baseDarkBronzeGeos, pylonFootCapProto, s * 0.798, 0.165, 0);
    pushTransformed(baseBrassRivetGeos, pylonRivetProto, s * 0.812, 0.165, -0.058, 0, ry, 0);
    pushTransformed(baseBrassRivetGeos, pylonRivetProto, s * 0.812, 0.165, 0.058, 0, ry, 0);
    pushTransformed(baseBrassRivetGeos, pylonRivetProto, s * 0.752, 0.735, 0, 0, ry, 0);

    addPart(base, bearingDrumGeo, matBronze, s * 0.688, PIVOT_Y, 0);
    addPart(base, bearingRimGeo, matBrass, s * 0.778, PIVOT_Y, 0);
    addPart(base, bearingCapGeo, matIron, s * 0.812, PIVOT_Y, 0);
    addPart(base, bearingStubGeo, matBrass, s * 0.604, PIVOT_Y, 0);
  }
  pylonPanelProto.dispose();
  pylonFootCapProto.dispose();
  pylonRivetProto.dispose();

  addPart(base, bank.ownGeo(mergeGeometriesLocal(baseBronzeGeos)), matBronze, 0, 0, 0, 0, 0, 0, 'fins_bronze_merged');
  addPart(
    base,
    bank.ownGeo(mergeGeometriesLocal(baseDarkBronzeGeos)),
    matBronzeDark,
    0,
    0,
    0,
    0,
    0,
    0,
    'trim_dark_bronze_merged',
  );
  addPart(
    base,
    bank.ownGeo(mergeGeometriesLocal(baseBrassRivetGeos)),
    matBrass,
    0,
    0,
    0,
    0,
    0,
    0,
    'base_rivets_merged',
  );

  // ── D. Armillary Rings (counter-rotating around clean gimbal axes) ─────────
  const outerRingAnchor = new THREE.Group();
  outerRingAnchor.name = 'outer_ring_anchor';
  outerRingAnchor.position.set(0, PIVOT_Y, 0);
  core.add(outerRingAnchor);

  const outerSpin = new THREE.Group();
  outerSpin.name = 'outer_ring_spin';
  outerSpin.userData.spin = 0.85;
  outerRingAnchor.add(outerSpin);
  animSpinners.push(outerSpin);

  const outerRingGeo = bank.ownGeo(makeMachinedRingGeo(OUTER_RING_R, OUTER_RING_INNER, 0.048, 24, 0.011));
  outerRingGeo.rotateX(Math.PI / 2);
  addPart(outerSpin, outerRingGeo, matBrass, 0, 0, 0, 0, 0, 0, 'outer_armillary_ring');

  const outerGrooveGeo = bank.ownGeo(new THREE.TorusGeometry(OUTER_RING_R - 0.0085, 0.0085, 3, 20));
  addPart(outerSpin, outerGrooveGeo, matGroove, 0, 0, 0, 0, 0, 0, 'outer_groove_band');

  const outerStudProto = makeRivetGeo(0.012, 0.014, 0.014, 4);
  const outerMidR = (OUTER_RING_R + OUTER_RING_INNER) * 0.5;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const sx = Math.cos(a) * outerMidR;
    const sy = Math.sin(a) * outerMidR;
    pushTransformed(outerBrassStudGeos, outerStudProto, sx, sy, 0.048, Math.PI / 2, 0, 0);
    pushTransformed(outerBrassStudGeos, outerStudProto, sx, sy, -0.048, -Math.PI / 2, 0, 0);
  }
  outerStudProto.dispose();
  const lugProto = new THREE.CylinderGeometry(0.044, 0.052, 0.036, 8);
  lugProto.rotateZ(Math.PI / 2);
  pushTransformed(outerBrassStudGeos, lugProto, OUTER_RING_R + 0.008, 0, 0);
  pushTransformed(outerBrassStudGeos, lugProto, -(OUTER_RING_R + 0.008), 0, 0);
  lugProto.dispose();
  addPart(
    outerSpin,
    bank.ownGeo(mergeGeometriesLocal(outerBrassStudGeos)),
    matBrass,
    0,
    0,
    0,
    0,
    0,
    0,
    'outer_ring_hardware',
  );

  // Inner tilted armillary ring (static tilt parent + counter-rotating innerSpin)
  const tiltInner = new THREE.Group();
  tiltInner.name = 'inner_ring_tilt';
  tiltInner.position.set(0, PIVOT_Y, 0);
  tiltInner.rotation.set(0.46, 0, -0.44);
  core.add(tiltInner);

  const innerSpin = new THREE.Group();
  innerSpin.name = 'inner_ring_spin';
  innerSpin.userData.spin = -1.25;
  tiltInner.add(innerSpin);
  animSpinners.push(innerSpin);

  const innerRingGeo = bank.ownGeo(makeMachinedRingGeo(INNER_RING_R, INNER_RING_INNER, 0.037, 20, 0.009));
  addPart(innerSpin, innerRingGeo, matBrass, 0, 0, 0, 0, 0, 0, 'inner_armillary_ring');

  const innerGrooveGeo = bank.ownGeo(new THREE.TorusGeometry(INNER_RING_R - 0.007, 0.007, 3, 18));
  innerGrooveGeo.rotateX(Math.PI / 2);
  addPart(innerSpin, innerGrooveGeo, matGroove, 0, 0, 0, 0, 0, 0, 'inner_groove_band');

  const innerStudProto = makeRivetGeo(0.010, 0.012, 0.012, 4);
  const innerMidR = (INNER_RING_R + INNER_RING_INNER) * 0.5;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const sx = Math.cos(a) * innerMidR;
    const sz = Math.sin(a) * innerMidR;
    pushTransformed(innerBrassStudGeos, innerStudProto, sx, 0.037, sz, 0, 0, 0);
    pushTransformed(innerBrassStudGeos, innerStudProto, sx, -0.037, sz, Math.PI, 0, 0);
  }
  innerStudProto.dispose();
  const innerLugProto = new THREE.CylinderGeometry(0.022, 0.026, 0.030, 6);
  innerLugProto.rotateZ(Math.PI / 2);
  pushTransformed(innerBrassStudGeos, innerLugProto, INNER_RING_R + 0.007, 0, 0);
  pushTransformed(innerBrassStudGeos, innerLugProto, -(INNER_RING_R + 0.007), 0, 0);
  innerLugProto.dispose();
  addPart(
    innerSpin,
    bank.ownGeo(mergeGeometriesLocal(innerBrassStudGeos)),
    matBrass,
    0,
    0,
    0,
    0,
    0,
    0,
    'inner_ring_hardware',
  );

  // ── E. Hero Faceted Golden Solar Core + Soft Radial Corona Glow ───────────
  const coreGroup = new THREE.Group();
  coreGroup.name = 'solar_core_bob';
  coreGroup.position.set(0, PIVOT_Y, 0);
  coreGroup.userData.bob = true;
  coreGroup.userData.baseY = PIVOT_Y;
  coreGroup.userData.bobAmp = 0.025;
  coreGroup.userData.bobFreq = 2.0;
  core.add(coreGroup);
  animBobbers.push(coreGroup);

  const solarGeo = bank.ownGeo(makeFacetedSolarCoreGeo(CORE_RADIUS));
  const solarMesh = new THREE.Mesh(solarGeo, matSolarCore);
  solarMesh.name = 'solar_core_sphere';
  solarMesh.castShadow = false;
  solarMesh.receiveShadow = false;
  solarMesh.userData.pulseBase = isReal ? 0.90 : 0.85;
  solarMesh.userData.pulseAmp = 0.14;
  coreGroup.add(solarMesh);
  animPulses.push(solarMesh);

  const coronaSprite = new THREE.Sprite(matCoronaSprite);
  coronaSprite.name = 'solar_corona_halo';
  coronaSprite.scale.set(0.82, 0.82, 1);
  coreGroup.add(coronaSprite);

  seatRigBaseOnGround(root, 0);

  const parts: ForgeResourceParts = {
    base,
    core,
    animSpinners,
    animBobbers,
    animPulses,
  };

  let depletionFrac = 1;

  function setDepletion(frac: number): void {
    depletionFrac = clampDepletionFrac(frac);
    const s = 0.25 + 0.75 * depletionFrac;
    coreGroup.scale.setScalar(s);
    const baseI = isReal ? 0.90 : 0.85;
    matSolarCore.emissiveIntensity = baseI * (0.28 + 0.72 * depletionFrac);
    matCoronaSprite.opacity = (isReal ? 0.50 : 0.42) * depletionFrac;
  }

  function update(timeSec: number): void {
    const rateScale = 0.3 + 0.7 * depletionFrac;
    for (const obj of animSpinners) {
      const rate = typeof obj.userData.spin === 'number' ? obj.userData.spin : 1.0;
      obj.rotation.y = timeSec * rate * rateScale;
    }
    const baseY = typeof coreGroup.userData.baseY === 'number' ? coreGroup.userData.baseY : PIVOT_Y;
    const amp = typeof coreGroup.userData.bobAmp === 'number' ? coreGroup.userData.bobAmp : 0.025;
    const freq = typeof coreGroup.userData.bobFreq === 'number' ? coreGroup.userData.bobFreq : 2.0;
    coreGroup.position.y = baseY + Math.sin(timeSec * freq) * amp;

    solarMesh.rotation.y = timeSec * 0.22;

    const pulseBase = (solarMesh.userData.pulseBase as number) * (0.28 + 0.72 * depletionFrac);
    const pulseAmp = (solarMesh.userData.pulseAmp as number) * depletionFrac;
    matSolarCore.emissiveIntensity = Math.max(0.18, pulseBase + Math.sin(timeSec * 2.6) * pulseAmp);
    matCoronaSprite.opacity =
      (isReal ? 0.50 : 0.42) * depletionFrac * (0.86 + Math.sin(timeSec * 2.6) * 0.2);
  }

  function setPose(pose: string): void {
    if (pose === 'depleted') {
      setDepletion(0.2);
    } else if (pose === 'partial') {
      setDepletion(0.55);
    } else {
      setDepletion(1.0);
    }
    update(0);
  }

  return {
    id: 'suncore_b',
    style,
    root,
    parts,
    update,
    setDepletion,
    setPose,
    dispose: () => bank.disposeAll(),
  };
}

export default buildSuncoreB;
