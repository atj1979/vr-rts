/**
 * Runtime adapter wiring all 7 `threejs-asset-forge` Realistic PBR units into
 * Shattered Frontier's `SkinnedMesh` + hybrid GPU-instanced `LOD0/LOD1` pipeline.
 *
 * Key optimizations for smooth Desktop, Mobile & Quest VR performance:
 * - Strictly caps LOD0 to <= 5 merged `SkinnedMesh` draw calls per unit:
 *     1. `forge_armor`  — hero painted PBR armor (tagged `forgePrimaryArmor` for rival tinting)
 *     2. `forge_hazard` — secondary textured map (hazard stripes / decals), if present
 *     3. `forge_metal`  — gunmetal, steel, brass, dark frames & rubber (vertex-colored PBR)
 *     4. `forge_glow`   — emissive optics, visors, plasma rails & crystals (`MeshBasicMaterial`)
 *     5. `team_color`   — diegetic team livery trims (`paintTeam` / selection glow)
 * - Spatial vertex-clustering decimation (`decimateSkinnedGeo`) trims redundant bevel/curve
 *   triangles cleanly while preserving exact silhouettes, weapons, and animations:
 *     - LOD0: ~3k–8.5k tris (down from 17k–28k)
 *     - LOD1: ~0.9k–3.5k tris (>= 50% real cut), strictly 2 draw calls
 *     - `staticGeometry` (far GPU instancing) baked directly from decimated LOD1
 * - Uses `MeshStandardMaterial` (no heavy `MeshPhysicalMaterial` clearcoat/transmission passes in VR).
 * - Skips `'piston'` linkage subtrees & non-skinned `ShaderMaterial` thruster cones.
 * - Bakes `forge_root` position/quaternion alongside every joint so `seatDeathOnGround`
 *   stays flush on terrain in all 5 death variants, and spins Rigger B's plasma saw.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AttachmentMap } from '../sim/defs.ts';
import type { RiggedUnitKind } from './approved.ts';
import type { ForgeClipMeta, ForgeFxState, ForgeUnitRig } from './forge-kit.ts';
import { DEATH_CLIP_NAMES, type AssetStats, type BuiltModel } from './rigkit.ts';

import { buildRiggerB } from './rigger_b/build.ts';
import { RIGGER_B_CLIPS, evaluateRiggerBClip, resetRiggerBToRest } from './rigger_b/animate.ts';

import { buildDartB } from './dart_b/build.ts';
import { DART_B_CLIPS, evaluateDartBClip, resetDartBToRest } from './dart_b/animate.ts';

import { buildRampartB } from './rampart_b/build.ts';
import { RAMPART_B_CLIPS, evaluateRampartBClip, resetRampartBToRest } from './rampart_b/animate.ts';

import { buildPrismB } from './prism_b/build.ts';
import { PRISM_B_CLIPS, evaluatePrismBClip, resetPrismBToRest } from './prism_b/animate.ts';

import { buildBastionB } from './bastion_b/build.ts';
import { BASTION_B_CLIPS, evaluateBastionBClip, resetBastionBToRest } from './bastion_b/animate.ts';

import { buildWardenB } from './warden_b/build.ts';
import { WARDEN_B_CLIPS, evaluateWardenBClip, resetWardenBToRest } from './warden_b/animate.ts';

import { buildSkydroneB } from './skydrone_b/build.ts';
import { SKYDRONE_B_CLIPS, evaluateSkydroneBClip, resetSkydroneBToRest } from './skydrone_b/animate.ts';

export interface ForgeGameUnit {
  model: BuiltModel;
  staticGeometry: THREE.BufferGeometry;
  walkStrideLocal?: number;
}

interface ForgeSpec {
  scale: number;
  flying?: boolean;
  clips: readonly ForgeClipMeta[];
  build: () => ForgeUnitRig<Record<string, THREE.Object3D>>;
  reset: (rig: ForgeUnitRig<Record<string, THREE.Object3D>>) => void;
  evaluate: (rig: ForgeUnitRig<Record<string, THREE.Object3D>>, clipName: string, timeSec: number) => ForgeFxState;
  sawSpin?: boolean;
  liveryJoint: string;
  liveryBoxes: { size: [number, number, number]; pos: [number, number, number]; rot?: [number, number, number] }[];
  extraMuzzles?: { name: 'muzzleL' | 'muzzleR'; joint: string; localPos: [number, number, number] }[];
  clipAliases: Record<string, string>;
}

const FORGE_SPECS: Record<RiggedUnitKind, ForgeSpec> = {
  courier: {
    scale: 0.48,
    clips: RIGGER_B_CLIPS,
    build: () => buildRiggerB({ style: 'realistic' }) as unknown as ForgeUnitRig<Record<string, THREE.Object3D>>,
    reset: (rig) => resetRiggerBToRest(rig as never),
    evaluate: (rig, name, t) => {
      const fx = evaluateRiggerBClip(rig as never, name as never, t);
      return { toolRpm: fx.sawRpm, muzzleGlow: fx.muzzleGlow, visorGlow: fx.visorGlow, explodeFlash: fx.explodeFlash };
    },
    sawSpin: true,
    liveryJoint: 'torso',
    liveryBoxes: [
      { size: [0.14, 0.22, 0.56], pos: [-0.46, 0.36, 0.02] },
      { size: [0.14, 0.22, 0.56], pos: [0.46, 0.36, 0.02] },
      { size: [0.44, 0.08, 0.14], pos: [0, 0.54, 0.24] },
    ],
    clipAliases: {},
  },
  dart: {
    scale: 0.42,
    clips: DART_B_CLIPS,
    build: () => buildDartB({ style: 'realistic' }) as unknown as ForgeUnitRig<Record<string, THREE.Object3D>>,
    reset: (rig) => resetDartBToRest(rig as never),
    evaluate: (rig, name, t) => evaluateDartBClip(rig as never, name, t),
    liveryJoint: 'torso',
    liveryBoxes: [
      { size: [0.12, 0.14, 0.34], pos: [-0.30, 0.28, 0.02] },
      { size: [0.12, 0.14, 0.34], pos: [0.30, 0.28, 0.02] },
      { size: [0.34, 0.07, 0.10], pos: [0, 0.36, 0.18] },
    ],
    clipAliases: { build: 'aim', gather: 'aim', work: 'aim' },
  },
  rampart: {
    scale: 0.46,
    clips: RAMPART_B_CLIPS,
    build: () => buildRampartB({ style: 'realistic' }) as unknown as ForgeUnitRig<Record<string, THREE.Object3D>>,
    reset: (rig) => resetRampartBToRest(rig as never),
    evaluate: (rig, name, t) => evaluateRampartBClip(rig as never, name as never, t),
    liveryJoint: 'torso',
    liveryBoxes: [
      { size: [0.16, 0.20, 0.54], pos: [-0.54, 0.42, 0.04] },
      { size: [0.16, 0.20, 0.54], pos: [0.54, 0.42, 0.04] },
      { size: [0.56, 0.09, 0.12], pos: [0, 0.48, 0.34] },
    ],
    clipAliases: { build: 'work', gather: 'brace' },
  },
  prism: {
    scale: 0.45,
    clips: PRISM_B_CLIPS,
    build: () => buildPrismB({ style: 'realistic' }) as unknown as ForgeUnitRig<Record<string, THREE.Object3D>>,
    reset: (rig) => resetPrismBToRest(rig as never),
    evaluate: (rig, name, t) => evaluatePrismBClip(rig as never, name, t),
    liveryJoint: 'torso',
    liveryBoxes: [
      { size: [0.12, 0.16, 0.46], pos: [-0.46, 0.34, 0.0] },
      { size: [0.12, 0.16, 0.46], pos: [0.46, 0.34, 0.0] },
      { size: [0.44, 0.07, 0.10], pos: [0, 0.44, 0.24] },
    ],
    clipAliases: { build: 'deploy', gather: 'reload', work: 'deploy' },
  },
  bastion: {
    scale: 0.46,
    clips: BASTION_B_CLIPS,
    build: () => buildBastionB({ style: 'realistic' }) as unknown as ForgeUnitRig<Record<string, THREE.Object3D>>,
    reset: (rig) => resetBastionBToRest(rig as never),
    evaluate: (rig, name, t) => evaluateBastionBClip(rig as never, name as never, t),
    liveryJoint: 'torso',
    liveryBoxes: [
      { size: [0.22, 0.12, 0.48], pos: [-0.66, 0.18, 0.0], rot: [0, 0, -0.35] },
      { size: [0.22, 0.12, 0.48], pos: [0.66, 0.18, 0.0], rot: [0, 0, 0.35] },
      { size: [0.58, 0.10, 0.14], pos: [0, 0.14, 0.58] },
    ],
    extraMuzzles: [
      { name: 'muzzleL', joint: 'ramSlideL', localPos: [0, 0, 0.44] },
      { name: 'muzzleR', joint: 'ramSlideR', localPos: [0, 0, 0.44] },
    ],
    clipAliases: { build: 'brace', gather: 'brace', work: 'siege_slam' },
  },
  warden: {
    scale: 0.55,
    clips: WARDEN_B_CLIPS,
    build: () => buildWardenB({ style: 'realistic' }) as unknown as ForgeUnitRig<Record<string, THREE.Object3D>>,
    reset: (rig) => resetWardenBToRest(rig as never),
    evaluate: (rig, name, t) => evaluateWardenBClip(rig as never, name, t),
    liveryJoint: 'torso',
    liveryBoxes: [
      { size: [0.16, 0.08, 0.28], pos: [-0.36, 0.28, 0.0], rot: [0, 0, -0.25] },
      { size: [0.16, 0.08, 0.28], pos: [0.36, 0.28, 0.0], rot: [0, 0, 0.25] },
      { size: [0.26, 0.06, 0.08], pos: [0, 0.08, 0.18] },
    ],
    extraMuzzles: [
      { name: 'muzzleL', joint: 'lanceL', localPos: [0, -0.78, 0] },
      { name: 'muzzleR', joint: 'lanceR', localPos: [0, -0.78, 0] },
    ],
    clipAliases: { build: 'channel', gather: 'awaken', work: 'channel' },
  },
  skydrone: {
    scale: 0.48,
    flying: true,
    clips: SKYDRONE_B_CLIPS,
    build: () => buildSkydroneB({ style: 'realistic' }) as unknown as ForgeUnitRig<Record<string, THREE.Object3D>>,
    reset: (rig) => resetSkydroneBToRest(rig as never),
    evaluate: (rig, name, t) => evaluateSkydroneBClip(rig as never, name as never, t),
    liveryJoint: 'hull',
    liveryBoxes: [
      { size: [0.10, 0.08, 0.62], pos: [-0.46, 0.16, 0.0] },
      { size: [0.10, 0.08, 0.62], pos: [0.46, 0.16, 0.0] },
      { size: [0.54, 0.06, 0.12], pos: [0, 0.30, 0.28] },
    ],
    extraMuzzles: [
      { name: 'muzzleL', joint: 'barrelL', localPos: [0, 0, 0.645] },
      { name: 'muzzleR', joint: 'barrelR', localPos: [0, 0, 0.645] },
    ],
    clipAliases: { build: 'scan', gather: 'scan', work: 'aura_pulse' },
  },
};

const _hsl = { h: 0, s: 0, l: 0 };

function isEmissiveGlowMaterial(mat: THREE.Material): boolean {
  if (mat instanceof THREE.MeshBasicMaterial) return true;
  const std = mat as THREE.MeshStandardMaterial;
  if (!(std instanceof THREE.MeshStandardMaterial)) return false;
  const emiSum = std.emissive ? std.emissive.r + std.emissive.g + std.emissive.b : 0;
  return emiSum > 0.18 && (std.emissiveIntensity ?? 0) >= 0.4;
}

function isPrimaryArmorMaterial(mat: THREE.Material): boolean {
  const std = mat as THREE.MeshStandardMaterial;
  if (!(std instanceof THREE.MeshStandardMaterial)) return false;
  if (std.transparent || (std.opacity ?? 1) < 0.92) return false;
  if (isEmissiveGlowMaterial(std)) return false;
  if (!std.color) return false;
  std.color.getHSL(_hsl);
  if (_hsl.l < 0.24) return false;
  if (std.map) {
    if ((std.metalness ?? 0) > 0.78 && _hsl.s < 0.12) return false;
    return true;
  }
  return _hsl.s >= 0.18 || _hsl.l >= 0.52;
}

function glowColorHex(mat: THREE.Material): number {
  if (mat instanceof THREE.MeshBasicMaterial) return mat.color.getHex();
  const std = mat as THREE.MeshStandardMaterial;
  if (std.emissive && std.emissive.r + std.emissive.g + std.emissive.b > 0.05) {
    const c = std.emissive.clone();
    if (std.color) c.lerp(std.color, 0.25);
    return c.getHex();
  }
  return std.color ? std.color.getHex() : 0xffffff;
}

interface TexStats {
  hex: number;
  sat: number;
  stddev: number;
}

const _texStatsCache = new Map<string, TexStats>();

/** Sample mean sRGB color, saturation & luminance contrast (stddev) of a canvas-backed PBR texture (cached; Node-safe). */
function sampleTextureStats(tex: THREE.Texture | null | undefined, fallbackHex: number): TexStats {
  if (!tex || !tex.image || typeof document === 'undefined') {
    const c = new THREE.Color(fallbackHex);
    c.getHSL(_hsl);
    return { hex: fallbackHex, sat: _hsl.s, stddev: 0 };
  }
  const cacheKey = `${tex.uuid}|${fallbackHex}`;
  const cached = _texStatsCache.get(cacheKey);
  if (cached !== undefined) return cached;
  try {
    const size = 16;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { hex: fallbackHex, sat: 0, stddev: 0 };
    ctx.drawImage(tex.image as CanvasImageSource, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;
    let r = 0;
    let g = 0;
    let b = 0;
    let lumSum = 0;
    let lumSqSum = 0;
    const n = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      const pr = data[i] / 255;
      const pg = data[i + 1] / 255;
      const pb = data[i + 2] / 255;
      r += pr;
      g += pg;
      b += pb;
      const lum = 0.2126 * pr + 0.7152 * pg + 0.0722 * pb;
      lumSum += lum;
      lumSqSum += lum * lum;
    }
    const meanLum = lumSum / n;
    const variance = Math.max(0, lumSqSum / n - meanLum * meanLum);
    const base = new THREE.Color(fallbackHex);
    // Canvas pixel data is sRGB; convert explicitly so colors stay rich and dark steels don't wash out to white.
    const sampled = new THREE.Color()
      .setRGB(r / n, g / n, b / n, THREE.SRGBColorSpace)
      .multiply(base);
    sampled.getHSL(_hsl);
    const stats: TexStats = { hex: sampled.getHex(), sat: _hsl.s, stddev: Math.sqrt(variance) };
    _texStatsCache.set(cacheKey, stats);
    return stats;
  } catch {
    return { hex: fallbackHex, sat: 0, stddev: 0 };
  }
}

