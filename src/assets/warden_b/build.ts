/**
 * Warden B (Aegis Warden) — High-detail sculpted, dual-style, animation-ready
 * Three.js ancient sentinel construct (Pass 3 hero polish).
 *
 * Pass 3 highlights:
 * - Indexed smooth `makeSmoothLimbGeo` (24 radial segs, shared vertices) so thighs,
 *   greaves, waist, torso, biceps, and vambraces shade like silky sculpted armor
 *   with ZERO vertical barrel striping or Sobel tessellation artifacts.
 * - Full-wrap closed `LatheGeometry` two-tier bronze pauldrons hugging deltoid
 *   ball drums seamlessly (zero open clam edges or floating underside gaps).
 * - Sleek, elongated sculpted bronze knight helmet with flush dorsal keel,
 *   recessed single unified emerald-jade V-chevron eye slit (zero protruding
 *   goggles), smooth swept occiput (zero rear flap), and framed temple ear discs.
 * - Broad floating 3-segment bronze-gold halo crest scaled accurately to shoulder
 *   width with clear daylight above pauldrons, thin chamfered profile, and soft
 *   translucent emerald inner energy arc.
 * - Tapered curved blade-ribs wrapping a proud faceted emerald-jade crystal heart
 *   continuously around a solid V-tapered dark slate torso into contoured dorsal
 *   scapulae with 5 graduated emerald spine nodes.
 * - Proudly visible faceted emerald diamond gems inlaid in bronze bezels on both
 *   outer forearm gauntlets + sleek luminous faceted diamond crystal lances.
 * - Rounded upper thighs hugging spherical hip drums inside sculpted bronze hip
 *   tassets (zero horizontal daylight gap), recessed rear calf hydraulic pistons
 *   (`name = 'piston'`), and hefty tripod talon feet (2 front + 1 rear) flush on y = 0.
 */
import * as THREE from 'three';
import {
  addMesh,
  createPistonTracker,
  disposeForgeRig,
  heightCanvasToNormalTex,
  makeCrystalTex,
  makeFacetedGeo,
  makeGlowTex,
  makeRawCanvas,
  makeRealisticSteelPBR,
  mulberry32,
  normalizeBoxUV,
  wrapCanvasTex,
  type ForgeUnitOptions,
  type ForgeUnitRig,
  type ForgeUnitStyle,
  type PBRMapSet,
} from '../forge-kit.ts';

export type WardenBPose = 'turnaround' | 'idle' | 'awaken' | 'channel' | 'attack';

export interface WardenBJoints extends Record<string, THREE.Object3D> {
  pelvis: THREE.Group;
  waist: THREE.Group;
  torso: THREE.Group;
  heart: THREE.Group;
  head: THREE.Group;
  halo: THREE.Group;
  haloTop: THREE.Group;
  haloWingL: THREE.Group;
  haloWingR: THREE.Group;
  haloRing: THREE.Group;
  shoulderL: THREE.Group;
  upperArmL: THREE.Group;
  forearmL: THREE.Group;
  lanceL: THREE.Group;
  handL: THREE.Group;
  shoulderR: THREE.Group;
  upperArmR: THREE.Group;
  forearmR: THREE.Group;
  lanceR: THREE.Group;
  handR: THREE.Group;
  thighL: THREE.Group;
  shinL: THREE.Group;
  footL: THREE.Group;
  thighR: THREE.Group;
  shinR: THREE.Group;
  footR: THREE.Group;
}

export type WardenBRig = ForgeUnitRig<WardenBJoints>;

export interface WardenBFxMaterials {
  eye: THREE.MeshStandardMaterial;
  heartOuter: THREE.MeshStandardMaterial;
  heartCore: THREE.MeshStandardMaterial;
  lanceOuter: THREE.MeshStandardMaterial;
  lanceCore: THREE.MeshStandardMaterial;
  haloGlow: THREE.MeshStandardMaterial;
  spineGlow: THREE.MeshStandardMaterial;
}

// ============================================================
// NODE-SAFE ANTIQUE BRONZE & CARVED SLATE TEXTURES
// ============================================================

function makeIllustratedBronze(seed: number, trim = false): THREE.Texture | null {
  const raw = makeRawCanvas(512);
  if (!raw) return null;
  const { canvas, ctx } = raw;
  const s = 512;
  const rand = mulberry32(seed);

  // Rich antique aged bronze-gold (#c49844 target with cool-umber depth, zero mustard plastic)
  const base = ctx.createLinearGradient(0, 0, 0, s);
  if (trim) {
    base.addColorStop(0.0, '#cfae6a');
    base.addColorStop(0.5, '#b68e42');
    base.addColorStop(1.0, '#7d5f29');
  } else {
    base.addColorStop(0.0, '#c8a35c');
    base.addColorStop(0.45, '#ae863c');
    base.addColorStop(0.84, '#846329');
    base.addColorStop(1.0, '#694d1f');
  }
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, s, s);

  // Subtle hammered antique bronze sheen
  for (let i = 0; i < 180; i++) {
    const r = 14 + rand() * 38;
    const x = rand() * s;
    const y = rand() * s;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tone = rand() > 0.5 ? '238,218,168' : '58,44,22';
    g.addColorStop(0, `rgba(${tone},${0.035 + rand() * 0.032})`);
    g.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Visible tasteful verdigris oxide patina in edge recesses
  const topV = ctx.createLinearGradient(0, 0, 0, 88);
  topV.addColorStop(0, 'rgba(56,126,108,0.40)');
  topV.addColorStop(1, 'rgba(56,126,108,0)');
  ctx.fillStyle = topV;
  ctx.fillRect(0, 0, s, 88);

  const botV = ctx.createLinearGradient(0, s - 120, 0, s);
  botV.addColorStop(0, 'rgba(56,126,108,0)');
  botV.addColorStop(1, 'rgba(56,126,108,0.46)');
  ctx.fillStyle = botV;
  ctx.fillRect(0, s - 120, s, 120);

  // Crisp subtle engraved scratches
  for (let i = 0; i < 55; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const len = 8 + rand() * 24;
    ctx.strokeStyle = rand() > 0.45 ? 'rgba(248,234,196,0.14)' : 'rgba(52,42,24,0.14)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * len, y + (rand() - 0.5) * len * 0.35);
    ctx.stroke();
  }

  return wrapCanvasTex(canvas, true);
}

function makeIllustratedSlate(seed: number): THREE.Texture | null {
  const raw = makeRawCanvas(256);
  if (!raw) return null;
  const { canvas, ctx } = raw;
  const s = 256;
  const rand = mulberry32(seed);

  ctx.fillStyle = '#848b94';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 140; i++) {
    const r = 8 + rand() * 20;
    const x = rand() * s;
    const y = rand() * s;
    const v = 108 + Math.floor(rand() * 38);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${v},${v + 4},${v + 9},0.22)`);
    g.addColorStop(1, `rgba(${v},${v + 4},${v + 9},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Fine horizontal carved slate striations
  ctx.strokeStyle = 'rgba(38,44,52,0.22)';
  ctx.lineWidth = 1.5;
  for (let y = 12; y < s; y += 20) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(s, y);
    ctx.stroke();
  }
  return wrapCanvasTex(canvas, true);
}

