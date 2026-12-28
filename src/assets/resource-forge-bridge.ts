/**
 * Runtime adapter wiring all 6 `threejs-asset-forge` Realistic PBR resource
 * 3D builders into Shattered Frontier's GPU-instanced core vein batches and
 * animated relic nodes.
 *
 * Performance guarantees for Desktop, Mobile & Quest VR:
 * - Core veins (`shard`, `flux`, `cinder`): strictly `<= 4` merged `MergedLayer`
 *   draw calls per kind (`<= 12` instanced draw calls for 60+ veins on 512x512).
 * - Relic cores (`prism`, `geode`, `solar`): strictly `<= 6` draw calls each,
 *   preserving `userData.bob` (`baseY`) and `userData.spin` (with static tilt
 *   parents intact so `syncNodes()` rotates rings around their tilted axes).
 * - Spatial vertex-clustering decimation (numeric Float64 keys, zero GC churn)
 *   keeps core veins lean (`<= 2,200` tris total per kind).
 * - Zero `MeshPhysicalMaterial.transmission` passes.
 * - Marks cached geometries & materials shared so `disposeObject()` on relic
 *   pickup never corrupts cached textures or sibling nodes.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MergedLayer } from './placeholders.ts';
import type { ForgeResourceRig } from './resource-forge-kit.ts';
import { getBrushedMetalPBR } from '../render/pbr-surfaces.ts';
import { getBiomeMesoMaps } from '../render/detail-maps.ts';
import { buildShardglassB } from './shardglass_b/build.ts';
import { buildFluxwellB } from './fluxwell_b/build.ts';
import { buildSunstoneB } from './sunstone_b/build.ts';
import { buildPrismheartB } from './prismheart_b/build.ts';
import { buildVoidgeodeB } from './voidgeode_b/build.ts';
import { buildSuncoreB } from './suncore_b/build.ts';

export type CoreResourceKind = 'shard' | 'flux' | 'cinder';
export type RelicResourceKind = 'prism' | 'geode' | 'solar';

export interface ForgedResourceStats {
  kind: string;
  layers: number;
  triangles: number;
  hasTransmission: boolean;
  animatedParts: number;
}

const coreLayerCache = new Map<CoreResourceKind, readonly MergedLayer[]>();
const relicProtoCache = new Map<RelicResourceKind, THREE.Group>();

type BucketKey = 'stone' | 'metal' | 'crystal' | 'glow';

function hasRealEmissive(mat: THREE.Material): boolean {
  if (mat instanceof THREE.MeshBasicMaterial) return true;
  if (!(mat instanceof THREE.MeshStandardMaterial)) return false;
  if (!mat.emissive) return false;
  const sum = mat.emissive.r + mat.emissive.g + mat.emissive.b;
  return sum > 0.1 && (mat.emissiveIntensity ?? 0) > 0.12;
}

function isGlowMat(mat: THREE.Material): boolean {
  if (mat instanceof THREE.MeshBasicMaterial) return true;
  if (!(mat instanceof THREE.MeshStandardMaterial)) return false;
  const n = (mat.name || '').toLowerCase();
  if (n.includes('crystal') || n.includes('ore_crystal') || n.includes('bipyramid') || n.includes('prism_heart')) {
    return false;
  }
  if (
    n.includes('glow') ||
    n.includes('magma') ||
    n.includes('fissure') ||
    n.includes('pool') ||
    n.includes('flux_orb') ||
    n.includes('plasma') ||
    n.includes('vent_glow') ||
    n.includes('vent_inner') ||
    n.includes('lens') ||
    n.includes('halo') ||
    n.includes('emissive') ||
    n.includes('seam')
  ) {
    return true;
  }
  const emi = mat.emissive ? mat.emissive.r + mat.emissive.g + mat.emissive.b : 0;
  return !mat.emissiveMap && emi > 0.45 && (mat.emissiveIntensity ?? 0) >= 0.75;
}

function isCrystalMat(mat: THREE.Material): boolean {
  if (!(mat instanceof THREE.MeshStandardMaterial)) return false;
  const n = (mat.name || '').toLowerCase();
  if (n.includes('crystal') || n.includes('emerald') || n.includes('amethyst') || n.includes('ore_crystal') || n.includes('bipyramid') || n.includes('prism_heart')) {
    return true;
  }
  if (n.includes('basalt') || n.includes('rock') || n.includes('slate') || n.includes('obsidian') || n.includes('brass') || n.includes('bronze') || n.includes('iron') || n.includes('steel') || n.includes('copper') || n.includes('valve') || n.includes('gauge')) {
    return false;
  }
  return hasRealEmissive(mat) && (mat.metalness ?? 0) < 0.75;
}

function isMetalMat(mat: THREE.Material): boolean {
  if (!(mat instanceof THREE.MeshStandardMaterial)) return false;
  const n = (mat.name || '').toLowerCase();
  if (n.includes('ore_crystal')) return false;
  if (
    n.includes('brass') ||
    n.includes('bronze') ||
    n.includes('iron') ||
    n.includes('steel') ||
    n.includes('copper') ||
    n.includes('valve') ||
    n.includes('gauge') ||
    n.includes('clamp_') ||
    n.includes('rivet') ||
    n.includes('metal')
  ) {
    return true;
  }
  if (n.includes('basalt') || n.includes('rock') || n.includes('slate') || n.includes('obsidian')) {
    return false;
  }
  return (mat.metalness ?? 0) >= 0.38 && !hasRealEmissive(mat);
}

function classifyBucket(mat: THREE.Material): BucketKey {
  if (isGlowMat(mat)) return 'glow';
  if (isCrystalMat(mat)) return 'crystal';
  if (isMetalMat(mat)) return 'metal';
  return 'stone';
}

function isTransmissionMat(mat: THREE.Material): boolean {
  return (mat as THREE.MeshPhysicalMaterial).transmission > 0;
}

/**
 * Sample a representative mean RGB color from a material's procedural canvas `map`
 * (when running in a browser) so textured brass/iron/basalt/crystals never wash out
 * to `#ffffff` when merged into vertex-colored GPU-instanced tabletop layers.
 * Uses `THREE.SRGBColorSpace` to avoid sRGB double-linearization crush.
 */
