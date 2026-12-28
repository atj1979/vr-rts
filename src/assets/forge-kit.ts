/**
 * Shared Node-safe procedural PBR, geometry, piston, and animation-rig toolkit
 * for the `threejs-asset-forge` unit builders (`dart_b`, `rampart_b`, `prism_b`,
 * `bastion_b`, `warden_b`, `skydrone_b`).
 *
 * Follows every lesson from Rigger B:
 * - Node-safe canvas guards (`typeof document !== 'undefined'`).
 * - Bright pewter texture base preventing sRGB double-linearization crush.
 * - Heightfield canvas -> Sobel tangent-space normal maps + paired roughness/metalness.
 * - Non-indexed flat facets (`makeFacetedGeo`) eliminating pinched star-burst caps.
 * - Piston groups tagged `name = 'piston'` so `death_explode` hides them cleanly.
 * - World-space ballistic scatter helper (`applyWorldBallistic`) + ground seating.
 */
import * as THREE from 'three';
import { ballisticOffset } from './rigkit.ts';

export type ForgeUnitStyle = 'illustrated' | 'realistic';

export interface ForgeUnitOptions {
  style?: ForgeUnitStyle;
}

export interface ForgeClipMeta {
  name: string;
  label: string;
  category: 'locomotion' | 'task' | 'death' | 'ref';
  duration: number;
  loop: boolean;
  /** Stance-phase ground speed (world units/sec) matching foot cycle for treadmill sync. */
  groundSpeed: number;
}

export interface ForgeFxState {
  toolRpm: number;
  muzzleGlow: number;
  visorGlow: number;
  explodeFlash: number;
  auraGlow?: number;
}

export interface ForgeUnitAttachments {
  muzzle: THREE.Object3D;
  carry: THREE.Object3D;
  selection_ring: THREE.Object3D;
}

export interface ForgeUnitRig<J extends Record<string, THREE.Object3D> = Record<string, THREE.Object3D>> {
  id: string;
  style: ForgeUnitStyle;
  root: THREE.Group;
  joints: J;
  attachments: ForgeUnitAttachments;
  updatePistons: () => void;
  setPose: (pose: string) => void;
  dispose: () => void;
}

export interface PBRMapSet {
  map: THREE.Texture | null;
  normalMap: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
  metalnessMap: THREE.Texture | null;
}

export interface PistonLink {
  anchorA: THREE.Object3D;
  anchorB: THREE.Object3D;
  barrel: THREE.Mesh;
  collar: THREE.Mesh;
  rod: THREE.Mesh;
  group: THREE.Group;
}

