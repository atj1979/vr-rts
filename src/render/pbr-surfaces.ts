/**
 * Shared Node-safe procedural PBR surface library for Shattered Frontier.
 * Brings buildings, terrain landmarks, vegetation, resource nodes, relics,
 * and close-up workshop/field drill props up to parity with the forged
 * B-type Realistic PBR units — with ZERO extra draw calls.
 *
 * Conventions:
 * - Returns `null` when `typeof document === 'undefined'` (safe in pure Node tests).
 * - All maps are cached by string key.
 * - Periodic 3x3 Scharr heightfield -> tangent-space normal maps tile seamlessly.
 * - `map` uses `SRGBColorSpace`; `normalMap`, `roughnessMap`, `metalnessMap` use `NoColorSpace`.
 */
import * as THREE from 'three';

export interface SurfacePbrSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap?: THREE.CanvasTexture;
}

const cache = new Map<string, SurfacePbrSet>();

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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
    periodicNoise(u, v, basePeriod, seed) * 0.52 +
    periodicNoise(u, v, basePeriod * 2, seed + 19) * 0.28 +
    periodicNoise(u, v, basePeriod * 4, seed + 59) * 0.13 +
    periodicNoise(u, v, basePeriod * 8, seed + 101) * 0.07
  );
}

function makeCanvas(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function finishTex(canvas: HTMLCanvasElement, isSRGB: boolean, repeat = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (repeat !== 1) tex.repeat.set(repeat, repeat);
  tex.anisotropy = 4;
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function bakeScharrNormalCanvas(height: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const out = img.data;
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
      const inv = 1 / Math.hypot(dx, dy, 1);
      const p = (y * size + x) * 4;
      out[p] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      out[p + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      out[p + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      out[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function parseHexRgb(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  const s = { r: 0, g: 0, b: 0 };
  c.getRGB(s, THREE.SRGBColorSpace);
  return [s.r * 255, s.g * 255, s.b * 255];
}

/**
 * Weathered industrial armor plates (512×512) matching forged B-type units:
 * recessed panel seams, chamfered bevels, hex bolt heads, edge-wear steel
 * highlights, directional brush grain, crevice grime, and structural vent trim.
 */
export function getIndustrialHullPBR(baseHex = '#6c747e', accentHex = '#9e7d47'): SurfacePbrSet | null {
  if (typeof document === 'undefined') return null;
  const key = `hull|${baseHex}|${accentHex}`;
  const existing = cache.get(key);
  if (existing) return existing;

  const size = 512;
  const [br, bg, bb] = parseHexRgb(baseHex);
  const [ar, ag, ab] = parseHexRgb(accentHex);

  const aCanvas = makeCanvas(size);
  const rCanvas = makeCanvas(size);
  const mCanvas = makeCanvas(size);
  const aCtx = aCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;
  const mCtx = mCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const mImg = mCtx.createImageData(size, size);
  const height = new Float32Array(size * size);

  const rng = mulberry32(4177);
  // Precompute subtle horizontal brushed grain per row
  const rowGrain = new Float32Array(size);
  for (let y = 0; y < size; y++) rowGrain[y] = (rng() - 0.5) * 0.08;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const py = y % 256;
    const rowIdx = Math.floor(y / 256);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Staggered architectural panel grid (2×2 main panels with sub-seams)
      const ox = (x + rowIdx * 128) % 256;
      const edgeX = Math.min(ox, 255 - ox);
      const edgeY = Math.min(py, 255 - py);
      const edge = Math.min(edgeX, edgeY);

      // Sub-plate inner seam at x=128 or y=128 on alternating panels
      const subEdge = Math.min(Math.abs(ox - 128), Math.abs(py - 128));
      const inMainSeam = edge < 4;
      const inBevel = edge >= 4 && edge < 12;
      const inSubSeam = subEdge < 2 && edge >= 12;

      const fbm = periodicFbm(u, v, 8, 709);
      const brush = rowGrain[y] + (periodicNoise(u * 2, v * 16, 8, 313) - 0.5) * 0.05;
      const grime = Math.max(0, 1 - edge / 26) * (0.45 + 0.55 * fbm);
      const edgeWear = inBevel && fbm > 0.36 ? ((12 - edge) / 8) * (fbm - 0.25) * 1.4 : 0;

      // Subtle louver/vent stripe band near top of panel
      const inVent = py >= 28 && py <= 52 && ox >= 40 && ox <= 216;
      const ventSlat = inVent ? Math.sin((py - 28) * 0.85) * 0.5 + 0.5 : 0;

      let h = 0.65 + brush * 0.35 + (fbm - 0.5) * 0.14;
      if (inMainSeam) h = 0.12;
      else if (inBevel) h = 0.32 + ((edge - 4) / 8) * 0.36;
      else if (inSubSeam) h = 0.36;
      if (inVent) h = 0.35 + ventSlat * 0.28;

      let r = br * (0.92 + fbm * 0.16) + brush * 28;
      let g = bg * (0.92 + fbm * 0.16) + brush * 28;
      let b = bb * (0.92 + fbm * 0.16) + brush * 28;

      // Panel tonal variation
      const panelShift = ((Math.floor((x + rowIdx * 128) / 256) + rowIdx) % 2 === 0) ? 1.03 : 0.94;
      r *= panelShift;
      g *= panelShift;
      b *= panelShift;

      // Accent structural trim band
      if (py >= 214 && py <= 232 && edge >= 10) {
        const trimMix = 0.68 * (0.85 + fbm * 0.2);
        r = r * (1 - trimMix) + ar * trimMix;
        g = g * (1 - trimMix) + ag * trimMix;
        b = b * (1 - trimMix) + ab * trimMix;
      }

      // Crevice darkening & grime
      const ao = inMainSeam ? 0.42 : inSubSeam ? 0.68 : 1 - grime * 0.34;
      r *= ao;
      g *= ao;
      b *= ao;

      // Vent recess darkening
      if (inVent) {
        const vShade = 0.56 + ventSlat * 0.36;
        r *= vShade;
        g *= vShade;
        b *= vShade;
      }

      // Edge-wear bare steel chip highlights
      let metal = 0.58 + (fbm - 0.5) * 0.18;
      let rough = 0.48 + (fbm - 0.5) * 0.2 + grime * 0.32;
      if (edgeWear > 0) {
        const w = Math.min(0.85, edgeWear);
        r = r * (1 - w) + 195 * w;
        g = g * (1 - w) + 200 * w;
        b = b * (1 - w) + 208 * w;
        metal = Math.min(0.96, metal + w * 0.35);
        rough = Math.max(0.2, rough - w * 0.25);
      }
      if (inMainSeam) {
        metal *= 0.45;
        rough = 0.88;
      }

      const idx = y * size + x;
      height[idx] = Math.max(0, Math.min(1, h));
      const p = idx * 4;
      aImg.data[p] = clampByte(r);
      aImg.data[p + 1] = clampByte(g);
      aImg.data[p + 2] = clampByte(b);
      aImg.data[p + 3] = 255;

      const rv = clampByte(rough * 255);
      rImg.data[p] = rv;
      rImg.data[p + 1] = rv;
      rImg.data[p + 2] = rv;
      rImg.data[p + 3] = 255;

      const mv = clampByte(metal * 255);
      mImg.data[p] = mv;
      mImg.data[p + 1] = mv;
      mImg.data[p + 2] = mv;
      mImg.data[p + 3] = 255;
    }
  }

  // Stamp raised corner rivets/hex bolts on each panel
  for (let ry = 0; ry < 2; ry++) {
    for (let rx = 0; rx < 2; rx++) {
      const baseX = (rx * 256 - ry * 128 + 512) % 512;
      const baseY = ry * 256;
      const offsets: [number, number][] = [
        [20, 20], [236, 20], [20, 236], [236, 236],
        [128, 20], [128, 236], [20, 128], [236, 128],
      ];
      for (const [ox, oy] of offsets) {
        const cx = (baseX + ox) % size;
        const cy = (baseY + oy) % size;
        for (let dy = -4; dy <= 4; dy++) {
          for (let dx = -4; dx <= 4; dx++) {
            const d = Math.hypot(dx, dy);
            if (d > 4.2) continue;
            const px = (cx + dx + size) % size;
            const py = (cy + dy + size) % size;
            const idx = py * size + px;
            const p = idx * 4;
            if (d > 3.2) {
              // Dark washer ring
              aImg.data[p] = clampByte(aImg.data[p] * 0.65);
              aImg.data[p + 1] = clampByte(aImg.data[p + 1] * 0.65);
              aImg.data[p + 2] = clampByte(aImg.data[p + 2] * 0.65);
              height[idx] = 0.52;
            } else {
              const lift = 1.12 - d * 0.05;
              aImg.data[p] = clampByte(Math.min(230, br * lift + 26));
              aImg.data[p + 1] = clampByte(Math.min(230, bg * lift + 26));
              aImg.data[p + 2] = clampByte(Math.min(235, bb * lift + 28));
              height[idx] = 0.92 - d * 0.06;
              rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = 90;
              mImg.data[p] = mImg.data[p + 1] = mImg.data[p + 2] = 225;
            }
          }
        }
      }
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  mCtx.putImageData(mImg, 0, 0);
  const nCanvas = bakeScharrNormalCanvas(height, size, 4.2);

  const set: SurfacePbrSet = {
    map: finishTex(aCanvas, true, 1),
    normalMap: finishTex(nCanvas, false, 1),
    roughnessMap: finishTex(rCanvas, false, 1),
    metalnessMap: finishTex(mCanvas, false, 1),
  };
  cache.set(key, set);
  return set;
}

/** Beveled architectural glass panes with raised metallic mullions (256×256). */
export function getArchitecturalGlassPBR(pattern: 'kiln' | 'prism' | 'lattice' = 'kiln'): SurfacePbrSet | null {
  if (typeof document === 'undefined') return null;
  const key = `glass|${pattern}`;
  const existing = cache.get(key);
  if (existing) return existing;

  const size = 256;
  const aCanvas = makeCanvas(size);
  const rCanvas = makeCanvas(size);
  const aCtx = aCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let isFrame = false;
      let facet = 0.5;
      if (pattern === 'kiln') {
        const fx = (u * 4) % 1;
        const fy = (v * 4) % 1;
        isFrame = fx < 0.08 || fx > 0.92 || fy < 0.08 || fy > 0.92;
        facet = 0.45 + 0.55 * (1 - Math.abs(fx - 0.5) * 1.4 - Math.abs(fy - 0.5) * 0.4);
      } else if (pattern === 'prism') {
        const diagA = Math.abs(((u * 3 + v * 3) % 1) - 0.5);
        const diagB = Math.abs(((u * 3 - v * 3 + 6) % 1) - 0.5);
        isFrame = diagA > 0.44 || diagB > 0.44;
        facet = 0.5 + 0.5 * Math.sin((u * 6 + v * 6) * Math.PI);
      } else {
        const gx = Math.min((u * 6) % 1, 1 - ((u * 6) % 1));
        const gy = Math.min((v * 6) % 1, 1 - ((v * 6) % 1));
        isFrame = gx < 0.09 || gy < 0.09;
        facet = 0.65 + 0.35 * (periodicNoise(u, v, 12, 551) - 0.5);
      }

      const idx = y * size + x;
      const p = idx * 4;
      if (isFrame) {
        height[idx] = 0.88;
        aImg.data[p] = 175;
        aImg.data[p + 1] = 180;
        aImg.data[p + 2] = 188;
        aImg.data[p + 3] = 255;
        rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = 140; // ~0.55
        rImg.data[p + 3] = 255;
      } else {
        height[idx] = 0.25 + facet * 0.22;
        const lum = clampByte(218 + facet * 32);
        aImg.data[p] = lum;
        aImg.data[p + 1] = lum;
        aImg.data[p + 2] = clampByte(Math.min(255, lum + 6));
        aImg.data[p + 3] = 255;
        const rv = clampByte((0.12 + (1 - facet) * 0.12) * 255);
        rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = rv;
        rImg.data[p + 3] = 255;
      }
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const nCanvas = bakeScharrNormalCanvas(height, size, 3.6);
  const set: SurfacePbrSet = {
    map: finishTex(aCanvas, true, 1),
    normalMap: finishTex(nCanvas, false, 1),
    roughnessMap: finishTex(rCanvas, false, 1),
  };
  cache.set(key, set);
  return set;
}

/** Anisotropic brushed metal / aged brass / cast iron surface (256×256, neutral multiplier albedo). */
export function getBrushedMetalPBR(kind: 'steel' | 'brass' | 'iron'): SurfacePbrSet | null {
  if (typeof document === 'undefined') return null;
  const key = `metal|${kind}`;
  const existing = cache.get(key);
  if (existing) return existing;

  const size = 256;
  const seed = kind === 'brass' ? 811 : kind === 'iron' ? 929 : 733;
  const rng = mulberry32(seed);
  const aCanvas = makeCanvas(size);
  const rCanvas = makeCanvas(size);
  const aCtx = aCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const height = new Float32Array(size * size);

  const rowStreak = new Float32Array(size);
  for (let y = 0; y < size; y++) rowStreak[y] = (rng() - 0.5) * 0.22;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = periodicFbm(u, v, 8, seed);
      const streak = kind === 'iron' ? (n - 0.5) * 0.3 : rowStreak[y] + (periodicNoise(u, v * 8, 8, seed + 7) - 0.5) * 0.14;
      const pit = kind === 'iron' ? (periodicNoise(u, v, 32, seed + 43) < 0.18 ? -0.26 : 0) : 0;
      const h = Math.max(0, Math.min(1, 0.55 + streak * 0.5 + (n - 0.5) * 0.25 + pit));
      const idx = y * size + x;
      height[idx] = h;
      const p = idx * 4;

      // Neutral bright albedo multiplier so material `.color` controls exact metal hue
      const lum = clampByte(206 + (h - 0.5) * 70);
      aImg.data[p] = kind === 'brass' ? clampByte(lum * 1.0) : lum;
      aImg.data[p + 1] = kind === 'brass' ? clampByte(lum * 0.96) : lum;
      aImg.data[p + 2] = kind === 'brass' ? clampByte(lum * 0.88) : lum;
      aImg.data[p + 3] = 255;

      const baseRough = kind === 'brass' ? 0.3 : kind === 'iron' ? 0.56 : 0.38;
      const rough = Math.max(0.16, Math.min(0.9, baseRough + (1 - h) * 0.34));
      const rv = clampByte(rough * 255);
      rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = rv;
      rImg.data[p + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const nCanvas = bakeScharrNormalCanvas(height, size, kind === 'iron' ? 4.4 : 2.8);
  const set: SurfacePbrSet = {
    map: finishTex(aCanvas, true, 1),
    normalMap: finishTex(nCanvas, false, 1),
    roughnessMap: finishTex(rCanvas, false, 1),
  };
  cache.set(key, set);
  return set;
}

/** Organic fissured tree bark or turned hardwood grip (256×256, neutral-warm multiplier albedo). */
export function getWoodBarkPBR(kind: 'bark' | 'grip'): SurfacePbrSet | null {
  if (typeof document === 'undefined') return null;
  const key = `wood|${kind}`;
  const existing = cache.get(key);
  if (existing) return existing;

  const size = 256;
  const seed = kind === 'bark' ? 1213 : 1427;
  const aCanvas = makeCanvas(size);
  const rCanvas = makeCanvas(size);
  const aCtx = aCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = periodicFbm(u, v, kind === 'bark' ? 6 : 8, seed);
      const fiber =
        kind === 'bark'
          ? Math.abs(Math.sin((u * 10 + n * 1.8) * Math.PI))
          : Math.sin((u * 18 + n * 2.4) * Math.PI * 2) * 0.5 + 0.5;
      const h = Math.max(0, Math.min(1, fiber * (kind === 'bark' ? 0.65 : 0.35) + n * 0.35));
      const idx = y * size + x;
      height[idx] = h;
      const p = idx * 4;
      const lum = clampByte((kind === 'bark' ? 156 : 196) + h * 76);
      aImg.data[p] = lum;
      aImg.data[p + 1] = clampByte(lum * 0.96);
      aImg.data[p + 2] = clampByte(lum * 0.9);
      aImg.data[p + 3] = 255;

      const rough = kind === 'bark' ? 0.8 + (1 - h) * 0.18 : 0.58 + (1 - h) * 0.24;
      const rv = clampByte(rough * 255);
      rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = rv;
      rImg.data[p + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const nCanvas = bakeScharrNormalCanvas(height, size, kind === 'bark' ? 5.2 : 2.6);
  const set: SurfacePbrSet = {
    map: finishTex(aCanvas, true, 1),
    normalMap: finishTex(nCanvas, false, 1),
    roughnessMap: finishTex(rCanvas, false, 1),
  };
  cache.set(key, set);
  return set;
}

/** Clustered overlapping botanical leaves with dark interior cavities (256×256, neutral-bright multiplier). */
export function getFoliageCanopyPBR(): SurfacePbrSet | null {
  if (typeof document === 'undefined') return null;
  const key = 'foliage|canopy';
  const existing = cache.get(key);
  if (existing) return existing;

  const size = 256;
  const aCanvas = makeCanvas(size);
  const rCanvas = makeCanvas(size);
  const aCtx = aCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;
  const height = new Float32Array(size * size);
  height.fill(0.18);

  // Dark shadowed cavity base
  aCtx.fillStyle = '#8b9687';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e0e0e0';
  rCtx.fillRect(0, 0, size, size);

  const rng = mulberry32(2309);
  for (let i = 0; i < 240; i++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const rx = 8 + rng() * 14;
    const ry = 4.5 + rng() * 7;
    const ang = rng() * Math.PI * 2;
    const layer = i / 240;
    const shade = Math.round(145 + layer * 105);
    const rough = Math.round(215 - layer * 75);

    // Tile across edges seamlessly
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = cx + ox;
        const py = cy + oy;
        if (px < -24 || px > size + 24 || py < -24 || py > size + 24) continue;
        aCtx.save();
        aCtx.translate(px, py);
        aCtx.rotate(ang);
        aCtx.fillStyle = `rgb(${Math.min(255, shade - 6)}, ${Math.min(255, shade + 6)}, ${Math.min(255, shade - 10)})`;
        aCtx.beginPath();
        aCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        aCtx.fill();
        aCtx.restore();

        rCtx.save();
        rCtx.translate(px, py);
        rCtx.rotate(ang);
        rCtx.fillStyle = `rgb(${rough},${rough},${rough})`;
        rCtx.beginPath();
        rCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        rCtx.fill();
        rCtx.restore();
      }
    }
  }

  // Derive heightfield straight from painted leaf brightness so crevices stay crisp
  const aData = aCtx.getImageData(0, 0, size, size).data;
  for (let i = 0; i < size * size; i++) {
    height[i] = aData[i * 4 + 1] / 255;
  }
  const nCanvas = bakeScharrNormalCanvas(height, size, 4.6);

  const set: SurfacePbrSet = {
    map: finishTex(aCanvas, true, 1),
    normalMap: finishTex(nCanvas, false, 1),
    roughnessMap: finishTex(rCanvas, false, 1),
  };
  cache.set(key, set);
  return set;
}

/** Angular Voronoi mineral cleavage facets + crystal growth striations (256×256). */
export function getCrystalFacetPBR(): SurfacePbrSet | null {
  if (typeof document === 'undefined') return null;
  const key = 'crystal|facets';
  const existing = cache.get(key);
  if (existing) return existing;

  const size = 256;
  const rng = mulberry32(3191);
  const pts: [number, number, number][] = [];
  for (let i = 0; i < 18; i++) pts.push([rng(), rng(), rng()]);

  const aCanvas = makeCanvas(size);
  const rCanvas = makeCanvas(size);
  const aCtx = aCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let d1 = 9;
      let d2 = 9;
      let idVal = 0.5;
      for (const [px, py, val] of pts) {
        let dx = Math.abs(u - px);
        let dy = Math.abs(v - py);
        if (dx > 0.5) dx = 1 - dx;
        if (dy > 0.5) dy = 1 - dy;
        const d = Math.hypot(dx, dy);
        if (d < d1) {
          d2 = d1;
          d1 = d;
          idVal = val;
        } else if (d < d2) {
          d2 = d;
        }
      }
      const ridge = Math.min(1, (d2 - d1) * 14);
      const stria = Math.sin((v * 26 + idVal * 10) * Math.PI * 2) * 0.5 + 0.5;
      const h = Math.max(0, Math.min(1, ridge * (0.45 + idVal * 0.42 + stria * 0.13)));
      const idx = y * size + x;
      height[idx] = h;
      const p = idx * 4;
      const lum = clampByte(192 + ridge * 40 + idVal * 22);
      aImg.data[p] = lum;
      aImg.data[p + 1] = lum;
      aImg.data[p + 2] = clampByte(Math.min(255, lum + 8));
      aImg.data[p + 3] = 255;
      const rv = clampByte((0.1 + (1 - ridge) * 0.32 + stria * 0.08) * 255);
      rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = rv;
      rImg.data[p + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const nCanvas = bakeScharrNormalCanvas(height, size, 5.0);
  const set: SurfacePbrSet = {
    map: finishTex(aCanvas, true, 1),
    normalMap: finishTex(nCanvas, false, 1),
    roughnessMap: finishTex(rCanvas, false, 1),
  };
  cache.set(key, set);
  return set;
}
