/**
 * Bastion B — High-detail dual-style (Illustrated & Realistic PBR), animation-ready
 * Three.js 4-legged spider siege mech (Pass 2 Refined).
 *
 * Canonical fidelity targets (`bastion_b_concept` & `bastion_b_turnaround`):
 * - Burnt-rust ochre enamel (`#b85d2e` range) with crisp seams, rivets, mottling, chipping,
 *   and weathered ochre-yellow/charcoal edge-to-edge diagonal hazard stripes (zero UV kinks).
 * - Authentic weathered pewter-gunmetal steel (calibrated to avoid both sRGB pitch-black crush
 *   and chalky beige washout) across waist ring, bolted hip/knee/ankle drums, femur trusses,
 *   side ribbed tanks, 4 arched tubular roll-bars, hollow thruster nozzles, mortar rams, and
 *   fused 3-toe + heel anchor claws grounded flush on y = 0.
 * - Watertight outward-winding faceted amber-gold Geode Siege Core (`isCrystal: true`,
 *   non-indexed flat facets) glowing warmly inside an octagonal gunmetal collar.
 * - Sculpted front command sensor pod with overhanging brow visor, deep recessed gunmetal
 *   lens cavity, twin domed amber flood-optics, louvered chin bumper, and thick hoses.
 * - Rear-left curved exhaust stack (+X, -Z canonical tie-breaker) with bolted base flange,
 *   heat-shield ring, and soot-darkened flared rim; single rear-left deck louver grille.
 * - Twin chunky underslung hydraulic seismic demolition mortar rams with warm amber coils
 *   and telescoping inner shafts (zero gap during slam extension).
 * - Node-safe procedural canvas textures (`typeof document !== 'undefined'`).
 */
import * as THREE from 'three';
import {
  type ForgeUnitOptions,
  type ForgeUnitRig,
  type ForgeUnitStyle,
  addMesh,
  addTube,
  createPistonTracker,
  disposeForgeRig,
  extrudePoly,
  makeFacetedGeo,
  makeGlowTex,
  makeIllustratedEnamel,
  makeIllustratedHazard,
  makeIllustratedPewter,
  makeRealisticEnamelPBR,
  makeRealisticHazardPBR,
  makeRealisticHosePBR,
  makeRealisticSteelPBR,
  normalizeBoxUV,
} from '../forge-kit.ts';

export type BastionBPose = 'turnaround' | 'idle' | 'slam' | 'attack' | 'brace';
export type BastionLegId = 'FR' | 'FL' | 'BR' | 'BL';

export interface BastionBJoints extends Record<string, THREE.Object3D> {
  root: THREE.Group;
  pelvis: THREE.Group;
  waist: THREE.Group;
  torso: THREE.Group;
  sensorPod: THREE.Group;
  core: THREE.Group;
  exhaust: THREE.Group;
  drumL: THREE.Group;
  drumR: THREE.Group;
  ramL: THREE.Group;
  ramSlideL: THREE.Group;
  ramR: THREE.Group;
  ramSlideR: THREE.Group;
  thighFR: THREE.Group;
  shinFR: THREE.Group;
  footFR: THREE.Group;
  thighFL: THREE.Group;
  shinFL: THREE.Group;
  footFL: THREE.Group;
  thighBR: THREE.Group;
  shinBR: THREE.Group;
  footBR: THREE.Group;
  thighBL: THREE.Group;
  shinBL: THREE.Group;
  footBL: THREE.Group;
}

export type BastionBRig = ForgeUnitRig<BastionBJoints>;

// ============================================================
// SHARED CANONICAL RIG DIMENSIONS (read by animate.ts)
// ============================================================
export const BASTION_B_PELVIS_Y = 0.82;
export const BASTION_B_SOLE_HEIGHT = 0.14;

export interface BastionLegRestDef {
  id: BastionLegId;
  sx: 1 | -1; // +1 = unit LEFT (+X), -1 = unit RIGHT (-X)
  sz: 1 | -1; // +1 = FRONT (+Z), -1 = BACK (-Z)
  hipWorld: readonly [number, number, number];
  kneeWorld: readonly [number, number, number];
  footWorld: readonly [number, number, number];
  poleDir: readonly [number, number, number];
}

export const BASTION_B_LEGS: readonly BastionLegRestDef[] = [
  {
    id: 'FL', sx: 1, sz: 1,
    hipWorld: [0.44, 0.86, 0.30],
    kneeWorld: [0.96, 1.05, 0.69],
    footWorld: [1.26, BASTION_B_SOLE_HEIGHT, 0.92],
    poleDir: [0.22, 0.96, 0.16],
  },
  {
    id: 'FR', sx: -1, sz: 1,
    hipWorld: [-0.44, 0.86, 0.30],
    kneeWorld: [-0.96, 1.05, 0.69],
    footWorld: [-1.26, BASTION_B_SOLE_HEIGHT, 0.92],
    poleDir: [-0.22, 0.96, 0.16],
  },
  {
    id: 'BL', sx: 1, sz: -1,
    hipWorld: [0.44, 0.86, -0.30],
    kneeWorld: [0.98, 1.05, -0.71],
    footWorld: [1.30, BASTION_B_SOLE_HEIGHT, -0.96],
    poleDir: [0.22, 0.96, -0.16],
  },
  {
    id: 'BR', sx: -1, sz: -1,
    hipWorld: [-0.44, 0.86, -0.30],
    kneeWorld: [-0.98, 1.05, -0.71],
    footWorld: [-1.30, BASTION_B_SOLE_HEIGHT, -0.96],
    poleDir: [-0.22, 0.96, -0.16],
  },
];

// ============================================================
// GEOMETRY HELPERS
// ============================================================
function makeOctagonPts(rx: number, rz: number, bevelFrac = 0.44): [number, number][] {
  const bx = rx * (1 - bevelFrac);
  const bz = rz * (1 - bevelFrac);
  return [
    [-bx, -rz],
    [bx, -rz],
    [rx, -bz],
    [rx, bz],
    [bx, rz],
    [-bx, rz],
    [-rx, bz],
    [-rx, -bz],
  ];
}

