/**
 * Sky Relay (`skydrone_b`) — High-detail sculpted, dual-style, animation-ready
 * Three.js hovering command-relay & light pulse support drone.
 *
 * Pass 3 hero-fidelity build:
 * - Warm desert sand-beige ceramic armor (`#dbd0b8`–`#aa9f87`), muted dusty slate-teal
 *   trim (`#466e7b`), dark gunmetal mechanical core & turret, copper-brown braided cheek
 *   conduits, and crisp 45° diagonal yellow-black caution markings flush on nacelle skirts.
 * - Sleek stepped VTOL fuselage: single smooth chamfered cheek fairing (zero stair pleats),
 *   shortened matte slate-teal nose brow/cowling into segmented cream forehead armor,
 *   recessed circular cyan optic dome (`noseSensor`), flanking rear vertical vents, and
 *   tucked-in capped twin booster/antenna pods with tapered spring-base whip antennas.
 * - Crisp machined 3.5:1 ducted rotor nacelles (`nacelleR`/`nacelleL`) with full-360°
 *   slate-teal lower skirt band, flush curved bolted armor badges & diagonal hazard bands,
 *   bolted outer lateral hatches, deep dark intake liners, 7 evenly spaced tapered gunmetal
 *   turbofan blades (`rotorR`/`rotorL`), dark gunmetal dome spinners, zero wing-sleeve clip,
 *   soft Fresnel-feathered cyan downwash plumes, and live tracking vectoring pistons.
 * - Wide rounded-rectangle parabolic radar dish (`dish`/`dishTilt`) pitched skyward ~40°
 *   with compact yoke spine rib & slender single angled feedhorn arm.
 * - Matte dark gunmetal gimbaled twin-barrel pulse turret (`turretYaw`/`turretPitch`/
 *   `barrelR`/`barrelL`) with stepped cooling jackets & slotted muzzle brakes.
 * - 5 unobstructed glowing electric-cyan exhaust thruster pods (rear center main + twin
 *   mid-belly forward-canted + twin rear canted) + expandable holographic belly relay
 *   beacon (`auraRing`).
 */
