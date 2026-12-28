/**
 * Procedural 3D asset builder for `sunstone_b` (Alloy Outcrop).
 *
 * Canonical silhouette:
 * - Wide fractured espresso-brown volcanic basalt outcrop (`r ~ 0.92–0.95m`, fits `[2, 2]` cell),
 *   flat-bottomed at `y = 0`, composed of 8 broad jagged angular faceted slabs + 4 outer fractured
 *   shoulder boulders separated by tight zig-zagging gaps exposing a recessed glowing molten
 *   orange-amber magma core with planar top-down UVs.
 * - 4 heavy riveted antique-brass & dark cast-iron extraction retaining clamps at 45°, 135°, 225°, 315°:
 *   bolted steel anchor footplate flush at `y = 0`, lower clevis lugs + pin, twin angled dark-iron
 *   tension arms hugging the basalt slope, upper cylindrical hinge knuckle with cheek plates & hex caps,
 *   and thick bronze upper clamp strap bolted flush onto the basalt deck with a large hex nut & washer.
 * - 5 tiered chunky hexagonal golden-amber metallic ore crystal pillars erupting from the molten
 *   magma center (total height `~1.22m`), with clean brushed-gold PBR (zero striped banding) and
 *   warm vertical magma-bounce emissive base gradients.
 *
 * Zero `MeshPhysicalMaterial.transmission`. Fully Node-safe.
 */
import * as THREE from 'three';
import {
  addPart,
  applyResourceDepletion,
  createResourceBank,
  makeBasaltRockMat,
  makeCastIronMat,
  makeCrystalSpireGeo,
  makeMachinedBrassMat,
  seatRigBaseOnGround,
  stepResourceParts,
  type ForgeResourceOptions,
  type ForgeResourceParts,
  type ForgeResourceRig,
  type ForgeResourceStyle,
  type ResourceMaterialBank,
} from '../resource-forge-kit.ts';
import {
  heightCanvasToNormalTex,
  makeFacetedGeo,
  makeRawCanvas,
  mulberry32,
  wrapCanvasTex,
} from '../forge-kit.ts';

const CLAMP_ANGLES = [
  Math.PI * 0.25,
  Math.PI * 0.75,
  Math.PI * 1.25,
  Math.PI * 1.75,
];

/**
 * Ensures every triangle in a non-indexed BufferGeometry faces outward relative to `center`.
 */
function ensureOutwardWinding(geo: THREE.BufferGeometry, center: THREE.Vector3): void {
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();
  const mid = new THREE.Vector3();

  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    n.crossVectors(ab, ac);
    mid.copy(a).add(b).add(c).multiplyScalar(1 / 3).sub(center);
    if (n.dot(mid) < 0) {
      pos.setXYZ(i + 1, c.x, c.y, c.z);
      pos.setXYZ(i + 2, b.x, b.y, b.z);
      if (uv) {
        const u1 = uv.getX(i + 1), v1 = uv.getY(i + 1);
        const u2 = uv.getX(i + 2), v2 = uv.getY(i + 2);
        uv.setXY(i + 1, u2, v2);
        uv.setXY(i + 2, u1, v1);
      }
    }
  }
  pos.needsUpdate = true;
  if (uv) uv.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
}

/**
 * Builds a chunky angular basalt slab with a flat base at `y = 0`, sloped rugged cliff sides,
 * a beveled upper rim shoulder, and a slightly craggy plateau deck.
 */