/** Build a sloped 8-sided frustum shell with strictly outward CCW normals. */
function makeOctagonFrustum(
  rxBot: number,
  rzBot: number,
  rxTop: number,
  rzTop: number,
  height: number,
  bevelFrac = 0.44,
): THREE.BufferGeometry {
  const bot = makeOctagonPts(rxBot, rzBot, bevelFrac);
  const top = makeOctagonPts(rxTop, rzTop, bevelFrac);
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
    positions.push(...a, ...b, ...c);
    uvs.push(...ua, ...ub, ...uc);
  };
  const n = bot.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const b0: [number, number, number] = [bot[i]![0], 0, bot[i]![1]];
    const b1: [number, number, number] = [bot[j]![0], 0, bot[j]![1]];
    const t0: [number, number, number] = [top[i]![0], height, top[i]![1]];
    const t1: [number, number, number] = [top[j]![0], height, top[j]![1]];
    pushTri(b0, t0, t1, [0, 0], [0, 1], [1, 1]);
    pushTri(b0, t1, b1, [0, 0], [1, 1], [1, 0]);
    pushTri([0, height, 0], t1, t0, [0.5, 0.5], [1, 1], [0, 1]);
    pushTri([0, 0, 0], b0, b1, [0.5, 0.5], [0, 0], [1, 0]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build a crisp single sloped armor wedge face with **planar tangent-space UVs**
 * so diagonal hazard stripes stay 100% straight and parallel across trapezoids
 * (eliminating the triangle-diagonal V-chevron kink!).
 */
function makeFacetPanel(
  b0: [number, number],
  b1: [number, number],
  t0: [number, number],
  t1: [number, number],
  yBot: number,
  yTop: number,
  thickness = 0.036,
): { geo: THREE.BufferGeometry; center: THREE.Vector3; normal: THREE.Vector3 } {
  const va = new THREE.Vector3(b0[0], yBot, b0[1]);
  const vb = new THREE.Vector3(b1[0], yBot, b1[1]);
  const vc = new THREE.Vector3(t1[0], yTop, t1[1]);
  const vd = new THREE.Vector3(t0[0], yTop, t0[1]);

  const eBottom = new THREE.Vector3().subVectors(vb, va);
  const eLeft = new THREE.Vector3().subVectors(vd, va);
  const nrm = new THREE.Vector3().crossVectors(eLeft, eBottom).normalize();
  const off = nrm.clone().multiplyScalar(thickness);

  const a1 = va.clone().add(off);
  const b1p = vb.clone().add(off);
  const c1 = vc.clone().add(off);
  const d1 = vd.clone().add(off);

  // Orthonormal planar basis on outer face for zero-warp trapezoidal UV projection
  const center = new THREE.Vector3().add(a1).add(b1p).add(c1).add(d1).multiplyScalar(0.25);
  const uAxis = eBottom.clone().normalize();
  const vAxis = new THREE.Vector3().crossVectors(nrm, uAxis).normalize();
  // Ensure vAxis points upward (+Y)
  if (vAxis.y < 0) vAxis.negate();
  const halfW = Math.max(0.1, eBottom.length() * 0.5);
  const heightSpan = Math.max(0.1, Math.abs(vd.clone().sub(center).dot(vAxis)) * 2.0);
  const planarUV = (p: THREE.Vector3): [number, number] => {
    const rel = p.clone().sub(center);
    return [rel.dot(uAxis) / (halfW * 2) + 0.5, rel.dot(vAxis) / heightSpan + 0.5];
  };

  const positions: number[] = [];
  const uvs: number[] = [];
  const tri = (p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, u0: [number, number], u1: [number, number], u2: [number, number]) => {
    positions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    uvs.push(...u0, ...u1, ...u2);
  };
  // Outer face (planar UVs — straight parallel stripes!)
  tri(a1, d1, c1, planarUV(a1), planarUV(d1), planarUV(c1));
  tri(a1, c1, b1p, planarUV(a1), planarUV(c1), planarUV(b1p));
  // Inner face
  tri(va, vc, vd, [0, 0], [1, 1], [0, 1]);
  tri(va, vb, vc, [0, 0], [1, 0], [1, 1]);
  // 4 side bevel walls
  tri(va, a1, b1p, [0, 0], [0, 0.15], [1, 0.15]);
  tri(va, b1p, vb, [0, 0], [1, 0.15], [1, 0]);
  tri(vb, b1p, c1, [0, 0], [0, 0.15], [1, 0.15]);
  tri(vb, c1, vc, [0, 0], [1, 0.15], [1, 0]);
  tri(vc, c1, d1, [0, 0], [0, 0.15], [1, 0.15]);
  tri(vc, d1, vd, [0, 0], [1, 0.15], [1, 0]);
  tri(vd, d1, a1, [0, 0], [0, 0.15], [1, 0.15]);
  tri(vd, a1, va, [0, 0], [1, 0.15], [1, 0]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return { geo, center, normal: nrm };
}

/**
 * Watertight faceted quartz/geode crystal spire with strictly OUTWARD CCW winding
 * AND per-facet vertex colors (warm honey-amber → incandescent gold) so the geode
 * reads with crisp illustrated mineral facets and zero white glare blowouts!
 */
function makeGeodeSpire(
  radius: number,
  shaftH: number,
  tipH: number,
  sides = 7,
  colorShift = 0,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const rMid = radius * 0.90;
  const rBase = radius * 1.05;
  const tip = new THREE.Vector3(0, shaftH + tipH, 0);
  const baseCenter = new THREE.Vector3(0, 0, 0);
  const interior = new THREE.Vector3(0, shaftH * 0.42, 0);
  const tmpC = new THREE.Color();

  const pushOutwardTri = (
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    u0: [number, number],
    u1: [number, number],
    u2: [number, number],
    facetTone: number,
    refCenter = interior,
  ) => {
    const e1 = new THREE.Vector3().subVectors(p1, p0);
    const e2 = new THREE.Vector3().subVectors(p2, p0);
    const n = new THREE.Vector3().crossVectors(e1, e2);
    const triC = new THREE.Vector3().add(p0).add(p1).add(p2).multiplyScalar(1 / 3);
    const out = triC.clone().sub(refCenter);
    const swap = n.dot(out) < 0;
    const a = swap ? p0 : p0;
    const b = swap ? p2 : p1;
    const c = swap ? p1 : p2;
    const ua = swap ? u0 : u0;
    const ub = swap ? u2 : u1;
    const uc = swap ? u1 : u2;
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    uvs.push(...ua, ...ub, ...uc);
    // Rich honey-amber mineral shading (zero blown-out white apex!)
    const maxY = Math.max(0.01, shaftH + tipH);
    for (const v of [a, b, c]) {
      const h = Math.max(0, Math.min(1, v.y / maxY));
      const rCol = Math.min(1, 0.72 + h * 0.24 + facetTone * 0.10);
      const gCol = Math.min(1, Math.max(0.18, 0.28 + h * 0.32 + facetTone * 0.14 + colorShift * 0.06));
      const bCol = Math.min(1, Math.max(0.01, 0.02 + h * 0.10 + (facetTone > 0.4 ? 0.08 : 0)));
      tmpC.setRGB(rCol, gCol, bCol);
      colors.push(tmpC.r, tmpC.g, tmpC.b);
    }
  };

  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const bulge0 = 0.92 + 0.14 * Math.sin(i * 2.1 + colorShift);
    const bulge1 = 0.92 + 0.14 * Math.sin((i + 1) * 2.1 + colorShift);
    const sH0 = shaftH * (0.86 + 0.18 * Math.cos(i * 1.7 + colorShift));
    const sH1 = shaftH * (0.86 + 0.18 * Math.cos((i + 1) * 1.7 + colorShift));
    const b0 = new THREE.Vector3(Math.cos(a0) * rBase * bulge0, 0, Math.sin(a0) * rBase * bulge0);
    const b1 = new THREE.Vector3(Math.cos(a1) * rBase * bulge1, 0, Math.sin(a1) * rBase * bulge1);
    const m0 = new THREE.Vector3(Math.cos(a0) * rMid * bulge0, sH0, Math.sin(a0) * rMid * bulge0);
    const m1 = new THREE.Vector3(Math.cos(a1) * rMid * bulge1, sH1, Math.sin(a1) * rMid * bulge1);
    const tone = i % 2 === 0 ? 0.55 : -0.45;
    const cTone = i % 3 === 0 ? 0.85 : i % 3 === 1 ? 0.15 : -0.35;

    pushOutwardTri(b0, m0, m1, [0, 0.05], [0, 0.56], [1, 0.56], tone);
    pushOutwardTri(b0, m1, b1, [0, 0.05], [1, 0.56], [1, 0.05], tone * 0.8);
    pushOutwardTri(m0, tip, m1, [0, 0.56], [0.5, 1.0], [1, 0.56], cTone);
    pushOutwardTri(baseCenter, b0, b1, [0.5, 0], [0, 0], [1, 0], -0.4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Build a limb segment aligned from local origin (0,0,0) to local vector (dx,dy,dz). */
function makeAlignedGroup(dx: number, dy: number, dz: number): { group: THREE.Group; len: number } {
  const dir = new THREE.Vector3(dx, dy, dz);
  const len = dir.length();
  const group = new THREE.Group();
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  return { group, len };
}

/** Build a non-centered beveled polygon extruded along Z (keeps origin exact!). */
function extrudePolyAtOrigin(
  pts: [number, number][],
  depth: number,
  bevel = 0.012,
  bevelSeg = 1,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i]![0], pts[i]![1]);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, depth - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: bevelSeg,
  });
  geo.translate(0, 0, -(Math.max(0.01, depth - bevel * 2) * 0.5));
  return normalizeBoxUV(geo);
}