function colorOfMaterial(mat: THREE.Material): number {
  const std = mat as THREE.MeshStandardMaterial;
  const base = std.color ? std.color.getHex() : 0xb8bec6;
  return sampleTextureStats(std.map, base).hex;
}

function rawColorOfMaterial(mat: THREE.Material): number {
  const std = mat as THREE.MeshStandardMaterial;
  return std.color ? std.color.getHex() : 0xb8bec6;
}

function hasNamedAncestor(obj: THREE.Object3D, name: string, stopAt: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur && cur !== stopAt) {
    if (cur.name === name) return true;
    cur = cur.parent;
  }
  return false;
}

function normalizeForSkinnedMerge(
  srcGeo: THREE.BufferGeometry,
  worldMatrix: THREE.Matrix4,
  boneIdx: number,
  colorHex: number,
  neutralUv = false,
): THREE.BufferGeometry {
  const geo = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  geo.applyMatrix4(worldMatrix);
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const count = geo.getAttribute('position').count;
  if (neutralUv) {
    const uvs = new Float32Array(count * 2);
    uvs.fill(0.5);
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  } else if (!geo.getAttribute('uv')) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  const skinIndex = new Uint16Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    skinIndex[i * 4] = boneIdx;
    skinWeight[i * 4] = 1;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  const col = new THREE.Color(colorHex);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  for (const name of Object.keys(geo.attributes)) {
    if (
      name === 'position' ||
      name === 'normal' ||
      name === 'uv' ||
      name === 'skinIndex' ||
      name === 'skinWeight' ||
      name === 'color'
    ) {
      continue;
    }
    geo.deleteAttribute(name);
  }
  return geo;
}