function makeAngularRockSlabGeo(
  footprint: [number, number][],
  height: number,
  topShrink: number,
  bevelHeight: number,
  seed: number,
  topTiltRadial = 0.04,
): THREE.BufferGeometry {
  const rand = mulberry32(seed);
  const n = footprint.length;
  let cx = 0;
  let cz = 0;
  for (const [x, z] of footprint) {
    cx += x;
    cz += z;
  }
  cx /= n;
  cz /= n;
  const centerR = Math.hypot(cx, cz) || 1;
  const dirX = cx / centerR;
  const dirZ = cz / centerR;

  const botRing: [number, number, number][] = [];
  const rimRing: [number, number, number][] = [];
  const topRing: [number, number, number][] = [];

  for (let i = 0; i < n; i++) {
    const [bx, bz] = footprint[i]!;
    const dx = bx - cx;
    const dz = bz - cz;
    const radDot = (bx * dirX + bz * dirZ) - centerR;
    const localTopH = Math.max(height * 0.66, height - radDot * topTiltRadial + (rand() - 0.5) * 0.032);
    const bevelY = Math.max(0.10, localTopH - bevelHeight - (rand() - 0.5) * 0.014);

    // Base sits flat at y = 0, flared slightly for grounded volcanic mass
    const flare = 1.03 + (rand() - 0.5) * 0.05;
    botRing.push([cx + dx * flare, 0, cz + dz * flare]);

    // Craggy shoulder just under upper bevel
    const rimScale = topShrink * (1.06 + (rand() - 0.45) * 0.08);
    rimRing.push([cx + dx * rimScale, bevelY, cz + dz * rimScale]);

    // Crisp beveled top plateau rim
    const topScale = topShrink * (0.88 + (rand() - 0.5) * 0.08);
    topRing.push([cx + dx * topScale, localTopH, cz + dz * topScale]);
  }

  const topCenterY = height + (rand() - 0.4) * 0.024;
  const topCenter: [number, number, number] = [cx * 0.96, topCenterY, cz * 0.96];
  const botCenter: [number, number, number] = [cx, 0, cz];

  const positions: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
  ) => {
    positions.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    // Clean box-projected UVs chosen from triangle face normal to eliminate diagonal cliff stretching
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    const nx = Math.abs(uy * vz - uz * vy);
    const ny = Math.abs(uz * vx - ux * vz);
    const nz = Math.abs(ux * vy - uy * vx);
    const s = 0.85;
    const proj = (p: [number, number, number]): [number, number] => {
      if (ny >= nx && ny >= nz) return [0.5 + p[0] * s, 0.5 + p[2] * s];
      if (nx >= nz) return [0.5 + p[2] * s, 0.5 + p[1] * s];
      return [0.5 + p[0] * s, 0.5 + p[1] * s];
    };
    const uv0 = proj(p0);
    const uv1 = proj(p1);
    const uv2 = proj(p2);
    uvs.push(uv0[0], uv0[1], uv1[0], uv1[1], uv2[0], uv2[1]);
  };

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    // Rugged sloped cliff face
    pushTri(botRing[i]!, botRing[j]!, rimRing[j]!);
    pushTri(botRing[i]!, rimRing[j]!, rimRing[i]!);
    // Beveled shoulder edge
    pushTri(rimRing[i]!, rimRing[j]!, topRing[j]!);
    pushTri(rimRing[i]!, topRing[j]!, topRing[i]!);
    // Craggy top plateau
    pushTri(topRing[i]!, topRing[j]!, topCenter);
    // Flat ground cap
    pushTri(botRing[j]!, botRing[i]!, botCenter);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  ensureOutwardWinding(geo, new THREE.Vector3(cx, height * 0.42, cz));
  return geo;
}

/**
 * Generates an irregular angular wedge footprint centered on `angle` with slight zig-zag edges
 * so neighboring slabs form tight, natural glowing magma fissure cracks between them.
 */
function makeWedgeFootprint(
  angle: number,
  halfArcInner: number,
  halfArcMid: number,
  halfArcOuter: number,
  rInner: number,
  rOuter: number,
  seed: number,
  flatOuterForClamp = false,
): [number, number][] {
  const rand = mulberry32(seed);
  const pt = (a: number, r: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];

  const zig = (rand() - 0.5) * 0.032;
  const rMid = rInner + (rOuter - rInner) * (0.49 + (rand() - 0.5) * 0.10);

  const pts: [number, number][] = [
    pt(angle - halfArcInner + zig * 0.5, rInner * (0.98 + rand() * 0.06)),
    pt(angle + (rand() - 0.5) * 0.05, rInner * (0.95 + rand() * 0.07)),
    pt(angle + halfArcInner + zig * 0.4, rInner * (0.98 + rand() * 0.06)),
    pt(angle + halfArcMid - zig * 0.7, rMid * (0.98 + rand() * 0.06)),
    pt(angle + halfArcOuter + zig * 0.5, rOuter * (flatOuterForClamp ? 0.96 : 0.94 + rand() * 0.08)),
    pt(angle + (flatOuterForClamp ? 0 : (rand() - 0.5) * 0.06), rOuter * (flatOuterForClamp ? 0.93 : 1.00 + rand() * 0.09)),
    pt(angle - halfArcOuter - zig * 0.4, rOuter * (flatOuterForClamp ? 0.96 : 0.94 + rand() * 0.08)),
    pt(angle - halfArcMid + zig * 0.6, rMid * (0.98 + rand() * 0.06)),
  ];
  return pts;
}

/**
 * Builds a low sloped volcanic magma mound/dish tucked inside the fractured basalt slabs
 * using pure planar top-down `(x, z)` UVs so there is zero cylindrical side-wall striping.
 */