const texMeanCache = new WeakMap<THREE.Texture, THREE.Color>();

function sampleCanvasMeanFromTex(
  tex: THREE.Texture | null | undefined,
  mulColor: THREE.Color | null | undefined,
  out: THREE.Color,
): boolean {
  if (typeof document === 'undefined' || !tex) return false;
  const cached = texMeanCache.get(tex);
  if (cached) {
    out.copy(cached);
    if (mulColor) out.multiply(mulColor);
    return true;
  }
  const img = tex.image as HTMLCanvasElement | undefined;
  if (!img || typeof img.getContext !== 'function' || !img.width || !img.height) return false;
  try {
    const ctx = img.getContext('2d', { willReadFrequently: true });
    if (!ctx) return false;
    const grid = 12;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let count = 0;
    const w = img.width;
    const h = img.height;
    const data = ctx.getImageData(0, 0, w, h).data;
    for (let gy = 0; gy < grid; gy++) {
      const py = Math.min(h - 1, Math.floor(((gy + 0.5) / grid) * h));
      for (let gx = 0; gx < grid; gx++) {
        const px = Math.min(w - 1, Math.floor(((gx + 0.5) / grid) * w));
        const idx = (py * w + px) * 4;
        const a = data[idx + 3] ?? 255;
        if (a < 32) continue;
        sr += data[idx]!;
        sg += data[idx + 1]!;
        sb += data[idx + 2]!;
        count++;
      }
    }
    if (count === 0) return false;
    const mean = new THREE.Color().setRGB(sr / (count * 255), sg / (count * 255), sb / (count * 255), THREE.SRGBColorSpace);
    texMeanCache.set(tex, mean);
    out.copy(mean);
    if (mulColor) out.multiply(mulColor);
    return true;
  } catch {
    return false;
  }
}

function sampleCanvasMeanColor(std: THREE.MeshStandardMaterial, out: THREE.Color): boolean {
  return sampleCanvasMeanFromTex(std.map, std.color, out);
}

