/**
 * Rigger B — High-detail sculpted, animation-ready Three.js industrial utility walker.
 *
 * Engineered to match the canonical Rigger concept sheet & 360° turnaround references:
 * - Unified warm muted ochre-amber industrial enamel (`#E2A656`–`#AA6C24`) with subtle mottling,
 *   panel seams, corner rivets, and bare-steel edge chipping (zero woodgrain / zero neon orange).
 * - Calibrated weathered pewter-gunmetal steel (`#7A756C`–`#A6A096`) compensating for sRGB
 *   linearization so every drum, cage beam, claw finger, foot, and piston reads crisply.
 * - Sculpted beveled `ExtrudeGeometry` armor shells, exposed circular shoulder/hip/knee/elbow
 *   drum actuators, twin fork clevis brackets holding a riveted metallic saw blade, warm amber
 *   slotted plasma barrel, auxiliary coolant sub-tank, curved 5-digit pewter grapple claw,
 *   smooth flanged rear reactor drum, upper-back louver vents, riveted 2×2 pewter cargo cage
 *   with 3 stacked dusty-magenta canisters per bay and dense non-indexed flat-shaded aqua crystals.
 * - Full hierarchical joint rig + `updatePistons()` + `setPose()` + `{ muzzle, carry, selection_ring }`.
 * - Node-safe procedural canvas textures (`typeof document !== 'undefined'`).
 */
import * as THREE from 'three';

export type RiggerBPose = 'turnaround' | 'idle' | 'gather' | 'build' | 'attack';
export type RiggerBStyle = 'illustrated' | 'realistic';

export interface RiggerBOptions {
  style?: RiggerBStyle;
}

export interface RiggerBJoints {
  root: THREE.Group;
  pelvis: THREE.Group;
  waist: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  rack: THREE.Group;
  reactor: THREE.Group;
  shoulderR: THREE.Group;
  upperArmR: THREE.Group;
  forearmR: THREE.Group;
  cutterR: THREE.Group;
  sawWheel: THREE.Group;
  shoulderL: THREE.Group;
  upperArmL: THREE.Group;
  forearmL: THREE.Group;
  handL: THREE.Group;
  fingersL: { base: THREE.Group; tip: THREE.Group }[];
  thumbL: { base: THREE.Group; tip: THREE.Group };
  thighR: THREE.Group;
  shinR: THREE.Group;
  footR: THREE.Group;
  thighL: THREE.Group;
  shinL: THREE.Group;
  footL: THREE.Group;
}

export interface RiggerBAttachments {
  muzzle: THREE.Object3D;
  carry: THREE.Object3D;
  selection_ring: THREE.Object3D;
}

export interface RiggerBRig {
  root: THREE.Group;
  joints: RiggerBJoints;
  attachments: RiggerBAttachments;
  updatePistons: () => void;
  setPose: (pose: RiggerBPose) => void;
  dispose: () => void;
}

interface PistonLink {
  anchorA: THREE.Object3D;
  anchorB: THREE.Object3D;
  barrel: THREE.Mesh;
  collar: THREE.Mesh;
  rod: THREE.Mesh;
  group: THREE.Group;
}

const _pA = new THREE.Vector3();
const _pB = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();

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

function makeCanvasTex(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void, repeatX = 1, repeatY = 1): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  return tex;
}

