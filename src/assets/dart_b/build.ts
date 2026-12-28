/**
 * Dart B (Rifle Trooper) — High-detail sculpted, dual-style, animation-ready Three.js recon trooper.
 *
 * Pass 2 sculpted overhaul engineered to match the canonical Dart B concept sheet & turnaround refs:
 * - Dual style: `'illustrated'` (matte dusty cobalt-slate enamel, inked seams, cool weathered pewter)
 *   and `'realistic'` (paired albedo + Sobel normal + roughness + metalness PBR maps, heat-blued
 *   alloys, physical glass visor dome & deep smoky optical scope lens).
 * - Smooth sculpted rounded dome recon helmet with brow overhang, recessed cyan V-visor, tapered jaw,
 *   prominent layered circular ear comms hubs, and sleek raked antennae (thin whip R, blade fin L).
 * - Broad sculpted V-angled pectoral cuirass, high armored neck gorget, compact overlapping armored
 *   abs/spine with curved twin hydraulic waist hoses, and domed curved shoulder pauldrons with
 *   canonical Breach amber + white chevron markings.
 * - Contoured jump-pack housing tucked snug behind shoulders, 3 spaced hollow conical thruster bells
 *   with warm inner glow rings, sleek tapered dorsal stabilizer fins (NO tip cubes!), and wide
 *   near-horizontal swept airfoil wings with symmetric amber-black chevron stripes.
 * - Athletic wider A-stance contoured recon legs with thicker beveled thighs (diagonal white+amber
 *   stripe on RIGHT thigh only), curved greaves, integrated bolted rear hydraulic pistons (`name='piston'`),
 *   and wide chunky flared split-toe heavy exo-boots.
 * - Compact aggressive magnetic pulse rifle strictly in RIGHT hand (2-bone arm IK locks LEFT hand
 *   cupping underneath foregrip shroud), detailed ribbed/bolted drum mag, dark smoky optic scope,
 *   recessed amber handguard heat vents, crisp cooling slits, fluted muzzle brake with subtle ember
 *   ring, and ink-free layered translucent VFX (`userData.noInk = true`).
 * - Node-safe procedural canvas textures (`typeof document !== 'undefined'`).
 */
import * as THREE from 'three';
import {
  addMesh,
  addTube,
  createPistonTracker,
  disposeForgeRig,
  extrudePoly,
  makeBevelArmor,
  makeCrystalTex,
  makeGlowTex,
  makeIllustratedEnamel,
  makeIllustratedHazard,
  makeIllustratedPewter,
  makeRealisticEnamelPBR,
  makeRealisticHazardPBR,
  makeRealisticHosePBR,
  makeRealisticSteelPBR,
  normalizeBoxUV,
  type ForgeUnitOptions,
  type ForgeUnitRig,
} from '../forge-kit.ts';

export type DartBPose = 'turnaround' | 'idle' | 'sprint' | 'aim' | 'attack';

export interface DartBJoints extends Record<string, THREE.Object3D> {
  root: THREE.Group;
  pelvis: THREE.Group;
  waist: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  jumpPack: THREE.Group;
  wingL: THREE.Group;
  wingR: THREE.Group;
  shoulderR: THREE.Group;
  upperArmR: THREE.Group;
  forearmR: THREE.Group;
  handR: THREE.Group;
  rifle: THREE.Group;
  drumMag: THREE.Group;
  shoulderL: THREE.Group;
  upperArmL: THREE.Group;
  forearmL: THREE.Group;
  handL: THREE.Group;
  thighR: THREE.Group;
  shinR: THREE.Group;
  footR: THREE.Group;
  thighL: THREE.Group;
  shinL: THREE.Group;
  footL: THREE.Group;
}

export type DartBRig = ForgeUnitRig<DartBJoints>;

export interface DartBFxRefs {
  visorMat: THREE.MeshStandardMaterial;
  ventMat: THREE.MeshStandardMaterial;
  muzzleTipMat: THREE.MeshStandardMaterial;
  muzzleFlash: THREE.Group;
  thrusterFlames: THREE.Group[];
  thrusterGlowMat: THREE.MeshStandardMaterial;
  foregripAnchor: THREE.Object3D;
  stockAnchor: THREE.Object3D;
  leftHandIK: (targetWorld: THREE.Vector3, elbowHintWorld: THREE.Vector3) => void;
  rightHandIK: (targetWorld: THREE.Vector3, elbowHintWorld: THREE.Vector3) => void;
}

// Exported exact rest leg constants for grounded 2-bone IK in animate.ts
export const DART_B_PELVIS_REST_Y = 0.95;
export const DART_B_HIP_OFFSET_Y = -0.05;
export const DART_B_HIP_OFFSET_X = 0.19;
export const DART_B_HIP_REST: readonly [number, number, number] = [0, 0, 0];
export const DART_B_KNEE_REST: readonly [number, number, number] = [0, -0.425, 0.02];
export const DART_B_FOOT_REST: readonly [number, number, number] = [0, -0.83, 0];
export const DART_B_SOLE_HEIGHT = 0.070;
export const DART_B_HALF_TOE_LEN = 0.145;

const UPPER_ARM_LEN = 0.25;
const FOREARM_LEN = 0.25;

const _tmpA = new THREE.Vector3();
const _tmpB = new THREE.Vector3();
const _tmpC = new THREE.Vector3();
const _tmpD = new THREE.Vector3();
const _tmpE = new THREE.Vector3();
const _tmpQ = new THREE.Quaternion();
const _tmpM = new THREE.Matrix4();

/** Analytical 2-bone arm IK in parent-local space (bones point along local `-Y`). */
function solveArmIK(
  shoulderJoint: THREE.Group,
  upperArm: THREE.Group,
  forearm: THREE.Group,
  targetWorld: THREE.Vector3,
  elbowHintWorld: THREE.Vector3,
  l1 = UPPER_ARM_LEN,
  l2 = FOREARM_LEN,
): void {
  const parent = shoulderJoint.parent;
  if (!parent) return;
  parent.updateMatrixWorld(true);

  const sPos = _tmpA.copy(shoulderJoint.position);
  const tLocal = _tmpB.copy(targetWorld);
  parent.worldToLocal(tLocal);
  const hLocal = _tmpC.copy(elbowHintWorld);
  parent.worldToLocal(hLocal);

  const toTarget = _tmpD.subVectors(tLocal, sPos);
  const rawD = toTarget.length();
  const dMin = Math.abs(l1 - l2) + 0.015;
  const dMax = (l1 + l2) * 0.985;
  const d = Math.min(dMax, Math.max(dMin, rawD));
  const dir = rawD > 1e-5 ? toTarget.multiplyScalar(1 / rawD) : new THREE.Vector3(0, -1, 0);

  const toHint = _tmpE.subVectors(hLocal, sPos);
  toHint.addScaledVector(dir, -toHint.dot(dir));
  if (toHint.lengthSq() < 1e-6) toHint.set(0, -0.5, -1);
  toHint.normalize();

  const cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  const upperDir = new THREE.Vector3()
    .addScaledVector(dir, cosA)
    .addScaledVector(toHint, sinA)
    .normalize();

  const elbowPos = sPos.clone().addScaledVector(upperDir, l1);
  const foreDir = tLocal.clone().sub(elbowPos).normalize();

  const sideAxis = new THREE.Vector3().crossVectors(upperDir, foreDir);
  if (sideAxis.lengthSq() < 1e-5) sideAxis.crossVectors(upperDir, toHint);
  sideAxis.normalize();

  const buildQuat = (downDir: THREE.Vector3, rightHint: THREE.Vector3): THREE.Quaternion => {
    const yAxis = downDir.clone().negate().normalize();
    const xAxis = rightHint.clone().addScaledVector(yAxis, -rightHint.dot(yAxis));
    if (xAxis.lengthSq() < 1e-5) xAxis.set(1, 0, 0);
    xAxis.normalize();
    const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
    _tmpM.makeBasis(xAxis, yAxis, zAxis);
    return new THREE.Quaternion().setFromRotationMatrix(_tmpM);
  };

  const qUpperWorld = buildQuat(upperDir, sideAxis);
  shoulderJoint.quaternion.identity();
  upperArm.quaternion.copy(qUpperWorld);

  const qForeWorld = buildQuat(foreDir, sideAxis);
  _tmpQ.copy(qUpperWorld).invert();
  forearm.quaternion.copy(_tmpQ.multiply(qForeWorld));
}