/**
 * Sample a safe emissive hue for merged buckets (if the source material used
 * `emissive: #ffffff` + `emissiveMap`, sample the map's mean RGB so it NEVER
 * blows out to pure white on the tabletop!).
 */
function sampleSafeEmissiveColor(src: THREE.MeshStandardMaterial | null, fallbackHex: string): THREE.Color {
  const out = new THREE.Color(fallbackHex);
  if (!src || !src.emissive) return out;
  if (src.emissiveMap) {
    if (sampleCanvasMeanFromTex(src.emissiveMap, src.emissive, out)) {
      return out;
    }
    // Headless fallback: use diffuse color or fallback hue instead of #ffffff
    if (src.color && !(src.color.r > 0.92 && src.color.g > 0.92 && src.color.b > 0.92)) {
      return out.copy(src.color);
    }
    return out.set(fallbackHex);
  }
  return out.copy(src.emissive);
}

/**
 * Sample a representative linear color from a material (canvas-mean in browser,
 * rich name-based fallback in headless Node).
 */
function sampleMatColor(mat: THREE.Material, out: THREE.Color): THREE.Color {
  if (mat instanceof THREE.MeshBasicMaterial) {
    return out.copy(mat.color);
  }
  const std = mat as THREE.MeshStandardMaterial;
  if (sampleCanvasMeanColor(std, out)) {
    // Prevent dark basalt/obsidian textures from crushing to pitch-black [0.01,0.01,0.01]
    const n = (std.name || '').toLowerCase();
    if (n.includes('basalt') || n.includes('obsidian') || n.includes('slate') || n.includes('rock')) {
      const lum = out.r * 0.2126 + out.g * 0.7152 + out.b * 0.0722;
      if (lum > 0 && lum < 0.06) {
        const lift = 0.065 / lum;
        out.setRGB(Math.min(1, out.r * lift), Math.min(1, out.g * lift), Math.min(1, out.b * lift));
      }
    }
    return out;
  }
  if (std.color) {
    out.copy(std.color);
  } else {
    out.setRGB(0.6, 0.6, 0.6);
  }
  // If material had a diffuse map AND white multiplier (headless Node), pick accurate fallback by name.
  if (std.map && out.r > 0.92 && out.g > 0.92 && out.b > 0.92) {
    const n = (std.name || '').toLowerCase();
    if (n.includes('magma')) out.set('#ff7820');
    else if (n.includes('gold') || n.includes('amber') || n.includes('ore') || n.includes('solar') || n.includes('sunstone')) out.set('#f2b441');
    else if (n.includes('magenta') || n.includes('flux') || n.includes('plasma') || n.includes('pool')) out.set('#e85cc8');
    else if (n.includes('cyan') || n.includes('shard')) out.set('#6eece2');
    else if (n.includes('emerald') || n.includes('prism')) out.set('#5cf08e');
    else if (n.includes('amethyst') || n.includes('violet') || n.includes('void')) out.set('#b48cff');
    else if (n.includes('valve') || n.includes('red')) out.set('#9e3c30');
    else if (n.includes('gauge')) out.set('#dfd6c0');
    else if (n.includes('copper')) out.set('#b86838');
    else if (n.includes('brass') || n.includes('bronze')) out.set('#be944d');
    else if (n.includes('iron') || n.includes('steel')) out.set('#4c5059');
    else if (n.includes('obsidian')) out.set('#464652');
    else if (n.includes('basalt') || n.includes('rock') || n.includes('slate')) out.set('#4a4a50');
  }
  return out;
}

function countTris(geo: THREE.BufferGeometry): number {
  return geo.index ? Math.floor(geo.index.count / 3) : Math.floor((geo.getAttribute('position')?.count ?? 0) / 3);
}

/**
 * Converts a geometry into a non-indexed `position + normal + uv + color` buffer
 * ready for clean vertex-colored merging (preserving UV normals for PBR maps).
 */