function makeRealisticBronzePBR(seed: number): PBRMapSet {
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
  bg.addColorStop(0.0, '#cfb26e');
  bg.addColorStop(0.5, '#b89448');
  bg.addColorStop(1.0, '#85672e');
  col.ctx.fillStyle = bg;
  col.ctx.fillRect(0, 0, s, s);

  hgt.ctx.fillStyle = '#868686';
  hgt.ctx.fillRect(0, 0, s, s);
  rgh.ctx.fillStyle = '#828282';
  rgh.ctx.fillRect(0, 0, s, s);
  met.ctx.fillStyle = '#d6d6d6';
  met.ctx.fillRect(0, 0, s, s);

  for (let i = 0; i < 480; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const r = 4 + rand() * 10;
    const hv = 114 + Math.floor(rand() * 38);
    const hg = hgt.ctx.createRadialGradient(x, y, 0, x, y, r);
    hg.addColorStop(0, `rgba(${hv},${hv},${hv},0.30)`);
    hg.addColorStop(1, 'rgba(134,134,134,0)');
    hgt.ctx.fillStyle = hg;
    hgt.ctx.fillRect(x - r, y - r, r * 2, r * 2);

    const rv = 102 + Math.floor(rand() * 52);
    const rg = rgh.ctx.createRadialGradient(x, y, 0, x, y, r * 1.4);
    rg.addColorStop(0, `rgba(${rv},${rv},${rv},0.20)`);
    rg.addColorStop(1, 'rgba(130,130,130,0)');
    rgh.ctx.fillStyle = rg;
    rgh.ctx.fillRect(x - r * 1.4, y - r * 1.4, r * 2.8, r * 2.8);
  }

  // Edge-concentrated verdigris patina
  const botV = col.ctx.createLinearGradient(0, s - 120, 0, s);
  botV.addColorStop(0, 'rgba(66,126,110,0)');
  botV.addColorStop(1, 'rgba(66,126,110,0.42)');
  col.ctx.fillStyle = botV;
  col.ctx.fillRect(0, s - 120, s, 120);

  const botR = rgh.ctx.createLinearGradient(0, s - 120, 0, s);
  botR.addColorStop(0, 'rgba(220,220,220,0)');
  botR.addColorStop(1, 'rgba(220,220,220,0.75)');
  rgh.ctx.fillStyle = botR;
  rgh.ctx.fillRect(0, s - 120, s, 120);

  const botM = met.ctx.createLinearGradient(0, s - 120, 0, s);
  botM.addColorStop(0, 'rgba(28,28,28,0)');
  botM.addColorStop(1, 'rgba(28,28,28,0.78)');
  met.ctx.fillStyle = botM;
  met.ctx.fillRect(0, s - 120, s, 120);

  for (let i = 0; i < 110; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const w = 2 + rand() * 14;
    const h = 1 + rand() * 2.6;
    col.ctx.fillStyle = 'rgba(232,208,148,0.45)';
    col.ctx.fillRect(x, y, w, h);
    rgh.ctx.fillStyle = '#484848';
    rgh.ctx.fillRect(x, y, w, h);
    met.ctx.fillStyle = '#eeeeee';
    met.ctx.fillRect(x, y, w, h);
  }

  return {
    map: wrapCanvasTex(col.canvas, true),
    normalMap: heightCanvasToNormalTex(hgt.canvas, 2.0),
    roughnessMap: wrapCanvasTex(rgh.canvas, false),
    metalnessMap: wrapCanvasTex(met.canvas, false),
  };
}

// ============================================================
// INDEXED SMOOTH & LOCAL-SPACE SCULPTED GEOMETRY HELPERS
// ============================================================

/** Extrude polygon in XY keeping exact authored origin, centered only on Z. */
function extrudeLocal(
  pts: [number, number][],
  depth: number,
  bevel = 0.01,
  bevelSeg = 2,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i]![0], pts[i]![1]);
  shape.closePath();
  const body = Math.max(0.006, depth - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: body,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: bevelSeg,
  });
  geo.translate(0, 0, -body * 0.5);
  return normalizeBoxUV(geo);
}

/** Smooth curved arc segment centered on origin in XY plane. */
function makeArcGeo(
  innerR: number,
  outerR: number,
  startAng: number,
  endAng: number,
  depth: number,
  bevel = 0.007,
  steps = 28,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i <= steps; i++) {
    const a = startAng + (endAng - startAng) * (i / steps);
    const x = Math.cos(a) * outerR;
    const y = Math.sin(a) * outerR;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {
    const a = startAng + (endAng - startAng) * (i / steps);
    shape.lineTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
  }
  shape.closePath();
  const body = Math.max(0.004, depth - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: body,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -body * 0.5);
  return normalizeBoxUV(geo);
}

/**
 * INDEXED smooth-shaded tapered armor loft along Y.
 * Shared ring vertices eliminate all vertical low-poly facet striping!
 */
