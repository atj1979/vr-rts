/**
 * Multi-scale procedural PBR maps (Macro -> Meso -> Micro) and world-space
 * distance-adaptive micro-detail shader for "human-scale" clarity at Trench Zoom
 * and VR lean-in while staying within Quest 3 draw-call and VRAM budgets.
 *
 * Original procedural textures & GLSL only.
 */
import * as THREE from 'three';
import type { BiomeDetailMode, BiomeSurfaceFloorKind, BiomeTheme } from '../sim/defs.ts';

export type GroundStyle = BiomeTheme['groundStyle'];
export type MicroDetailMode = BiomeDetailMode | 'metal' | 'chitin' | 'ceramic';

export interface BiomeMesoMaps {
  albedo: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  height: THREE.CanvasTexture;
}

export interface SurfaceFloorMaps {
  albedo: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
}

const MESO_SIZE = 512;
const FLOOR_SIZE = 512;
const mesoCache = new Map<GroundStyle, BiomeMesoMaps>();
const floorCache = new Map<BiomeSurfaceFloorKind, SurfaceFloorMaps>();
const skyCache = new Map<string, THREE.CanvasTexture>();

const sharedTableScale = { value: 0.04 };

export function setDetailTableScale(scale: number): void {
  sharedTableScale.value = Math.max(0.005, scale);
}