/** Unified warm muted ochre-amber industrial enamel with crisp seams, rivets, and bare-steel chipping. */
function makeOchreEnamel(seed: number, panelLines = true, topHex = '#e3a959', midHex = '#cf913e', botHex = '#ad7128'): THREE.Texture | null {
  return makeCanvasTex(1024, (ctx, s) => {
    const rand = mulberry32(seed);
    const base = ctx.createLinearGradient(0, 0, 0, s);
    base.addColorStop(0.0, topHex);
    base.addColorStop(0.55, midHex);
    base.addColorStop(1.0, botHex);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);

    // Gentle matte painterly radial patina (NO heavy blotches or woodgrain!)
    for (let i = 0; i < 320; i++) {
      const r = 24 + rand() * 72;
      const x = rand() * s;
      const y = rand() * s;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const tone = rand() > 0.5 ? '252,224,162' : '128,80,28';
      g.addColorStop(0, `rgba(${tone},${0.025 + rand() * 0.028})`);
      g.addColorStop(1, `rgba(${tone},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    if (panelLines) {
      const inset = 28;
      // Crisp warm-sepia inked panel border + upper chamfer highlight
      ctx.strokeStyle = 'rgba(38,26,16,0.78)';
      ctx.lineWidth = 9;
      ctx.strokeRect(inset, inset, s - inset * 2, s - inset * 2);
      ctx.strokeStyle = 'rgba(255,232,188,0.40)';
      ctx.lineWidth = 4;
      ctx.strokeRect(inset + 8, inset + 8, s - (inset + 8) * 2, s - (inset + 8) * 2);

      // Subtle inner service-hatch seam & lower inspection line
      ctx.strokeStyle = 'rgba(42,30,18,0.42)';
      ctx.lineWidth = 4.5;
      ctx.strokeRect(s * 0.17, s * 0.17, s * 0.66, s * 0.66);
      ctx.beginPath();
      ctx.moveTo(s * 0.17, s * 0.72);
      ctx.lineTo(s * 0.83, s * 0.72);
      ctx.stroke();

      // Bolted pewter rivets along seams
      const p = inset + 26;
      const marks = [p, s * 0.34, s * 0.66, s - p];
      for (const m of marks) {
        for (const e of [p, s - p]) {
          ctx.fillStyle = '#3f3831';
          ctx.beginPath(); ctx.arc(m, e, 8.5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(245,228,195,0.58)';
          ctx.beginPath(); ctx.arc(m - 2.2, e - 2.2, 2.8, 0, Math.PI * 2); ctx.fill();
          if (m !== p && m !== s - p) {
            ctx.fillStyle = '#3f3831';
            ctx.beginPath(); ctx.arc(e, m, 8.5, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = 'rgba(245,228,195,0.58)';
            ctx.beginPath(); ctx.arc(e - 2.2, m - 2.2, 2.8, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
    }

    // Crisp chipped bare pewter-steel edge wear
    for (let i = 0; i < 320; i++) {
      const onEdge = rand() > 0.16;
      let x = rand() * s;
      let y = rand() * s;
      if (onEdge) {
        const side = Math.floor(rand() * 4);
        if (side === 0) x = rand() * 42;
        else if (side === 1) x = s - rand() * 42;
        else if (side === 2) y = rand() * 42;
        else y = s - rand() * 42;
      }
      ctx.fillStyle = rand() > 0.42 ? 'rgba(96,91,83,0.68)' : 'rgba(205,199,186,0.62)';
      ctx.fillRect(x, y, 5 + rand() * 18, 2 + rand() * 8);
    }

    // Subtle lower crevice AO grime
    const grime = ctx.createLinearGradient(0, s * 0.72, 0, s);
    grime.addColorStop(0, 'rgba(42,30,18,0)');
    grime.addColorStop(1, 'rgba(42,30,18,0.20)');
    ctx.fillStyle = grime;
    ctx.fillRect(0, s * 0.72, s, s * 0.28);
  });
}

function makeHazardPanel(direction: 'backslash' | 'slash', bars = 4): THREE.Texture | null {
  return makeCanvasTex(512, (ctx, s) => {
    const rand = mulberry32(direction === 'backslash' ? 401 : 502);
    const yGrad = ctx.createLinearGradient(0, 0, 0, s);
    yGrad.addColorStop(0, '#ecc240');
    yGrad.addColorStop(1, '#c89824');
    ctx.fillStyle = yGrad;
    ctx.fillRect(0, 0, s, s);

    ctx.fillStyle = '#2d2925';
    const pitch = s / (bars * 0.64);
    const barW = pitch * 0.48;
    for (let x = -s; x < s * 2; x += pitch) {
      ctx.beginPath();
      if (direction === 'backslash') {
        ctx.moveTo(x, 0);
        ctx.lineTo(x + barW, 0);
        ctx.lineTo(x + barW + s * 0.85, s);
        ctx.lineTo(x + s * 0.85, s);
      } else {
        ctx.moveTo(x, s);
        ctx.lineTo(x + barW, s);
        ctx.lineTo(x + barW + s * 0.85, 0);
        ctx.lineTo(x + s * 0.85, 0);
      }
      ctx.closePath();
      ctx.fill();
    }

    // Blended industrial enamel chipping
    for (let i = 0; i < 220; i++) {
      ctx.fillStyle = rand() > 0.38 ? 'rgba(202,132,48,0.42)' : 'rgba(116,110,100,0.46)';
      ctx.fillRect(rand() * s, rand() * s, 4 + rand() * 14, 3 + rand() * 8);
    }

    ctx.strokeStyle = 'rgba(38,28,20,0.72)';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, s - 10, s - 10);
    ctx.fillStyle = '#757066';
    for (const rx of [22, s - 22]) {
      for (const ry of [22, s - 22]) {
        ctx.beginPath(); ctx.arc(rx, ry, 8.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  });
}

/** High-value weathered pewter base so SRGB linearization × material color stays rich gunmetal, never pure black! */
function makePewterTex(): THREE.Texture | null {
  return makeCanvasTex(512, (ctx, s) => {
    const rand = mulberry32(707);
    ctx.fillStyle = '#b9b4a9';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 420; i++) {
      const r = 10 + rand() * 34;
      const x = rand() * s;
      const y = rand() * s;
      const v = 160 + Math.floor(rand() * 48);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${v},${v - 3},${v - 8},0.24)`);
      g.addColorStop(1, `rgba(${v},${v - 3},${v - 8},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 110; i++) {
      ctx.fillStyle = 'rgba(232,228,218,0.28)';
      ctx.fillRect(rand() * s, rand() * s, 6 + rand() * 22, 1.5);
    }
    ctx.strokeStyle = 'rgba(54,48,42,0.22)';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, s - 16, s - 16);
  });
}

function makeVisorTex(): THREE.Texture | null {
  return makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#183b42';
    ctx.fillRect(0, 0, s, s);
    const g = ctx.createRadialGradient(s / 2, s / 2, 12, s / 2, s / 2, s * 0.52);
    g.addColorStop(0.0, '#f2ffff');
    g.addColorStop(0.32, '#4bf2f7');
    g.addColorStop(0.66, '#149eb0');
    g.addColorStop(1.0, '#0a3a45');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#5a5650';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.52)';
    ctx.beginPath();
    ctx.arc(s * 0.36, s * 0.34, 18, 0, Math.PI * 2);
    ctx.fill();
  });
}

function makeHoseTex(): THREE.Texture | null {
  return makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#73635b';
    ctx.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 22) {
      ctx.fillStyle = '#9c8a80';
      ctx.fillRect(x, 0, 10, s);
      ctx.fillStyle = '#483d37';
      ctx.fillRect(x + 10, 0, 12, s);
    }
  }, 6, 1);
}

/** Smooth matte dusty-magenta fuel pressure tank. */
function makeDustyMagentaTex(): THREE.Texture | null {
  return makeCanvasTex(256, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0.0, '#783c5c');
    g.addColorStop(0.28, '#b5608a');
    g.addColorStop(0.50, '#d27fa6');
    g.addColorStop(0.76, '#9c4e75');
    g.addColorStop(1.0, '#6a324e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
}

function makeCrystalTex(): THREE.Texture | null {
  return makeCanvasTex(256, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0.0, '#d4fffd');
    g.addColorStop(0.32, '#5ae0e6');
    g.addColorStop(0.72, '#229fa8');
    g.addColorStop(1.0, '#14626e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
}

function makeAmberPlasmaTex(): THREE.Texture | null {
  return makeCanvasTex(256, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0.0, '#d47c24');
    g.addColorStop(0.28, '#ffae44');
    g.addColorStop(0.50, '#ffe394');
    g.addColorStop(0.72, '#ffa438');
    g.addColorStop(1.0, '#c26c18');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
}

function makeGrateTex(): THREE.Texture | null {
  return makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#6f6a61';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#9c968b';
    ctx.lineWidth = 8;
    for (let i = 0; i <= s; i += 32) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(s, i); ctx.stroke();
    }
  });
}

// ============================================================
// PROCEDURAL PBR MAP GENERATORS (used when style === 'realistic')
// ============================================================
interface PBRMapSet {
  map: THREE.Texture | null;
  normalMap: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
  metalnessMap: THREE.Texture | null;
}

function makeRawCanvas(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  return { canvas, ctx };
}

function wrapCanvasTex(canvas: HTMLCanvasElement, isSRGB: boolean, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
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

/** Convert a grayscale height canvas into a tangent-space normal map via Sobel gradients. */
function heightCanvasToNormalTex(heightCanvas: HTMLCanvasElement, strength = 2.6, repeatX = 1, repeatY = 1): THREE.CanvasTexture | null {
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
      const ml = hAt(x - 1, y),                          mr = hAt(x + 1, y);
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

/** Realistic weathered industrial ochre enamel with recessed seams, hex rivets, oil grime, and bare-steel chips. */
function makeRealisticEnamelPBR(seed: number, topHex = '#c8862d', midHex = '#b57222', botHex = '#8e5415'): PBRMapSet {
  const s = 512;
  const col = makeRawCanvas(s);
  const hgt = makeRawCanvas(s);
  const rgh = makeRawCanvas(s);
  const met = makeRawCanvas(s);
  if (!col || !hgt || !rgh || !met) {
    return { map: null, normalMap: null, roughnessMap: null, metalnessMap: null };
  }
  const rand = mulberry32(seed);

  // Base weathered enamel
  const bg = col.ctx.createLinearGradient(0, 0, 0, s);
  bg.addColorStop(0.0, topHex);
  bg.addColorStop(0.55, midHex);
  bg.addColorStop(1.0, botHex);
  col.ctx.fillStyle = bg;
  col.ctx.fillRect(0, 0, s, s);

  hgt.ctx.fillStyle = '#8a8a8a';
  hgt.ctx.fillRect(0, 0, s, s);

  // Matte dusty powdercoat roughness (~0.74-0.84) & dielectric metalness (~0.03)
  rgh.ctx.fillStyle = '#c8c8c8';
  rgh.ctx.fillRect(0, 0, s, s);
  met.ctx.fillStyle = '#080808';
  met.ctx.fillRect(0, 0, s, s);

  // Subtle powdercoat orange-peel micro-grain & dust mottling
  for (let i = 0; i < 1600; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const r = 1.5 + rand() * 3.5;
    const v = 122 + Math.floor(rand() * 28);
    hgt.ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    hgt.ctx.fillRect(x, y, r, r);
  }
  for (let i = 0; i < 240; i++) {
    const r = 16 + rand() * 48;
    const x = rand() * s;
    const y = rand() * s;
    const g = col.ctx.createRadialGradient(x, y, 0, x, y, r);
    const tone = rand() > 0.48 ? '220,175,112' : '74,48,24';
    g.addColorStop(0, `rgba(${tone},${0.04 + rand() * 0.05})`);
    g.addColorStop(1, `rgba(${tone},0)`);
    col.ctx.fillStyle = g;
    col.ctx.fillRect(x - r, y - r, r * 2, r * 2);

    const rv = 175 + Math.floor(rand() * 55);
    const rg = rgh.ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `rgba(${rv},${rv},${rv},0.28)`);
    rg.addColorStop(1, `rgba(${rv},${rv},${rv},0)`);
    rgh.ctx.fillStyle = rg;
    rgh.ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Subtle vertical oil/rain streaks
  for (let i = 0; i < 36; i++) {
    const x = rand() * s;
    const y = rand() * s * 0.65;
    const len = 35 + rand() * 140;
    const w = 1.5 + rand() * 4.5;
    const g = col.ctx.createLinearGradient(x, y, x, y + len);
    g.addColorStop(0, 'rgba(38,28,18,0.18)');
    g.addColorStop(1, 'rgba(38,28,18,0)');
    col.ctx.fillStyle = g;
    col.ctx.fillRect(x, y, w, len);
  }

  // Recessed machined panel seam (NO black comic outline!)
  const inset = 18;
  col.ctx.strokeStyle = 'rgba(42,32,22,0.55)';
  col.ctx.lineWidth = 3;
  col.ctx.strokeRect(inset, inset, s - inset * 2, s - inset * 2);
  hgt.ctx.strokeStyle = '#383838';
  hgt.ctx.lineWidth = 4;
  hgt.ctx.strokeRect(inset, inset, s - inset * 2, s - inset * 2);
  rgh.ctx.strokeStyle = '#e0e0e0';
  rgh.ctx.lineWidth = 5;
  rgh.ctx.strokeRect(inset, inset, s - inset * 2, s - inset * 2);

  // Subtle inner access hatch bevel
  hgt.ctx.strokeStyle = '#505050';
  hgt.ctx.lineWidth = 2.5;
  hgt.ctx.strokeRect(s * 0.18, s * 0.18, s * 0.64, s * 0.64);
  col.ctx.strokeStyle = 'rgba(46,34,22,0.34)';
  col.ctx.lineWidth = 2;
  col.ctx.strokeRect(s * 0.18, s * 0.18, s * 0.64, s * 0.64);

  // Bare machined alloy rivets catching specular highlights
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
        col.ctx.fillStyle = '#8b9096';
        col.ctx.beginPath(); col.ctx.arc(rx, ry, 3.6, 0, Math.PI * 2); col.ctx.fill();
        rgh.ctx.fillStyle = '#484848';
        rgh.ctx.beginPath(); rgh.ctx.arc(rx, ry, 3.8, 0, Math.PI * 2); rgh.ctx.fill();
        met.ctx.fillStyle = '#e8e8e8';
        met.ctx.beginPath(); met.ctx.arc(rx, ry, 3.8, 0, Math.PI * 2); met.ctx.fill();
      }
    }
  }

  // Realistic chipped bare brushed steel edges & scratches (metallic + shiny + lower height!)
  for (let i = 0; i < 290; i++) {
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
    col.ctx.fillStyle = rand() > 0.35 ? '#a2a7ad' : '#73767b';
    col.ctx.fillRect(x, y, w, h);
    hgt.ctx.fillStyle = '#5e5e5e';
    hgt.ctx.fillRect(x, y, w, h);
    rgh.ctx.fillStyle = '#3f3f3f'; // glossy bare steel (~0.25)
    rgh.ctx.fillRect(x, y, w, h);
    met.ctx.fillStyle = '#e5e5e5'; // bare alloy (~0.90)
    met.ctx.fillRect(x, y, w, h);
  }

  // Lower crevice dirt & AO darkening
  const grime = col.ctx.createLinearGradient(0, s * 0.72, 0, s);
  grime.addColorStop(0, 'rgba(32,24,18,0)');
  grime.addColorStop(1, 'rgba(32,24,18,0.28)');
  col.ctx.fillStyle = grime;
  col.ctx.fillRect(0, s * 0.72, s, s * 0.28);

  return {
    map: wrapCanvasTex(col.canvas, true),
    normalMap: heightCanvasToNormalTex(hgt.canvas, 3.0),
    roughnessMap: wrapCanvasTex(rgh.canvas, false),
    metalnessMap: wrapCanvasTex(met.canvas, false),
  };
}

/** Realistic stenciled industrial hazard panel with chipped bare-steel scratches & subtle rivets. */
function makeRealisticHazardPBR(direction: 'backslash' | 'slash', bars = 4): PBRMapSet {
  const s = 512;
  const col = makeRawCanvas(s);
  const hgt = makeRawCanvas(s);
  const rgh = makeRawCanvas(s);
  const met = makeRawCanvas(s);
  if (!col || !hgt || !rgh || !met) {
    return { map: null, normalMap: null, roughnessMap: null, metalnessMap: null };
  }
  const rand = mulberry32(direction === 'backslash' ? 1401 : 1502);
  const yGrad = col.ctx.createLinearGradient(0, 0, 0, s);
  yGrad.addColorStop(0, '#d8aa2d');
  yGrad.addColorStop(1, '#a97d19');
  col.ctx.fillStyle = yGrad;
  col.ctx.fillRect(0, 0, s, s);
  hgt.ctx.fillStyle = '#888888';
  hgt.ctx.fillRect(0, 0, s, s);
  rgh.ctx.fillStyle = '#c4c4c4';
  rgh.ctx.fillRect(0, 0, s, s);
  met.ctx.fillStyle = '#0a0a0a';
  met.ctx.fillRect(0, 0, s, s);

  col.ctx.fillStyle = '#252629';
  rgh.ctx.fillStyle = '#b4b4b4';
  const pitch = s / (bars * 0.64);
  const barW = pitch * 0.48;
  for (let x = -s; x < s * 2; x += pitch) {
    const drawBar = (ctx: CanvasRenderingContext2D) => {
      ctx.beginPath();
      if (direction === 'backslash') {
        ctx.moveTo(x, 0);
        ctx.lineTo(x + barW, 0);
        ctx.lineTo(x + barW + s * 0.85, s);
        ctx.lineTo(x + s * 0.85, s);
      } else {
        ctx.moveTo(x, s);
        ctx.lineTo(x + barW, s);
        ctx.lineTo(x + barW + s * 0.85, 0);
        ctx.lineTo(x + s * 0.85, 0);
      }
      ctx.closePath();
      ctx.fill();
    };
    drawBar(col.ctx);
    drawBar(rgh.ctx);
  }

  // Scratched bare steel wear
  for (let i = 0; i < 240; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const w = 3 + rand() * 14;
    const h = 1.5 + rand() * 5;
    col.ctx.fillStyle = rand() > 0.3 ? '#9da2a8' : '#707479';
    col.ctx.fillRect(x, y, w, h);
    hgt.ctx.fillStyle = '#5c5c5c';
    hgt.ctx.fillRect(x, y, w, h);
    rgh.ctx.fillStyle = '#444444';
    rgh.ctx.fillRect(x, y, w, h);
    met.ctx.fillStyle = '#e0e0e0';
    met.ctx.fillRect(x, y, w, h);
  }

  // Corner machined bolts
  for (const rx of [24, s - 24]) {
    for (const ry of [24, s - 24]) {
      hgt.ctx.fillStyle = '#f0f0f0';
      hgt.ctx.beginPath(); hgt.ctx.arc(rx, ry, 7, 0, Math.PI * 2); hgt.ctx.fill();
      col.ctx.fillStyle = '#8b9096';
      col.ctx.beginPath(); col.ctx.arc(rx, ry, 7, 0, Math.PI * 2); col.ctx.fill();
      rgh.ctx.fillStyle = '#424242';
      rgh.ctx.beginPath(); rgh.ctx.arc(rx, ry, 7, 0, Math.PI * 2); rgh.ctx.fill();
      met.ctx.fillStyle = '#ececec';
      met.ctx.beginPath(); met.ctx.arc(rx, ry, 7, 0, Math.PI * 2); met.ctx.fill();
    }
  }

  return {
    map: wrapCanvasTex(col.canvas, true),
    normalMap: heightCanvasToNormalTex(hgt.canvas, 2.8),
    roughnessMap: wrapCanvasTex(rgh.canvas, false),
    metalnessMap: wrapCanvasTex(met.canvas, false),
  };
}

/** Directional brushed forged steel PBR map set. */
function makeRealisticSteelPBR(baseHex = '#a6aab0', heatBlued = false): PBRMapSet {
  const s = 512;
  const col = makeRawCanvas(s);
  const hgt = makeRawCanvas(s);
  const rgh = makeRawCanvas(s);
  if (!col || !hgt || !rgh) {
    return { map: null, normalMap: null, roughnessMap: null, metalnessMap: null };
  }
  const rand = mulberry32(heatBlued ? 909 : 707);

  col.ctx.fillStyle = baseHex;
  col.ctx.fillRect(0, 0, s, s);
  hgt.ctx.fillStyle = '#808080';
  hgt.ctx.fillRect(0, 0, s, s);
  rgh.ctx.fillStyle = '#6c6c6c';
  rgh.ctx.fillRect(0, 0, s, s);

  // Subtle horizontal brushed-metal anisotropy lines
  for (let i = 0; i < 950; i++) {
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

  // Soft greasy oil mottling
  for (let i = 0; i < 120; i++) {
    const r = 14 + rand() * 40;
    const x = rand() * s;
    const y = rand() * s;
    const g = col.ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(32,34,38,0.16)');
    g.addColorStop(1, 'rgba(32,34,38,0)');
    col.ctx.fillStyle = g;
    col.ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  if (heatBlued) {
    // Thermal temper bands (straw → amber → violet → steel-blue) on plasma cutter barrel!
    const tg = col.ctx.createLinearGradient(0, 0, 0, s);
    tg.addColorStop(0.0, 'rgba(72,78,90,0.0)');
    tg.addColorStop(0.22, 'rgba(196,154,72,0.28)');
    tg.addColorStop(0.50, 'rgba(128,82,168,0.34)');
    tg.addColorStop(0.76, 'rgba(56,96,162,0.42)');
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

/** Realistic cross-hatched braided steel/rubber hydraulic hose PBR maps. */
function makeRealisticHosePBR(): PBRMapSet {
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

  // Ribbed corrugation rings + faint braided wire weave
  for (let x = 0; x < s; x += 22) {
    col.ctx.fillStyle = '#5a5652';
    col.ctx.fillRect(x, 0, 10, s);
    hgt.ctx.fillStyle = '#dcdcdc';
    hgt.ctx.fillRect(x + 1, 0, 8, s);
    rgh.ctx.fillStyle = '#707070';
    rgh.ctx.fillRect(x, 0, 10, s);
  }
  col.ctx.strokeStyle = 'rgba(130,130,134,0.24)';
  col.ctx.lineWidth = 2;
  for (let i = -s; i < s * 2; i += 16) {
    col.ctx.beginPath(); col.ctx.moveTo(i, 0); col.ctx.lineTo(i + s, s); col.ctx.stroke();
    col.ctx.beginPath(); col.ctx.moveTo(i, s); col.ctx.lineTo(i + s, 0); col.ctx.stroke();
  }

  return {
    map: wrapCanvasTex(col.canvas, true, 6, 1),
    normalMap: heightCanvasToNormalTex(hgt.canvas, 3.2, 6, 1),
    roughnessMap: wrapCanvasTex(rgh.canvas, false, 6, 1),
    metalnessMap: null,
  };
}

function extrudePoly(pts: [number, number][], depth: number, bevel = 0.024, bevelSeg = 1): THREE.ExtrudeGeometry {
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

function normalizeBoxUV(geo: THREE.BufferGeometry): THREE.BufferGeometry {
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

/** Convert indexed geometry to crisp non-indexed flat facets (eliminates pinched dark star-burst caps!). */
function makeFacetedGeo(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}

function makeSawBladeGeo(innerR = 0.052, outerR = 0.126, tipR = 0.152, teeth = 14, thickness = 0.028): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = a0 + (0.28 / teeth) * Math.PI * 2;
    const a2 = a0 + (0.58 / teeth) * Math.PI * 2;
    const a3 = a0 + (0.80 / teeth) * Math.PI * 2;
    if (i === 0) shape.moveTo(Math.cos(a0) * outerR, Math.sin(a0) * outerR);
    else shape.lineTo(Math.cos(a0) * outerR, Math.sin(a0) * outerR);
    shape.lineTo(Math.cos(a1) * tipR, Math.sin(a1) * tipR);
    shape.lineTo(Math.cos(a2) * outerR * 1.05, Math.sin(a2) * outerR * 1.05);
    shape.lineTo(Math.cos(a3) * outerR * 0.96, Math.sin(a3) * outerR * 0.96);
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 1,
  });
  geo.center();
  return geo;
}

function makeBevelArmor(w: number, h: number, d: number, topTaper = 0.88, bevel = 0.024): THREE.BufferGeometry {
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

function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material | THREE.Material[],
  opts: { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; cast?: boolean } = {},
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
  m.rotation.set(opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0);
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addTube(parent: THREE.Object3D, pts: [number, number, number][], radius: number, mat: THREE.Material, seg = 22, rad = 10): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, seg, radius, rad, false);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function buildRiggerB(options: RiggerBOptions = {}): RiggerBRig {
  const isRealistic = options.style === 'realistic';
  const root = new THREE.Group();
  root.name = 'rigger_b';

  const texList: THREE.Texture[] = [];
  const keepTex = <T extends THREE.Texture | null>(t: T): T => { if (t) texList.push(t); return t; };
  const keepSet = (s: PBRMapSet): PBRMapSet => {
    keepTex(s.map);
    keepTex(s.normalMap);
    keepTex(s.roughnessMap);
    keepTex(s.metalnessMap);
    return s;
  };

  let matOrange: THREE.Material;
  let matOrangeB: THREE.Material;
  let matHazBack: THREE.Material;
  let matHazSlash: THREE.Material;
  let matSteel: THREE.Material;
  let matDarkSteel: THREE.Material;
  let matCutterSteel: THREE.Material;
  let matCanTint: THREE.Material;
  let matPivot: THREE.Material;
  let matRod: THREE.Material;
  let matGrate: THREE.Material;
  let matHose: THREE.Material;
  let matCanister: THREE.Material;
  let matCrystal: THREE.Material;
  let matVisor: THREE.Material;
  let matLed: THREE.Material;
  let matPlasma: THREE.Material;
  let matLensGlass: THREE.Material | null = null;
  let matLensPupil: THREE.Material | null = null;

  const visorTex = keepTex(makeVisorTex());
  const magTex = keepTex(makeDustyMagentaTex());
  const cryTex = keepTex(makeCrystalTex());
  const plaTex = keepTex(makeAmberPlasmaTex());
  const grateTex = keepTex(makeGrateTex());

  if (isRealistic) {
    const enA = keepSet(makeRealisticEnamelPBR(101, '#c8862d', '#b57222', '#8e5415'));
    const enB = keepSet(makeRealisticEnamelPBR(209, '#bf7d28', '#ac691e', '#864e12'));
    const hzBack = keepSet(makeRealisticHazardPBR('backslash', 4));
    const hzSlash = keepSet(makeRealisticHazardPBR('slash', 4));
    const stMain = keepSet(makeRealisticSteelPBR('#a6aab0', false));
    const stDark = keepSet(makeRealisticSteelPBR('#62676f', false));
    const stCut = keepSet(makeRealisticSteelPBR('#8f949d', true));
    const hosePBR = keepSet(makeRealisticHosePBR());

    matOrange = new THREE.MeshPhysicalMaterial({
      map: enA.map, normalMap: enA.normalMap, normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: enA.roughnessMap, metalnessMap: enA.metalnessMap,
      color: enA.map ? '#ffffff' : '#b57222', roughness: 1.0, metalness: 1.0,
      clearcoat: 0.14, clearcoatRoughness: 0.55,
    });
    matOrangeB = new THREE.MeshPhysicalMaterial({
      map: enB.map, normalMap: enB.normalMap, normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: enB.roughnessMap, metalnessMap: enB.metalnessMap,
      color: enB.map ? '#ffffff' : '#ac691e', roughness: 1.0, metalness: 1.0,
      clearcoat: 0.14, clearcoatRoughness: 0.55,
    });
    matHazBack = new THREE.MeshPhysicalMaterial({
      map: hzBack.map, normalMap: hzBack.normalMap, normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: hzBack.roughnessMap, metalnessMap: hzBack.metalnessMap,
      color: hzBack.map ? '#ffffff' : '#d8aa2d', roughness: 1.0, metalness: 1.0,
      clearcoat: 0.10, clearcoatRoughness: 0.62,
    });
    matHazSlash = new THREE.MeshPhysicalMaterial({
      map: hzSlash.map, normalMap: hzSlash.normalMap, normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: hzSlash.roughnessMap, metalnessMap: hzSlash.metalnessMap,
      color: hzSlash.map ? '#ffffff' : '#d8aa2d', roughness: 1.0, metalness: 1.0,
      clearcoat: 0.10, clearcoatRoughness: 0.62,
    });
    matSteel = new THREE.MeshStandardMaterial({
      map: stMain.map, normalMap: stMain.normalMap, normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: stMain.roughnessMap, color: '#ffffff', roughness: 0.92, metalness: 0.86,
    });
    matDarkSteel = new THREE.MeshStandardMaterial({
      map: stDark.map, normalMap: stDark.normalMap, normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: stDark.roughnessMap, color: '#ffffff', roughness: 0.96, metalness: 0.82,
    });
    matCutterSteel = new THREE.MeshStandardMaterial({
      map: stCut.map, normalMap: stCut.normalMap, normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: stCut.roughnessMap, color: '#ffffff', roughness: 0.85, metalness: 0.90,
    });
    matCanTint = new THREE.MeshPhysicalMaterial({
      color: '#7f3e5f', roughness: 0.34, metalness: 0.56, clearcoat: 0.45, clearcoatRoughness: 0.25,
    });
    matPivot = new THREE.MeshStandardMaterial({ color: '#b4b9c2', roughness: 0.26, metalness: 0.92 });
    matRod = new THREE.MeshStandardMaterial({ color: '#e6e9ee', roughness: 0.12, metalness: 0.96 });
    matGrate = new THREE.MeshStandardMaterial({
      map: grateTex, normalMap: stDark.normalMap, color: grateTex ? '#7c8188' : '#565b62',
      roughness: 0.46, metalness: 0.82,
    });
    matHose = new THREE.MeshStandardMaterial({
      map: hosePBR.map, normalMap: hosePBR.normalMap, normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: hosePBR.roughnessMap, color: '#ffffff', roughness: 0.95, metalness: 0.34,
    });
    matCanister = new THREE.MeshPhysicalMaterial({
      map: magTex, normalMap: stMain.normalMap, normalScale: new THREE.Vector2(0.35, 0.35),
      color: magTex ? '#d48ab0' : '#a84f7c', roughness: 0.34, metalness: 0.52,
      clearcoat: 0.48, clearcoatRoughness: 0.24,
    });
    matCrystal = new THREE.MeshPhysicalMaterial({
      color: '#4fdbe2', emissive: '#0c5560', emissiveIntensity: 0.32,
      roughness: 0.12, metalness: 0.02,
      transmission: 0.52, thickness: 0.45, ior: 1.55,
      attenuationColor: new THREE.Color('#16929e'), attenuationDistance: 0.65,
      clearcoat: 0.85, clearcoatRoughness: 0.08,
      flatShading: true,
    });
    matVisor = new THREE.MeshStandardMaterial({
      map: visorTex, emissiveMap: visorTex, color: '#22c8d8', emissive: '#3ef2ff',
      emissiveIntensity: 1.8, roughness: 0.16, metalness: 0.25,
    });
    matLensPupil = new THREE.MeshPhysicalMaterial({
      color: '#06131a', roughness: 0.06, metalness: 0.85, clearcoat: 1.0,
    });
    matLensGlass = new THREE.MeshPhysicalMaterial({
      color: '#e8fdff', roughness: 0.04, metalness: 0.0,
      transmission: 0.72, ior: 1.52, thickness: 0.06,
      clearcoat: 1.0, clearcoatRoughness: 0.04, reflectivity: 0.95,
      transparent: true, opacity: 1.0,
    });
    matLed = new THREE.MeshStandardMaterial({
      color: '#8af55a', emissive: '#64ef3c', emissiveIntensity: 1.6, roughness: 0.2,
    });
    matPlasma = new THREE.MeshStandardMaterial({
      map: plaTex, emissiveMap: plaTex, color: '#ffbb5c', emissive: '#ff8e1a',
      emissiveIntensity: 2.1, roughness: 0.22, metalness: 0.0,
    });
  } else {
    // UNIFIED warm muted ochre-amber industrial enamel across torso, limbs, AND upper arms!
    const orangeA = keepTex(makeOchreEnamel(101, true, '#daa45c', '#c48a3b', '#a06924'));
    const orangeB = keepTex(makeOchreEnamel(209, true, '#d49c52', '#be8436', '#9a6320'));
    const hazardBackslash = keepTex(makeHazardPanel('backslash', 4));
    const hazardSlash = keepTex(makeHazardPanel('slash', 4));
    const pewTex = keepTex(makePewterTex());
    const hoseTex = keepTex(makeHoseTex());

    matOrange = new THREE.MeshStandardMaterial({ map: orangeA, color: orangeA ? '#ffffff' : '#c48a3b', roughness: 0.84, metalness: 0.05 });
    matOrangeB = new THREE.MeshStandardMaterial({ map: orangeB, color: orangeB ? '#ffffff' : '#be8436', roughness: 0.84, metalness: 0.05 });
    matHazBack = new THREE.MeshStandardMaterial({ map: hazardBackslash, color: hazardBackslash ? '#ffffff' : '#e0b42c', roughness: 0.74, metalness: 0.06 });
    matHazSlash = new THREE.MeshStandardMaterial({ map: hazardSlash, color: hazardSlash ? '#ffffff' : '#e0b42c', roughness: 0.74, metalness: 0.06 });

    // Calibrated weathered pewter-gunmetal (prevents double-linearized crushed black!)
    matSteel = new THREE.MeshStandardMaterial({ map: pewTex, color: '#c2bcb2', roughness: 0.52, metalness: 0.22 });
    matDarkSteel = new THREE.MeshStandardMaterial({ map: pewTex, color: '#90897e', roughness: 0.58, metalness: 0.18 });
    matCutterSteel = matDarkSteel;
    matCanTint = new THREE.MeshStandardMaterial({ color: '#945b78', roughness: 0.58, metalness: 0.12 });
    matPivot = new THREE.MeshStandardMaterial({ color: '#aba49a', roughness: 0.48, metalness: 0.28 });
    matRod = new THREE.MeshStandardMaterial({ color: '#d5d0c6', roughness: 0.34, metalness: 0.42 });
    matGrate = new THREE.MeshStandardMaterial({ map: grateTex, color: grateTex ? '#ccc7bc' : '#7a756c', roughness: 0.64, metalness: 0.20 });
    matHose = new THREE.MeshStandardMaterial({ map: hoseTex, color: hoseTex ? '#ffffff' : '#8e7c72', roughness: 0.76, metalness: 0.08 });
    matCanister = new THREE.MeshStandardMaterial({ map: magTex, color: magTex ? '#ffffff' : '#b5608a', roughness: 0.52, metalness: 0.14 });
    matCrystal = new THREE.MeshStandardMaterial({
      map: cryTex,
      color: cryTex ? '#8cf0f2' : '#5ae0e6',
      emissive: '#1e9ca8',
      emissiveIntensity: 0.42,
      roughness: 0.36,
      metalness: 0.04,
      flatShading: true,
      transparent: true,
      opacity: 0.96,
    });
    matVisor = new THREE.MeshBasicMaterial({ map: visorTex, color: visorTex ? '#ffffff' : '#45e8f0' });
    matLed = new THREE.MeshBasicMaterial({ color: '#a4d958' }); // muted recessed yellow-green indicator
    matPlasma = new THREE.MeshStandardMaterial({
      map: plaTex,
      emissiveMap: plaTex,
      color: '#ffba52',
      emissive: '#ff9628',
      emissiveIntensity: 1.05,
      roughness: 0.25,
      metalness: 0.0,
    });
  }

  const pistons: PistonLink[] = [];
  function createPiston(anchorA: THREE.Object3D, anchorB: THREE.Object3D, bR = 0.044, rR = 0.026): void {
    const group = new THREE.Group();
    group.name = 'piston';
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(bR, bR, 1, 12), matDarkSteel);
    barrel.castShadow = true;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(bR * 1.22, bR * 1.22, 0.04, 12), matSteel);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(rR, rR, 1, 10), matRod);
    rod.castShadow = true;
    group.add(barrel, collar, rod);
    root.add(group);
    pistons.push({ anchorA, anchorB, barrel, collar, rod, group });
  }

  function makeAnchor(parent: THREE.Object3D, x: number, y: number, z: number, r = 0.044): THREE.Object3D {
    const a = new THREE.Group();
    a.position.set(x, y, z);
    addMesh(a, new THREE.CylinderGeometry(r, r, 0.056, 10), matSteel, { rz: Math.PI / 2 });
    parent.add(a);
    return a;
  }

  // ---------- PELVIS ----------
  const pelvis = new THREE.Group();
  pelvis.name = 'pelvis';
  pelvis.position.set(0, 0.96, 0.0);
  root.add(pelvis);

  addMesh(pelvis, makeBevelArmor(0.36, 0.26, 0.34, 1.08, 0.028), matOrange);
  addMesh(pelvis, makeBevelArmor(0.22, 0.20, 0.13, 1.15, 0.022), matSteel, { y: -0.02, z: 0.15, rx: 0.1 });
  addMesh(pelvis, makeBevelArmor(0.24, 0.18, 0.11, 1.10, 0.020), matSteel, { y: -0.02, z: -0.15 });
  addMesh(pelvis, new THREE.CylinderGeometry(0.115, 0.115, 0.84, 20), matDarkSteel, { rz: Math.PI / 2, y: 0.04 });
  for (const s of [-1, 1]) {
    addMesh(pelvis, new THREE.CylinderGeometry(0.165, 0.165, 0.13, 20), matSteel, { x: s * 0.35, y: 0.04, rz: Math.PI / 2 });
    addMesh(pelvis, new THREE.CylinderGeometry(0.105, 0.105, 0.16, 16), matDarkSteel, { x: s * 0.35, y: 0.04, rz: Math.PI / 2 });
    addMesh(pelvis, new THREE.CylinderGeometry(0.055, 0.055, 0.18, 12), matPivot, { x: s * 0.35, y: 0.04, rz: Math.PI / 2 });
  }

  // ---------- LEGS (front + outer-side + rear UNOBSTRUCTED hazard stripes & flared rock-gripping feet!) ----------
  function buildLeg(side: -1 | 1): { thigh: THREE.Group; shin: THREE.Group; foot: THREE.Group } {
    const thigh = new THREE.Group();
    thigh.name = side < 0 ? 'thighR' : 'thighL';
    pelvis.add(thigh);
    thigh.position.set(side * 0.44, 0.02, 0.0);

    addMesh(thigh, makeBevelArmor(0.30, 0.46, 0.31, 1.08, 0.03), matOrange, { y: -0.21 });
    // Sleek FRONT hazard panel
    addMesh(thigh, normalizeBoxUV(extrudePoly([[-0.10, -0.095], [0.10, -0.095], [0.108, 0.095], [-0.108, 0.095]], 0.022, 0.005)), matHazSlash, {
      y: -0.17, z: 0.156,
    });
    // OUTER LATERAL hazard panel (fixes missing stripe in 270° Left & 090° Right!)
    addMesh(thigh, normalizeBoxUV(extrudePoly([[-0.10, -0.095], [0.10, -0.095], [0.106, 0.095], [-0.106, 0.095]], 0.020, 0.005)), side > 0 ? matHazSlash : matHazBack, {
      x: side * 0.152, y: -0.17, z: 0.01, ry: side > 0 ? Math.PI / 2 : -Math.PI / 2,
    });
    // REAR hazard panel (placed cleanly above lower piston anchor so ZERO rod crosses it!)
    addMesh(thigh, normalizeBoxUV(extrudePoly([[-0.10, -0.095], [0.10, -0.095], [0.108, 0.095], [-0.108, 0.095]], 0.022, 0.005)), matHazSlash, {
      y: -0.13, z: -0.158, ry: Math.PI,
    });
    // Outer hip bolted hinge hub
    addMesh(thigh, new THREE.CylinderGeometry(0.068, 0.068, 0.045, 16), matSteel, { x: side * 0.158, y: -0.05, z: -0.05, rz: Math.PI / 2 });
    addMesh(thigh, new THREE.CylinderGeometry(0.036, 0.036, 0.062, 12), matPivot, { x: side * 0.158, y: -0.05, z: -0.05, rz: Math.PI / 2 });

    // Rear thigh piston tucked tightly inside lower back of thigh (no stray rod in 090° & unobstructed stripe in 180°!)
    const hipA = makeAnchor(thigh, 0, -0.27, -0.165, 0.038);

    const shin = new THREE.Group();
    shin.name = side < 0 ? 'shinR' : 'shinL';
    shin.position.set(side * 0.02, -0.45, 0.02);
    thigh.add(shin);

    addMesh(shin, new THREE.CylinderGeometry(0.122, 0.122, 0.32, 20), matDarkSteel, { rz: Math.PI / 2 });
    addMesh(shin, new THREE.CylinderGeometry(0.082, 0.082, 0.345, 16), matSteel, { rz: Math.PI / 2 });
    addMesh(shin, new THREE.CylinderGeometry(0.042, 0.042, 0.365, 12), matPivot, { rz: Math.PI / 2 });
    // Sleeker chamfered kneecap (less bulky pasted block!)
    addMesh(shin, makeBevelArmor(0.21, 0.16, 0.095, 0.84, 0.020), matOrangeB, { y: 0.02, z: 0.132, rx: -0.1 });

    const kneeTopB = makeAnchor(shin, 0, -0.02, -0.155, 0.036);
    const kneeBotA = makeAnchor(shin, 0, -0.07, -0.165, 0.040);
    createPiston(hipA, kneeTopB, 0.038, 0.022);

    addMesh(shin, makeBevelArmor(0.25, 0.44, 0.26, 0.86, 0.028), matOrangeB, { y: -0.22 });
    addMesh(shin, new THREE.CylinderGeometry(0.066, 0.066, 0.048, 16), matSteel, { x: side * 0.132, y: -0.24, rz: Math.PI / 2 });
    addMesh(shin, new THREE.CylinderGeometry(0.035, 0.035, 0.062, 12), matPivot, { x: side * 0.132, y: -0.24, rz: Math.PI / 2 });

    const foot = new THREE.Group();
    foot.name = side < 0 ? 'footR' : 'footL';
    foot.position.set(0, -0.44, 0.0);
    shin.add(foot);

    const ankleB = makeAnchor(foot, 0, 0.04, -0.145, 0.038);
    createPiston(kneeBotA, ankleB, 0.040, 0.024);

    // Armored pewter ankle collar & broad flat-topped beveled armored steel boot toes
    addMesh(foot, makeBevelArmor(0.26, 0.14, 0.25, 0.88, 0.022), matSteel, { y: 0.07, z: -0.01 });
    addMesh(foot, new THREE.CylinderGeometry(0.088, 0.088, 0.29, 18), matDarkSteel, { y: 0.06, z: -0.02, rz: Math.PI / 2 });
    addMesh(foot, makeBevelArmor(0.33, 0.092, 0.28, 0.94, 0.016), matDarkSteel, { y: -0.01, z: 0.0 });
    // 2 chunky beveled armored front boot toes + recessed center knuckle
    for (const s of [-1, 1]) {
      addMesh(foot, makeBevelArmor(0.148, 0.098, 0.22, 0.80, 0.016), matSteel, { x: s * 0.125, y: -0.012, z: 0.175, ry: s * 0.24 });
      addMesh(foot, new THREE.BoxGeometry(0.136, 0.026, 0.19), matDarkSteel, { x: s * 0.125, y: -0.048, z: 0.182, ry: s * 0.24 });
    }
    addMesh(foot, makeBevelArmor(0.11, 0.078, 0.16, 0.85, 0.012), matDarkSteel, { x: 0, y: -0.022, z: 0.145 });
    addMesh(foot, makeBevelArmor(0.25, 0.094, 0.21, 0.80, 0.016), matSteel, { y: -0.014, z: -0.165 });
    return { thigh, shin, foot };
  }

  const legR = buildLeg(-1);
  const legL = buildLeg(1);

  // ---------- WAIST SPINE (BEEFIER ARMORED COLLAR + THICK RIBBED HOSES!) ----------
  const waist = new THREE.Group();
  waist.name = 'waist';
  waist.position.set(0, 0.18, 0.0);
  pelvis.add(waist);

  addMesh(waist, new THREE.CylinderGeometry(0.23, 0.20, 0.34, 20), matDarkSteel, { y: 0.08 });
  addMesh(waist, new THREE.CylinderGeometry(0.26, 0.26, 0.075, 18), matSteel, { y: 0.09 });
  const wA: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    wA.push(makeAnchor(pelvis, s * 0.17, 0.10, 0.13, 0.034));
    wA.push(makeAnchor(pelvis, s * 0.17, 0.10, -0.13, 0.034));
  }

  // ---------- TORSO (SLIGHTLY NARROWER FOR TOP-DOWN LEGS + UPPER-BACK LOUVERS + HATCHES!) ----------
  const torso = new THREE.Group();
  torso.name = 'torso';
  torso.position.set(0, 0.44, 0.04);
  waist.add(torso);

  createPiston(wA[0]!, makeAnchor(torso, -0.20, -0.22, 0.13, 0.032), 0.036, 0.022);
  createPiston(wA[1]!, makeAnchor(torso, -0.20, -0.22, -0.12, 0.032), 0.036, 0.022);
  createPiston(wA[2]!, makeAnchor(torso, 0.20, -0.22, 0.13, 0.032), 0.036, 0.022);
  createPiston(wA[3]!, makeAnchor(torso, 0.20, -0.22, -0.12, 0.032), 0.036, 0.022);

  // Slightly slimmer tapered hull -> exposes circular shoulder drums & Top-Down legs!
  addMesh(torso, makeBevelArmor(0.76, 0.54, 0.50, 1.12, 0.044), matOrange, { y: 0.04 });
  // Sculpted layered top-deck inspection hatches & collar vent trim (breaks up Top-Down flatness!)
  for (const s of [-1, 1]) {
    addMesh(torso, makeBevelArmor(0.18, 0.04, 0.20, 0.88, 0.01), matOrangeB, { x: s * 0.22, y: 0.305, z: -0.02 });
    addMesh(torso, new THREE.BoxGeometry(0.11, 0.022, 0.06), matDarkSteel, { x: s * 0.22, y: 0.322, z: -0.05 });
  }
  // Sculpted cantilevered front chest prow + sleek small fasteners + flush dark side vent boxes
  addMesh(torso, makeBevelArmor(0.52, 0.29, 0.22, 0.88, 0.030), matOrangeB, { y: 0.04, z: 0.21, rx: -0.14 });
  addMesh(torso, makeBevelArmor(0.32, 0.16, 0.06, 0.86, 0.016), matOrange, { y: 0.04, z: 0.31, rx: -0.14 });
  for (const sx of [-0.11, 0.11]) {
    addMesh(torso, new THREE.CylinderGeometry(0.011, 0.011, 0.016, 8), matSteel, { x: sx, y: 0.08, z: 0.335, rx: Math.PI / 2 });
    addMesh(torso, new THREE.CylinderGeometry(0.011, 0.011, 0.016, 8), matSteel, { x: sx, y: -0.01, z: 0.345, rx: Math.PI / 2 });
  }
  for (const s of [-1, 1]) {
    addMesh(torso, makeBevelArmor(0.09, 0.17, 0.09, 0.9, 0.012), matDarkSteel, { x: s * 0.35, y: 0.04, z: 0.235 });
    for (const ly of [-0.038, 0.0, 0.038]) {
      addMesh(torso, new THREE.BoxGeometry(0.068, 0.012, 0.018), matSteel, { x: s * 0.35, y: 0.04 + ly, z: 0.28 });
    }
  }
  // Upper-back stepped armor plate with dual recessed dark louver vents (135°/180°/225°!)
  addMesh(torso, makeBevelArmor(0.56, 0.20, 0.12, 0.92, 0.02), matOrangeB, { y: 0.16, z: -0.25 });
  for (const s of [-1, 1]) {
    addMesh(torso, new THREE.BoxGeometry(0.15, 0.095, 0.04), matDarkSteel, { x: s * 0.16, y: 0.16, z: -0.31 });
    for (const ly of [-0.026, 0.0, 0.026]) {
      addMesh(torso, new THREE.BoxGeometry(0.135, 0.013, 0.048), matSteel, { x: s * 0.16, y: 0.16 + ly, z: -0.315 });
    }
  }
  // Flanking grey side chest sensor/vent pods
  for (const s of [-1, 1]) {
    addMesh(torso, makeBevelArmor(0.085, 0.15, 0.20, 0.88, 0.016), matSteel, { x: s * 0.38, y: 0.02, z: 0.10 });
  }
  // Lower central steel grille housing + rigid angular bolted U-bumper
  addMesh(torso, makeBevelArmor(0.36, 0.17, 0.19, 0.92, 0.020), matSteel, { y: -0.16, z: 0.18 });
  addMesh(torso, new THREE.BoxGeometry(0.26, 0.085, 0.06), matDarkSteel, { y: -0.16, z: 0.265 });
  for (const s of [-1, 1]) {
    addMesh(torso, makeBevelArmor(0.082, 0.082, 0.11, 0.9, 0.014), matSteel, { x: s * 0.21, y: -0.08, z: 0.265 });
    addMesh(torso, new THREE.CylinderGeometry(0.028, 0.028, 0.16, 10), matDarkSteel, { x: s * 0.21, y: -0.16, z: 0.315 });
  }
  addMesh(torso, new THREE.CylinderGeometry(0.028, 0.028, 0.44, 10), matSteel, { y: -0.235, z: 0.315, rz: Math.PI / 2 });

  // Beefy symmetric waist ribbed hoses into bolted flanges
  for (const s of [-1, 1]) {
    addMesh(torso, new THREE.CylinderGeometry(0.06, 0.06, 0.065, 14), matSteel, { x: s * 0.30, y: -0.14, z: 0.12, rz: Math.PI / 2 });
    addTube(torso, [
      [s * 0.31, -0.14, 0.11],
      [s * 0.40, -0.18, -0.05],
      [s * 0.33, -0.16, -0.24],
      [s * 0.21, -0.10, -0.29],
    ], 0.048, matHose, 22, 12);
  }

  // Smooth curved tubular pewter-steel shoulder grab-handle roll-bar arches
  for (const s of [-1, 1]) {
    addMesh(torso, new THREE.CylinderGeometry(0.042, 0.048, 0.032, 12), matSteel, { x: s * 0.26, y: 0.32, z: 0.20 });
    addMesh(torso, new THREE.CylinderGeometry(0.042, 0.048, 0.032, 12), matSteel, { x: s * 0.26, y: 0.32, z: -0.09 });
    addTube(torso, [
      [s * 0.26, 0.32, 0.20],
      [s * 0.26, 0.45, 0.17],
      [s * 0.26, 0.49, 0.055],
      [s * 0.26, 0.45, -0.06],
      [s * 0.26, 0.32, -0.09],
    ], 0.026, matSteel, 24, 12);
  }

  // ---------- HEAD (SEATED ON RIBBED NECK COLLAR, DOME VISIBLE IN 180°, CIRCULAR BEZEL!) ----------
  // Ribbed dark-pewter cylindrical neck collar (slightly taller so head dome clears cage cleanly in 180°!)
  addMesh(torso, new THREE.CylinderGeometry(0.112, 0.128, 0.22, 16), matDarkSteel, { y: 0.37, z: 0.16 });
  addMesh(torso, new THREE.CylinderGeometry(0.135, 0.135, 0.038, 16), matSteel, { y: 0.39, z: 0.16 });

  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.50, 0.21);
  torso.add(head);

  addMesh(head, makeBevelArmor(0.35, 0.29, 0.36, 0.86, 0.036), matOrange);
  // Recessed dark bezel + glowing cyan optic lens + machined circular steel lens ring (+ physical glass dome in realistic mode!)
  addMesh(head, makeBevelArmor(0.24, 0.19, 0.08, 0.92, 0.018), matDarkSteel, { y: 0.01, z: 0.155, rx: -0.18 });
  addMesh(head, new THREE.BoxGeometry(0.146, 0.142, 0.035), matVisor, { y: 0.014, z: 0.196, rx: -0.18, cast: false });
  addMesh(head, new THREE.TorusGeometry(0.064, 0.014, 10, 20), matSteel, { y: 0.014, z: 0.212, rx: -0.18 });
  if (isRealistic && matLensGlass && matLensPupil) {
    // Recessed optical aperture pupil + curved refractive glass dome
    addMesh(head, new THREE.CylinderGeometry(0.026, 0.026, 0.016, 20), matLensPupil, { y: 0.015, z: 0.212, rx: Math.PI / 2 - 0.18, cast: false });
    addMesh(head, new THREE.SphereGeometry(0.062, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.45), matLensGlass, { y: 0.014, z: 0.200, rx: Math.PI / 2 - 0.18, cast: false });
  }
  // Chin/jaw guard below bezel
  addMesh(head, makeBevelArmor(0.24, 0.072, 0.12, 0.82, 0.014), matDarkSteel, { y: -0.128, z: 0.152 });
  // Short retracted top brow cap
  addMesh(head, makeBevelArmor(0.31, 0.045, 0.05, 0.90, 0.010), matOrangeB, { y: 0.132, z: 0.158 });
  for (const s of [-1, 1]) {
    addMesh(head, new THREE.CylinderGeometry(0.088, 0.088, 0.085, 18), matSteel, { x: s * 0.18, rz: Math.PI / 2 });
    addMesh(head, new THREE.CylinderGeometry(0.048, 0.048, 0.105, 14), matDarkSteel, { x: s * 0.18, rz: Math.PI / 2 });
    addMesh(head, new THREE.CylinderGeometry(0.026, 0.026, 0.12, 12), matPivot, { x: s * 0.18, rz: Math.PI / 2 });
  }

  // ---------- SMOOTH FLANGED PEWTER REAR REACTOR DRUM ----------
  const reactor = new THREE.Group();
  reactor.name = 'reactor';
  reactor.position.set(0, -0.05, -0.29);
  torso.add(reactor);

  addMesh(reactor, makeBevelArmor(0.54, 0.21, 0.13, 0.94, 0.02), matDarkSteel, { z: 0.08 });
  addMesh(reactor, new THREE.CylinderGeometry(0.145, 0.145, 0.46, 24), matSteel, { rz: Math.PI / 2 });
  for (const s of [-1, 1]) {
    addMesh(reactor, new THREE.CylinderGeometry(0.158, 0.158, 0.048, 20), matDarkSteel, { x: s * 0.225, rz: Math.PI / 2 });
    addMesh(reactor, new THREE.CylinderGeometry(0.06, 0.06, 0.072, 14), matPivot, { x: s * 0.26, rz: Math.PI / 2 });
    // Subtle bolted end-cap fasteners around reactor flange
    for (let b = 0; b < 4; b++) {
      const ba = (b / 4) * Math.PI * 2 + Math.PI / 4;
      addMesh(reactor, new THREE.CylinderGeometry(0.015, 0.015, 0.056, 8), matRod, {
        x: s * 0.23, y: Math.sin(ba) * 0.105, z: Math.cos(ba) * 0.105, rz: Math.PI / 2,
      });
    }
    addMesh(torso, new THREE.CylinderGeometry(0.058, 0.058, 0.068, 14), matSteel, { x: s * 0.21, y: 0.16, z: -0.23, rx: Math.PI / 2 });
    addTube(torso, [
      [s * 0.26, -0.05, -0.29],
      [s * 0.35, 0.03, -0.28],
      [s * 0.32, 0.13, -0.25],
      [s * 0.21, 0.16, -0.23],
    ], 0.04, matHose, 22, 12);
  }

  // ---------- TUCKED 2×2 RIVETED PEWTER DORSAL CARGO RACK (LOWENED FOR 180° HEAD DOME REVEAL!) ----------
  const rack = new THREE.Group();
  rack.name = 'rack';
  rack.position.set(0, 0.22, -0.37);
  rack.rotation.x = -0.12;
  torso.add(rack);

  // Solid diagonal mounting brackets
  for (const s of [-1, 1]) {
    addMesh(rack, makeBevelArmor(0.095, 0.32, 0.19, 0.74, 0.016), matDarkSteel, { x: s * 0.28, y: -0.22, z: 0.12, rx: 0.32 });
  }

  const rw = 0.92;
  const rh = 0.39;
  const rd = 0.46;
  const bw = 0.046;
  addMesh(rack, makeBevelArmor(rw, 0.05, rd, 0.98, 0.012), matGrate, { y: -rh / 2 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addMesh(rack, makeBevelArmor(bw, rh, bw, 1.0, 0.008), matSteel, { x: sx * (rw / 2 - bw / 2), z: sz * (rd / 2 - bw / 2) });
    }
  }
  addMesh(rack, makeBevelArmor(bw, rh, bw, 1.0, 0.008), matDarkSteel, { x: 0, z: -rd / 2 + bw / 2 });
  for (const ry of [0.0, rh / 2 - bw / 2]) {
    for (const sz of [-1, 1]) {
      addMesh(rack, makeBevelArmor(rw, bw, bw, 1.0, 0.008), matSteel, { y: ry, z: sz * (rd / 2 - bw / 2) });
    }
    for (const sx of [-1, 1]) {
      addMesh(rack, makeBevelArmor(bw, bw, rd, 1.0, 0.008), matSteel, { x: sx * (rw / 2 - bw / 2), y: ry });
    }
  }

  // 2×2 canonical stacked horizontal dusty-magenta fuel canisters (4 total, flat recessed pewter-steel end-caps!)
  for (const sx of [-1, 1]) {
    for (const cy of [-0.09, 0.09]) {
      const cx = sx * 0.345;
      addMesh(rack, new THREE.CylinderGeometry(0.072, 0.072, 0.36, 22), matCanister, { x: cx, y: cy, rx: Math.PI / 2 });
      for (const sz of [-0.085, 0.085]) {
        addMesh(rack, new THREE.CylinderGeometry(0.078, 0.078, 0.024, 20), matDarkSteel, { x: cx, y: cy, z: sz, rx: Math.PI / 2 });
      }
      for (const cz of [-0.184, 0.184]) {
        addMesh(rack, new THREE.CylinderGeometry(0.075, 0.075, 0.028, 20), matSteel, { x: cx, y: cy, z: cz, rx: Math.PI / 2 });
        addMesh(rack, new THREE.CylinderGeometry(0.048, 0.048, 0.036, 14), cz > 0 ? matCanTint : matDarkSteel, { x: cx, y: cy, z: cz, rx: Math.PI / 2 });
      }
    }
  }

  // V-VALLEY non-indexed flat-shaded turquoise crystal cluster (tucked inside cage rails + head dome peeks above center in 180°!)
  const shards = [
    { x: -0.18, y: -0.11, z: 0.00,  r: 0.105, h: 0.58, rx: 0.06, rz: 0.26 },
    { x: 0.18,  y: -0.11, z: 0.00,  r: 0.104, h: 0.56, rx: 0.06, rz: -0.24 },
    { x: -0.14, y: -0.11, z: -0.08, r: 0.094, h: 0.55, rx: -0.10, rz: 0.18 },
    { x: 0.14,  y: -0.11, z: -0.08, r: 0.092, h: 0.53, rx: -0.10, rz: -0.16 },
    { x: -0.21, y: -0.11, z: 0.03,  r: 0.082, h: 0.48, rx: 0.10, rz: 0.28 },
    { x: 0.21,  y: -0.11, z: 0.03,  r: 0.082, h: 0.46, rx: 0.10, rz: -0.26 },
    { x: -0.07, y: -0.11, z: 0.01,  r: 0.096, h: 0.42, rx: 0.06, rz: 0.10 },
    { x: 0.07,  y: -0.11, z: 0.01,  r: 0.094, h: 0.40, rx: 0.06, rz: -0.10 },
    { x: 0.00,  y: -0.11, z: -0.06, r: 0.098, h: 0.36, rx: -0.06, rz: 0.02 },
    { x: 0.00,  y: -0.11, z: 0.02,  r: 0.086, h: 0.38, rx: 0.08, rz: -0.04 },
  ];
  for (const s of shards) {
    const cg = new THREE.Group();
    cg.position.set(s.x, s.y, s.z);
    cg.rotation.set(s.rx, 0.38, s.rz);
    const bodyH = s.h * 0.62;
    const tipH = s.h * 0.40;
    const body = addMesh(cg, makeFacetedGeo(new THREE.CylinderGeometry(s.r * 0.85, s.r, bodyH, 6)), matCrystal, { y: bodyH / 2 });
    const tip = addMesh(cg, makeFacetedGeo(new THREE.ConeGeometry(s.r * 0.85, tipH, 6)), matCrystal, { y: bodyH + tipH / 2 - 0.008 });
    body.userData.isCrystal = true;
    tip.userData.isCrystal = true;
    rack.add(cg);
  }

  // ---------- EXPOSED SHOULDER DRUMS & BROAD DIAGONAL HAZARD PAULDRONS ----------
  function buildShoulder(side: -1 | 1): THREE.Group {
    const sh = new THREE.Group();
    sh.name = side < 0 ? 'shoulderR' : 'shoulderL';
    sh.position.set(side * 0.63, 0.12, 0.0);
    torso.add(sh);

    // Clearly EXPOSED stepped circular riveted shoulder actuator drum between slim torso & pauldron!
    addMesh(sh, new THREE.CylinderGeometry(0.165, 0.165, 0.30, 20), matDarkSteel, { x: -side * 0.17, y: -0.04, rz: Math.PI / 2 });
    addMesh(sh, new THREE.CylinderGeometry(0.115, 0.115, 0.32, 16), matSteel, { x: -side * 0.17, y: -0.04, rz: Math.PI / 2 });
    addMesh(sh, new THREE.BoxGeometry(0.33, 0.024, 0.12), matDarkSteel, { x: -side * 0.17, y: -0.04 });

    const pGroup = new THREE.Group();
    pGroup.position.set(side * 0.04, -0.02, 0.0);
    pGroup.rotation.z = side * 0.16;
    sh.add(pGroup);

    // Full outer + top hazard stripe coverage! Left shoulder (+X) uses slash (///), right shoulder (-X) uses backslash (\\\)!
    const pw = 0.25;
    const ph = 0.26;
    const pd = 0.39;
    const mats = [
      side > 0 ? matHazSlash : matOrange, // +X outer left
      side < 0 ? matHazBack : matOrange,  // -X outer right
      side > 0 ? matHazSlash : matHazBack, // +Y full top panel hazard read for Top-Down!
      matOrange,
      matOrange,
      matOrange,
    ];
    addMesh(pGroup, new THREE.BoxGeometry(pw, ph, pd), mats);
    return sh;
  }

  // ---------- RIGHT ARM (-X): COMPACT AMBER PLASMA CUTTER + TWIN FORK CLEVIS + SUB-TANK ----------
  const shoulderR = buildShoulder(-1);
  const upperArmR = new THREE.Group();
  upperArmR.name = 'upperArmR';
  upperArmR.position.set(-0.08, -0.14, 0.0);
  shoulderR.add(upperArmR);

  // Unified orange enamel upper arm with dark gunmetal sleeve collar
  addMesh(upperArmR, makeBevelArmor(0.21, 0.27, 0.21, 0.92, 0.024), matOrange, { y: -0.10 });
  addMesh(upperArmR, new THREE.CylinderGeometry(0.118, 0.118, 0.25, 20), matSteel, { y: -0.26, rz: Math.PI / 2 });
  addMesh(upperArmR, new THREE.CylinderGeometry(0.064, 0.064, 0.275, 14), matPivot, { y: -0.26, rz: Math.PI / 2 });

  const forearmR = new THREE.Group();
  forearmR.name = 'forearmR';
  forearmR.position.set(-0.02, -0.28, 0.02);
  upperArmR.add(forearmR);

  addMesh(forearmR, makeBevelArmor(0.25, 0.30, 0.25, 0.88, 0.028), matOrange, { y: -0.14 });
  // Tiny recessed muted yellow-green status indicator bezel
  addMesh(forearmR, new THREE.BoxGeometry(0.036, 0.030, 0.022), matDarkSteel, { y: -0.25, z: 0.125 });
  addMesh(forearmR, new THREE.BoxGeometry(0.022, 0.016, 0.024), matLed, { y: -0.25, z: 0.130, cast: false });
  // Outer-side auxiliary coolant sub-tank canister (reads cleanly in 045°, 090°, 315°, AND Top-Down!)
  addMesh(forearmR, new THREE.CylinderGeometry(0.056, 0.056, 0.24, 16), matSteel, { x: -0.14, y: -0.16, z: -0.04 });
  addMesh(forearmR, new THREE.CylinderGeometry(0.062, 0.062, 0.036, 16), matDarkSteel, { x: -0.14, y: -0.06, z: -0.04 });
  addMesh(forearmR, new THREE.CylinderGeometry(0.062, 0.062, 0.036, 16), matDarkSteel, { x: -0.14, y: -0.26, z: -0.04 });

  addTube(upperArmR, [
    [-0.08, -0.10, -0.08],
    [-0.14, -0.26, -0.14],
    [-0.06, -0.38, -0.12],
  ], 0.024, matHose, 18, 10);

  const cutterR = new THREE.Group();
  cutterR.name = 'cutterR';
  cutterR.position.set(0, -0.32, 0);
  forearmR.add(cutterR);

  // Machined SOLID slotted pewter/heat-blued barrel pierced by 6 recessed golden-amber glowing slot bars!
  addMesh(cutterR, new THREE.CylinderGeometry(0.132, 0.122, 0.09, 20), matSteel, { y: -0.03 });
  addMesh(cutterR, new THREE.CylinderGeometry(0.105, 0.105, 0.28, 20), matCutterSteel, { y: -0.19 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    addMesh(cutterR, new THREE.BoxGeometry(0.024, 0.23, 0.032), matPlasma, {
      x: Math.cos(a) * 0.098, y: -0.19, z: Math.sin(a) * 0.098, ry: -a,
    });
  }
  addMesh(cutterR, new THREE.CylinderGeometry(0.125, 0.118, 0.055, 20), matSteel, { y: -0.34 });

  for (const fx of [-0.046, 0.046]) {
    addMesh(cutterR, makeBevelArmor(0.026, 0.17, 0.082, 0.72, 0.005), matSteel, { x: fx, y: -0.41 });
  }

  const sawWheel = new THREE.Group();
  sawWheel.name = 'sawWheel';
  sawWheel.position.set(0, -0.47, 0);
  sawWheel.rotation.y = Math.PI / 2;
  cutterR.add(sawWheel);

  addMesh(sawWheel, makeSawBladeGeo(0.050, 0.118, 0.142, 14, 0.028), matRod);
  addMesh(sawWheel, new THREE.CylinderGeometry(0.068, 0.068, 0.105, 16), matSteel, { rx: Math.PI / 2 });
  addMesh(sawWheel, new THREE.CylinderGeometry(0.036, 0.036, 0.118, 12), matPivot, { rx: Math.PI / 2 });

  // ---------- LEFT ARM (+X): CLEAN BEVELED FOREARM + OPEN CURVED 5-DIGIT PEWTER CLAW ----------
  const shoulderL = buildShoulder(1);
  addMesh(torso, new THREE.CylinderGeometry(0.054, 0.054, 0.065, 14), matSteel, { x: 0.34, y: 0.04, z: -0.20, rx: Math.PI / 2 });
  addTube(torso, [
    [0.34, 0.04, -0.20],
    [0.52, 0.02, -0.20],
    [0.62, -0.08, -0.14],
    [0.67, -0.18, -0.05],
  ], 0.034, matHose, 22, 12);

  const upperArmL = new THREE.Group();
  upperArmL.name = 'upperArmL';
  upperArmL.position.set(0.08, -0.14, 0.0);
  shoulderL.add(upperArmL);

  addMesh(upperArmL, makeBevelArmor(0.21, 0.27, 0.21, 0.92, 0.024), matOrange, { y: -0.10 });
  addMesh(upperArmL, new THREE.CylinderGeometry(0.118, 0.118, 0.25, 20), matSteel, { y: -0.26, rz: Math.PI / 2 });
  addMesh(upperArmL, new THREE.CylinderGeometry(0.064, 0.064, 0.275, 14), matPivot, { y: -0.26, rz: Math.PI / 2 });

  addTube(upperArmL, [
    [0.10, -0.08, -0.08],
    [0.14, -0.24, -0.10],
    [0.10, -0.40, -0.04],
  ], 0.024, matHose, 18, 10);

  const forearmL = new THREE.Group();
  forearmL.name = 'forearmL';
  forearmL.position.set(0.02, -0.28, 0.02);
  upperArmL.add(forearmL);

  // Clean chamfered forearm (removed awkward extra pasted slab!) + dark steel wrist cuff
  addMesh(forearmL, makeBevelArmor(0.26, 0.36, 0.26, 0.86, 0.030), matOrange, { y: -0.16 });
  addMesh(forearmL, new THREE.CylinderGeometry(0.125, 0.115, 0.095, 18), matSteel, { y: -0.37 });

  const handL = new THREE.Group();
  handL.name = 'handL';
  handL.position.set(0, -0.44, 0.02);
  forearmL.add(handL);

  addMesh(handL, makeBevelArmor(0.26, 0.16, 0.16, 0.9, 0.022), matSteel, { y: -0.05 });
  addMesh(handL, new THREE.CylinderGeometry(0.046, 0.046, 0.27, 14), matDarkSteel, { y: -0.11, z: 0.02, rz: Math.PI / 2 });

  const fingersL: { base: THREE.Group; tip: THREE.Group }[] = [];
  const fOff = [-0.10, -0.034, 0.034, 0.10];
  const fLen = [0.145, 0.172, 0.165, 0.135];
  for (let i = 0; i < 4; i++) {
    const base = new THREE.Group();
    base.name = `fingerL_${i}`;
    base.position.set(fOff[i]!, -0.11, 0.02);
    handL.add(base);
    addMesh(base, makeBevelArmor(0.062, fLen[i]! * 0.70, 0.076, 0.9, 0.014), matDarkSteel, { y: -fLen[i]! * 0.30 });
    const tip = new THREE.Group();
    tip.position.set(0, -fLen[i]! * 0.56, 0.008);
    base.add(tip);
    addMesh(tip, makeBevelArmor(0.052, fLen[i]! * 0.64, 0.066, 0.76, 0.012), matSteel, { y: -fLen[i]! * 0.26 });
    fingersL.push({ base, tip });
  }
  const tBase = new THREE.Group();
  tBase.name = 'thumbL';
  tBase.position.set(-0.135, -0.06, 0.065);
  handL.add(tBase);
  addMesh(tBase, makeBevelArmor(0.066, 0.128, 0.078, 0.88, 0.014), matDarkSteel, { y: -0.048 });
  const tTip = new THREE.Group();
  tTip.position.set(0, -0.102, 0.006);
  tBase.add(tTip);
  addMesh(tTip, makeBevelArmor(0.056, 0.104, 0.066, 0.76, 0.012), matSteel, { y: -0.042 });
  const thumbL = { base: tBase, tip: tTip };

  // ---------- ATTACHMENTS ----------
  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';
  muzzle.position.set(0, -0.52, 0.12);
  cutterR.add(muzzle);

  const carry = new THREE.Object3D();
  carry.name = 'carry';
  carry.position.set(0, 0.14, 0.0);
  rack.add(carry);

  const selection_ring = new THREE.Object3D();
  selection_ring.name = 'selection_ring';
  selection_ring.position.set(0, 0, 0);
  root.add(selection_ring);

  const updatePistons = () => {
    root.updateMatrixWorld(true);
    for (const p of pistons) {
      p.anchorA.getWorldPosition(_pA);
      p.anchorB.getWorldPosition(_pB);
      root.worldToLocal(_pA);
      root.worldToLocal(_pB);
      _dir.subVectors(_pB, _pA);
      const len = Math.max(0.05, _dir.length());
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

  const setPose = (pose: RiggerBPose) => {
    pelvis.position.set(0, 0.96, 0.0);
    pelvis.rotation.set(0, 0, 0);
    waist.rotation.set(0.05, 0, 0);
    torso.rotation.set(0, 0, 0);
    head.rotation.set(-0.04, 0, 0);

    // Balanced natural stance -> clean 090°/270° profile AND strong elevated Top-Down leg read!
    legR.thigh.rotation.set(-0.36, 0.24, -0.12);
    legR.shin.rotation.set(0.60, 0, 0);
    legR.foot.rotation.set(-0.24, 0, 0.12);

    legL.thigh.rotation.set(-0.36, -0.24, 0.12);
    legL.shin.rotation.set(0.60, 0, 0);
    legL.foot.rotation.set(-0.24, 0, -0.12);

    shoulderR.rotation.set(0, 0, -0.14);
    upperArmR.rotation.set(-0.14, 0, -0.26);
    forearmR.rotation.set(-0.82, 0, -0.12);
    cutterR.rotation.set(0, 0, 0);

    shoulderL.rotation.set(0, 0, 0.14);
    upperArmL.rotation.set(0.02, 0, 0.20);
    forearmL.rotation.set(-0.88, 0, 0.12);
    handL.rotation.set(0.18, -0.52, 0.14);

    // Heavy curved industrial C-arc grapple claw
    for (let i = 0; i < 4; i++) {
      fingersL[i]!.base.rotation.set(0.28, 0, (i - 1.5) * 0.08);
      fingersL[i]!.tip.rotation.set(0.92, 0, 0);
    }
    thumbL.base.rotation.set(0.38, 0.48, -0.95);
    thumbL.tip.rotation.set(0.65, 0, 0);

    if (pose === 'idle') {
      pelvis.position.y = 0.94;
      waist.rotation.x = 0.08;
      forearmR.rotation.x = -0.98;
      forearmL.rotation.x = -0.80;
    } else if (pose === 'gather') {
      pelvis.position.y = 0.90;
      waist.rotation.set(0.24, -0.18, 0);
      head.rotation.set(-0.16, 0.12, 0);
      // Equal vertical leg reach (~0.845) so BOTH feet stay cleanly planted on the ground!
      legR.thigh.rotation.set(-0.38, 0.24, -0.12);
      legR.shin.rotation.set(0.62, 0, 0);
      legR.foot.rotation.set(-0.24, 0, 0.12);
      legL.thigh.rotation.set(-0.34, -0.24, 0.12);
      legL.shin.rotation.set(0.64, 0, 0);
      legL.foot.rotation.set(-0.30, 0, -0.12);
      upperArmR.rotation.set(-0.58, 0.12, -0.18);
      forearmR.rotation.set(-0.72, 0, 0.12);
      upperArmL.rotation.set(-0.42, -0.16, 0.20);
      forearmL.rotation.set(-0.88, 0, -0.16);
      for (const f of fingersL) { f.base.rotation.x = 0.05; f.tip.rotation.x = 0.55; }
    } else if (pose === 'build') {
      waist.rotation.set(0.16, 0, 0);
      head.rotation.set(-0.08, 0, 0);
      upperArmR.rotation.set(-0.66, 0.34, -0.10);
      forearmR.rotation.set(-0.86, 0, 0.25);
      upperArmL.rotation.set(-0.66, -0.34, 0.10);
      forearmL.rotation.set(-0.86, 0, -0.25);
      for (const f of fingersL) { f.base.rotation.x = 0.38; f.tip.rotation.x = 0.88; }
    } else if (pose === 'attack') {
      pelvis.position.y = 0.92;
      waist.rotation.set(0.10, 0.22, 0);
      head.rotation.set(-0.08, -0.18, 0);
      upperArmR.rotation.set(-0.84, -0.18, -0.24);
      forearmR.rotation.set(-0.56, 0, 0.05);
      upperArmL.rotation.set(-0.98, -0.45, 0.26);
      forearmL.rotation.set(-0.92, -0.35, -0.42);
      for (const f of fingersL) { f.base.rotation.x = 0.08; f.tip.rotation.x = 0.35; }
    }

    updatePistons();
  };

  setPose('turnaround');

  const dispose = () => {
    for (const t of texList) t.dispose();
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) mat?.dispose();
      }
    });
  };

  return {
    root,
    joints: {
      root, pelvis, waist, torso, head, rack, reactor,
      shoulderR, upperArmR, forearmR, cutterR, sawWheel,
      shoulderL, upperArmL, forearmL, handL, fingersL, thumbL,
      thighR: legR.thigh, shinR: legR.shin, footR: legR.foot,
      thighL: legL.thigh, shinL: legL.shin, footL: legL.foot,
    },
    attachments: { muzzle, carry, selection_ring },
    updatePistons,
    setPose,
    dispose,
  };
}
