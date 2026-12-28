/**
 * Procedural 3D builder for `shardglass_b` (Crystal Vein).
 *
 * Dual-style (`'realistic'` PBR and `'illustrated'` stylized) Three.js asset
 * matching the canonical turnaround sheet:
 * - Fractured dark charcoal volcanic basalt crater ring with 9 angular rock
 *   rim chunks, stepped outer rock toes, recessed hollow crater bowl with
 *   luminous cyan-aqua energy pool, and crisp glowing cyan fissures snaking
 *   between the rim chunks and down the outer slope.
 * - 3 evenly-spaced (120°) weathered machined-brass geological anchor clamps
 *   with riveted footplates seated flush at y = 0, twin clevis lugs, angled
 *   telescopic hydraulic braces flanked by twin brass cheek arms, cast-iron
 *   pivot knuckles with glowing cyan side indicator lenses, and curved top
 *   saddle brackets gripping the rim.
 * - Asymmetrical dramatic cluster of 7 sharp faceted cyan-teal crystal spires
 *   with luminous pale-aqua roots erupting from the recessed crater pool.
 *
 * Node-safe: never touches `document`/`window` directly; strictly avoids
 * `MeshPhysicalMaterial.transmission` (VR single-pass safe).
 */
import * as THREE from 'three';
import {
  makeRawCanvas,
  mulberry32,
  wrapCanvasTex,
} from '../forge-kit.ts';
import { getCrystalFacetPBR } from '../../render/pbr-surfaces.ts';
import {
  addPart,
  applyResourceDepletion,
  createResourceBank,
  makeBasaltRockMat,
  makeCastIronMat,
  makeCrystalSpireGeo,
  makeFracturedRockSlabGeo,
  makeGlowingSeamMat,
  makeMachinedBrassMat,
  seatRigBaseOnGround,
  stepResourceParts,
  type ForgeResourceOptions,
  type ForgeResourceParts,
  type ForgeResourceRig,
  type ForgeResourceStyle,
  type ResourceMaterialBank,
} from '../resource-forge-kit.ts';

function pushTri(
  positions: number[],
  uvs: number[],
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
  ua: [number, number],
  ub: [number, number],
  uc: [number, number],
): void {
  positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
}

function pushQuad(
  positions: number[],
  uvs: number[],
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
  d: [number, number, number],
  ua: [number, number] = [0, 0],
  ub: [number, number] = [1, 0],
  uc: [number, number] = [1, 1],
  ud: [number, number] = [0, 1],
): void {
  pushTri(positions, uvs, a, b, c, ua, ub, uc);
  pushTri(positions, uvs, a, c, d, ua, uc, ud);
}

/**
 * Generates a luminous vertical gradient crystal texture (Node-safe):
 * bright pale-aqua root (`v = 0`), rich saturated cyan-teal shaft, crisp icy apex (`v = 1`).
 */