function makeSmoothLimbGeo(
  rings: Array<{ y: number; rx: number; rzF: number; rzB: number; zOff?: number; xOff?: number; keelF?: number }>,
  seg = 24,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const stride = seg + 1;

  for (let ri = 0; ri < rings.length; ri++) {
    const r = rings[ri]!;
    const vCoord = ri / (rings.length - 1);
    for (let si = 0; si <= seg; si++) {
      const uCoord = si / seg;
      const a = uCoord * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const rz = sa >= 0 ? r.rzF : r.rzB;
      const keel = sa > 0.25 ? Math.pow(sa, 3.2) * (r.keelF ?? 0) : 0;
      positions.push(ca * r.rx + (r.xOff ?? 0), r.y, sa * rz + keel + (r.zOff ?? 0));
      uvs.push(uCoord, vCoord);
    }
  }

  for (let ri = 0; ri < rings.length - 1; ri++) {
    for (let si = 0; si < seg; si++) {
      const i00 = ri * stride + si;
      const i10 = i00 + 1;
      const i01 = (ri + 1) * stride + si;
      const i11 = i01 + 1;
      // Outward CCW winding
      indices.push(i00, i11, i01, i00, i10, i11);
    }
  }

  // Smoothly seal top & bottom caps via separate cap center vertices
  const addCap = (ringIdx: number, flip: boolean) => {
    const r = rings[ringIdx]!;
    const cIdx = positions.length / 3;
    positions.push(r.xOff ?? 0, r.y, r.zOff ?? 0);
    uvs.push(0.5, 0.5);
    const baseRing = ringIdx * stride;
    for (let si = 0; si < seg; si++) {
      const a = baseRing + si;
      const b = baseRing + si + 1;
      if (flip) indices.push(cIdx, a, b);
      else indices.push(cIdx, b, a);
    }
  };
  addCap(0, false);
  addCap(rings.length - 1, true);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Smooth blade-like flattened curved ribbon armor rib sweeping along a CatmullRomCurve3. */
function makeBladeRibGeo(
  pts: [number, number, number][],
  width = 0.036,
  thick = 0.016,
  steps = 16,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const profSeg = 8;
  const stride = profSeg + 1;
  const up = new THREE.Vector3(0, 1, 0);
  const tan = new THREE.Vector3();
  const right = new THREE.Vector3();
  const norm = new THREE.Vector3();
  const pos = new THREE.Vector3();

  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    curve.getPoint(u, pos);
    curve.getTangent(u, tan).normalize();
    right.crossVectors(tan, up);
    if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
    right.normalize();
    norm.crossVectors(right, tan).normalize();
    // Slight graceful taper at ends
    const taper = 0.78 + 0.28 * Math.sin(u * Math.PI);
    for (let j = 0; j <= profSeg; j++) {
      const a = (j / profSeg) * Math.PI * 2;
      const cx = Math.cos(a) * thick * 0.5 * taper;
      const cy = Math.sin(a) * width * 0.5 * taper;
      const vx = pos.x + right.x * cx + norm.x * cy;
      const vy = pos.y + right.y * cx + norm.y * cy;
      const vz = pos.z + right.z * cx + norm.z * cy;
      positions.push(vx, vy, vz);
      uvs.push(j / profSeg, u);
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < profSeg; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      indices.push(a, c, d, a, d, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Smooth closed 360° Lathe dome pauldron shell (solid underside, zero clam gap!). */
function makeClosedPauldronDome(outerR: number, height: number, skirtR: number, lipThick = 0.022): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -height * 0.32), // closed solid bottom center
    new THREE.Vector2(skirtR * 0.88, -height * 0.32),
    new THREE.Vector2(skirtR, -height * 0.24),
    new THREE.Vector2(outerR * 1.03, -height * 0.06),
    new THREE.Vector2(outerR, height * 0.24),
    new THREE.Vector2(outerR * 0.78, height * 0.58),
    new THREE.Vector2(outerR * 0.44, height * 0.8),
    new THREE.Vector2(0.001, height * 0.88),
  ];
  void lipThick;
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.scale(1.06, 1.0, 1.12);
  geo.computeVertexNormals();
  return geo;
}

/** Faceted emerald-jade lozenge crystal. */
function makeLozengeCrystalGeo(width: number, height: number, depth: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const hd = depth * 0.5;
  const tY = hh * 0.44;
  const bY = -hh * 0.42;
  const v: number[] = [];
  const push = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => v.push(...a, ...b, ...c);
  const top: [number, number, number] = [0, hh, 0];
  const bot: [number, number, number] = [0, -hh, 0];
  const rU: [number, number, number][] = [
    [0, tY, hd],
    [hw, tY * 0.55, hd * 0.25],
    [hw, tY * 0.55, -hd * 0.25],
    [0, tY, -hd],
    [-hw, tY * 0.55, -hd * 0.25],
    [-hw, tY * 0.55, hd * 0.25],
  ];
  const rL: [number, number, number][] = [
    [0, bY, hd * 0.92],
    [hw * 0.86, bY * 0.58, hd * 0.22],
    [hw * 0.86, bY * 0.58, -hd * 0.22],
    [0, bY, -hd * 0.92],
    [-hw * 0.86, bY * 0.58, -hd * 0.22],
    [-hw * 0.86, bY * 0.58, hd * 0.22],
  ];
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    push(top, rU[j]!, rU[i]!);
    push(rU[i]!, rU[j]!, rL[j]!);
    push(rU[i]!, rL[j]!, rL[i]!);
    push(bot, rL[i]!, rL[j]!);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geo.computeVertexNormals();
  const uvs: number[] = [];
  for (let i = 0; i < v.length; i += 3) uvs.push(v[i]! / width + 0.5, v[i + 1]! / height + 0.5);
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

/** Double-edged faceted diamond crystal energy lance blade extending along -Y. */
function makeLanceBladeGeo(length: number, width: number, thick: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const ht = thick * 0.5;
  const sY = -length * 0.16;
  const mY = -length * 0.52;
  const root: [number, number, number] = [0, 0, 0];
  const tip: [number, number, number] = [0, -length, 0];
  const mkRing = (y: number, wx: number, wz: number): [number, number, number][] => [
    [0, y, wz],
    [wx, y, 0],
    [0, y, -wz],
    [-wx, y, 0],
  ];
  const r0 = mkRing(0, hw * 0.62, ht * 0.72);
  const r1 = mkRing(sY, hw, ht);
  const r2 = mkRing(mY, hw * 0.72, ht * 0.72);
  const v: number[] = [];
  const push = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => v.push(...a, ...b, ...c);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    push(root, r0[i]!, r0[j]!);
    push(r0[i]!, r1[i]!, r1[j]!);
    push(r0[i]!, r1[j]!, r0[j]!);
    push(r1[i]!, r2[i]!, r2[j]!);
    push(r1[i]!, r2[j]!, r1[j]!);
    push(r2[i]!, tip, r2[j]!);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geo.computeVertexNormals();
  const uvs: number[] = [];
  for (let i = 0; i < v.length; i += 3) uvs.push(v[i]! / width + 0.5, 1 + v[i + 1]! / length);
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

/** Hefty beveled armored bronze talon toe with bottom strictly at local y = 0. */
function makeTalonToeGeo(len: number, wBack: number, hBack: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(len, 0);
  shape.lineTo(len * 0.94, hBack * 0.28);
  shape.lineTo(len * 0.56, hBack * 0.78);
  shape.lineTo(len * 0.14, hBack);
  shape.lineTo(0, hBack * 0.92);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: wBack,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.007,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -wBack * 0.5);
  geo.rotateY(-Math.PI / 2);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const t = Math.max(0, Math.min(1, z / Math.max(0.01, len)));
    pos.setX(i, pos.getX(i) * (1 - 0.58 * t * t));
  }
  geo.computeBoundingBox();
  if (geo.boundingBox) geo.translate(0, -geo.boundingBox.min.y, 0);
  geo.computeVertexNormals();
  return normalizeBoxUV(geo);
}

// ============================================================
// MAIN BUILDER
// ============================================================

export function buildWardenB(options: ForgeUnitOptions = {}): WardenBRig {
  const style: ForgeUnitStyle = options.style ?? 'illustrated';
  const isReal = style === 'realistic';
  const texList: THREE.Texture[] = [];
  const track = <T extends THREE.Texture | null>(t: T): T => {
    if (t) texList.push(t);
    return t;
  };
  const trackPBR = (set: PBRMapSet): PBRMapSet => {
    track(set.map);
    track(set.normalMap);
    track(set.roughnessMap);
    track(set.metalnessMap);
    return set;
  };

  // --- Calibrated Materials ---
  let matBronze: THREE.Material;
  let matBronzeTrim: THREE.Material;
  let matSlate: THREE.Material;
  let matDarkSlate: THREE.Material;
  let matPistonRod: THREE.Material;

  if (isReal) {
    const bronzePBR = trackPBR(makeRealisticBronzePBR(101));
    const bronzeTrimPBR = trackPBR(makeRealisticBronzePBR(202));
    const slatePBR = trackPBR(makeRealisticSteelPBR('#606873', false, 303));
    const rodPBR = trackPBR(makeRealisticSteelPBR('#7e848d', false, 404));

    matBronze = new THREE.MeshPhysicalMaterial({
      color: '#eee2c9',
      map: bronzePBR.map,
      normalMap: bronzePBR.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: bronzePBR.roughnessMap,
      metalnessMap: bronzePBR.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
      clearcoat: 0.1,
      clearcoatRoughness: 0.44,
    });
    matBronzeTrim = new THREE.MeshPhysicalMaterial({
      color: '#e2d0a8',
      map: bronzeTrimPBR.map,
      normalMap: bronzeTrimPBR.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: bronzeTrimPBR.roughnessMap,
      metalnessMap: bronzeTrimPBR.metalnessMap,
      roughness: 0.94,
      metalness: 1.0,
    });
    matSlate = new THREE.MeshStandardMaterial({
      color: '#f2f4f8',
      map: slatePBR.map,
      normalMap: slatePBR.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: slatePBR.roughnessMap,
      roughness: 0.86,
      metalness: 0.5,
    });
    matDarkSlate = new THREE.MeshStandardMaterial({
      color: '#969da8',
      map: slatePBR.map,
      normalMap: slatePBR.normalMap,
      roughness: 0.7,
      metalness: 0.44,
    });
    matPistonRod = new THREE.MeshStandardMaterial({
      color: '#9aa0a8',
      map: rodPBR.map,
      normalMap: rodPBR.normalMap,
      roughness: 0.36,
      metalness: 0.78,
    });
  } else {
    const texBronze = track(makeIllustratedBronze(101, false));
    const texBronzeTrim = track(makeIllustratedBronze(202, true));
    const texSlate = track(makeIllustratedSlate(303));

    matBronze = new THREE.MeshStandardMaterial({
      color: '#d4c4a2',
      map: texBronze,
      roughness: 0.56,
      metalness: 0.28,
    });
    matBronzeTrim = new THREE.MeshStandardMaterial({
      color: '#dfd0ad',
      map: texBronzeTrim,
      roughness: 0.46,
      metalness: 0.34,
    });
    matSlate = new THREE.MeshStandardMaterial({
      color: '#919aa6',
      map: texSlate,
      roughness: 0.68,
      metalness: 0.24,
    });
    matDarkSlate = new THREE.MeshStandardMaterial({
      color: '#737c88',
      map: texSlate,
      roughness: 0.72,
      metalness: 0.22,
    });
    matPistonRod = new THREE.MeshStandardMaterial({
      color: '#90969e',
      roughness: 0.48,
      metalness: 0.38,
    });
  }

  // Saturated luminous emerald-jade energy materials (zero icy baby-blue/pastel-mint drift!)
  const texCrystal = track(makeCrystalTex('#56efaa', '#1ab874', '#0b5e3c'));
  const texGlow = track(makeGlowTex('#8cffc6', '#22cf86', '#0c6842'));

  const matHeartOuter = isReal
    ? new THREE.MeshPhysicalMaterial({
        color: '#22cf86',
        map: texCrystal,
        emissive: '#108454',
        emissiveIntensity: 0.68,
        roughness: 0.16,
        metalness: 0.04,
        transmission: 0.34,
        thickness: 0.26,
        ior: 1.6,
        attenuationColor: '#0a5e3c',
        attenuationDistance: 0.55,
        flatShading: true,
        transparent: true,
        opacity: 0.9,
      })
    : new THREE.MeshStandardMaterial({
        color: '#26d48a',
        map: texCrystal,
        emissive: '#128a58',
        emissiveIntensity: 0.52,
        roughness: 0.24,
        metalness: 0.06,
        flatShading: true,
        transparent: true,
        opacity: 0.88,
      });

  const matHeartCore = new THREE.MeshStandardMaterial({
    color: '#7dffbe',
    map: texGlow,
    emissive: '#22e08d',
    emissiveIntensity: isReal ? 1.1 : 0.72,
    roughness: 0.24,
    metalness: 0.0,
    flatShading: true,
  });

  const matLanceOuter = isReal
    ? new THREE.MeshPhysicalMaterial({
        color: '#26d288',
        map: texCrystal,
        emissive: '#108454',
        emissiveIntensity: 0.6,
        roughness: 0.18,
        metalness: 0.04,
        flatShading: true,
        transparent: true,
        opacity: 0.86,
      })
    : new THREE.MeshStandardMaterial({
        color: '#24ce84',
        map: texCrystal,
        emissive: '#117e50',
        emissiveIntensity: 0.44,
        roughness: 0.32,
        metalness: 0.02,
        flatShading: true,
        transparent: true,
        opacity: 0.9,
      });

  const matLanceCore = new THREE.MeshStandardMaterial({
    color: '#88ffc4',
    emissive: '#24e28e',
    emissiveIntensity: isReal ? 1.0 : 0.66,
    roughness: 0.26,
    metalness: 0.0,
    flatShading: true,
  });

  const matEye = new THREE.MeshStandardMaterial({
    color: '#6effb6',
    emissive: '#1fd684',
    emissiveIntensity: isReal ? 1.35 : 0.92,
    roughness: 0.22,
    metalness: 0.0,
  });

  const matHaloGlow = new THREE.MeshStandardMaterial({
    color: '#34e296',
    emissive: '#16a868',
    emissiveIntensity: isReal ? 0.95 : 0.68,
    roughness: 0.28,
    metalness: 0.0,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });

  const matSpineGlow = new THREE.MeshStandardMaterial({
    color: '#4ef2a6',
    emissive: '#19a86a',
    emissiveIntensity: isReal ? 1.1 : 0.76,
    roughness: 0.24,
    metalness: 0.0,
  });

  const root = new THREE.Group();
  root.name = 'warden_b';

  const fxMaterials: WardenBFxMaterials = {
    eye: matEye,
    heartOuter: matHeartOuter,
    heartCore: matHeartCore,
    lanceOuter: matLanceOuter,
    lanceCore: matLanceCore,
    haloGlow: matHaloGlow,
    spineGlow: matSpineGlow,
  };
  root.userData.fxMaterials = fxMaterials;

  const { makeAnchor, createPiston, updatePistons } = createPistonTracker(root, matDarkSlate, matSlate, matPistonRod);

  // ============================================================
  // 1. PELVIS (seamless wrap-around bronze hip girdle & hip cups)
  // ============================================================
  const pelvis = new THREE.Group();
  pelvis.name = 'pelvis';
  pelvis.position.set(0, 1.06, 0);
  root.add(pelvis);

  // Solid smooth dark slate pelvic basin
  addMesh(pelvis, makeSmoothLimbGeo([
    { y: -0.09, rx: 0.135, rzF: 0.105, rzB: 0.105 },
    { y: 0.01, rx: 0.178, rzF: 0.125, rzB: 0.122 },
    { y: 0.105, rx: 0.145, rzF: 0.115, rzB: 0.11 },
  ], 24), matDarkSlate);

  // Sculpted front bronze V-codpiece + beveled center spine
  const frontCod = extrudeLocal(
    [
      [0, -0.14],
      [0.092, -0.032],
      [0.168, 0.072],
      [0.088, 0.105],
      [0, 0.078],
      [-0.088, 0.105],
      [-0.168, 0.072],
      [-0.092, -0.032],
    ],
    0.096,
    0.014,
    2,
  );
  addMesh(pelvis, frontCod, matBronze, { y: 0.0, z: 0.068, rx: 0.06 });
  addMesh(pelvis, extrudeLocal([
    [0, -0.12],
    [0.024, -0.02],
    [0.028, 0.065],
    [-0.028, 0.065],
    [-0.024, -0.02],
  ], 0.032, 0.006, 1), matBronzeTrim, { y: 0.0, z: 0.116, rx: 0.08 });

  // Hip girdle iliac crests + spherical dark slate hip ball joints (no donut torus!)
  for (const s of [-1, 1] as const) {
    addMesh(pelvis, new THREE.SphereGeometry(0.088, 18, 14), matDarkSlate, {
      x: s * 0.162,
      y: -0.02,
      z: 0.0,
    });
    const crestPts: [number, number][] = [
      [s * 0.06, 0.04],
      [s * 0.17, 0.055],
      [s * 0.195, 0.092],
      [s * 0.08, 0.085],
    ];
    if (s === -1) crestPts.reverse();
    addMesh(pelvis, extrudeLocal(crestPts, 0.15, 0.012, 2), matBronzeTrim, { z: 0.0 });

    // Sculpted curved bronze rear glute armor plates wrapping seamlessly around hips
    const glutePts: [number, number][] = [
      [s * 0.012, -0.092],
      [s * 0.125, -0.068],
      [s * 0.165, 0.065],
      [s * 0.025, 0.095],
    ];
    if (s === -1) glutePts.reverse();
    addMesh(pelvis, extrudeLocal(glutePts, 0.072, 0.014, 2), matBronze, {
      y: 0.0,
      z: -0.082,
      rx: -0.08,
      ry: s * -0.18,
    });
  }

  // ============================================================
  // 2. WAIST (smooth athletic hourglass tapered carved slate abdomen)
  // ============================================================
  const waist = new THREE.Group();
  waist.name = 'waist';
  waist.position.set(0, 0.105, 0);
  pelvis.add(waist);

  addMesh(waist, makeSmoothLimbGeo([
    { y: -0.01, rx: 0.125, rzF: 0.108, rzB: 0.102 },
    { y: 0.12, rx: 0.145, rzF: 0.125, rzB: 0.115 },
    { y: 0.25, rx: 0.192, rzF: 0.152, rzB: 0.138 },
  ], 24), matDarkSlate);

  // 4 sculpted smooth V-chevron abdominal slate segments wrapping organically around waist
  for (let i = 0; i < 4; i++) {
    const y = 0.032 + i * 0.056;
    const sc = 0.92 + i * 0.095;
    addMesh(waist, makeBladeRibGeo([
      [-0.125 * sc, y + 0.025, 0.04],
      [-0.075 * sc, y + 0.016, 0.11 + i * 0.008],
      [0, y - 0.012, 0.126 + i * 0.01],
      [0.075 * sc, y + 0.016, 0.11 + i * 0.008],
      [0.125 * sc, y + 0.025, 0.04],
    ], 0.042, 0.022, 16), matSlate);

    addMesh(waist, makeBladeRibGeo([
      [-0.122 * sc, y + 0.018, 0.02],
      [-0.075 * sc, y + 0.008, -0.102 - i * 0.008],
      [0, y - 0.006, -0.114 - i * 0.01],
      [0.075 * sc, y + 0.008, -0.102 - i * 0.008],
      [0.122 * sc, y + 0.018, 0.02],
    ], 0.036, 0.018, 14), matSlate);
  }

  // ============================================================
  // 3. TORSO (V-taper core, arched yoke, blade-ribs, heart & curved carapace)
  // ============================================================
  const torso = new THREE.Group();
  torso.name = 'torso';
  torso.position.set(0, 0.23, 0);
  waist.add(torso);

  // Solid V-tapered dark slate inner thoracic core (no see-through side gaps!)
  addMesh(torso, makeSmoothLimbGeo([
    { y: -0.02, rx: 0.185, rzF: 0.145, rzB: 0.132 },
    { y: 0.12, rx: 0.242, rzF: 0.175, rzB: 0.162 },
    { y: 0.235, rx: 0.258, rzF: 0.165, rzB: 0.155 },
    { y: 0.315, rx: 0.142, rzF: 0.114, rzB: 0.11 },
    { y: 0.35, rx: 0.092, rzF: 0.088, rzB: 0.085 },
  ], 28), matDarkSlate);

  // Sleek arched bronze collarbone / trapezius yoke wrapping continuously front-to-back (NO boxy balcony!)
  for (const s of [-1, 1] as const) {
    addMesh(torso, makeBladeRibGeo([
      [s * 0.04, 0.255, 0.155],
      [s * 0.145, 0.278, 0.122],
      [s * 0.245, 0.268, 0.02],
      [s * 0.205, 0.282, -0.105],
      [s * 0.068, 0.305, -0.118],
    ], 0.072, 0.036, 18), matBronze);
  }
  // Layered armored dark-slate cervical neck column seated directly into collar yoke (no floating donut!)
  addMesh(torso, makeSmoothLimbGeo([
    { y: 0.30, rx: 0.098, rzF: 0.092, rzB: 0.092 },
    { y: 0.34, rx: 0.084, rzF: 0.08, rzB: 0.08 },
    { y: 0.39, rx: 0.072, rzF: 0.07, rzB: 0.07 },
    { y: 0.425, rx: 0.066, rzF: 0.066, rzB: 0.066 },
  ], 20), matDarkSlate, { z: 0.012, rx: 0.06 });

  // --- Prominent Faceted Emerald-Jade Crystal Heart ---
  const heart = new THREE.Group();
  heart.name = 'heart';
  heart.position.set(0, 0.145, 0.185);
  heart.rotation.x = 0.04;
  torso.add(heart);

  // Bronze bezel setting cradling the crystal heart snugly
  addMesh(heart, new THREE.TorusGeometry(0.076, 0.016, 6, 6), matBronzeTrim, { z: -0.028, rz: Math.PI / 6 });
  addMesh(heart, makeFacetedGeo(makeLozengeCrystalGeo(0.142, 0.24, 0.118)), matHeartOuter, { isCrystal: true });
  addMesh(heart, makeFacetedGeo(makeLozengeCrystalGeo(0.068, 0.138, 0.048)), matHeartCore, { z: 0.0, isCrystal: true });

  // --- 4 Pairs of Swept Tapered Bronze Blade-Ribs (NO macaroni tubes!) ---
  for (const s of [-1, 1] as const) {
    const ribs: [number, number, number, number, number][] = [
      [0.215, 0.238, 0.228, 0.182, 0.036],
      [0.16, 0.18, 0.168, 0.194, 0.034],
      [0.102, 0.12, 0.108, 0.182, 0.031],
      [0.048, 0.062, 0.052, 0.158, 0.028],
    ];
    for (let i = 0; i < ribs.length; i++) {
      const [y0, y1, y2, zF, w] = ribs[i]!;
      const spreadX = 0.252 - i * 0.02;
      addMesh(torso, makeBladeRibGeo([
        [s * (i === 1 ? 0.078 : 0.068), y0, zF],
        [s * (spreadX * 0.7), y1, zF * 0.78],
        [s * spreadX, y1 - 0.008, 0.0],
        [s * (spreadX * 0.8), y2, -0.145],
        [s * 0.088, y2 - 0.01, -0.165],
      ], w, 0.018, 18), i % 2 === 0 ? matBronze : matBronzeTrim);
    }

    // Contoured curved dorsal scapula carapace hugging the back flanks tightly
    const scapPts: [number, number][] = [
      [s * 0.048, 0.035],
      [s * 0.152, 0.018],
      [s * 0.238, 0.14],
      [s * 0.218, 0.262],
      [s * 0.115, 0.292],
      [s * 0.048, 0.225],
    ];
    if (s === -1) scapPts.reverse();
    addMesh(torso, extrudeLocal(scapPts, 0.042, 0.012, 2), matBronze, {
      z: -0.142,
      ry: s * 0.3,
      rx: -0.05,
    });

    // Raised dorsal wing contour trim
    addMesh(torso, makeBladeRibGeo([
      [s * 0.085, 0.255, -0.184],
      [s * 0.168, 0.175, -0.188],
      [s * 0.128, 0.072, -0.172],
    ], 0.026, 0.014, 12), matBronzeTrim);

    // Spherical dark slate shoulder ball drum
    addMesh(torso, new THREE.SphereGeometry(0.098, 20, 14), matDarkSlate, {
      x: s * 0.278,
      y: 0.225,
      z: 0.0,
    });
  }

  // --- Recessed Dark Slate Spine Column + 5 Graduated Emerald Nodes ---
  addMesh(torso, makeSmoothLimbGeo([
    { y: -0.02, rx: 0.042, rzF: 0.038, rzB: 0.042 },
    { y: 0.14, rx: 0.048, rzF: 0.042, rzB: 0.048 },
    { y: 0.30, rx: 0.044, rzF: 0.038, rzB: 0.042 },
  ], 16), matDarkSlate, { z: -0.142 });
  for (let i = 0; i < 5; i++) {
    const sy = 0.012 + i * 0.064;
    const sz = -0.174 - (i === 2 || i === 3 ? 0.01 : 0);
    const sc = 0.86 + Math.sin((i / 4) * Math.PI) * 0.26;
    addMesh(torso, new THREE.CylinderGeometry(0.026 * sc, 0.026 * sc, 0.024, 10), matBronzeTrim, {
      y: sy,
      z: sz + 0.008,
      rx: Math.PI * 0.5,
    });
    const node = makeFacetedGeo(new THREE.OctahedronGeometry(0.017 * sc, 0));
    node.scale(0.82, 1.18, 0.72);
    addMesh(torso, node, matSpineGlow, { y: sy, z: sz - 0.008, isCrystal: true });
  }

  // ============================================================
  // 4. HEAD (sleek elongated knight mask + recessed emerald V-chevron slit!)
  // ============================================================
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.425, 0.026);
  torso.add(head);

  // Inner dark slate face/jaw cavity core
  const innerHead = new THREE.SphereGeometry(0.088, 24, 18);
  innerHead.scale(0.84, 1.24, 1.04);
  addMesh(head, innerHead, matDarkSlate, { y: 0.068, z: -0.006 });

  // Sleek sculpted elongated bronze knight helmet wrapping smoothly over crown & swept occiput (NO rear flap!)
  const helmetGeo = new THREE.SphereGeometry(0.095, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.76);
  helmetGeo.scale(0.86, 1.26, 1.1);
  addMesh(head, helmetGeo, matBronze, { y: 0.074, z: -0.008, rx: -0.22 });

  // Delicate flush central cranial keel forehead-to-nape
  addMesh(head, makeBladeRibGeo([
    [0, 0.118, 0.09],
    [0, 0.175, 0.062],
    [0, 0.194, 0.0],
    [0, 0.155, -0.082],
    [0, 0.065, -0.106],
  ], 0.02, 0.014, 16), matBronzeTrim);

  // Contoured serene bronze lower mask wrapping smoothly from temples to pointed chin
  const faceMask = extrudeLocal(
    [
      [0, -0.056],
      [0.036, -0.022],
      [0.062, 0.042],
      [0.056, 0.066],
      [0, 0.05],
      [-0.056, 0.066],
      [-0.062, 0.042],
      [-0.036, -0.022],
    ],
    0.056,
    0.01,
    2,
  );
  addMesh(head, faceMask, matBronze, { y: 0.01, z: 0.066, rx: 0.08 });

  // UNIFIED RECESSED EMERALD-JADE V-CHEVRON EYE SLIT (flush behind brow, ZERO protruding goggles!)
  addMesh(head, makeBladeRibGeo([
    [-0.054, 0.098, 0.068],
    [-0.028, 0.086, 0.087],
    [0, 0.076, 0.093],
    [0.028, 0.086, 0.087],
    [0.054, 0.098, 0.068],
  ], 0.015, 0.012, 16), matEye, { isCrystal: true });

  // Smooth sculpted overhanging brow shield framing visor cleanly
  addMesh(head, makeBladeRibGeo([
    [-0.066, 0.114, 0.072],
    [-0.032, 0.102, 0.098],
    [0, 0.092, 0.106],
    [0.032, 0.102, 0.098],
    [0.066, 0.114, 0.072],
  ], 0.022, 0.018, 16), matBronzeTrim);

  // Flush recessed circular dark-slate temple ear hubs framed in bronze
  for (const s of [-1, 1] as const) {
    addMesh(head, new THREE.CylinderGeometry(0.026, 0.026, 0.014, 18), matDarkSlate, {
      x: s * 0.078,
      y: 0.068,
      z: -0.008,
      rz: Math.PI * 0.5,
    });
    addMesh(head, new THREE.TorusGeometry(0.025, 0.006, 6, 18), matBronzeTrim, {
      x: s * 0.08,
      y: 0.068,
      z: -0.008,
      ry: Math.PI * 0.5,
    });
  }

  // --- TRUE FLOATING 3-SEGMENT BRONZE-GOLD HALO CREST (crisp open air gaps!) ---
  const halo = new THREE.Group();
  halo.name = 'halo';
  halo.position.set(0, 0.42, -0.195);
  torso.add(halo);

  // Subtle floating emerald energy arc ticks ONLY inside each segment's inner rim (NO solid connecting ring!)
  const haloRing = new THREE.Group();
  haloRing.name = 'haloRing';
  halo.add(haloRing);
  addMesh(haloRing, makeArcGeo(0.28, 0.298, Math.PI * 0.335, Math.PI * 0.665, 0.014, 0.002, 22), matHaloGlow, {
    z: 0,
    isCrystal: true,
    cast: false,
  });
  addMesh(haloRing, makeArcGeo(0.28, 0.298, 0.01, Math.PI * 0.255, 0.014, 0.002, 18), matHaloGlow, {
    z: 0,
    isCrystal: true,
    cast: false,
  });
  addMesh(haloRing, makeArcGeo(0.28, 0.298, Math.PI * 0.745, Math.PI - 0.01, 0.014, 0.002, 18), matHaloGlow, {
    z: 0,
    isCrystal: true,
    cast: false,
  });

  // Segment 1: Top Crown Arch (slim chamfered profile)
  const haloTop = new THREE.Group();
  haloTop.name = 'haloTop';
  halo.add(haloTop);
  addMesh(haloTop, makeArcGeo(0.302, 0.376, Math.PI * 0.33, Math.PI * 0.67, 0.028, 0.006, 26), matBronze);
  addMesh(haloTop, makeArcGeo(0.326, 0.358, Math.PI * 0.355, Math.PI * 0.645, 0.036, 0.004, 22), matBronzeTrim);

  // Segments 2 & 3: Left & Right Wing-Horn Arcs with crisp OUTWARD-flared shoulder tips!
  const makeHaloWing = (s: -1 | 1): THREE.Group => {
    const g = new THREE.Group();
    g.name = s === 1 ? 'haloWingL' : 'haloWingR';
    const startA = s === 1 ? 0.0 : Math.PI * 0.74;
    const endA = s === 1 ? Math.PI * 0.26 : Math.PI;
    addMesh(g, makeArcGeo(0.302, 0.376, startA, endA, 0.028, 0.006, 22), matBronze);
    addMesh(g, makeArcGeo(0.326, 0.358, startA + 0.03, endA - 0.03, 0.036, 0.004, 18), matBronzeTrim);

    const tipPts: [number, number][] = [
      [s * 0.302, -0.022],
      [s * 0.495, -0.018],
      [s * 0.462, 0.028],
      [s * 0.355, 0.038],
      [s * 0.302, 0.034],
    ];
    if (s === -1) tipPts.reverse();
    addMesh(g, extrudeLocal(tipPts, 0.028, 0.006, 2), matBronzeTrim, { y: 0.012 });
    return g;
  };
  const haloWingL = makeHaloWing(1);
  const haloWingR = makeHaloWing(-1);
  halo.add(haloWingL, haloWingR);

  // ============================================================
  // 6. ARMS, CLOSED TWO-TIER PAULDRONS, EMERALD GEMS & LANCES
  // ============================================================
  const buildArm = (side: -1 | 1) => {
    const label = side === 1 ? 'L' : 'R';
    const shoulder = new THREE.Group();
    shoulder.name = `shoulder${label}`;
    shoulder.position.set(side * 0.32, 0.215, 0.0);
    torso.add(shoulder);

    // Spherical dark slate deltoid ball drum
    addMesh(shoulder, new THREE.SphereGeometry(0.095, 22, 16), matDarkSlate, { y: -0.02 });

    // Sleeker closed two-tier sculpted bronze pauldrons (no oversized mushroom domes or stray top pegs!)
    const pauldronPivot = new THREE.Group();
    pauldronPivot.position.set(side * 0.012, 0.008, 0);
    pauldronPivot.rotation.z = side * -0.46;
    shoulder.add(pauldronPivot);

    addMesh(pauldronPivot, makeClosedPauldronDome(0.138, 0.118, 0.142), matBronze, { y: 0.0 });
    addMesh(pauldronPivot, makeClosedPauldronDome(0.156, 0.062, 0.162), matBronzeTrim, { y: -0.048 });
    // Flush sculpted outer medallion ring on pauldron face (verdigris accent!)
    addMesh(pauldronPivot, new THREE.TorusGeometry(0.056, 0.009, 6, 18), matHaloGlow, {
      x: side * 0.072,
      y: 0.066,
      rx: -Math.PI * 0.24,
      ry: side * Math.PI * 0.28,
      isCrystal: true,
    });
    addMesh(pauldronPivot, new THREE.TorusGeometry(0.046, 0.008, 6, 18), matBronzeTrim, {
      x: side * 0.072,
      y: 0.066,
      rx: -Math.PI * 0.24,
      ry: side * Math.PI * 0.28,
    });

    // Upper Arm (muscular smooth dark slate sleeve + contoured bronze bicep armor!)
    const upperArm = new THREE.Group();
    upperArm.name = `upperArm${label}`;
    upperArm.position.set(side * 0.036, -0.068, 0);
    shoulder.add(upperArm);

    addMesh(upperArm, makeSmoothLimbGeo([
      { y: 0.02, rx: 0.076, rzF: 0.078, rzB: 0.074 },
      { y: -0.14, rx: 0.066, rzF: 0.07, rzB: 0.064 },
      { y: -0.28, rx: 0.054, rzF: 0.056, rzB: 0.054 },
    ], 20), matDarkSlate);
    // Contoured bronze outer bicep armor plate
    addMesh(upperArm, makeSmoothLimbGeo([
      { y: -0.04, rx: 0.064, rzF: 0.068, rzB: 0.058, xOff: side * 0.018 },
      { y: -0.13, rx: 0.07, rzF: 0.074, rzB: 0.064, xOff: side * 0.022 },
      { y: -0.23, rx: 0.056, rzF: 0.058, rzB: 0.052, xOff: side * 0.014 },
    ], 18), matBronze);

    // Rounded dark slate elbow hinge drum
    addMesh(upperArm, new THREE.CylinderGeometry(0.054, 0.054, 0.098, 18), matDarkSlate, { y: -0.295, rz: Math.PI * 0.5 });
    addMesh(upperArm, new THREE.TorusGeometry(0.05, 0.008, 6, 18), matBronzeTrim, { x: side * 0.046, y: -0.295, ry: Math.PI * 0.5 });

    // Forearm Gauntlet (sculpted smooth tapered bronze vambrace!)
    const forearm = new THREE.Group();
    forearm.name = `forearm${label}`;
    forearm.position.set(0, -0.295, 0);
    upperArm.add(forearm);

    addMesh(forearm, makeSmoothLimbGeo([
      { y: 0.0, rx: 0.046, rzF: 0.048, rzB: 0.046 },
      { y: -0.15, rx: 0.04, rzF: 0.042, rzB: 0.04 },
      { y: -0.29, rx: 0.036, rzF: 0.038, rzB: 0.036 },
    ], 18), matDarkSlate);

    addMesh(forearm, makeSmoothLimbGeo([
      { y: 0.035, rx: 0.064, rzF: 0.062, rzB: 0.074, xOff: side * 0.012, zOff: -0.006 },
      { y: -0.065, rx: 0.078, rzF: 0.074, rzB: 0.088, xOff: side * 0.016, zOff: -0.008 },
      { y: -0.185, rx: 0.066, rzF: 0.064, rzB: 0.072, xOff: side * 0.012, zOff: -0.005 },
      { y: -0.285, rx: 0.052, rzF: 0.052, rzB: 0.056, xOff: side * 0.005 },
    ], 20), matBronze);

    // Pointed dorsal elbow fin spur sweeping upward-back
    addMesh(forearm, extrudeLocal([
      [-0.01, -0.075],
      [0.056, -0.02],
      [0.026, 0.115],
      [-0.024, 0.02],
    ], 0.046, 0.008, 2), matBronzeTrim, {
      x: side * 0.048,
      y: 0.0,
      z: -0.012,
      ry: side * Math.PI * 0.5,
    });

    // Flared bronze wrist cuff
    addMesh(forearm, new THREE.CylinderGeometry(0.054, 0.062, 0.036, 16), matBronzeTrim, { y: -0.275 });

    // PROUDLY VISIBLE faceted emerald-jade diamond gem inlaid on outer gauntlet! (x = side * 0.098 > surface 0.096)
    addMesh(forearm, new THREE.TorusGeometry(0.028, 0.007, 6, 4), matBronzeTrim, {
      x: side * 0.094,
      y: -0.072,
      z: -0.006,
      ry: Math.PI * 0.5,
    });
    addMesh(forearm, makeFacetedGeo(makeLozengeCrystalGeo(0.048, 0.088, 0.032)), matHeartOuter, {
      x: side * 0.1,
      y: -0.072,
      z: -0.006,
      ry: Math.PI * 0.5,
      isCrystal: true,
    });
    addMesh(forearm, makeFacetedGeo(makeLozengeCrystalGeo(0.022, 0.048, 0.018)), matHeartCore, {
      x: side * 0.104,
      y: -0.072,
      z: -0.006,
      ry: Math.PI * 0.5,
      isCrystal: true,
    });

    // --- Forearm-Mounted Faceted Emerald Crystalline Energy Lance (`isCrystal: true`) ---
    const lance = new THREE.Group();
    lance.name = `lance${label}`;
    lance.position.set(side * 0.09, -0.175, 0.004);
    lance.rotation.set(-0.08, 0, side * 0.04);
    forearm.add(lance);

    addMesh(lance, new THREE.CylinderGeometry(0.032, 0.044, 0.075, 10), matBronzeTrim, { y: 0.016 });
    for (const ps of [-1, 1] as const) {
      addMesh(lance, extrudeLocal([
        [-0.015, 0.032],
        [0.015, 0.032],
        [0.008, -0.115],
        [-0.008, -0.092],
      ], 0.022, 0.004, 1), matBronzeTrim, { x: ps * 0.038, y: 0.0, rz: ps * 0.08 });
    }
    // Thick faceted diamond crystal blade + blazing inner emerald-jade core
    addMesh(lance, makeFacetedGeo(makeLanceBladeGeo(0.76, 0.132, 0.068)), matLanceOuter, { y: -0.015, isCrystal: true });
    addMesh(lance, makeFacetedGeo(makeLanceBladeGeo(0.64, 0.056, 0.03)), matLanceCore, { y: -0.015, isCrystal: true });

    // Articulated Armored Hand (smooth tapered fingers — zero waffle stipple dots!)
    const hand = new THREE.Group();
    hand.name = `hand${label}`;
    hand.position.set(0, -0.305, 0.004);
    forearm.add(hand);

    addMesh(hand, new THREE.SphereGeometry(0.036, 12, 10), matDarkSlate, { y: -0.032, rx: 0, ry: 0, rz: 0 });
    addMesh(hand, new THREE.BoxGeometry(0.052, 0.024, 0.034), matBronzeTrim, { x: side * 0.008, y: -0.048, z: 0.012 });
    for (let f = 0; f < 4; f++) {
      const fz = -0.021 + f * 0.014;
      addMesh(hand, new THREE.CylinderGeometry(0.008, 0.006, 0.058, 8), matSlate, {
        x: side * -0.008,
        y: -0.088,
        z: fz,
        rz: side * -0.26,
      });
    }
    addMesh(hand, new THREE.CylinderGeometry(0.009, 0.007, 0.048, 8), matSlate, {
      x: side * 0.016,
      y: -0.062,
      z: 0.03,
      rx: -0.34,
      rz: side * 0.24,
    });

    return { shoulder, upperArm, forearm, lance, hand };
  };

  const leftArm = buildArm(1);
  const rightArm = buildArm(-1);

  // ============================================================
  // 7. SMOOTH MUSCULAR LEGS, RECESSED CALF PISTONS & TRIPOD TALONS
  // ============================================================
  const buildLeg = (side: -1 | 1) => {
    const label = side === 1 ? 'L' : 'R';
    const thigh = new THREE.Group();
    thigh.name = `thigh${label}`;
    thigh.position.set(side * 0.172, -0.02, 0);
    pelvis.add(thigh);

    // Smooth dark slate structural thigh core
    addMesh(thigh, makeSmoothLimbGeo([
      { y: 0.04, rx: 0.072, rzF: 0.078, rzB: 0.078 },
      { y: -0.22, rx: 0.07, rzF: 0.076, rzB: 0.074 },
      { y: -0.44, rx: 0.058, rzF: 0.062, rzB: 0.062 },
    ], 20), matDarkSlate);

    // Muscular smooth contoured bronze thigh armor curving smoothly from hip sphere (NO 90° flat shelf!)
    addMesh(thigh, makeSmoothLimbGeo([
      { y: 0.045, rx: 0.076, rzF: 0.082, rzB: 0.08, xOff: side * -0.006 },
      { y: -0.04, rx: 0.106, rzF: 0.112, rzB: 0.104, xOff: side * 0.01, keelF: 0.018 },
      { y: -0.17, rx: 0.11, rzF: 0.118, rzB: 0.108, xOff: side * 0.014, keelF: 0.026 },
      { y: -0.32, rx: 0.088, rzF: 0.094, rzB: 0.084, xOff: side * 0.008, keelF: 0.02 },
      { y: -0.42, rx: 0.07, rzF: 0.074, rzB: 0.068, xOff: side * 0.003, keelF: 0.01 },
    ], 24), matBronze);

    // Flush sculpted outer bronze hip medallion
    addMesh(thigh, new THREE.CylinderGeometry(0.046, 0.046, 0.018, 20), matDarkSlate, {
      x: side * 0.11,
      y: -0.105,
      z: 0.0,
      rz: Math.PI * 0.5,
    });
    addMesh(thigh, new THREE.TorusGeometry(0.044, 0.009, 6, 20), matBronzeTrim, {
      x: side * 0.114,
      y: -0.105,
      z: 0.0,
      ry: Math.PI * 0.5,
    });

    // Calf piston upper anchor recessed tightly into posterior knee housing
    const pistonTop = makeAnchor(thigh, 0, -0.38, -0.056, 0.018);

    // Knee / Shin Pivot
    const shin = new THREE.Group();
    shin.name = `shin${label}`;
    shin.position.set(0, -0.46, 0.015);
    thigh.add(shin);

    // Rounded dark slate knee actuator drum
    addMesh(shin, new THREE.CylinderGeometry(0.064, 0.064, 0.128, 20), matDarkSlate, { rz: Math.PI * 0.5 });
    addMesh(shin, new THREE.TorusGeometry(0.058, 0.01, 6, 20), matBronzeTrim, { x: side * 0.06, ry: Math.PI * 0.5 });

    // Sculpted diamond bronze kneecap shield hugging knee drum
    addMesh(shin, extrudeLocal([
      [0, -0.082],
      [0.058, -0.015],
      [0.052, 0.048],
      [0, 0.084],
      [-0.052, 0.048],
      [-0.058, -0.015],
    ], 0.036, 0.009, 2), matBronzeTrim, { y: 0.006, z: 0.068, rx: -0.08 });

    // Smooth dark slate calf shaft
    addMesh(shin, makeSmoothLimbGeo([
      { y: 0.0, rx: 0.06, rzF: 0.058, rzB: 0.06 },
      { y: -0.22, rx: 0.056, rzF: 0.056, rzB: 0.058 },
      { y: -0.46, rx: 0.048, rzF: 0.05, rzB: 0.05 },
    ], 20), matDarkSlate);

    // Contoured athletic smooth bronze greave (high rear calf sweep, sleek ankle!)
    addMesh(shin, makeSmoothLimbGeo([
      { y: -0.02, rx: 0.078, rzF: 0.082, rzB: 0.084, keelF: 0.018 },
      { y: -0.15, rx: 0.092, rzF: 0.092, rzB: 0.106, zOff: -0.008, keelF: 0.024 },
      { y: -0.32, rx: 0.072, rzF: 0.076, rzB: 0.072, zOff: -0.004, keelF: 0.018 },
      { y: -0.45, rx: 0.062, rzF: 0.066, rzB: 0.062, keelF: 0.012 },
    ], 24), matBronze);

    // Ankle / Foot Pivot (exact sole bottom strictly at foot local y = -0.10!)
    const foot = new THREE.Group();
    foot.name = `foot${label}`;
    foot.position.set(0, -0.48, -0.01);
    shin.add(foot);

    // Calf piston lower anchor tucked cleanly inside rear Achilles housing (NOT floating in air!)
    const pistonBot = makeAnchor(foot, 0, 0.045, -0.052, 0.016);
    createPiston(pistonTop, pistonBot, 0.022, 0.012);

    // Integrated solid dark slate ankle hub + snug armored collar
    addMesh(foot, new THREE.CylinderGeometry(0.058, 0.064, 0.096, 18), matDarkSlate, { y: -0.016 });
    addMesh(foot, new THREE.CylinderGeometry(0.068, 0.074, 0.036, 18), matBronzeTrim, { y: 0.018 });
    addMesh(foot, new THREE.CylinderGeometry(0.072, 0.086, 0.058, 14), matDarkSlate, { y: -0.068, z: 0.008 });

    // Hefty armored TRIPOD TALON FEET (2 splayed front talons + 1 rear heel spur) flush on y = -0.10
    for (const ts of [-1, 1] as const) {
      addMesh(foot, makeTalonToeGeo(0.195, 0.072, 0.092), matBronze, {
        x: ts * 0.03,
        y: -0.1,
        z: 0.01,
        ry: ts * 0.34,
      });
    }
    addMesh(foot, makeTalonToeGeo(0.145, 0.066, 0.08), matBronzeTrim, {
      y: -0.1,
      z: -0.012,
      ry: Math.PI,
    });

    return { thigh, shin, foot };
  };

  const legL = buildLeg(1);
  const legR = buildLeg(-1);

  const joints: WardenBJoints = {
    pelvis,
    waist,
    torso,
    heart,
    head,
    halo,
    haloTop,
    haloWingL,
    haloWingR,
    haloRing,
    shoulderL: leftArm.shoulder,
    upperArmL: leftArm.upperArm,
    forearmL: leftArm.forearm,
    lanceL: leftArm.lance,
    handL: leftArm.hand,
    shoulderR: rightArm.shoulder,
    upperArmR: rightArm.upperArm,
    forearmR: rightArm.forearm,
    lanceR: rightArm.lance,
    handR: rightArm.hand,
    thighL: legL.thigh,
    shinL: legL.shin,
    footL: legL.foot,
    thighR: legR.thigh,
    shinR: legR.shin,
    footR: legR.foot,
  };

  // --- Standard Attachments ---
  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';
  muzzle.position.set(0, -0.78, 0);
  rightArm.lance.add(muzzle);

  const carry = new THREE.Object3D();
  carry.name = 'carry';
  carry.position.set(0, 0.145, 0.25);
  torso.add(carry);

  const selectionRing = new THREE.Object3D();
  selectionRing.name = 'selection_ring';
  selectionRing.position.set(0, 0.02, 0);
  root.add(selectionRing);

  // --- Static Poses ---
  const setPose = (pose: string): void => {
    const p = pose as WardenBPose;
    for (const obj of Object.values(joints)) {
      obj.rotation.set(0, 0, 0);
      obj.scale.set(1, 1, 1);
    }
    pelvis.position.set(0, 1.06, 0);
    halo.position.set(0, 0.42, -0.195);
    leftArm.lance.rotation.set(-0.08, 0, 0.04);
    rightArm.lance.rotation.set(-0.08, 0, -0.04);

    if (p === 'turnaround') {
      // Heroic athletic poise with subtle knee flex, proud chest & wide planted stance!
      pelvis.position.y = 1.045;
      pelvis.rotation.x = -0.03;
      torso.rotation.x = 0.05;
      head.rotation.x = -0.02;
      leftArm.shoulder.rotation.set(0.06, 0, 0.22);
      leftArm.upperArm.rotation.set(-0.04, 0.08, 0.04);
      leftArm.forearm.rotation.set(-0.18, -0.06, 0.03);
      rightArm.shoulder.rotation.set(0.06, 0, -0.22);
      rightArm.upperArm.rotation.set(-0.04, -0.08, -0.04);
      rightArm.forearm.rotation.set(-0.18, 0.06, -0.03);
      legL.thigh.rotation.set(-0.07, 0.14, 0.1);
      legL.shin.rotation.x = 0.13;
      legL.foot.rotation.set(-0.06, 0, -0.1);
      legR.thigh.rotation.set(-0.07, -0.14, -0.1);
      legR.shin.rotation.x = 0.13;
      legR.foot.rotation.set(-0.06, 0, 0.1);
    } else if (p === 'idle') {
      pelvis.position.y = 1.035;
      torso.rotation.x = 0.04;
      head.rotation.x = -0.03;
      leftArm.shoulder.rotation.set(0.08, 0, 0.24);
      leftArm.forearm.rotation.set(-0.32, 0, 0);
      rightArm.shoulder.rotation.set(0.08, 0, -0.24);
      rightArm.forearm.rotation.set(-0.32, 0, 0);
      legL.thigh.rotation.set(-0.1, 0.12, 0.09);
      legL.shin.rotation.x = 0.18;
      legL.foot.rotation.set(-0.08, 0, -0.09);
      legR.thigh.rotation.set(-0.1, -0.12, -0.09);
      legR.shin.rotation.x = 0.18;
      legR.foot.rotation.set(-0.08, 0, 0.09);
    } else if (p === 'awaken') {
      pelvis.position.set(0, 0.64, -0.04);
      waist.rotation.x = 0.22;
      torso.rotation.x = 0.28;
      head.rotation.x = -0.18;
      halo.position.set(0, 0.47, -0.22);
      halo.scale.set(1.08, 1.08, 1.08);
      legR.thigh.rotation.set(0.18, -0.08, -0.1);
      legR.shin.rotation.x = 1.55;
      legR.foot.rotation.x = 0.52;
      legL.thigh.rotation.set(-1.12, 0.14, 0.12);
      legL.shin.rotation.x = 1.38;
      legL.foot.rotation.x = -0.26;
      rightArm.shoulder.rotation.set(-0.48, 0, -0.32);
      rightArm.forearm.rotation.set(-0.22, 0, 0);
      leftArm.shoulder.rotation.set(-0.24, 0.15, 0.44);
      leftArm.forearm.rotation.set(-0.34, 0, 0);
    } else if (p === 'channel') {
      pelvis.position.y = 1.02;
      torso.rotation.x = -0.08;
      head.rotation.x = -0.12;
      halo.scale.set(1.12, 1.12, 1.12);
      leftArm.shoulder.rotation.set(-0.92, -0.25, 0.52);
      leftArm.forearm.rotation.set(-0.52, 0, 0);
      rightArm.shoulder.rotation.set(-0.92, 0.25, -0.52);
      rightArm.forearm.rotation.set(-0.52, 0, 0);
      legL.thigh.rotation.set(-0.12, 0.12, 0.12);
      legL.shin.rotation.x = 0.22;
      legL.foot.rotation.set(-0.1, 0, -0.12);
      legR.thigh.rotation.set(-0.12, -0.12, -0.12);
      legR.shin.rotation.x = 0.22;
      legR.foot.rotation.set(-0.1, 0, 0.12);
    } else if (p === 'attack') {
      pelvis.position.set(0, 0.92, 0);
      torso.rotation.set(0.16, 0.08, 0);
      head.rotation.set(-0.14, -0.06, 0);
      leftArm.shoulder.rotation.set(-1.12, 0.36, 0.62);
      leftArm.forearm.rotation.set(-0.26, -0.08, 0);
      leftArm.lance.rotation.set(0.06, 0, 0.04);
      rightArm.shoulder.rotation.set(-1.12, -0.36, -0.62);
      rightArm.forearm.rotation.set(-0.26, 0.08, 0);
      rightArm.lance.rotation.set(0.06, 0, -0.04);
      legL.thigh.rotation.set(-0.34, 0.2, 0.28);
      legL.shin.rotation.x = 0.5;
      legL.foot.rotation.set(-0.16, 0, -0.28);
      legR.thigh.rotation.set(-0.26, -0.2, -0.28);
      legR.shin.rotation.x = 0.4;
      legR.foot.rotation.set(-0.14, 0, 0.28);
    }

    updatePistons();
  };

  setPose('turnaround');

  const dispose = () => disposeForgeRig(root, texList);

  return {
    id: 'warden_b',
    style,
    root,
    joints,
    attachments: { muzzle, carry, selection_ring: selectionRing },
    updatePistons,
    setPose,
    dispose,
  };
}