/** Smooth deterministic periodic value noise in [0, 1] over an integer period `p`. */
function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function periodicNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = x - x0;
  const ty = y - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const ix0 = ((x0 % period) + period) % period;
  const iy0 = ((y0 % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  const iy1 = (iy0 + 1) % period;
  const n00 = hash2(ix0, iy0, seed);
  const n10 = hash2(ix1, iy0, seed);
  const n01 = hash2(ix0, iy1, seed);
  const n11 = hash2(ix1, iy1, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/** 4-octave periodic fBM for 512x512 meso heightfields with crisp close-up grain. */
function periodicFbm4(u: number, v: number, basePeriod: number, seed: number): number {
  return (
    periodicNoise(u, v, basePeriod, seed) * 0.5 +
    periodicNoise(u, v, basePeriod * 2, seed + 17) * 0.27 +
    periodicNoise(u, v, basePeriod * 4, seed + 53) * 0.14 +
    periodicNoise(u, v, basePeriod * 8, seed + 97) * 0.09
  );
}

/** Periodic ridged multifractal noise [0, 1] for strata, volcanic fissures, and fractured stone. */
function periodicRidged(u: number, v: number, basePeriod: number, seed: number): number {
  const r0 = 1 - Math.abs(periodicNoise(u, v, basePeriod, seed) * 2 - 1);
  const r1 = 1 - Math.abs(periodicNoise(u, v, basePeriod * 2, seed + 31) * 2 - 1);
  const r2 = 1 - Math.abs(periodicNoise(u, v, basePeriod * 4, seed + 71) * 2 - 1);
  return r0 * r0 * 0.55 + r1 * r1 * 0.3 + r2 * r2 * 0.15;
}

/** Periodic Scharr 3x3 normal map derivation (better rotational isotropy than Sobel). */
function bakeScharrNormals(height: Float32Array, size: number, strength: number, out: Uint8ClampedArray): void {
  // Normalize Scharr weights (sum = 16 each side -> divide by 8 for parity with Sobel magnitude)
  const scale = strength / 8;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const tl = height[ym * size + xm];
      const t = height[ym * size + x];
      const tr = height[ym * size + xp];
      const l = height[y * size + xm];
      const r = height[y * size + xp];
      const bl = height[yp * size + xm];
      const b = height[yp * size + x];
      const br = height[yp * size + xp];
      const dx = (3 * tr + 10 * r + 3 * br - (3 * tl + 10 * l + 3 * bl)) * scale;
      const dy = (3 * bl + 10 * b + 3 * br - (3 * tl + 10 * t + 3 * tr)) * scale;
      const dz = 1;
      const inv = 1 / Math.hypot(dx, dy, dz);
      const p = (y * size + x) * 4;
      out[p] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      out[p + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      out[p + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
      out[p + 3] = 255;
    }
  }
}

function configureRepeat(tex: THREE.CanvasTexture, repeat: number, isColor: boolean): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 4;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Generate & cache 512x512 tiled meso albedo + normal + roughness + height textures for a biome ground style. */
export function getBiomeMesoMaps(style: GroundStyle): BiomeMesoMaps {
  const existing = mesoCache.get(style);
  if (existing) return existing;

  const size = MESO_SIZE;
  const height = new Float32Array(size * size);
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const nCtx = normalCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d')!;
  const hImg = hCtx.createImageData(size, size);

  // Build heightfield + albedo + roughness per biome material archetype
  let seed = 101;
  if (style === 'flagstone') seed = 202;
  else if (style === 'magma') seed = 303;
  else if (style === 'glacier') seed = 404;
  else if (style === 'lagoon') seed = 505;
  else if (style === 'quarry') seed = 606;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const p = idx * 4;
      const n = periodicFbm4(u, v, 8, seed);
      const ridge = periodicRidged(u, v, 6, seed + 41);
      const fine = periodicNoise(u, v, 64, seed + 91);

      let h = 0.5;
      let ar = 238;
      let ag = 234;
      let ab = 226;
      let rough = 0.86;

      if (style === 'sandstone') {
        const windRipple = Math.sin((v * 14 + n * 1.65 + u * 2) * Math.PI * 2) * 0.5 + 0.5;
        const strata = Math.sin((v * 8 + n * 1.35) * Math.PI * 2) * 0.5 + 0.5;
        h = strata * 0.34 + windRipple * 0.22 + ridge * 0.16 + n * 0.18 + fine * 0.1;
        const pebble = fine > 0.86 ? 0.08 : 0;
        h = Math.min(1, h + pebble);
        const shade = 176 + Math.round(h * 62);
        ar = Math.min(255, shade);
        ag = Math.min(255, shade - 5);
        ab = Math.min(255, shade - 14);
        rough = 0.78 + (1 - h) * 0.18;
      } else if (style === 'flagstone') {
        const rows = 4;
        const row = Math.floor(v * rows);
        const cols = 4;
        const uu = (u + (row % 2) * 0.5 / cols) % 1;
        const fx = (uu * cols) % 1;
        const fy = (v * rows) % 1;
        const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
        const grout = edge < 0.048 ? Math.pow(edge / 0.048, 0.72) : 1;
        const bevel = edge < 0.11 ? (edge - 0.048) / 0.062 : 1;
        const tileVar = hash2(Math.floor(uu * cols), row, seed);
        const microCrack = ridge > 0.84 ? -0.14 : 0;
        h = Math.max(0, Math.min(1, grout * (0.58 + Math.max(0, bevel) * 0.08 + n * 0.16 + tileVar * 0.14 + fine * 0.06 + microCrack)));
        const shade = Math.round(168 + tileVar * 38 + n * 24) * (0.58 + 0.42 * grout);
        ar = Math.min(255, shade - 4);
        ag = Math.min(255, shade);
        ab = Math.min(255, shade + 10);
        rough = grout < 0.95 ? 0.94 : 0.44 + (1 - tileVar) * 0.28 + fine * 0.1;
      } else if (style === 'magma') {
        const crackA = Math.abs(periodicFbm4(u, v, 6, seed) - 0.5);
        const crackB = Math.abs(periodicNoise(u, v, 16, seed + 29) - 0.5);
        const fissure = Math.min(crackA, crackB * 1.2);
        const isCrack = fissure < 0.052;
        const crust = Math.min(1, fissure / 0.095);
        h = Math.max(0, Math.min(1, crust * (0.48 + ridge * 0.32 + fine * 0.2)));
        if (isCrack) {
          ar = 255;
          ag = 168;
          ab = 98;
          rough = 0.24;
        } else {
          const shade = 178 + Math.round(h * 56);
          ar = Math.min(255, shade + 8);
          ag = Math.min(255, shade - 4);
          ab = Math.min(255, shade - 10);
          rough = 0.76 + fine * 0.18 + (1 - ridge) * 0.06;
        }
      } else if (style === 'glacier') {
        const frac1 = Math.abs(Math.sin((u * 5 + v * 3 + n * 1.15) * Math.PI));
        const frac2 = Math.abs(Math.sin((u * 2 - v * 6 + ridge * 0.45) * Math.PI));
        const crack = Math.min(frac1, frac2);
        const seam = Math.min(1, crack / 0.1);
        h = Math.max(0, Math.min(1, 0.26 + seam * 0.44 + ridge * 0.18 + fine * 0.12));
        const shade = 188 + Math.round(seam * 34 + ridge * 14 + fine * 10);
        ar = Math.min(255, shade - 8);
        ag = Math.min(255, shade);
        ab = Math.min(255, shade + 8);
        rough = seam < 0.88 ? 0.14 + seam * 0.2 : 0.42 + n * 0.28 + fine * 0.06;
      } else if (style === 'lagoon') {
        const ripple = Math.sin((u * 7 + Math.sin(v * Math.PI * 2) * 0.5 + n * 0.9) * Math.PI * 2) * 0.5 + 0.5;
        const shell = fine > 0.9 ? 0.1 : 0;
        h = Math.max(0, Math.min(1, ripple * 0.46 + n * 0.26 + ridge * 0.12 + fine * 0.12 + shell));
        const shade = 176 + Math.round(h * 60);
        ar = Math.min(255, shade - 5);
        ag = Math.min(255, shade + 4);
        ab = Math.min(255, shade + 6);
        rough = 0.3 + (1 - ripple) * 0.38 + fine * 0.06;
      } else {
        // 'quarry' chiseled ashlar masonry blocks with stepped bevels and horizontal tool marks
        const rows = 5;
        const row = Math.floor(v * rows);
        const cols = 3;
        const uu = (u + (row % 2) * 0.5 / cols) % 1;
        const fx = (uu * cols) % 1;
        const fy = (v * rows) % 1;
        const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
        const bevel = edge < 0.055 ? Math.pow(edge / 0.055, 0.78) : 1;
        const chisel = Math.sin((u * 28 + v * 14 + fine * 0.4) * Math.PI * 2) * 0.075;
        const blockVar = hash2(Math.floor(uu * cols), row, seed);
        h = Math.max(0, Math.min(1, bevel * (0.54 + blockVar * 0.22 + ridge * 0.1 + n * 0.12 + chisel)));
        const shade = Math.round(176 + blockVar * 32 + fine * 16) * (0.6 + 0.4 * bevel);
        ar = Math.min(255, shade + 5);
        ag = Math.min(255, shade - 1);
        ab = Math.min(255, shade - 8);
        rough = bevel < 0.9 ? 0.92 : 0.68 + (1 - blockVar) * 0.22 + fine * 0.08;
      }

      // Soft tactical tile seam (crisper on engineered flagstone/quarry, gentle on organic biomes)
      const cellEdge = Math.min(u, 1 - u, v, 1 - v);
      const isEngineered = style === 'flagstone' || style === 'quarry';
      const gridAlpha = isEngineered ? 0.16 : 0.06;
      if (cellEdge < 0.01) {
        ar = Math.round(ar * (1 - gridAlpha));
        ag = Math.round(ag * (1 - gridAlpha));
        ab = Math.round(ab * (1 - gridAlpha));
        h *= isEngineered ? 0.88 : 0.96;
      }

      height[idx] = Math.max(0, Math.min(1, h));
      aImg.data[p] = ar;
      aImg.data[p + 1] = ag;
      aImg.data[p + 2] = ab;
      aImg.data[p + 3] = 255;

      const rv = Math.max(0, Math.min(255, Math.round(rough * 255)));
      rImg.data[p] = rv;
      rImg.data[p + 1] = rv;
      rImg.data[p + 2] = rv;
      rImg.data[p + 3] = 255;

      const hv = Math.max(0, Math.min(255, Math.round(height[idx] * 255)));
      hImg.data[p] = hv;
      hImg.data[p + 1] = hv;
      hImg.data[p + 2] = hv;
      hImg.data[p + 3] = 255;
    }
  }

  // 8-neighbor periodic curvature crevice AO pass baked into albedo RGB
  const aoStrength = style === 'magma' ? 1.8 : style === 'flagstone' || style === 'quarry' ? 1.55 : 1.25;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const idx = y * size + x;
      const h = height[idx];
      const avgN = (
        height[ym * size + xm] +
        height[ym * size + x] +
        height[ym * size + xp] +
        height[y * size + xm] +
        height[y * size + xp] +
        height[yp * size + xm] +
        height[yp * size + x] +
        height[yp * size + xp]
      ) * 0.125;
      const occ = Math.max(0.52, Math.min(1.0, 1 - Math.max(0, avgN - h) * aoStrength));
      const p = idx * 4;
      aImg.data[p] = Math.round(aImg.data[p] * occ);
      aImg.data[p + 1] = Math.round(aImg.data[p + 1] * occ);
      aImg.data[p + 2] = Math.round(aImg.data[p + 2] * occ);
    }
  }

  // Periodic Scharr normal derivation (sharper, more isotropic than Sobel)
  const strength = style === 'magma' ? 4.6 : style === 'flagstone' || style === 'quarry' ? 4.1 : 3.4;
  bakeScharrNormals(height, size, strength, nImg.data);

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  nCtx.putImageData(nImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);

  const maps: BiomeMesoMaps = {
    albedo: configureRepeat(new THREE.CanvasTexture(albedoCanvas), 8, true),
    normal: configureRepeat(new THREE.CanvasTexture(normalCanvas), 8, false),
    roughness: configureRepeat(new THREE.CanvasTexture(roughCanvas), 8, false),
    height: configureRepeat(new THREE.CanvasTexture(heightCanvas), 8, false),
  };
  mesoCache.set(style, maps);
  return maps;
}