function makeCrystalGradientMaterial(
  bank: ResourceMaterialBank,
  style: ForgeResourceStyle,
  innerBright: boolean,
  name: string,
): THREE.MeshStandardMaterial {
  const isReal = style === 'realistic';
  const colRaw = makeRawCanvas(256);
  const emiRaw = makeRawCanvas(256);
  let map: THREE.Texture | null = null;
  let emissiveMap: THREE.Texture | null = null;

  if (colRaw && emiRaw) {
    const cCtx = colRaw.ctx;
    const eCtx = emiRaw.ctx;
    const w = colRaw.canvas.width;
    const h = colRaw.canvas.height;

    // Canvas y=0 maps to UV v=1 (crystal apex); y=h maps to UV v=0 (base).
    const cGrad = cCtx.createLinearGradient(0, h, 0, 0);
    if (innerBright) {
      cGrad.addColorStop(0.0, '#f0fffe');
      cGrad.addColorStop(0.24, '#9cfaf0');
      cGrad.addColorStop(0.55, isReal ? '#38c7be' : '#40d6cc');
      cGrad.addColorStop(0.78, isReal ? '#62ded6' : '#72ebe2');
      cGrad.addColorStop(1.0, '#ccfffc');
    } else {
      cGrad.addColorStop(0.0, '#ddfffc');
      cGrad.addColorStop(0.20, '#80f1e7');
      cGrad.addColorStop(0.48, isReal ? '#209ea2' : '#28b4b0');
      cGrad.addColorStop(0.73, isReal ? '#34b9ba' : '#46ccc6');
      cGrad.addColorStop(0.90, isReal ? '#8cf0e8' : '#98f6ee');
      cGrad.addColorStop(1.0, '#d4fffc');
    }
    cCtx.fillStyle = cGrad;
    cCtx.fillRect(0, 0, w, h);

    // Subtle internal crystalline mineral fractures (no harsh horizontal stripes)
    const rand = mulberry32(innerBright ? 7711 : 7723);
    for (let i = 0; i < (isReal ? 20 : 12); i++) {
      const y0 = rand() * h;
      const x0 = rand() * w;
      const len = 26 + rand() * 58;
      const ang = (rand() > 0.5 ? 1 : -1) * (0.65 + rand() * 0.75);
      cCtx.strokeStyle =
        rand() > 0.4
          ? `rgba(225,255,253,${isReal ? 0.16 : 0.22})`
          : `rgba(10,66,74,${isReal ? 0.16 : 0.12})`;
      cCtx.lineWidth = isReal ? 1.4 + rand() * 1.4 : 1.8 + rand() * 1.8;
      cCtx.beginPath();
      cCtx.moveTo(x0, y0);
      cCtx.lineTo(x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len);
      cCtx.stroke();
    }

    // Soft bevel highlight edge gradient per crystal prism side
    for (let s = 0; s < 6; s++) {
      const sx = (s / 6) * w;
      const sideW = w / 6;
      const fGrad = cCtx.createLinearGradient(sx, 0, sx + sideW, 0);
      fGrad.addColorStop(0.0, 'rgba(220,255,252,0.22)');
      fGrad.addColorStop(0.18, 'rgba(220,255,252,0.0)');
      fGrad.addColorStop(0.82, 'rgba(10,60,68,0.0)');
      fGrad.addColorStop(1.0, 'rgba(10,60,68,0.14)');
      cCtx.fillStyle = fGrad;
      cCtx.fillRect(sx, 0, sideW, h);
    }

    // Emissive map: bright aqua glow at the crater root, rich translucent teal shaft, crisp crown
    const eGrad = eCtx.createLinearGradient(0, h, 0, 0);
    if (innerBright) {
      eGrad.addColorStop(0.0, '#e6fffd');
      eGrad.addColorStop(0.28, '#88f7ec');
      eGrad.addColorStop(0.62, '#247f80');
      eGrad.addColorStop(0.84, '#3ca4a2');
      eGrad.addColorStop(1.0, '#96f9f0');
    } else {
      eGrad.addColorStop(0.0, '#ccfff9');
      eGrad.addColorStop(0.24, '#66e2d8');
      eGrad.addColorStop(0.54, '#185b60');
      eGrad.addColorStop(0.79, '#2b898c');
      eGrad.addColorStop(1.0, '#78eee5');
    }
    eCtx.fillStyle = eGrad;
    eCtx.fillRect(0, 0, w, h);

    map = bank.ownTex(wrapCanvasTex(colRaw.canvas, true, 1, 1));
    emissiveMap = bank.ownTex(wrapCanvasTex(emiRaw.canvas, true, 1, 1));
  }

  const crystalPbr = isReal ? getCrystalFacetPBR() : null;
  const mat = new THREE.MeshStandardMaterial({
    name,
    color: map ? new THREE.Color('#ffffff') : new THREE.Color(innerBright ? '#86f2e8' : '#40ccc2'),
    ...(map ? { map } : {}),
    ...(crystalPbr
      ? {
          normalMap: crystalPbr.normalMap,
          // Keep normalScale very gentle and omit striped roughnessMap so crystals stay silky & faceted
          normalScale: new THREE.Vector2(0.08, 0.10),
        }
      : {}),
    emissive: new THREE.Color(innerBright ? '#a0fff6' : '#58e8de'),
    ...(emissiveMap ? { emissiveMap } : {}),
    emissiveIntensity: isReal ? (innerBright ? 0.90 : 0.74) : innerBright ? 0.84 : 0.70,
    roughness: isReal ? 0.24 : 0.21,
    metalness: isReal ? 0.26 : 0.12,
    flatShading: true,
  });
  return bank.ownMat(mat);
}

/**
 * Radial glowing aqua energy pool texture for the recessed crater floor (Node-safe).
 */
function makeCraterPoolMaterial(
  bank: ResourceMaterialBank,
  style: ForgeResourceStyle,
  name: string,
): THREE.MeshStandardMaterial {
  const isReal = style === 'realistic';
  const raw = makeRawCanvas(256);
  let map: THREE.Texture | null = null;
  let emissiveMap: THREE.Texture | null = null;

  if (raw) {
    const ctx = raw.ctx;
    const s = 256;
    const cx = s * 0.5;
    const cy = s * 0.5;
    const g = ctx.createRadialGradient(cx, cy, s * 0.04, cx, cy, s * 0.5);
    g.addColorStop(0.0, '#f2fffe');
    g.addColorStop(0.24, '#aefcf4');
    g.addColorStop(0.54, '#3fd8cc');
    g.addColorStop(0.80, '#189692');
    g.addColorStop(1.0, '#0c4e52');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);

    // Subtle energy veins radiating out toward the fissure seams
    const rand = mulberry32(3197);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + (rand() - 0.5) * 0.14;
      const r0 = s * (0.08 + rand() * 0.08);
      const r1 = s * (0.34 + rand() * 0.14);
      ctx.strokeStyle = 'rgba(240,255,254,0.28)';
      ctx.lineWidth = 2.2 + rand() * 2.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
    }
    map = bank.ownTex(wrapCanvasTex(raw.canvas, true, 1, 1));
    emissiveMap = map;
  }

  return bank.ownMat(
    new THREE.MeshStandardMaterial({
      name,
      color: map ? new THREE.Color('#ffffff') : new THREE.Color('#86fff4'),
      ...(map ? { map } : {}),
      emissive: new THREE.Color('#66f2e8'),
      ...(emissiveMap ? { emissiveMap } : {}),
      emissiveIntensity: isReal ? 0.94 : 0.86,
      roughness: 0.16,
      metalness: 0.08,
    }),
  );
}

