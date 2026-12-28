/**
 * Three.js Forge builder for `voidgeode_b` (Siege Core Relic).
 *
 * Canonical silhouette:
 * - Stepped octagonal dark purple-tinted volcanic slate pedestal grounded flush at y = 0.
 * - Riveted dark gunmetal/iron containment collar + 4 cardinal bolted brass clamp shoes.
 * - Thick-walled continuous hollow cracked obsidian geode boulder split dramatically open
 *   across the front-top (+Z, +Y), wrapped tightly on rear & sides with riveted machined-brass
 *   containment straps joined at 3 heavy square iron junction clasps (all straps clamped
 *   strictly to the rock rim with zero floating overhangs).
 * - Luminous cluster of 9 faceted amethyst-violet crystal spires erupting from a rich
 *   violet inner cavity core bed.
 * - Orbiting ring of EXACTLY 3 floating faceted amethyst crystal shards hovering outside
 *   the geode (`orbiterGroup.userData.spin = -1.45`).
 *
 * Node-safe: never accesses `document`/`window` directly. Zero `transmission` pass.
 */
import * as THREE from 'three';
import { makeFacetedGeo, mulberry32 } from '../forge-kit.ts';
import { getCrystalFacetPBR } from '../../render/pbr-surfaces.ts';
import {
  addPart,
  applyResourceDepletion,
  createResourceBank,
  makeBasaltRockMat,
  makeBipyramidGeo,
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
} from '../resource-forge-kit.ts';

// Geode shell center & ellipsoidal radii
const SHELL_CX = 0;
const SHELL_CY = 0.72;
const SHELL_CZ = -0.02;
const SHELL_RX = 0.555;
const SHELL_RY = 0.51;
const SHELL_RZ = 0.545;
const SHELL_THICK = 0.115;
const SHELL_LAT_MIN = -0.45 * Math.PI; // sits deep inside the gunmetal collar (zero gap!)

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function wrapAngleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Deterministic angular obsidian rock plate perturbation (shared by shell & straps!). */
function obsidianNoise(nx: number, ny: number, nz: number): number {
  return (
    Math.sin(nx * 5.2 + nz * 4.4) * 0.024 +
    Math.cos(ny * 6.0 - nx * 4.2) * 0.019 +
    Math.sin(nz * 7.1 + ny * 3.8) * 0.013
  );
}

/** Evaluates a point on the outer (or radially offset) surface of the obsidian geode boulder. */
function shellPoint(dir: THREE.Vector3, radialOffset = 0): THREE.Vector3 {
  const d = dir.clone().normalize();
  const n = obsidianNoise(d.x, d.y, d.z);
  const scale = 1 + n;
  // Gentle heavy base swell near bottom so boulder fills the iron containment collar snugly
  const baseSeat = d.y < -0.25 ? 0.068 * clamp((-d.y - 0.25) / 0.55, 0, 1) : 0;
  return new THREE.Vector3(
    SHELL_CX + d.x * (SHELL_RX * scale + baseSeat + radialOffset),
    SHELL_CY + d.y * (SHELL_RY * scale + radialOffset),
    SHELL_CZ + d.z * (SHELL_RZ * scale + baseSeat + radialOffset),
  );
}

/** Returns spherical unit direction vector from azimuth `phi` (+X = 0, +Z = PI/2) and latitude `lat`. */
function sphereDir(phi: number, lat: number): THREE.Vector3 {
  const cl = Math.cos(lat);
  return new THREE.Vector3(cl * Math.cos(phi), Math.sin(lat), cl * Math.sin(phi));
}

/**
 * Continuous angular opening rim latitude `rimLat(phi)` for every meridian `phi`.
 * - Dead front (+Z, phi = PI/2): plunges sharply down to ~ -0.17*PI (bold jagged V-notch).
 * - Front cheeks (dPhi ~ 0.35*PI): sweeps steeply upward to ~ +0.18*PI.
 * - Sides (dPhi ~ 0.5*PI): rises to ~ +0.26*PI.
 * - Rear (-Z, dPhi = PI): arches continuously over the back crown to ~ +0.47*PI.
 */
function shellRimLat(phi: number): number {
  const dFront = Math.abs(wrapAngleDiff(phi, Math.PI / 2));
  const t = dFront / Math.PI;
  const smooth = t * t * (3 - 2 * t);
  let lat = -0.18 * Math.PI + smooth * 0.65 * Math.PI;
  if (dFront < 0.72) {
    const v = 1 - dFront / 0.72;
    lat -= 0.075 * Math.PI * v * v;
  }
  const cheek = Math.exp(-Math.pow((dFront - 1.25) / 0.45, 2));
  lat += 0.055 * Math.PI * cheek;
  const toothMask = 1 - smooth * 0.75;
  const jag =
    (Math.sin(phi * 7 + 0.4) * 0.025 +
      Math.cos(phi * 11 - 0.8) * 0.018 +
      Math.sin(phi * 17 + 1.2) * 0.01) *
    Math.PI *
    toothMask;
  return clamp(lat + jag, -0.24 * Math.PI, 0.475 * Math.PI);
}