/** 512x512 animated procedural liquid / magma / glacier albedo + normal maps for biome floor planes. */
export function getSurfaceFloorMaps(kind: BiomeSurfaceFloorKind): SurfaceFloorMaps {
  const cached = floorCache.get(kind);
  if (cached) return cached;
  const size = FLOOR_SIZE;
  const height = new Float32Array(size * size);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const nCtx = normalCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);

  const seed = kind === 'magma' ? 911 : kind === 'ice' ? 733 : 511;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const p = idx * 4;
      const n = periodicFbm4(u, v, 6, seed);
      const ridge = periodicRidged(u, v, 8, seed + 19);
      if (kind === 'magma') {
        const crack = Math.abs(n - 0.5) * 2;
        const glow = Math.pow(Math.max(0, 1 - crack * 2.15), 1.55);
        height[idx] = Math.max(0, Math.min(1, (1 - glow) * 0.65 + ridge * 0.35));
        img.data[p] = Math.round(52 + glow * 203);
        img.data[p + 1] = Math.round(20 + Math.pow(glow, 1.32) * 172);
        img.data[p + 2] = Math.round(12 + Math.pow(glow, 2.2) * 86);
        img.data[p + 3] = 248;
      } else if (kind === 'ice') {
        const f = Math.abs(Math.sin((u * 5 - v * 3 + n * 1.15) * Math.PI));
        const streak = f < 0.09 ? 1 - f / 0.09 : 0;
        height[idx] = Math.max(0, Math.min(1, 0.38 + ridge * 0.32 + n * 0.18 - streak * 0.25));
        img.data[p] = Math.round(118 + n * 52 + streak * 84);
        img.data[p + 1] = Math.round(192 + n * 44 + streak * 60);
        img.data[p + 2] = Math.round(234 + n * 21);
        img.data[p + 3] = Math.round(188 + streak * 45);
      } else {
        const wave = Math.sin((u * 6 + v * 2 + n * 1.65) * Math.PI * 2) * 0.5 + 0.5;
        const caust = Math.pow(wave, 3);
        height[idx] = Math.max(0, Math.min(1, wave * 0.55 + n * 0.3 + ridge * 0.15));
        img.data[p] = Math.round(56 + caust * 114 + n * 28);
        img.data[p + 1] = Math.round(176 + caust * 68 + n * 24);
        img.data[p + 2] = Math.round(196 + caust * 52 + n * 22);
        img.data[p + 3] = Math.round(130 + caust * 48);
      }
    }
  }
  bakeScharrNormals(height, size, kind === 'magma' ? 3.2 : kind === 'ice' ? 2.4 : 2.1, nImg.data);
  ctx.putImageData(img, 0, 0);
  nCtx.putImageData(nImg, 0, 0);
  const maps: SurfaceFloorMaps = {
    albedo: configureRepeat(new THREE.CanvasTexture(canvas), 4, true),
    normal: configureRepeat(new THREE.CanvasTexture(normalCanvas), 4, false),
  };
  floorCache.set(kind, maps);
  return maps;
}