/**
 * Translucent soft radial aqua mist halo hovering just above the crater floor pool.
 */
function makePoolHaloMaterial(
  bank: ResourceMaterialBank,
  style: ForgeResourceStyle,
): THREE.MeshStandardMaterial {
  const raw = makeRawCanvas(128);
  let alphaMap: THREE.Texture | null = null;
  if (raw) {
    const ctx = raw.ctx;
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    g.addColorStop(0.0, '#ffffff');
    g.addColorStop(0.50, '#c8c8c8');
    g.addColorStop(0.82, '#404040');
    g.addColorStop(1.0, '#000000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    alphaMap = bank.ownTex(wrapCanvasTex(raw.canvas, false, 1, 1));
  }
  return bank.ownMat(
    new THREE.MeshStandardMaterial({
      name: 'shardglass_halo',
      color: new THREE.Color('#b6fff9'),
      emissive: new THREE.Color('#4bece0'),
      emissiveIntensity: style === 'realistic' ? 0.85 : 0.78,
      transparent: true,
      opacity: alphaMap ? 0.36 : 0.20,
      ...(alphaMap ? { alphaMap } : {}),
      depthWrite: false,
      roughness: 0.1,
      metalness: 0,
    }),
  );
}

/**
 * Builds one irregular angular chamfered volcanic basalt crater rim wedge chunk,
 * seated strictly flush at y = 0 with beveled top crest, craggy stepped outer cliff,
 * and sloped inner crater wall surrounding a hollow recessed bowl.
 */
function makeRimChunkGeo(
  angCenter: number,
  halfSpan: number,
  seed: number,
  isClampSeat: boolean,
): THREE.BufferGeometry {
  const rand = mulberry32(seed);
  const segs = 2; // crisp angular faceted slabs + clean triangle budget

  const rInBot: number[] = [];
  const rInTop: number[] = [];
  const rOutMid: number[] = [];
  const rOutTop: number[] = [];
  const rOutBot: number[] = [];
  const hIn: number[] = [];
  const hOut: number[] = [];
  const hMid: number[] = [];
  const angles: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const edgePin = i === 0 || i === segs;
    const a = angCenter + (t - 0.5) * 2 * halfSpan + (edgePin ? 0 : (rand() - 0.5) * 0.028);
    angles.push(a);

    const jag = isClampSeat ? 0.30 : 1.0;
    const archH = Math.sin(t * Math.PI) * 0.028;
    const topH = (isClampSeat ? 0.365 : 0.36) + archH + (rand() - 0.5) * 0.044 * jag;
    hIn.push(topH - 0.012 + (rand() - 0.5) * 0.022 * jag);
    hOut.push(topH - 0.032 + (rand() - 0.5) * 0.028 * jag);
    hMid.push(0.18 + (rand() - 0.5) * 0.036);

    rInBot.push(0.43 + (rand() - 0.5) * 0.026 * jag);
    rInTop.push(0.48 + (rand() - 0.5) * 0.028 * jag);
    rOutTop.push((isClampSeat ? 0.625 : 0.645) + (rand() - 0.5) * 0.038 * jag);
    rOutMid.push((isClampSeat ? 0.725 : 0.745) + (rand() - 0.5) * 0.044 * jag);
    rOutBot.push((isClampSeat ? 0.775 : 0.805) + (rand() - 0.5) * 0.044 * jag);
  }

  const pt = (r: number, y: number, a: number): [number, number, number] => [
    Math.cos(a) * r,
    y,
    Math.sin(a) * r,
  ];

  const pos: number[] = [];
  const uv: number[] = [];

  for (let i = 0; i < segs; i++) {
    const a0 = angles[i]!;
    const a1 = angles[i + 1]!;
    const u0 = i / segs;
    const u1 = (i + 1) / segs;

    const ib0 = pt(rInBot[i]!, 0, a0);
    const ib1 = pt(rInBot[i + 1]!, 0, a1);
    const it0 = pt(rInTop[i]!, hIn[i]!, a0);
    const it1 = pt(rInTop[i + 1]!, hIn[i + 1]!, a1);
    const ot0 = pt(rOutTop[i]!, hOut[i]!, a0);
    const ot1 = pt(rOutTop[i + 1]!, hOut[i + 1]!, a1);
    const om0 = pt(rOutMid[i]!, hMid[i]!, a0);
    const om1 = pt(rOutMid[i + 1]!, hMid[i + 1]!, a1);
    const ob0 = pt(rOutBot[i]!, 0, a0);
    const ob1 = pt(rOutBot[i + 1]!, 0, a1);

    // Top deck (+Y normal)
    pushQuad(pos, uv, it0, it1, ot1, ot0, [u0, 0.45], [u1, 0.45], [u1, 0.82], [u0, 0.82]);
    // Outer upper slope (outward + up)
    pushQuad(pos, uv, ot0, ot1, om1, om0, [u0, 0.56], [u1, 0.56], [u1, 0.28], [u0, 0.28]);
    // Outer lower cliff (outward)
    pushQuad(pos, uv, om0, om1, ob1, ob0, [u0, 0.28], [u1, 0.28], [u1, 0], [u0, 0]);
    // Inner crater wall (inward toward pool + up)
    pushQuad(pos, uv, ib0, ib1, it1, it0, [u0, 0], [u1, 0], [u1, 0.5], [u0, 0.5]);
    // Flat bottom (-Y)
    pushQuad(pos, uv, ob0, ob1, ib1, ib0, [u0, 0], [u1, 0], [u1, 0.5], [u0, 0.5]);
  }

  const capEnd = (idx: number, flip: boolean) => {
    const a = angles[idx]!;
    const ib = pt(rInBot[idx]!, 0, a);
    const it = pt(rInTop[idx]!, hIn[idx]!, a);
    const ot = pt(rOutTop[idx]!, hOut[idx]!, a);
    const om = pt(rOutMid[idx]!, hMid[idx]!, a);
    const ob = pt(rOutBot[idx]!, 0, a);
    if (!flip) {
      pushTri(pos, uv, ib, it, ot, [0, 0], [0.2, 0.8], [0.7, 0.8]);
      pushTri(pos, uv, ib, ot, om, [0, 0], [0.7, 0.8], [0.9, 0.4]);
      pushTri(pos, uv, ib, om, ob, [0, 0], [0.9, 0.4], [1, 0]);
    } else {
      pushTri(pos, uv, ib, ot, it, [0, 0], [0.7, 0.8], [0.2, 0.8]);
      pushTri(pos, uv, ib, om, ot, [0, 0], [0.9, 0.4], [0.7, 0.8]);
      pushTri(pos, uv, ib, ob, om, [0, 0], [1, 0], [0.9, 0.4]);
    }
  };
  capEnd(0, false);
  capEnd(segs, true);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a solid 3D glowing cyan energy fissure wedge seated snugly inside the
 * radial gap between two adjacent basalt rim chunks — visible cleanly from the
 * inner crater pool, across the top rim deck, and down the outer slope!
 */
function makeFissureWedgeGeo(ang: number, seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed);
  // Slight recessed top edge (~1.5cm below rock top ~0.35-0.37) so energy glows out of cracks
  const profile: [number, number, number][] = [
    // [radius, y, halfWidth] — recessed slightly below rock crest for crisp cyan seams
    [0.445, 0.145, 0.020],
    [0.498, 0.316, 0.018],
    [0.625, 0.308, 0.018],
    [0.722, 0.168, 0.016],
    [0.768, 0.028, 0.012],
  ];

  const pos: number[] = [];
  const uv: number[] = [];
  const topL: [number, number, number][] = [];
  const topR: [number, number, number][] = [];
  const botL: [number, number, number][] = [];
  const botR: [number, number, number][] = [];

  for (let i = 0; i < profile.length; i++) {
    const [r, y, hwBase] = profile[i]!;
    const hw = hwBase * (0.92 + rand() * 0.14);
    const zig = i === 0 || i === 1 || i === profile.length - 1 ? 0 : (rand() - 0.5) * 0.012;
    const ca = Math.cos(ang + zig);
    const sa = Math.sin(ang + zig);
    const tx = -sa;
    const tz = ca;
    topL.push([ca * r - tx * hw, y, sa * r - tz * hw]);
    topR.push([ca * r + tx * hw, y, sa * r + tz * hw]);
    // Extrude strictly INSIDE the rim body so no corner ever pokes into the crater bowl
    const rIn = i <= 1 ? r + 0.045 : r - 0.045;
    const yIn = Math.max(0.0, y - 0.045);
    botL.push([ca * rIn - tx * hw * 0.85, yIn, sa * rIn - tz * hw * 0.85]);
    botR.push([ca * rIn + tx * hw * 0.85, yIn, sa * rIn + tz * hw * 0.85]);
  }

  for (let i = 0; i < profile.length - 1; i++) {
    const v0 = i / (profile.length - 1);
    const v1 = (i + 1) / (profile.length - 1);
    // Glowing outer/top face (visible from every angle!)
    pushQuad(pos, uv, topL[i]!, topL[i + 1]!, topR[i + 1]!, topR[i]!, [0, v0], [0, v1], [1, v1], [1, v0]);
    // Left flank face (catches side oblique angles inside crack gap)
    pushQuad(pos, uv, botL[i]!, botL[i + 1]!, topL[i + 1]!, topL[i]!, [0, v0], [0, v1], [1, v1], [1, v0]);
    // Right flank face
    pushQuad(pos, uv, topR[i]!, topR[i + 1]!, botR[i + 1]!, botR[i]!, [0, v0], [0, v1], [1, v1], [1, v0]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds one weathered machined-brass geological anchor clamp in local space (+Z radially outward,
 * footplate bolted flush at y = 0, upper saddle gripping cleanly over the basalt rim crest).
 */
function buildAnchorClamp(
  bank: ResourceMaterialBank,
  brassMat: THREE.MeshStandardMaterial,
  bronzeMat: THREE.MeshStandardMaterial,
  ironMat: THREE.MeshStandardMaterial,
  lensMat: THREE.MeshStandardMaterial,
  index: number,
): THREE.Group {
  const g = new THREE.Group();
  g.name = `anchor_clamp_${index}`;

  // 1. Wide riveted ground mounting footplate (flush at y = 0)
  const plateGeo = bank.ownGeo(new THREE.BoxGeometry(0.22, 0.032, 0.135));
  addPart(g, plateGeo, brassMat, 0, 0.016, 0.835, 0, 0, 0, 'clamp_footplate');
  const platePadGeo = bank.ownGeo(new THREE.BoxGeometry(0.168, 0.018, 0.092));
  addPart(g, platePadGeo, bronzeMat, 0, 0.038, 0.825, 0, 0, 0, 'clamp_footplate_pad');
  const boltGeo = bank.ownGeo(new THREE.CylinderGeometry(0.014, 0.016, 0.022, 6));
  for (const sx of [-0.08, 0.08]) {
    addPart(g, boltGeo, ironMat, sx, 0.038, 0.872, 0, Math.PI / 6, 0, 'clamp_bolt_outer');
    addPart(g, boltGeo, bronzeMat, sx, 0.038, 0.788, 0, 0, 0, 'clamp_bolt_inner');
  }

  // 2. Twin lower clevis hinge lugs + cast-iron pivot axle
  const lugGeo = bank.ownGeo(new THREE.BoxGeometry(0.026, 0.082, 0.078));
  addPart(g, lugGeo, brassMat, -0.056, 0.068, 0.805, 0.12, 0, 0, 'clamp_lug_l');
  addPart(g, lugGeo, brassMat, 0.056, 0.068, 0.805, 0.12, 0, 0, 'clamp_lug_r');

  const lowerPinGeo = bank.ownGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.158, 8));
  lowerPinGeo.rotateZ(Math.PI / 2);
  addPart(g, lowerPinGeo, ironMat, 0, 0.088, 0.805, 0, 0, 0, 'clamp_lower_pin');
  const pinCapGeo = bank.ownGeo(new THREE.CylinderGeometry(0.029, 0.029, 0.014, 8));
  pinCapGeo.rotateZ(Math.PI / 2);
  addPart(g, pinCapGeo, brassMat, -0.079, 0.088, 0.805, 0, 0, 0, 'clamp_pin_cap_l');
  addPart(g, pinCapGeo, brassMat, 0.079, 0.088, 0.805, 0, 0, 0, 'clamp_pin_cap_r');

  // 3. Angled telescopic hydraulic brace rod + flanking twin cheek arms connecting pin -> knuckle
  const p0 = new THREE.Vector3(0, 0.088, 0.805);
  const p1 = new THREE.Vector3(0, 0.368, 0.625);
  const span = new THREE.Vector3().subVectors(p1, p0);
  const len = span.length();
  const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), span.clone().normalize());

  const pistonGrp = new THREE.Group();
  pistonGrp.position.copy(mid);
  pistonGrp.quaternion.copy(quat);

  const lowerCylGeo = bank.ownGeo(new THREE.CylinderGeometry(0.024, 0.026, len * 0.56, 8));
  const collarGeo = bank.ownGeo(new THREE.CylinderGeometry(0.031, 0.031, 0.032, 8));
  const upperRodGeo = bank.ownGeo(new THREE.CylinderGeometry(0.015, 0.015, len * 0.50, 8));
  addPart(pistonGrp, lowerCylGeo, bronzeMat, 0, -len * 0.22, 0, 0, 0, 0, 'hydraulic_barrel');
  addPart(pistonGrp, collarGeo, brassMat, 0, len * 0.04, 0, 0, 0, 0, 'hydraulic_collar');
  addPart(pistonGrp, upperRodGeo, ironMat, 0, len * 0.24, 0, 0, 0, 0, 'hydraulic_rod');

  // Twin flanking brass cheek arms centered directly along the hinge-to-knuckle axis (zero clipping!)
  const cheekGeo = bank.ownGeo(new THREE.BoxGeometry(0.024, len * 0.96, 0.036));
  addPart(pistonGrp, cheekGeo, brassMat, -0.056, 0, 0, 0, 0, 0, 'cheek_arm_l');
  addPart(pistonGrp, cheekGeo, brassMat, 0.056, 0, 0, 0, 0, 0, 'cheek_arm_r');
  g.add(pistonGrp);

  // 4. Upper cast-iron / brass pivot knuckle cylinder with glowing cyan side indicator lenses
  const knuckleDrumGeo = bank.ownGeo(new THREE.CylinderGeometry(0.043, 0.043, 0.146, 8));
  knuckleDrumGeo.rotateZ(Math.PI / 2);
  addPart(g, knuckleDrumGeo, ironMat, 0, 0.368, 0.625, 0, 0, 0, 'knuckle_drum');

  const knuckleRingGeo = bank.ownGeo(new THREE.CylinderGeometry(0.049, 0.049, 0.020, 8));
  knuckleRingGeo.rotateZ(Math.PI / 2);
  addPart(g, knuckleRingGeo, brassMat, -0.066, 0.368, 0.625, 0, 0, 0, 'knuckle_ring_l');
  addPart(g, knuckleRingGeo, brassMat, 0.066, 0.368, 0.625, 0, 0, 0, 'knuckle_ring_r');

  const lensGeo = bank.ownGeo(new THREE.CylinderGeometry(0.021, 0.021, 0.016, 8));
  lensGeo.rotateZ(Math.PI / 2);
  const lensL = addPart(g, lensGeo, lensMat, -0.074, 0.368, 0.625, 0, 0, 0, 'knuckle_lens_l');
  const lensR = addPart(g, lensGeo, lensMat, 0.074, 0.368, 0.625, 0, 0, 0, 'knuckle_lens_r');
  lensL.castShadow = false;
  lensR.castShadow = false;

  // 5. Curved top brass saddle bracket gripping cleanly over the basalt rim crest
  const saddleTopGeo = bank.ownGeo(new THREE.BoxGeometry(0.144, 0.034, 0.172));
  addPart(g, saddleTopGeo, brassMat, 0, 0.394, 0.548, -0.05, 0, 0, 'saddle_top');
  const saddleSpineGeo = bank.ownGeo(new THREE.BoxGeometry(0.050, 0.022, 0.180));
  addPart(g, saddleSpineGeo, bronzeMat, 0, 0.412, 0.554, -0.05, 0, 0, 'saddle_spine');
  // Downward inner gripping jaw biting into the crater rim edge
  const saddleLipGeo = bank.ownGeo(new THREE.BoxGeometry(0.130, 0.088, 0.036));
  addPart(g, saddleLipGeo, brassMat, 0, 0.358, 0.460, 0.22, 0, 0, 'saddle_inner_lip');
  // Side flange plates straddling the crest
  const flangeGeo = bank.ownGeo(new THREE.BoxGeometry(0.022, 0.056, 0.132));
  addPart(g, flangeGeo, bronzeMat, -0.066, 0.372, 0.542, -0.04, 0, 0, 'saddle_flange_l');
  addPart(g, flangeGeo, bronzeMat, 0.066, 0.372, 0.542, -0.04, 0, 0, 'saddle_flange_r');
  // Two top recessed rivets
  const topRivetGeo = bank.ownGeo(new THREE.CylinderGeometry(0.011, 0.012, 0.014, 6));
  addPart(g, topRivetGeo, ironMat, -0.045, 0.413, 0.515, 0, 0, 0, 'saddle_rivet_l');
  addPart(g, topRivetGeo, ironMat, 0.045, 0.413, 0.515, 0, 0, 0, 'saddle_rivet_r');

  return g;
}