/** Edge-to-edge weathered diagonal hazard texture (no border box frame!). */
function makeSeamlessHazard(
  direction: 'backslash' | 'slash',
  bars = 3,
  yellowHex = '#cf9532',
  stripeHex = '#2a2622',
): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = yellowHex;
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = stripeHex;
  const pitch = s / (bars * 0.68);
  const barW = pitch * 0.46;
  for (let x = -s; x < s * 2; x += pitch) {
    ctx.beginPath();
    if (direction === 'backslash') {
      ctx.moveTo(x, 0); ctx.lineTo(x + barW, 0);
      ctx.lineTo(x + barW + s * 0.90, s); ctx.lineTo(x + s * 0.90, s);
    } else {
      ctx.moveTo(x, s); ctx.lineTo(x + barW, s);
      ctx.lineTo(x + barW + s * 0.90, 0); ctx.lineTo(x + s * 0.90, 0);
    }
    ctx.closePath();
    ctx.fill();
  }
  // Subtle industrial paint scuffs & weathering
  let seed = direction === 'backslash' ? 731 : 859;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 120; i++) {
    ctx.fillStyle = rand() > 0.42 ? 'rgba(135,126,112,0.36)' : 'rgba(54,48,42,0.36)';
    ctx.fillRect(rand() * s, rand() * s, 2 + rand() * 10, 1.5 + rand() * 4.5);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function buildBastionB(options?: ForgeUnitOptions): BastionBRig {
  const style: ForgeUnitStyle = options?.style ?? 'illustrated';
  const realistic = style === 'realistic';
  const texList: THREE.Texture[] = [];
  const track = <T extends THREE.Texture | null>(t: T): T => {
    if (t) texList.push(t);
    return t;
  };
  const trackPBR = (s: { map: THREE.Texture | null; normalMap: THREE.Texture | null; roughnessMap: THREE.Texture | null; metalnessMap: THREE.Texture | null }) => {
    track(s.map);
    track(s.normalMap);
    track(s.roughnessMap);
    track(s.metalnessMap);
    return s;
  };

  // ============================================================
  // MATERIALS (Dual-style: Illustrated & Realistic PBR)
  // ============================================================
  let matArmor: THREE.MeshStandardMaterial;
  let matArmorDark: THREE.MeshStandardMaterial;
  let matHazardSlash: THREE.MeshStandardMaterial;
  let matHazardBack: THREE.MeshStandardMaterial;
  let matSteel: THREE.MeshStandardMaterial;
  let matDarkSteel: THREE.MeshStandardMaterial;
  let matHeatSteel: THREE.MeshStandardMaterial;
  let matRod: THREE.MeshStandardMaterial;
  let matHose: THREE.MeshStandardMaterial;
  let matBore: THREE.MeshBasicMaterial;
  let matCrystal: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
  let matCrystalCore: THREE.MeshBasicMaterial;
  let matOptic: THREE.MeshStandardMaterial;
  let matCoil: THREE.MeshStandardMaterial;
  let matRivet: THREE.MeshStandardMaterial;

  if (!realistic) {
    // Rich weathered burnt-rust ochre enamel matching canonical hero (#b85d2e mid-tone)
    const texArmor = track(makeIllustratedEnamel(101, '#c26939', '#a24e24', '#713014', true, 'rgba(170,162,148,0.52)'));
    const texArmorTrim = track(makeIllustratedEnamel(202, '#b0592d', '#8c411c', '#5e270f', false, 'rgba(165,158,144,0.44)'));
    const texHazSlash = track(makeSeamlessHazard('slash', 2.4, '#c78c2d', '#282420')) ?? track(makeIllustratedHazard('slash', 2, '#c78c2d', '#282420'));
    const texHazBack = track(makeSeamlessHazard('backslash', 2.4, '#c78c2d', '#282420')) ?? track(makeIllustratedHazard('backslash', 2, '#c78c2d', '#282420'));
    // Calibrated weathered pewter-gunmetal steel (readable crease detail, never crushed black or chalky cream)
    const texPewter = track(makeIllustratedPewter(707, '#a8a49c'));
    const texPewterDark = track(makeIllustratedPewter(719, '#8c877f'));
    const texOptic = track(makeGlowTex('#fff8d8', '#ff9e1c', '#7a2b00'));
    const texCoil = track(makeGlowTex('#ffefb0', '#ff9212', '#a84404'));

    matBore = new THREE.MeshBasicMaterial({ color: '#1b1816' });
    matArmor = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: texArmor,
      roughness: 0.72,
      metalness: 0.10,
      envMapIntensity: 0.55,
    });
    matArmorDark = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: texArmorTrim,
      roughness: 0.76,
      metalness: 0.12,
      envMapIntensity: 0.5,
    });
    matHazardSlash = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: texHazSlash,
      roughness: 0.74,
      metalness: 0.08,
      envMapIntensity: 0.5,
    });
    matHazardBack = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: texHazBack,
      roughness: 0.74,
      metalness: 0.08,
      envMapIntensity: 0.5,
    });
    matSteel = new THREE.MeshStandardMaterial({
      color: '#95918a',
      map: texPewter,
      roughness: 0.52,
      metalness: 0.24,
      envMapIntensity: 0.65,
    });
    matDarkSteel = new THREE.MeshStandardMaterial({
      color: '#6f6b64',
      map: texPewterDark,
      roughness: 0.58,
      metalness: 0.26,
      envMapIntensity: 0.55,
    });
    matHeatSteel = new THREE.MeshStandardMaterial({
      color: '#726c66',
      map: texPewterDark,
      roughness: 0.46,
      metalness: 0.34,
      envMapIntensity: 0.65,
    });
    matRod = new THREE.MeshStandardMaterial({
      color: '#bfbbb3',
      roughness: 0.28,
      metalness: 0.68,
    });
    matHose = new THREE.MeshStandardMaterial({
      color: '#48433d',
      roughness: 0.82,
      metalness: 0.10,
    });
    matRivet = new THREE.MeshStandardMaterial({
      color: '#88837c',
      roughness: 0.48,
      metalness: 0.38,
    });
    // Per-facet vertex-colored honey-amber mineral geode (rich facet contrast, ZERO white glare!)
    matCrystal = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      emissive: '#9c4200',
      emissiveIntensity: 0.22,
      roughness: 0.74,
      metalness: 0.02,
      envMapIntensity: 0.08,
      flatShading: true,
    });
    matCrystalCore = new THREE.MeshBasicMaterial({
      color: '#fff2b0',
    });
    matOptic = new THREE.MeshStandardMaterial({
      color: '#ffb42e',
      map: texOptic,
      emissive: '#ff8010',
      emissiveIntensity: 1.55,
      roughness: 0.35,
      metalness: 0.04,
      envMapIntensity: 0.2,
    });
    matCoil = new THREE.MeshStandardMaterial({
      color: '#ffa828',
      map: texCoil,
      emissive: '#ea7208',
      emissiveIntensity: 1.05,
      roughness: 0.36,
      metalness: 0.06,
      envMapIntensity: 0.2,
    });
  } else {
    matBore = new THREE.MeshBasicMaterial({ color: '#141312' });
    const pbrArmor = trackPBR(makeRealisticEnamelPBR(101, '#c26939', '#a24e24', '#713014', '#aeb4bc'));
    const pbrArmorDark = trackPBR(makeRealisticEnamelPBR(202, '#b0592d', '#8c411c', '#5e270f', '#a0a6ae'));
    const pbrHazSlash = trackPBR(makeRealisticHazardPBR('slash', 2.4, '#c78c2d', '#252629'));
    const pbrHazBack = trackPBR(makeRealisticHazardPBR('backslash', 2.4, '#c78c2d', '#252629'));
    const pbrSteel = trackPBR(makeRealisticSteelPBR('#888d95', false, 707));
    const pbrDarkSteel = trackPBR(makeRealisticSteelPBR('#5a5e65', false, 733));
    const pbrHeatSteel = trackPBR(makeRealisticSteelPBR('#6f747c', true, 909));
    const pbrHose = trackPBR(makeRealisticHosePBR());
    const texOptic = track(makeGlowTex('#fff7d0', '#ff9a1c', '#823000'));
    const texCoil = track(makeGlowTex('#ffefb0', '#ff9212', '#b84c04'));

    matArmor = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: pbrArmor.map,
      normalMap: pbrArmor.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: pbrArmor.roughnessMap,
      metalnessMap: pbrArmor.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
      clearcoat: 0.08,
      clearcoatRoughness: 0.55,
    });
    matArmorDark = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: pbrArmorDark.map,
      normalMap: pbrArmorDark.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: pbrArmorDark.roughnessMap,
      metalnessMap: pbrArmorDark.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
    });
    matHazardSlash = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: pbrHazSlash.map,
      normalMap: pbrHazSlash.normalMap,
      roughnessMap: pbrHazSlash.roughnessMap,
      metalnessMap: pbrHazSlash.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
    });
    matHazardBack = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: pbrHazBack.map,
      normalMap: pbrHazBack.normalMap,
      roughnessMap: pbrHazBack.roughnessMap,
      metalnessMap: pbrHazBack.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
    });
    matSteel = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: pbrSteel.map,
      normalMap: pbrSteel.normalMap,
      roughnessMap: pbrSteel.roughnessMap,
      roughness: 1.0,
      metalness: 0.86,
    });
    matDarkSteel = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: pbrDarkSteel.map,
      normalMap: pbrDarkSteel.normalMap,
      roughnessMap: pbrDarkSteel.roughnessMap,
      roughness: 1.0,
      metalness: 0.84,
    });
    matHeatSteel = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: pbrHeatSteel.map,
      normalMap: pbrHeatSteel.normalMap,
      roughnessMap: pbrHeatSteel.roughnessMap,
      roughness: 1.0,
      metalness: 0.90,
    });
    matRod = new THREE.MeshStandardMaterial({
      color: '#dfe3e9',
      roughness: 0.14,
      metalness: 0.96,
    });
    matHose = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: pbrHose.map,
      normalMap: pbrHose.normalMap,
      roughnessMap: pbrHose.roughnessMap,
      roughness: 1.0,
      metalness: 0.18,
    });
    matRivet = new THREE.MeshStandardMaterial({
      color: '#aeb4bc',
      roughness: 0.28,
      metalness: 0.90,
    });
    matCrystal = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      vertexColors: true,
      emissive: '#e07206',
      emissiveIntensity: 0.56,
      roughness: 0.14,
      metalness: 0.02,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      flatShading: true,
    });
    matCrystalCore = new THREE.MeshBasicMaterial({
      color: '#fff4bc',
    });
    matOptic = new THREE.MeshPhysicalMaterial({
      color: '#ffb632',
      map: texOptic,
      emissive: '#ff8010',
      emissiveIntensity: 1.8,
      roughness: 0.08,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    });
    matCoil = new THREE.MeshStandardMaterial({
      color: '#ffa828',
      map: texCoil,
      emissive: '#f2780c',
      emissiveIntensity: 1.35,
      roughness: 0.16,
      metalness: 0.12,
    });
  }

  // ============================================================
  // ROOT & PISTON TRACKER
  // ============================================================
  const root = new THREE.Group();
  root.name = 'bastion_b';
  const pistons = createPistonTracker(root, matDarkSteel, matSteel, matRod);

  // ============================================================
  // PELVIS (Lower Spider Chassis Hub)
  // ============================================================
  const pelvis = new THREE.Group();
  pelvis.name = 'pelvis';
  pelvis.position.set(0, BASTION_B_PELVIS_Y, 0);
  root.add(pelvis);

  const pelvisBody = normalizeBoxUV(extrudePoly(makeOctagonPts(0.45, 0.37, 0.34), 0.34, 0.024, 1));
  addMesh(pelvis, pelvisBody, matArmor, { rx: Math.PI / 2, y: 0.0 });

  const bellyGeo = normalizeBoxUV(extrudePoly(makeOctagonPts(0.36, 0.28, 0.36), 0.10, 0.015, 1));
  addMesh(pelvis, bellyGeo, matDarkSteel, { rx: Math.PI / 2, y: -0.17 });

  // Front armored bumper crest / codpiece + rivets
  addMesh(pelvis, normalizeBoxUV(new THREE.BoxGeometry(0.24, 0.26, 0.12)), matArmorDark, { y: -0.02, z: 0.37 });
  addMesh(pelvis, new THREE.BoxGeometry(0.16, 0.13, 0.04), matSteel, { y: -0.02, z: 0.43 });
  for (const ry of [-0.08, 0.06]) {
    for (const rx of [-0.08, 0.08]) {
      addMesh(pelvis, new THREE.CylinderGeometry(0.015, 0.015, 0.028, 8), matRivet, { x: rx, y: ry, z: 0.435, rx: Math.PI / 2 });
    }
  }

  // Rear pelvis armored utility hatch + subtle painted bolts & seam trim (no black plaque!)
  addMesh(pelvis, normalizeBoxUV(new THREE.BoxGeometry(0.46, 0.26, 0.11)), matArmorDark, { y: -0.01, z: -0.36 });
  addMesh(pelvis, new THREE.BoxGeometry(0.28, 0.15, 0.042), matSteel, { y: -0.01, z: -0.415 });
  addMesh(pelvis, new THREE.BoxGeometry(0.20, 0.024, 0.052), matDarkSteel, { y: 0.02, z: -0.418 });
  addMesh(pelvis, new THREE.BoxGeometry(0.20, 0.024, 0.052), matDarkSteel, { y: -0.04, z: -0.418 });
  for (const rx of [-0.18, 0.18]) {
    for (const ry of [-0.08, 0.07]) {
      addMesh(pelvis, new THREE.CylinderGeometry(0.012, 0.012, 0.024, 6), matRivet, { x: rx, y: ry, z: -0.415, rx: Math.PI / 2 });
    }
  }

  // Side armored flank trim bars bridging front & rear hip drums
  for (const sx of [-1, 1] as const) {
    addMesh(pelvis, new THREE.BoxGeometry(0.09, 0.20, 0.42), matDarkSteel, { x: sx * 0.42, y: 0.0 });
    addMesh(pelvis, new THREE.CylinderGeometry(0.048, 0.048, 0.13, 10), matSteel, { x: sx * 0.45, y: 0.06, rz: Math.PI / 2 });
  }

  // ============================================================
  // WAIST TURRET RING (squatter, thicker collar)
  // ============================================================
  const waist = new THREE.Group();
  waist.name = 'waist';
  waist.position.set(0, 0.16, 0);
  pelvis.add(waist);

  addMesh(waist, new THREE.CylinderGeometry(0.40, 0.42, 0.08, 16), matDarkSteel, { y: -0.01 });
  addMesh(waist, new THREE.CylinderGeometry(0.36, 0.38, 0.14, 16), matSteel, { y: 0.07 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    addMesh(waist, new THREE.BoxGeometry(0.048, 0.055, 0.055), matDarkSteel, {
      x: Math.cos(a) * 0.38,
      y: 0.05,
      z: Math.sin(a) * 0.38,
      ry: -a,
    });
  }
  addMesh(waist, new THREE.CylinderGeometry(0.44, 0.39, 0.06, 16), matDarkSteel, { y: 0.14 });

  // Thick braided hoses looping from waist into carapace underside
  for (const sx of [-1, 1] as const) {
    addTube(waist, [
      [sx * 0.28, -0.01, 0.30],
      [sx * 0.44, 0.04, 0.35],
      [sx * 0.49, 0.14, 0.22],
      [sx * 0.43, 0.20, 0.08],
    ], 0.030, matHose, 16, 8);
    addTube(waist, [
      [sx * 0.30, -0.01, -0.27],
      [sx * 0.45, 0.05, -0.33],
      [sx * 0.49, 0.14, -0.20],
      [sx * 0.43, 0.20, -0.06],
    ], 0.028, matHose, 16, 8);
  }

  // ============================================================
  // UPPER CARAPACE (TORSO) — Deeper armored hull thickness
  // ============================================================
  const torso = new THREE.Group();
  torso.name = 'torso';
  torso.position.set(0, 0.15, 0);
  waist.add(torso);

  // Lower beveled gunmetal under-hull skirt
  addMesh(torso, makeOctagonFrustum(0.56, 0.51, 0.87, 0.79, 0.17, 0.42), matDarkSteel, { y: -0.02 });
  // Rim bumper gunmetal belt
  addMesh(torso, makeOctagonFrustum(0.89, 0.81, 0.89, 0.81, 0.062, 0.42), matSteel, { y: 0.145 });
  // Main upper sloped octagonal carapace (burnt-rust ochre)
  addMesh(torso, makeOctagonFrustum(0.86, 0.78, 0.57, 0.53, 0.28, 0.42), matArmor, { y: 0.20 });
  // Steel top deck lip molding
  addMesh(torso, makeOctagonFrustum(0.59, 0.55, 0.56, 0.52, 0.042, 0.42), matSteel, { y: 0.47 });

  const botOct = makeOctagonPts(0.85, 0.77, 0.42);
  const topOct = makeOctagonPts(0.58, 0.54, 0.42);
  const shrinkEdge = (
    p0: [number, number],
    p1: [number, number],
    frac: number,
  ): [[number, number], [number, number]] => {
    const mx = (p0[0] + p1[0]) * 0.5;
    const mz = (p0[1] + p1[1]) * 0.5;
    return [
      [mx + (p0[0] - mx) * frac, mz + (p0[1] - mz) * frac],
      [mx + (p1[0] - mx) * frac, mz + (p1[1] - mz) * frac],
    ];
  };

  // Build raised faceted panels with **planar UV projection** (zero chevron kinks!)
  const facetData: { center: THREE.Vector3; normal: THREE.Vector3 }[] = [];
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    const [sb0, sb1] = shrinkEdge(botOct[i]!, botOct[j]!, 0.86);
    const [st0, st1] = shrinkEdge(topOct[i]!, topOct[j]!, 0.86);
    let mat: THREE.Material = matArmor;
    if (i === 3) mat = matHazardSlash;      // front-left cheek (+X, +Z)
    else if (i === 5) mat = matHazardBack;  // front-right cheek (-X, +Z)
    else if (i === 4) mat = matArmorDark;   // front center

    const panel = makeFacetPanel(sb0, sb1, st0, st1, 0.215, 0.468, 0.024);
    addMesh(torso, panel.geo, mat);
    facetData.push({ center: panel.center, normal: panel.normal });

    // Riveted panel corner seam strips
    const cb = botOct[i]!;
    const ct = topOct[i]!;
    const sDir = new THREE.Vector3(ct[0] - cb[0], 0.265, ct[1] - cb[1]);
    const sLen = sDir.length();
    const sMid = new THREE.Vector3((cb[0] + ct[0]) * 0.5, 0.34, (cb[1] + ct[1]) * 0.5);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.056, sLen, 0.044), matSteel);
    strip.position.copy(sMid);
    strip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sDir.normalize());
    strip.castShadow = true;
    strip.receiveShadow = true;
    torso.add(strip);

    for (const t of [0.16, 0.5, 0.84]) {
      const rx = cb[0] + (ct[0] - cb[0]) * t;
      const rz = cb[1] + (ct[1] - cb[1]) * t;
      const ry = 0.22 + 0.24 * t;
      const rn = new THREE.Vector3(rx, 0.16, rz).normalize();
      addMesh(torso, new THREE.SphereGeometry(0.015, 6, 6), matRivet, {
        x: rx + rn.x * 0.026,
        y: ry + rn.y * 0.026,
        z: rz + rn.z * 0.026,
      });
    }
  }

  // Subtle perimeter border framing & recessed louver on front center (i=4) & back center (i=0) panels (NO braille ball dots!)
  for (const idx of [0, 4]) {
    const fd = facetData[idx]!;
    const qFace = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), fd.normal);
    const plate = new THREE.Group();
    plate.position.copy(fd.center).addScaledVector(fd.normal, 0.004);
    plate.quaternion.copy(qFace);
    if (idx === 4) {
      // Subtle lower steel seam trim plate with tiny flush perimeter bolts
      addMesh(plate, new THREE.BoxGeometry(0.32, 0.022, 0.055), matSteel, { y: 0.0, z: 0.045 });
      for (const rx of [-0.13, 0.13]) {
        addMesh(plate, new THREE.CylinderGeometry(0.010, 0.010, 0.028, 6), matRivet, { x: rx, y: 0.003, z: 0.045 });
      }
    } else {
      // Recessed louvered radiator vent grille on back center panel!
      addMesh(plate, new THREE.BoxGeometry(0.32, 0.024, 0.14), matSteel, { y: 0.002 });
      addMesh(plate, new THREE.BoxGeometry(0.26, 0.028, 0.095), matBore, { y: 0.001 });
      for (const lz of [-0.032, -0.011, 0.011, 0.032]) {
        addMesh(plate, new THREE.BoxGeometry(0.26, 0.030, 0.011), matDarkSteel, { y: 0.002, z: lz });
      }
    }
    torso.add(plate);
  }

  // True OPEN-BORE hollow chamfered thruster nozzles with pitch-dark recessed interior cavities!
  const addHollowNozzle = (fd: { center: THREE.Vector3; normal: THREE.Vector3 }, offsetX: number, offsetZ: number, radius = 0.080) => {
    const holder = new THREE.Group();
    const uAxis = new THREE.Vector3(0, 1, 0).cross(fd.normal).normalize();
    const vAxis = new THREE.Vector3().crossVectors(fd.normal, uAxis).normalize();
    holder.position.copy(fd.center)
      .addScaledVector(uAxis, offsetX)
      .addScaledVector(vAxis, offsetZ)
      .addScaledVector(fd.normal, -0.014);
    holder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), fd.normal);

    // Outer bolted mounting flange
    addMesh(holder, new THREE.CylinderGeometry(radius * 1.16, radius * 1.26, 0.030, 14), matDarkSteel, { y: 0.012 });
    // Pitch-dark recessed bore interior (sunk strictly BELOW nozzle rim lip!)
    addMesh(holder, new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, 0.034, 14), matBore, { y: 0.024 });
    // Open-ended thick outer nozzle shroud ring (so the top visually drops into the dark bore!)
    const ringGeo = new THREE.TorusGeometry(radius * 0.80, radius * 0.16, 8, 16);
    addMesh(holder, ringGeo, matSteel, { y: 0.068, rx: Math.PI / 2 });
    addMesh(holder, new THREE.CylinderGeometry(radius * 0.92, radius * 1.04, 0.062, 14, 1, true), matSteel, { y: 0.042 });
    torso.add(holder);
  };

  // Facet indices: 2 = LEFT (+X), 6 = RIGHT (-X), 1 = BACK-LEFT (+X,-Z), 7 = BACK-RIGHT (-X,-Z)
  // Twin heavy circular hollow thruster nozzles on LEFT (+X) and RIGHT (-X) mid-slopes!
  addHollowNozzle(facetData[2]!, -0.15, 0.0, 0.078);
  addHollowNozzle(facetData[2]!, 0.15, 0.0, 0.078);
  addHollowNozzle(facetData[6]!, -0.15, 0.0, 0.078);
  addHollowNozzle(facetData[6]!, 0.15, 0.0, 0.078);

  // Clean flush bolted port on BACK-RIGHT (-X, -Z) (no crooked clipping stubs!)
  addHollowNozzle(facetData[7]!, 0.0, 0.01, 0.068);

  // Single louvered cooling grille on the REAR-LEFT deck beside the exhaust stack (matches turnaround top_down!)
  const grille = new THREE.Group();
  grille.position.set(0.32, 0.506, -0.42);
  grille.rotation.set(0, -0.22, 0);
  addMesh(grille, new THREE.BoxGeometry(0.22, 0.030, 0.14), matDarkSteel);
  for (let k = -2; k <= 2; k++) {
    addMesh(grille, new THREE.BoxGeometry(0.18, 0.020, 0.014), matSteel, { z: k * 0.022, y: 0.016 });
  }
  torso.add(grille);

  // Enlarged bolted central rear counterweight power bumper block (180_back silhouette!)
  addMesh(torso, normalizeBoxUV(new THREE.BoxGeometry(0.46, 0.21, 0.20)), matSteel, { y: 0.09, z: -0.60 });
  addMesh(torso, new THREE.BoxGeometry(0.34, 0.12, 0.07), matDarkSteel, { y: 0.09, z: -0.695 });
  for (const rx of [-0.18, 0.18]) {
    addMesh(torso, new THREE.CylinderGeometry(0.016, 0.016, 0.035, 8), matRivet, { x: rx, y: 0.14, z: -0.695, rx: Math.PI / 2 });
    addMesh(torso, new THREE.CylinderGeometry(0.016, 0.016, 0.035, 8), matRivet, { x: rx, y: 0.04, z: -0.695, rx: Math.PI / 2 });
  }

  // Strictly HORIZONTAL ribbed cylindrical pressure tanks cradled with steel mounting straps!
  const buildDrum = (sx: 1 | -1, name: string): THREE.Group => {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(sx * 0.63, 0.055, -0.35);
    g.rotation.set(0, sx * -0.52, 0);
    addMesh(g, new THREE.CylinderGeometry(0.118, 0.118, 0.46, 16), matSteel, { rx: Math.PI / 2 });
    for (const bz of [-0.15, 0.0, 0.15]) {
      addMesh(g, new THREE.CylinderGeometry(0.135, 0.135, 0.040, 16), matDarkSteel, { z: bz, rx: Math.PI / 2 });
      // Cradle strap bracket linking tank cleanly up into the hull underside!
      if (bz !== 0) {
        addMesh(g, new THREE.BoxGeometry(0.08, 0.11, 0.044), matDarkSteel, { y: 0.105, z: bz });
      }
    }
    for (const bz of [-0.235, 0.235]) {
      addMesh(g, new THREE.CylinderGeometry(0.082, 0.110, 0.042, 14), matDarkSteel, { z: bz, rx: Math.PI / 2 });
    }
    torso.add(g);
    return g;
  };
  const drumL = buildDrum(1, 'drumL');
  const drumR = buildDrum(-1, 'drumR');

  // Chunkier curved rear-left exhaust stack (canonical tie-breaker: unit LEFT +X, REAR -Z)
  const exhaust = new THREE.Group();
  exhaust.name = 'exhaust';
  exhaust.position.set(0.46, 0.42, -0.43);
  addMesh(exhaust, new THREE.CylinderGeometry(0.132, 0.148, 0.075, 14), matDarkSteel, { y: 0.02 });
  addMesh(exhaust, new THREE.CylinderGeometry(0.108, 0.118, 0.11, 14), matSteel, { y: 0.07 });
  addTube(exhaust, [
    [0.0, 0.06, 0.0],
    [0.04, 0.22, -0.04],
    [0.09, 0.32, -0.08],
    [0.16, 0.35, -0.11],
  ], 0.074, matHeatSteel, 14, 12);
  // Flared beveled exhaust lip with deep dark hollow bore
  const tip = new THREE.Group();
  tip.position.set(0.16, 0.35, -0.11);
  tip.rotation.set(-0.36, -0.30, -1.00);
  addMesh(tip, new THREE.TorusGeometry(0.072, 0.018, 8, 16), matDarkSteel, { y: 0.032, rx: Math.PI / 2 });
  addMesh(tip, new THREE.CylinderGeometry(0.084, 0.076, 0.066, 14, 1, true), matDarkSteel);
  addMesh(tip, new THREE.CylinderGeometry(0.062, 0.062, 0.026, 12), matBore, { y: 0.010 });
  exhaust.add(tip);
  torso.add(exhaust);

  // ============================================================
  // RAISED OCTAGONAL CORE COLLAR & 4 CLOSED-ARCH CLAMP BUTTRESSES
  // Seated clearly OUTSIDE the crystal sightlines (zero bisection / zero hooks!)
  // ============================================================
  const collarY = 0.49;
  addMesh(torso, makeOctagonFrustum(0.47, 0.47, 0.43, 0.43, 0.10, 0.42), matSteel, { y: collarY });
  addMesh(torso, new THREE.CylinderGeometry(0.36, 0.39, 0.12, 8), matDarkSteel, { y: collarY + 0.025, ry: Math.PI / 8 });
  addMesh(torso, new THREE.CylinderGeometry(0.33, 0.33, 0.04, 8), matCoil, { y: collarY + 0.085, ry: Math.PI / 8, isCrystal: true });

  // 4 thick chamfered CLOSED-ARCH gunmetal clamp buttresses framing the flanks cleanly
  // Positioned at ±0.46 rad & π±0.46 rad so BOTH 000_front AND 045_front_right keep clear sightlines!
  for (const ang of [0.46, -0.46, Math.PI + 0.46, Math.PI - 0.46]) {
    const fin = new THREE.Group();
    fin.rotation.y = ang;
    // Closed beveled C/trapezoidal armor arch anchored SOLIDLY at base into the octagonal collar deck!
    const archGeo = extrudePolyAtOrigin([
      [0.36, 0.0],
      [0.50, 0.0],
      [0.48, 0.16],
      [0.43, 0.25],
      [0.37, 0.25],
      [0.36, 0.14],
    ], 0.072, 0.012, 1);
    addMesh(fin, archGeo, matSteel, { y: collarY + 0.065 });
    // Dark steel bolted base flange pad
    addMesh(fin, new THREE.BoxGeometry(0.16, 0.055, 0.115), matDarkSteel, { x: 0.43, y: collarY + 0.07 });
    torso.add(fin);
  }

  // ============================================================
  // GLOWING AMBER-GOLD FACETED GEODE SIEGE CORE (`isCrystal: true`)
  // Chunky chiseled mineral cluster with per-facet amber-gold colors!
  // ============================================================
  const core = new THREE.Group();
  core.name = 'core';
  core.position.set(0, collarY + 0.08, 0);
  torso.add(core);

  // Main stout chiseled hexagonal/heptagonal amber crystal spire (broader dome-point, zero needle cone!)
  const mainCrystalGeo = makeFacetedGeo(makeGeodeSpire(0.285, 0.25, 0.21, 7, 0.0));
  addMesh(core, mainCrystalGeo, matCrystal, { y: 0.0, isCrystal: true, cast: true });

  // Cluster of 7 bold radiating secondary amber shards nestled inside the collar well
  const shardSpecs: [number, number, number, number, number, number, number, number][] = [
    [0.10, 0.15, 0.15, 0.19, 0.13, 0.28, 0.05, 0.3],
    [0.98, 0.16, 0.14, 0.17, 0.12, 0.26, -0.07, -0.4],
    [1.88, 0.15, 0.16, 0.22, 0.14, 0.30, 0.06, 0.5],
    [2.78, 0.16, 0.15, 0.18, 0.13, 0.27, -0.06, -0.2],
    [3.68, 0.15, 0.16, 0.21, 0.14, 0.30, 0.08, 0.4],
    [4.56, 0.16, 0.14, 0.17, 0.12, 0.26, -0.06, -0.35],
    [5.44, 0.15, 0.15, 0.19, 0.13, 0.28, 0.05, 0.2],
  ];
  for (const [ang, dist, r, sH, tH, tilt, roll, shift] of shardSpecs) {
    const sg = new THREE.Group();
    sg.rotation.y = ang;
    sg.position.set(Math.sin(ang) * dist, 0.0, Math.cos(ang) * dist);
    sg.rotation.x = tilt;
    sg.rotation.z = roll;
    addMesh(sg, makeFacetedGeo(makeGeodeSpire(r, sH, tH, 6, shift)), matCrystal, { isCrystal: true });
    core.add(sg);
  }
  // Suppress unused variable warning for matCrystalCore while keeping subtle inner beacon
  addMesh(core, new THREE.OctahedronGeometry(0.08, 0), matCrystalCore, { y: 0.16, isCrystal: true, cast: false });

  // ============================================================
  // SCULPTED FRONT COMMAND SENSOR POD (Overhanging Brow + Domed Optics)
  // ============================================================
  const sensorPod = new THREE.Group();
  sensorPod.name = 'sensorPod';
  sensorPod.position.set(0, 0.11, 0.67);
  torso.add(sensorPod);

  const podGeo = normalizeBoxUV(extrudePoly([
    [-0.19, -0.105],
    [0.19, -0.105],
    [0.22, -0.04],
    [0.20, 0.10],
    [-0.20, 0.10],
    [-0.22, -0.04],
  ], 0.26, 0.022, 1));
  addMesh(sensorPod, podGeo, matSteel, { z: 0.05 });

  // Deep recessed dark gunmetal optic cavity
  addMesh(sensorPod, new THREE.BoxGeometry(0.33, 0.13, 0.06), matDarkSteel, { y: 0.015, z: 0.158 });
  // Prominent angled overhanging brow visor hood
  addMesh(sensorPod, new THREE.BoxGeometry(0.41, 0.044, 0.15), matDarkSteel, { y: 0.10, z: 0.135, rx: 0.16 });
  // Lower louvered chin bumper
  addMesh(sensorPod, new THREE.BoxGeometry(0.30, 0.064, 0.09), matDarkSteel, { y: -0.098, z: 0.125 });
  for (const lx of [-0.09, 0, 0.09]) {
    addMesh(sensorPod, new THREE.BoxGeometry(0.052, 0.018, 0.10), matSteel, { x: lx, y: -0.098, z: 0.13 });
  }
  // Corner rivets on sensor housing
  for (const sx of [-1, 1] as const) {
    addMesh(sensorPod, new THREE.CylinderGeometry(0.013, 0.013, 0.028, 6), matRivet, { x: sx * 0.175, y: 0.055, z: 0.178, rx: Math.PI / 2 });
    addMesh(sensorPod, new THREE.CylinderGeometry(0.013, 0.013, 0.028, 6), matRivet, { x: sx * 0.175, y: -0.045, z: 0.178, rx: Math.PI / 2 });
  }

  // Twin protruding circular optic barrels with glossy domed amber lenses
  for (const sx of [-1, 1] as const) {
    addMesh(sensorPod, new THREE.CylinderGeometry(0.068, 0.074, 0.072, 16), matDarkSteel, { x: sx * 0.096, y: 0.015, z: 0.168, rx: Math.PI / 2 });
    addMesh(sensorPod, new THREE.CylinderGeometry(0.052, 0.054, 0.080, 14), matSteel, { x: sx * 0.096, y: 0.015, z: 0.174, rx: Math.PI / 2 });
    addMesh(sensorPod, new THREE.SphereGeometry(0.046, 14, 10), matOptic, { x: sx * 0.096, y: 0.015, z: 0.188, isCrystal: true });
    // Thicker curved breather hose looping neatly into carapace underside
    addTube(sensorPod, [
      [sx * 0.17, -0.08, 0.08],
      [sx * 0.30, -0.11, -0.02],
      [sx * 0.36, -0.04, -0.19],
    ], 0.028, matHose, 12, 8);
  }

  // ============================================================
  // TWIN CHUNKY UNDERSLUNG SEISMIC DEMOLITION MORTAR RAMS
  // ============================================================
  const buildMortarRam = (sx: 1 | -1, name: string): { pivot: THREE.Group; slide: THREE.Group } => {
    const pivot = new THREE.Group();
    pivot.name = name;
    pivot.position.set(sx * 0.25, -0.05, 0.31);
    pivot.rotation.set(0.50, sx * 0.08, 0);
    pelvis.add(pivot);

    // Shoulder pivot drum & yoke
    addMesh(pivot, new THREE.CylinderGeometry(0.125, 0.125, 0.20, 16), matDarkSteel, { rz: Math.PI / 2 });
    addMesh(pivot, new THREE.CylinderGeometry(0.078, 0.078, 0.24, 12), matSteel, { rz: Math.PI / 2 });
    addMesh(pivot, new THREE.BoxGeometry(0.20, 0.20, 0.22), matSteel, { z: 0.10 });
    addMesh(pivot, new THREE.BoxGeometry(0.16, 0.16, 0.06), matDarkSteel, { z: 0.21 });

    // Glowing warm amber-orange ribbed seismic energy coil cylinder
    addMesh(pivot, new THREE.CylinderGeometry(0.088, 0.088, 0.27, 16), matCoil, { rx: Math.PI / 2, z: 0.33, isCrystal: true });
    for (const cz of [0.25, 0.30, 0.35, 0.40, 0.45]) {
      addMesh(pivot, new THREE.CylinderGeometry(0.104, 0.104, 0.020, 16), matDarkSteel, { rx: Math.PI / 2, z: cz });
    }
    // Thick twin guide rail brackets anchored between breech & front collar
    for (const rx of [-0.108, 0.108]) {
      addMesh(pivot, new THREE.CylinderGeometry(0.020, 0.020, 0.30, 8), matRod, { x: rx, rx: Math.PI / 2, z: 0.34 });
    }
    addTube(pivot, [
      [sx * 0.11, -0.05, 0.04],
      [sx * 0.15, -0.09, 0.22],
      [sx * 0.13, -0.06, 0.42],
    ], 0.024, matHose, 12, 8);

    // Recoiling front demolition mortar barrel + massive octagonal gunmetal hammer cap
    const slide = new THREE.Group();
    slide.name = `${name}_slide`;
    slide.position.set(0, 0, 0.44);
    pivot.add(slide);

    // Telescoping dark steel inner shaft reaching back inside coil housing (zero gap on slam extension!)
    addMesh(slide, new THREE.CylinderGeometry(0.072, 0.072, 0.24, 12), matDarkSteel, { rx: Math.PI / 2, z: -0.10 });
    addMesh(slide, new THREE.CylinderGeometry(0.122, 0.122, 0.085, 16), matSteel, { rx: Math.PI / 2, z: 0.02 });
    addMesh(slide, new THREE.CylinderGeometry(0.108, 0.114, 0.21, 16), matHeatSteel, { rx: Math.PI / 2, z: 0.145 });
    addMesh(slide, new THREE.CylinderGeometry(0.132, 0.126, 0.06, 14), matDarkSteel, { rx: Math.PI / 2, z: 0.26 });
    // Massive wide flat-faced impact hammer head with beveled collar rim & recessed striker plate!
    addMesh(slide, makeFacetedGeo(new THREE.CylinderGeometry(0.152, 0.164, 0.14, 8)), matSteel, { rx: Math.PI / 2, z: 0.345, ry: Math.PI / 8 });
    addMesh(slide, new THREE.CylinderGeometry(0.128, 0.142, 0.036, 8), matDarkSteel, { rx: Math.PI / 2, z: 0.422, ry: Math.PI / 8 });
    addMesh(slide, new THREE.CylinderGeometry(0.088, 0.096, 0.044, 8), matSteel, { rx: Math.PI / 2, z: 0.428, ry: Math.PI / 8 });

    return { pivot, slide };
  };
  const { pivot: ramL, slide: ramSlideL } = buildMortarRam(1, 'ramL');
  const { pivot: ramR, slide: ramSlideR } = buildMortarRam(-1, 'ramR');

  // ============================================================
  // 4 SYMMETRICAL SPLAYED SPIDER-MECH LEGS + PISTONS
  // ============================================================
  const legJoints = {} as Record<`thigh${BastionLegId}` | `shin${BastionLegId}` | `foot${BastionLegId}`, THREE.Group>;

  for (const def of BASTION_B_LEGS) {
    const { id, sx, sz, hipWorld, kneeWorld, footWorld } = def;
    const hPelvis: [number, number, number] = [hipWorld[0], hipWorld[1] - BASTION_B_PELVIS_Y, hipWorld[2]];
    const dFemur: [number, number, number] = [kneeWorld[0] - hipWorld[0], kneeWorld[1] - hipWorld[1], kneeWorld[2] - hipWorld[2]];
    const dShin: [number, number, number] = [footWorld[0] - kneeWorld[0], footWorld[1] - kneeWorld[1], footWorld[2] - kneeWorld[2]];
    const legYaw = Math.atan2(hipWorld[0], hipWorld[2]);

    const hipMount = new THREE.Group();
    hipMount.position.set(hPelvis[0], hPelvis[1], hPelvis[2]);
    hipMount.rotation.y = legYaw;
    addMesh(hipMount, new THREE.CylinderGeometry(0.135, 0.145, 0.16, 14), matDarkSteel, { rz: Math.PI / 2 });
    addMesh(hipMount, new THREE.CylinderGeometry(0.098, 0.098, 0.21, 12), matSteel, { rz: Math.PI / 2 });
    pelvis.add(hipMount);

    const thigh = new THREE.Group();
    thigh.name = `thigh${id}`;
    thigh.position.set(hPelvis[0], hPelvis[1], hPelvis[2]);
    pelvis.add(thigh);

    const { group: femurAlign, len: femurLen } = makeAlignedGroup(dFemur[0], dFemur[1], dFemur[2]);
    thigh.add(femurAlign);

    // Muscular thickened gunmetal femur truss housing + cross ribs
    addMesh(femurAlign, normalizeBoxUV(new THREE.BoxGeometry(0.16, femurLen * 0.94, 0.22)), matSteel, { y: femurLen * 0.5 });
    addMesh(femurAlign, new THREE.BoxGeometry(0.19, femurLen * 0.44, 0.14), matDarkSteel, { y: femurLen * 0.52 });
    for (const ry of [0.22, 0.50, 0.78]) {
      addMesh(femurAlign, new THREE.BoxGeometry(0.20, 0.06, 0.26), matDarkSteel, { y: femurLen * ry });
    }
    addMesh(femurAlign, new THREE.BoxGeometry(0.17, femurLen * 0.58, 0.065), matArmorDark, { y: femurLen * 0.52, z: sz * 0.11 });
    // Hose tucked cleanly BEHIND knee drum so it never crosses the bolted hub cap!
    addTube(femurAlign, [
      [0, 0.06, -0.13],
      [0, femurLen * 0.5, -0.18],
      [0, femurLen - 0.06, -0.13],
    ], 0.022, matHose, 10, 6);

    const hipPAnchor = pistons.makeAnchor(pelvis, hPelvis[0] * 0.86, hPelvis[1] + 0.16, hPelvis[2] * 0.86, 0.032);
    const femurPAnchor = pistons.makeAnchor(femurAlign, 0, femurLen * 0.58, 0.13, 0.032);
    pistons.createPiston(hipPAnchor, femurPAnchor, 0.042, 0.024);

    // Knee drum + shin joint (compact radius + SYMMETRIC bolted cap rings on BOTH outer faces!)
    const shin = new THREE.Group();
    shin.name = `shin${id}`;
    shin.position.set(dFemur[0], dFemur[1], dFemur[2]);
    thigh.add(shin);

    const kneeVisual = new THREE.Group();
    kneeVisual.rotation.y = legYaw;
    addMesh(kneeVisual, new THREE.CylinderGeometry(0.132, 0.132, 0.25, 16), matDarkSteel, { rz: Math.PI / 2 });
    addMesh(kneeVisual, new THREE.CylinderGeometry(0.098, 0.098, 0.29, 14), matSteel, { rz: Math.PI / 2 });
    addMesh(kneeVisual, new THREE.CylinderGeometry(0.048, 0.048, 0.31, 12), matDarkSteel, { rz: Math.PI / 2 });
    // Matching concentric bolt rings on BOTH sides of EVERY knee drum!
    for (const side of [-1, 1] as const) {
      for (let b = 0; b < 6; b++) {
        const ba = (b / 6) * Math.PI * 2;
        addMesh(kneeVisual, new THREE.SphereGeometry(0.013, 6, 6), matRivet, {
          x: side * 0.148,
          y: Math.sin(ba) * 0.074,
          z: Math.cos(ba) * 0.074,
        });
      }
    }
    shin.add(kneeVisual);

    const { group: shinAlign, len: shinLen } = makeAlignedGroup(dShin[0], dShin[1], dShin[2]);
    shin.add(shinAlign);

    // Solid inner dark gunmetal hydraulic strut column
    addMesh(shinAlign, new THREE.BoxGeometry(0.16, shinLen * 0.90, 0.18), matDarkSteel, { y: shinLen * 0.48 });

    // Wrap-around chamfered ochre shin armored gauntlet with edge-to-edge hazard stripes!
    const armorHolder = new THREE.Group();
    armorHolder.position.set(0, shinLen * 0.50, 0);
    const radialLocal = new THREE.Vector3(sx, 0, sz).normalize();
    const shinAlignInv = shinAlign.quaternion.clone().invert();
    const radialInShin = radialLocal.clone().applyQuaternion(shinAlignInv);
    radialInShin.y = 0;
    if (radialInShin.lengthSq() > 1e-4) {
      radialInShin.normalize();
      armorHolder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), radialInShin);
    }

    const plateH = shinLen * 0.72;
    const plateGeo = normalizeBoxUV(extrudePoly([
      [-0.155, -plateH * 0.5],
      [0.155, -plateH * 0.5],
      [0.178, -plateH * 0.1],
      [0.162, plateH * 0.42],
      [0.118, plateH * 0.5],
      [-0.118, plateH * 0.5],
      [-0.162, plateH * 0.42],
      [-0.178, -plateH * 0.1],
    ], 0.16, 0.02, 1));
    addMesh(armorHolder, plateGeo, matArmor, { z: 0.075 });

    // Seamless edge-to-edge weathered ochre/charcoal hazard stripe wrap (NO inset sticker border!)
    const hazMat = sx * sz > 0 ? matHazardSlash : matHazardBack;
    addMesh(armorHolder, new THREE.BoxGeometry(0.362, plateH * 0.42, 0.135), hazMat, { y: -0.02, z: 0.092 });

    // Upper & lower bolted gunmetal cuff clamps securing the gauntlet
    addMesh(armorHolder, new THREE.BoxGeometry(0.35, 0.095, 0.22), matSteel, { y: plateH * 0.46, z: 0.045 });
    addMesh(armorHolder, new THREE.BoxGeometry(0.32, 0.088, 0.20), matSteel, { y: -plateH * 0.46, z: 0.04 });
    // Corner rivets on upper knee brow cuff
    for (const rx of [-0.12, 0.12]) {
      addMesh(armorHolder, new THREE.CylinderGeometry(0.014, 0.014, 0.028, 6), matRivet, { x: rx, y: plateH * 0.46, z: 0.16, rx: Math.PI / 2 });
    }
    shinAlign.add(armorHolder);

    // Dynamic inner shin piston cleanly anchored between solid clevis lugs (zero poke-through!)
    const femurBotAnchor = pistons.makeAnchor(femurAlign, 0, femurLen * 0.64, -0.14, 0.032);
    const shinTopAnchor = pistons.makeAnchor(shinAlign, 0, shinLen * 0.32, -0.13, 0.032);
    pistons.createPiston(femurBotAnchor, shinTopAnchor, 0.038, 0.022);

    // Broad FUSED 3-claw + heel anchor foot resting strictly flush on y = 0 (`SOLE_HEIGHT = 0.14`)
    // Zero geo.center() offset drift -> ZERO floating toe cubes!
    const foot = new THREE.Group();
    foot.name = `foot${id}`;
    foot.position.set(dShin[0], dShin[1], dShin[2]);
    shin.add(foot);

    const footOri = new THREE.Group();
    footOri.rotation.y = legYaw;
    foot.add(footOri);

    // Stepped gunmetal ankle clevis & hub
    addMesh(footOri, new THREE.CylinderGeometry(0.098, 0.098, 0.19, 12), matDarkSteel, { rz: Math.PI / 2, y: 0.01 });
    addMesh(footOri, new THREE.CylinderGeometry(0.064, 0.064, 0.23, 10), matSteel, { rz: Math.PI / 2, y: 0.01 });
    addMesh(footOri, makeFacetedGeo(new THREE.CylinderGeometry(0.12, 0.165, 0.105, 6)), matSteel, { y: -0.055, ry: Math.PI / 6 });
    // Flat sole anchor plate strictly y = -0.14..-0.09
    addMesh(footOri, new THREE.BoxGeometry(0.28, 0.05, 0.28), matDarkSteel, { y: -BASTION_B_SOLE_HEIGHT + 0.025 });

    // 3 heavy fused splayed anchor toes + 1 rear stabilizer spur (ZERO detached blocks!)
    const toeSpecs: [number, number, number][] = [
      [0.0, 0.24, 0.13],
      [0.72, 0.21, 0.115],
      [-0.72, 0.21, 0.115],
      [Math.PI, 0.18, 0.12],
    ];
    for (const [yaw, len, w] of toeSpecs) {
      const toe = new THREE.Group();
      toe.rotation.y = yaw;
      // Built directly at exact Y coordinates starting flush at y = -BASTION_B_SOLE_HEIGHT (no geo.center()!)
      const toeGeo = extrudePolyAtOrigin([
        [-w * 0.56, -BASTION_B_SOLE_HEIGHT],
        [w * 0.56, -BASTION_B_SOLE_HEIGHT],
        [w * 0.46, -BASTION_B_SOLE_HEIGHT + 0.070],
        [w * 0.34, -BASTION_B_SOLE_HEIGHT + 0.115],
        [-w * 0.34, -BASTION_B_SOLE_HEIGHT + 0.115],
        [-w * 0.46, -BASTION_B_SOLE_HEIGHT + 0.070],
      ], len, 0.010, 1);
      addMesh(toe, toeGeo, matSteel, { z: 0.09 + len * 0.5 });
      // Fused dark gunmetal sole tread base integrated cleanly UNDER the claw tip (flush on y = -SOLE_HEIGHT!)
      addMesh(toe, new THREE.BoxGeometry(w * 0.96, 0.036, len * 0.52), matDarkSteel, {
        y: -BASTION_B_SOLE_HEIGHT + 0.018,
        z: 0.09 + len * 0.68,
      });
      // Knuckle pin joining toe cleanly to central ankle hub
      addMesh(toe, new THREE.CylinderGeometry(0.022, 0.022, w * 1.05, 8), matDarkSteel, {
        y: -BASTION_B_SOLE_HEIGHT + 0.068,
        z: 0.115,
        rz: Math.PI / 2,
      });
      footOri.add(toe);
    }

    legJoints[`thigh${id}`] = thigh;
    legJoints[`shin${id}`] = shin;
    legJoints[`foot${id}`] = foot;
  }

  // ============================================================
  // ATTACHMENTS (`muzzle`, `carry`, `selection_ring`)
  // ============================================================
  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';
  muzzle.position.set(0, 0.0, 0.44);
  ramSlideR.add(muzzle);

  const carry = new THREE.Object3D();
  carry.name = 'carry';
  carry.position.set(0, collarY + 0.34, 0);
  torso.add(carry);

  const selection_ring = new THREE.Object3D();
  selection_ring.name = 'selection_ring';
  selection_ring.position.set(0, 0.01, 0);
  root.add(selection_ring);

  const joints: BastionBJoints = {
    root,
    pelvis,
    waist,
    torso,
    sensorPod,
    core,
    exhaust,
    drumL,
    drumR,
    ramL,
    ramSlideL,
    ramR,
    ramSlideR,
    ...legJoints,
  };

  // ============================================================
  // STATIC POSE PRESETS
  // ============================================================
  const setPose = (pose: string): void => {
    const p = pose as BastionBPose;
    root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    pelvis.position.set(0, BASTION_B_PELVIS_Y, 0);
    pelvis.rotation.set(0, 0, 0);
    waist.rotation.set(0, 0, 0);
    torso.position.set(0, 0.15, 0);
    torso.rotation.set(0, 0, 0);
    ramL.rotation.set(0.50, 0.08, 0);
    ramR.rotation.set(0.50, -0.08, 0);
    ramSlideL.position.set(0, 0, 0.44);
    ramSlideR.position.set(0, 0, 0.44);
    for (const def of BASTION_B_LEGS) {
      legJoints[`thigh${def.id}`].rotation.set(0, 0, 0);
      legJoints[`shin${def.id}`].rotation.set(0, 0, 0);
      legJoints[`foot${def.id}`].rotation.set(0, 0, 0);
    }

    if (p === 'slam') {
      pelvis.position.set(0, BASTION_B_PELVIS_Y - 0.16, 0);
      pelvis.rotation.set(0.10, 0, 0);
      torso.rotation.set(0.06, 0, 0);
      ramL.rotation.set(1.00, 0.04, 0);
      ramR.rotation.set(1.00, -0.04, 0);
      ramSlideL.position.set(0, 0, 0.56);
      ramSlideR.position.set(0, 0, 0.56);
    } else if (p === 'attack') {
      waist.rotation.set(0, 0.18, 0);
      pelvis.rotation.set(-0.08, 0, 0);
      ramL.rotation.set(0.18, 0.06, 0);
      ramR.rotation.set(0.18, -0.06, 0);
      ramSlideL.position.set(0, 0, 0.54);
      ramSlideR.position.set(0, 0, 0.34);
    } else if (p === 'brace') {
      pelvis.position.set(0, BASTION_B_PELVIS_Y - 0.16, 0);
      torso.position.set(0, 0.13, 0);
      ramL.rotation.set(0.68, 0.12, 0);
      ramR.rotation.set(0.68, -0.12, 0);
    }

    pistons.updatePistons();
  };

  setPose('turnaround');

  return {
    id: 'bastion_b',
    style,
    root,
    joints,
    attachments: { muzzle, carry, selection_ring },
    updatePistons: pistons.updatePistons,
    setPose,
    dispose: () => disposeForgeRig(root, texList),
  };
}