/**
 * Bone-aware spatial vertex-clustering decimation for non-indexed skinned meshes.
 * Keeps every limb/bone isolated so joints never weld across animated boundaries.
 */
function decimateSkinnedGeo(geo: THREE.BufferGeometry, cellSize: number): THREE.BufferGeometry {
  const posAttr = geo.getAttribute('position');
  const normAttr = geo.getAttribute('normal');
  const uvAttr = geo.getAttribute('uv');
  const colAttr = geo.getAttribute('color');
  const siAttr = geo.getAttribute('skinIndex');
  const swAttr = geo.getAttribute('skinWeight');
  if (!posAttr || !siAttr || !swAttr || cellSize <= 0) return geo;

  const vertCount = posAttr.count;
  const inv = 1 / cellSize;
  const keys = new Float64Array(vertCount);
  const cellSum = new Map<number, { x: number; y: number; z: number; nx: number; ny: number; nz: number; n: number }>();

  for (let i = 0; i < vertCount; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const b = siAttr.getX(i);
    const qx = Math.max(0, Math.min(2047, Math.round(x * inv) + 1024));
    const qy = Math.max(0, Math.min(2047, Math.round(y * inv) + 1024));
    const qz = Math.max(0, Math.min(2047, Math.round(z * inv) + 1024));
    const key = ((b * 2048 + qx) * 2048 + qy) * 2048 + qz;
    keys[i] = key;
    let acc = cellSum.get(key);
    if (!acc) {
      acc = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, n: 0 };
      cellSum.set(key, acc);
    }
    acc.x += x;
    acc.y += y;
    acc.z += z;
    if (normAttr) {
      acc.nx += normAttr.getX(i);
      acc.ny += normAttr.getY(i);
      acc.nz += normAttr.getZ(i);
    }
    acc.n++;
  }

  const outPos: number[] = [];
  const outNorm: number[] = [];
  const outUv: number[] = [];
  const outCol: number[] = [];
  const outSi: number[] = [];
  const outSw: number[] = [];

  for (let i = 0; i + 2 < vertCount; i += 3) {
    const k0 = keys[i];
    const k1 = keys[i + 1];
    const k2 = keys[i + 2];
    if (k0 === k1 || k1 === k2 || k0 === k2) continue;

    for (let t = 0; t < 3; t++) {
      const idx = i + t;
      const c = cellSum.get(keys[idx])!;
      outPos.push(c.x / c.n, c.y / c.n, c.z / c.n);
      if (normAttr) {
        const l = Math.hypot(c.nx, c.ny, c.nz) || 1;
        outNorm.push(c.nx / l, c.ny / l, c.nz / l);
      }
      if (uvAttr) outUv.push(uvAttr.getX(idx), uvAttr.getY(idx));
      if (colAttr) outCol.push(colAttr.getX(idx), colAttr.getY(idx), colAttr.getZ(idx));
      outSi.push(siAttr.getX(idx), siAttr.getY(idx), siAttr.getZ(idx), siAttr.getW(idx));
      outSw.push(swAttr.getX(idx), swAttr.getY(idx), swAttr.getZ(idx), swAttr.getW(idx));
    }
  }

  if (outPos.length < 9) return geo;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  if (outNorm.length === outPos.length) out.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
  else out.computeVertexNormals();
  if (outUv.length) out.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  if (outCol.length === outPos.length) out.setAttribute('color', new THREE.Float32BufferAttribute(outCol, 3));
  out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(outSi, 4));
  out.setAttribute('skinWeight', new THREE.Float32BufferAttribute(outSw, 4));
  out.computeBoundingSphere();
  geo.dispose();
  return out;
}