export function buildShardglassB(opts: ForgeResourceOptions = {}): ForgeResourceRig {
  const style: ForgeResourceStyle = opts.style === 'illustrated' ? 'illustrated' : 'realistic';
  const isReal = style === 'realistic';
  const bank = createResourceBank();

  const root = new THREE.Group();
  root.name = 'shardglass_b';
  const base = new THREE.Group();
  base.name = 'base';
  const core = new THREE.Group();
  core.name = 'core';
  root.add(base, core);

  // Materials — lifted charcoal-slate basalt so facets sculpt crisply under studio lighting
  const basaltMat = makeBasaltRockMat(bank, style, isReal ? '#56606b' : '#5e6874', 4109, {
    roughness: isReal ? 0.89 : 0.92,
    metalness: isReal ? 0.14 : 0.10,
    seamColor: isReal ? 'rgba(65,220,210,0.28)' : 'rgba(104,244,234,0.38)',
    normalScale: isReal ? 0.78 : 0.42,
    name: 'shardglass_basalt',
  });
  const basaltDarkMat = makeBasaltRockMat(bank, style, isReal ? '#3e4752' : '#46505b', 4177, {
    roughness: isReal ? 0.88 : 0.92,
    metalness: isReal ? 0.16 : 0.12,
    normalScale: isReal ? 0.68 : 0.38,
    name: 'shardglass_basalt_inner',
  });
  // Warmer weathered antique bronze-brass so sunlit flat surfaces stay rich and metallic
  const brassMat = makeMachinedBrassMat(bank, style, isReal ? '#b88e47' : '#c89c52', {
    roughness: isReal ? 0.46 : 0.38,
    metalness: isReal ? 0.84 : 0.56,
    name: 'shardglass_brass',
  });
  const bronzeMat = makeMachinedBrassMat(bank, style, isReal ? '#7e6032' : '#8f6c3a', {
    roughness: isReal ? 0.56 : 0.46,
    metalness: isReal ? 0.78 : 0.48,
    name: 'shardglass_bronze',
  });
  const ironMat = makeCastIronMat(bank, style, isReal ? '#565d66' : '#626a74', {
    roughness: isReal ? 0.46 : 0.42,
    metalness: isReal ? 0.76 : 0.46,
    name: 'shardglass_iron',
  });
  const fissureMat = makeGlowingSeamMat(
    bank,
    style,
    '#3ce8dc',
    '#18c6bc',
    isReal ? 0.72 : 0.68,
    'shardglass_fissure',
  );
  const lensMat = makeGlowingSeamMat(
    bank,
    style,
    '#6af8ec',
    '#1fd6ca',
    isReal ? 0.90 : 0.84,
    'shardglass_lens',
  );
  const poolMat = makeCraterPoolMaterial(bank, style, 'shardglass_pool');
  const haloMat = makePoolHaloMaterial(bank, style);
  const crystalMainMat = makeCrystalGradientMaterial(bank, style, false, 'shardglass_crystal_main');
  const crystalHeartMat = makeCrystalGradientMaterial(bank, style, true, 'shardglass_crystal_heart');

  // --- BASE: Solid flat-bottomed basalt foundation disc (strictly BELOW the recessed pool!) ---
  const floorDiscGeo = bank.ownGeo(makeFracturedRockSlabGeo(0.68, 0.74, 0.132, 12, 0.04, 1903));
  addPart(base, floorDiscGeo, basaltDarkMat, 0, 0, 0, 0, 0, 0, 'crater_floor_disc');

  // 9 angular chamfered basalt crater rim chunks aligned so clamps straddle chunks 0, 3, 6
  const chunkCount = 9;
  const startAngle = Math.PI * 0.5; // Clamp 0 faces +Z
  const stepAngle = (Math.PI * 2) / chunkCount; // 40°
  const halfSpan = stepAngle * 0.448; // crisp ~4.2° recessed glowing fissure crack between chunks!

  for (let i = 0; i < chunkCount; i++) {
    const angCenter = startAngle + i * stepAngle;
    const isClampSeat = i % 3 === 0;
    const chunkGeo = bank.ownGeo(makeRimChunkGeo(angCenter, halfSpan, 5000 + i * 73, isClampSeat));
    addPart(base, chunkGeo, basaltMat, 0, 0, 0, 0, 0, 0, `rim_chunk_${i}`);

    // Solid 3D glowing cyan energy fissure wedge snaking through the gap between chunks
    const fissureAng = angCenter + stepAngle * 0.5;
    const fisGeo = bank.ownGeo(makeFissureWedgeGeo(fissureAng, 6100 + i * 59));
    const fisMesh = addPart(base, fisGeo, fissureMat, 0, 0, 0, 0, 0, 0, `fissure_${i}`);
    fisMesh.castShadow = false;
    fisMesh.receiveShadow = false;
  }

  // Secondary low outer volcanic basalt toes nestled tightly around base between clamps
  const randToe = mulberry32(4321);
  for (let i = 0; i < 6; i++) {
    const sector = Math.floor(i / 2);
    const offset = i % 2 === 0 ? 0.36 : 0.64;
    const ang = startAngle + sector * ((Math.PI * 2) / 3) + offset * ((Math.PI * 2) / 3);
    const r = 0.72 + randToe() * 0.04;
    const toeGeo = bank.ownGeo(
      makeFracturedRockSlabGeo(0.08 + randToe() * 0.025, 0.135 + randToe() * 0.035, 0.095 + randToe() * 0.04, 5, 0.15, 7000 + i * 19),
    );
    addPart(base, toeGeo, basaltMat, Math.cos(ang) * r, 0, Math.sin(ang) * r, 0, ang, 0, `basalt_toe_${i}`);
  }

  // Recessed hollow crater glowing energy pool (clearly visible at y = 0.145 inside the bowl!)
  const poolGeo = bank.ownGeo(new THREE.CircleGeometry(0.495, 20));
  poolGeo.rotateX(-Math.PI / 2);
  const poolMesh = addPart(base, poolGeo, poolMat, 0, 0.145, 0, 0, 0, 0, 'crater_energy_pool');
  poolMesh.castShadow = false;
  poolMesh.receiveShadow = false;
  poolMesh.userData.pulseBase = isReal ? 0.94 : 0.86;
  poolMesh.userData.pulseAmp = 0.14;

  const haloGeo = bank.ownGeo(new THREE.CircleGeometry(0.44, 18));
  haloGeo.rotateX(-Math.PI / 2);
  const haloMesh = addPart(base, haloGeo, haloMat, 0, 0.172, 0, 0, 0, 0, 'crater_energy_halo');
  haloMesh.castShadow = false;
  haloMesh.receiveShadow = false;
  haloMesh.userData.pulseBase = isReal ? 0.85 : 0.78;
  haloMesh.userData.pulseAmp = 0.18;

  // --- 3 EVENLY-SPACED (120°) MACHINED-BRASS ANCHOR CLAMPS ---
  for (let i = 0; i < 3; i++) {
    const ang = startAngle + i * ((Math.PI * 2) / 3);
    const clamp = buildAnchorClamp(bank, brassMat, bronzeMat, ironMat, lensMat, i);
    clamp.rotation.y = Math.atan2(Math.cos(ang), Math.sin(ang));
    base.add(clamp);
  }

  // --- HERO CORE: Asymmetrical dramatic cluster of 7 sharp faceted cyan-teal crystal spires ---
  const spireSpecs: Array<{
    x: number;
    y: number;
    z: number;
    r: number;
    h: number;
    sides: number;
    tip: number;
    taper: number;
    rx: number;
    ry: number;
    rz: number;
    seed: number;
    heart?: boolean;
  }> = [
    // #1 Dominant tall tilted main spire
    { x: 0.07, y: 0.10, z: -0.05, r: 0.168, h: 1.20, sides: 6, tip: 0.25, taper: 0.91, rx: -0.08, ry: 0.42, rz: -0.23, seed: 801 },
    // #2 Tall-medium left flanking spire (opposing V-wing silhouette)
    { x: -0.17, y: 0.10, z: 0.02, r: 0.125, h: 0.87, sides: 6, tip: 0.27, taper: 0.88, rx: 0.08, ry: 0.18, rz: 0.34, seed: 802 },
    // #3 Medium rear-left spire
    { x: -0.11, y: 0.10, z: -0.14, r: 0.106, h: 0.72, sides: 6, tip: 0.26, taper: 0.90, rx: -0.17, ry: 0.85, rz: 0.17, seed: 803 },
    // #4 Medium right-flank spire
    { x: 0.20, y: 0.10, z: 0.05, r: 0.108, h: 0.64, sides: 6, tip: 0.29, taper: 0.86, rx: 0.14, ry: 0.32, rz: -0.42, seed: 804 },
    // #5 Medium rear-center-right spire (rich back/top silhouette)
    { x: 0.01, y: 0.10, z: -0.19, r: 0.100, h: 0.66, sides: 6, tip: 0.27, taper: 0.88, rx: -0.30, ry: 0.55, rz: -0.07, seed: 805 },
    // #6 Smaller foreground-left luminous heart crystal
    { x: -0.07, y: 0.10, z: 0.15, r: 0.088, h: 0.45, sides: 6, tip: 0.31, taper: 0.86, rx: 0.22, ry: 0.15, rz: 0.16, seed: 806, heart: true },
    // #7 Smaller foreground-right luminous heart shard
    { x: 0.12, y: 0.10, z: 0.16, r: 0.078, h: 0.39, sides: 5, tip: 0.32, taper: 0.84, rx: 0.25, ry: 0.62, rz: -0.22, seed: 807, heart: true },
  ];

  for (let i = 0; i < spireSpecs.length; i++) {
    const s = spireSpecs[i]!;
    const geo = bank.ownGeo(makeCrystalSpireGeo(s.r, s.h, s.sides, s.tip, s.seed, s.taper));
    const mat = s.heart ? crystalHeartMat : crystalMainMat;
    addPart(core, geo, mat, s.x, s.y, s.z, s.rx, s.ry, s.rz, `crystal_spire_${i}`);
  }

  // Ensure exact ground contact at y = 0
  seatRigBaseOnGround(root, 0);

  const parts: ForgeResourceParts = {
    base,
    core,
    animSpinners: [],
    animBobbers: [],
    animPulses: [poolMesh, haloMesh],
  };

  let currentDepletion = 1;
  const setDepletion = (frac: number) => {
    currentDepletion = frac;
    applyResourceDepletion(parts, frac);
  };

  const setPose = (pose: string) => {
    if (pose === 'half') setDepletion(0.55);
    else if (pose === 'low') setDepletion(0.22);
    else setDepletion(1.0);
  };

  const update = (timeSec: number) => {
    stepResourceParts(parts, timeSec, isReal ? 1.1 : 0.96);
    if (currentDepletion < 0.999) {
      const f = Math.max(0, Math.min(1, currentDepletion));
      for (const m of parts.animPulses) {
        const mat = m.material;
        if (mat instanceof THREE.MeshStandardMaterial) {
          mat.emissiveIntensity *= 0.35 + 0.65 * f;
        }
      }
    }
  };

  return {
    id: 'shardglass_b',
    style,
    root,
    parts,
    update,
    setDepletion,
    setPose,
    dispose: () => bank.disposeAll(),
  };
}

export default buildShardglassB;