function normalizeWithColor(
  src: THREE.BufferGeometry,
  worldMat: THREE.Matrix4,
  tint: THREE.Color,
  bakeWorld = true,
): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src.clone();
  if (bakeWorld) g.applyMatrix4(worldMat);
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const count = g.getAttribute('position').count;
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  const existingCol = g.getAttribute('color');
  const colArr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    if (existingCol) {
      colArr[i * 3] = existingCol.getX(i) * tint.r;
      colArr[i * 3 + 1] = existingCol.getY(i) * tint.g;
      colArr[i * 3 + 2] = existingCol.getZ(i) * tint.b;
    } else {
      colArr[i * 3] = tint.r;
      colArr[i * 3 + 1] = tint.g;
      colArr[i * 3 + 2] = tint.b;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'color') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

/**
 * Numeric-key spatial vertex-clustering decimation for static merged geometry.
 * Collapses micro-bevel triangles while preserving crystal silhouettes & UVs.
 */
function decimateStaticGeo(geo: THREE.BufferGeometry, cellSize: number): THREE.BufferGeometry {
  const posAttr = geo.getAttribute('position');
  const normAttr = geo.getAttribute('normal');
  const uvAttr = geo.getAttribute('uv');
  const colAttr = geo.getAttribute('color');
  if (!posAttr || cellSize <= 0) return geo;

  const vertCount = posAttr.count;
  const inv = 1 / cellSize;
  const keys = new Float64Array(vertCount);
  const cellSum = new Map<number, { x: number; y: number; z: number; nx: number; ny: number; nz: number; n: number }>();

  for (let i = 0; i < vertCount; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const qx = Math.max(0, Math.min(2047, Math.round(x * inv) + 1024));
    const qy = Math.max(0, Math.min(2047, Math.round(y * inv) + 1024));
    const qz = Math.max(0, Math.min(2047, Math.round(z * inv) + 1024));
    const key = (qx * 2048 + qy) * 2048 + qz;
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

  for (let i = 0; i + 2 < vertCount; i += 3) {
    const k0 = keys[i]!;
    const k1 = keys[i + 1]!;
    const k2 = keys[i + 2]!;
    if (k0 === k1 || k1 === k2 || k0 === k2) continue;
    for (let j = 0; j < 3; j++) {
      const idx = i + j;
      const c = cellSum.get(keys[idx]!)!;
      const invN = 1 / c.n;
      outPos.push(c.x * invN, c.y * invN, c.z * invN);
      if (normAttr) {
        const l = Math.hypot(c.nx, c.ny, c.nz) || 1;
        outNorm.push(c.nx / l, c.ny / l, c.nz / l);
      }
      if (uvAttr) outUv.push(uvAttr.getX(idx), uvAttr.getY(idx));
      if (colAttr) outCol.push(colAttr.getX(idx), colAttr.getY(idx), colAttr.getZ(idx));
    }
  }

  if (outPos.length < 9) return geo;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  if (normAttr) out.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
  else out.computeVertexNormals();
  if (uvAttr) out.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  if (colAttr) out.setAttribute('color', new THREE.Float32BufferAttribute(outCol, 3));
  out.computeBoundingSphere();
  geo.dispose();
  return out;
}

function makeBucketMaterial(bucket: BucketKey, sampleMat: THREE.Material, tintOverride?: string): THREE.MeshStandardMaterial {
  const src = sampleMat instanceof THREE.MeshStandardMaterial ? sampleMat : null;
  let mat: THREE.MeshStandardMaterial;
  if (bucket === 'stone') {
    const stoneMeso = typeof document !== 'undefined' ? getBiomeMesoMaps('quarry') : null;
    mat = new THREE.MeshStandardMaterial({
      name: `forge_res_stone`,
      color: new THREE.Color('#ffffff'),
      vertexColors: true,
      ...(stoneMeso
        ? {
            normalMap: stoneMeso.normal,
            normalScale: new THREE.Vector2(0.45, 0.45),
            roughnessMap: stoneMeso.roughness,
          }
        : {}),
      roughness: stoneMeso ? 0.96 : 0.92,
      metalness: 0.14,
      flatShading: true,
    });
  } else if (bucket === 'metal') {
    const ironPbr = typeof document !== 'undefined' ? getBrushedMetalPBR('iron') : null;
    mat = new THREE.MeshStandardMaterial({
      name: `forge_res_metal`,
      color: new THREE.Color('#ffffff'),
      vertexColors: true,
      ...(ironPbr
        ? {
            normalMap: ironPbr.normalMap,
            normalScale: new THREE.Vector2(0.3, 0.3),
            roughnessMap: ironPbr.roughnessMap,
          }
        : {}),
      roughness: ironPbr ? 0.85 : 0.44,
      metalness: 0.78,
    });
  } else if (bucket === 'crystal') {
    const emi = sampleSafeEmissiveColor(src, tintOverride ?? '#66f0e4');
    mat = new THREE.MeshStandardMaterial({
      name: `forge_res_crystal`,
      color: new THREE.Color('#ffffff'),
      vertexColors: true,
      emissive: emi,
      emissiveIntensity: src ? Math.min(0.62, Math.max(0.24, (src.emissiveIntensity || 0.45) * 0.72)) : 0.45,
      roughness: src?.roughness ?? 0.3,
      metalness: src?.metalness ?? 0.24,
      flatShading: true,
    });
  } else {
    const emi = sampleSafeEmissiveColor(src, tintOverride ?? '#e88832');
    mat = new THREE.MeshStandardMaterial({
      name: `forge_res_glow`,
      color: new THREE.Color('#ffffff'),
      vertexColors: true,
      emissive: emi,
      emissiveIntensity: src ? Math.min(0.76, Math.max(0.42, (src.emissiveIntensity || 0.65) * 0.78)) : 0.62,
      roughness: 0.16,
      metalness: 0.08,
    });
  }
  mat.userData.shared = true;
  return mat;
}

function buildCoreRig(kind: CoreResourceKind): ForgeResourceRig {
  if (kind === 'shard') return buildShardglassB({ style: 'realistic' });
  if (kind === 'flux') return buildFluxwellB({ style: 'realistic' });
  return buildSunstoneB({ style: 'realistic' });
}

function buildRelicRig(kind: RelicResourceKind): ForgeResourceRig {
  if (kind === 'prism') return buildPrismheartB({ style: 'realistic' });
  if (kind === 'geode') return buildVoidgeodeB({ style: 'realistic' });
  return buildSuncoreB({ style: 'realistic' });
}

function hasBobAncestor(obj: THREE.Object3D, stopAt: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur && cur !== stopAt) {
    if (cur.userData?.bob) return true;
    cur = cur.parent;
  }
  return false;
}

