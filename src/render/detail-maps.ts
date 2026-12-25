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
}

const MESO_SIZE = 256;
const mesoCache = new Map<GroundStyle, BiomeMesoMaps>();
const floorCache = new Map<BiomeSurfaceFloorKind, THREE.CanvasTexture>();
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

function periodicFbm(u: number, v: number, basePeriod: number, seed: number): number {
  return (
    periodicNoise(u, v, basePeriod, seed) * 0.55 +
    periodicNoise(u, v, basePeriod * 2, seed + 17) * 0.3 +
    periodicNoise(u, v, basePeriod * 4, seed + 53) * 0.15
  );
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

/** Generate & cache tiled meso albedo + normal + roughness textures for a biome ground style. */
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
      const n = periodicFbm(u, v, 8, seed);
      const fine = periodicNoise(u, v, 32, seed + 91);

      let h = 0.5;
      let ar = 238;
      let ag = 234;
      let ab = 226;
      let rough = 0.86;

      if (style === 'sandstone') {
        const strata = Math.sin((v * 10 + n * 1.45) * Math.PI * 2) * 0.5 + 0.5;
        h = strata * 0.45 + n * 0.35 + fine * 0.2;
        const shade = 214 + Math.round(h * 38);
        ar = shade;
        ag = shade - 4;
        ab = shade - 12;
        rough = 0.82 + (1 - h) * 0.14;
      } else if (style === 'flagstone') {
        const rows = 4;
        const row = Math.floor(v * rows);
        const cols = 4;
        const uu = (u + (row % 2) * 0.5 / cols) % 1;
        const fx = (uu * cols) % 1;
        const fy = (v * rows) % 1;
        const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
        const grout = edge < 0.045 ? edge / 0.045 : 1;
        const tileVar = hash2(Math.floor(uu * cols), row, seed);
        h = grout * (0.62 + n * 0.22 + tileVar * 0.16);
        const shade = Math.round(196 + tileVar * 32 + n * 18) * (0.68 + 0.32 * grout);
        ar = Math.min(255, shade - 4);
        ag = Math.min(255, shade);
        ab = Math.min(255, shade + 8);
        rough = grout < 1 ? 0.92 : 0.48 + (1 - tileVar) * 0.28 + fine * 0.08;
      } else if (style === 'magma') {
        const crackA = Math.abs(periodicFbm(u, v, 6, seed) - 0.5);
        const crackB = Math.abs(periodicNoise(u, v, 12, seed + 29) - 0.5);
        const fissure = Math.min(crackA, crackB * 1.25);
        const isCrack = fissure < 0.055;
        const crust = Math.min(1, fissure / 0.09);
        h = crust * (0.55 + fine * 0.45);
        if (isCrack) {
          ar = 255;
          ag = 175;
          ab = 110;
          rough = 0.28;
        } else {
          const shade = 190 + Math.round(h * 46);
          ar = shade + 6;
          ag = shade - 4;
          ab = shade - 10;
          rough = 0.78 + fine * 0.18;
        }
      } else if (style === 'glacier') {
        const frac1 = Math.abs(Math.sin((u * 5 + v * 3 + n * 1.1) * Math.PI));
        const frac2 = Math.abs(Math.sin((u * 2 - v * 6 + fine * 0.6) * Math.PI));
        const crack = Math.min(frac1, frac2);
        const seam = Math.min(1, crack / 0.11);
        h = 0.35 + seam * 0.45 + n * 0.2;
        const shade = 216 + Math.round(seam * 26 + fine * 14);
        ar = Math.min(255, shade - 6);
        ag = Math.min(255, shade);
        ab = Math.min(255, shade + 6);
        rough = seam < 0.9 ? 0.16 + seam * 0.22 : 0.46 + n * 0.28;
      } else if (style === 'lagoon') {
        const ripple = Math.sin((u * 6 + Math.sin(v * Math.PI * 2) * 0.45 + n * 0.8) * Math.PI * 2) * 0.5 + 0.5;
        h = ripple * 0.52 + n * 0.3 + fine * 0.18;
        const shade = 212 + Math.round(h * 38);
        ar = Math.min(255, shade - 4);
        ag = Math.min(255, shade + 3);
        ab = Math.min(255, shade + 5);
        rough = 0.34 + (1 - ripple) * 0.36;
      } else {
        // 'quarry' chiseled ashlar masonry blocks with horizontal tool marks
        const rows = 5;
        const row = Math.floor(v * rows);
        const cols = 3;
        const uu = (u + (row % 2) * 0.5 / cols) % 1;
        const fx = (uu * cols) % 1;
        const fy = (v * rows) % 1;
        const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
        const bevel = edge < 0.05 ? edge / 0.05 : 1;
        const chisel = Math.sin((u * 24 + v * 12) * Math.PI * 2) * 0.08;
        const blockVar = hash2(Math.floor(uu * cols), row, seed);
        h = bevel * (0.58 + blockVar * 0.24 + n * 0.16 + chisel);
        const shade = Math.round(206 + blockVar * 26 + fine * 14) * (0.7 + 0.3 * bevel);
        ar = Math.min(255, shade + 4);
        ag = Math.min(255, shade - 1);
        ab = Math.min(255, shade - 8);
        rough = 0.72 + (1 - blockVar) * 0.2;
      }

      // Soft tactical tile seam (crisper on engineered flagstone/quarry, gentle on organic biomes)
      const cellEdge = Math.min(u, 1 - u, v, 1 - v);
      const isEngineered = style === 'flagstone' || style === 'quarry';
      const gridAlpha = isEngineered ? 0.16 : 0.06;
      const onGrid = cellEdge < 0.012;
      if (onGrid) {
        ar = Math.round(ar * (1 - gridAlpha));
        ag = Math.round(ag * (1 - gridAlpha));
        ab = Math.round(ab * (1 - gridAlpha));
      }

      height[idx] = h;
      aImg.data[p] = ar;
      aImg.data[p + 1] = ag;
      aImg.data[p + 2] = ab;
      aImg.data[p + 3] = 255;

      const rv = Math.max(0, Math.min(255, Math.round(rough * 255)));
      rImg.data[p] = rv;
      rImg.data[p + 1] = rv;
      rImg.data[p + 2] = rv;
      rImg.data[p + 3] = 255;
    }
  }

  // Sobel normal derivation (periodic wrapping so tiles have zero visible borders)
  const strength = style === 'flagstone' || style === 'quarry' ? 2.4 : style === 'magma' ? 2.8 : 1.9;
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
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1;
      const inv = 1 / Math.hypot(dx, dy, dz);
      const p = (y * size + x) * 4;
      nImg.data[p] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      nImg.data[p + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      nImg.data[p + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
      nImg.data[p + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  nCtx.putImageData(nImg, 0, 0);

  const maps: BiomeMesoMaps = {
    albedo: configureRepeat(new THREE.CanvasTexture(albedoCanvas), 8, true),
    normal: configureRepeat(new THREE.CanvasTexture(normalCanvas), 8, false),
    roughness: configureRepeat(new THREE.CanvasTexture(roughCanvas), 8, false),
  };
  mesoCache.set(style, maps);
  return maps;
}

/** Animated procedural liquid / magma / glacier surface texture for biome floor planes. */
export function getSurfaceFloorTexture(kind: BiomeSurfaceFloorKind): THREE.CanvasTexture {
  const cached = floorCache.get(kind);
  if (cached) return cached;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const p = (y * size + x) * 4;
      const n = periodicFbm(u, v, 6, kind === 'magma' ? 911 : kind === 'ice' ? 733 : 511);
      if (kind === 'magma') {
        const crack = Math.abs(n - 0.5) * 2;
        const glow = Math.pow(Math.max(0, 1 - crack * 2.2), 1.6);
        img.data[p] = Math.round(58 + glow * 197);
        img.data[p + 1] = Math.round(24 + Math.pow(glow, 1.35) * 168);
        img.data[p + 2] = Math.round(14 + Math.pow(glow, 2.2) * 84);
        img.data[p + 3] = 248;
      } else if (kind === 'ice') {
        const f = Math.abs(Math.sin((u * 5 - v * 3 + n * 1.1) * Math.PI));
        const streak = f < 0.09 ? 1 - f / 0.09 : 0;
        img.data[p] = Math.round(122 + n * 48 + streak * 82);
        img.data[p + 1] = Math.round(196 + n * 40 + streak * 58);
        img.data[p + 2] = Math.round(234 + n * 21);
        img.data[p + 3] = Math.round(188 + streak * 45);
      } else {
        const caust = Math.pow(Math.sin((u * 6 + v * 2 + n * 1.6) * Math.PI * 2) * 0.5 + 0.5, 3);
        img.data[p] = Math.round(58 + caust * 110 + n * 28);
        img.data[p + 1] = Math.round(176 + caust * 68 + n * 24);
        img.data[p + 2] = Math.round(196 + caust * 52 + n * 22);
        img.data[p + 3] = Math.round(128 + caust * 48);
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = configureRepeat(new THREE.CanvasTexture(canvas), 4, true);
  floorCache.set(kind, tex);
  return tex;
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
 * Injects scale-invariant, zero-texture-tap world-space micro-detail into a MeshStandardMaterial.
 * Fades cleanly to 0 at tabletop overview so there is zero shimmer/moiré, and fades in to full
 * tactile clarity when zoomed in, in Trench Zoom, or leaning close in Quest VR.
 */
export function attachMicroDetail(material: THREE.MeshStandardMaterial, mode: MicroDetailMode): THREE.MeshStandardMaterial {
  const params = MODE_PARAMS[mode];
  if (material.userData._microMode === mode) return material;
  material.userData._microMode = mode;
  material.customProgramCacheKey = () => `sf-micro-${mode}-v1`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTableScale = sharedTableScale;
    shader.uniforms.uDetailFreq = { value: params.freq };
    shader.uniforms.uDetailStretchY = { value: params.stretchY };
    shader.uniforms.uDetailGrain = { value: params.grain };
    shader.uniforms.uDetailRough = { value: params.rough };
    shader.uniforms.uDetailBump = { value: params.bump };
    shader.uniforms.uDetailMagma = { value: params.magma };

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

    shader.fragmentShader = shader.fragmentShader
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
        '#include <color_fragment>',
        `#include <color_fragment>
float sfMapDist = length(cameraPosition - vDetailWorldPos) / max(0.005, uTableScale);
float sfMicroFade = smoothstep(20.0, 5.5, sfMapDist);
float sfMicroVal = sfMicroFade > 0.01 ? sfDetail(vec3(vDetailLocalPos.x, vDetailLocalPos.y * uDetailStretchY, vDetailLocalPos.z) * uDetailFreq) : 0.5;
diffuseColor.rgb *= 1.0 + (sfMicroVal - 0.5) * uDetailGrain * sfMicroFade;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor + (sfMicroVal - 0.5) * uDetailRough * sfMicroFade, 0.06, 0.98);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
if (sfMicroFade > 0.01) {
  float sfH = sfMicroVal * uDetailBump * sfMicroFade;
  vec3 sfDpx = dFdx(vViewPosition);
  vec3 sfDpy = dFdy(vViewPosition);
  vec3 sfR1 = cross(sfDpy, normal);
  vec3 sfR2 = cross(normal, sfDpx);
  float sfDet = dot(sfDpx, sfR1);
  if (abs(sfDet) > 1e-6) {
    vec3 sfGrad = sign(sfDet) * (dFdx(sfH) * sfR1 + dFdy(sfH) * sfR2);
    normal = normalize(abs(sfDet) * normal - clamp(sfGrad, -0.35, 0.35));
  }
}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (uDetailMagma > 0.5 && sfMicroFade > 0.01) {
  float sfCrack = smoothstep(0.32, 0.14, sfMicroVal);
  totalEmissiveRadiance += vec3(0.95, 0.28, 0.05) * sfCrack * 0.24 * sfMicroFade;
}`,
      );
  };
  material.needsUpdate = true;
  return material;
}

export function disposeDetailMaps(): void {
  for (const m of mesoCache.values()) {
    m.albedo.dispose();
    m.normal.dispose();
    m.roughness.dispose();
  }
  mesoCache.clear();
  for (const t of floorCache.values()) t.dispose();
  floorCache.clear();
  for (const t of skyCache.values()) t.dispose();
  skyCache.clear();
}