/** Assigns clean world-scale triplanar UVs so rock/metal maps never stretch into stripes. */
function applyTriplanarUVs(geo: THREE.BufferGeometry, scale = 1.25): THREE.BufferGeometry {
  geo.computeVertexNormals();
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));
    if (ny >= nx && ny >= nz) {
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = z * scale;
    } else if (nx >= nz) {
      uvs[i * 2] = z * scale;
      uvs[i * 2 + 1] = y * scale;
    } else {
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = y * scale;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

/** Merges an array of non-indexed BufferGeometries into one lean draw call with triplanar UVs. */
function mergeSimpleGeos(geos: THREE.BufferGeometry[], uvScale = 1.6): THREE.BufferGeometry {
  let totalVerts = 0;
  for (const g of geos) {
    totalVerts += g.getAttribute('position').count;
  }
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (const g of geos) {
    const p = g.getAttribute('position');
    let n = g.getAttribute('normal');
    if (!n) {
      g.computeVertexNormals();
      n = g.getAttribute('normal');
    }
    for (let i = 0; i < p.count; i++) {
      const idx = (offset + i) * 3;
      pos[idx] = p.getX(i);
      pos[idx + 1] = p.getY(i);
      pos[idx + 2] = p.getZ(i);
      norm[idx] = n.getX(i);
      norm[idx + 1] = n.getY(i);
      norm[idx + 2] = n.getZ(i);
    }
    offset += p.count;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  applyTriplanarUVs(merged, uvScale);
  merged.computeBoundingSphere();
  return merged;
}

/** Pushes a transformed non-indexed copy of `proto` into `bucket`. */
function pushTransformedGeo(
  bucket: THREE.BufferGeometry[],
  proto: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
): void {
  const g = proto.index ? proto.toNonIndexed() : proto.clone();
  g.applyMatrix4(matrix);
  g.computeVertexNormals();
  bucket.push(g);
}

/** Applies a rich vertical amethyst vertex-color gradient to a non-indexed crystal geometry. */
function applyAmethystGradient(
  geo: THREE.BufferGeometry,
  baseHex: string,
  midHex: string,
  tipHex: string,
  yMin?: number,
  yMax?: number,
): THREE.BufferGeometry {
  geo.computeBoundingBox();
  const minY = yMin ?? (geo.boundingBox ? geo.boundingBox.min.y : 0);
  const maxY = yMax ?? (geo.boundingBox ? geo.boundingBox.max.y : 1);
  const span = Math.max(1e-4, maxY - minY);
  const pos = geo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const cBase = new THREE.Color(baseHex);
  const cMid = new THREE.Color(midHex);
  const cTip = new THREE.Color(tipHex);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const t = clamp((pos.getY(i) - minY) / span, 0, 1);
    if (t < 0.54) {
      tmp.copy(cBase).lerp(cMid, t / 0.54);
    } else {
      tmp.copy(cMid).lerp(cTip, (t - 0.54) / 0.46);
    }
    if (t < 0.14) {
      tmp.multiplyScalar(0.84 + (t / 0.14) * 0.16);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/** Builds a low-poly 4-sided pyramid rivet stud (4 tris per rivet — ultra crisp & lean!). */
function makeRivetStudProto(radius = 0.017, height = 0.018): THREE.BufferGeometry {
  const c = new THREE.ConeGeometry(radius, height, 4);
  c.translate(0, height * 0.3, 0);
  const g = c.toNonIndexed();
  c.dispose();
  g.computeVertexNormals();
  return g;
}

/**
 * Builds the continuous thick-walled hollow cracked obsidian geode boulder.
 * Lean `NU = 22, NV = 7` angular rock planes match the chiseled volcanic facets in the concept art!
 */
function buildHollowGeodeShellGeos(): {
  outerGeo: THREE.BufferGeometry;
  rimGeo: THREE.BufferGeometry;
  innerGeo: THREE.BufferGeometry;
} {
  const NU = 24;
  const NV = 9;
  const rand = mulberry32(7041);

  const outerVerts: THREE.Vector3[][] = [];
  const innerVerts: THREE.Vector3[][] = [];

  for (let i = 0; i < NU; i++) {
    const phi = (i / NU) * Math.PI * 2;
    const rimLat = shellRimLat(phi);
    outerVerts[i] = [];
    innerVerts[i] = [];
    const dFront = Math.abs(wrapAngleDiff(phi, Math.PI / 2));

    for (let j = 0; j <= NV; j++) {
      const vFrac = j / NV;
      const lat = SHELL_LAT_MIN + vFrac * (rimLat - SHELL_LAT_MIN);
      const dir = sphereDir(phi, lat);

      const crackDip =
        dFront < 0.25 && vFrac > 0.35
          ? -0.048 * (1 - dFront / 0.25) * clamp((vFrac - 0.35) / 0.65, 0.25, 1)
          : 0;
      const jit = j === NV ? (rand() - 0.5) * 0.018 : (rand() - 0.5) * 0.02;

      const pOut = shellPoint(dir, jit + crackDip);
      const thick = SHELL_THICK * (0.94 + (1 - vFrac) * 0.22);
      const pIn = shellPoint(dir, -thick - jit * 0.28);
      if (pIn.y < 0.425) pIn.y = 0.425 + (pIn.y - 0.425) * 0.16;

      outerVerts[i]![j] = pOut;
      innerVerts[i]![j] = pIn;
    }
  }

  const outPos: number[] = [];
  const outUv: number[] = [];
  const inPos: number[] = [];
  const inUv: number[] = [];
  const rimPos: number[] = [];

  const pushQ = (arr: number[], a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => {
    arr.push(
      a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z,
      a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z,
    );
  };
  const pushQUv = (arr: number[], ua: [number, number], ub: [number, number], uc: [number, number], ud: [number, number]) => {
    arr.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1], ua[0], ua[1], uc[0], uc[1], ud[0], ud[1]);
  };

  for (let i = 0; i < NU; i++) {
    const i1 = (i + 1) % NU;
    const u0 = (i / NU) * 2.2;
    const u1 = ((i + 1) / NU) * 2.2;
    for (let j = 0; j < NV; j++) {
      const v0 = (j / NV) * 1.15;
      const v1 = ((j + 1) / NV) * 1.15;
      pushQ(outPos, outerVerts[i]![j]!, outerVerts[i]![j + 1]!, outerVerts[i1]![j + 1]!, outerVerts[i1]![j]!);
      pushQUv(outUv, [u0, v0], [u0, v1], [u1, v1], [u1, v0]);
      pushQ(inPos, innerVerts[i]![j]!, innerVerts[i1]![j]!, innerVerts[i1]![j + 1]!, innerVerts[i]![j + 1]!);
      pushQUv(inUv, [u0, v0], [u1, v0], [u1, v1], [u0, v1]);
    }

    // Thick continuous fractured rim bevel linking outer lip to inner cavity wall
    pushQ(rimPos, outerVerts[i]![NV]!, innerVerts[i]![NV]!, innerVerts[i1]![NV]!, outerVerts[i1]![NV]!);

    // Solid bottom floor disc closing inner cavity downward
    const floorCenter = new THREE.Vector3(SHELL_CX, 0.425, SHELL_CZ);
    inPos.push(
      floorCenter.x, floorCenter.y, floorCenter.z,
      innerVerts[i]![0]!.x, innerVerts[i]![0]!.y, innerVerts[i]![0]!.z,
      innerVerts[i1]![0]!.x, innerVerts[i1]![0]!.y, innerVerts[i1]![0]!.z,
    );
    inUv.push(0.5, 0.5, 0.2, 0.2, 0.8, 0.2);

    // Solid bottom outer cap seated deep inside collar
    const outerFloorCenter = new THREE.Vector3(SHELL_CX, 0.23, SHELL_CZ);
    outPos.push(
      outerFloorCenter.x, outerFloorCenter.y, outerFloorCenter.z,
      outerVerts[i1]![0]!.x, outerVerts[i1]![0]!.y, outerVerts[i1]![0]!.z,
      outerVerts[i]![0]!.x, outerVerts[i]![0]!.y, outerVerts[i]![0]!.z,
    );
    outUv.push(0.5, 0.5, 0.8, 0.2, 0.2, 0.2);
  }

  const finalizeSmoothUv = (pos: number[], uv: number[]): THREE.BufferGeometry => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  };
  const finalizeTriplanar = (pos: number[], uvScale: number): THREE.BufferGeometry => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    applyTriplanarUVs(g, uvScale);
    g.computeBoundingSphere();
    return g;
  };

  return {
    outerGeo: finalizeSmoothUv(outPos, outUv),
    rimGeo: finalizeTriplanar(rimPos, 1.4),
    innerGeo: finalizeSmoothUv(inPos, inUv),
  };
}

/**
 * Adds a solid curved brass containment strap hugging the geode boulder surface,
 * with beveled cross-section, rim-hugging U-lip end caps, and lean pyramid rivets.
 */
function buildCurvedBrassStrapInto(
  strapBucket: THREE.BufferGeometry[],
  rivetBucket: THREE.BufferGeometry[],
  rivetProto: THREE.BufferGeometry,
  dirs: THREE.Vector3[],
  width: number,
  thickness: number,
  radialOffset: number,
  rivetIndices: number[],
  capStart = false,
  capEnd = false,
): void {
  const n = dirs.length;
  if (n < 2) return;

  const centers: THREE.Vector3[] = [];
  const normals: THREE.Vector3[] = [];
  const rights: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const d = dirs[i]!.clone().normalize();
    centers.push(shellPoint(d, radialOffset));
    normals.push(d);
  }
  for (let i = 0; i < n; i++) {
    const prev = centers[Math.max(0, i - 1)]!;
    const next = centers[Math.min(n - 1, i + 1)]!;
    const tang = next.clone().sub(prev).normalize();
    const right = new THREE.Vector3().crossVectors(tang, normals[i]!).normalize();
    rights.push(right);
  }

  const hw = width * 0.5;
  const hwTop = width * 0.43;
  const rings: THREE.Vector3[][] = [];
  for (let i = 0; i < n; i++) {
    const c = centers[i]!;
    const nr = normals[i]!;
    const rt = rights[i]!;
    rings.push([
      c.clone().addScaledVector(rt, -hw),
      c.clone().addScaledVector(rt, hw),
      c.clone().addScaledVector(rt, hwTop).addScaledVector(nr, thickness),
      c.clone().addScaledVector(rt, -hwTop).addScaledVector(nr, thickness),
    ]);
  }

  const pos: number[] = [];
  const pushQ = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => {
    pos.push(
      a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z,
      a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z,
    );
  };
  for (let i = 0; i < n - 1; i++) {
    const r0 = rings[i]!;
    const r1 = rings[i + 1]!;
    pushQ(r0[3]!, r0[2]!, r1[2]!, r1[3]!);
    pushQ(r0[2]!, r0[1]!, r1[1]!, r1[2]!);
    pushQ(r0[0]!, r0[3]!, r1[3]!, r1[0]!);
    pushQ(r0[1]!, r0[0]!, r1[0]!, r1[1]!);
  }
  pushQ(rings[0]![0]!, rings[0]![1]!, rings[0]![2]!, rings[0]![3]!);
  pushQ(rings[n - 1]![3]!, rings[n - 1]![2]!, rings[n - 1]![1]!, rings[n - 1]![0]!);

  const strapGeo = new THREE.BufferGeometry();
  strapGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  strapGeo.computeVertexNormals();
  strapBucket.push(strapGeo);

  const up = new THREE.Vector3(0, 1, 0);
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  for (const idx of rivetIndices) {
    if (idx < 0 || idx >= n) continue;
    const p = centers[idx]!.clone().addScaledVector(normals[idx]!, thickness);
    quat.setFromUnitVectors(up, normals[idx]!);
    mat4.compose(p, quat, one);
    pushTransformedGeo(rivetBucket, rivetProto, mat4);
  }

  const addRimLip = (eIdx: number) => {
    const box = new THREE.BoxGeometry(width * 1.14, thickness * 1.5, 0.088);
    const c = centers[eIdx]!.clone().addScaledVector(normals[eIdx]!, thickness * 0.25 - 0.026);
    const prev = centers[eIdx === 0 ? 1 : n - 2]!;
    const tang = eIdx === 0 ? centers[0]!.clone().sub(prev).normalize() : centers[n - 1]!.clone().sub(prev).normalize();
    const basis = new THREE.Matrix4().makeBasis(rights[eIdx]!, normals[eIdx]!, tang);
    quat.setFromRotationMatrix(basis);
    const pCap = c.clone().addScaledVector(tang, 0.012);
    mat4.compose(pCap, quat, one);
    pushTransformedGeo(strapBucket, box, mat4);
    box.dispose();
  };
  if (capStart) addRimLip(0);
  if (capEnd) addRimLip(n - 1);
}