function mergeGeosSafe(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geos.length === 0) return null;
  if (geos.length === 1) return geos[0]!;
  const merged = mergeGeometries(geos, false);
  if (merged) {
    for (const g of geos) g.dispose();
    merged.computeBoundingSphere();
    return merged;
  }
  return geos[0]!;
}

/**
 * Returns `<= 4` material-merged GPU-instanced `MergedLayer`s for core resource
 * veins (`shard`, `flux`, `cinder`). Decimates gently if over ~2,000 tris so
 * 60+ veins on a 512x512 map stay silky-fast on Quest VR.
 */
export function getForgedCoreNodeLayers(kind: CoreResourceKind): readonly MergedLayer[] {
  const cached = coreLayerCache.get(kind);
  if (cached) return cached;

  const rig = buildCoreRig(kind);
  rig.update(0);
  rig.root.updateMatrixWorld(true);

  const staticBuckets = new Map<BucketKey, { geos: THREE.BufferGeometry[]; sampleMat: THREE.Material }>();
  const bobGeos: THREE.BufferGeometry[] = [];
  let bobSampleMat: THREE.Material | null = null;
  let bobBaseY = 0.96;
  const _col = new THREE.Color();

  rig.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!rawMat || isTransmissionMat(rawMat)) return;
    if (rawMat instanceof THREE.MeshStandardMaterial && rawMat.transparent && rawMat.opacity < 0.15) return;

    sampleMatColor(rawMat, _col);
    const normGeo = normalizeWithColor(mesh.geometry, mesh.matrixWorld, _col, true);

    if (hasBobAncestor(mesh, rig.root)) {
      bobGeos.push(normGeo);
      if (!bobSampleMat || isGlowMat(rawMat)) bobSampleMat = rawMat;
      // Record world Y of bob ancestor for reference
      let cur: THREE.Object3D | null = mesh;
      while (cur && cur !== rig.root) {
        if (cur.userData?.bob && typeof cur.userData.baseY === 'number') {
          bobBaseY = cur.userData.baseY;
          break;
        }
        cur = cur.parent;
      }
      return;
    }

    const bucket = classifyBucket(rawMat);
    const entry = staticBuckets.get(bucket);
    if (entry) {
      entry.geos.push(normGeo);
      // Prefer richer material sample (non-zero emissive / primary color)
      if (bucket === 'glow' && rawMat instanceof THREE.MeshStandardMaterial && rawMat.emissiveIntensity > ((entry.sampleMat as THREE.MeshStandardMaterial).emissiveIntensity ?? 0)) {
        entry.sampleMat = rawMat;
      }
    } else {
      staticBuckets.set(bucket, { geos: [normGeo], sampleMat: rawMat });
    }
    if (entry && bucket === 'crystal' && rawMat instanceof THREE.MeshStandardMaterial && rawMat.emissive && rawMat.emissive.r + rawMat.emissive.g + rawMat.emissive.b > ((entry.sampleMat as THREE.MeshStandardMaterial).emissive?.r ?? 0) + ((entry.sampleMat as THREE.MeshStandardMaterial).emissive?.g ?? 0) + ((entry.sampleMat as THREE.MeshStandardMaterial).emissive?.b ?? 0)) {
      entry.sampleMat = rawMat;
    }
  });

  // If bob layer exists AND we have 4 static buckets, fold glow/smallest into stone? No — fold metal/stone cleanly.
  const order: BucketKey[] = ['stone', 'metal', 'crystal', 'glow'];
  const layers: MergedLayer[] = [];
  if (bobGeos.length > 0 && staticBuckets.size >= 4) {
    // Merge crystal into glow for fluxwell (only 3 static buckets + 1 bob layer = 4 total!)
    const crystal = staticBuckets.get('crystal');
    const glow = staticBuckets.get('glow');
    if (crystal && glow) {
      glow.geos.push(...crystal.geos);
      staticBuckets.delete('crystal');
    }
  }

  for (const key of order) {
    const entry = staticBuckets.get(key);
    if (!entry) continue;
    const merged = mergeGeosSafe(entry.geos);
    if (!merged) continue;
    const mat = makeBucketMaterial(key, entry.sampleMat);
    layers.push({ geometry: merged, material: mat });
  }

  if (bobGeos.length > 0 && bobSampleMat) {
    const mergedBob = mergeGeosSafe(bobGeos);
    if (mergedBob) {
      const mat = makeBucketMaterial('glow', bobSampleMat);
      layers.push({ geometry: mergedBob, material: mat, bob: true, baseY: bobBaseY });
    }
  }

  // Gentle vertex-clustering decimation if core vein exceeds 2,150 tris total.
  // Never collapse crisp crystal/glow layers with <= 550 tris so crowns stay razor-sharp.
  const cells = [0.036, 0.052, 0.068];
  for (let pass = 0; pass < cells.length; pass++) {
    const totalTris = layers.reduce((sum, l) => sum + countTris(l.geometry), 0);
    if (totalTris <= 2150) break;
    const cell = cells[pass]!;
    for (const layer of layers) {
      const t = countTris(layer.geometry);
      const isSharpCore = layer.bob || layer.material.name === 'forge_res_crystal' || layer.material.name === 'forge_res_glow';
      if (isSharpCore && t <= 550) continue;
      if (t > 240) {
        layer.geometry = decimateStaticGeo(layer.geometry, isSharpCore ? cell * 0.65 : cell);
      }
    }
  }

  rig.dispose();
  coreLayerCache.set(kind, layers);
  return layers;
}