/** Animated procedural liquid / magma / glacier surface texture for biome floor planes. */
export function getSurfaceFloorTexture(kind: BiomeSurfaceFloorKind): THREE.CanvasTexture {
  return getSurfaceFloorMaps(kind).albedo;
}

/** Procedural orbital sky dome texture per biome (stars, gradient, horizon glow / aurora / nebula). */
export function getBiomeSkyTexture(theme: BiomeTheme): THREE.CanvasTexture {
  const key = theme.id;
  const cached = skyCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, theme.skyTop);
  grad.addColorStop(0.47, theme.skyHorizon);
  grad.addColorStop(0.62, theme.skyHorizon);
  grad.addColorStop(1, theme.skyBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle biome signature atmospheric band
  if (theme.id === 'frost-rift') {
    for (let b = 0; b < 3; b++) {
      ctx.save();
      ctx.globalAlpha = 0.24 - b * 0.05;
      ctx.strokeStyle = b === 0 ? '#5ef5cf' : b === 1 ? '#57d4ff' : '#96a8ff';
      ctx.lineWidth = 14 - b * 3;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const y = 74 + b * 12 + Math.sin(x * 0.018 + b * 1.9) * 14 + Math.cos(x * 0.04) * 5;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }
  } else if (theme.id === 'sun-basin') {
    const glow = ctx.createRadialGradient(w * 0.5, h * 0.55, 8, w * 0.5, h * 0.55, w * 0.42);
    glow.addColorStop(0, 'rgba(255, 130, 50, 0.38)');
    glow.addColorStop(0.5, 'rgba(210, 62, 24, 0.16)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  } else if (theme.id === 'twin-spires') {
    const neb = ctx.createRadialGradient(w * 0.32, h * 0.36, 12, w * 0.32, h * 0.36, w * 0.32);
    neb.addColorStop(0, 'rgba(155, 108, 255, 0.26)');
    neb.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, w, h);
  } else if (theme.id === 'mirror-atoll') {
    const sunHalo = ctx.createRadialGradient(w * 0.65, h * 0.36, 6, w * 0.65, h * 0.36, w * 0.28);
    sunHalo.addColorStop(0, 'rgba(255, 250, 224, 0.34)');
    sunHalo.addColorStop(0.5, 'rgba(104, 225, 232, 0.15)');
    sunHalo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sunHalo;
    ctx.fillRect(0, 0, w, h);
  } else {
    // Distant orbital sun-dust band
    const band = ctx.createRadialGradient(w * 0.58, h * 0.42, 8, w * 0.58, h * 0.42, w * 0.35);
    band.addColorStop(0, 'rgba(244, 210, 152, 0.24)');
    band.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = band;
    ctx.fillRect(0, 0, w, h);
  }

  // Subtle lower-hemisphere orbital abyss glow & distant mist bands (visible from overview camera looking down)
  const abyssGrad = ctx.createLinearGradient(0, h * 0.56, 0, h);
  if (theme.id === 'frost-rift') {
    abyssGrad.addColorStop(0, 'rgba(60, 175, 225, 0.22)');
    abyssGrad.addColorStop(0.5, 'rgba(20, 68, 108, 0.14)');
    abyssGrad.addColorStop(1, 'rgba(8, 24, 42, 0.05)');
  } else if (theme.id === 'sun-basin') {
    abyssGrad.addColorStop(0, 'rgba(255, 110, 42, 0.24)');
    abyssGrad.addColorStop(0.5, 'rgba(120, 32, 16, 0.16)');
    abyssGrad.addColorStop(1, 'rgba(28, 10, 8, 0.05)');
  } else if (theme.id === 'twin-spires') {
    abyssGrad.addColorStop(0, 'rgba(130, 96, 225, 0.2)');
    abyssGrad.addColorStop(0.5, 'rgba(42, 32, 86, 0.14)');
    abyssGrad.addColorStop(1, 'rgba(14, 12, 28, 0.04)');
  } else if (theme.id === 'mirror-atoll') {
    abyssGrad.addColorStop(0, 'rgba(72, 212, 224, 0.24)');
    abyssGrad.addColorStop(0.5, 'rgba(24, 92, 112, 0.14)');
    abyssGrad.addColorStop(1, 'rgba(10, 32, 44, 0.04)');
  } else {
    abyssGrad.addColorStop(0, 'rgba(218, 178, 122, 0.18)');
    abyssGrad.addColorStop(0.5, 'rgba(68, 56, 48, 0.12)');
    abyssGrad.addColorStop(1, 'rgba(16, 18, 26, 0.04)');
  }
  ctx.fillStyle = abyssGrad;
  ctx.fillRect(0, h * 0.56, w, h * 0.44);
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.globalAlpha = 0.11;
    ctx.fillStyle = theme.propAccent;
    ctx.beginPath();
    ctx.ellipse((w * (0.18 + i * 0.22)), h * (0.68 + (i % 2) * 0.1), w * 0.22, 10 + (i % 2) * 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Crisp upper-hemisphere starfield
  let s = 4242 + theme.id.length * 131;
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const starCount = theme.id === 'mirror-atoll' ? 120 : 210;
  for (let i = 0; i < starCount; i++) {
    const sx = rnd() * w;
    const sy = Math.pow(rnd(), 1.25) * (h * 0.52);
    const r = rnd() > 0.9 ? 1.5 : 0.85;
    ctx.fillStyle = `rgba(235, 245, 255, ${0.3 + rnd() * 0.65})`;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  skyCache.set(key, tex);
  return tex;
}

const MODE_PARAMS: Record<MicroDetailMode, { freq: number; stretchY: number; grain: number; rough: number; bump: number; magma: number }> = {
  sand: { freq: 5.5, stretchY: 2.2, grain: 0.11, rough: 0.12, bump: 0.055, magma: 0 },
  rock: { freq: 4.8, stretchY: 1.0, grain: 0.13, rough: 0.16, bump: 0.075, magma: 0 },
  magma: { freq: 4.2, stretchY: 1.0, grain: 0.14, rough: 0.2, bump: 0.085, magma: 1 },
  ice: { freq: 6.2, stretchY: 1.4, grain: 0.09, rough: 0.26, bump: 0.06, magma: 0 },
  lagoon: { freq: 5.0, stretchY: 1.6, grain: 0.09, rough: 0.2, bump: 0.05, magma: 0 },
  quarry: { freq: 5.2, stretchY: 2.4, grain: 0.12, rough: 0.14, bump: 0.07, magma: 0 },
  metal: { freq: 7.5, stretchY: 3.4, grain: 0.08, rough: 0.22, bump: 0.04, magma: 0 },
  chitin: { freq: 6.4, stretchY: 1.8, grain: 0.14, rough: 0.18, bump: 0.065, magma: 0 },
  ceramic: { freq: 6.0, stretchY: 1.2, grain: 0.07, rough: 0.14, bump: 0.038, magma: 0 },
};

/**
 * Injects scale-invariant world-space micro-detail (and optional 2-tap height-map parallax
 * relief) into a MeshStandardMaterial. Fades cleanly to 0 at tabletop overview so there is
 * zero shimmer/moiré, and fades in to full tactile clarity when zoomed in, in Trench Zoom,
 * or leaning close in Quest VR.
 */
export function attachMicroDetail(
  material: THREE.MeshStandardMaterial,
  mode: MicroDetailMode,
  heightMap?: THREE.Texture,
  parallaxScale = 0.022,
): THREE.MeshStandardMaterial {
  const params = MODE_PARAMS[mode];
  const pomTag = heightMap ? 'pom' : 'std';
  const cacheTag = `${mode}-${pomTag}`;
  if (material.userData._microTag === cacheTag) return material;
  material.userData._microTag = cacheTag;
  material.userData._microMode = mode;
  material.customProgramCacheKey = () => `sf-micro-${mode}-${pomTag}-v3`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTableScale = sharedTableScale;
    shader.uniforms.uDetailFreq = { value: params.freq };
    shader.uniforms.uDetailStretchY = { value: params.stretchY };
    shader.uniforms.uDetailGrain = { value: params.grain };
    shader.uniforms.uDetailRough = { value: params.rough };
    shader.uniforms.uDetailBump = { value: params.bump };
    shader.uniforms.uDetailMagma = { value: params.magma };
    if (heightMap) {
      shader.uniforms.uHeightMap = { value: heightMap };
      shader.uniforms.uParallaxScale = { value: parallaxScale };
    }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vDetailWorldPos;
varying vec3 vDetailLocalPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 detailLocal = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  detailLocal = instanceMatrix * detailLocal;
#endif
vDetailLocalPos = detailLocal.xyz;
vDetailWorldPos = (modelMatrix * detailLocal).xyz;`,
      );

    const heightUniforms = heightMap
      ? `uniform sampler2D uHeightMap;
uniform float uParallaxScale;`
      : '';

    const parallaxSetup = heightMap
      ? `float sfMapDist = length(cameraPosition - vDetailWorldPos) / max(0.005, uTableScale);
float sfMicroFade = 1.0 - smoothstep(5.5, 20.0, sfMapDist);
vec2 sfUvOffset = vec2(0.0);
float sfH0 = 0.5;
#ifdef USE_MAP
{
  vec3 sfDp1 = dFdx(vViewPosition);
  vec3 sfDp2 = dFdy(vViewPosition);
  vec2 sfDuv1 = dFdx(vMapUv);
  vec2 sfDuv2 = dFdy(vMapUv);
  vec3 sfN = cross(sfDp1, sfDp2);
  float sfNLen = length(sfN);
  float sfDetUv = sfDuv1.x * sfDuv2.y - sfDuv1.y * sfDuv2.x;
  vec2 sfViewT = vec2(0.0);
  if (sfNLen > 1e-6 && abs(sfDetUv) > 1e-6) {
    sfN /= sfNLen;
    if (!gl_FrontFacing) sfN = -sfN;
    vec3 sfT = normalize((sfDp1 * sfDuv2.y - sfDp2 * sfDuv1.y) / sfDetUv);
    vec3 sfB = normalize((sfDp2 * sfDuv1.x - sfDp1 * sfDuv2.x) / sfDetUv);
    vec3 sfV = normalize(vViewPosition);
    float sfNv = max(0.28, abs(dot(sfN, sfV)));
    sfViewT = clamp(vec2(dot(sfV, sfT), dot(sfV, sfB)) / sfNv, vec2(-2.0), vec2(2.0));
  }
  float sfHInit = texture2D(uHeightMap, vMapUv).r;
  vec2 sfStep1 = clamp(sfViewT * (sfHInit - 0.5) * uParallaxScale * sfMicroFade, vec2(-0.04), vec2(0.04));
  float sfHRef = texture2D(uHeightMap, vMapUv + sfStep1).r;
  sfH0 = mix(sfHInit, sfHRef, 0.65);
  sfUvOffset = clamp(sfViewT * (sfH0 - 0.5) * uParallaxScale * sfMicroFade, vec2(-0.04), vec2(0.04));
}
#endif
`
      : `float sfMapDist = length(cameraPosition - vDetailWorldPos) / max(0.005, uTableScale);
float sfMicroFade = 1.0 - smoothstep(5.5, 20.0, sfMapDist);
vec2 sfUvOffset = vec2(0.0);
float sfH0 = 0.5;
`;

    let frag = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTableScale;
uniform float uDetailFreq;
uniform float uDetailStretchY;
uniform float uDetailGrain;
uniform float uDetailRough;
uniform float uDetailBump;
uniform float uDetailMagma;
${heightUniforms}
varying vec3 vDetailWorldPos;
varying vec3 vDetailLocalPos;

float sfHash3(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float sfNoise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(sfHash3(i + vec3(0,0,0)), sfHash3(i + vec3(1,0,0)), f.x),
        mix(sfHash3(i + vec3(0,1,0)), sfHash3(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(sfHash3(i + vec3(0,0,1)), sfHash3(i + vec3(1,0,1)), f.x),
        mix(sfHash3(i + vec3(0,1,1)), sfHash3(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}

float sfDetail(vec3 p) {
  float a = sfNoise3(p);
  float b = sfNoise3(p * 2.31 + 11.7);
  return a * 0.62 + b * 0.38;
}`,
      )
      .replace(
        '#include <map_fragment>',
        heightMap
          ? `${parallaxSetup}
${THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'texture2D( map, vMapUv + sfUvOffset )')}`
          : `${parallaxSetup}
#include <map_fragment>`,
      );

    const ridgeBoost = heightMap
      ? `diffuseColor.rgb *= mix(1.0, mix(0.88, 1.08, sfH0), 0.35 * sfMicroFade);`
      : '';

    const roughChunk = heightMap
      ? THREE.ShaderChunk.roughnessmap_fragment.replace('texture2D( roughnessMap, vRoughnessMapUv )', 'texture2D( roughnessMap, vRoughnessMapUv + sfUvOffset )')
      : '#include <roughnessmap_fragment>';

    const normalChunk = heightMap
      ? THREE.ShaderChunk.normal_fragment_maps.replaceAll('texture2D( normalMap, vNormalMapUv )', 'texture2D( normalMap, vNormalMapUv + sfUvOffset )')
      : '#include <normal_fragment_maps>';

    frag = frag
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float sfMicroVal = sfDetail(vec3(vDetailLocalPos.x, vDetailLocalPos.y * uDetailStretchY, vDetailLocalPos.z) * uDetailFreq);
diffuseColor.rgb *= 1.0 + (sfMicroVal - 0.5) * uDetailGrain * sfMicroFade;
${ridgeBoost}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `${roughChunk}
roughnessFactor = clamp(roughnessFactor + (sfMicroVal - 0.5) * uDetailRough * sfMicroFade, 0.06, 0.98);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `${normalChunk}
{
  float sfH = (sfMicroVal - 0.5) * uDetailBump * sfMicroFade;
  vec3 sfDpx = dFdx(vViewPosition);
  vec3 sfDpy = dFdy(vViewPosition);
  float sfDhx = dFdx(sfH);
  float sfDhy = dFdy(sfH);
  if (sfMicroFade > 0.001) {
    vec3 sfR1 = cross(sfDpy, normal);
    vec3 sfR2 = cross(normal, sfDpx);
    float sfDet = dot(sfDpx, sfR1);
    if (abs(sfDet) > 1e-6) {
      vec3 sfGrad = sign(sfDet) * (sfDhx * sfR1 + sfDhy * sfR2);
      normal = normalize(abs(sfDet) * normal - clamp(sfGrad, -0.35, 0.35));
    }
  }
}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (uDetailMagma > 0.5 && sfMicroFade > 0.01) {
  float sfCrack = 1.0 - smoothstep(0.14, 0.32, sfMicroVal);
  totalEmissiveRadiance += vec3(0.95, 0.28, 0.05) * sfCrack * 0.24 * sfMicroFade;
}`,
      );

    shader.fragmentShader = frag;
  };
  material.needsUpdate = true;
  return material;
}

export function disposeDetailMaps(): void {
  for (const m of mesoCache.values()) {
    m.albedo.dispose();
    m.normal.dispose();
    m.roughness.dispose();
    m.height.dispose();
  }
  mesoCache.clear();
  for (const f of floorCache.values()) {
    f.albedo.dispose();
    f.normal.dispose();
  }
  floorCache.clear();
  for (const t of skyCache.values()) t.dispose();
  skyCache.clear();
}
