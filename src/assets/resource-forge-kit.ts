/**
 * Shared Node-safe procedural PBR, geometry, and animation-rig toolkit
 * for the 6 `threejs-asset-forge` resource 3D builders:
 *   Core veins:  `shardglass_b`, `fluxwell_b`, `sunstone_b`
 *   Relic cores: `prismheart_b`, `voidgeode_b`, `suncore_b`
 *
 * Design rules (matching `forge-kit.ts` & `pbr-and-rigging-patterns.md`):
 * - Every canvas texture helper checks `typeof document !== 'undefined'`.
 * - NEVER uses `MeshPhysicalMaterial.transmission` (avoids WebXR double pass).
 * - Non-indexed flat facets (`makeFacetedGeo`) keep crystal apexes crisp.
 * - All bases ground cleanly at `y = 0` inside a `[2, 2]` cell (`r <= 0.96m`).
 * - Tracks created textures/geometries/materials so `dispose()` is leak-free.
 */
import * as THREE from 'three';
import {
  heightCanvasToNormalTex,
  makeFacetedGeo,
  makeRawCanvas,
  mulberry32,
  wrapCanvasTex,
} from './forge-kit.ts';
import { getBrushedMetalPBR, getCrystalFacetPBR } from '../render/pbr-surfaces.ts';

export type ForgeResourceId =
  | 'shardglass_b'
  | 'fluxwell_b'
  | 'sunstone_b'
  | 'prismheart_b'
  | 'voidgeode_b'
  | 'suncore_b';

export type ForgeResourceStyle = 'illustrated' | 'realistic';

export interface ForgeResourceOptions {
  style?: ForgeResourceStyle;
}

export interface ForgeResourceParts {
  base: THREE.Group;
  core: THREE.Group;
  animSpinners: THREE.Object3D[];
  animBobbers: THREE.Object3D[];
  animPulses: THREE.Mesh[];
}

export interface ForgeResourceRig {
  id: ForgeResourceId;
  style: ForgeResourceStyle;
  root: THREE.Group;
  parts: ForgeResourceParts;
  update: (timeSec: number) => void;
  setDepletion: (frac: number) => void;
  setPose: (pose: string) => void;
  dispose: () => void;
}

export interface ResourceMaterialBank {
  /** Mark a texture owned by this rig so `dispose()` frees it (skip shared cached maps). */
  ownTex: <T extends THREE.Texture | null>(tex: T) => T;
  /** Mark a material owned by this rig so `dispose()` frees it. */
  ownMat: <T extends THREE.Material>(mat: T) => T;
  /** Mark a geometry owned by this rig so `dispose()` frees it. */
  ownGeo: <T extends THREE.BufferGeometry>(geo: T) => T;
  /** Dispose all owned geometries, materials, and textures. */
  disposeAll: () => void;
}