function makeMagmaCraterBedGeo(
  innerR: number,
  midR: number,
  outerRSlab: number,
  outerRCrack: number,
  innerY: number,
  midY: number,
  outerY: number,
  segs = 16,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const uvMax = outerRCrack * 1.04;
  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uvs.push(
      0.5 + a[0] / (2 * uvMax), 0.5 + a[2] / (2 * uvMax),
      0.5 + b[0] / (2 * uvMax), 0.5 + b[2] / (2 * uvMax),
      0.5 + c[0] / (2 * uvMax), 0.5 + c[2] / (2 * uvMax),
    );
  };
  const center: [number, number, number] = [0, innerY + 0.03, 0];
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % segs;
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = (j / segs) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    // Alternate radius: tucked deep inside solid slabs (even i), extending into glowing fissures (odd i)
    const rO0 = i % 2 === 1 ? outerRCrack : outerRSlab;
    const rO1 = j % 2 === 1 ? outerRCrack : outerRSlab;
    const rM0 = i % 2 === 1 ? midR + 0.04 : midR;
    const rM1 = j % 2 === 1 ? midR + 0.04 : midR;
    const yO0 = i % 2 === 1 ? outerY : outerY * 0.55;
    const yO1 = j % 2 === 1 ? outerY : outerY * 0.55;

    const i0: [number, number, number] = [c0 * innerR, innerY, s0 * innerR];
    const i1: [number, number, number] = [c1 * innerR, innerY, s1 * innerR];
    const m0: [number, number, number] = [c0 * rM0, midY, s0 * rM0];
    const m1: [number, number, number] = [c1 * rM1, midY, s1 * rM1];
    const o0: [number, number, number] = [c0 * rO0, yO0, s0 * rO0];
    const o1: [number, number, number] = [c1 * rO1, yO1, s1 * rO1];

    pushTri(center, i1, i0);
    pushTri(i0, i1, m1);
    pushTri(i0, m1, m0);
    pushTri(m0, m1, o1);
    pushTri(m0, o1, o0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return makeFacetedGeo(geo);
}

/**
 * Procedural radial molten magma albedo + emissive maps (rich molten gold-orange core -> vivid fiery amber -> deep crimson outer cracks).
 */