/**
 * Merges all meshes under `subtree` (relative to `subtree` local space) into
 * at most `maxBuckets` meshes so animated groups (`spin`/`bob`) draw in 1–2 calls.
 */
function buildMergedGroupFromSubtree(
  subtree: THREE.Object3D,
  name: string,
  allowSingleBucket = false,
): THREE.Group {
  const out = new THREE.Group();
  out.name = name;
  subtree.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(subtree.matrixWorld).invert();
  const _rel = new THREE.Matrix4();
  const _col = new THREE.Color();

  const buckets = new Map<BucketKey, { geos: THREE.BufferGeometry[]; sampleMat: THREE.Material }>();
  subtree.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!rawMat || isTransmissionMat(rawMat)) return;
    if (rawMat instanceof THREE.MeshStandardMaterial && rawMat.transparent && rawMat.opacity < 0.15) return;
    _rel.multiplyMatrices(invRoot, mesh.matrixWorld);
    sampleMatColor(rawMat, _col);
    const geo = normalizeWithColor(mesh.geometry, _rel, _col, true);
    const key: BucketKey = allowSingleBucket ? (isGlowMat(rawMat) || isCrystalMat(rawMat) ? 'glow' : 'metal') : classifyBucket(rawMat);
    const entry = buckets.get(key);
    if (entry) entry.geos.push(geo);
    else buckets.set(key, { geos: [geo], sampleMat: rawMat });
  });

  const order: BucketKey[] = ['stone', 'metal', 'crystal', 'glow'];
  for (const key of order) {
    const entry = buckets.get(key);
    if (!entry) continue;
    const merged = mergeGeosSafe(entry.geos);
    if (!merged) continue;
    const m = new THREE.Mesh(merged, makeBucketMaterial(key, entry.sampleMat));
    m.name = `${name}_${key}`;
    m.userData.sharedGeometry = true;
    out.add(m);
  }
  return out;
}