/** Paint dusty cobalt-slate armor with crisp tactical stripes, white chevrons, or wing hazard edges. */
function paintArmorVariant(
  canvas: HTMLCanvasElement,
  variant: 'pauldronR' | 'pauldronL' | 'thighR' | 'wing' | 'fin' | 'chest',
  amberHex: string,
  whiteHex: string,
): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const s = canvas.width;
  ctx.save();
  if (variant === 'pauldronR') {
    // Upper Breach amber band + bold crisp white chevron + lower amber edge trim
    ctx.fillStyle = amberHex;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.22); ctx.lineTo(s, s * 0.16);
    ctx.lineTo(s, s * 0.29); ctx.lineTo(0, s * 0.35);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = whiteHex;
    ctx.beginPath();
    ctx.moveTo(s * 0.04, s * 0.44); ctx.lineTo(s * 0.50, s * 0.28); ctx.lineTo(s * 0.96, s * 0.44);
    ctx.lineTo(s * 0.96, s * 0.57); ctx.lineTo(s * 0.50, s * 0.41); ctx.lineTo(s * 0.04, s * 0.57);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = amberHex;
    ctx.fillRect(0, s * 0.80, s, s * 0.13);
  } else if (variant === 'pauldronL') {
    // Matching white curved tactical stripe + Breach amber trim band
    ctx.fillStyle = whiteHex;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.32); ctx.lineTo(s, s * 0.24);
    ctx.lineTo(s, s * 0.39); ctx.lineTo(0, s * 0.47);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = amberHex;
    ctx.fillRect(0, s * 0.78, s, s * 0.15);
    ctx.fillStyle = amberHex;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.18); ctx.lineTo(s * 0.45, s * 0.12);
    ctx.lineTo(s * 0.45, s * 0.20); ctx.lineTo(0, s * 0.26);
    ctx.closePath(); ctx.fill();
  } else if (variant === 'thighR') {
    // Crisp diagonal white + Breach amber stripe cleanly across front & outer thigh plate
    ctx.fillStyle = whiteHex;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.46); ctx.lineTo(s, s * 0.14);
    ctx.lineTo(s, s * 0.26); ctx.lineTo(0, s * 0.58);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = amberHex;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.61); ctx.lineTo(s, s * 0.29);
    ctx.lineTo(s, s * 0.40); ctx.lineTo(0, s * 0.72);
    ctx.closePath(); ctx.fill();
  } else if (variant === 'wing') {
    // Symmetric amber-black diagonal chevron band along trailing edge (normalized UV X=root->tip, Y=trailing->leading)
    ctx.fillStyle = '#252629';
    ctx.fillRect(0, s * 0.70, s, s * 0.28);
    ctx.fillStyle = amberHex;
    for (let x = -s * 0.15; x < s * 1.15; x += s * 0.16) {
      ctx.beginPath();
      ctx.moveTo(x, s * 0.70); ctx.lineTo(x + s * 0.08, s * 0.70);
      ctx.lineTo(x + s * 0.15, s * 0.98); ctx.lineTo(x + s * 0.07, s * 0.98);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = whiteHex;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(s * 0.10, s * 0.18, s * 0.34, s * 0.055);
    ctx.globalAlpha = 1.0;
  } else if (variant === 'fin') {
    // Flush painted amber warning band near dorsal fin tip (NO protruding cube!)
    ctx.fillStyle = amberHex;
    ctx.fillRect(0, s * 0.06, s, s * 0.16);
    ctx.fillStyle = '#252629';
    ctx.fillRect(0, s * 0.22, s, s * 0.04);
  } else if (variant === 'chest') {
    // Clean subtle cobalt armor (no stray diagonal dash on chest bevel!)
    ctx.strokeStyle = 'rgba(26,24,22,0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(s * 0.22, s * 0.22, s * 0.56, s * 0.56);
  }
  ctx.strokeStyle = 'rgba(26,24,22,0.38)';
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, s - 28, s - 28);
  ctx.restore();
}

function makeStripedArmor(
  realistic: boolean,
  seed: number,
  topHex: string,
  midHex: string,
  botHex: string,
  variant: 'pauldronR' | 'pauldronL' | 'thighR' | 'wing' | 'fin' | 'chest',
) {
  const amberHex = realistic ? '#d68822' : '#e0922a';
  const whiteHex = realistic ? '#dedad0' : '#ebe7dc';
  if (!realistic) {
    const tex = makeIllustratedEnamel(seed, topHex, midHex, botHex, true, 'rgba(196,200,206,0.52)');
    if (tex) {
      paintArmorVariant((tex as THREE.CanvasTexture).image as HTMLCanvasElement, variant, amberHex, whiteHex);
      (tex as THREE.CanvasTexture).needsUpdate = true;
    }
    return { map: tex, normalMap: null, roughnessMap: null, metalnessMap: null };
  }
  const pbr = makeRealisticEnamelPBR(seed, topHex, midHex, botHex, '#aeb5bd');
  if (pbr.map) {
    paintArmorVariant((pbr.map as THREE.CanvasTexture).image as HTMLCanvasElement, variant, amberHex, whiteHex);
    (pbr.map as THREE.CanvasTexture).needsUpdate = true;
  }
  return pbr;
}

/** Solid closed manifold arched shoulder pauldron wrapping muscularly halfway down upper arm. */
function makeSolidPauldronGeo(side: -1 | 1): THREE.BufferGeometry {
  const pts: [number, number][] = [
    [-0.088, 0.088],
    [0.022, 0.104],
    [0.108, 0.058],
    [0.136, -0.060],
    [0.130, -0.162],
    [0.076, -0.158],
    [0.074, -0.036],
    [0.044, 0.030],
    [-0.024, 0.044],
    [-0.088, 0.034],
  ];
  const geo = extrudePoly(pts, 0.228, 0.022, 2);
  normalizeBoxUV(geo);
  if (side === -1) {
    geo.scale(-1, 1, 1);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 3) {
      const x1 = pos.getX(i + 1), y1 = pos.getY(i + 1), z1 = pos.getZ(i + 1);
      pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));
      pos.setXYZ(i + 2, x1, y1, z1);
      const u1 = uv.getX(i + 1), v1 = uv.getY(i + 1);
      uv.setXY(i + 1, uv.getX(i + 2), uv.getY(i + 2));
      uv.setXY(i + 2, u1, v1);
    }
    geo.computeVertexNormals();
  }
  return geo;
}

/** Helper to mark translucent VFX meshes as `noInk` so Sobel never draws cartoon outlines around fire. */
function markNoInk(obj: THREE.Object3D): void {
  obj.traverse((c) => {
    c.userData.noInk = true;
  });
}