export function createResourceBank(): ResourceMaterialBank {
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  return {
    ownTex(tex) {
      if (tex) textures.push(tex);
      return tex;
    },
    ownMat(mat) {
      materials.push(mat);
      return mat;
    },
    ownGeo(geo) {
      geometries.push(geo);
      return geo;
    },
    disposeAll() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
      geometries.length = 0;
      materials.length = 0;
      textures.length = 0;
    },
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function parseRgb(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
}

/**
 * Generates fractured volcanic basalt/obsidian rock PBR maps (albedo + Sobel normal + roughness).
 * `style === 'illustrated'` keeps crisp stylized planar facets & warmer seam ink.
 */
export function makeBasaltRockMat(
  bank: ResourceMaterialBank,
  style: ForgeResourceStyle,
  hex: string,
  seed: number,
  options?: { roughness?: number; metalness?: number; seamColor?: string; normalScale?: number; name?: string },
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
    const [br, bg, bb] = parseRgb(hex);
    const cCtx = colRaw.ctx;
    const hCtx = hgtRaw.ctx;
    const rCtx = rghRaw.ctx;

    cCtx.fillStyle = `rgb(${br},${bg},${bb})`;
    cCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = isReal ? '#dcdcdc' : '#e8e8e8';
    rCtx.fillRect(0, 0, size, size);

    // Angular rock plate patches
    for (let i = 0; i < (isReal ? 110 : 52); i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const rad = 12 + rand() * 34;
      const sides = 5 + Math.floor(rand() * 3);
      const lift = (rand() - 0.45) * (isReal ? 44 : 30);
      const r = Math.max(12, Math.min(240, Math.round(br + lift)));
      const g = Math.max(12, Math.min(240, Math.round(bg + lift * 0.96)));
      const b = Math.max(12, Math.min(240, Math.round(bb + lift * 0.98)));
      const hVal = Math.max(30, Math.min(230, Math.round(128 + lift * 2.1)));
      const rVal = Math.max(175, Math.min(248, Math.round(220 - lift * 0.7)));

      const drawPoly = (ctx: CanvasRenderingContext2D, fill: string, stroke?: string, lw = 1) => {
        ctx.beginPath();
        for (let k = 0; k < sides; k++) {
          const a = (k / sides) * Math.PI * 2 + rand() * 0.35;
          const rr = rad * (0.72 + rand() * 0.42);
          const px = cx + Math.cos(a) * rr;
          const py = cy + Math.sin(a) * rr;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        if (stroke) {
          ctx.strokeStyle = stroke;
          ctx.lineWidth = lw;
          ctx.stroke();
        }
      };

      drawPoly(cCtx, `rgba(${r},${g},${b},${isReal ? 0.48 : 0.62})`);
      drawPoly(hCtx, `rgba(${hVal},${hVal},${hVal},0.55)`);
      drawPoly(rCtx, `rgba(${rVal},${rVal},${rVal},0.5)`);
    }

    // Fractures / fissures
    const crackCount = isReal ? 22 : 12;
    for (let i = 0; i < crackCount; i++) {
      let x = rand() * size;
      let y = rand() * size;
      let dir = rand() * Math.PI * 2;
      const steps = 6 + Math.floor(rand() * 8);
      const pts: [number, number][] = [[x, y]];
      for (let s = 0; s < steps; s++) {
        dir += (rand() - 0.5) * 0.9;
        x += Math.cos(dir) * (8 + rand() * 14);
        y += Math.sin(dir) * (8 + rand() * 14);
        pts.push([x, y]);
      }
      const strokePath = (ctx: CanvasRenderingContext2D, color: string, width: number) => {
        ctx.beginPath();
        pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        ctx.stroke();
      };
      strokePath(cCtx, 'rgba(10,12,16,0.68)', isReal ? 1.8 : 2.6);
      if (options?.seamColor && rand() < 0.45) {
        strokePath(cCtx, options.seamColor, 1.3);
      }
      strokePath(hCtx, 'rgba(18,18,18,0.85)', 2.4);
      strokePath(rCtx, 'rgba(250,250,250,0.75)', 2.0);
    }

    // Mineral speckles for realistic grit
    if (isReal) {
      for (let i = 0; i < 420; i++) {
        const px = rand() * size;
        const py = rand() * size;
        const bright = rand() > 0.45;
        cCtx.fillStyle = bright ? 'rgba(195,205,215,0.16)' : 'rgba(12,12,14,0.22)';
        cCtx.fillRect(px, py, 1.5, 1.5);
        if (bright) {
          rCtx.fillStyle = 'rgba(130,130,130,0.35)';
          rCtx.fillRect(px, py, 2, 2);
        }
      }
    }

    map = bank.ownTex(wrapCanvasTex(colRaw.canvas, true, 1, 1));
    normalMap = bank.ownTex(heightCanvasToNormalTex(hgtRaw.canvas, isReal ? 2.8 : 1.4, 1, 1));
    roughnessMap = bank.ownTex(wrapCanvasTex(rghRaw.canvas, false, 1, 1));
  }

  const ns = options?.normalScale ?? (isReal ? 0.95 : 0.45);
  return bank.ownMat(
    new THREE.MeshStandardMaterial({
      name: options?.name ?? 'basalt_rock',
      color: map ? new THREE.Color('#ffffff') : new THREE.Color(hex),
      ...(map ? { map } : {}),
      ...(normalMap ? { normalMap, normalScale: new THREE.Vector2(ns, ns) } : {}),
      ...(roughnessMap ? { roughnessMap } : {}),
      roughness: options?.roughness ?? (isReal ? 0.92 : 0.94),
      metalness: options?.metalness ?? 0.14,
      flatShading: true,
    }),
  );
}

/**
 * Brushed weathered machined brass/bronze PBR material.
 * Reuses cached `getBrushedMetalPBR('brass')` so startup & memory stay lean.
 */
export function makeMachinedBrassMat(
  bank: ResourceMaterialBank,
  style: ForgeResourceStyle,
  hex = '#c99b4e',
  options?: { roughness?: number; metalness?: number; name?: string },
): THREE.MeshStandardMaterial {
  const isReal = style === 'realistic';
  const shared = isReal ? getBrushedMetalPBR('brass') : null;
  const mat = new THREE.MeshStandardMaterial({
    name: options?.name ?? 'machined_brass',
    color: new THREE.Color(hex),
    ...(shared
      ? {
          normalMap: shared.normalMap,
          normalScale: new THREE.Vector2(0.7, 0.7),
          roughnessMap: shared.roughnessMap,
        }
      : {}),
    roughness: options?.roughness ?? (isReal ? 0.48 : 0.38),
    metalness: options?.metalness ?? (isReal ? 0.84 : 0.56),
  });
  return bank.ownMat(mat);
}

/**
 * Dark pitted cast-iron / gunmetal PBR material (never crushed to pure black!).
 */
export function makeCastIronMat(
  bank: ResourceMaterialBank,
  style: ForgeResourceStyle,
  hex = '#4b5058',
  options?: { roughness?: number; metalness?: number; name?: string },
): THREE.MeshStandardMaterial {
  const isReal = style === 'realistic';
  const shared = isReal ? getBrushedMetalPBR('iron') : null;
  const mat = new THREE.MeshStandardMaterial({
    name: options?.name ?? 'cast_iron',
    color: new THREE.Color(hex),
    ...(shared
      ? {
          normalMap: shared.normalMap,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: shared.roughnessMap,
        }
      : {}),
    roughness: options?.roughness ?? (isReal ? 0.62 : 0.58),
    metalness: options?.metalness ?? (isReal ? 0.72 : 0.42),
  });
  return bank.ownMat(mat);
}

/**
 * Faceted crystal / metallic ore core material.
 * Strictly `MeshStandardMaterial` (no VR-heavy transmission pass!).
 */
export function makeCrystalCoreMat(
  bank: ResourceMaterialBank,
  style: ForgeResourceStyle,
  colorHex: string,
  emissiveHex: string,
  emissiveIntensity = 0.68,
  options?: { roughness?: number; metalness?: number; name?: string; flatShading?: boolean },
): THREE.MeshStandardMaterial {
  const isReal = style === 'realistic';
  const crystalPbr = isReal ? getCrystalFacetPBR() : null;
  const mat = new THREE.MeshStandardMaterial({
    name: options?.name ?? 'crystal_core',
    color: new THREE.Color(colorHex),
    ...(crystalPbr
      ? {
          normalMap: crystalPbr.normalMap,
          normalScale: new THREE.Vector2(0.8, 0.8),
          roughnessMap: crystalPbr.roughnessMap,
        }
      : {}),
    emissive: new THREE.Color(emissiveHex),
    emissiveIntensity: isReal ? emissiveIntensity : emissiveIntensity * 0.88,
    roughness: options?.roughness ?? (isReal ? 0.34 : 0.24),
    metalness: options?.metalness ?? (isReal ? 0.28 : 0.14),
    flatShading: options?.flatShading ?? true,
  });
  return bank.ownMat(mat);
}

/**
 * Controlled emissive glow material for plasma pools, magma fissures, and status lenses.
 */
export function makeGlowingSeamMat(
  bank: ResourceMaterialBank,
  style: ForgeResourceStyle,
  colorHex: string,
  emissiveHex: string,
  intensity = 0.92,
  name = 'glow_seam',
): THREE.MeshStandardMaterial {
  const isReal = style === 'realistic';
  return bank.ownMat(
    new THREE.MeshStandardMaterial({
      name,
      color: new THREE.Color(colorHex),
      emissive: new THREE.Color(emissiveHex),
      emissiveIntensity: isReal ? intensity : intensity * 0.9,
      roughness: 0.18,
      metalness: 0.08,
    }),
  );
}

/**
 * Builds an irregular angular basalt/obsidian rock slab with a FLAT bottom at `y = 0`
 * and crisp faceted sides so every resource plinth seats flush on the ground.
 */
export function makeFracturedRockSlabGeo(
  radiusTop: number,
  radiusBot: number,
  height: number,
  radialSegs: number,
  jitter: number,
  seed: number,
): THREE.BufferGeometry {
  const rand = mulberry32(seed);
  const raw = new THREE.CylinderGeometry(radiusTop, radiusBot, height, radialSegs, 2, false);
  const pos = raw.getAttribute('position');
  // Precompute deterministic radial multipliers per angular column so seams stay watertight
  const colMul: number[] = [];
  for (let i = 0; i < radialSegs; i++) {
    colMul.push(1 + (rand() - 0.5) * 2 * jitter);
  }
  colMul.push(colMul[0]!);
  const midY = 0;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 1e-4) {
      let ang = Math.atan2(z, x);
      if (ang < 0) ang += Math.PI * 2;
      const idx = Math.round((ang / (Math.PI * 2)) * radialSegs) % radialSegs;
      const m = colMul[idx] ?? 1;
      const yFrac = (y + height * 0.5) / height;
      const stepJitter = yFrac > 0.2 && yFrac < 0.8 ? 1 + (Math.sin(ang * 3 + seed) * jitter * 0.35) : 1;
      const scale = m * stepJitter;
      pos.setX(i, x * scale);
      pos.setZ(i, z * scale);
      if (y > midY + height * 0.25) {
        // Slight craggy top deck variation while keeping outer edge clean
        pos.setY(i, y + (m - 1) * height * 0.18);
      }
    }
  }
  raw.translate(0, height * 0.5, 0);
  // Ensure exact y = 0 flat floor
  raw.computeBoundingBox();
  if (raw.boundingBox && Math.abs(raw.boundingBox.min.y) > 1e-4) {
    raw.translate(0, -raw.boundingBox.min.y, 0);
  }
  return makeFacetedGeo(raw);
}