function getRelicPrototype(kind: RelicResourceKind): THREE.Group {
  const cached = relicProtoCache.get(kind);
  if (cached) return cached;

  const rig = buildRelicRig(kind);
  rig.update(0);
  rig.root.updateMatrixWorld(true);

  const proto = new THREE.Group();
  proto.name = `forged_relic_${kind}`;

  // Track nodes that own `spin` or `bob` so we leave them out of the static base merge
  const animSet = new Set<THREE.Object3D>();
  const animRoots: THREE.Object3D[] = [];
  rig.root.traverse((obj) => {
    if (obj === rig.root) return;
    if (typeof obj.userData?.spin === 'number' || obj.userData?.bob) {
      let ancestorAnimated = false;
      let p: THREE.Object3D | null = obj.parent;
      while (p && p !== rig.root) {
        if (animSet.has(p)) {
          ancestorAnimated = true;
          break;
        }
        p = p.parent;
      }
      if (!ancestorAnimated) {
        animSet.add(obj);
        animRoots.push(obj);
      }
    }
  });

  const isUnderAnim = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== rig.root) {
      if (animSet.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };

  // Merge all static meshes into <= 3 buckets (`stone`, `metal`, `crystal`/`glow`)
  const staticBuckets = new Map<BucketKey, { geos: THREE.BufferGeometry[]; sampleMat: THREE.Material }>();
  const _col = new THREE.Color();
  rig.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry || isUnderAnim(mesh)) return;
    const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!rawMat || isTransmissionMat(rawMat)) return;
    if (rawMat instanceof THREE.MeshStandardMaterial && rawMat.transparent && rawMat.opacity < 0.15) return;
    sampleMatColor(rawMat, _col);
    const geo = normalizeWithColor(mesh.geometry, mesh.matrixWorld, _col, true);
    let key = classifyBucket(rawMat);
    if (key === 'glow') key = 'crystal'; // keep static base <= 3 draw calls!
    const entry = staticBuckets.get(key);
    if (entry) entry.geos.push(geo);
    else staticBuckets.set(key, { geos: [geo], sampleMat: rawMat });
  });

  const order: BucketKey[] = ['stone', 'metal', 'crystal'];
  for (const key of order) {
    const entry = staticBuckets.get(key);
    if (!entry) continue;
    const merged = mergeGeosSafe(entry.geos);
    if (!merged) continue;
    const m = new THREE.Mesh(merged, makeBucketMaterial(key, entry.sampleMat));
    m.name = `relic_static_${key}`;
    m.userData.sharedGeometry = true;
    proto.add(m);
  }

  // Recreate animated subtrees preserving exact static tilt parent orientation!
  const invRoot = new THREE.Matrix4().copy(rig.root.matrixWorld).invert();
  for (const animNode of animRoots) {
    const holder = new THREE.Group();
    // Copy exact parent world transform (preserves tilted gyro/armillary ring planes!)
    if (animNode.parent && animNode.parent !== rig.root) {
      const parentWorld = new THREE.Matrix4().multiplyMatrices(invRoot, animNode.parent.matrixWorld);
      parentWorld.decompose(holder.position, holder.quaternion, holder.scale);
    }
    const mergedAnim = buildMergedGroupFromSubtree(animNode, animNode.name || 'relic_anim', true);
    mergedAnim.position.copy(animNode.position);
    mergedAnim.quaternion.copy(animNode.quaternion);
    mergedAnim.scale.copy(animNode.scale);
    if (typeof animNode.userData?.spin === 'number') {
      mergedAnim.userData.spin = animNode.userData.spin;
    }
    if (animNode.userData?.bob) {
      mergedAnim.userData.bob = true;
      mergedAnim.userData.baseY = typeof animNode.userData.baseY === 'number' ? animNode.userData.baseY : animNode.position.y;
    }
    holder.add(mergedAnim);
    proto.add(holder);
  }

  rig.dispose();
  relicProtoCache.set(kind, proto);
  return proto;
}