export function buildVoidgeodeB(opts: ForgeResourceOptions = {}): ForgeResourceRig {
  const style: ForgeResourceStyle = opts.style === 'illustrated' ? 'illustrated' : 'realistic';
  const isReal = style === 'realistic';
  const bank = createResourceBank();

  const root = new THREE.Group();
  root.name = 'voidgeode_b';
  const base = new THREE.Group();
  base.name = 'voidgeode_base';
  const core = new THREE.Group();
  core.name = 'voidgeode_core';
  root.add(base, core);

  const parts: ForgeResourceParts = {
    base,
    core,
    animSpinners: [],
    animBobbers: [],
    animPulses: [],
  };

  // --- Materials (calibrated so obsidian facets pop crisply — never crushed black!) ---
  const slateMat = makeBasaltRockMat(bank, style, isReal ? '#594c65' : '#61536e', 8101, {
    roughness: isReal ? 0.89 : 0.93,
    metalness: 0.08,
    normalScale: isReal ? 0.58 : 0.34,
    seamColor: 'rgba(116, 86, 146, 0.24)',
    name: 'slate_pedestal',
  });
  const slateRimMat = makeBasaltRockMat(bank, style, isReal ? '#675875' : '#70607f', 8109, {
    roughness: isReal ? 0.84 : 0.88,
    metalness: 0.1,
    normalScale: isReal ? 0.48 : 0.3,
    name: 'slate_pedestal_rim',
  });
  const obsidianMat = makeBasaltRockMat(bank, style, isReal ? '#6e717f' : '#727685', 8203, {
    roughness: isReal ? 0.86 : 0.9,
    metalness: 0.06,
    normalScale: isReal ? 0.36 : 0.28,
    seamColor: 'rgba(30, 28, 38, 0.5)',
    name: 'obsidian_shell',
  });
  const obsidianRimMat = makeBasaltRockMat(bank, style, isReal ? '#7c788d' : '#807c92', 8219, {
    roughness: isReal ? 0.84 : 0.88,
    metalness: 0.08,
    normalScale: isReal ? 0.48 : 0.28,
    seamColor: 'rgba(130, 86, 210, 0.28)',
    name: 'obsidian_rim',
  });
  const obsidianInnerMat = bank.ownMat(
    new THREE.MeshStandardMaterial({
      name: 'obsidian_inner_cavity',
      color: new THREE.Color(isReal ? '#4d3670' : '#573c7f'),
      emissive: new THREE.Color('#5a22ad'),
      emissiveIntensity: isReal ? 0.48 : 0.54,
      roughness: 0.88,
      metalness: 0.06,
      flatShading: true,
    }),
  );

  const ironMat = makeCastIronMat(bank, style, isReal ? '#565c69' : '#606778', {
    roughness: isReal ? 0.54 : 0.5,
    metalness: isReal ? 0.68 : 0.42,
    name: 'gunmetal_iron',
  });
  ironMat.normalScale.set(0.24, 0.24);
  const collarSocketMat = makeCastIronMat(bank, style, '#383c44', {
    roughness: 0.78,
    metalness: 0.35,
    name: 'collar_socket_dark',
  });
  collarSocketMat.normalScale.set(0.2, 0.2);
  const brassMat = makeMachinedBrassMat(bank, style, isReal ? '#c29758' : '#cfa45e', {
    roughness: isReal ? 0.44 : 0.36,
    metalness: isReal ? 0.78 : 0.54,
    name: 'antique_brass',
  });
  brassMat.normalScale.set(0.18, 0.18);
  const brassRivetMat = makeMachinedBrassMat(bank, style, isReal ? '#dcb470' : '#e4bc76', {
    roughness: isReal ? 0.36 : 0.32,
    metalness: isReal ? 0.8 : 0.56,
    name: 'brass_rivet',
  });
  brassRivetMat.normalScale.set(0.16, 0.16);

  const crystalPbr = isReal ? getCrystalFacetPBR() : null;
  const crystalMat = bank.ownMat(
    new THREE.MeshStandardMaterial({
      name: 'amethyst_crystal',
      color: new THREE.Color('#ffffff'),
      vertexColors: true,
      ...(crystalPbr
        ? {
            normalMap: crystalPbr.normalMap,
            normalScale: new THREE.Vector2(0.2, 0.2),
            roughnessMap: crystalPbr.roughnessMap,
          }
        : {}),
      emissive: new THREE.Color(isReal ? '#7a2fe6' : '#8a3cf5'),
      emissiveIntensity: isReal ? 0.52 : 0.58,
      roughness: isReal ? 0.24 : 0.2,
      metalness: isReal ? 0.22 : 0.12,
      flatShading: true,
    }),
  );

  const shardMat = bank.ownMat(
    new THREE.MeshStandardMaterial({
      name: 'amethyst_shard',
      color: new THREE.Color('#ffffff'),
      vertexColors: true,
      ...(crystalPbr
        ? {
            normalMap: crystalPbr.normalMap,
            normalScale: new THREE.Vector2(0.18, 0.18),
            roughnessMap: crystalPbr.roughnessMap,
          }
        : {}),
      emissive: new THREE.Color('#a456ff'),
      emissiveIntensity: isReal ? 0.78 : 0.84,
      roughness: isReal ? 0.22 : 0.18,
      metalness: isReal ? 0.2 : 0.12,
      flatShading: true,
    }),
  );

  const glowCoreMat = makeGlowingSeamMat(
    bank,
    style,
    '#b878f8',
    '#8b2fee',
    isReal ? 0.74 : 0.72,
    'cavity_glow_core',
  );
  const crackGlowMat = makeGlowingSeamMat(
    bank,
    style,
    '#a662ff',
    '#7c28e0',
    0.58,
    'front_crack_glow',
  );

  // --- 1. Stepped Octagonal Volcanic Slate Pedestal (y = 0 .. 0.217m) with triplanar UVs ---
  const octRot = Math.PI / 8;
  const makeOctStep = (rTop: number, rBot: number, h: number) =>
    bank.ownGeo(applyTriplanarUVs(makeFacetedGeo(new THREE.CylinderGeometry(rTop, rBot, h, 8)), 1.05));

  addPart(base, makeOctStep(0.79, 0.84, 0.086), slateMat, 0, 0.043, 0, 0, octRot, 0, 'pedestal_step1');
  addPart(base, makeOctStep(0.74, 0.79, 0.032), slateRimMat, 0, 0.102, 0, 0, octRot, 0, 'pedestal_step1_bevel');
  addPart(base, makeOctStep(0.635, 0.678, 0.074), slateMat, 0, 0.153, 0, 0, octRot, 0, 'pedestal_step2');
  addPart(base, makeOctStep(0.578, 0.635, 0.028), slateRimMat, 0, 0.203, 0, 0, octRot, 0, 'pedestal_step2_bevel');

  // --- 2. Riveted Gunmetal Containment Collar Ring (snug 16-seg open sides + dark socket rim!) ---
  const collarLowGeo = bank.ownGeo(new THREE.CylinderGeometry(0.478, 0.498, 0.032, 16, 1, true));
  const collarMidGeo = bank.ownGeo(new THREE.CylinderGeometry(0.456, 0.464, 0.082, 16, 1, true));
  const collarTopGeo = bank.ownGeo(new THREE.CylinderGeometry(0.468, 0.476, 0.028, 16, 1, false));
  addPart(base, collarLowGeo, ironMat, 0, 0.231, 0, 0, 0, 0, 'collar_lower_lip');
  addPart(base, collarMidGeo, ironMat, 0, 0.285, 0, 0, 0, 0, 'collar_drum');
  addPart(base, collarTopGeo, collarSocketMat, 0, 0.334, 0, 0, 0, 0, 'collar_upper_lip');

  // Shared geometry merge buckets for lean draw calls & clean triplanar UVs
  const brassGeos: THREE.BufferGeometry[] = [];
  const brassRivetGeos: THREE.BufferGeometry[] = [];
  const ironGeos: THREE.BufferGeometry[] = [];
  const rivetProto = makeRivetStudProto(0.017, 0.018);
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);

  // 16 collar rivets (centered on flat faces of 16-sided drum)
  for (let i = 0; i < 16; i++) {
    const a = Math.PI / 16 + (i / 16) * Math.PI * 2;
    const nrm = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const p = new THREE.Vector3(Math.cos(a) * 0.456, 0.285, Math.sin(a) * 0.456);
    const q = new THREE.Quaternion().setFromUnitVectors(up, nrm);
    pushTransformedGeo(brassRivetGeos, rivetProto, new THREE.Matrix4().compose(p, q, one));
  }

  // --- 3. 4 Cardinal Bolted Machined-Brass Clamp Shoes (+X, +Z, -X, -Z) ---
  const shoeFootProto = new THREE.BoxGeometry(0.118, 0.034, 0.126);
  const shoeRiseProto = new THREE.BoxGeometry(0.098, 0.155, 0.068);
  const shoeJawProto = new THREE.BoxGeometry(0.104, 0.088, 0.084);
  const boltProto = makeRivetStudProto(0.015, 0.016);

  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2;
    const gMat = new THREE.Matrix4().makeRotationY(ang);
    const mFoot = gMat.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.233, 0.515));
    const mRise = gMat
      .clone()
      .multiply(new THREE.Matrix4().makeTranslation(0, 0.308, 0.48))
      .multiply(new THREE.Matrix4().makeRotationX(-0.08));
    const mJaw = gMat
      .clone()
      .multiply(new THREE.Matrix4().makeTranslation(0, 0.392, 0.456))
      .multiply(new THREE.Matrix4().makeRotationX(-0.34));
    pushTransformedGeo(brassGeos, shoeFootProto, mFoot);
    pushTransformedGeo(brassGeos, shoeRiseProto, mRise);
    pushTransformedGeo(brassGeos, shoeJawProto, mJaw);

    for (const bx of [-0.032, 0.032]) {
      const mBolt = gMat.clone().multiply(new THREE.Matrix4().makeTranslation(bx, 0.252, 0.548));
      pushTransformedGeo(ironGeos, boltProto, mBolt);
    }
    const mTopBolt = gMat
      .clone()
      .multiply(new THREE.Matrix4().makeTranslation(0, 0.396, 0.494))
      .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 - 0.34));
    pushTransformedGeo(ironGeos, boltProto, mTopBolt);
  }
  shoeFootProto.dispose();
  shoeRiseProto.dispose();
  shoeJawProto.dispose();
  boltProto.dispose();

  // --- 4. Continuous Hollow Thick-Walled Cracked Obsidian Geode Shell ---
  const { outerGeo, rimGeo, innerGeo } = buildHollowGeodeShellGeos();
  bank.ownGeo(outerGeo);
  bank.ownGeo(rimGeo);
  bank.ownGeo(innerGeo);
  addPart(base, outerGeo, obsidianMat, 0, 0, 0, 0, 0, 0, 'geode_outer_shell');
  addPart(base, rimGeo, obsidianRimMat, 0, 0, 0, 0, 0, 0, 'geode_fracture_rim');
  addPart(base, innerGeo, obsidianInnerMat, 0, 0, 0, 0, 0, 0, 'geode_inner_cavity');

  // Subtle recessed hairline violet crack tucked flush inside the lower front fracture seam
  const crackDir = sphereDir(Math.PI / 2, -0.29 * Math.PI);
  const crackPos = shellPoint(crackDir, -0.015);
  const fissureGeo = bank.ownGeo(new THREE.BoxGeometry(0.012, 0.105, 0.024));
  const fissure = addPart(base, fissureGeo, crackGlowMat, crackPos.x, crackPos.y, crackPos.z, -0.45, 0, 0, 'front_crack_seam');
  fissure.userData.pulseBase = 0.58;
  fissure.userData.pulseAmp = 0.22;
  parts.animPulses.push(fissure);

  // --- 5. Riveted Machined-Brass Containment Straps (ALL strictly level & clamped to rock rim!) ---
  const eqLat = 0.06;
  // Find clean horizontal azimuth span where `shellRimLat(phi) >= eqLat + 0.035`
  let eqPhiStart = 0.5 * Math.PI;
  for (let s = 0; s <= 40; s++) {
    const phi = 0.5 * Math.PI + (s / 40) * Math.PI;
    if (shellRimLat(phi) >= eqLat + 0.035) {
      eqPhiStart = phi;
      break;
    }
  }
  const eqPhiEnd = 3 * Math.PI - eqPhiStart; // symmetric across rear (-Z)
  const eqDirs: THREE.Vector3[] = [];
  const eqSegs = 16;
  for (let i = 0; i <= eqSegs; i++) {
    const phi = eqPhiStart + (i / eqSegs) * (eqPhiEnd - eqPhiStart);
    eqDirs.push(sphereDir(phi, eqLat));
  }
  buildCurvedBrassStrapInto(
    brassGeos,
    brassRivetGeos,
    rivetProto,
    eqDirs,
    0.072,
    0.032,
    -0.006,
    [1, 3, 5, 7, 9, 11, 13, 15],
    true,
    true,
  );

  // Rear vertical brass spine strap (-Z, phi = 1.5*PI) from rear clamp shoe straight up to crown rim
  const rearPhi = 1.5 * Math.PI;
  const rearMaxLat = shellRimLat(rearPhi) - 0.015;
  const rearDirs: THREE.Vector3[] = [];
  const rearSegs = 10;
  for (let i = 0; i <= rearSegs; i++) {
    const lat = -0.34 * Math.PI + (i / rearSegs) * (rearMaxLat + 0.34 * Math.PI);
    rearDirs.push(sphereDir(rearPhi, lat));
  }
  buildCurvedBrassStrapInto(
    brassGeos,
    brassRivetGeos,
    rivetProto,
    rearDirs,
    0.072,
    0.032,
    -0.006,
    [1, 3, 6, 8, 9],
    false,
    true,
  );

  // Left (-X, phi=PI) & Right (+X, phi=0) vertical straps from clamp shoes up to side rim edge
  for (const sidePhi of [0, Math.PI]) {
    const sideMaxLat = shellRimLat(sidePhi) - 0.018;
    const sDirs: THREE.Vector3[] = [];
    const sSegs = 8;
    for (let i = 0; i <= sSegs; i++) {
      const lat = -0.34 * Math.PI + (i / sSegs) * (sideMaxLat + 0.34 * Math.PI);
      sDirs.push(sphereDir(sidePhi, lat));
    }
    buildCurvedBrassStrapInto(
      brassGeos,
      brassRivetGeos,
      rivetProto,
      sDirs,
      0.068,
      0.030,
      -0.006,
      [1, 2, 6, 7],
      false,
      true,
    );
  }

  // Diagonal upper cheek brace straps arching cleanly from side iron clasps up along the rock to the opening rim!
  for (const side of [-1, 1]) {
    const phiA = side > 0 ? 0.0 : Math.PI;
    const phiB = side > 0 ? 0.23 * Math.PI : 0.77 * Math.PI;
    const cheekDirs: THREE.Vector3[] = [];
    const cSegs = 6;
    for (let i = 0; i <= cSegs; i++) {
      const t = i / cSegs;
      const phi = phiA + (phiB - phiA) * t;
      const maxLat = shellRimLat(phi) - 0.022;
      const targetLat = eqLat + (0.20 * Math.PI - eqLat) * t;
      cheekDirs.push(sphereDir(phi, Math.min(targetLat, maxLat)));
    }
    buildCurvedBrassStrapInto(
      brassGeos,
      brassRivetGeos,
      rivetProto,
      cheekDirs,
      0.062,
      0.030,
      -0.005,
      [2, 4],
      false,
      true,
    );
  }

  // 3 Heavy Square Cast-Iron Junction Clasps at Rear (-Z), Right (+X), and Left (-X)
  const claspOuterProto = new THREE.BoxGeometry(0.142, 0.142, 0.056);
  const claspInnerProto = new THREE.BoxGeometry(0.086, 0.086, 0.068);
  const claspBoltProto = makeRivetStudProto(0.015, 0.016);
  for (const cPhi of [1.5 * Math.PI, 0, Math.PI]) {
    const d = sphereDir(cPhi, eqLat);
    const p = shellPoint(d, 0.016);
    const right = new THREE.Vector3().crossVectors(up, d).normalize();
    const localUp = new THREE.Vector3().crossVectors(d, right).normalize();
    const basis = new THREE.Matrix4().makeBasis(right, localUp, d).setPosition(p);

    pushTransformedGeo(ironGeos, claspOuterProto, basis.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.012)));
    pushTransformedGeo(brassGeos, claspInnerProto, basis.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.018)));
    for (const [cx, cy] of [
      [-0.047, -0.047],
      [0.047, -0.047],
      [0.047, 0.047],
      [-0.047, 0.047],
    ] as const) {
      const mb = basis
        .clone()
        .multiply(new THREE.Matrix4().makeTranslation(cx, cy, 0.038))
        .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
      pushTransformedGeo(ironGeos, claspBoltProto, mb);
    }
  }
  claspOuterProto.dispose();
  claspInnerProto.dispose();
  claspBoltProto.dispose();
  rivetProto.dispose();

  // Merge all brass & iron hardware into 3 ultra-lean draw calls with clean triplanar UVs!
  addPart(base, bank.ownGeo(mergeSimpleGeos(brassGeos, 0.85)), brassMat, 0, 0, 0, 0, 0, 0, 'brass_straps_and_clamps');
  addPart(base, bank.ownGeo(mergeSimpleGeos(brassRivetGeos, 1.0)), brassRivetMat, 0, 0, 0, 0, 0, 0, 'brass_rivets');
  addPart(base, bank.ownGeo(mergeSimpleGeos(ironGeos, 0.85)), ironMat, 0, 0, 0, 0, 0, 0, 'iron_clasps_and_bolts');

  // --- 6. Hero Core: Luminous Inner Cavity Glow Bed + 9 Amethyst Crystal Spires ---
  const glowBedGeo = bank.ownGeo(makeFracturedRockSlabGeo(0.24, 0.28, 0.13, 8, 0.18, 9012));
  const glowBed = addPart(core, glowBedGeo, glowCoreMat, 0, 0.43, 0.04, 0.14, 0.2, 0, 'cavity_glow_bed');
  glowBed.userData.pulseBase = isReal ? 0.74 : 0.72;
  glowBed.userData.pulseAmp = 0.2;
  parts.animPulses.push(glowBed);

  const cBase = isReal ? '#4718a6' : '#5820c2';
  const cMid = isReal ? '#9654f2' : '#ac6eff';
  const cTip = isReal ? '#e8d0ff' : '#f1e2ff';

  const spireSpecs: Array<{
    r: number;
    h: number;
    sides: number;
    tip: number;
    seed: number;
    x: number;
    y: number;
    z: number;
    rx: number;
    ry: number;
    rz: number;
    taper?: number;
  }> = [
    { r: 0.136, h: 0.90, sides: 6, tip: 0.28, seed: 101, x: 0.0, y: 0.50, z: -0.02, rx: -0.02, ry: 0.28, rz: 0.0, taper: 0.88 },
    { r: 0.098, h: 0.70, sides: 6, tip: 0.30, seed: 102, x: 0.165, y: 0.49, z: 0.07, rx: 0.15, ry: -0.4, rz: -0.22, taper: 0.85 },
    { r: 0.092, h: 0.65, sides: 6, tip: 0.30, seed: 103, x: -0.17, y: 0.48, z: 0.06, rx: 0.12, ry: 0.35, rz: 0.25, taper: 0.84 },
    { r: 0.084, h: 0.58, sides: 5, tip: 0.32, seed: 104, x: 0.18, y: 0.52, z: -0.105, rx: -0.09, ry: 0.5, rz: -0.18, taper: 0.82 },
    { r: 0.080, h: 0.55, sides: 5, tip: 0.32, seed: 105, x: -0.165, y: 0.52, z: -0.11, rx: -0.1, ry: -0.3, rz: 0.20, taper: 0.82 },
    { r: 0.070, h: 0.45, sides: 6, tip: 0.34, seed: 106, x: -0.095, y: 0.46, z: 0.185, rx: 0.26, ry: 0.15, rz: 0.15, taper: 0.80 },
    { r: 0.074, h: 0.47, sides: 6, tip: 0.33, seed: 107, x: 0.095, y: 0.46, z: 0.18, rx: 0.28, ry: -0.2, rz: -0.16, taper: 0.80 },
    { r: 0.058, h: 0.36, sides: 5, tip: 0.35, seed: 108, x: -0.005, y: 0.44, z: 0.23, rx: 0.42, ry: 0.4, rz: 0.03, taper: 0.78 },
    { r: 0.052, h: 0.34, sides: 5, tip: 0.34, seed: 109, x: 0.215, y: 0.47, z: 0.165, rx: 0.30, ry: -0.5, rz: -0.36, taper: 0.78 },
  ];

  for (let i = 0; i < spireSpecs.length; i++) {
    const s = spireSpecs[i]!;
    const geo = bank.ownGeo(makeCrystalSpireGeo(s.r, s.h, s.sides, s.tip, s.seed, s.taper ?? 0.84));
    applyAmethystGradient(geo, cBase, cMid, cTip, 0, s.h);
    const mesh = addPart(core, geo, crystalMat, s.x, s.y, s.z, s.rx, s.ry, s.rz, `crystal_spire_${i}`);
    if (i === 0) {
      mesh.userData.pulseBase = isReal ? 0.52 : 0.58;
      mesh.userData.pulseAmp = 0.14;
      parts.animPulses.push(mesh);
    }
  }

  // --- 7. Orbiting Ring of EXACTLY 3 Floating Amethyst Crystal Shards ---
  const orbiterGroup = new THREE.Group();
  orbiterGroup.name = 'voidgeode_orbiters';
  orbiterGroup.userData.spin = -1.45;
  core.add(orbiterGroup);
  parts.animSpinners.push(orbiterGroup);

  const shardGeo = bank.ownGeo(makeBipyramidGeo(0.065, 0.053, 0.132, 0.112, 5));
  applyAmethystGradient(shardGeo, isReal ? '#5820bf' : '#6b2fd6', '#b87eff', '#f4e6ff', -0.112, 0.132);

  // Even 120° azimuths positioned so all 3 read clearly in hero 3/4 (+45°) and front (+Z) views
  const shardConfigs = [
    { angleDeg: -50, radius: 0.72, y: 1.03, tiltZ: -0.22, tiltX: 0.08, bobFreq: 2.3 },
    { angleDeg: 70, radius: 0.70, y: 1.24, tiltZ: 0.20, tiltX: -0.08, bobFreq: 2.0 },
    { angleDeg: 190, radius: 0.72, y: 1.11, tiltZ: -0.18, tiltX: 0.10, bobFreq: 2.6 },
  ];

  for (let i = 0; i < shardConfigs.length; i++) {
    const sc = shardConfigs[i]!;
    const a = (sc.angleDeg * Math.PI) / 180;
    const pivot = new THREE.Group();
    pivot.name = `orbiter_shard_pivot_${i}`;
    pivot.position.set(Math.cos(a) * sc.radius, sc.y, Math.sin(a) * sc.radius);
    pivot.rotation.y = -a;
    pivot.userData.baseY = sc.y;
    pivot.userData.bobAmp = 0.045;
    pivot.userData.bobFreq = sc.bobFreq;

    const shard = addPart(pivot, shardGeo, shardMat, 0, 0, 0, sc.tiltX, 0.35 * i, sc.tiltZ, `orbiter_shard_${i}`);
    shard.castShadow = true;
    shard.receiveShadow = false;

    orbiterGroup.add(pivot);
    parts.animBobbers.push(pivot);
  }

  seatRigBaseOnGround(root, 0);

  let currentDepletion = 1;
  const setDepletion = (frac: number) => {
    currentDepletion = Math.max(0, Math.min(1, Number.isFinite(frac) ? frac : 1));
    applyResourceDepletion(parts, currentDepletion);
  };

  const setPose = (pose: string) => {
    if (pose === 'depleted') {
      setDepletion(0.28);
      root.rotation.set(0, 0, 0);
    } else if (pose === 'damaged') {
      setDepletion(0.65);
      root.rotation.set(0.03, 0, -0.025);
    } else {
      setDepletion(1);
      root.rotation.set(0, 0, 0);
    }
  };

  const update = (timeSec: number) => {
    stepResourceParts(parts, timeSec, isReal ? 0.52 : 0.58);
    if (currentDepletion < 0.999) {
      for (const m of parts.animPulses) {
        if (m.material instanceof THREE.MeshStandardMaterial) {
          m.material.emissiveIntensity *= 0.3 + 0.7 * currentDepletion;
        }
      }
    }
  };

  return {
    id: 'voidgeode_b',
    style,
    root,
    parts,
    update,
    setDepletion,
    setPose,
    dispose: () => bank.disposeAll(),
  };
}

export default buildVoidgeodeB;