function skinnedToStaticGeo(src: THREE.BufferGeometry, teamFlag: number): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const pos = src.getAttribute('position');
  const norm = src.getAttribute('normal');
  const uv = src.getAttribute('uv');
  const count = pos.count;
  geo.setAttribute('position', pos.clone());
  if (norm) geo.setAttribute('normal', norm.clone());
  else geo.computeVertexNormals();
  if (uv) geo.setAttribute('uv', uv.clone());
  else geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  geo.setAttribute('teamMask', new THREE.BufferAttribute(new Float32Array(count).fill(teamFlag), 1));
  geo.setAttribute('partId', new THREE.BufferAttribute(new Float32Array(count), 1));
  return geo;
}

function safeMerge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (!geos.length) return null;
  if (geos.length === 1) return geos[0];
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  return merged ?? null;
}

const _matInv = new THREE.Matrix4();
const _matRel = new THREE.Matrix4();
const _scaleMat = new THREE.Matrix4();
const _tmpVec = new THREE.Vector3();

export function buildForgeGameUnit(kind: RiggedUnitKind): ForgeGameUnit {
  const spec = FORGE_SPECS[kind];
  const scale = spec.scale;
  const rig = spec.build();
  spec.reset(rig);
  rig.root.updateMatrixWorld(true);

  // 1. Collect all animated nodes + intermediate ancestors from rig.root -> joints
  const nodeSet = new Set<THREE.Object3D>([rig.root]);
  for (const obj of Object.values(rig.joints)) {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      nodeSet.add(cur);
      if (cur === rig.root) break;
      cur = cur.parent;
    }
  }
  const orderedNodes: THREE.Object3D[] = [];
  const visit = (obj: THREE.Object3D) => {
    if (!nodeSet.has(obj)) return;
    orderedNodes.push(obj);
    for (const child of obj.children) visit(child);
  };
  visit(rig.root);

  const jointNameByObj = new Map<THREE.Object3D, string>();
  for (const [jName, jObj] of Object.entries(rig.joints)) {
    if (jObj === rig.root) continue;
    jointNameByObj.set(jObj, jName);
  }

  const bones: THREE.Bone[] = [];
  const boneByObj = new Map<THREE.Object3D, THREE.Bone>();
  const boneIndexByObj = new Map<THREE.Object3D, number>();
  const usedBoneNames = new Set<string>();

  for (const obj of orderedNodes) {
    const bone = new THREE.Bone();
    let baseName = obj === rig.root ? 'forge_root' : jointNameByObj.get(obj) || obj.name || `bone_${bones.length}`;
    if (usedBoneNames.has(baseName)) baseName = `${baseName}_${bones.length}`;
    usedBoneNames.add(baseName);
    bone.name = baseName;
    bone.position.copy(obj.position).multiplyScalar(scale);
    bone.quaternion.copy(obj.quaternion);
    bone.scale.set(1, 1, 1);

    const parentBone = obj.parent ? boneByObj.get(obj.parent) : undefined;
    if (parentBone) parentBone.add(bone);

    boneIndexByObj.set(obj, bones.length);
    boneByObj.set(obj, bone);
    bones.push(bone);
  }

  // 2. Gather non-piston, non-shader meshes & identify hero armor / hazard stripe textures
  interface CollectedPart {
    mesh: THREE.Mesh;
    boneIdx: number;
    mat: THREE.Material;
    worldMat: THREE.Matrix4;
    partRadius: number;
    triCount: number;
    isGlow: boolean;
    isArmor: boolean;
    mapUuid: string | null;
  }

  _scaleMat.makeScale(scale, scale, scale);
  const parts: CollectedPart[] = [];
  const armorMapCounts = new Map<string, { mat: THREE.MeshStandardMaterial; tris: number }>();

  rig.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (hasNamedAncestor(mesh, 'piston', rig.root)) return;
    const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!rawMat || rawMat instanceof THREE.ShaderMaterial) return;
    const std = rawMat as THREE.MeshStandardMaterial;
    if (std.transparent && (std.opacity ?? 1) < 0.45) return;

    let boneNode: THREE.Object3D | null = mesh;
    while (boneNode && !boneIndexByObj.has(boneNode)) boneNode = boneNode.parent;
    if (!boneNode) boneNode = rig.root;
    const boneIdx = boneIndexByObj.get(boneNode) ?? 0;

    const worldMat = new THREE.Matrix4().multiplyMatrices(_scaleMat, mesh.matrixWorld);
    const relScale = new THREE.Vector3();
    worldMat.decompose(_tmpVec, new THREE.Quaternion(), relScale);
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    const partRadius = (mesh.geometry.boundingSphere?.radius ?? 0) * Math.max(relScale.x, relScale.y, relScale.z);
    const triCount = mesh.geometry.index
      ? mesh.geometry.index.count / 3
      : mesh.geometry.getAttribute('position').count / 3;

    const isGlow = isEmissiveGlowMaterial(rawMat);
    const isArmor = !isGlow && isPrimaryArmorMaterial(rawMat);
    const mapUuid = std.map ? std.map.uuid : null;
    if (isArmor && mapUuid) {
      const prev = armorMapCounts.get(mapUuid);
      if (prev) prev.tris += triCount;
      else armorMapCounts.set(mapUuid, { mat: std, tris: triCount });
    }

    parts.push({ mesh, boneIdx, mat: rawMat, worldMat, partRadius, triCount, isGlow, isArmor, mapUuid });
  });

  // Top 2 textured armor maps:
  //   1. `forge_armor`  — highest tris * saturation (hero painted PBR enamel).
  //   2. `forge_hazard` — highest luminance contrast (stddev) among remaining maps so diagonal
  //                       yellow/charcoal hazard stripes ALWAYS win over flat secondary armor trims!
  const mapEntries = [...armorMapCounts.entries()].map(([uuid, entry]) => {
    const stats = sampleTextureStats(entry.mat.map, rawColorOfMaterial(entry.mat));
    return { uuid, mat: entry.mat, tris: entry.tris, stats };
  });
  const heroRanked = [...mapEntries].sort(
    (a, b) => b.tris * (0.25 + b.stats.sat * 3.5) - a.tris * (0.25 + a.stats.sat * 3.5),
  );
  const heroEntry = heroRanked[0] ?? null;
  const heroMapUuid = heroEntry?.uuid ?? null;
  const heroMapMat = heroEntry?.mat ?? null;

  const hazardRanked = mapEntries
    .filter((e) => e.uuid !== heroMapUuid)
    .sort(
      (a, b) =>
        Math.sqrt(Math.max(1, b.tris)) * (0.04 + b.stats.stddev * 8.0 + b.stats.sat * 0.5) -
        Math.sqrt(Math.max(1, a.tris)) * (0.04 + a.stats.stddev * 8.0 + a.stats.sat * 0.5),
    );
  const hazardEntry = hazardRanked[0] ?? null;
  const hazardMapUuid = hazardEntry?.uuid ?? null;
  const hazardMapMat = hazardEntry?.mat ?? null;

  const armorGeos: THREE.BufferGeometry[] = [];
  const hazardGeos: THREE.BufferGeometry[] = [];
  const metalGeos: THREE.BufferGeometry[] = [];
  const glowGeos: THREE.BufferGeometry[] = [];
  const lod1HullGeos: THREE.BufferGeometry[] = [];

  for (const p of parts) {
    const isTinyRivet = p.partRadius < 0.022 * scale && p.triCount <= 24;
    if (!isTinyRivet) {
      if (p.isGlow) {
        glowGeos.push(normalizeForSkinnedMerge(p.mesh.geometry, p.worldMat, p.boneIdx, glowColorHex(p.mat), true));
      } else if (hazardMapUuid && p.mapUuid === hazardMapUuid) {
        hazardGeos.push(normalizeForSkinnedMerge(p.mesh.geometry, p.worldMat, p.boneIdx, rawColorOfMaterial(p.mat), false));
      } else if (heroMapUuid && p.mapUuid === heroMapUuid) {
        armorGeos.push(normalizeForSkinnedMerge(p.mesh.geometry, p.worldMat, p.boneIdx, rawColorOfMaterial(p.mat), false));
      } else if (p.isArmor) {
        // Untextured or non-hero armor folds cleanly into metal/painted vertex-colored bucket (keeps exact hue!)
        if (!heroMapUuid) {
          armorGeos.push(normalizeForSkinnedMerge(p.mesh.geometry, p.worldMat, p.boneIdx, colorOfMaterial(p.mat), true));
        } else {
          metalGeos.push(normalizeForSkinnedMerge(p.mesh.geometry, p.worldMat, p.boneIdx, colorOfMaterial(p.mat), true));
        }
      } else {
        metalGeos.push(normalizeForSkinnedMerge(p.mesh.geometry, p.worldMat, p.boneIdx, colorOfMaterial(p.mat), true));
      }
    }

    // LOD1 drops smaller detail parts & merges into 1 vertex-colored hull + team_color
    if (p.partRadius >= 0.048 * scale || p.triCount >= 96) {
      const col = p.isGlow ? glowColorHex(p.mat) : colorOfMaterial(p.mat);
      lod1HullGeos.push(normalizeForSkinnedMerge(p.mesh.geometry, p.worldMat, p.boneIdx, col, true));
    }
  }

  // 3. Build diegetic team_color livery strips in bind-pose world space bound to torso/hull bone
  const liveryNode = rig.joints[spec.liveryJoint] ?? rig.root;
  const liveryBoneIdx = boneIndexByObj.get(liveryNode) ?? 0;
  const teamMat = new THREE.MeshStandardMaterial({
    name: 'team_color',
    color: new THREE.Color('#e39b3a'),
    emissive: new THREE.Color('#e39b3a'),
    emissiveIntensity: 0.28,
    roughness: 0.32,
    metalness: 0.28,
  });
  const teamGeos: THREE.BufferGeometry[] = [];
  for (const box of spec.liveryBoxes) {
    const g = new THREE.BoxGeometry(box.size[0], box.size[1], box.size[2]);
    const q = new THREE.Quaternion();
    if (box.rot) q.setFromEuler(new THREE.Euler(box.rot[0], box.rot[1], box.rot[2]));
    const localM = new THREE.Matrix4().compose(
      new THREE.Vector3(box.pos[0], box.pos[1], box.pos[2]),
      q,
      new THREE.Vector3(1, 1, 1),
    );
    _matRel.multiplyMatrices(_scaleMat, liveryNode.matrixWorld).multiply(localM);
    teamGeos.push(normalizeForSkinnedMerge(g, _matRel, liveryBoneIdx, 0xffffff, true));
    g.dispose();
  }
  const mergedTeamGeo = safeMerge(teamGeos);

  // 4. Assemble SkinnedMesh root, LOD0 (<= 5 draw calls), LOD1 (2 draw calls) & Skeleton
  const root = new THREE.Group();
  root.name = kind;
  const armature = new THREE.Group();
  armature.name = 'armature';
  armature.add(bones[0]);
  root.add(armature);
  root.updateMatrixWorld(true);

  const skeleton = new THREE.Skeleton(bones);
  const identity = new THREE.Matrix4();

  const lod0 = new THREE.Group();
  lod0.name = `${kind}_lod0`;
  let lod0Tris = 0;
  let lod0Draw = 0;

  const pushBucket = (
    geos: THREE.BufferGeometry[],
    name: string,
    mat: THREE.Material,
    cellSize: number,
    maxBucketTris = 7000,
  ) => {
    const mergedRaw = safeMerge(geos);
    if (!mergedRaw) return;
    let merged = cellSize > 0 ? decimateSkinnedGeo(mergedRaw, cellSize) : mergedRaw;
    if (cellSize > 0) {
      let cs = cellSize;
      while (merged.getAttribute('position').count / 3 > maxBucketTris && cs < 0.034) {
        merged.dispose();
        cs += 0.005;
        merged = decimateSkinnedGeo(mergedRaw, cs);
      }
      if (merged !== mergedRaw) mergedRaw.dispose();
    }
    merged.computeBoundingSphere();
    const sm = new THREE.SkinnedMesh(merged, mat);
    sm.name = name;
    sm.bind(skeleton, identity);
    lod0.add(sm);
    lod0Tris += merged.getAttribute('position').count / 3;
    lod0Draw += 1;
  };

  if (armorGeos.length) {
    const armorMat = new THREE.MeshStandardMaterial({
      name: 'forge_pbr',
      color: new THREE.Color('#ffffff'),
      vertexColors: true,
      roughness: heroMapMat ? Math.min(0.92, Math.max(0.28, heroMapMat.roughness)) : 0.48,
      metalness: heroMapMat ? Math.min(0.88, Math.max(0.12, heroMapMat.metalness)) : 0.32,
      ...(heroMapMat?.map ? { map: heroMapMat.map } : {}),
      ...(heroMapMat?.normalMap ? { normalMap: heroMapMat.normalMap } : {}),
      ...(heroMapMat?.roughnessMap ? { roughnessMap: heroMapMat.roughnessMap } : {}),
      ...(heroMapMat?.metalnessMap ? { metalnessMap: heroMapMat.metalnessMap } : {}),
    });
    armorMat.userData = { shared: true, forgePrimaryArmor: true };
    pushBucket(armorGeos, 'forge_armor', armorMat, 0.016, 5200);
  }

  if (hazardGeos.length && hazardMapMat) {
    const hazardMat = new THREE.MeshStandardMaterial({
      name: 'forge_pbr',
      color: new THREE.Color('#ffffff'),
      vertexColors: true,
      roughness: Math.min(0.92, Math.max(0.28, hazardMapMat.roughness)),
      metalness: Math.min(0.88, Math.max(0.10, hazardMapMat.metalness)),
      ...(hazardMapMat.map ? { map: hazardMapMat.map } : {}),
      ...(hazardMapMat.normalMap ? { normalMap: hazardMapMat.normalMap } : {}),
      ...(hazardMapMat.roughnessMap ? { roughnessMap: hazardMapMat.roughnessMap } : {}),
      ...(hazardMapMat.metalnessMap ? { metalnessMap: hazardMapMat.metalnessMap } : {}),
    });
    hazardMat.userData = { shared: true, forgePrimaryArmor: false };
    pushBucket(hazardGeos, 'forge_hazard', hazardMat, 0.018, 1200);
  }

  if (metalGeos.length) {
    const metalMat = new THREE.MeshStandardMaterial({
      name: 'forge_pbr',
      color: new THREE.Color('#ffffff'),
      vertexColors: true,
      roughness: 0.48,
      metalness: 0.50,
    });
    metalMat.userData = { shared: true, forgePrimaryArmor: false };
    pushBucket(metalGeos, 'forge_metal', metalMat, 0.016, 2500);
  }

  if (glowGeos.length) {
    const glowMat = new THREE.MeshBasicMaterial({
      name: 'forge_glow',
      color: new THREE.Color('#ffffff'),
      vertexColors: true,
    });
    glowMat.userData = { shared: true, forgePrimaryArmor: false };
    pushBucket(glowGeos, 'forge_glow', glowMat, 0.014, 1200);
  }

  if (mergedTeamGeo) {
    const team0 = new THREE.SkinnedMesh(mergedTeamGeo, teamMat);
    team0.name = 'team_color';
    team0.bind(skeleton, identity);
    lod0.add(team0);
    lod0Tris += mergedTeamGeo.getAttribute('position').count / 3;
    lod0Draw += 1;
  }

  const lod1 = new THREE.Group();
  lod1.name = `${kind}_lod1`;
  lod1.visible = false;
  let lod1Tris = 0;
  let lod1Draw = 0;
  const rawLod1Hull = safeMerge(lod1HullGeos);
  const mergedLod1Hull = rawLod1Hull ? decimateSkinnedGeo(rawLod1Hull, 0.074) : null;
  if (mergedLod1Hull) {
    mergedLod1Hull.computeBoundingSphere();
    const hull1Mat = new THREE.MeshStandardMaterial({
      name: 'forge_lod1_hull',
      color: new THREE.Color('#ffffff'),
      vertexColors: true,
      roughness: 0.55,
      metalness: 0.35,
    });
    hull1Mat.userData.shared = true;
    const hull1 = new THREE.SkinnedMesh(mergedLod1Hull, hull1Mat);
    hull1.name = 'hull';
    hull1.bind(skeleton, identity);
    lod1.add(hull1);
    lod1Tris += mergedLod1Hull.getAttribute('position').count / 3;
    lod1Draw += 1;
  }
  if (mergedTeamGeo) {
    const team1 = new THREE.SkinnedMesh(mergedTeamGeo.clone(), teamMat);
    team1.name = 'team_color';
    team1.bind(skeleton, identity);
    lod1.add(team1);
    lod1Tris += mergedTeamGeo.getAttribute('position').count / 3;
    lod1Draw += 1;
  }
  root.add(lod0, lod1);

  // 5. Place live animated attachment empties inside their parent bones
  const restAttachments: AttachmentMap = {
    muzzle: [0, 0.4, 0.3],
    carry: [0, 0.5, 0],
    selection_ring: [0, 0.03, 0],
  };
  for (const name of ['muzzle', 'carry'] as const) {
    const srcAtt = rig.attachments[name];
    let boneNode: THREE.Object3D = srcAtt.parent ?? rig.root;
    while (boneNode && !boneByObj.has(boneNode)) boneNode = boneNode.parent ?? rig.root;
    const targetBone = boneByObj.get(boneNode) ?? bones[0];
    _matInv.copy(boneNode.matrixWorld).invert();
    srcAtt.getWorldPosition(_tmpVec);
    _tmpVec.applyMatrix4(_matInv).multiplyScalar(scale);

    const node = new THREE.Object3D();
    node.name = name;
    node.position.copy(_tmpVec);
    targetBone.add(node);

    srcAtt.getWorldPosition(_tmpVec);
    restAttachments[name] = [_tmpVec.x * scale, _tmpVec.y * scale, _tmpVec.z * scale];
  }
  const selNode = new THREE.Object3D();
  selNode.name = 'selection_ring';
  selNode.position.set(0, 0.03, 0);
  root.add(selNode);

  if (spec.extraMuzzles) {
    for (const em of spec.extraMuzzles) {
      const jointObj = rig.joints[em.joint];
      const targetBone = jointObj ? boneByObj.get(jointObj) : undefined;
      if (!targetBone) continue;
      const node = new THREE.Object3D();
      node.name = em.name;
      node.position.set(em.localPos[0] * scale, em.localPos[1] * scale, em.localPos[2] * scale);
      targetBone.add(node);
    }
  }

  // 6. Bake AnimationClips (12 fps) including forge_root ground-seating & Rigger saw spin
  const fps = 12;
  const clipList: THREE.AnimationClip[] = [];
  const clipByName = new Map<string, THREE.AnimationClip>();
  const bakeEntries: [THREE.Object3D, THREE.Bone][] = orderedNodes.map((n) => [n, boneByObj.get(n)!]);

  for (const meta of spec.clips) {
    const count = Math.max(2, Math.ceil(meta.duration * fps) + 1);
    const times: number[] = [];
    const posBuf = new Map<string, number[]>();
    const quatBuf = new Map<string, number[]>();
    for (const [, bone] of bakeEntries) {
      posBuf.set(bone.name, []);
      quatBuf.set(bone.name, []);
    }

    let sawTurns = 0;
    if (spec.sawSpin && rig.joints.sawWheel && (meta.name === 'gather' || meta.name === 'build' || meta.name === 'work' || meta.name === 'attack')) {
      let rpmSum = 0;
      for (let i = 0; i < count; i++) {
        const fx = spec.evaluate(rig, meta.name, (i / (count - 1)) * meta.duration);
        rpmSum += fx.toolRpm;
      }
      sawTurns = Math.max(1, Math.round((rpmSum / count) * meta.duration * 2.0));
    }

    for (let i = 0; i < count; i++) {
      const frac = i / (count - 1);
      const t = frac * meta.duration;
      times.push(t);
      spec.evaluate(rig, meta.name, t);
      if (sawTurns > 0 && rig.joints.sawWheel) {
        rig.joints.sawWheel.rotation.z = -frac * sawTurns * Math.PI * 2;
      }
      for (const [srcObj, bone] of bakeEntries) {
        posBuf.get(bone.name)!.push(srcObj.position.x * scale, srcObj.position.y * scale, srcObj.position.z * scale);
        quatBuf.get(bone.name)!.push(srcObj.quaternion.x, srcObj.quaternion.y, srcObj.quaternion.z, srcObj.quaternion.w);
      }
    }

    const tracks: THREE.KeyframeTrack[] = [];
    for (const [, bone] of bakeEntries) {
      tracks.push(new THREE.VectorKeyframeTrack(`${bone.name}.position`, times, posBuf.get(bone.name)!));
      tracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, quatBuf.get(bone.name)!));
    }
    const clip = new THREE.AnimationClip(meta.name, meta.duration, tracks);
    clipList.push(clip);
    clipByName.set(meta.name, clip);
  }

  for (const [alias, sourceName] of Object.entries(spec.clipAliases)) {
    if (clipByName.has(alias)) continue;
    const src = clipByName.get(sourceName) ?? clipByName.get('idle');
    if (!src) continue;
    const cloned = src.clone();
    cloned.name = alias;
    clipList.push(cloned);
    clipByName.set(alias, cloned);
  }
  for (const dName of DEATH_CLIP_NAMES) {
    if (!clipByName.has(dName)) {
      const fallback = clipByName.get('death');
      if (fallback) {
        const cloned = fallback.clone();
        cloned.name = dName;
        clipList.push(cloned);
        clipByName.set(dName, cloned);
      }
    }
  }

  // 7. Static far-instance silhouette baked straight from decimated LOD1 + team_color
  const staticParts: THREE.BufferGeometry[] = [];
  if (mergedLod1Hull) staticParts.push(skinnedToStaticGeo(mergedLod1Hull, 0));
  if (mergedTeamGeo) staticParts.push(skinnedToStaticGeo(mergedTeamGeo, 1));
  const staticGeometry =
    safeMerge(staticParts) ?? new THREE.BoxGeometry(0.4, 0.4, 0.4);
  staticGeometry.computeBoundingSphere();

  const walkMeta = spec.clips.find((c) => c.name === 'walk');
  const walkStrideLocal =
    !spec.flying && walkMeta && walkMeta.groundSpeed > 0
      ? walkMeta.groundSpeed * walkMeta.duration * scale
      : undefined;

  spec.reset(rig);
  spec.evaluate(rig, 'turnaround', 0);
  for (const [srcObj, bone] of bakeEntries) {
    bone.position.copy(srcObj.position).multiplyScalar(scale);
    bone.quaternion.copy(srcObj.quaternion);
    bone.scale.set(1, 1, 1);
  }
  root.updateMatrixWorld(true);
  const bbox = new THREE.Box3().setFromObject(lod0);
  const sphere = new THREE.Sphere();
  bbox.getBoundingSphere(sphere);

  const stats: AssetStats = {
    triangles: { lod0: Math.round(lod0Tris), lod1: Math.round(lod1Tris) },
    drawCalls: { lod0: lod0Draw, lod1: lod1Draw },
    bones: bones.length,
    influencesPerVertex: 1,
    textures: [],
    boundingRadius: Number((sphere.radius || 0.5).toFixed(3)),
    footprint: [1, 1],
    animations: clipList.map((c) => c.name),
  };

  // Dispose raw source geometries (keep shared PBR maps alive on merged LOD0 materials)
  rig.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry) m.geometry.dispose();
  });

  return {
    model: {
      id: kind,
      version: 'forge-b',
      root,
      clips: clipList,
      stats,
      attachments: restAttachments,
      footprint: [1, 1],
    },
    staticGeometry,
    walkStrideLocal,
  };
}