/**
 * Builds a sharp faceted crystal spire (hexagonal/pentagonal prism shaft + asymmetrical
 * chiseled pyramidal crown) with base seated cleanly at `y = 0`.
 */
export function makeCrystalSpireGeo(
  radius: number,
  height: number,
  sides = 6,
  tipRatio = 0.32,
  seed = 1,
  taper = 0.84,
): THREE.BufferGeometry {
  const rand = mulberry32(seed);
  const shaftH = height * (1 - tipRatio);
  const topR = radius * taper;
  const ringBot: [number, number, number][] = [];
  const ringTop: [number, number, number][] = [];
  const tipX = (rand() - 0.5) * radius * 0.26;
  const tipZ = (rand() - 0.5) * radius * 0.26;
  const tip: [number, number, number] = [tipX, height, tipZ];

  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const wob = 0.86 + rand() * 0.28;
    const shoulderLift = (rand() - 0.5) * height * 0.08;
    ringBot.push([Math.cos(a) * radius * wob, 0, Math.sin(a) * radius * wob]);
    ringTop.push([Math.cos(a) * topR * wob, shaftH + shoulderLift, Math.sin(a) * topR * wob]);
  }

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
    const b0 = ringBot[i]!;
    const b1 = ringBot[j]!;
    const t0 = ringTop[i]!;
    const t1 = ringTop[j]!;
    // Outward winding (CCW looking from outside)
    pushTri(b0, t0, t1, [u0, 0], [u0, 0.7], [u1, 0.7]);
    pushTri(b0, t1, b1, [u0, 0], [u1, 0.7], [u1, 0]);
    // Chiseled crown triangle
    pushTri(t0, tip, t1, [u0, 0.7], [(u0 + u1) * 0.5, 1], [u1, 0.7]);
    // Bottom cap
    pushTri([0, 0, 0], b0, b1, [0.5, 0.5], [u0, 0], [u1, 0]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds an elongated diamond bipyramid (e.g., emerald Rail Core heart or floating shard),
 * centered vertically around `y = 0` so `position.y` sits cleanly at its midpoint.
 */
export function makeBipyramidGeo(
  radiusX: number,
  radiusZ: number,
  topHeight: number,
  botHeight: number,
  sides = 4,
): THREE.BufferGeometry {
  const ring: [number, number, number][] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + Math.PI / sides;
    ring.push([Math.cos(a) * radiusX, 0, Math.sin(a) * radiusZ]);
  }
  const top: [number, number, number] = [0, topHeight, 0];
  const bot: [number, number, number] = [0, -botHeight, 0];
  const positions: number[] = [];
  const uvs: number[] = [];
  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number], ua: [number, number], ub: [number, number], uc: [number, number]) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  };
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const u0 = i / sides;
    const u1 = (i + 1) / sides;
    const p0 = ring[i]!;
    const p1 = ring[j]!;
    pushTri(p0, top, p1, [u0, 0.5], [(u0 + u1) * 0.5, 1], [u1, 0.5]);
    pushTri(p1, bot, p0, [u1, 0.5], [(u0 + u1) * 0.5, 0], [u0, 0.5]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Adds a ring of small bolt/rivet cylinders around `y` at radius `r` facing outward or upward.
 */
export function addRivetRing(
  parent: THREE.Object3D,
  bank: ResourceMaterialBank,
  mat: THREE.Material,
  count: number,
  radius: number,
  y: number,
  rivetRadius = 0.022,
  rivetHeight = 0.028,
  faceOutward = false,
  angleOffset = 0,
): void {
  const geo = bank.ownGeo(new THREE.CylinderGeometry(rivetRadius, rivetRadius * 1.12, rivetHeight, 6));
  for (let i = 0; i < count; i++) {
    const a = angleOffset + (i / count) * Math.PI * 2;
    const m = new THREE.Mesh(geo, mat);
    m.position.set(Math.cos(a) * radius, y, Math.sin(a) * radius);
    if (faceOutward) {
      m.rotation.z = -Math.PI / 2;
      m.rotation.y = -a;
    }
    parent.add(m);
  }
}

/** Helper to attach a mesh cleanly to a parent with optional transform. */
export function addPart(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  name?: string,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  if (name) m.name = name;
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Ensures a built resource rig's base group bottom sits flush at `y = 0` and updates depletion safely. */
export function clampDepletionFrac(frac: number): number {
  if (!Number.isFinite(frac)) return 1;
  return clamp01(frac);
}

export function seatRigBaseOnGround(root: THREE.Group, targetMinY = 0): void {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (Number.isFinite(box.min.y)) {
    root.position.y += targetMinY - box.min.y;
  }
}

/** Default animation updater driving `userData.spin`, `userData.bob`, and subtle emissive pulse. */
export function stepResourceParts(parts: ForgeResourceParts, timeSec: number, pulseBase = 0.72): void {
  for (const obj of parts.animSpinners) {
    const rate = typeof obj.userData.spin === 'number' ? obj.userData.spin : 1.0;
    obj.rotation.y = timeSec * rate;
  }
  for (let i = 0; i < parts.animBobbers.length; i++) {
    const obj = parts.animBobbers[i]!;
    const baseY = typeof obj.userData.baseY === 'number' ? obj.userData.baseY : obj.position.y;
    const amp = typeof obj.userData.bobAmp === 'number' ? obj.userData.bobAmp : 0.055;
    const freq = typeof obj.userData.bobFreq === 'number' ? obj.userData.bobFreq : 2.2;
    obj.position.y = baseY + Math.sin(timeSec * freq + i * 1.1) * amp;
  }
  for (let i = 0; i < parts.animPulses.length; i++) {
    const m = parts.animPulses[i]!;
    const mat = m.material;
    if (mat instanceof THREE.MeshStandardMaterial) {
      const base = typeof m.userData.pulseBase === 'number' ? m.userData.pulseBase : pulseBase;
      const amp = typeof m.userData.pulseAmp === 'number' ? m.userData.pulseAmp : 0.16;
      mat.emissiveIntensity = Math.max(0.1, base + Math.sin(timeSec * 2.6 + i * 0.9) * amp);
    }
  }
}

/** Default depletion handler shrinking `core` gently while keeping `base` grounded. */
export function applyResourceDepletion(parts: ForgeResourceParts, frac: number): void {
  const f = clampDepletionFrac(frac);
  const coreScale = 0.28 + 0.72 * f;
  parts.core.scale.set(0.55 + 0.45 * f, coreScale, 0.55 + 0.45 * f);
  for (const m of parts.animPulses) {
    const mat = m.material;
    if (mat instanceof THREE.MeshStandardMaterial) {
      const base = typeof m.userData.pulseBase === 'number' ? m.userData.pulseBase : 0.72;
      mat.emissiveIntensity = base * (0.3 + 0.7 * f);
    }
  }
}