function makeMagmaPoolMat(
  bank: ResourceMaterialBank,
  style: ForgeResourceStyle,
): THREE.MeshStandardMaterial {
  const isReal = style === 'realistic';
  const size = 256;
  const colRaw = makeRawCanvas(size);
  const emiRaw = makeRawCanvas(size);

  let map: THREE.Texture | null = null;
  let emissiveMap: THREE.Texture | null = null;

  if (colRaw && emiRaw) {
    const rand = mulberry32(9021);
    const drawLava = (ctx: CanvasRenderingContext2D, isEmissive: boolean) => {
      const cx = size * 0.5;
      const cy = size * 0.5;
      const grad = ctx.createRadialGradient(cx, cy, size * 0.04, cx, cy, size * 0.5);
      if (isEmissive) {
        grad.addColorStop(0.0, '#ffb822');
        grad.addColorStop(0.28, '#ff6a04');
        grad.addColorStop(0.58, '#e23a00');
        grad.addColorStop(0.84, '#a61c00');
        grad.addColorStop(1.0, '#5a0e00');
      } else {
        grad.addColorStop(0.0, '#ffae1e');
        grad.addColorStop(0.32, '#ef5c04');
        grad.addColorStop(0.66, '#be2e00');
        grad.addColorStop(1.0, '#621400');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Hot glowing radial magma veins aligned with fissures
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + (rand() - 0.5) * 0.14;
        ctx.beginPath();
        let px = cx + Math.cos(a) * (10 + rand() * 14);
        let py = cy + Math.sin(a) * (10 + rand() * 14);
        ctx.moveTo(px, py);
        for (let s = 1; s <= 6; s++) {
          const aa = a + (rand() - 0.5) * 0.24;
          px += Math.cos(aa) * (16 + rand() * 5);
          py += Math.sin(aa) * (16 + rand() * 5);
          ctx.lineTo(px, py);
        }
        ctx.strokeStyle = isEmissive ? 'rgba(255, 210, 72, 0.72)' : 'rgba(255, 178, 42, 0.62)';
        ctx.lineWidth = 3 + rand() * 3.5;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      // Small dark volcanic slag specks near outer crack tips
      for (let i = 0; i < (isReal ? 48 : 22); i++) {
        const a = rand() * Math.PI * 2;
        const dist = size * (0.28 + rand() * 0.21);
        const rx = cx + Math.cos(a) * dist;
        const ry = cy + Math.sin(a) * dist;
        const rad = 2.5 + rand() * 6.0;
        ctx.beginPath();
        ctx.arc(rx, ry, rad, 0, Math.PI * 2);
        ctx.fillStyle = isEmissive ? 'rgba(32, 6, 0, 0.52)' : 'rgba(48, 18, 8, 0.55)';
        ctx.fill();
      }
    };

    drawLava(colRaw.ctx, false);
    drawLava(emiRaw.ctx, true);
    map = bank.ownTex(wrapCanvasTex(colRaw.canvas, true, 1, 1));
    emissiveMap = bank.ownTex(wrapCanvasTex(emiRaw.canvas, true, 1, 1));
  }

  return bank.ownMat(
    new THREE.MeshStandardMaterial({
      name: 'magma_fissure_pool',
      color: map ? new THREE.Color('#ffffff') : new THREE.Color('#ff6e0c'),
      ...(map ? { map } : {}),
      emissive: emissiveMap ? new THREE.Color('#ffffff') : new THREE.Color('#ff5e08'),
      ...(emissiveMap ? { emissiveMap } : {}),
      emissiveIntensity: isReal ? 1.12 : 1.04,
      roughness: 0.30,
      metalness: 0.04,
    }),
  );
}

/**
 * Generates the golden-amber metallic ore crystal material with clean subtle brushed vertical grain
 * (no horizontal normal striations!) and a fiery magma-bounce glow rising from the base (`v = 0`).
 */
function makeSunstoneCrystalMat(
  bank: ResourceMaterialBank,
  style: ForgeResourceStyle,
): THREE.MeshStandardMaterial {
  const isReal = style === 'realistic';
  const size = 128;
  const colRaw = makeRawCanvas(size);
  const emiRaw = makeRawCanvas(size);
  const hgtRaw = isReal ? makeRawCanvas(size) : null;
  const rghRaw = isReal ? makeRawCanvas(size) : null;

  let map: THREE.Texture | null = null;
  let emissiveMap: THREE.Texture | null = null;
  let normalMap: THREE.Texture | null = null;
  let roughnessMap: THREE.Texture | null = null;

  if (colRaw && emiRaw) {
    const rand = mulberry32(4411);
    // Canvas y=0 corresponds to UV v=1 (crystal crown), y=size to UV v=0 (base in magma).
    const cCtx = colRaw.ctx;
    const cGrad = cCtx.createLinearGradient(0, 0, 0, size);
    cGrad.addColorStop(0.0, isReal ? '#ffd772' : '#ffe07a');
    cGrad.addColorStop(0.22, '#f2ba48');
    cGrad.addColorStop(0.58, '#d9962a');
    cGrad.addColorStop(0.84, '#d17216');
    cGrad.addColorStop(1.0, '#f58416');
    cCtx.fillStyle = cGrad;
    cCtx.fillRect(0, 0, size, size);

    if (hgtRaw && rghRaw) {
      hgtRaw.ctx.fillStyle = '#808080';
      hgtRaw.ctx.fillRect(0, 0, size, size);
      rghRaw.ctx.fillStyle = '#484848';
      rghRaw.ctx.fillRect(0, 0, size, size);
    }

    // Subtle vertical brushed metallic alloy sheen + delicate hammered micro-facets
    for (let i = 0; i < (isReal ? 110 : 42); i++) {
      const x = rand() * size;
      const y = rand() * size;
      const w = 1 + rand() * 3.5;
      const h = 14 + rand() * 36;
      const bright = rand() > 0.48;
      cCtx.fillStyle = bright ? 'rgba(255,244,195,0.12)' : 'rgba(128,68,12,0.12)';
      cCtx.fillRect(x, y, w, h);
      if (hgtRaw && rghRaw) {
        hgtRaw.ctx.fillStyle = bright ? 'rgba(148,148,148,0.22)' : 'rgba(108,108,108,0.22)';
        hgtRaw.ctx.fillRect(x, y, w, h);
        rghRaw.ctx.fillStyle = bright ? 'rgba(60,60,60,0.32)' : 'rgba(102,102,102,0.32)';
        rghRaw.ctx.fillRect(x, y, w, h);
      }
    }

    // Gentle mottled metallic wear (isotropic, zero horizontal striping)
    if (hgtRaw) {
      for (let i = 0; i < 60; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const rad = 4 + rand() * 10;
        const v = Math.round(114 + rand() * 28);
        hgtRaw.ctx.beginPath();
        hgtRaw.ctx.arc(x, y, rad, 0, Math.PI * 2);
        hgtRaw.ctx.fillStyle = `rgba(${v},${v},${v},0.16)`;
        hgtRaw.ctx.fill();
      }
    }

    const eCtx = emiRaw.ctx;
    const eGrad = eCtx.createLinearGradient(0, 0, 0, size);
    eGrad.addColorStop(0.0, '#241202');
    eGrad.addColorStop(0.42, '#180a02');
    eGrad.addColorStop(0.68, '#662404');
    eGrad.addColorStop(0.86, '#c94c04');
    eGrad.addColorStop(1.0, '#ff8010');
    eCtx.fillStyle = eGrad;
    eCtx.fillRect(0, 0, size, size);

    map = bank.ownTex(wrapCanvasTex(colRaw.canvas, true, 1, 1));
    emissiveMap = bank.ownTex(wrapCanvasTex(emiRaw.canvas, true, 1, 1));
    if (hgtRaw && rghRaw) {
      normalMap = bank.ownTex(heightCanvasToNormalTex(hgtRaw.canvas, 1.15, 1, 1));
      roughnessMap = bank.ownTex(wrapCanvasTex(rghRaw.canvas, false, 1, 1));
    }
  }

  return bank.ownMat(
    new THREE.MeshStandardMaterial({
      name: 'sunstone_ore_crystal',
      color: map ? new THREE.Color('#ffffff') : new THREE.Color('#e8aa42'),
      ...(map ? { map } : {}),
      ...(normalMap ? { normalMap, normalScale: new THREE.Vector2(0.28, 0.28) } : {}),
      ...(roughnessMap ? { roughnessMap } : {}),
      emissive: emissiveMap ? new THREE.Color('#ffffff') : new THREE.Color('#b84a08'),
      ...(emissiveMap ? { emissiveMap } : {}),
      emissiveIntensity: emissiveMap ? (isReal ? 0.88 : 0.82) : 0.28,
      metalness: isReal ? 0.64 : 0.44,
      roughness: isReal ? 0.28 : 0.24,
      flatShading: true,
    }),
  );
}

/**
 * Builds one heavy industrial retaining clamp assembly oriented facing +X locally,
 * then rotated around Y by `angle`. Seated flush at `y = 0` and hugging its basalt slab.
 */
function buildRetainingClamp(
  bank: ResourceMaterialBank,
  brassMat: THREE.Material,
  darkBrassMat: THREE.Material,
  ironMat: THREE.Material,
  angle: number,
  index: number,
): THREE.Group {
  const g = new THREE.Group();
  g.name = `retaining_clamp_${index}`;

  const footX = 0.825;
  const footW = 0.165;
  const footZ = 0.285;
  const footH = 0.036;

  // 1. Ground anchor footplate flush at y = 0 + bronze trim pad
  const footBaseGeo = bank.ownGeo(new THREE.BoxGeometry(footW, footH, footZ));
  addPart(g, footBaseGeo, ironMat, footX, footH * 0.5, 0, 0, 0, 0, `clamp_foot_${index}`);
  const footPadGeo = bank.ownGeo(new THREE.BoxGeometry(footW * 0.78, 0.016, footZ * 0.88));
  addPart(g, footPadGeo, brassMat, footX - 0.008, footH + 0.008, 0, 0, 0, 0, `clamp_foot_pad_${index}`);

  // 4 outer anchor hex bolts on footplate corners (low-poly 6-sided)
  const smallBoltGeo = bank.ownGeo(new THREE.CylinderGeometry(0.015, 0.016, 0.020, 6, 1, false));
  for (const bx of [footX - 0.055, footX + 0.055]) {
    for (const bz of [-0.112, 0.112]) {
      addPart(g, smallBoltGeo, ironMat, bx, footH + 0.010, bz);
    }
  }

  // 2. Twin lower clevis bracket lugs + lower cylindrical pivot pin + outer hex caps
  const lowPinX = 0.794;
  const lowPinY = 0.104;
  const lugGeo = bank.ownGeo(new THREE.BoxGeometry(0.095, 0.102, 0.038));
  for (const side of [-1, 1]) {
    addPart(g, lugGeo, brassMat, lowPinX, footH + 0.051, side * 0.102);
  }
  const lowPinGeo = bank.ownGeo(new THREE.CylinderGeometry(0.031, 0.031, 0.258, 8, 1, true));
  addPart(g, lowPinGeo, darkBrassMat, lowPinX, lowPinY, 0, Math.PI * 0.5, 0, 0);
  const lowCapGeo = bank.ownGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.030, 6, 1, false));
  for (const side of [-1, 1]) {
    addPart(g, lowCapGeo, ironMat, lowPinX, lowPinY, side * 0.132, Math.PI * 0.5, 0, 0);
  }

  // 3. Upper cylindrical hinge knuckle sitting firmly at the basalt slab outer upper shoulder
  const hiPinX = 0.642;
  const hiPinY = 0.415;
  const hiBarrelGeo = bank.ownGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.215, 10, 1, false));
  addPart(g, hiBarrelGeo, brassMat, hiPinX, hiPinY, 0, Math.PI * 0.5, 0, 0, `clamp_knuckle_${index}`);
  const hiInnerPinGeo = bank.ownGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.278, 8, 1, true));
  addPart(g, hiInnerPinGeo, ironMat, hiPinX, hiPinY, 0, Math.PI * 0.5, 0, 0);
  const hiCapGeo = bank.ownGeo(new THREE.CylinderGeometry(0.027, 0.027, 0.030, 6, 1, false));
  for (const side of [-1, 1]) {
    addPart(g, hiCapGeo, ironMat, hiPinX, hiPinY, side * 0.145, Math.PI * 0.5, 0, 0);
  }

  // 4. Twin angled dark-iron tension arms hugging the basalt slope from lower pin -> upper knuckle
  const dx = hiPinX - lowPinX;
  const dy = hiPinY - lowPinY;
  const armLen = Math.hypot(dx, dy);
  const armMidX = (lowPinX + hiPinX) * 0.5;
  const armMidY = (lowPinY + hiPinY) * 0.5;
  const armRotZ = Math.atan2(dy, dx) - Math.PI * 0.5;

  const armCoreGeo = bank.ownGeo(new THREE.BoxGeometry(0.050, armLen, 0.036));
  const armFlangeGeo = bank.ownGeo(new THREE.BoxGeometry(0.064, armLen * 0.86, 0.014));
  const armCollarGeo = bank.ownGeo(new THREE.BoxGeometry(0.072, 0.072, 0.042));

  for (const side of [-1, 1]) {
    const z = side * 0.074;
    addPart(g, armCoreGeo, ironMat, armMidX, armMidY, z, 0, 0, armRotZ);
    addPart(g, armFlangeGeo, darkBrassMat, armMidX, armMidY, z + side * 0.016, 0, 0, armRotZ);
    // Clean chamfered-style knuckle cheek blocks wrapping the pivot pins
    addPart(g, armCollarGeo, ironMat, lowPinX, lowPinY, z, 0, 0, armRotZ);
    addPart(g, armCollarGeo, ironMat, hiPinX, hiPinY, z, 0, 0, armRotZ);
  }

  // 5. Thick bronze upper clamp strap bars + bolted rock anchor plate + large hex nut
  const strapLen = 0.21;
  const strapCenterX = hiPinX - strapLen * 0.45;
  const strapY = hiPinY + 0.012;
  const sideBarGeo = bank.ownGeo(new THREE.BoxGeometry(strapLen, 0.038, 0.042));
  for (const side of [-1, 1]) {
    addPart(g, sideBarGeo, brassMat, strapCenterX, strapY, side * 0.095, 0, 0, -0.05);
  }

  // Cross-bar anchor saddle bolted solidly into the basalt top deck
  const padX = 0.496;
  const padY = 0.408;
  const padGeo = bank.ownGeo(new THREE.BoxGeometry(0.118, 0.044, 0.245));
  addPart(g, padGeo, brassMat, padX, padY, 0, 0, 0, -0.05, `clamp_anchor_pad_${index}`);
  const washerGeo = bank.ownGeo(new THREE.CylinderGeometry(0.042, 0.046, 0.016, 8, 1, false));
  addPart(g, washerGeo, darkBrassMat, padX, padY + 0.025, 0);
  const deckBoltGeo = bank.ownGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.034, 6, 1, false));
  addPart(g, deckBoltGeo, ironMat, padX, padY + 0.044, 0);

  // Subtle inner steel brace bar tying anchor pad to upper knuckle
  const braceGeo = bank.ownGeo(new THREE.BoxGeometry(0.095, 0.032, 0.048));
  addPart(g, braceGeo, ironMat, padX + 0.075, padY + 0.008, 0, 0, 0, -0.05);

  g.rotation.y = -angle;
  return g;
}