export interface ForgeRestTransform {
  p: [number, number, number];
  q: [number, number, number, number];
  s: [number, number, number];
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRawCanvas(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  return { canvas, ctx };
}

export function wrapCanvasTex(
  canvas: HTMLCanvasElement,
  isSRGB: boolean,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  return tex;
}

export function makeCanvasTex(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void,
  repeatX = 1,
  repeatY = 1,
  isSRGB = true,
): THREE.Texture | null {
  const raw = makeRawCanvas(size);
  if (!raw) return null;
  draw(raw.ctx, size);
  return wrapCanvasTex(raw.canvas, isSRGB, repeatX, repeatY);
}

/** Convert a grayscale height canvas into a tangent-space normal map via Sobel gradients. */
export function heightCanvasToNormalTex(
  heightCanvas: HTMLCanvasElement,
  strength = 2.6,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture | null {
  const s = heightCanvas.width;
  const hCtx = heightCanvas.getContext('2d', { willReadFrequently: true });
  const out = makeRawCanvas(s);
  if (!hCtx || !out) return null;
  const src = hCtx.getImageData(0, 0, s, s).data;
  const dst = out.ctx.createImageData(s, s);
  const d = dst.data;
  const hAt = (x: number, y: number) => {
    const cx = (x + s) % s;
    const cy = (y + s) % s;
    return src[(cy * s + cx) * 4]! / 255;
  };
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const tl = hAt(x - 1, y - 1), tc = hAt(x, y - 1), tr = hAt(x + 1, y - 1);
      const ml = hAt(x - 1, y), mr = hAt(x + 1, y);
      const bl = hAt(x - 1, y + 1), bc = hAt(x, y + 1), br = hAt(x + 1, y + 1);
      const dx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      const dy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);
      const nx = -dx * strength;
      const ny = dy * strength;
      const nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const i = (y * s + x) * 4;
      d[i] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      d[i + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      d[i + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      d[i + 3] = 255;
    }
  }
  out.ctx.putImageData(dst, 0, 0);
  return wrapCanvasTex(out.canvas, false, repeatX, repeatY);
}

/** Illustrated industrial enamel texture with inked panel seams, rivets, and bare-steel edge wear. */
export function makeIllustratedEnamel(
  seed: number,
  topHex: string,
  midHex: string,
  botHex: string,
  panelLines = true,
  chipHex = 'rgba(195,190,178,0.52)',
): THREE.Texture | null {
  return makeCanvasTex(512, (ctx, s) => {
    const rand = mulberry32(seed);
    const base = ctx.createLinearGradient(0, 0, 0, s);
    base.addColorStop(0.0, topHex);
    base.addColorStop(0.55, midHex);
    base.addColorStop(1.0, botHex);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);

    for (let i = 0; i < 160; i++) {
      const r = 14 + rand() * 42;
      const x = rand() * s;
      const y = rand() * s;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const tone = rand() > 0.5 ? '255,244,225' : '28,24,20';
      g.addColorStop(0, `rgba(${tone},${0.03 + rand() * 0.035})`);
      g.addColorStop(1, `rgba(${tone},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    if (panelLines) {
      const inset = 15;
      ctx.strokeStyle = 'rgba(30,24,18,0.72)';
      ctx.lineWidth = 5;
      ctx.strokeRect(inset, inset, s - inset * 2, s - inset * 2);
      ctx.strokeStyle = 'rgba(255,245,220,0.30)';
      ctx.lineWidth = 2;
      ctx.strokeRect(inset + 4, inset + 4, s - (inset + 4) * 2, s - (inset + 4) * 2);

      ctx.strokeStyle = 'rgba(30,24,18,0.32)';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(s * 0.18, s * 0.18, s * 0.64, s * 0.64);

      const p = inset + 14;
      const marks = [p, s * 0.34, s * 0.66, s - p];
      for (const m of marks) {
        for (const e of [p, s - p]) {
          ctx.fillStyle = '#3f3b36';
          ctx.beginPath(); ctx.arc(m, e, 4.5, 0, Math.PI * 2); ctx.fill();
          if (m !== p && m !== s - p) {
            ctx.beginPath(); ctx.arc(e, m, 4.5, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
    }

    for (let i = 0; i < 140; i++) {
      const onEdge = rand() > 0.18;
      let x = rand() * s;
      let y = rand() * s;
      if (onEdge) {
        const side = Math.floor(rand() * 4);
        if (side === 0) x = rand() * 20;
        else if (side === 1) x = s - rand() * 20;
        else if (side === 2) y = rand() * 20;
        else y = s - rand() * 20;
      }
      ctx.fillStyle = rand() > 0.45 ? 'rgba(92,88,80,0.58)' : chipHex;
      ctx.fillRect(x, y, 3 + rand() * 10, 1.5 + rand() * 4.5);
    }

    const grime = ctx.createLinearGradient(0, s * 0.72, 0, s);
    grime.addColorStop(0, 'rgba(26,22,18,0)');
    grime.addColorStop(1, 'rgba(26,22,18,0.22)');
    ctx.fillStyle = grime;
    ctx.fillRect(0, s * 0.72, s, s * 0.28);
  });
}

export function makeIllustratedHazard(
  direction: 'backslash' | 'slash' = 'slash',
  bars = 4,
  yellowHex = '#ecc240',
  stripeHex = '#2c2925',
): THREE.Texture | null {
  return makeCanvasTex(256, (ctx, s) => {
    const rand = mulberry32(direction === 'backslash' ? 401 : 502);
    ctx.fillStyle = yellowHex;
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = stripeHex;
    const pitch = s / (bars * 0.64);
    const barW = pitch * 0.48;
    for (let x = -s; x < s * 2; x += pitch) {
      ctx.beginPath();
      if (direction === 'backslash') {
        ctx.moveTo(x, 0); ctx.lineTo(x + barW, 0);
        ctx.lineTo(x + barW + s * 0.85, s); ctx.lineTo(x + s * 0.85, s);
      } else {
        ctx.moveTo(x, s); ctx.lineTo(x + barW, s);
        ctx.lineTo(x + barW + s * 0.85, 0); ctx.lineTo(x + s * 0.85, 0);
      }
      ctx.closePath();
      ctx.fill();
    }
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = rand() > 0.45 ? 'rgba(130,124,114,0.44)' : 'rgba(60,55,48,0.38)';
      ctx.fillRect(rand() * s, rand() * s, 2 + rand() * 8, 1.5 + rand() * 4);
    }
    ctx.strokeStyle = 'rgba(32,26,20,0.75)';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, s - 6, s - 6);
  });
}

/** High-value pewter texture base preventing sRGB double-linearization crush. */
export function makeIllustratedPewter(seed = 707, baseHex = '#b9b4a9'): THREE.Texture | null {
  return makeCanvasTex(256, (ctx, s) => {
    const rand = mulberry32(seed);
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 200; i++) {
      const r = 6 + rand() * 18;
      const x = rand() * s;
      const y = rand() * s;
      const v = 160 + Math.floor(rand() * 46);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${v},${v - 2},${v - 6},0.22)`);
      g.addColorStop(1, `rgba(${v},${v - 2},${v - 6},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.strokeStyle = 'rgba(48,44,38,0.22)';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, s - 8, s - 8);
  });
}

export function makeGlowTex(coreHex: string, midHex: string, edgeHex: string): THREE.Texture | null {
  return makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = edgeHex;
    ctx.fillRect(0, 0, s, s);
    const g = ctx.createRadialGradient(s / 2, s / 2, 10, s / 2, s / 2, s * 0.52);
    g.addColorStop(0.0, coreHex);
    g.addColorStop(0.35, midHex);
    g.addColorStop(1.0, edgeHex);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
}

export function makeCrystalTex(topHex: string, midHex: string, botHex: string): THREE.Texture | null {
  return makeCanvasTex(256, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0.0, topHex);
    g.addColorStop(0.35, midHex);
    g.addColorStop(1.0, botHex);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
}

/** Realistic weathered painted armor PBR map set (recessed seams, alloy rivets, matte paint + glossy chips). */
export function makeRealisticEnamelPBR(
  seed: number,
  topHex: string,
  midHex: string,
  botHex: string,
  metalWear = '#a0a6ad',
): PBRMapSet {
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
  bg.addColorStop(0.0, topHex);
  bg.addColorStop(0.55, midHex);
  bg.addColorStop(1.0, botHex);
  col.ctx.fillStyle = bg;
  col.ctx.fillRect(0, 0, s, s);

  hgt.ctx.fillStyle = '#888888';
  hgt.ctx.fillRect(0, 0, s, s);
  rgh.ctx.fillStyle = '#c6c6c6';
  rgh.ctx.fillRect(0, 0, s, s);
  met.ctx.fillStyle = '#080808';
  met.ctx.fillRect(0, 0, s, s);

  for (let i = 0; i < 1200; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const r = 1.5 + rand() * 3.5;
    const v = 122 + Math.floor(rand() * 28);
    hgt.ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    hgt.ctx.fillRect(x, y, r, r);
  }
  for (let i = 0; i < 180; i++) {
    const r = 16 + rand() * 44;
    const x = rand() * s;
    const y = rand() * s;
    const rv = 175 + Math.floor(rand() * 52);
    const rg = rgh.ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `rgba(${rv},${rv},${rv},0.28)`);
    rg.addColorStop(1, `rgba(${rv},${rv},${rv},0)`);
    rgh.ctx.fillStyle = rg;
    rgh.ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 28; i++) {
    const x = rand() * s;
    const y = rand() * s * 0.65;
    const len = 30 + rand() * 120;
    const g = col.ctx.createLinearGradient(x, y, x, y + len);
    g.addColorStop(0, 'rgba(26,22,18,0.18)');
    g.addColorStop(1, 'rgba(26,22,18,0)');
    col.ctx.fillStyle = g;
    col.ctx.fillRect(x, y, 1.5 + rand() * 4, len);
  }

  const inset = 18;
  col.ctx.strokeStyle = 'rgba(36,28,22,0.52)';
  col.ctx.lineWidth = 3;
  col.ctx.strokeRect(inset, inset, s - inset * 2, s - inset * 2);
  hgt.ctx.strokeStyle = '#383838';
  hgt.ctx.lineWidth = 4;
  hgt.ctx.strokeRect(inset, inset, s - inset * 2, s - inset * 2);

  hgt.ctx.strokeStyle = '#505050';
  hgt.ctx.lineWidth = 2.5;
  hgt.ctx.strokeRect(s * 0.18, s * 0.18, s * 0.64, s * 0.64);

  const p = inset + 16;
  const marks = [p, s * 0.34, s * 0.66, s - p];
  for (const m of marks) {
    for (const e of [p, s - p]) {
      const pts: [number, number][] = [[m, e]];
      if (m !== p && m !== s - p) pts.push([e, m]);
      for (const [rx, ry] of pts) {
        hgt.ctx.fillStyle = '#3c3c3c';
        hgt.ctx.beginPath(); hgt.ctx.arc(rx, ry, 5.2, 0, Math.PI * 2); hgt.ctx.fill();
        hgt.ctx.fillStyle = '#f2f2f2';
        hgt.ctx.beginPath(); hgt.ctx.arc(rx, ry, 3.6, 0, Math.PI * 2); hgt.ctx.fill();
        col.ctx.fillStyle = metalWear;
        col.ctx.beginPath(); col.ctx.arc(rx, ry, 3.6, 0, Math.PI * 2); col.ctx.fill();
        rgh.ctx.fillStyle = '#484848';
        rgh.ctx.beginPath(); rgh.ctx.arc(rx, ry, 3.8, 0, Math.PI * 2); rgh.ctx.fill();
        met.ctx.fillStyle = '#e8e8e8';
        met.ctx.beginPath(); met.ctx.arc(rx, ry, 3.8, 0, Math.PI * 2); met.ctx.fill();
      }
    }
  }

  for (let i = 0; i < 240; i++) {
    const onEdge = rand() > 0.16;
    let x = rand() * s;
    let y = rand() * s;
    if (onEdge) {
      const side = Math.floor(rand() * 4);
      if (side === 0) x = rand() * 24;
      else if (side === 1) x = s - rand() * 24;
      else if (side === 2) y = rand() * 24;
      else y = s - rand() * 24;
    }
    const w = 3 + rand() * 14;
    const h = 1.5 + rand() * 5.5;
    col.ctx.fillStyle = rand() > 0.35 ? metalWear : '#6f7379';
    col.ctx.fillRect(x, y, w, h);
    hgt.ctx.fillStyle = '#5e5e5e';
    hgt.ctx.fillRect(x, y, w, h);
    rgh.ctx.fillStyle = '#3f3f3f';
    rgh.ctx.fillRect(x, y, w, h);
    met.ctx.fillStyle = '#e5e5e5';
    met.ctx.fillRect(x, y, w, h);
  }

  return {
    map: wrapCanvasTex(col.canvas, true),
    normalMap: heightCanvasToNormalTex(hgt.canvas, 2.8),
    roughnessMap: wrapCanvasTex(rgh.canvas, false),
    metalnessMap: wrapCanvasTex(met.canvas, false),
  };
}

export function makeRealisticHazardPBR(
  direction: 'backslash' | 'slash' = 'slash',
  bars = 4,
  yellowHex = '#d8aa2d',
  stripeHex = '#252629',
): PBRMapSet {
  const s = 512;
  const col = makeRawCanvas(s);
  const hgt = makeRawCanvas(s);
  const rgh = makeRawCanvas(s);
  const met = makeRawCanvas(s);
  if (!col || !hgt || !rgh || !met) {
    return { map: null, normalMap: null, roughnessMap: null, metalnessMap: null };
  }
  const rand = mulberry32(direction === 'backslash' ? 1401 : 1502);
  col.ctx.fillStyle = yellowHex;
  col.ctx.fillRect(0, 0, s, s);
  hgt.ctx.fillStyle = '#888888';
  hgt.ctx.fillRect(0, 0, s, s);
  rgh.ctx.fillStyle = '#c4c4c4';
  rgh.ctx.fillRect(0, 0, s, s);
  met.ctx.fillStyle = '#0a0a0a';
  met.ctx.fillRect(0, 0, s, s);

  col.ctx.fillStyle = stripeHex;
  rgh.ctx.fillStyle = '#b4b4b4';
  const pitch = s / (bars * 0.64);
  const barW = pitch * 0.48;
  for (let x = -s; x < s * 2; x += pitch) {
    const drawBar = (ctx: CanvasRenderingContext2D) => {
      ctx.beginPath();
      if (direction === 'backslash') {
        ctx.moveTo(x, 0); ctx.lineTo(x + barW, 0);
        ctx.lineTo(x + barW + s * 0.85, s); ctx.lineTo(x + s * 0.85, s);
      } else {
        ctx.moveTo(x, s); ctx.lineTo(x + barW, s);
        ctx.lineTo(x + barW + s * 0.85, 0); ctx.lineTo(x + s * 0.85, 0);
      }
      ctx.closePath();
      ctx.fill();
    };
    drawBar(col.ctx);
    drawBar(rgh.ctx);
  }
  for (let i = 0; i < 180; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const w = 3 + rand() * 14;
    const h = 1.5 + rand() * 5;
    col.ctx.fillStyle = rand() > 0.35 ? '#9da2a8' : '#707479';
    col.ctx.fillRect(x, y, w, h);
    hgt.ctx.fillStyle = '#5c5c5c';
    hgt.ctx.fillRect(x, y, w, h);
    rgh.ctx.fillStyle = '#444444';
    rgh.ctx.fillRect(x, y, w, h);
    met.ctx.fillStyle = '#e0e0e0';
    met.ctx.fillRect(x, y, w, h);
  }
  return {
    map: wrapCanvasTex(col.canvas, true),
    normalMap: heightCanvasToNormalTex(hgt.canvas, 2.6),
    roughnessMap: wrapCanvasTex(rgh.canvas, false),
    metalnessMap: wrapCanvasTex(met.canvas, false),
  };
}

export function makeRealisticSteelPBR(baseHex = '#a6aab0', heatBlued = false, seed = 707): PBRMapSet {
  const s = 512;
  const col = makeRawCanvas(s);
  const hgt = makeRawCanvas(s);
  const rgh = makeRawCanvas(s);
  if (!col || !hgt || !rgh) {
    return { map: null, normalMap: null, roughnessMap: null, metalnessMap: null };
  }
  const rand = mulberry32(heatBlued ? 909 : seed);
  col.ctx.fillStyle = baseHex;
  col.ctx.fillRect(0, 0, s, s);
  hgt.ctx.fillStyle = '#808080';
  hgt.ctx.fillRect(0, 0, s, s);
  rgh.ctx.fillStyle = '#6c6c6c';
  rgh.ctx.fillRect(0, 0, s, s);

  for (let i = 0; i < 820; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const len = 30 + rand() * 140;
    const light = rand() > 0.5;
    col.ctx.fillStyle = light ? 'rgba(235,240,248,0.10)' : 'rgba(42,46,52,0.12)';
    col.ctx.fillRect(x, y, len, 1.4);
    const hv = light ? 155 : 102;
    hgt.ctx.fillStyle = `rgba(${hv},${hv},${hv},0.35)`;
    hgt.ctx.fillRect(x, y, len, 1.4);
    const rv = light ? 80 : 128;
    rgh.ctx.fillStyle = `rgba(${rv},${rv},${rv},0.35)`;
    rgh.ctx.fillRect(x, y, len, 1.8);
  }
  if (heatBlued) {
    const tg = col.ctx.createLinearGradient(0, 0, 0, s);
    tg.addColorStop(0.0, 'rgba(72,78,90,0.0)');
    tg.addColorStop(0.25, 'rgba(196,154,72,0.28)');
    tg.addColorStop(0.55, 'rgba(128,82,168,0.34)');
    tg.addColorStop(0.80, 'rgba(56,96,162,0.42)');
    tg.addColorStop(1.0, 'rgba(64,68,78,0.25)');
    col.ctx.fillStyle = tg;
    col.ctx.fillRect(0, 0, s, s);
  }
  return {
    map: wrapCanvasTex(col.canvas, true),
    normalMap: heightCanvasToNormalTex(hgt.canvas, 2.0),
    roughnessMap: wrapCanvasTex(rgh.canvas, false),
    metalnessMap: null,
  };
}

export function makeRealisticHosePBR(): PBRMapSet {
  const s = 256;
  const col = makeRawCanvas(s);
  const hgt = makeRawCanvas(s);
  const rgh = makeRawCanvas(s);
  if (!col || !hgt || !rgh) {
    return { map: null, normalMap: null, roughnessMap: null, metalnessMap: null };
  }
  col.ctx.fillStyle = '#383634';
  col.ctx.fillRect(0, 0, s, s);
  hgt.ctx.fillStyle = '#484848';
  hgt.ctx.fillRect(0, 0, s, s);
  rgh.ctx.fillStyle = '#9c9c9c';
  rgh.ctx.fillRect(0, 0, s, s);
  for (let x = 0; x < s; x += 22) {
    col.ctx.fillStyle = '#5a5652';
    col.ctx.fillRect(x, 0, 10, s);
    hgt.ctx.fillStyle = '#dcdcdc';
    hgt.ctx.fillRect(x + 1, 0, 8, s);
    rgh.ctx.fillStyle = '#707070';
    rgh.ctx.fillRect(x, 0, 10, s);
  }
  return {
    map: wrapCanvasTex(col.canvas, true, 6, 1),
    normalMap: heightCanvasToNormalTex(hgt.canvas, 3.2, 6, 1),
    roughnessMap: wrapCanvasTex(rgh.canvas, false, 6, 1),
    metalnessMap: null,
  };
}

// ============================================================
// GEOMETRY & ASSEMBLY HELPERS
// ============================================================
export function extrudePoly(
  pts: [number, number][],
  depth: number,
  bevel = 0.022,
  bevelSeg = 1,
): THREE.ExtrudeGeometry {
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
  geo.center();
  return geo;
}

export function normalizeBoxUV(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const sz = new THREE.Vector3();
  bb.getSize(sz);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  if (!pos || !nrm || !uv) return geo;
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(nrm.getX(i));
    const ay = Math.abs(nrm.getY(i));
    const az = Math.abs(nrm.getZ(i));
    const px = (pos.getX(i) - bb.min.x) / Math.max(1e-4, sz.x);
    const py = (pos.getY(i) - bb.min.y) / Math.max(1e-4, sz.y);
    const pz = (pos.getZ(i) - bb.min.z) / Math.max(1e-4, sz.z);
    if (ax >= ay && ax >= az) uv.setXY(i, pz, py);
    else if (ay >= ax && ay >= az) uv.setXY(i, px, pz);
    else uv.setXY(i, px, py);
  }
  uv.needsUpdate = true;
  return geo;
}

/** Convert indexed geometry to crisp non-indexed flat facets (eliminates pinched dark star-burst caps). */
export function makeFacetedGeo(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}

export function makeBevelArmor(
  w: number,
  h: number,
  d: number,
  topTaper = 0.88,
  bevel = 0.022,
): THREE.BufferGeometry {
  const hw = w / 2 - bevel;
  const tw = (w * topTaper) / 2 - bevel;
  const hh = h / 2 - bevel;
  return normalizeBoxUV(
    extrudePoly(
      [
        [-hw * 0.92, -hh],
        [hw * 0.92, -hh],
        [hw, -hh * 0.35],
        [tw, hh],
        [-tw, hh],
        [-hw, -hh * 0.35],
      ],
      d,
      bevel,
      1,
    ),
  );
}

export function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material | THREE.Material[],
  opts: { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; cast?: boolean; isCrystal?: boolean } = {},
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
  m.rotation.set(opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0);
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = true;
  if (opts.isCrystal) m.userData.isCrystal = true;
  parent.add(m);
  return m;
}

export function addTube(
  parent: THREE.Object3D,
  pts: [number, number, number][],
  radius: number,
  mat: THREE.Material,
  seg = 20,
  rad = 10,
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, seg, radius, rad, false);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

const _pA = new THREE.Vector3();
const _pB = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();

export function createPistonTracker(
  root: THREE.Group,
  matDarkSteel: THREE.Material,
  matSteel: THREE.Material,
  matRod: THREE.Material,
) {
  const pistons: PistonLink[] = [];
  const makeAnchor = (parent: THREE.Object3D, x: number, y: number, z: number, r = 0.036): THREE.Object3D => {
    const a = new THREE.Group();
    a.position.set(x, y, z);
    addMesh(a, new THREE.CylinderGeometry(r, r, 0.048, 10), matSteel, { rz: Math.PI / 2 });
    parent.add(a);
    return a;
  };
  const createPiston = (anchorA: THREE.Object3D, anchorB: THREE.Object3D, bR = 0.034, rR = 0.020): void => {
    const group = new THREE.Group();
    group.name = 'piston';
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(bR, bR, 1, 10), matDarkSteel);
    barrel.castShadow = true;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(bR * 1.24, bR * 1.24, 0.034, 10), matSteel);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(rR, rR, 1, 8), matRod);
    rod.castShadow = true;
    group.add(barrel, collar, rod);
    root.add(group);
    pistons.push({ anchorA, anchorB, barrel, collar, rod, group });
  };
  const updatePistons = () => {
    root.updateMatrixWorld(true);
    for (const p of pistons) {
      p.anchorA.getWorldPosition(_pA);
      p.anchorB.getWorldPosition(_pB);
      root.worldToLocal(_pA);
      root.worldToLocal(_pB);
      _dir.subVectors(_pB, _pA);
      const len = Math.max(0.04, _dir.length());
      _dir.multiplyScalar(1 / len);
      _quat.setFromUnitVectors(_up, _dir);
      p.group.position.copy(_pA);
      p.group.quaternion.copy(_quat);
      const bLen = len * 0.56;
      p.barrel.scale.set(1, bLen, 1);
      p.barrel.position.y = bLen * 0.5;
      p.collar.position.y = bLen;
      const rLen = len * 0.54;
      p.rod.scale.set(1, rLen, 1);
      p.rod.position.y = len - rLen * 0.5;
    }
  };
  return { makeAnchor, createPiston, updatePistons };
}

export function disposeForgeRig(root: THREE.Group, texList: THREE.Texture[]): void {
  for (const t of texList) t.dispose();
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh) {
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) mat?.dispose();
    }
  });
}

// ============================================================
// ANIMATION RIG HELPERS
// ============================================================
export function setPistonsVisible(rig: ForgeUnitRig, visible: boolean): void {
  for (const child of rig.root.children) {
    if (child.name === 'piston') child.visible = visible;
  }
}

export function snapshotRigRest(rig: ForgeUnitRig): Record<string, ForgeRestTransform> {
  const existing = rig.root.userData.forgeRest as Record<string, ForgeRestTransform> | undefined;
  if (existing) return existing;
  const snap: Record<string, ForgeRestTransform> = {};
  for (const [name, obj] of Object.entries(rig.joints)) {
    snap[name] = {
      p: [obj.position.x, obj.position.y, obj.position.z],
      q: [obj.quaternion.x, obj.quaternion.y, obj.quaternion.z, obj.quaternion.w],
      s: [obj.scale.x, obj.scale.y, obj.scale.z],
    };
  }
  rig.root.userData.forgeRest = snap;
  return snap;
}

export function resetRigToRest(rig: ForgeUnitRig): void {
  const snap = snapshotRigRest(rig);
  for (const [name, obj] of Object.entries(rig.joints)) {
    const r = snap[name];
    if (!r) continue;
    obj.position.set(r.p[0], r.p[1], r.p[2]);
    obj.quaternion.set(r.q[0], r.q[1], r.q[2], r.q[3]);
    obj.scale.set(r.s[0], r.s[1], r.s[2]);
  }
  rig.root.position.set(0, 0, 0);
  rig.root.rotation.set(0, 0, 0);
  setPistonsVisible(rig, true);
}

const _tmpBox = new THREE.Box3();
const _wPos = new THREE.Vector3();
const _lPos = new THREE.Vector3();

/** Shift rig root Y so the lowest point of a collapsed body rests flush on y = 0. */
export function seatDeathOnGround(rig: ForgeUnitRig, settleFactor: number): void {
  if (settleFactor <= 0.01) return;
  rig.root.updateMatrixWorld(true);
  _tmpBox.setFromObject(rig.root);
  if (Number.isFinite(_tmpBox.min.y)) {
    rig.root.position.y -= _tmpBox.min.y * settleFactor;
  }
}

/** World-space ballistic debris offset clamped cleanly above floor y >= minFloorY. */
export function applyWorldBallistic(
  obj: THREE.Object3D,
  tauExp: number,
  vx: number,
  vy: number,
  vz: number,
  minFloorY: number,
  rx: number,
  ry: number,
  rz: number,
  g = 8.2,
): void {
  if (!obj.parent) return;
  obj.parent.updateMatrixWorld(true);
  obj.getWorldPosition(_wPos);
  const drop = Math.max(0.0, _wPos.y - minFloorY);
  const [dx, dy, dz] = ballisticOffset(tauExp, vx, vy, vz, drop, g);
  _wPos.x += dx;
  _wPos.y = Math.max(minFloorY, _wPos.y + dy);
  _wPos.z += dz;
  obj.parent.worldToLocal(_lPos.copy(_wPos));
  obj.position.copy(_lPos);
  const spin = Math.min(1, tauExp * 1.45);
  obj.rotation.set(rx * spin, ry * spin, rz * spin);
}

/** Bake any Forge unit's clips into standard `THREE.AnimationClip[]` for `AnimationMixer`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function bakeForgeClips<R extends ForgeUnitRig<any>>(
  rig: R,
  metas: readonly ForgeClipMeta[],
  evaluate: (rig: R, clipName: string, timeSec: number) => ForgeFxState,
  fps = 16,
): THREE.AnimationClip[] {
  const clips: THREE.AnimationClip[] = [];
  const entries = Object.entries(rig.joints) as [string, THREE.Object3D][];
  for (const meta of metas) {
    const count = Math.max(2, Math.ceil(meta.duration * fps) + 1);
    const times: number[] = [];
    const posBuf = new Map<string, number[]>();
    const quatBuf = new Map<string, number[]>();
    for (const [name] of entries) {
      posBuf.set(name, []);
      quatBuf.set(name, []);
    }
    for (let i = 0; i < count; i++) {
      const t = (i / (count - 1)) * meta.duration;
      times.push(t);
      evaluate(rig, meta.name, t);
      for (const [name, obj] of entries) {
        posBuf.get(name)!.push(obj.position.x, obj.position.y, obj.position.z);
        quatBuf.get(name)!.push(obj.quaternion.x, obj.quaternion.y, obj.quaternion.z, obj.quaternion.w);
      }
    }
    const tracks: THREE.KeyframeTrack[] = [];
    for (const [name, obj] of entries) {
      const targetName = obj.name || name;
      if (!obj.name) obj.name = targetName;
      tracks.push(new THREE.VectorKeyframeTrack(`${targetName}.position`, times, posBuf.get(name)!));
      tracks.push(new THREE.QuaternionKeyframeTrack(`${targetName}.quaternion`, times, quatBuf.get(name)!));
    }
    clips.push(new THREE.AnimationClip(meta.name, meta.duration, tracks));
  }
  resetRigToRest(rig);
  evaluate(rig, 'turnaround', 0);
  return clips;
}