import * as THREE from 'three';
import {
  addMesh,
  addTube,
  createPistonTracker,
  disposeForgeRig,
  extrudePoly,
  makeCanvasTex,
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

export type SkydroneBPose = 'turnaround' | 'idle' | 'aura_pulse' | 'scan' | 'attack';

export interface SkydroneBJoints extends Record<string, THREE.Object3D> {
  hull: THREE.Group;
  noseSensor: THREE.Group;
  dish: THREE.Group;
  dishTilt: THREE.Group;
  nacelleR: THREE.Group;
  rotorR: THREE.Group;
  nacelleL: THREE.Group;
  rotorL: THREE.Group;
  turretYaw: THREE.Group;
  turretPitch: THREE.Group;
  barrelR: THREE.Group;
  barrelL: THREE.Group;
  auraRing: THREE.Group;
  tailPod: THREE.Group;
  antennaR: THREE.Group;
  antennaL: THREE.Group;
  thrusterRear: THREE.Group;
  thrusterPodR: THREE.Group;
  thrusterPodL: THREE.Group;
  thrusterRearPodR: THREE.Group;
  thrusterRearPodL: THREE.Group;
}

export interface SkydroneBFxHandles {
  auraMat: THREE.MeshBasicMaterial;
  auraConeMat: THREE.MeshBasicMaterial;
  opticMat: THREE.MeshStandardMaterial;
  thrusterMat: THREE.MeshStandardMaterial;
  thrusterCoreMat: THREE.MeshBasicMaterial;
  downwashMat: THREE.MeshBasicMaterial;
  plumeOpacity: { value: number };
  muzzleFlashMatR: THREE.MeshBasicMaterial;
  muzzleFlashMatL: THREE.MeshBasicMaterial;
}

export type SkydroneBRig = ForgeUnitRig<SkydroneBJoints> & {
  fx: SkydroneBFxHandles;
};

/** Soft radial glow texture for thruster downwash & exhaust halos (Node-safe). */
function makeSoftRingTex(innerRgba: string, midRgba: string, edgeRgba: string): THREE.Texture | null {
  return makeCanvasTex(256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    const g = ctx.createRadialGradient(s / 2, s / 2, s * 0.04, s / 2, s / 2, s * 0.5);
    g.addColorStop(0.0, innerRgba);
    g.addColorStop(0.38, midRgba);
    g.addColorStop(0.74, 'rgba(64,225,255,0.16)');
    g.addColorStop(1.0, edgeRgba);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
}

/** Crisp concentric holographic pulse ring texture for `auraRing` (Node-safe). */
function makeAuraRingTex(): THREE.Texture | null {
  return makeCanvasTex(512, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    const cx = s / 2;
    const cy = s / 2;
    const rings: [number, number, string][] = [
      [0.44, 14, 'rgba(82,238,255,0.92)'],
      [0.44, 34, 'rgba(42,208,255,0.28)'],
      [0.33, 6, 'rgba(130,248,255,0.62)'],
      [0.21, 5, 'rgba(82,238,255,0.34)'],
    ];
    for (const [rf, w, color] of rings) {
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.arc(cx, cy, s * rf, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(200,255,255,0.75)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * s * 0.39, cy + Math.sin(a) * s * 0.39);
      ctx.lineTo(cx + Math.cos(a) * s * 0.425, cy + Math.sin(a) * s * 0.425);
      ctx.stroke();
    }
  });
}

/** Soft vertical gradient cone texture for holographic aura beam. */
function makeConeGlowTex(botAlpha = 0.0, topAlpha = 0.40): THREE.Texture | null {
  return makeCanvasTex(128, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0.0, `rgba(110,244,255,${topAlpha})`);
    g.addColorStop(0.42, `rgba(60,224,255,${topAlpha * 0.50})`);
    g.addColorStop(1.0, `rgba(40,200,255,${botAlpha})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
}

/** Soft Fresnel-feathered additive plume shader (eliminates hard diagonal cone edges!). */
function makeSoftPlumeMat(baseOpacity: number, colorHex = '#6eeeff'): { mat: THREE.ShaderMaterial; uOpacity: { value: number } } {
  const uOpacity = { value: baseOpacity };
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity,
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        // vUv.y = 1 at nozzle top, 0 at feathered bottom tip
        float vFade = smoothstep(0.0, 0.72, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
        float rim = pow(abs(dot(normalize(vNormalV), normalize(vViewDir))), 1.75);
        float alpha = vFade * rim * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  return { mat, uOpacity };
}

/** Clean matte enamel texture with subtle weathering & zero cloudy low-res blotches. */
function makeCleanTealTex(topHex: string, midHex: string, botHex: string): THREE.Texture | null {
  return makeCanvasTex(512, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0.0, topHex);
    g.addColorStop(0.55, midHex);
    g.addColorStop(1.0, botHex);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    // Crisp recessed border seam + subtle corner rivets
    ctx.strokeStyle = 'rgba(26,34,38,0.45)';
    ctx.lineWidth = 6;
    ctx.strokeRect(18, 18, s - 36, s - 36);
    ctx.strokeStyle = 'rgba(210,228,234,0.18)';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, s - 48, s - 48);
    ctx.fillStyle = 'rgba(30,38,42,0.52)';
    for (const [rx, ry] of [[42, 42], [s - 42, 42], [42, s - 42], [s - 42, s - 42]]) {
      ctx.beginPath(); ctx.arc(rx, ry, 5, 0, Math.PI * 2); ctx.fill();
    }
    // Subtle metallic edge wear ticks
    ctx.fillStyle = 'rgba(182,190,192,0.28)';
    for (let i = 0; i < 38; i++) {
      const t = (i * 73) % (s - 40) + 20;
      const side = i % 4;
      if (side === 0) ctx.fillRect(t, 16, 7 + (i % 6), 3);
      else if (side === 1) ctx.fillRect(t, s - 20, 6 + (i % 7), 3);
      else if (side === 2) ctx.fillRect(16, t, 3, 7 + (i % 6));
      else ctx.fillRect(s - 20, t, 3, 7 + (i % 6));
    }
  });
}

/** Exact non-centering side-profile extrusion: shape (z, y) -> world (z, y), centered on X only. */
function makeSideProfileExact(
  pts: [number, number][],
  width: number,
  bevel = 0.020,
  bevelSeg = 2,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i]![0], pts[i]![1]);
  shape.closePath();
  const depth = Math.max(0.01, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: bevelSeg,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return normalizeBoxUV(geo);
}

/** Wide rounded-rectangle / stadium parabolic dish scoop (gentle shallow bowl, crisp rim!). */
function makeStadiumDishGeo(w: number, h: number, bowlDepth: number, thickness: number): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, thickness, 18, 12, 1);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const hw = w * 0.5;
  const hh = h * 0.5;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = x / hw;
    const ny = y / hh;
    // Smooth superellipse rounded-rectangle shaping (wide stadium silhouette matching concept!)
    const r = Math.pow(Math.pow(Math.abs(nx), 2.8) + Math.pow(Math.abs(ny), 2.8), 1 / 2.8);
    if (r > 1.0) {
      x /= r;
      y /= r;
    }
    const sx = x / hw;
    const sy = y / hh;
    const bowl = (sx * sx * 0.65 + sy * sy * 0.45) * bowlDepth;
    pos.setXYZ(i, x, y, z + bowl);
  }
  geo.computeVertexNormals();
  return normalizeBoxUV(geo);
}

/** Clean tapered pitched airfoil rotor blade (starts past hub, ends inside bore!). */
function makeRotorBladeGeo(): THREE.BufferGeometry {
  const pts: [number, number][] = [
    [-0.020, 0.0],
    [0.020, 0.0],
    [0.044, 0.068],
    [0.042, 0.128],
    [0.022, 0.150],
    [-0.024, 0.148],
    [-0.036, 0.104],
    [-0.026, 0.038],
  ];
  const shape = new THREE.Shape();
  shape.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i]![0], pts[i]![1]);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.011,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.0025,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -0.0055);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return normalizeBoxUV(geo);
}

/**
 * Flush curved arc shell wrapping seamlessly on a cylinder wall around **+Z**!
 * Fixed UV mapping: uses `Math.atan2(x, z)` with arc built in +Z hemisphere so
 * diagonal hazard stripes span cleanly from u=0..1 with ZERO edge clamping!
 */
function makeCurvedArcGeo(
  innerR: number,
  outerR: number,
  height: number,
  arcRad: number,
  seg = 12,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i <= seg; i++) {
    const a = -arcRad * 0.5 + (i / seg) * arcRad;
    const x = Math.sin(a) * outerR;
    const y = Math.cos(a) * outerR;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = seg; i >= 0; i--) {
    const a = -arcRad * 0.5 + (i / seg) * arcRad;
    shape.lineTo(Math.sin(a) * innerR, Math.cos(a) * innerR);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.002,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -height * 0.5);
  // RotateX(+PI/2) maps shape (x, +y) -> world (x, +z) and extrude z -> -y!
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const theta = Math.atan2(x, z); // Centered cleanly at 0 along +Z!
    uv.setXY(i, theta / arcRad + 0.5, y / height + 0.5);
  }
  uv.needsUpdate = true;
  return geo;
}

/** Flush conical lower hazard band wrapping tightly on a tapered cylinder wall around +Z. */
function makeHazardArcStripGeo(
  rTop: number,
  rBot: number,
  height: number,
  arcRad: number,
  seg = 12,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(rTop, rBot, height, seg, 1, true, -arcRad * 0.5, arcRad);
  // CylinderGeometry theta=0 is already centered at +Z with clean 0..1 UVs!
  geo.computeVertexNormals();
  return geo;
}

/** Rounded bevel trim plate for crisp chamfered silhouette details. */
function makeTrimPlate(w: number, h: number, d: number, bevel = 0.008): THREE.BufferGeometry {
  const hw = w / 2 - bevel;
  const hh = h / 2 - bevel;
  const c = Math.min(hw, hh) * 0.28;
  return normalizeBoxUV(
    extrudePoly(
      [
        [-hw + c, -hh],
        [hw - c, -hh],
        [hw, -hh + c],
        [hw, hh - c],
        [hw - c, hh],
        [-hw + c, hh],
        [-hw, hh - c],
        [-hw, -hh + c],
      ],
      d,
      bevel,
      1,
    ),
  );
}

/** Louver slat grille block for rear tail vent housings. */
function addLouverGrille(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  slats: number,
  matFrame: THREE.Material,
  matDark: THREE.Material,
  opts: { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number } = {},
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
  g.rotation.set(opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0);
  addMesh(g, new THREE.BoxGeometry(w, h, d * 0.45), matDark, { cast: false });
  const barT = 0.013;
  addMesh(g, new THREE.BoxGeometry(w + barT * 2, barT, d), matFrame, { y: h / 2 + barT / 2 });
  addMesh(g, new THREE.BoxGeometry(w + barT * 2, barT, d), matFrame, { y: -h / 2 - barT / 2 });
  addMesh(g, new THREE.BoxGeometry(barT, h, d), matFrame, { x: -w / 2 - barT / 2 });
  addMesh(g, new THREE.BoxGeometry(barT, h, d), matFrame, { x: w / 2 + barT / 2 });
  for (let i = 0; i < slats; i++) {
    const t = (i + 0.5) / slats - 0.5;
    addMesh(g, new THREE.BoxGeometry(w - 0.008, 0.011, d * 0.72), matFrame, {
      y: t * (h - 0.014),
      rx: -0.32,
      cast: false,
    });
  }
  parent.add(g);
  return g;
}

/** Add a recessed circular rivet bolt ring around a Y-axis drum. */
function addBoltRingY(
  parent: THREE.Object3D,
  radius: number,
  count: number,
  boltR: number,
  boltLen: number,
  mat: THREE.Material,
  y: number,
): void {
  const geo = new THREE.CylinderGeometry(boltR, boltR, boltLen, 6);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    addMesh(parent, geo, mat, { x: Math.cos(a) * radius, y, z: Math.sin(a) * radius, cast: false });
  }
}

export function buildSkydroneB(options: ForgeUnitOptions = {}): SkydroneBRig {
  const style = options.style ?? 'illustrated';
  const realistic = style === 'realistic';
  const texList: THREE.Texture[] = [];
  const track = <T extends THREE.Texture | null>(t: T): T => {
    if (t) texList.push(t);
    return t;
  };

  // ============================================================
  // DUAL-STYLE MATERIALS (warm sand-beige cream + dusty slate-teal!)
  // ============================================================
  let matCream: THREE.Material;
  let matCreamAlt: THREE.Material;
  let matShroudCream: THREE.Material;
  let matTeal: THREE.Material;
  let matTealBand: THREE.Material;
  let matSteel: THREE.Material;
  let matDarkSteel: THREE.Material;
  let matDeepRecess: THREE.Material;
  let matRod: THREE.Material;
  let matGunBarrel: THREE.Material;
  let matHose: THREE.Material;
  let matHazard: THREE.Material;
  let matBlade: THREE.Material;
  let matOpticGlass: THREE.Material;

  if (realistic) {
    const creamPBR = makeRealisticEnamelPBR(1101, '#dad0b9', '#cabfa6', '#aa9e85', '#aeb3b8');
    const creamAltPBR = makeRealisticEnamelPBR(1102, '#d1c6ae', '#c1b69c', '#a1957d', '#a6abb0');
    const tealPBR = makeRealisticEnamelPBR(1203, '#577f8d', '#436976', '#2e4d58', '#a6b0b6');
    const steelPBR = makeRealisticSteelPBR('#a2a7ad', false, 707);
    const darkSteelPBR = makeRealisticSteelPBR('#61666c', false, 808);
    const barrelPBR = makeRealisticSteelPBR('#555960', true, 909);
    const hosePBR = makeRealisticHosePBR();
    const hazPBR = makeRealisticHazardPBR('slash', 4, '#d9ab32', '#262420');

    for (const set of [creamPBR, creamAltPBR, tealPBR, steelPBR, darkSteelPBR, barrelPBR, hosePBR, hazPBR]) {
      track(set.map);
      track(set.normalMap);
      track(set.roughnessMap);
      track(set.metalnessMap);
    }

    matCream = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: creamPBR.map,
      normalMap: creamPBR.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: creamPBR.roughnessMap,
      metalnessMap: creamPBR.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
      clearcoat: 0.12,
      clearcoatRoughness: 0.68,
    });
    matCreamAlt = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: creamAltPBR.map,
      normalMap: creamAltPBR.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: creamAltPBR.roughnessMap,
      metalnessMap: creamAltPBR.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
      clearcoat: 0.10,
      clearcoatRoughness: 0.70,
    });
    matShroudCream = matCream;
    matTeal = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: tealPBR.map,
      normalMap: tealPBR.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: tealPBR.roughnessMap,
      metalnessMap: tealPBR.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
      clearcoat: 0.12,
      clearcoatRoughness: 0.64,
    });
    matTealBand = new THREE.MeshStandardMaterial({
      color: '#436976',
      normalMap: tealPBR.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.74,
      metalness: 0.14,
    });
    matSteel = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: steelPBR.map,
      normalMap: steelPBR.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: steelPBR.roughnessMap,
      roughness: 0.88,
      metalness: 0.80,
    });
    matDarkSteel = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: darkSteelPBR.map,
      normalMap: darkSteelPBR.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: darkSteelPBR.roughnessMap,
      roughness: 0.84,
      metalness: 0.78,
    });
    matDeepRecess = new THREE.MeshStandardMaterial({
      color: '#252629',
      roughness: 0.90,
      metalness: 0.30,
    });
    matRod = new THREE.MeshStandardMaterial({
      color: '#d8dce0',
      roughness: 0.22,
      metalness: 0.94,
    });
    matGunBarrel = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: barrelPBR.map,
      normalMap: barrelPBR.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: barrelPBR.roughnessMap,
      roughness: 0.80,
      metalness: 0.90,
    });
    matHose = new THREE.MeshStandardMaterial({
      color: '#825d43',
      map: hosePBR.map,
      normalMap: hosePBR.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: hosePBR.roughnessMap,
      roughness: 0.82,
      metalness: 0.35,
    });
    matHazard = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: hazPBR.map,
      normalMap: hazPBR.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: hazPBR.roughnessMap,
      metalnessMap: hazPBR.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
    });
    matBlade = new THREE.MeshStandardMaterial({
      color: '#6b7076',
      map: darkSteelPBR.map,
      roughnessMap: darkSteelPBR.roughnessMap,
      roughness: 0.58,
      metalness: 0.88,
    });
    matOpticGlass = new THREE.MeshPhysicalMaterial({
      color: '#d8fbff',
      roughness: 0.06,
      metalness: 0.05,
      transparent: true,
      opacity: 0.38,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      depthWrite: false,
    });
  } else {
    const texCream = track(makeIllustratedEnamel(101, '#dbd0b8', '#cabfa6', '#aa9e85', true, 'rgba(116,106,90,0.48)'));
    const texCreamAlt = track(makeIllustratedEnamel(102, '#d2c7af', '#c1b69d', '#9f937b', true, 'rgba(110,100,84,0.50)'));
    const texTeal = track(makeCleanTealTex('#577f8d', '#436976', '#314f5a'));
    const texPewter = track(makeIllustratedPewter(707, '#a8a296'));
    const texDarkPewter = track(makeIllustratedPewter(808, '#78736a'));
    const texHazard = track(makeIllustratedHazard('slash', 5, '#e0b338', '#24211c'));
    const texHose = track(
      makeCanvasTex(128, (ctx, s) => {
        ctx.fillStyle = '#624737';
        ctx.fillRect(0, 0, s, s);
        for (let x = 0; x < s; x += 16) {
          ctx.fillStyle = '#8e6950';
          ctx.fillRect(x, 0, 7, s);
          ctx.fillStyle = '#3b2b21';
          ctx.fillRect(x + 9, 0, 4, s);
        }
      }, 6, 1),
    );
    // Clean paneled shroud wall texture with recessed seam grooves & dusty weathering
    const texNacelleCream = track(
      makeCanvasTex(512, (ctx, s) => {
        const g = ctx.createLinearGradient(0, 0, 0, s);
        g.addColorStop(0.0, '#d8cdb4');
        g.addColorStop(0.55, '#c8bca2');
        g.addColorStop(1.0, '#ab9e85');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, s, s);
        // Subtle seam grooves around shroud drum
        ctx.strokeStyle = 'rgba(40,32,24,0.42)';
        ctx.lineWidth = 3;
        for (const u of [0.125, 0.375, 0.625, 0.875]) {
          ctx.beginPath(); ctx.moveTo(u * s, 0); ctx.lineTo(u * s, s); ctx.stroke();
        }
        ctx.beginPath(); ctx.moveTo(0, s * 0.25); ctx.lineTo(s, s * 0.25); ctx.stroke();
        // Tiny dusty chips near upper/lower bevel seams
        ctx.fillStyle = 'rgba(92,84,72,0.42)';
        for (let i = 0; i < 64; i++) {
          const x = (i * 53) % s;
          const y = i % 2 === 0 ? 12 + (i % 18) : s - 32 + (i % 18);
          ctx.fillRect(x, y, 4 + (i % 7), 2 + (i % 3));
        }
        // Subtle rivets
        ctx.fillStyle = 'rgba(48,40,32,0.46)';
        for (let i = 0; i < 16; i++) {
          ctx.beginPath();
          ctx.arc(((i + 0.5) / 16) * s, s * 0.32, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }, 1, 1),
    );

    matCream = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: texCream,
      roughness: 0.92,
      metalness: 0.03,
    });
    matCreamAlt = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: texCreamAlt,
      roughness: 0.94,
      metalness: 0.03,
    });
    matShroudCream = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: texNacelleCream,
      roughness: 0.94,
      metalness: 0.02,
    });
    matTeal = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: texTeal,
      roughness: 0.88,
      metalness: 0.06,
    });
    matTealBand = new THREE.MeshStandardMaterial({
      color: '#436976',
      roughness: 0.88,
      metalness: 0.08,
    });
    matSteel = new THREE.MeshStandardMaterial({
      color: '#aea79b',
      map: texPewter,
      roughness: 0.74,
      metalness: 0.16,
    });
    matDarkSteel = new THREE.MeshStandardMaterial({
      color: '#767067',
      map: texDarkPewter,
      roughness: 0.78,
      metalness: 0.18,
    });
    matDeepRecess = new THREE.MeshStandardMaterial({
      color: '#2e2b27',
      roughness: 0.94,
      metalness: 0.08,
    });
    matRod = new THREE.MeshStandardMaterial({
      color: '#ccc6bc',
      roughness: 0.44,
      metalness: 0.36,
    });
    matGunBarrel = new THREE.MeshStandardMaterial({
      color: '#5a5855',
      map: texDarkPewter,
      roughness: 0.62,
      metalness: 0.28,
    });
    matHose = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: texHose,
      roughness: 0.86,
      metalness: 0.06,
    });
    matHazard = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: texHazard,
      roughness: 0.86,
      metalness: 0.03,
      side: THREE.DoubleSide,
    });
    matBlade = new THREE.MeshStandardMaterial({
      color: '#73706a',
      map: texDarkPewter,
      roughness: 0.66,
      metalness: 0.24,
    });
    matOpticGlass = new THREE.MeshStandardMaterial({
      color: '#d2faff',
      roughness: 0.16,
      metalness: 0.08,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
  }

  // Emissive cyan energy materials (shared handles driven by animate.ts)
  const opticTex = track(makeGlowTex('#f2ffff', '#4cebff', '#1484a0'));
  const thrusterTex = track(makeGlowTex('#f2ffff', '#52eeff', '#1696b8'));
  const downwashTex = track(
    makeSoftRingTex('rgba(205,252,255,0.82)', 'rgba(85,232,255,0.48)', 'rgba(40,200,255,0.0)'),
  );
  const auraTex = track(makeAuraRingTex());
  const coneGlowTex = track(makeConeGlowTex(0.0, 0.40));

  const opticMat = new THREE.MeshStandardMaterial({
    color: '#d8ffff',
    map: opticTex,
    emissive: '#45ecff',
    emissiveIntensity: 1.75,
    roughness: 0.14,
    metalness: 0.04,
  });
  const thrusterMat = new THREE.MeshStandardMaterial({
    color: '#e4ffff',
    map: thrusterTex,
    emissive: '#4eeeff',
    emissiveIntensity: 2.15,
    roughness: 0.18,
    metalness: 0.02,
  });
  const thrusterCoreMat = new THREE.MeshBasicMaterial({
    color: '#ecffff',
    transparent: true,
    opacity: 0.96,
  });
  const downwashMat = new THREE.MeshBasicMaterial({
    color: '#78f2ff',
    map: downwashTex,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const auraMat = new THREE.MeshBasicMaterial({
    color: '#6af0ff',
    map: auraTex,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const auraConeMat = new THREE.MeshBasicMaterial({
    color: '#60eaff',
    map: coneGlowTex,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const { mat: thrusterPlumeMat, uOpacity: plumeOpacity } = makeSoftPlumeMat(0.26, '#6beeff');
  const muzzleFlashMatR = new THREE.MeshBasicMaterial({
    color: '#9cf6ff',
    map: downwashTex,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const muzzleFlashMatL = muzzleFlashMatR.clone();
  const matNavAmber = new THREE.MeshStandardMaterial({
    color: '#d9a43c',
    emissive: '#e09a24',
    emissiveIntensity: 0.55,
    roughness: 0.48,
  });

  const noInk = <T extends THREE.Object3D>(obj: T): T => {
    obj.userData.noInk = true;
    obj.castShadow = false;
    obj.receiveShadow = false;
    return obj;
  };

  // ============================================================
  // HIERARCHICAL RIG ROOT & JOINTS
  // ============================================================
  const root = new THREE.Group();
  root.name = 'skydrone_b';

  const BASE_HOVER_Y = 1.06;
  const hull = new THREE.Group();
  hull.name = 'hull';
  hull.position.set(0, BASE_HOVER_Y, 0);
  root.add(hull);

  // ============================================================
  // 1. CENTRAL FUSELAGE (chunky arched dorsal deck, single smooth cheek fairing!)
  // ============================================================
  const coreGeo = makeSideProfileExact(
    [
      [-0.44, -0.04],
      [-0.30, -0.17],
      [-0.08, -0.21],
      [0.22, -0.19],
      [0.44, -0.11],
      [0.48, 0.01],
      [0.36, 0.17],
      [0.18, 0.275],
      [-0.22, 0.275],
      [-0.42, 0.19],
    ],
    0.60,
    0.032,
    2,
  );
  addMesh(hull, coreGeo, matCream);

  // Single solid chunky chamfered side cheek fairing (NO stacked stair ribs!)
  const cheekGeo = makeSideProfileExact(
    [
      [-0.30, -0.03],
      [-0.14, -0.13],
      [0.18, -0.12],
      [0.38, 0.00],
      [0.26, 0.17],
      [0.08, 0.22],
      [-0.22, 0.21],
      [-0.36, 0.10],
    ],
    0.135,
    0.022,
    2,
  );
  for (const s of [-1, 1] as const) {
    addMesh(hull, cheekGeo, matCreamAlt, { x: s * 0.295 });
    // Flush recessed side mechanical vent box on mid torso flank
    addMesh(hull, makeTrimPlate(0.042, 0.10, 0.19, 0.007), matSteel, { x: s * 0.348, y: -0.04, z: 0.15 });
    addMesh(hull, new THREE.BoxGeometry(0.016, 0.058, 0.115), matDeepRecess, { x: s * 0.366, y: -0.04, z: 0.155, cast: false });
    addMesh(hull, new THREE.BoxGeometry(0.018, 0.014, 0.10), matSteel, { x: s * 0.368, y: -0.04, z: 0.155, cast: false });
    // Subtle shoulder dorsal teal trim strip
    addMesh(hull, makeTrimPlate(0.050, 0.020, 0.22, 0.005), matTeal, { x: s * 0.205, y: 0.268, z: -0.02 });
  }

  // Broad flat-arched dorsal crown deck (radar dish pedestal sits centered!)
  const spineGeo = makeSideProfileExact(
    [
      [-0.36, 0.19],
      [-0.26, 0.305],
      [0.18, 0.305],
      [0.34, 0.21],
      [0.34, 0.17],
      [-0.36, 0.17],
    ],
    0.36,
    0.020,
    2,
  );
  addMesh(hull, spineGeo, matCream);

  // Dark gunmetal/olive-slate armored belly keel & turret cradle (neutral dark, NOT baby-blue!)
  const bellyGeo = makeSideProfileExact(
    [
      [-0.38, -0.07],
      [-0.24, -0.225],
      [0.24, -0.225],
      [0.44, -0.165],
      [0.48, -0.09],
      [-0.38, -0.02],
    ],
    0.42,
    0.018,
    1,
  );
  addMesh(hull, bellyGeo, matDarkSteel);

  for (const s of [-1, 1] as const) {
    addMesh(hull, makeTrimPlate(0.050, 0.078, 0.20, 0.008), matDarkSteel, { x: s * 0.215, y: -0.16, z: 0.24 });
    addMesh(hull, new THREE.CylinderGeometry(0.012, 0.012, 0.028, 8), matSteel, { x: s * 0.24, y: -0.16, z: 0.285, rz: Math.PI / 2 });
    addMesh(hull, new THREE.CylinderGeometry(0.012, 0.012, 0.028, 8), matSteel, { x: s * 0.24, y: -0.16, z: 0.195, rz: Math.PI / 2 });
  }

  // Rounded cylindrical forward chin bumper bar with end knuckle brackets
  addMesh(hull, new THREE.CylinderGeometry(0.044, 0.044, 0.28, 16), matDarkSteel, { y: -0.145, z: 0.495, rz: Math.PI / 2 });
  for (const s of [-1, 1] as const) {
    addMesh(hull, new THREE.CylinderGeometry(0.056, 0.056, 0.048, 14), matSteel, { x: s * 0.135, y: -0.145, z: 0.495, rz: Math.PI / 2 });
  }

  // Ribbed copper-brown side conduit hoses with distinct flanged end collars!
  for (const s of [-1, 1] as const) {
    addTube(
      hull,
      [
        [s * 0.265, -0.10, 0.08],
        [s * 0.312, -0.145, 0.21],
        [s * 0.300, -0.155, 0.35],
        [s * 0.228, -0.132, 0.468],
      ],
      0.024,
      matHose,
      20,
      10,
    );
    addMesh(hull, new THREE.CylinderGeometry(0.036, 0.036, 0.034, 12), matDarkSteel, { x: s * 0.278, y: -0.12, z: 0.11, rx: 1.25 });
    addMesh(hull, new THREE.CylinderGeometry(0.033, 0.033, 0.028, 12), matSteel, { x: s * 0.308, y: -0.15, z: 0.28, rx: Math.PI / 2 });
    addMesh(hull, new THREE.CylinderGeometry(0.035, 0.035, 0.032, 12), matDarkSteel, { x: s * 0.242, y: -0.138, z: 0.445, rx: 1.32, rz: s * 0.42 });
  }

  // ============================================================
  // 2. SEGMENTED CREAM FOREHEAD + SHORTENED TEAL NOSE BROW (`noseSensor`)
  // ============================================================
  // Clean single-piece tapered cream nose block seamlessly extending from hull core!
  const noseBodyGeo = makeSideProfileExact(
    [
      [0.14, -0.115],
      [0.52, -0.105],
      [0.64, -0.08],
      [0.66, 0.04],
      [0.50, 0.17],
      [0.20, 0.285],
      [0.08, 0.285],
      [0.08, -0.115],
    ],
    0.39,
    0.024,
    2,
  );
  addMesh(hull, noseBodyGeo, matCream);

  // Subtle recessed cream forehead hatch plate + small amber nose flank lights
  addMesh(hull, makeTrimPlate(0.24, 0.026, 0.22, 0.006), matCreamAlt, { y: 0.215, z: 0.35, rx: 0.42 });
  for (const s of [-1, 1] as const) {
    addMesh(hull, makeTrimPlate(0.034, 0.082, 0.068, 0.006), matSteel, { x: s * 0.185, y: -0.02, z: 0.62 });
    addMesh(hull, new THREE.BoxGeometry(0.014, 0.018, 0.032), matNavAmber, { x: s * 0.208, y: 0.04, z: 0.46, cast: false });
  }

  // Matte slate-teal nose brow wrapping smoothly up the sloped prow ridge into the optic!
  const noseBrowGeo = makeSideProfileExact(
    [
      [0.24, 0.278],
      [0.48, 0.175],
      [0.682, 0.052],
      [0.686, -0.092],
      [0.56, -0.102],
      [0.44, 0.06],
      [0.22, 0.215],
    ],
    0.248,
    0.018,
    2,
  );
  addMesh(hull, noseBrowGeo, matTeal);

  // Articulated forward glowing cyan optical dome (`noseSensor`)
  const noseSensor = new THREE.Group();
  noseSensor.name = 'noseSensor';
  noseSensor.position.set(0, -0.018, 0.672);
  hull.add(noseSensor);

  addMesh(noseSensor, new THREE.CylinderGeometry(0.078, 0.084, 0.046, 28), matDarkSteel, { rx: Math.PI / 2 });
  addMesh(noseSensor, new THREE.CylinderGeometry(0.066, 0.070, 0.054, 28), matSteel, { rx: Math.PI / 2, z: 0.006 });
  addMesh(noseSensor, new THREE.CylinderGeometry(0.056, 0.058, 0.048, 26), matDeepRecess, { rx: Math.PI / 2, z: 0.012, cast: false });
  addMesh(noseSensor, new THREE.SphereGeometry(0.048, 22, 16), opticMat, { z: 0.014, cast: false });
  addMesh(noseSensor, new THREE.CircleGeometry(0.026, 20), thrusterCoreMat, { z: 0.058, cast: false });
  const opticRing = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.005, 8, 26), opticMat);
  opticRing.position.z = 0.048;
  opticRing.castShadow = false;
  noseSensor.add(opticRing);
  const lensDome = addMesh(
    noseSensor,
    new THREE.SphereGeometry(0.052, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
    matOpticGlass,
    { z: 0.022, rx: Math.PI / 2, cast: false },
  );
  noInk(lensDome);

  // ============================================================
  // 3. TAPERED REAR TAIL, FLANKING VERTICAL VENTS & CAPPED ANTENNA PODS (`tailPod`)
  // ============================================================
  const tailPod = new THREE.Group();
  tailPod.name = 'tailPod';
  hull.add(tailPod);

  // Extended horizontal cream tail deck flowing cleanly aft
  const tailGeo = makeSideProfileExact(
    [
      [-0.76, 0.03],
      [-0.64, -0.02],
      [-0.34, -0.06],
      [-0.22, -0.02],
      [-0.22, 0.25],
      [-0.44, 0.195],
      [-0.75, 0.125],
    ],
    0.36,
    0.020,
    2,
  );
  addMesh(tailPod, tailGeo, matCream);

  // Flanking symmetrical dark vertical louvered exhaust slots on rear cream walls!
  for (const s of [-1, 1] as const) {
    addLouverGrille(tailPod, 0.052, 0.115, 0.024, 3, matDarkSteel, matDeepRecess, { x: s * 0.215, y: 0.055, z: -0.455 });
  }

  // Slate-teal angled rear tail cap hood (raised cleanly above rear main thruster!)
  const tailCapGeo = makeSideProfileExact(
    [
      [-0.825, 0.015],
      [-0.70, 0.00],
      [-0.62, 0.055],
      [-0.64, 0.140],
      [-0.75, 0.125],
      [-0.83, 0.060],
    ],
    0.26,
    0.016,
    2,
  );
  addMesh(tailPod, tailCapGeo, matTeal);

  // Recessed horizontal louvered vent sitting flush INSIDE the slate-teal tail face!
  addLouverGrille(tailPod, 0.155, 0.068, 0.024, 3, matDarkSteel, matDeepRecess, { y: 0.072, z: -0.818 });

  // Blended lower tail collar fairing sitting ABOVE rear main thruster (zero clipping!)
  const tailUnderGeo = makeSideProfileExact(
    [
      [-0.74, 0.015],
      [-0.56, -0.035],
      [-0.32, -0.075],
      [-0.30, 0.01],
      [-0.70, 0.02],
    ],
    0.26,
    0.012,
    1,
  );
  addMesh(tailPod, tailUnderGeo, matDarkSteel);

  // Longer capped longitudinal flanking booster/antenna pods + stepped ferrule sockets!
  const antennaR = new THREE.Group();
  const antennaL = new THREE.Group();
  antennaR.name = 'antennaR';
  antennaL.name = 'antennaL';

  for (const s of [-1, 1] as const) {
    const px = s * 0.212;
    addMesh(tailPod, new THREE.CylinderGeometry(0.054, 0.060, 0.30, 18), matSteel, { x: px, y: 0.135, z: -0.49, rx: Math.PI / 2 });
    addMesh(tailPod, new THREE.CylinderGeometry(0.064, 0.064, 0.036, 18), matDarkSteel, { x: px, y: 0.135, z: -0.38, rx: Math.PI / 2 });
    addMesh(tailPod, new THREE.CylinderGeometry(0.060, 0.060, 0.034, 18), matDarkSteel, { x: px, y: 0.135, z: -0.60, rx: Math.PI / 2 });
    // Capped beveled rear pod plate (no hollow mini-barrel!)
    addMesh(tailPod, new THREE.CylinderGeometry(0.048, 0.054, 0.024, 16), matDarkSteel, { x: px, y: 0.135, z: -0.642, rx: Math.PI / 2 });
    addMesh(tailPod, new THREE.CylinderGeometry(0.026, 0.032, 0.018, 12), matSteel, { x: px, y: 0.135, z: -0.654, rx: Math.PI / 2 });

    // Distinct stepped spring-collar ferrule socket angled cleanly backward
    const socket = new THREE.Group();
    socket.position.set(px, 0.186, -0.525);
    socket.rotation.set(-0.56, 0, -s * 0.12);
    addMesh(socket, new THREE.CylinderGeometry(0.024, 0.032, 0.046, 12), matDarkSteel, { y: 0.012 });
    addMesh(socket, new THREE.CylinderGeometry(0.017, 0.022, 0.024, 12), matSteel, { y: 0.042 });
    tailPod.add(socket);

    const ant = s < 0 ? antennaR : antennaL;
    ant.position.set(px, 0.198, -0.532);
    ant.rotation.set(-0.56, 0, -s * 0.12);
    // Cleanly tapered whip rod (subtle rib collars + compact tip bead)
    addMesh(ant, new THREE.CylinderGeometry(0.011, 0.015, 0.058, 10), matDarkSteel, { y: 0.036 });
    addMesh(ant, new THREE.CylinderGeometry(0.0045, 0.010, 0.43, 8), matDarkSteel, { y: 0.27 });
    addMesh(ant, new THREE.CylinderGeometry(0.006, 0.006, 0.018, 8), matSteel, { y: 0.488 });
    tailPod.add(ant);
  }

  // ============================================================
  // 4. FIVE UNOBSTRUCTED GLOWING CYAN THRUSTER PODS
  // ============================================================
  const buildThrusterPod = (
    name: string,
    outerR: number,
    length: number,
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
  ): THREE.Group => {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(x, y, z);
    g.rotation.set(rx, ry, rz);
    parent.add(g);

    addMesh(g, new THREE.CylinderGeometry(outerR * 0.94, outerR, length, 24), matSteel, { y: 0 });
    addMesh(g, new THREE.CylinderGeometry(outerR * 1.07, outerR * 1.07, length * 0.28, 24), matDarkSteel, { y: -length * 0.16 });
    const lip = new THREE.Mesh(new THREE.TorusGeometry(outerR * 0.85, outerR * 0.14, 10, 24), matDarkSteel);
    lip.rotation.x = Math.PI / 2;
    lip.position.y = -length * 0.48;
    lip.castShadow = true;
    g.add(lip);
    addMesh(g, new THREE.CylinderGeometry(outerR * 0.72, outerR * 0.74, 0.02, 20), matDeepRecess, { y: -length * 0.36, cast: false });
    addMesh(g, new THREE.CylinderGeometry(outerR * 0.70, outerR * 0.70, 0.024, 22), thrusterMat, { y: -length * 0.485, cast: false });
    addMesh(g, new THREE.CircleGeometry(outerR * 0.46, 20), thrusterCoreMat, { y: -length * 0.502, rx: Math.PI / 2, cast: false });
    const glowRim = new THREE.Mesh(new THREE.TorusGeometry(outerR * 0.64, outerR * 0.085, 8, 24), thrusterMat);
    glowRim.rotation.x = Math.PI / 2;
    glowRim.position.y = -length * 0.505;
    glowRim.castShadow = false;
    g.add(glowRim);
    const halo = new THREE.Mesh(new THREE.CircleGeometry(outerR * 0.90, 20), downwashMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = -length * 0.535;
    noInk(halo);
    g.add(halo);
    // Soft Fresnel-feathered exhaust plume (NO hard cone lines!)
    const plume = new THREE.Mesh(new THREE.CylinderGeometry(outerR * 0.60, outerR * 0.86, outerR * 0.95, 20, 1, true), thrusterPlumeMat);
    plume.position.y = -length * 0.535 - outerR * 0.45;
    noInk(plume);
    g.add(plume);
    return g;
  };

  // Large unobstructed center rear main thruster (fully clears blue tail cap above!)
  const thrusterRear = buildThrusterPod('thrusterRear', 0.138, 0.24, hull, 0, -0.128, -0.495, Math.PI / 2, 0, 0);
  // Twin LARGE mid-belly pods pitched outward-down-AND slightly forward so BOTH glow in 000_front!
  const thrusterPodR = buildThrusterPod('thrusterPodR', 0.122, 0.215, hull, -0.295, -0.155, 0.06, -0.26, 0, -0.82);
  const thrusterPodL = buildThrusterPod('thrusterPodL', 0.122, 0.215, hull, 0.295, -0.155, 0.06, -0.26, 0, 0.82);
  // Twin rear-belly angled maneuvering pods
  const thrusterRearPodR = buildThrusterPod('thrusterRearPodR', 0.094, 0.185, hull, -0.225, -0.128, -0.365, 0.54, 0, -0.58);
  const thrusterRearPodL = buildThrusterPod('thrusterRearPodL', 0.094, 0.185, hull, 0.225, -0.128, -0.365, 0.54, 0, 0.58);

  // ============================================================
  // 5. EXTENDED STUB WINGS, CRISP 3.5:1 MACHINED NACELLES & PISTONS
  // ============================================================
  const { makeAnchor, createPiston, updatePistons } = createPistonTracker(
    root,
    matDarkSteel,
    matSteel,
    matRod,
  );

  // Crisp machined 3.5:1 diameter-to-height shroud (diameter 0.72, height 0.206!)
  // Outward-wound: UP outer wall -> over TOP bevel -> DOWN inner bore!
  const shroudPts: [number, number][] = [
    [0.240, -0.098], // bottom inner lip
    [0.295, -0.104], // bottom outer bevel
    [0.340, -0.088], // lower slate skirt edge
    [0.340, -0.036], // lower cream step
    [0.360, -0.028], // crisp vertical outer cream wall bottom
    [0.360, 0.072],  // crisp vertical outer cream wall top
    [0.336, 0.102],  // top crisp 45° bevel outer
    [0.264, 0.102],  // top inner chamfer lip
    [0.240, 0.076],  // inner bore top
    [0.240, -0.098], // inner bore bottom (close!)
  ];
  const shroudGeo = new THREE.LatheGeometry(
    shroudPts.map(([r, y]) => new THREE.Vector2(r, y)),
    40,
  );
  shroudGeo.computeVertexNormals();

  // FULL 360° visibly proud slate-teal lower skirt collar band!
  const tealBandGeo = new THREE.CylinderGeometry(0.354, 0.342, 0.060, 40, 1, true);
  // Dark bottom diffuser lip ring
  const diffuserRingGeo = new THREE.TorusGeometry(0.282, 0.020, 12, 36);
  // Glowing cyan underside lift ring
  const liftGlowGeo = new THREE.TorusGeometry(0.260, 0.016, 10, 36);

  // FLUSH curved front/rear matte steel-blue bolted badge & crisp 45° hazard stripe band!
  const badgeBezelGeo = makeCurvedArcGeo(0.358, 0.369, 0.074, 0.44, 12);
  const tealBadgeGeo = makeCurvedArcGeo(0.364, 0.373, 0.056, 0.36, 12);
  const hazBandGeo = makeHazardArcStripGeo(0.357, 0.346, 0.048, 0.56, 16);
  // Flush outer lateral flank bolted hatch plate (visible clearly in 090_right & 270_left!)
  const sideHatchGeo = makeCurvedArcGeo(0.358, 0.370, 0.082, 0.44, 12);
  const sideHatchInnerGeo = makeCurvedArcGeo(0.364, 0.373, 0.058, 0.34, 12);

  // Clean tapered pitched gunmetal rotor blade
  const bladeGeo = makeRotorBladeGeo();

  const buildNacelle = (side: -1 | 1): { nacelle: THREE.Group; rotor: THREE.Group } => {
    const label = side < 0 ? 'R' : 'L';
    // Extended tapered armored stub wing connecting shoulder collar cleanly to nacelle!
    const wingGeo = makeSideProfileExact(
      [
        [-0.135, 0.02],
        [0.135, 0.02],
        [0.155, 0.115],
        [-0.155, 0.115],
      ],
      0.34,
      0.018,
      2,
    );
    addMesh(hull, wingGeo, matCream, { x: side * 0.405, rz: -side * 0.03 });
    addMesh(hull, makeTrimPlate(0.12, 0.020, 0.078, 0.005), matTeal, { x: side * 0.405, y: 0.122, z: 0.02, rz: -side * 0.03 });
    // Heavy bolted circular shoulder-root collar
    addMesh(hull, new THREE.CylinderGeometry(0.118, 0.124, 0.078, 22), matDarkSteel, { x: side * 0.30, y: 0.064, z: 0.02, rz: Math.PI / 2 });
    // Chunky stepped cylindrical tilt-gimbal joint collar meeting shroud outer wall
    addMesh(hull, new THREE.CylinderGeometry(0.088, 0.092, 0.13, 22), matDarkSteel, { x: side * 0.495, y: 0.064, z: 0.02, rz: Math.PI / 2 });
    addMesh(hull, new THREE.CylinderGeometry(0.068, 0.068, 0.16, 20), matSteel, { x: side * 0.495, y: 0.064, z: 0.02, rz: Math.PI / 2 });

    // Nacelle tilt pivot group at rotor center (wider stance x = ±0.855!)
    const nacelle = new THREE.Group();
    nacelle.name = `nacelle${label}`;
    nacelle.position.set(side * 0.855, 0.056, 0.02);
    hull.add(nacelle);

    // Outer mounting sleeve ending CLEANLY at shroud wall (r=0.355..0.415, ZERO bore clip!)
    addMesh(nacelle, new THREE.CylinderGeometry(0.072, 0.078, 0.085, 16), matDarkSteel, { x: -side * 0.38, y: 0.008, rz: Math.PI / 2 });

    // Crisp machined 3.5:1 cream shroud
    addMesh(nacelle, shroudGeo, matShroudCream);

    // Full 360° slate-teal lower skirt collar band
    addMesh(nacelle, tealBandGeo, matTealBand, { y: -0.064 });

    // Deep dark recessed inner intake wall liner (BackSide)
    const innerMat = (matDeepRecess as THREE.MeshStandardMaterial).clone();
    innerMat.side = THREE.BackSide;
    const innerLiner = new THREE.Mesh(
      new THREE.CylinderGeometry(0.238, 0.238, 0.165, 36, 1, true),
      innerMat,
    );
    innerLiner.position.y = -0.012;
    innerLiner.castShadow = false;
    nacelle.add(innerLiner);

    // Dark bottom diffuser lip ring + glowing cyan underside lift ring
    addMesh(nacelle, diffuserRingGeo, matDarkSteel, { y: -0.098, rx: Math.PI / 2 });
    const liftRing = new THREE.Mesh(liftGlowGeo, thrusterMat);
    liftRing.rotation.x = Math.PI / 2;
    liftRing.position.y = -0.110;
    liftRing.castShadow = false;
    nacelle.add(liftRing);

    // Soft cyan hover downwash halo + Fresnel-feathered soft plume beneath each duct (noInk!)
    const washDisc = new THREE.Mesh(new THREE.CircleGeometry(0.32, 28), downwashMat);
    washDisc.rotation.x = Math.PI / 2;
    washDisc.position.y = -0.125;
    noInk(washDisc);
    nacelle.add(washDisc);

    const washCone = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.30, 24, 1, true), thrusterPlumeMat);
    washCone.position.y = -0.27;
    noInk(washCone);
    nacelle.add(washCone);

    // Flush curved front (+Z) & rear (-Z) matte steel-blue bolted plates + crisp diagonal hazard chevrons!
    for (const fz of [0, Math.PI] as const) {
      const grp = new THREE.Group();
      grp.rotation.y = fz;
      addMesh(grp, badgeBezelGeo, matCreamAlt, { y: 0.022 });
      addMesh(grp, tealBadgeGeo, matTeal, { y: 0.022 });
      // Crisp 45° diagonal yellow-black hazard strip flush on the curved lower teal skirt!
      addMesh(grp, hazBandGeo, matHazard, { y: -0.064 });
      nacelle.add(grp);
    }

    // Flush curved outer lateral flank bolted hatch plate (+X for L, -X for R) — kills blank 090/270 wall!
    const outerSide = new THREE.Group();
    outerSide.rotation.y = side * (Math.PI / 2);
    addMesh(outerSide, sideHatchGeo, matCreamAlt, { y: 0.022 });
    addMesh(outerSide, sideHatchInnerGeo, matSteel, { y: 0.022 });
    nacelle.add(outerSide);

    // Subtle top rim rivet bolts
    addBoltRingY(nacelle, 0.300, 8, 0.008, 0.010, matDarkSteel, 0.100);

    // 3 dark radial stator support struts cleanly BELOW rotor blade plane!
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
      const strut = new THREE.Group();
      strut.rotation.y = a;
      addMesh(strut, new THREE.BoxGeometry(0.030, 0.022, 0.22), matDarkSteel, { y: -0.062, z: 0.12 });
      nacelle.add(strut);
    }

    // Central dark spinner mount shaft
    addMesh(nacelle, new THREE.CylinderGeometry(0.078, 0.088, 0.12, 20), matDarkSteel, { y: -0.030 });

    // Spinning 7-blade turbofan rotor (`rotorR` / `rotorL`) — ZERO overlap!
    const rotor = new THREE.Group();
    rotor.name = `rotor${label}`;
    rotor.position.y = 0.022;
    nacelle.add(rotor);

    // Dark metallic gunmetal rounded spinner dome hub rising cleanly above rim!
    addMesh(rotor, new THREE.CylinderGeometry(0.082, 0.088, 0.052, 22), matDarkSteel, { y: 0.012 });
    addMesh(rotor, new THREE.SphereGeometry(0.082, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), matDarkSteel, { y: 0.034 });
    addMesh(rotor, new THREE.CylinderGeometry(0.044, 0.072, 0.038, 18), matSteel, { y: 0.080 });
    addMesh(rotor, new THREE.SphereGeometry(0.044, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), matSteel, { y: 0.098 });

    // 7 identically spaced tapered pitched gunmetal blades (r: 0.078 -> 0.228, bore is 0.238!)
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const bGrp = new THREE.Group();
      bGrp.rotation.y = a;
      addMesh(bGrp, bladeGeo, matBlade, { z: 0.078, y: 0.008, rz: side * 0.40 });
      rotor.add(bGrp);
    }

    // Live vectoring piston linkage connecting lower hull shoulder to nacelle inner collar
    const aHull = makeAnchor(hull, side * 0.36, -0.06, -0.04, 0.022);
    const aNac = makeAnchor(nacelle, -side * 0.32, -0.075, -0.04, 0.022);
    createPiston(aHull, aNac, 0.020, 0.012);

    return { nacelle, rotor };
  };

  const { nacelle: nacelleR, rotor: rotorR } = buildNacelle(-1);
  const { nacelle: nacelleL, rotor: rotorL } = buildNacelle(1);

  // ============================================================
  // 6. WIDE STADIUM PARABOLIC RELAY DISH (`dish`, `dishTilt`)
  // ============================================================
  const dish = new THREE.Group();
  dish.name = 'dish';
  dish.position.set(0, 0.305, -0.03);
  hull.add(dish);

  // Stepped bolted circular turret pedestal base
  addMesh(dish, new THREE.CylinderGeometry(0.110, 0.128, 0.048, 22), matDarkSteel, { y: 0.02 });
  addMesh(dish, new THREE.CylinderGeometry(0.086, 0.096, 0.040, 20), matSteel, { y: 0.054 });
  addBoltRingY(dish, 0.102, 8, 0.008, 0.014, matRod, 0.044);

  // Dual-strut elevation yoke tucked cleanly BEHIND dish face (zero poke-through dots!)
  addMesh(dish, new THREE.CylinderGeometry(0.036, 0.046, 0.048, 16), matDarkSteel, { y: 0.082, z: -0.012 });
  for (const s of [-1, 1] as const) {
    addMesh(dish, makeTrimPlate(0.020, 0.056, 0.036, 0.005), matDarkSteel, { x: s * 0.046, y: 0.106, z: -0.026 });
  }

  // Elevation pivot pitched skyward ~40° back (classic wide shallow relay bowl!)
  const dishTilt = new THREE.Group();
  dishTilt.name = 'dishTilt';
  dishTilt.position.set(0, 0.132, 0.0);
  dishTilt.rotation.x = -0.66;
  dish.add(dishTilt);

  // Wide rounded-rectangle stadium parabolic dish (1.7:1 width:height aspect!)
  const dishShellGeo = makeStadiumDishGeo(0.41, 0.24, 0.058, 0.024);
  addMesh(dishTilt, dishShellGeo, matCream, { y: 0.078, z: -0.01 });

  // Compact vertical yoke spine & horizontal structural rib on back (no camera-lens boss!)
  addMesh(dishTilt, makeTrimPlate(0.082, 0.155, 0.030, 0.006), matDarkSteel, { y: 0.078, z: -0.030 });
  addMesh(dishTilt, makeTrimPlate(0.24, 0.036, 0.022, 0.005), matSteel, { y: 0.078, z: -0.028 });

  // Single slender angled feedhorn arm rising cleanly from lower-center hub to tip orb
  addMesh(dishTilt, new THREE.CylinderGeometry(0.014, 0.020, 0.026, 12), matDarkSteel, { y: 0.064, z: 0.014, rx: Math.PI / 2 });
  addTube(
    dishTilt,
    [
      [0, 0.064, 0.018],
      [0, 0.095, 0.132],
    ],
    0.0065,
    matSteel,
    6,
    8,
  );
  addMesh(dishTilt, new THREE.SphereGeometry(0.016, 14, 12), matDarkSteel, { y: 0.098, z: 0.140 });

  // ============================================================
  // 7. UNDERSIDE MATTE DARK GUNMETAL TWIN-BARREL PULSE TURRET
  // ============================================================
  const turretYaw = new THREE.Group();
  turretYaw.name = 'turretYaw';
  turretYaw.position.set(0, -0.225, 0.22);
  hull.add(turretYaw);

  addMesh(turretYaw, new THREE.CylinderGeometry(0.112, 0.122, 0.042, 22), matDarkSteel, { y: -0.012 });
  addMesh(turretYaw, new THREE.CylinderGeometry(0.086, 0.096, 0.046, 20), matSteel, { y: -0.046 });
  for (const s of [-1, 1] as const) {
    addMesh(turretYaw, makeTrimPlate(0.034, 0.108, 0.082, 0.007), matDarkSteel, { x: s * 0.096, y: -0.095 });
  }

  const turretPitch = new THREE.Group();
  turretPitch.name = 'turretPitch';
  turretPitch.position.set(0, -0.115, 0.01);
  turretYaw.add(turretPitch);

  addMesh(turretPitch, makeTrimPlate(0.180, 0.112, 0.215, 0.014), matDarkSteel, { y: 0, z: -0.01 });
  addMesh(turretPitch, makeTrimPlate(0.150, 0.042, 0.175, 0.008), matSteel, { y: 0.048, z: -0.01 });
  addMesh(turretPitch, makeTrimPlate(0.140, 0.078, 0.068, 0.008), matDarkSteel, { y: -0.005, z: -0.122 });

  for (const s of [-1, 1] as const) {
    addMesh(turretPitch, new THREE.CylinderGeometry(0.052, 0.052, 0.044, 22), matDarkSteel, { x: s * 0.104, y: 0, z: -0.008, rz: Math.PI / 2 });
    addMesh(turretPitch, new THREE.CylinderGeometry(0.036, 0.036, 0.054, 20), matSteel, { x: s * 0.104, y: 0, z: -0.008, rz: Math.PI / 2 });
    addMesh(turretPitch, new THREE.CylinderGeometry(0.016, 0.016, 0.062, 12), matDarkSteel, { x: s * 0.104, y: 0, z: -0.008, rz: Math.PI / 2 });
  }

  const buildPulseBarrel = (name: string, x: number, flashMat: THREE.MeshBasicMaterial): THREE.Group => {
    const b = new THREE.Group();
    b.name = name;
    b.position.set(x, -0.014, 0.08);
    turretPitch.add(b);
    addMesh(b, new THREE.CylinderGeometry(0.032, 0.035, 0.16, 16), matDarkSteel, { z: 0.075, rx: Math.PI / 2 });
    addMesh(b, new THREE.CylinderGeometry(0.028, 0.028, 0.030, 14), matSteel, { z: 0.16, rx: Math.PI / 2 });
    addMesh(b, new THREE.CylinderGeometry(0.015, 0.018, 0.21, 14), matGunBarrel, { z: 0.27, rx: Math.PI / 2 });
    addMesh(b, new THREE.CylinderGeometry(0.022, 0.022, 0.056, 14), matDarkSteel, { z: 0.375, rx: Math.PI / 2 });
    addMesh(b, new THREE.CylinderGeometry(0.011, 0.011, 0.016, 10), matDeepRecess, { z: 0.398, rx: Math.PI / 2, cast: false });
    const flash = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.25, 12), flashMat);
    flash.rotation.x = Math.PI / 2;
    flash.position.z = 0.52;
    noInk(flash);
    b.add(flash);
    return b;
  };

  const barrelR = buildPulseBarrel('barrelR', -0.052, muzzleFlashMatR);
  const barrelL = buildPulseBarrel('barrelL', 0.052, muzzleFlashMatL);

  // ============================================================
  // 8. BELLY RELAY BEACON RING (`auraRing`)
  // ============================================================
  const auraRing = new THREE.Group();
  auraRing.name = 'auraRing';
  auraRing.position.set(0, -0.248, -0.04);
  hull.add(auraRing);

  addMesh(auraRing, new THREE.CylinderGeometry(0.072, 0.088, 0.032, 18), matDarkSteel, { y: 0.012 });
  const beaconLens = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.016, 16), thrusterMat);
  beaconLens.position.y = -0.004;
  beaconLens.castShadow = false;
  auraRing.add(beaconLens);

  const auraDisc = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9), auraMat);
  auraDisc.rotation.x = -Math.PI / 2;
  auraDisc.position.y = -0.45;
  noInk(auraDisc);
  auraRing.add(auraDisc);

  const auraCone = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.96, 0.72, 32, 1, true), auraConeMat);
  auraCone.position.y = -0.37;
  noInk(auraCone);
  auraRing.add(auraCone);

  // ============================================================
  // 9. ATTACHMENTS (`muzzle`, `carry`, `selection_ring`)
  // ============================================================
  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';
  muzzle.position.set(0, -0.014, 0.49);
  turretPitch.add(muzzle);

  const carry = new THREE.Object3D();
  carry.name = 'carry';
  carry.position.set(0, -0.28, -0.04);
  hull.add(carry);

  const selection_ring = new THREE.Object3D();
  selection_ring.name = 'selection_ring';
  selection_ring.position.set(0, 0.01, 0);
  root.add(selection_ring);

  // ============================================================
  // 10. POSE HELPER & RIG API
  // ============================================================
  const setPose = (pose: string): void => {
    hull.position.set(0, BASE_HOVER_Y, 0);
    hull.rotation.set(0, 0, 0);
    noseSensor.rotation.set(0, 0, 0);
    dish.rotation.set(0, 0, 0);
    dishTilt.rotation.set(-0.66, 0, 0);
    nacelleR.rotation.set(0, 0, 0);
    nacelleL.rotation.set(0, 0, 0);
    rotorR.rotation.set(0, 0.15, 0);
    rotorL.rotation.set(0, -0.15, 0);
    turretYaw.rotation.set(0, 0, 0);
    turretPitch.rotation.set(0, 0, 0);
    barrelR.position.set(-0.052, -0.014, 0.08);
    barrelL.position.set(0.052, -0.014, 0.08);
    auraRing.scale.set(1, 1, 1);
    auraMat.opacity = 0.0;
    auraConeMat.opacity = 0.0;
    muzzleFlashMatR.opacity = 0.0;
    muzzleFlashMatL.opacity = 0.0;
    opticMat.emissiveIntensity = 1.75;
    thrusterMat.emissiveIntensity = 2.15;
    downwashMat.opacity = 0.42;
    plumeOpacity.value = 0.26;

    if (pose === 'idle') {
      hull.position.y = BASE_HOVER_Y + 0.04;
      hull.rotation.set(0.03, 0, 0.02);
      dish.rotation.y = 0.35;
      downwashMat.opacity = 0.76;
    } else if (pose === 'aura_pulse') {
      hull.position.y = BASE_HOVER_Y + 0.14;
      hull.rotation.set(0.02, -0.08, 0.0);
      dish.rotation.y = 0.65;
      dishTilt.rotation.x = -0.45;
      nacelleR.rotation.x = -0.06;
      nacelleL.rotation.x = -0.06;
      auraRing.scale.set(1.22, 1.0, 1.22);
      auraMat.opacity = 0.88;
      auraConeMat.opacity = 0.42;
      opticMat.emissiveIntensity = 2.4;
      thrusterMat.emissiveIntensity = 2.45;
      downwashMat.opacity = 0.84;
      plumeOpacity.value = 0.46;
    } else if (pose === 'scan') {
      hull.rotation.set(0.04, 0.12, -0.04);
      noseSensor.rotation.set(0.12, -0.35, 0);
      dish.rotation.y = -0.8;
      turretYaw.rotation.y = 0.45;
      turretPitch.rotation.x = 0.12;
    } else if (pose === 'attack') {
      hull.position.y = BASE_HOVER_Y + 0.06;
      hull.rotation.set(0.12, 0.05, -0.10);
      nacelleR.rotation.x = 0.24;
      nacelleL.rotation.x = 0.18;
      dish.rotation.y = -0.30;
      turretYaw.rotation.y = -0.12;
      turretPitch.rotation.x = 0.18;
      barrelR.position.z = 0.042;
      barrelL.position.z = 0.075;
      muzzleFlashMatR.opacity = 0.92;
      muzzleFlashMatL.opacity = 0.55;
      opticMat.emissiveIntensity = 2.2;
      thrusterMat.emissiveIntensity = 2.35;
      downwashMat.opacity = 0.84;
      plumeOpacity.value = 0.46;
    }

    updatePistons();
  };

  const joints: SkydroneBJoints = {
    hull,
    noseSensor,
    dish,
    dishTilt,
    nacelleR,
    rotorR,
    nacelleL,
    rotorL,
    turretYaw,
    turretPitch,
    barrelR,
    barrelL,
    auraRing,
    tailPod,
    antennaR,
    antennaL,
    thrusterRear,
    thrusterPodR,
    thrusterPodL,
    thrusterRearPodR,
    thrusterRearPodL,
  };

  setPose('turnaround');

  return {
    id: 'skydrone_b',
    style,
    root,
    joints,
    attachments: { muzzle, carry, selection_ring },
    fx: {
      auraMat,
      auraConeMat,
      opticMat,
      thrusterMat,
      thrusterCoreMat,
      downwashMat,
      plumeOpacity,
      muzzleFlashMatR,
      muzzleFlashMatL,
    },
    updatePistons,
    setPose,
    dispose: () => disposeForgeRig(root, texList),
  };
}