/**
 * Builds a chunky hexagonal golden-amber ore pillar with a crisp low beveled chiseled crown
 * using `makeCrystalSpireGeo` (`sides = 6`).
 */
function buildHexOrePillar(
  bank: ResourceMaterialBank,
  crystalMat: THREE.Material,
  radius: number,
  height: number,
  tipRatio: number,
  taper: number,
  seed: number,
): THREE.Mesh {
  const geo = bank.ownGeo(makeCrystalSpireGeo(radius, height, 6, tipRatio, seed, taper));
  const mesh = new THREE.Mesh(geo, crystalMat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildSunstoneB(opts?: ForgeResourceOptions): ForgeResourceRig {
  const style: ForgeResourceStyle = opts?.style === 'illustrated' ? 'illustrated' : 'realistic';
  const isReal = style === 'realistic';
  const bank = createResourceBank();

  const root = new THREE.Group();
  root.name = 'sunstone_b_root';

  const base = new THREE.Group();
  base.name = 'sunstone_b_base';
  root.add(base);

  // Core pivot sits right at the molten magma floor surface so depletion scales pillars cleanly into the lava
  const corePivotY = 0.25;
  const core = new THREE.Group();
  core.name = 'sunstone_b_core';
  core.position.y = corePivotY;
  root.add(core);

  // === Materials ===
  const basaltMat = makeBasaltRockMat(bank, style, isReal ? '#6e5647' : '#765c4b', 5150, {
    roughness: isReal ? 0.90 : 0.93,
    metalness: isReal ? 0.11 : 0.06,
    normalScale: isReal ? 1.05 : 0.50,
    name: 'basalt_espresso',
  });
  const magmaMat = makeMagmaPoolMat(bank, style);
  const crystalMat = makeSunstoneCrystalMat(bank, style);
  const brassMat = makeMachinedBrassMat(bank, style, isReal ? '#9b7e4f' : '#ab864f', {
    roughness: isReal ? 0.44 : 0.38,
    metalness: isReal ? 0.78 : 0.54,
    name: 'clamp_antique_brass',
  });
  const darkBrassMat = makeMachinedBrassMat(bank, style, isReal ? '#6c583b' : '#765e3e', {
    roughness: isReal ? 0.52 : 0.46,
    metalness: isReal ? 0.72 : 0.48,
    name: 'clamp_dark_bronze',
  });
  const ironMat = makeCastIronMat(bank, style, isReal ? '#4e535b' : '#555b65', {
    roughness: isReal ? 0.58 : 0.52,
    metalness: isReal ? 0.70 : 0.44,
    name: 'clamp_cast_iron',
  });

  // === 1. Recessed star-shaped glowing molten magma crater bed ===
  // Tucked cleanly inside solid basalt slabs (0.55m) while projecting blazing orange lava down all 8 radial fissures (0.74m)!
  const magmaBedGeo = bank.ownGeo(makeMagmaCraterBedGeo(0.29, 0.46, 0.55, 0.74, 0.30, 0.235, 0.12, 16));
  const magmaBed = addPart(base, magmaBedGeo, magmaMat, 0, 0, 0, 0, 0, 0, 'magma_crater_bed');
  magmaBed.castShadow = false;
  magmaBed.receiveShadow = false;
  magmaBed.userData.pulseBase = isReal ? 1.12 : 1.04;
  magmaBed.userData.pulseAmp = 0.22;

  // === 2. 8 Broad jagged fractured dark-espresso basalt slabs ===
  // Tuned azimuthal gaps (~0.06–0.09 rad) reveal blazing orange-amber magma fissures from every turnaround angle!
  for (let i = 0; i < 4; i++) {
    const a = CLAMP_ANGLES[i]!;
    const clampFootprint = makeWedgeFootprint(
      a,
      0.305,
      0.328,
      0.322,
      0.305,
      0.742,
      200 + i * 37,
      true,
    );
    const slabH = 0.418 + ((i % 2) * 0.008);
    const geo = bank.ownGeo(makeAngularRockSlabGeo(clampFootprint, slabH, 0.92, 0.064, 300 + i * 41, 0.02));
    addPart(base, geo, basaltMat, 0, 0, 0, 0, 0, 0, `basalt_clamp_slab_${i}`);
  }

  const cardinalAngles = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];
  for (let i = 0; i < 4; i++) {
    const a = cardinalAngles[i]!;
    const wedgeFootprint = makeWedgeFootprint(
      a,
      0.275,
      0.305,
      0.312,
      0.318,
      0.875 + (i % 2) * 0.028,
      600 + i * 53,
      false,
    );
    const slabH = 0.382 + (i === 1 ? 0.036 : i === 3 ? 0.022 : 0.010);
    const geo = bank.ownGeo(makeAngularRockSlabGeo(wedgeFootprint, slabH, 0.85, 0.078, 700 + i * 59, 0.14));
    addPart(base, geo, basaltMat, 0, 0, 0, 0, 0, 0, `basalt_cardinal_slab_${i}`);
  }

  // 4 Outer fractured shoulder boulders tucked tightly on cardinal flanks for organic branching lava cracks
  const shoulderAngles = [0.24, Math.PI * 0.5 + 0.22, Math.PI - 0.23, Math.PI * 1.5 + 0.22];
  for (let i = 0; i < shoulderAngles.length; i++) {
    const ang = shoulderAngles[i]!;
    const dist = 0.78 + (i % 2) * 0.02;
    const h = 0.22 + (i % 2) * 0.03;
    const rad = 0.21;
    const seed = 1101 + i * 31;
    const rand = mulberry32(seed);
    const fp: [number, number][] = [];
    const cx = Math.cos(ang) * dist;
    const cz = Math.sin(ang) * dist;
    for (let k = 0; k < 5; k++) {
      const ka = (k / 5) * Math.PI * 2 + rand() * 0.26;
      const rr = rad * (0.76 + rand() * 0.32);
      fp.push([cx + Math.cos(ka) * rr, cz + Math.sin(ka) * rr]);
    }
    const geo = bank.ownGeo(makeAngularRockSlabGeo(fp, h, 0.74, 0.055, seed + 77, 0.12));
    addPart(base, geo, basaltMat, 0, 0, 0, 0, 0, 0, `basalt_shoulder_${i}`);
  }

  // === 3. 4 Heavy Riveted Extraction Retaining Clamps (45°, 135°, 225°, 315°) ===
  for (let i = 0; i < CLAMP_ANGLES.length; i++) {
    const clamp = buildRetainingClamp(bank, brassMat, darkBrassMat, ironMat, CLAMP_ANGLES[i]!, i);
    base.add(clamp);
  }

  // === 4. Hero Core: 5 Tiered Hexagonal Golden-Amber Metallic Ore Crystal Pillars ===
  const pillars: {
    r: number;
    h: number;
    tipRatio: number;
    taper: number;
    x: number;
    z: number;
    rx: number;
    ry: number;
    rz: number;
    seed: number;
  }[] = [
    // Tall central slightly-tilted hexagonal column (reaches ~1.22m world height)
    { r: 0.162, h: 0.99, tipRatio: 0.115, taper: 0.92, x: -0.02, z: -0.02, rx: -0.05, ry: 0.26, rz: 0.07, seed: 801 },
    // Tall-medium flanking left/back-left column
    { r: 0.112, h: 0.76, tipRatio: 0.125, taper: 0.91, x: -0.175, z: -0.04, rx: -0.08, ry: 0.62, rz: 0.22, seed: 802 },
    // Medium flanking right/back-right column
    { r: 0.106, h: 0.68, tipRatio: 0.125, taper: 0.90, x: 0.135, z: -0.11, rx: -0.20, ry: 0.14, rz: -0.18, seed: 803 },
    // Shorter front-left column
    { r: 0.098, h: 0.56, tipRatio: 0.13, taper: 0.90, x: -0.085, z: 0.155, rx: 0.20, ry: 0.45, rz: 0.12, seed: 804 },
    // Shortest front-right column
    { r: 0.094, h: 0.49, tipRatio: 0.135, taper: 0.89, x: 0.145, z: 0.105, rx: 0.16, ry: 0.90, rz: -0.22, seed: 805 },
  ];

  for (let i = 0; i < pillars.length; i++) {
    const p = pillars[i]!;
    const pillar = buildHexOrePillar(bank, crystalMat, p.r, p.h, p.tipRatio, p.taper, p.seed);
    pillar.name = `sunstone_pillar_${i}`;
    pillar.position.set(p.x, -0.02, p.z);
    pillar.rotation.set(p.rx, p.ry, p.rz);
    core.add(pillar);
  }

  // Ensure exact y = 0 ground seating
  seatRigBaseOnGround(root, 0);

  const parts: ForgeResourceParts = {
    base,
    core,
    animSpinners: [],
    animBobbers: [],
    animPulses: [magmaBed],
  };

  const setDepletion = (frac: number) => {
    applyResourceDepletion(parts, frac);
  };

  return {
    id: 'sunstone_b',
    style,
    root,
    parts,
    update: (timeSec: number) => {
      stepResourceParts(parts, timeSec, isReal ? 1.12 : 1.04);
    },
    setDepletion,
    setPose: (pose: string) => {
      if (pose === 'half') setDepletion(0.5);
      else if (pose === 'depleted' || pose === 'low') setDepletion(0.18);
      else setDepletion(1);
    },
    dispose: () => {
      bank.disposeAll();
    },
  };
}

export default buildSunstoneB;