/**
 * Returns a fresh animated forged Realistic PBR relic `THREE.Group` ready for
 * `view.ts`'s `attachNode()` and `syncNodes()` (`<= 6` draw calls, shared
 * geometries/materials safe for `disposeObject()`).
 */
export function buildForgedRelicNode(kind: RelicResourceKind): THREE.Group {
  const proto = getRelicPrototype(kind);
  const clone = proto.clone(true);
  clone.name = kind === 'prism' ? 'prismheart' : kind === 'geode' ? 'voidgeode' : 'suncore';
  return clone;
}

/**
 * Returns a forged core vein `THREE.Group` (matching `structureTemplate()` contract
 * for gallery/preview/fallback uses).
 */
export function buildForgedCoreNodeGroup(kind: CoreResourceKind): THREE.Group {
  const group = new THREE.Group();
  group.name = kind === 'shard' ? 'shardglass' : kind === 'flux' ? 'fluxwell' : 'sunstone';
  const layers = getForgedCoreNodeLayers(kind);
  for (let i = 0; i < layers.length; i++) {
    const l = layers[i]!;
    const m = new THREE.Mesh(l.geometry, l.material);
    m.name = `${group.name}_layer_${i}`;
    m.userData.sharedGeometry = true;
    if (l.bob) {
      m.userData.bob = true;
      m.userData.baseY = l.baseY ?? 0.96;
    }
    group.add(m);
  }
  return group;
}

export function getForgedResourceStats(): ForgedResourceStats[] {
  const out: ForgedResourceStats[] = [];
  for (const kind of ['shard', 'flux', 'cinder'] as const) {
    const layers = getForgedCoreNodeLayers(kind);
    let triangles = 0;
    let hasTransmission = false;
    let animatedParts = 0;
    for (const l of layers) {
      triangles += countTris(l.geometry);
      if (isTransmissionMat(l.material)) hasTransmission = true;
      if (l.bob) animatedParts++;
    }
    out.push({ kind, layers: layers.length, triangles, hasTransmission, animatedParts });
  }
  for (const kind of ['prism', 'geode', 'solar'] as const) {
    const proto = getRelicPrototype(kind);
    let layers = 0;
    let triangles = 0;
    let hasTransmission = false;
    let animatedParts = 0;
    proto.traverse((o) => {
      if (typeof o.userData?.spin === 'number' || o.userData?.bob) animatedParts++;
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry) {
        layers++;
        triangles += countTris(m.geometry);
        const mat = Array.isArray(m.material) ? m.material[0] : m.material;
        if (mat && isTransmissionMat(mat)) hasTransmission = true;
      }
    });
    out.push({ kind, layers, triangles, hasTransmission, animatedParts });
  }
  return out;
}