export function buildDartB(options: ForgeUnitOptions = {}): DartBRig {
  const style = options.style ?? 'illustrated';
  const realistic = style === 'realistic';
  const texList: THREE.Texture[] = [];
  const track = <T extends THREE.Texture | null | undefined>(t: T): T => {
    if (t) texList.push(t);
    return t;
  };

  // ============================================================
  // MATERIALS — Gritty dusty cobalt-slate (#3c6e9c) + cool pewter steel
  // ============================================================
  let matCobalt: THREE.MeshStandardMaterial;
  let matCobaltDark: THREE.MeshStandardMaterial;
  let matChest: THREE.MeshStandardMaterial;
  let matPauldronR: THREE.MeshStandardMaterial;
  let matPauldronL: THREE.MeshStandardMaterial;
  let matThighR: THREE.MeshStandardMaterial;
  let matWing: THREE.MeshStandardMaterial;
  let matFin: THREE.MeshStandardMaterial;
  let matAmber: THREE.MeshStandardMaterial;
  let matHazard: THREE.MeshStandardMaterial;
  let matOliveSuit: THREE.MeshStandardMaterial;
  let matSteel: THREE.MeshStandardMaterial;
  let matDarkSteel: THREE.MeshStandardMaterial;
  let matRod: THREE.MeshStandardMaterial;
  let matGunmetal: THREE.MeshStandardMaterial;
  let matBarrel: THREE.MeshStandardMaterial;
  let matHose: THREE.MeshStandardMaterial;
  let matVisorGlass: THREE.Material | null = null;

  const visorTex = track(makeGlowTex('#dcfbff', '#46e2fc', '#1488b0'));
  const ventTex = track(makeGlowTex('#ffe6a6', '#f29024', '#9e3e0c'));
  const scopeTex = track(makeCrystalTex('#38748a', '#193b4d', '#0b1922'));

  const matVisorGlow = new THREE.MeshStandardMaterial({
    color: visorTex ? '#ffffff' : '#4ce4ff',
    map: visorTex,
    emissive: new THREE.Color('#20c8ee'),
    emissiveMap: visorTex,
    emissiveIntensity: realistic ? 1.25 : 1.35,
    roughness: 0.14,
    metalness: 0.08,
  });

  const matVentGlow = new THREE.MeshStandardMaterial({
    color: ventTex ? '#ffffff' : '#f29224',
    map: ventTex,
    emissive: new THREE.Color('#f07814'),
    emissiveMap: ventTex,
    emissiveIntensity: 0.85,
    roughness: 0.30,
    metalness: 0.08,
  });

  const matMuzzleTip = new THREE.MeshStandardMaterial({
    color: '#d97a1c',
    emissive: new THREE.Color('#ff7a14'),
    emissiveIntensity: 0.85,
    roughness: 0.32,
    metalness: 0.35,
  });

  // Recessed dark smoky optical scope glass (no toy cyan disc!)
  const matScopeLens = new THREE.MeshStandardMaterial({
    color: scopeTex ? '#ffffff' : '#1b3c50',
    map: scopeTex,
    emissive: new THREE.Color('#13506b'),
    emissiveIntensity: 0.32,
    roughness: 0.06,
    metalness: 0.25,
  });

  const matThrusterGlow = new THREE.MeshStandardMaterial({
    color: '#f2a44c',
    emissive: new THREE.Color('#e87c18'),
    emissiveIntensity: 0.45,
    roughness: 0.35,
    metalness: 0.15,
  });

  const matFlameOuter = new THREE.MeshBasicMaterial({
    color: '#ff8e28',
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const matFlameInner = new THREE.MeshBasicMaterial({
    color: '#ffe6a8',
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const matFlashCore = new THREE.MeshBasicMaterial({
    color: '#fff4cf',
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  // Soft radial alpha star texture for ink-free muzzle flash cross planes
  const flashStarTex = track(makeGlowTex('rgba(255,250,220,1.0)', 'rgba(255,172,58,0.65)', 'rgba(255,120,20,0.0)'));
  const matFlashOuter = new THREE.MeshBasicMaterial({
    color: '#ff9c32',
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const matFlashStar = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    map: flashStarTex,
    transparent: true,
    opacity: 0.90,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  if (realistic) {
    const cob = makeRealisticEnamelPBR(101, '#507699', '#365978', '#243e56', '#b8bec6');
    const cobD = makeRealisticEnamelPBR(102, '#41607d', '#2b4661', '#1d3145', '#a8aeb6');
    const ch = makeStripedArmor(true, 109, '#507699', '#365978', '#243e56', 'chest');
    const pR = makeStripedArmor(true, 103, '#507699', '#365978', '#243e56', 'pauldronR');
    const pL = makeStripedArmor(true, 104, '#507699', '#365978', '#243e56', 'pauldronL');
    const tR = makeStripedArmor(true, 105, '#507699', '#365978', '#243e56', 'thighR');
    const wg = makeStripedArmor(true, 106, '#507699', '#365978', '#243e56', 'wing');
    const fn = makeStripedArmor(true, 108, '#507699', '#365978', '#243e56', 'fin');
    const amb = makeRealisticEnamelPBR(107, '#e6a038', '#cf801d', '#a86012', '#c8ccd0');
    const haz = makeRealisticHazardPBR('slash', 4, '#d99426', '#232528');
    const stl = makeRealisticSteelPBR('#b4bac2', false, 201);
    const dkStl = makeRealisticSteelPBR('#7f8690', false, 202);
    const gun = makeRealisticSteelPBR('#6d737a', false, 203);
    const brl = makeRealisticSteelPBR('#79808a', true, 204);
    const hose = makeRealisticHosePBR();
    const olv = makeRealisticEnamelPBR(205, '#737864', '#5a5f4d', '#44483a', '#90959a');

    for (const set of [cob, cobD, ch, pR, pL, tR, wg, fn, amb, haz, stl, dkStl, gun, brl, hose, olv]) {
      track(set.map); track(set.normalMap); track(set.roughnessMap); track(set.metalnessMap);
    }

    const enamelOpts = (set: typeof cob) => ({
      color: set.map ? '#ffffff' : '#365978',
      map: set.map,
      normalMap: set.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: set.roughnessMap,
      metalnessMap: set.metalnessMap,
      roughness: set.roughnessMap ? 1.0 : 0.76,
      metalness: set.metalnessMap ? 1.0 : 0.14,
    });

    matCobalt = new THREE.MeshStandardMaterial(enamelOpts(cob));
    matCobaltDark = new THREE.MeshStandardMaterial(enamelOpts(cobD));
    matChest = new THREE.MeshStandardMaterial(enamelOpts(ch));
    matPauldronR = new THREE.MeshStandardMaterial(enamelOpts(pR));
    matPauldronL = new THREE.MeshStandardMaterial(enamelOpts(pL));
    matThighR = new THREE.MeshStandardMaterial(enamelOpts(tR));
    matWing = new THREE.MeshStandardMaterial(enamelOpts(wg));
    matFin = new THREE.MeshStandardMaterial(enamelOpts(fn));
    matAmber = new THREE.MeshStandardMaterial(enamelOpts(amb));
    matHazard = new THREE.MeshStandardMaterial(enamelOpts(haz));
    matOliveSuit = new THREE.MeshStandardMaterial(enamelOpts(olv));
    matSteel = new THREE.MeshStandardMaterial({
      color: '#ffffff', map: stl.map, normalMap: stl.normalMap, roughnessMap: stl.roughnessMap, roughness: 0.58, metalness: 0.84,
    });
    matDarkSteel = new THREE.MeshStandardMaterial({
      color: '#ffffff', map: dkStl.map, normalMap: dkStl.normalMap, roughnessMap: dkStl.roughnessMap, roughness: 0.68, metalness: 0.78,
    });
    matGunmetal = new THREE.MeshStandardMaterial({
      color: '#ffffff', map: gun.map, normalMap: gun.normalMap, roughnessMap: gun.roughnessMap, roughness: 0.64, metalness: 0.82,
    });
    matBarrel = new THREE.MeshStandardMaterial({
      color: '#ffffff', map: brl.map, normalMap: brl.normalMap, roughnessMap: brl.roughnessMap, roughness: 0.54, metalness: 0.88,
    });
    matRod = new THREE.MeshStandardMaterial({ color: '#e2e6ec', roughness: 0.14, metalness: 0.96 });
    matHose = new THREE.MeshStandardMaterial({
      color: '#ffffff', map: hose.map, normalMap: hose.normalMap, roughnessMap: hose.roughnessMap, roughness: 0.85, metalness: 0.18,
    });
    matVisorGlass = new THREE.MeshPhysicalMaterial({
      color: '#a8f4ff', roughness: 0.06, metalness: 0.04, transmission: 0.72, ior: 1.5, thickness: 0.04, transparent: true, opacity: 0.42, clearcoat: 1.0,
    });
  } else {
    // Illustrated mode — dusty tactical cobalt-slate + cool mid-value weathered pewter steel
    const cobTex = track(makeIllustratedEnamel(101, '#5d82a6', '#426688', '#2c4a66', true, 'rgba(196,200,206,0.52)'));
    const cobDTex = track(makeIllustratedEnamel(102, '#4c6d8c', '#365470', '#233b52', true, 'rgba(186,192,198,0.45)'));
    const ch = makeStripedArmor(false, 109, '#5d82a6', '#426688', '#2c4a66', 'chest');
    const pR = makeStripedArmor(false, 103, '#5d82a6', '#426688', '#2c4a66', 'pauldronR');
    const pL = makeStripedArmor(false, 104, '#5d82a6', '#426688', '#2c4a66', 'pauldronL');
    const tR = makeStripedArmor(false, 105, '#5d82a6', '#426688', '#2c4a66', 'thighR');
    const wg = makeStripedArmor(false, 106, '#5d82a6', '#426688', '#2c4a66', 'wing');
    const fn = makeStripedArmor(false, 108, '#5d82a6', '#426688', '#2c4a66', 'fin');
    track(ch.map); track(pR.map); track(pL.map); track(tR.map); track(wg.map); track(fn.map);
    const ambTex = track(makeIllustratedEnamel(107, '#e8a23c', '#d48422', '#b06614', false));
    const hazTex = track(makeIllustratedHazard('slash', 4, '#de9428', '#26282b'));
    const pewterTex = track(makeIllustratedPewter(707, '#c2c7cc'));
    const pewterDkTex = track(makeIllustratedPewter(708, '#a0a6ad'));
    const gunTex = track(makeIllustratedPewter(709, '#8c9198'));
    const olvTex = track(makeIllustratedEnamel(710, '#80856f', '#686d5a', '#4f5344', false, 'rgba(165,170,156,0.28)'));

    matCobalt = new THREE.MeshStandardMaterial({ color: cobTex ? '#ffffff' : '#426688', map: cobTex, roughness: 0.78, metalness: 0.14 });
    matCobaltDark = new THREE.MeshStandardMaterial({ color: cobDTex ? '#ffffff' : '#365470', map: cobDTex, roughness: 0.80, metalness: 0.14 });
    matChest = new THREE.MeshStandardMaterial({ color: ch.map ? '#ffffff' : '#426688', map: ch.map, roughness: 0.76, metalness: 0.14 });
    matPauldronR = new THREE.MeshStandardMaterial({ color: pR.map ? '#ffffff' : '#426688', map: pR.map, roughness: 0.74, metalness: 0.14 });
    matPauldronL = new THREE.MeshStandardMaterial({ color: pL.map ? '#ffffff' : '#426688', map: pL.map, roughness: 0.74, metalness: 0.14 });
    matThighR = new THREE.MeshStandardMaterial({ color: tR.map ? '#ffffff' : '#426688', map: tR.map, roughness: 0.74, metalness: 0.14 });
    matWing = new THREE.MeshStandardMaterial({ color: wg.map ? '#ffffff' : '#426688', map: wg.map, roughness: 0.74, metalness: 0.16 });
    matFin = new THREE.MeshStandardMaterial({ color: fn.map ? '#ffffff' : '#426688', map: fn.map, roughness: 0.74, metalness: 0.16 });
    matAmber = new THREE.MeshStandardMaterial({ color: ambTex ? '#ffffff' : '#d48422', map: ambTex, roughness: 0.70, metalness: 0.12 });
    matHazard = new THREE.MeshStandardMaterial({ color: hazTex ? '#ffffff' : '#de9428', map: hazTex, roughness: 0.74, metalness: 0.10 });
    matOliveSuit = new THREE.MeshStandardMaterial({ color: olvTex ? '#ffffff' : '#686d5a', map: olvTex, roughness: 0.84, metalness: 0.08 });
    matSteel = new THREE.MeshStandardMaterial({ color: '#c4cad0', map: pewterTex, roughness: 0.46, metalness: 0.24 });
    matDarkSteel = new THREE.MeshStandardMaterial({ color: '#90969e', map: pewterDkTex, roughness: 0.54, metalness: 0.26 });
    matGunmetal = new THREE.MeshStandardMaterial({ color: '#7e848c', map: gunTex, roughness: 0.50, metalness: 0.30 });
    matBarrel = new THREE.MeshStandardMaterial({ color: '#727880', map: gunTex, roughness: 0.42, metalness: 0.36 });
    matRod = new THREE.MeshStandardMaterial({ color: '#dce0e6', roughness: 0.22, metalness: 0.65 });
    matHose = new THREE.MeshStandardMaterial({ color: '#585c62', roughness: 0.78, metalness: 0.14 });
  }

  // Circular exposed mechanical joint drum with recessed bolt ring
  const addDrumJoint = (parent: THREE.Object3D, x: number, y: number, z: number, r: number, w: number, axis: 'x' | 'z' = 'x') => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const rz = axis === 'x' ? Math.PI / 2 : 0;
    const rx = axis === 'z' ? Math.PI / 2 : 0;
    addMesh(g, new THREE.CylinderGeometry(r, r, w, 16), matDarkSteel, { rx, rz });
    addMesh(g, new THREE.CylinderGeometry(r * 0.74, r * 0.74, w * 1.09, 14), matSteel, { rx, rz });
    addMesh(g, new THREE.CylinderGeometry(r * 0.38, r * 0.38, w * 1.16, 10), matDarkSteel, { rx, rz });
    const ringGeo = new THREE.TorusGeometry(r * 0.58, r * 0.08, 6, 14);
    for (const s of [-1, 1]) {
      addMesh(g, ringGeo, matDarkSteel, {
        x: axis === 'x' ? s * w * 0.54 : 0,
        z: axis === 'z' ? s * w * 0.54 : 0,
        ry: axis === 'x' ? Math.PI / 2 : 0,
      });
    }
    parent.add(g);
    return g;
  };

  // ============================================================
  // HIERARCHICAL RIG
  // ============================================================
  const root = new THREE.Group();
  root.name = `dart_b_${style}`;
  const pistonTracker = createPistonTracker(root, matDarkSteel, matSteel, matRod);

  const pelvis = new THREE.Group();
  pelvis.name = 'pelvis';
  pelvis.position.set(0, DART_B_PELVIS_REST_Y, 0);
  root.add(pelvis);

  // Wider sculpted pelvis block filling hip gap cleanly
  addMesh(pelvis, makeBevelArmor(0.35, 0.16, 0.25, 0.88, 0.022), matCobaltDark, { y: -0.01, z: 0.0 });
  addMesh(pelvis, makeBevelArmor(0.175, 0.21, 0.145, 0.62, 0.018), matCobalt, { y: -0.045, z: 0.095 });
  addMesh(pelvis, new THREE.BoxGeometry(0.06, 0.018, 0.02), matAmber, { y: 0.015, z: 0.162 });
  addMesh(pelvis, makeBevelArmor(0.30, 0.17, 0.11, 0.84, 0.018), matCobalt, { y: -0.015, z: -0.10 });
  for (const s of [-1, 1]) {
    // Beveled rear pelvic cheek plates breaking up flat brick silhouette
    addMesh(pelvis, makeBevelArmor(0.115, 0.135, 0.048, 0.80, 0.012), matCobaltDark, { x: s * 0.078, y: -0.015, z: -0.145, ry: s * 0.12 });
    // Hip armor skirt tabs filling hollow gap above thighs
    addMesh(pelvis, makeBevelArmor(0.095, 0.15, 0.23, 0.86, 0.016), matCobalt, { x: s * 0.175, y: 0.01, z: 0.005, rz: -s * 0.16 });
    addDrumJoint(pelvis, s * DART_B_HIP_OFFSET_X, DART_B_HIP_OFFSET_Y, 0.0, 0.072, 0.095, 'x');
  }

  // Compact overlapping armored waist & segmented spine
  const waist = new THREE.Group();
  waist.name = 'waist';
  waist.position.set(0, 0.075, 0);
  pelvis.add(waist);

  addMesh(waist, new THREE.CylinderGeometry(0.168, 0.148, 0.15, 14), matDarkSteel, { y: 0.055 });
  for (let i = 0; i < 3; i++) {
    const yy = 0.012 + i * 0.038;
    addMesh(waist, normalizeBoxUV(extrudePoly([
      [-0.145 + i * 0.008, -0.018], [0.145 - i * 0.008, -0.018],
      [0.16, 0.018], [-0.16, 0.018],
    ], 0.24, 0.012, 1)), i === 1 ? matCobaltDark : matSteel, { y: yy, z: 0.008 });
  }
  // Curved twin hydraulic hoses tucked snugly alongside waist
  for (const s of [-1, 1]) {
    addTube(waist, [
      [s * 0.145, -0.03, -0.05],
      [s * 0.178, 0.05, -0.07],
      [s * 0.158, 0.14, -0.10],
    ], 0.020, matHose, 10, 6);
  }
  // 3 Protruding armored rear spinal ribs on waist back
  for (let i = 0; i < 3; i++) {
    addMesh(waist, makeBevelArmor(0.145 - i * 0.010, 0.036, 0.068, 0.86, 0.008), i === 1 ? matCobaltDark : matSteel, {
      y: 0.005 + i * 0.044,
      z: -0.135,
    });
  }

  // Sculpted broad chest cuirass
  const torso = new THREE.Group();
  torso.name = 'torso';
  torso.position.set(0, 0.105, 0);
  waist.add(torso);

  // Dark pewter inner chassis
  addMesh(torso, makeBevelArmor(0.44, 0.36, 0.28, 1.06, 0.026), matDarkSteel, { y: 0.17, z: -0.01 });
  // Broad sculpted cobalt-slate breastplate with V-tapered lower edge
  addMesh(torso, normalizeBoxUV(extrudePoly([
    [-0.175, -0.14],
    [0.175, -0.14],
    [0.26, 0.06],
    [0.21, 0.19],
    [0.0, 0.21],
    [-0.21, 0.19],
    [-0.26, 0.06],
  ], 0.20, 0.028, 2)), matChest, { y: 0.205, z: 0.095 });
  // Raised beveled sternum center keel
  addMesh(torso, normalizeBoxUV(extrudePoly([
    [-0.075, -0.11],
    [0.075, -0.11],
    [0.115, 0.06],
    [0.072, 0.14],
    [-0.072, 0.14],
    [-0.115, 0.06],
  ], 0.088, 0.018, 1)), matCobaltDark, { y: 0.215, z: 0.175 });

  // Angled shoulder-chest pectoral facets & collar clasps (NO floating white tab!)
  for (const s of [-1, 1]) {
    addMesh(torso, makeBevelArmor(0.11, 0.16, 0.10, 0.85, 0.016), matCobalt, { x: s * 0.135, y: 0.25, z: 0.155, ry: -s * 0.22, rx: -0.12 });
    addMesh(torso, new THREE.BoxGeometry(0.036, 0.024, 0.024), matAmber, { x: s * 0.13, y: 0.318, z: 0.188, rz: s * 0.12 });
    addMesh(torso, new THREE.BoxGeometry(0.052, 0.044, 0.078), matSteel, { x: s * 0.162, y: 0.362, z: 0.075, rx: 0.28, rz: -s * 0.24 });
    addMesh(torso, makeBevelArmor(0.09, 0.24, 0.23, 0.88, 0.016), matCobaltDark, { x: s * 0.22, y: 0.145, z: 0.01, rz: s * 0.12 });
    addMesh(torso, new THREE.BoxGeometry(0.056, 0.014, 0.02), matDarkSteel, { x: s * 0.068, y: 0.10, z: 0.206 });
  }
  // High armored curved neck gorget framing the helmet snugly
  addMesh(torso, new THREE.CylinderGeometry(0.136, 0.162, 0.092, 16), matCobaltDark, { y: 0.368, z: 0.008 });
  addMesh(torso, new THREE.CylinderGeometry(0.096, 0.108, 0.072, 14), matDarkSteel, { y: 0.39, z: 0.01 });

  // Raised segmented armored lower spine ribs beneath jump-pack (replaces flat grey slab!)
  for (let i = 0; i < 4; i++) {
    addMesh(torso, makeBevelArmor(0.18 - i * 0.012, 0.042, 0.088, 0.88, 0.010), i % 2 === 0 ? matCobaltDark : matSteel, { y: -0.02 + i * 0.052, z: -0.155 });
  }
  for (const s of [-1, 1]) {
    addDrumJoint(torso, s * 0.275, 0.27, -0.01, 0.070, 0.095, 'x');
  }

  // ============================================================
  // HEAD / SCULPTED ROUNDED DOME HELMET (NO toaster box!)
  // ============================================================
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.38, 0.022);
  torso.add(head);

  // Dark inner neck ball
  addMesh(head, new THREE.SphereGeometry(0.078, 14, 10), matDarkSteel, { y: 0.03 });
  // Smooth rounded tactical dome cranium (scaled sphere -> clean curve from EVERY angle!)
  const domeGeo = new THREE.SphereGeometry(0.128, 22, 16);
  domeGeo.scale(0.95, 1.02, 1.12);
  addMesh(head, domeGeo, matCobalt, { y: 0.148, z: -0.012 });

  // Sleek tapered central cranial ridge crest covering SphereGeometry top pole smoothly
  addMesh(head, makeBevelArmor(0.058, 0.030, 0.255, 0.56, 0.012), matCobaltDark, { y: 0.250, z: -0.016, rx: 0.08 });

  // Sculpted angular brow overhang sweeping smoothly across forehead
  const browGeo = new THREE.CylinderGeometry(0.125, 0.134, 0.044, 18, 1, false, -Math.PI * 0.44, Math.PI * 0.88);
  browGeo.scale(0.96, 1.0, 1.08);
  addMesh(head, browGeo, matCobalt, { y: 0.186, z: 0.018, rx: 0.16 });

  // Dark recessed curved visor bezel (pulled slightly back so cyan V-visor shines cleanly!)
  const bezelGeo = new THREE.CylinderGeometry(0.114, 0.112, 0.072, 18, 1, false, -Math.PI * 0.40, Math.PI * 0.80);
  bezelGeo.scale(0.96, 1.0, 0.99);
  addMesh(head, bezelGeo, matDarkSteel, { y: 0.140, z: 0.018 });

  // Bold continuous glowing cyan V-visor nestled right inside the dark bezel!
  addMesh(head, normalizeBoxUV(extrudePoly([
    [-0.088, 0.014],
    [-0.030, -0.024],
    [0.030, -0.024],
    [0.088, 0.014],
    [0.090, 0.036],
    [0.0, 0.022],
    [-0.090, 0.036],
  ], 0.038, 0.005, 1)), matVisorGlow, { y: 0.140, z: 0.130, rx: 0.06, cast: false, isCrystal: true });
  if (matVisorGlass) {
    addMesh(head, new THREE.SphereGeometry(0.120, 18, 12, -Math.PI * 0.34, Math.PI * 0.68, Math.PI * 0.34, Math.PI * 0.24), matVisorGlass, {
      y: 0.142, z: 0.036, ry: Math.PI / 2, cast: false, isCrystal: true,
    });
  }

  // Tapered armored jaw / chin guard & breather mandible
  addMesh(head, makeBevelArmor(0.148, 0.072, 0.118, 0.72, 0.016), matCobalt, { y: 0.074, z: 0.086, rx: -0.14 });
  addMesh(head, makeBevelArmor(0.082, 0.034, 0.034, 0.80, 0.006), matDarkSteel, { y: 0.068, z: 0.142, rx: -0.10 });
  // Swept armored cheek plates
  for (const s of [-1, 1]) {
    addMesh(head, makeBevelArmor(0.048, 0.095, 0.14, 0.78, 0.012), matCobaltDark, { x: s * 0.098, y: 0.098, z: 0.044, ry: s * 0.34, rz: s * 0.10 });
  }

  // Prominent layered circular armored ear comms hubs (NO flat ovals!)
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(s * 0.120, 0.142, -0.008);
    addMesh(ear, new THREE.CylinderGeometry(0.056, 0.058, 0.038, 16), matDarkSteel, { rz: Math.PI / 2 });
    addMesh(ear, new THREE.CylinderGeometry(0.040, 0.042, 0.050, 14), matSteel, { rz: Math.PI / 2 });
    addMesh(ear, new THREE.CylinderGeometry(0.018, 0.018, 0.058, 10), matDarkSteel, { rz: Math.PI / 2 });
    addMesh(ear, new THREE.TorusGeometry(0.048, 0.007, 6, 16), matCobaltDark, { x: s * 0.018, ry: Math.PI / 2 });
    head.add(ear);
  }

  // Rounded rear occipital vent housing
  addMesh(head, makeBevelArmor(0.145, 0.078, 0.068, 0.80, 0.014), matCobaltDark, { y: 0.088, z: -0.125, rx: 0.18 });
  for (const s of [-1, 1]) {
    addMesh(head, new THREE.BoxGeometry(0.036, 0.014, 0.016), matDarkSteel, { x: s * 0.036, y: 0.092, z: -0.16 });
  }

  // Twin raked antennae mounted cleanly into ear hub bases (thin whip RIGHT -X, sleek blade fin LEFT +X)
  addMesh(head, new THREE.CylinderGeometry(0.006, 0.011, 0.034, 8), matDarkSteel, { x: -0.122, y: 0.195, z: -0.018, rx: -0.32 });
  addMesh(head, new THREE.CylinderGeometry(0.004, 0.0075, 0.175, 6), matSteel, { x: -0.130, y: 0.272, z: -0.048, rx: -0.34, rz: 0.12 });
  addMesh(head, new THREE.CylinderGeometry(0.009, 0.012, 0.028, 8), matDarkSteel, { x: 0.122, y: 0.192, z: -0.022, rx: -0.28 });
  addMesh(head, normalizeBoxUV(extrudePoly([
    [-0.007, -0.062], [0.013, -0.062], [0.006, 0.068], [-0.005, 0.068],
  ], 0.022, 0.004, 1)), matCobalt, { x: 0.128, y: 0.246, z: -0.044, rx: -0.28, rz: -0.14 });

  // ============================================================
  // JUMP-PACK — Tucked Lower, 3 Spaced Hollow Bells, Sleek Fins & Wide Wings!
  // ============================================================
  const jumpPack = new THREE.Group();
  jumpPack.name = 'jumpPack';
  jumpPack.position.set(0, 0.185, -0.195);
  torso.add(jumpPack);

  // Sculpted contoured central armored spine housing
  addMesh(jumpPack, makeBevelArmor(0.32, 0.26, 0.16, 0.84, 0.024), matCobalt, { y: 0.04, z: -0.015 });
  addMesh(jumpPack, makeBevelArmor(0.185, 0.28, 0.13, 0.72, 0.022), matCobaltDark, { y: 0.065, z: -0.088, rx: 0.08 });
  // Flanking shoulder intake pods wrapping smoothly into torso
  for (const s of [-1, 1]) {
    addMesh(jumpPack, makeBevelArmor(0.115, 0.18, 0.20, 0.80, 0.018), matCobalt, { x: s * 0.155, y: 0.115, z: 0.032, rx: 0.26 });
    addMesh(jumpPack, new THREE.BoxGeometry(0.066, 0.024, 0.038), matDarkSteel, { x: s * 0.155, y: 0.145, z: 0.115 });
    // Recessed radiator grille louvers on rear pod
    for (let v = 0; v < 3; v++) {
      addMesh(jumpPack, new THREE.BoxGeometry(0.042, 0.010, 0.018), matDarkSteel, { x: s * 0.056, y: 0.055 + v * 0.028, z: -0.152 });
    }
  }

  // 3 Distinctly spaced deep hollow conical thruster bells (center slightly larger & lower)
  const thrusterFlames: THREE.Group[] = [];
  const thrusterSpecs = [
    { x: 0.0, y: -0.105, z: -0.105, rx: 0.42, rz: 0.0, rTop: 0.050, rBot: 0.068, len: 0.135 },
    { x: -0.152, y: -0.072, z: -0.082, rx: 0.46, rz: -0.26, rTop: 0.044, rBot: 0.060, len: 0.120 },
    { x: 0.152, y: -0.072, z: -0.082, rx: 0.46, rz: 0.26, rTop: 0.044, rBot: 0.060, len: 0.120 },
  ];
  for (const ts of thrusterSpecs) {
    const ng = new THREE.Group();
    ng.position.set(ts.x, ts.y, ts.z);
    ng.rotation.set(ts.rx, 0, ts.rz);
    // Cowled upper mounting pod
    addMesh(ng, new THREE.CylinderGeometry(ts.rTop * 1.24, ts.rTop * 1.15, 0.062, 14), matSteel, { y: 0.045 });
    // Hollow conical shroud (outer + dark recessed inner lip!)
    matDarkSteel.side = THREE.DoubleSide;
    addMesh(ng, new THREE.CylinderGeometry(ts.rTop, ts.rBot, ts.len, 16, 1, true), matDarkSteel, { y: -ts.len * 0.42 });
    addMesh(ng, new THREE.TorusGeometry(ts.rBot, 0.008, 6, 16), matSteel, { y: -ts.len * 0.88, rx: Math.PI / 2 });
    addMesh(ng, new THREE.TorusGeometry(ts.rBot * 0.90, 0.008, 6, 14), matDarkSteel, { y: -ts.len * 0.62, rx: Math.PI / 2 });
    // Deep recessed dark turbine core + subtle inner ember ring (NO flat orange pancake!)
    addMesh(ng, new THREE.CylinderGeometry(ts.rTop * 0.82, ts.rTop * 0.72, 0.03, 12), matDarkSteel, { y: -0.01 });
    addMesh(ng, new THREE.TorusGeometry(ts.rBot * 0.50, 0.011, 6, 14), matThrusterGlow, { y: -0.045, rx: Math.PI / 2, cast: false });

    // Layered ink-free additive exhaust plume (hidden in rest/turnaround, scales up in sprint/attack)
    const plume = new THREE.Group();
    plume.position.set(0, -ts.len * 0.85, 0);
    addMesh(plume, new THREE.ConeGeometry(ts.rBot * 0.72, 0.36, 10, 1, true), matFlameOuter, { y: -0.17, rx: Math.PI, cast: false });
    addMesh(plume, new THREE.ConeGeometry(ts.rBot * 0.38, 0.24, 8, 1, true), matFlameInner, { y: -0.11, rx: Math.PI, cast: false });
    markNoInk(plume);
    plume.visible = false;
    thrusterFlames.push(plume);
    ng.add(plume);
    jumpPack.add(ng);
  }

  // Sleek tapered dorsal stabilizer blade-fins splayed symmetrically clear of helmet!
  for (const s of [-1, 1]) {
    const finGeo = normalizeBoxUV(extrudePoly([
      [-0.044, -0.02],
      [0.042, -0.02],
      [0.028, 0.275],
      [0.004, 0.298],
    ], 0.028, 0.007, 1));
    addMesh(jumpPack, finGeo, matFin, {
      x: s * 0.185,
      y: 0.185,
      z: -0.088,
      rx: -0.30,
      ry: -s * 0.14,
      rz: -s * 0.34,
    });
  }

  // Wide, sleek, near-horizontal swept airfoil jump-wings with SYMMETRIC hazard chevron stripes!
  const buildWing = (side: -1 | 1): THREE.Group => {
    const wg = new THREE.Group();
    wg.name = side === -1 ? 'wingR' : 'wingL';
    wg.position.set(side * 0.18, 0.078, -0.055);
    jumpPack.add(wg);

    // Wing root mechanical pivot housing
    addMesh(wg, new THREE.CylinderGeometry(0.052, 0.052, 0.105, 12), matDarkSteel, { rx: Math.PI / 2 });

    // Wide tapered glider-wing airfoil blade (aggressive horizontal sweep!)
    const wingShape = extrudePoly([
      [0.0, -0.145],
      [0.52, -0.052],
      [0.535, 0.016],
      [0.0, 0.130],
    ], 0.038, 0.010, 1);
    wingShape.translate(0.26, 0, 0);
    normalizeBoxUV(wingShape);
    if (side === -1) {
      wingShape.scale(-1, 1, 1);
      const pos = wingShape.attributes.position as THREE.BufferAttribute;
      const uv = wingShape.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i += 3) {
        const x1 = pos.getX(i + 1), y1 = pos.getY(i + 1), z1 = pos.getZ(i + 1);
        pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));
        pos.setXYZ(i + 2, x1, y1, z1);
        const u1 = uv.getX(i + 1), v1 = uv.getY(i + 1);
        uv.setXY(i + 1, uv.getX(i + 2), uv.getY(i + 2));
        uv.setXY(i + 2, u1, v1);
      }
      wingShape.computeVertexNormals();
    }
    addMesh(wg, wingShape, matWing, {
      x: side * 0.015,
      y: 0.0,
      z: -0.04,
      rx: 0.24,
      ry: side * 0.38,
      rz: side * 0.02,
    });
    return wg;
  };
  const wingR = buildWing(-1);
  const wingL = buildWing(1);

  // ============================================================
  // ARMS — Curved Dome Pauldrons, Olive-Pewter Sleeves, Gauntlets
  // ============================================================
  const buildArm = (side: -1 | 1) => {
    const isRight = side === -1;
    const shoulder = new THREE.Group();
    shoulder.name = isRight ? 'shoulderR' : 'shoulderL';
    shoulder.position.set(side * 0.295, 0.26, -0.005);
    torso.add(shoulder);

    const upperArm = new THREE.Group();
    upperArm.name = isRight ? 'upperArmR' : 'upperArmL';
    shoulder.add(upperArm);

    // Solid closed manifold arched shoulder pauldron hugging halfway down upper arm!
    const pauldronGeo = makeSolidPauldronGeo(side);
    addMesh(upperArm, pauldronGeo, isRight ? matPauldronR : matPauldronL, {
      x: side * 0.022,
      y: 0.008,
      z: 0.008,
    });
    // Beveled lower rim cuff keeping shoulder snug & heroic from every angle
    addMesh(upperArm, new THREE.CylinderGeometry(0.082, 0.086, 0.036, 14), matDarkSteel, {
      x: side * 0.008,
      y: -0.055,
      z: 0.0,
    });

    // Olive-pewter under-sleeve upper arm
    addMesh(upperArm, new THREE.CylinderGeometry(0.068, 0.058, 0.21, 12), matOliveSuit, { y: -0.115 });
    addMesh(upperArm, new THREE.CylinderGeometry(0.060, 0.062, 0.036, 12), matDarkSteel, { y: -0.20 });

    const forearm = new THREE.Group();
    forearm.name = isRight ? 'forearmR' : 'forearmL';
    forearm.position.set(0, -UPPER_ARM_LEN, 0);
    upperArm.add(forearm);

    addDrumJoint(forearm, 0, 0.0, 0.0, 0.056, 0.090, 'x');
    addMesh(forearm, makeBevelArmor(0.116, 0.21, 0.120, 0.82, 0.018), matCobalt, { y: -0.112, z: 0.005 });
    addMesh(forearm, makeBevelArmor(0.096, 0.088, 0.054, 0.78, 0.012), matCobaltDark, { y: -0.01, z: -0.052 });
    // Wrist cuff accent: RIGHT forearm gets amber-black hazard stripe band
    addMesh(forearm, new THREE.CylinderGeometry(0.056, 0.051, 0.044, 12), isRight ? matHazard : matAmber, { y: -0.20 });

    const hand = new THREE.Group();
    hand.name = isRight ? 'handR' : 'handL';
    hand.position.set(0, -FOREARM_LEN, 0);
    forearm.add(hand);

    addMesh(hand, makeBevelArmor(0.086, 0.086, 0.072, 0.86, 0.012), matDarkSteel, { y: -0.032, z: 0.005 });
    for (let f = 0; f < 3; f++) {
      addMesh(hand, new THREE.CylinderGeometry(0.013, 0.012, 0.068, 8), matSteel, {
        x: -side * 0.025,
        y: -0.022 - f * 0.02,
        z: 0.032,
        rz: Math.PI / 2,
      });
    }

    return { shoulder, upperArm, forearm, hand };
  };

  const armR = buildArm(-1);
  const armL = buildArm(1);

  // ============================================================
  // COMPACT MAGNETIC PULSE RIFLE (STRICTLY IN RIGHT HAND!)
  // ============================================================
  const rifle = new THREE.Group();
  rifle.name = 'rifle';
  rifle.position.set(0.0, -0.032, 0.022);
  armR.hand.add(rifle);

  // Pistol grip & trigger guard
  addMesh(rifle, makeBevelArmor(0.040, 0.12, 0.056, 0.88, 0.008), matDarkSteel, { y: -0.018, z: -0.005, rx: 0.24 });
  addMesh(rifle, new THREE.BoxGeometry(0.022, 0.046, 0.074), matDarkSteel, { y: 0.005, z: 0.044 });

  // Compact tapered buttstock tucked cleanly near right shoulder/chest pocket
  const stockAnchor = new THREE.Group();
  stockAnchor.position.set(0, 0.055, -0.23);
  rifle.add(stockAnchor);
  addMesh(rifle, makeBevelArmor(0.038, 0.054, 0.18, 0.86, 0.007), matGunmetal, { y: 0.064, z: -0.125 });
  addMesh(rifle, makeBevelArmor(0.042, 0.104, 0.040, 0.84, 0.007), matDarkSteel, { y: 0.048, z: -0.22 });
  for (let i = 0; i < 3; i++) {
    addMesh(rifle, new THREE.BoxGeometry(0.044, 0.010, 0.016), matSteel, { y: 0.066, z: -0.08 - i * 0.042 });
  }

  // Main upper/lower sculpted receiver
  addMesh(rifle, makeBevelArmor(0.072, 0.118, 0.32, 0.92, 0.010), matGunmetal, { y: 0.072, z: 0.11 });
  addMesh(rifle, new THREE.BoxGeometry(0.078, 0.040, 0.155), matSteel, { y: 0.088, z: 0.115 });
  addMesh(rifle, new THREE.BoxGeometry(0.082, 0.020, 0.085), matDarkSteel, { y: 0.090, z: 0.130 });

  // Detailed detachable cylindrical Drum Magazine (stepped concentric ribs, center hex hub, bolts!)
  const drumMag = new THREE.Group();
  drumMag.name = 'drumMag';
  drumMag.position.set(0, -0.048, 0.175);
  rifle.add(drumMag);
  addMesh(drumMag, new THREE.CylinderGeometry(0.102, 0.102, 0.098, 22), matGunmetal, { rz: Math.PI / 2 });
  addMesh(drumMag, new THREE.CylinderGeometry(0.080, 0.080, 0.108, 18), matDarkSteel, { rz: Math.PI / 2 });
  addMesh(drumMag, new THREE.CylinderGeometry(0.046, 0.046, 0.116, 12), matSteel, { rz: Math.PI / 2 });
  addMesh(drumMag, new THREE.CylinderGeometry(0.022, 0.022, 0.122, 6), matDarkSteel, { rz: Math.PI / 2 });
  for (const s of [-1, 1]) {
    addMesh(drumMag, new THREE.TorusGeometry(0.086, 0.007, 6, 22), matAmber, { x: s * 0.052, ry: Math.PI / 2 });
    addMesh(drumMag, new THREE.TorusGeometry(0.062, 0.005, 6, 18), matSteel, { x: s * 0.055, ry: Math.PI / 2 });
    for (let b = 0; b < 8; b++) {
      const a = (b / 8) * Math.PI * 2;
      addMesh(drumMag, new THREE.CylinderGeometry(0.006, 0.006, 0.012, 6), matSteel, {
        x: s * 0.056,
        y: Math.sin(a) * 0.062,
        z: Math.cos(a) * 0.062,
        rz: Math.PI / 2,
      });
    }
  }
  addMesh(drumMag, new THREE.BoxGeometry(0.058, 0.085, 0.072), matDarkSteel, { y: 0.078, z: 0 });

  // Top Picatinny rail + Tactical Optic Scope with deep smoky glass lens
  addMesh(rifle, new THREE.BoxGeometry(0.048, 0.020, 0.38), matDarkSteel, { y: 0.138, z: 0.21 });
  addMesh(rifle, new THREE.CylinderGeometry(0.031, 0.031, 0.185, 16), matGunmetal, { y: 0.188, z: 0.145, rx: Math.PI / 2 });
  addMesh(rifle, new THREE.CylinderGeometry(0.039, 0.033, 0.042, 16), matDarkSteel, { y: 0.188, z: 0.236, rx: Math.PI / 2 });
  addMesh(rifle, new THREE.CylinderGeometry(0.035, 0.031, 0.036, 16), matDarkSteel, { y: 0.188, z: 0.054, rx: Math.PI / 2 });
  addMesh(rifle, new THREE.BoxGeometry(0.040, 0.048, 0.026), matSteel, { y: 0.160, z: 0.10 });
  addMesh(rifle, new THREE.BoxGeometry(0.040, 0.048, 0.026), matSteel, { y: 0.160, z: 0.19 });
  addMesh(rifle, new THREE.CylinderGeometry(0.015, 0.015, 0.024, 10), matSteel, { y: 0.224, z: 0.145 });
  addMesh(rifle, new THREE.CylinderGeometry(0.026, 0.026, 0.008, 16), matScopeLens, { y: 0.188, z: 0.258, rx: Math.PI / 2, cast: false });

  // Compact perforated magnetic rail handguard shroud (~16% shorter overall!)
  addMesh(rifle, makeBevelArmor(0.070, 0.098, 0.36, 0.90, 0.009), matGunmetal, { y: 0.078, z: 0.43 });
  // Dark recessed vent cavity bars + all 5 flush glowing warm-amber heat vents!
  for (const s of [-1, 1]) {
    addMesh(rifle, new THREE.BoxGeometry(0.006, 0.044, 0.21), matDarkSteel, { x: s * 0.0345, y: 0.090, z: 0.382 });
  }
  for (let i = 0; i < 5; i++) {
    const vz = 0.302 + i * 0.038;
    for (const s of [-1, 1]) {
      addMesh(rifle, new THREE.BoxGeometry(0.009, 0.028, 0.015), matVentGlow, {
        x: s * 0.037,
        y: 0.090,
        z: vz,
        rx: 0.30,
        cast: false,
      });
    }
  }
  // 3 Crisp dark angled rectangular cooling slits forward of vents
  for (let i = 0; i < 3; i++) {
    const sz = 0.515 + i * 0.028;
    for (const s of [-1, 1]) {
      addMesh(rifle, new THREE.BoxGeometry(0.007, 0.036, 0.011), matDarkSteel, {
        x: s * 0.036,
        y: 0.088,
        z: sz,
        rx: 0.38,
      });
    }
  }
  // Under-barrel foregrip rail & compact stabilizer pod
  addMesh(rifle, makeBevelArmor(0.056, 0.046, 0.21, 0.88, 0.008), matDarkSteel, { y: 0.016, z: 0.365 });
  addMesh(rifle, new THREE.CylinderGeometry(0.017, 0.017, 0.115, 10), matBarrel, { y: 0.028, z: 0.585, rx: Math.PI / 2 });

  // Compact stepped barrel + fluted dark muzzle brake with recessed ember ring (NO Nerf plug!)
  addMesh(rifle, new THREE.CylinderGeometry(0.023, 0.027, 0.125, 12), matBarrel, { y: 0.078, z: 0.665, rx: Math.PI / 2 });
  addMesh(rifle, new THREE.CylinderGeometry(0.029, 0.027, 0.076, 12), matDarkSteel, { y: 0.078, z: 0.758, rx: Math.PI / 2 });
  addMesh(rifle, new THREE.TorusGeometry(0.020, 0.005, 6, 12), matMuzzleTip, { y: 0.078, z: 0.785, cast: false });
  // Deep recessed barrel bore
  addMesh(rifle, new THREE.CylinderGeometry(0.014, 0.014, 0.020, 10), new THREE.MeshBasicMaterial({ color: '#141517' }), { y: 0.078, z: 0.790, rx: Math.PI / 2, cast: false });

  // Left-hand foregrip anchor locked directly underneath the shroud
  const foregripAnchor = new THREE.Group();
  foregripAnchor.position.set(0.012, -0.004, 0.355);
  rifle.add(foregripAnchor);

  // Muzzle attachment & layered ink-free plasma muzzle flash
  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';
  muzzle.position.set(0, 0.078, 0.81);
  rifle.add(muzzle);

  const muzzleFlash = new THREE.Group();
  muzzleFlash.visible = false;
  addMesh(muzzleFlash, new THREE.ConeGeometry(0.075, 0.38, 10, 1, true), matFlashOuter, { z: 0.19, rx: Math.PI / 2, cast: false });
  addMesh(muzzleFlash, new THREE.ConeGeometry(0.036, 0.24, 8, 1, true), matFlashCore, { z: 0.12, rx: Math.PI / 2, cast: false });
  addMesh(muzzleFlash, new THREE.SphereGeometry(0.062, 10, 8), matFlashCore, { z: 0.02, cast: false });
  // Feathered radial star flash planes (zero boxy "+" silhouette!)
  const starGeo = new THREE.PlaneGeometry(0.28, 0.28);
  addMesh(muzzleFlash, starGeo, matFlashStar, { z: 0.03, ry: 0, cast: false });
  addMesh(muzzleFlash, starGeo, matFlashStar, { z: 0.03, ry: Math.PI / 2, cast: false });
  addMesh(muzzleFlash, starGeo, matFlashStar, { z: 0.03, rz: Math.PI / 4, ry: Math.PI / 2, cast: false });
  markNoInk(muzzleFlash);
  muzzle.add(muzzleFlash);

  // ============================================================
  // ATHLETIC CONTOURED RECON LEGS, BOLTED PISTONS & WIDE SPLIT BOOTS
  // ============================================================
  const buildLeg = (side: -1 | 1) => {
    const isRight = side === -1;
    const thigh = new THREE.Group();
    thigh.name = isRight ? 'thighR' : 'thighL';
    thigh.position.set(side * DART_B_HIP_OFFSET_X, DART_B_HIP_OFFSET_Y, 0.0);
    pelvis.add(thigh);

    // Centered inner structural thigh core (tucked cleanly inside armor — ZERO poke-through spike!)
    addMesh(thigh, new THREE.CylinderGeometry(0.070, 0.060, 0.35, 14), matDarkSteel, { x: side * 0.010, y: -0.195, z: 0.014 });
    // Sculpted tapered athletic thigh armor (wider at hip, tapering cleanly toward knee!)
    addMesh(thigh, normalizeBoxUV(extrudePoly([
      [-0.082, -0.175],
      [0.082, -0.175],
      [0.112, 0.06],
      [0.098, 0.175],
      [-0.098, 0.175],
      [-0.112, 0.06],
    ], 0.215, 0.028, 2)), isRight ? matThighR : matCobalt, {
      x: side * 0.010,
      y: -0.195,
      z: 0.014,
      rz: -side * 0.035,
    });
    // Sculpted outer upper thigh hip guard fairing
    addMesh(thigh, makeBevelArmor(0.072, 0.17, 0.165, 0.78, 0.016), matCobaltDark, { x: side * 0.096, y: -0.09, z: 0.01 });
    // Rear upper thigh armor cap + snug clevis bracket ear for hydraulic piston!
    addMesh(thigh, makeBevelArmor(0.145, 0.18, 0.084, 0.84, 0.016), matCobaltDark, { x: side * 0.008, y: -0.15, z: -0.060 });
    addMesh(thigh, new THREE.BoxGeometry(0.072, 0.048, 0.056), matSteel, { x: side * 0.008, y: -0.23, z: -0.064 });
    const thighPistonAnchor = pistonTracker.makeAnchor(thigh, side * 0.008, -0.245, -0.074, 0.026);

    const shin = new THREE.Group();
    shin.name = isRight ? 'shinR' : 'shinL';
    shin.position.set(DART_B_KNEE_REST[0], DART_B_KNEE_REST[1], DART_B_KNEE_REST[2]);
    thigh.add(shin);

    // Exposed circular knee drum actuator
    addDrumJoint(shin, 0, 0, 0, 0.072, 0.164, 'x');
    // Sculpted floating cobalt-slate kneecap armor
    addMesh(shin, makeBevelArmor(0.132, 0.136, 0.088, 0.76, 0.018), matCobalt, { y: 0.024, z: 0.090, rx: -0.14 });
    addMesh(shin, new THREE.BoxGeometry(0.066, 0.022, 0.024), matAmber, { y: 0.064, z: 0.128 });

    // Sculpted flared muscular calf/shin armor greave (broader upper calf tapering into ankle!)
    addMesh(shin, normalizeBoxUV(extrudePoly([
      [-0.066, -0.162],
      [0.066, -0.162],
      [0.096, 0.055],
      [0.082, 0.160],
      [-0.082, 0.160],
      [-0.096, 0.055],
    ], 0.172, 0.024, 2)), matCobalt, { y: -0.185, z: 0.020, rx: 0.10 });
    addMesh(shin, new THREE.CylinderGeometry(0.060, 0.048, 0.36, 12), matDarkSteel, { y: -0.195, z: -0.012 });
    // Snug lower rear calf clevis bracket housing anchored flush to shin armor!
    addMesh(shin, new THREE.BoxGeometry(0.066, 0.052, 0.064), matSteel, { y: -0.215, z: -0.056 });
    const shinPistonAnchor = pistonTracker.makeAnchor(shin, 0.0, -0.215, -0.072, 0.026);
    pistonTracker.createPiston(thighPistonAnchor, shinPistonAnchor, 0.028, 0.018);

    // Armored ankle collar cuff wrapping smoothly down into foot
    addMesh(shin, makeBevelArmor(0.136, 0.098, 0.142, 0.86, 0.016), matCobaltDark, { y: -0.335, z: 0.012 });

    // Wide, chunky flared split-toe heavy armored exo-boot (flush at y = -DART_B_SOLE_HEIGHT = -0.070!)
    const foot = new THREE.Group();
    foot.name = isRight ? 'footR' : 'footL';
    foot.position.set(
      DART_B_FOOT_REST[0] - DART_B_KNEE_REST[0],
      DART_B_FOOT_REST[1] - DART_B_KNEE_REST[1],
      DART_B_FOOT_REST[2] - DART_B_KNEE_REST[2],
    );
    shin.add(foot);

    addDrumJoint(foot, 0, 0.005, 0.0, 0.052, 0.142, 'x');
    addMesh(foot, makeBevelArmor(0.142, 0.064, 0.155, 0.82, 0.014), matCobaltDark, { y: -0.016, z: 0.055, rx: 0.24 });
    // Wide flared twin-prong split armored toes (heavier armored height!)
    for (const ts of [-1, 1]) {
      addMesh(foot, makeBevelArmor(0.088, 0.072, 0.188, 0.72, 0.014), matCobalt, {
        x: ts * 0.054,
        y: -0.030,
        z: 0.090,
      });
      addMesh(foot, new THREE.BoxGeometry(0.084, 0.020, 0.194), matDarkSteel, {
        x: ts * 0.054,
        y: -0.060,
        z: 0.090,
      });
    }
    // Heavy trapezoidal armored heel spur flush at y = -0.070
    addMesh(foot, makeBevelArmor(0.148, 0.070, 0.148, 0.76, 0.014), matDarkSteel, {
      y: -0.031,
      z: -0.074,
    });
    addMesh(foot, new THREE.BoxGeometry(0.148, 0.020, 0.150), matSteel, {
      y: -0.060,
      z: -0.074,
    });

    return { thigh, shin, foot };
  };

  const legR = buildLeg(-1);
  const legL = buildLeg(1);

  // ============================================================
  // ATTACHMENTS
  // ============================================================
  const carry = new THREE.Object3D();
  carry.name = 'carry';
  carry.position.set(0, 0.20, -0.02);
  jumpPack.add(carry);

  const selection_ring = new THREE.Object3D();
  selection_ring.name = 'selection_ring';
  selection_ring.position.set(0, 0.02, 0);
  root.add(selection_ring);

  const rightHandIK = (targetWorld: THREE.Vector3, elbowHintWorld: THREE.Vector3) => {
    solveArmIK(armR.shoulder, armR.upperArm, armR.forearm, targetWorld, elbowHintWorld);
  };
  const leftHandIK = (targetWorld: THREE.Vector3, elbowHintWorld: THREE.Vector3) => {
    solveArmIK(armL.shoulder, armL.upperArm, armL.forearm, targetWorld, elbowHintWorld);
  };

  const fxRefs: DartBFxRefs = {
    visorMat: matVisorGlow,
    ventMat: matVentGlow,
    muzzleTipMat: matMuzzleTip,
    muzzleFlash,
    thrusterFlames,
    thrusterGlowMat: matThrusterGlow,
    foregripAnchor,
    stockAnchor,
    leftHandIK,
    rightHandIK,
  };
  root.userData.dartBFx = fxRefs;

  const joints: DartBJoints = {
    root,
    pelvis,
    waist,
    torso,
    head,
    jumpPack,
    wingL,
    wingR,
    shoulderR: armR.shoulder,
    upperArmR: armR.upperArm,
    forearmR: armR.forearm,
    handR: armR.hand,
    rifle,
    drumMag,
    shoulderL: armL.shoulder,
    upperArmL: armL.upperArm,
    forearmL: armL.forearm,
    handL: armL.hand,
    thighR: legR.thigh,
    shinR: legR.shin,
    footR: legR.foot,
    thighL: legL.thigh,
    shinL: legL.shin,
    footL: legL.foot,
  };

  // ============================================================
  // STATIC POSE PRESETS (Athletic stance + mathematically locked 2-hand grip)
  // ============================================================
  const _wGrip = new THREE.Vector3();
  const _wElbowR = new THREE.Vector3();
  const _wElbowL = new THREE.Vector3();
  const _wFore = new THREE.Vector3();
  const _qWorld = new THREE.Quaternion();
  const _qParentInv = new THREE.Quaternion();

  const lockRifleTwoHanded = (
    gripWorld: [number, number, number],
    aimEuler: [number, number, number],
    elbowRWorld: [number, number, number],
    elbowLWorld: [number, number, number],
  ) => {
    root.updateMatrixWorld(true);
    _wGrip.set(...gripWorld);
    _wElbowR.set(...elbowRWorld);
    _wElbowL.set(...elbowLWorld);
    rightHandIK(_wGrip, _wElbowR);

    root.updateMatrixWorld(true);
    _qWorld.setFromEuler(new THREE.Euler(aimEuler[0], aimEuler[1], aimEuler[2], 'YXZ'));
    armR.hand.quaternion.identity();
    armR.forearm.updateMatrixWorld(true);
    armR.forearm.getWorldQuaternion(_qParentInv).invert();
    armR.hand.quaternion.copy(_qParentInv.multiply(_qWorld));
    rifle.quaternion.identity();

    root.updateMatrixWorld(true);
    foregripAnchor.getWorldPosition(_wFore);
    leftHandIK(_wFore, _wElbowL);
    armL.hand.quaternion.set(-0.22, -0.32, 0.14, 0.91).normalize();
  };

  const setPose = (pose: string) => {
    pelvis.position.set(0, DART_B_PELVIS_REST_Y, 0);
    pelvis.rotation.set(0, 0, 0);
    waist.rotation.set(0, 0, 0);
    torso.rotation.set(0, 0, 0);
    head.rotation.set(0, 0, 0);
    jumpPack.rotation.set(0, 0, 0);
    wingR.rotation.set(0, 0, 0);
    wingL.rotation.set(0, 0, 0);
    armR.shoulder.rotation.set(0, 0, 0);
    armL.shoulder.rotation.set(0, 0, 0);
    legR.thigh.rotation.set(0, 0, 0);
    legR.shin.rotation.set(0, 0, 0);
    legR.foot.rotation.set(0, 0, 0);
    legL.thigh.rotation.set(0, 0, 0);
    legL.shin.rotation.set(0, 0, 0);
    legL.foot.rotation.set(0, 0, 0);
    drumMag.position.set(0, -0.048, 0.175);
    drumMag.rotation.set(0, 0, 0);
    muzzleFlash.visible = false;
    for (const f of thrusterFlames) f.visible = false;
    matThrusterGlow.emissiveIntensity = 0.45;

    if (pose === 'sprint') {
      pelvis.position.set(0, 0.85, 0);
      waist.rotation.set(0.20, -0.10, 0);
      torso.rotation.set(0.28, -0.14, 0);
      head.rotation.set(-0.32, 0.16, 0);
      wingR.rotation.set(0.10, -0.16, -0.06);
      wingL.rotation.set(0.10, 0.16, 0.06);
      legL.thigh.rotation.set(-0.62, 0, 0.08);
      legL.shin.rotation.set(0.76, 0, 0);
      legL.foot.rotation.set(-0.14, 0, 0);
      legR.thigh.rotation.set(0.56, 0, -0.08);
      legR.shin.rotation.set(0.68, 0, 0);
      legR.foot.rotation.set(-0.42, 0, 0);
      lockRifleTwoHanded([-0.14, 1.07, 0.41], [0.22, 0.50, 0], [-0.46, 1.06, 0.10], [0.42, 1.08, 0.34]);
      for (const f of thrusterFlames) {
        f.visible = true;
        f.scale.set(1.0, 1.25, 1.0);
      }
      matThrusterGlow.emissiveIntensity = 2.0;
    } else if (pose === 'aim' || pose === 'attack') {
      pelvis.position.set(0, 0.50, -0.02);
      waist.rotation.set(0.12, -0.22, 0);
      torso.rotation.set(0.12, -0.22, 0);
      head.rotation.set(-0.14, 0.36, 0);
      legL.thigh.rotation.set(-1.38, 0.12, 0.14);
      legL.shin.rotation.set(1.34, 0, 0);
      legL.foot.rotation.set(0.04, 0, 0);
      legR.thigh.rotation.set(0.12, -0.10, -0.12);
      legR.shin.rotation.set(1.42, 0, 0);
      legR.foot.rotation.set(-1.05, 0, 0);
      lockRifleTwoHanded([-0.18, 0.90, 0.28], [0.0, 0.05, 0], [-0.48, 0.80, 0.05], [0.32, 0.84, 0.36]);
      if (pose === 'attack') {
        muzzleFlash.visible = true;
        muzzleFlash.scale.set(1.05, 1.15, 1.05);
        for (const f of thrusterFlames) {
          f.visible = true;
          f.scale.set(0.65, 0.72, 0.65);
        }
        matThrusterGlow.emissiveIntensity = 1.4;
      }
    } else if (pose === 'idle') {
      pelvis.position.set(0, 0.91, 0);
      waist.rotation.set(0.05, -0.06, 0);
      torso.rotation.set(0.04, -0.06, 0);
      head.rotation.set(-0.04, 0.10, 0);
      legR.thigh.rotation.set(-0.16, 0.08, -0.12);
      legR.shin.rotation.set(0.30, 0, 0);
      legR.foot.rotation.set(-0.14, -0.08, 0.12);
      legL.thigh.rotation.set(-0.14, -0.08, 0.12);
      legL.shin.rotation.set(0.28, 0, 0);
      legL.foot.rotation.set(-0.14, 0.08, -0.12);
      lockRifleTwoHanded([-0.16, 1.15, 0.29], [0.22, 0.64, 0], [-0.48, 1.14, -0.02], [0.42, 1.12, 0.24]);
    } else {
      // 'turnaround' — wider heroic athletic S-curve stance matching canonical concept & turnaround!
      pelvis.position.set(0, 0.915, 0);
      waist.rotation.set(0.04, -0.04, 0);
      torso.rotation.set(0.04, -0.04, 0);
      head.rotation.set(-0.03, 0.06, 0);
      legR.thigh.rotation.set(-0.15, 0.08, -0.12);
      legR.shin.rotation.set(0.28, 0, 0);
      legR.foot.rotation.set(-0.13, -0.08, 0.12);
      legL.thigh.rotation.set(-0.15, -0.08, 0.12);
      legL.shin.rotation.set(0.28, 0, 0);
      legL.foot.rotation.set(-0.13, 0.08, -0.12);
      // Rifle angled cleanly across chest with buttstock clear of right forearm!
      lockRifleTwoHanded([-0.17, 1.16, 0.28], [0.22, 0.68, 0], [-0.48, 1.16, -0.04], [0.40, 1.12, 0.24]);
    }

    pistonTracker.updatePistons();
  };

  setPose('turnaround');

  const dispose = () => {
    disposeForgeRig(root, texList);
  };

  return {
    id: 'dart_b',
    style,
    root,
    joints,
    attachments: { muzzle, carry, selection_ring },
    updatePistons: pistonTracker.updatePistons,
    setPose,
    dispose,
  };
}
