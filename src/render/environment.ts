/**
 * Living orbital shard environments for Shattered Frontier:
 * - Procedural sky dome + distant shattered megastructure ring arcs & floating shards
 * - Bespoke multi-part biome hero landmarks with per-instance distance LOD (`lod0` / `lod1`)
 * - Animated biome surface floors (water lagoon, molten magma caldera, frozen glacier ice)
 * - Close-range "human-scale" micro-scatter pool blooming around the camera at Trench/close zoom
 * - Biome-specific weather motion (snow, embers, mist, wisps, dust)
 *
 * Original procedural geometry & textures only.
 */
import * as THREE from 'three';
import { getIndustrialHullPBR } from './pbr-surfaces.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  BIOME_THEMES,
  type BiomeSurfaceFloorKind,
  type MapId,
} from '../sim/defs.ts';
import type { Simulation } from '../sim/sim.ts';
import {
  attachMicroDetail,
  getBiomeMesoMaps,
  getBiomeSkyTexture,
  getSurfaceFloorMaps,
} from './detail-maps.ts';

const SCATTER_CAP = 144;
const SCATTER_CELL = 1.3;
const SCATTER_HALF_GRID = 6; // 12x12 = 144 max nearby cells around focus
const WEATHER_COUNT = 64;
const DISTANT_SHARD_COUNT = 14;
const RING_DEBRIS_COUNT = 36;
const CLOUD_COUNT = 28;
const CRUISER_COUNT = 6;
const SKY_FLAK_COUNT = 16;
const ORBITAL_STREAK_CAP = 6;
const GLIDER_COUNT = 10;
const TETHER_BEAD_COUNT = 6;
const SKIRT_COUNT = 64;
const STEP_PUFF_CAP = 48;

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _mat = new THREE.Matrix4();
const _euler = new THREE.Euler();
const _up = new THREE.Vector3(0, 1, 0);
const _fwd = new THREE.Vector3(0, 0, 1);
const _dirVec = new THREE.Vector3();
const _goldColor = new THREE.Color('#ffe066');
const _slateColor = new THREE.Color('#66758c');
const _lightningColor = new THREE.Color('#ffcb8a');

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = parts.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      const count = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    return g;
  });
  const merged = mergeGeometries(clean, false);
  for (const g of clean) g.dispose();
  if (!merged) throw new Error('Failed to merge biome landmark geometry');
  merged.computeBoundingSphere();
  return merged;
}

/** Pure hysteresis LOD resolver shared by environment landmarks, battlefield objects, and unit tests. */
export function resolveLodNear(
  distSq: number,
  wasNear: boolean,
  nearDist: number,
  farDist: number,
): boolean {
  const limit = wasNear ? farDist : nearDist;
  return distSq <= limit * limit;
}

/**
 * Focus-weighted squared distance for LOD selection.
 * On desktop, elevated zoomed-in cameras stay far from ground entities along Y/back-offset,
 * so taking min(distToCam, distToFocus * 1.15) ensures zoomed subjects always reach LOD0.
 * Quest VR keeps strict camera-eye distance to protect headset frame times.
 */
export function lodMetricSq(
  x: number,
  y: number,
  z: number,
  camPos: { x: number; y: number; z: number },
  focusPos: { x: number; z: number },
  isVr: boolean,
): number {
  const dx = x - camPos.x;
  const dy = y - camPos.y;
  const dz = z - camPos.z;
  const dCamSq = dx * dx + dy * dy + dz * dz;
  if (isVr) return dCamSq;
  const fx = x - focusPos.x;
  const fz = z - focusPos.z;
  const dFocusSq = (fx * fx + fz * fz) * 1.15;
  return Math.min(dCamSq, dFocusSq);
}

/**
 * Pure geometry factory for each shard's hero landmark pair (`lod0` detailed + `lod1` silhouette)
 * plus optional glowing `accent` geometry. Safe to call in Node unit tests.
 */
export function buildBiomeLandmarkPair(mapId: MapId): {
  lod0: THREE.BufferGeometry;
  lod1: THREE.BufferGeometry;
  accent: THREE.BufferGeometry;
} {
  if (mapId === 'twin-spires') {
    // Illuminated Aegis Monolith: fluted obsidian obelisk + floating collar + glowing energy spine
    const base0 = new THREE.BoxGeometry(0.92, 0.28, 0.92);
    base0.translate(0, 0.14, 0);
    const shaft0 = new THREE.CylinderGeometry(0.16, 0.44, 2.55, 6);
    shaft0.translate(0, 1.48, 0);
    const finA = new THREE.BoxGeometry(0.14, 1.85, 0.72);
    finA.translate(0, 1.15, 0);
    const finB = new THREE.BoxGeometry(0.72, 1.85, 0.14);
    finB.translate(0, 1.15, 0);
    const collar = new THREE.TorusGeometry(0.46, 0.055, 5, 8);
    collar.rotateX(Math.PI / 2);
    collar.translate(0, 2.15, 0);

    const shaft1 = new THREE.CylinderGeometry(0.16, 0.44, 2.65, 5);
    shaft1.translate(0, 1.32, 0);

    const spine = new THREE.OctahedronGeometry(0.2, 0);
    spine.scale(0.55, 2.2, 0.55);
    spine.translate(0, 2.95, 0);
    const band = new THREE.TorusGeometry(0.32, 0.032, 4, 8);
    band.rotateX(Math.PI / 2);
    band.translate(0, 1.42, 0);
    return {
      lod0: mergeParts([base0, shaft0, finA, finB, collar]),
      lod1: mergeParts([shaft1]),
      accent: mergeParts([spine, band]),
    };
  }

  if (mapId === 'sun-basin') {
    // Volcanic Fumarole Chimney: stepped cracked basalt cone + jagged caldera rim + molten throat
    const plinth = new THREE.CylinderGeometry(0.58, 0.82, 0.34, 7);
    plinth.translate(0, 0.17, 0);
    const chimney = new THREE.CylinderGeometry(0.34, 0.58, 0.92, 7);
    chimney.translate(0, 0.74, 0);
    const teeth: THREE.BufferGeometry[] = [plinth, chimney];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.3;
      const tooth = new THREE.ConeGeometry(0.16, 0.42, 4);
      tooth.rotateZ(Math.sin(a) * 0.25);
      tooth.rotateX(-Math.cos(a) * 0.25);
      tooth.translate(Math.cos(a) * 0.32, 1.24, Math.sin(a) * 0.32);
      teeth.push(tooth);
    }
    const lowCone = new THREE.CylinderGeometry(0.34, 0.78, 1.15, 6);
    lowCone.translate(0, 0.58, 0);
    const throat = new THREE.CylinderGeometry(0.24, 0.18, 0.16, 7);
    throat.translate(0, 1.18, 0);
    const seam = new THREE.BoxGeometry(0.76, 0.52, 0.08);
    seam.rotateY(0.7);
    seam.translate(0, 0.48, 0);
    return {
      lod0: mergeParts(teeth),
      lod1: mergeParts([lowCone]),
      accent: mergeParts([throat, seam]),
    };
  }

  if (mapId === 'frost-rift') {
    // Faceted Glacier Crystal Spire: twin angled ice columns + crystalline crown shards
    const main = new THREE.ConeGeometry(0.38, 2.35, 5);
    main.rotateZ(0.14);
    main.translate(-0.08, 1.14, 0);
    const side = new THREE.ConeGeometry(0.24, 1.55, 5);
    side.rotateZ(-0.34);
    side.rotateY(0.6);
    side.translate(0.34, 0.68, 0.12);
    const plinth = new THREE.DodecahedronGeometry(0.46, 0);
    plinth.scale(1.15, 0.55, 1.0);
    plinth.translate(0.05, 0.22, 0);

    const low = new THREE.ConeGeometry(0.42, 2.25, 5);
    low.translate(0, 1.12, 0);

    const crown = new THREE.OctahedronGeometry(0.18, 0);
    crown.scale(0.6, 1.9, 0.6);
    crown.translate(-0.18, 2.15, 0);
    const shard = new THREE.OctahedronGeometry(0.12, 0);
    shard.scale(0.65, 1.45, 0.65);
    shard.rotateZ(-0.42);
    shard.translate(0.48, 1.28, 0.14);
    return {
      lod0: mergeParts([plinth, main, side]),
      lod1: mergeParts([low]),
      accent: mergeParts([crown, shard]),
    };
  }

  if (mapId === 'mirror-atoll') {
    // Sunken Ring-Ruin Pillar: weathered limestone column + broken arch lintel + rune band
    const base = new THREE.CylinderGeometry(0.48, 0.62, 0.36, 7);
    base.translate(0, 0.18, 0);
    const colA = new THREE.CylinderGeometry(0.26, 0.34, 1.55, 7);
    colA.translate(-0.16, 1.04, 0);
    const colB = new THREE.CylinderGeometry(0.18, 0.22, 0.92, 6);
    colB.translate(0.36, 0.66, 0.12);
    const lintel = new THREE.BoxGeometry(0.92, 0.2, 0.38);
    lintel.rotateZ(-0.18);
    lintel.translate(0.08, 1.82, 0);

    const lowCol = new THREE.CylinderGeometry(0.32, 0.56, 1.65, 6);
    lowCol.translate(0, 0.82, 0);

    const rune = new THREE.TorusGeometry(0.31, 0.036, 4, 10);
    rune.rotateX(Math.PI / 2);
    rune.translate(-0.16, 1.22, 0);
    const pearl = new THREE.OctahedronGeometry(0.13, 0);
    pearl.translate(0.36, 1.26, 0.12);
    return {
      lod0: mergeParts([base, colA, colB, lintel]),
      lod1: mergeParts([lowCol]),
      accent: mergeParts([rune, pearl]),
    };
  }

  if (mapId === 'stepped-quarry') {
    // Monumental Quarry Monolith & Cantilevered Brass Survey Boom
    const step1 = new THREE.BoxGeometry(0.96, 0.36, 0.96);
    step1.translate(0, 0.18, 0);
    const step2 = new THREE.BoxGeometry(0.68, 0.85, 0.68);
    step2.translate(0, 0.78, 0);
    const mast = new THREE.BoxGeometry(0.2, 1.25, 0.2);
    mast.translate(0, 1.75, 0);
    const boom = new THREE.BoxGeometry(1.18, 0.12, 0.16);
    boom.rotateZ(0.2);
    boom.translate(0.28, 2.24, 0);
    const weight = new THREE.BoxGeometry(0.24, 0.24, 0.24);
    weight.translate(-0.28, 2.1, 0);

    const lowBlock = new THREE.BoxGeometry(0.86, 1.9, 0.86);
    lowBlock.translate(0, 0.95, 0);

    const lamp = new THREE.OctahedronGeometry(0.13, 0);
    lamp.translate(0.84, 2.34, 0);
    const strip = new THREE.BoxGeometry(0.72, 0.08, 0.72);
    strip.translate(0, 1.22, 0);
    return {
      lod0: mergeParts([step1, step2, mast, boom, weight]),
      lod1: mergeParts([lowBlock]),
      accent: mergeParts([lamp, strip]),
    };
  }

  // 'shattered-mesa' / 'sandbox-mesa': Tilted Megastructure Girder Rib embedded in sandstone
  const rock = new THREE.DodecahedronGeometry(0.55, 0);
  rock.scale(1.15, 0.65, 1.0);
  rock.translate(0, 0.28, 0);
  const legA = new THREE.BoxGeometry(0.16, 1.95, 0.22);
  legA.rotateZ(0.24);
  legA.translate(-0.22, 1.08, 0);
  const legB = new THREE.BoxGeometry(0.16, 1.7, 0.22);
  legB.rotateZ(0.24);
  legB.translate(0.22, 0.96, 0);
  const braceA = new THREE.BoxGeometry(0.58, 0.09, 0.14);
  braceA.rotateZ(-0.42);
  braceA.translate(0, 0.9, 0);
  const braceB = new THREE.BoxGeometry(0.58, 0.09, 0.14);
  braceB.rotateZ(0.55);
  braceB.translate(-0.08, 1.48, 0);

  const lowGirder = new THREE.BoxGeometry(0.58, 1.8, 0.34);
  lowGirder.rotateZ(0.24);
  lowGirder.translate(0, 0.9, 0);

  const beacon = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  beacon.translate(-0.44, 2.02, 0);
  const strip = new THREE.BoxGeometry(0.12, 0.72, 0.24);
  strip.rotateZ(0.24);
  strip.translate(0.1, 1.38, 0);
  return {
    lod0: mergeParts([rock, legA, legB, braceA, braceB]),
    lod1: mergeParts([lowGirder]),
    accent: mergeParts([beacon, strip]),
  };
}

function buildScatterGeo(mapId: MapId): THREE.BufferGeometry {
  if (mapId === 'frost-rift') {
    const a = new THREE.OctahedronGeometry(0.085, 0);
    a.scale(0.75, 1.5, 0.65);
    a.rotateZ(0.18);
    a.translate(-0.06, 0.065, 0);
    const b = new THREE.DodecahedronGeometry(0.065, 0);
    b.scale(1.2, 0.45, 0.95);
    b.translate(0.1, 0.025, 0.05);
    return mergeParts([a, b]);
  }
  if (mapId === 'twin-spires') {
    const a = new THREE.ConeGeometry(0.055, 0.22, 4);
    a.rotateZ(-0.14);
    a.translate(-0.05, 0.1, 0);
    const b = new THREE.BoxGeometry(0.11, 0.07, 0.09);
    b.rotateY(0.5);
    b.translate(0.09, 0.035, 0.04);
    return mergeParts([a, b]);
  }
  if (mapId === 'stepped-quarry') {
    const a = new THREE.BoxGeometry(0.15, 0.085, 0.11);
    a.translate(-0.03, 0.042, 0);
    const b = new THREE.CylinderGeometry(0.022, 0.026, 0.18, 5);
    b.translate(0.12, 0.09, 0.04);
    return mergeParts([a, b]);
  }
  if (mapId === 'sun-basin') {
    const a = new THREE.DodecahedronGeometry(0.095, 0);
    a.scale(1.15, 0.55, 0.9);
    a.translate(-0.04, 0.04, 0);
    const b = new THREE.ConeGeometry(0.055, 0.12, 5);
    b.rotateZ(0.35);
    b.translate(0.1, 0.045, 0.05);
    return mergeParts([a, b]);
  }
  if (mapId === 'mirror-atoll') {
    const a = new THREE.DodecahedronGeometry(0.085, 0);
    a.scale(1.3, 0.38, 1.0);
    a.translate(-0.05, 0.025, 0);
    const b = new THREE.CylinderGeometry(0.018, 0.032, 0.15, 4);
    b.rotateZ(-0.32);
    b.translate(0.1, 0.065, 0.04);
    return mergeParts([a, b]);
  }
  // Fracture / Sandbox: bent orbital plate scrap + sandstone rock chip
  const a = new THREE.BoxGeometry(0.16, 0.028, 0.11);
  a.rotateZ(0.14);
  a.rotateY(0.4);
  a.translate(-0.04, 0.025, 0);
  const b = new THREE.DodecahedronGeometry(0.075, 0);
  b.scale(1.2, 0.5, 0.95);
  b.translate(0.1, 0.032, 0.05);
  return mergeParts([a, b]);
}

function buildSkirtGeo(mapId: MapId): THREE.BufferGeometry {
  if (mapId === 'frost-rift') {
    // Hanging jagged glacier icicle wall segment
    const top = new THREE.DodecahedronGeometry(1.15, 0);
    top.scale(1.25, 0.72, 0.65);
    const tooth = new THREE.ConeGeometry(0.72, 1.85, 5);
    tooth.rotateX(Math.PI);
    tooth.translate(0, -1.05, 0.1);
    return mergeParts([top, tooth]);
  }
  if (mapId === 'stepped-quarry') {
    // Fractured stepped ashlar overhang
    const a = new THREE.BoxGeometry(2.1, 0.78, 1.1);
    const b = new THREE.BoxGeometry(1.45, 0.92, 0.85);
    b.translate(0.1, -0.78, -0.1);
    return mergeParts([a, b]);
  }
  const top = new THREE.DodecahedronGeometry(1.2, 0);
  top.scale(1.25, 0.78, 0.72);
  const keel = new THREE.DodecahedronGeometry(0.88, 0);
  keel.scale(0.95, 1.1, 0.6);
  keel.translate(0.15, -0.82, -0.05);
  return mergeParts([top, keel]);
}

function buildLandmarkFxGeo(mapId: MapId): THREE.BufferGeometry {
  if (mapId === 'twin-spires' || mapId === 'mirror-atoll') {
    const g = new THREE.TorusGeometry(0.55, 0.045, 5, 14);
    g.rotateX(Math.PI / 2);
    return g;
  }
  if (mapId === 'sun-basin') {
    return new THREE.DodecahedronGeometry(0.24, 0);
  }
  return new THREE.OctahedronGeometry(0.16, 0);
}

/** Pure geometry factory for sculpted distant floating shard islands. */
export function buildNeighborShardGeometry(): THREE.BufferGeometry {
  const top = new THREE.CylinderGeometry(1.15, 1.0, 0.36, 7);
  top.translate(0, 0.18, 0);
  const root = new THREE.ConeGeometry(0.98, 1.65, 6);
  root.rotateX(Math.PI);
  root.translate(0.05, -0.82, -0.04);
  const ridge = new THREE.DodecahedronGeometry(0.55, 0);
  ridge.scale(1.25, 0.55, 0.9);
  ridge.translate(-0.28, 0.42, 0.18);
  const pylon = new THREE.CylinderGeometry(0.05, 0.11, 0.95, 5);
  pylon.translate(0.32, 0.72, -0.16);
  return mergeParts([top, root, ridge, pylon]);
}

/** Pure geometry factory for distant shard glowing beacon + underside cascade tail. */
export function buildShardTailGeometry(): THREE.BufferGeometry {
  const tip = new THREE.OctahedronGeometry(0.11, 0);
  tip.translate(0.32, 1.28, -0.16);
  const tail = new THREE.ConeGeometry(0.24, 1.85, 5);
  tail.rotateX(Math.PI);
  tail.translate(-0.18, -1.15, 0.14);
  return mergeParts([tip, tail]);
}

/** Pure geometry factory for simple low-poly atmospheric weather clouds. */
export function buildCloudGeometry(): THREE.BufferGeometry {
  const a = new THREE.IcosahedronGeometry(1.0, 0);
  a.scale(1.45, 0.42, 0.92);
  const b = new THREE.IcosahedronGeometry(0.76, 0);
  b.scale(1.25, 0.38, 0.88);
  b.translate(0.95, 0.08, 0.12);
  const c = new THREE.IcosahedronGeometry(0.68, 0);
  c.scale(1.15, 0.36, 0.84);
  c.translate(-0.92, -0.05, -0.1);
  const d = new THREE.IcosahedronGeometry(0.58, 0);
  d.scale(1.1, 0.42, 0.78);
  d.translate(0.18, 0.28, -0.12);
  return mergeParts([a, b, c, d]);
}

/** Pure geometry factory for distant orbital capital ships / haulers. */
export function buildCruiserGeometry(): THREE.BufferGeometry {
  const hull = new THREE.BoxGeometry(0.72, 0.36, 2.55);
  const prow = new THREE.ConeGeometry(0.46, 0.85, 4);
  prow.rotateX(Math.PI / 2);
  prow.rotateZ(Math.PI / 4);
  prow.scale(1.0, 0.56, 1.0);
  prow.translate(0, 0, 1.65);
  const bridge = new THREE.BoxGeometry(0.32, 0.38, 0.52);
  bridge.translate(0, 0.3, -0.45);
  const wingL = new THREE.BoxGeometry(0.92, 0.08, 0.78);
  wingL.translate(-0.72, -0.04, -0.35);
  const wingR = new THREE.BoxGeometry(0.92, 0.08, 0.78);
  wingR.translate(0.72, -0.04, -0.35);
  const engine = new THREE.BoxGeometry(0.96, 0.28, 0.36);
  engine.translate(0, 0, -1.32);
  return mergeParts([hull, prow, bridge, wingL, wingR, engine]);
}

function hashCell(ix: number, iz: number, salt: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(salt, 1442695041);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export class EnvironmentLayer {
  readonly skyDome: THREE.Mesh;
  readonly distantGroup = new THREE.Group();
  readonly propGroup = new THREE.Group();
  private readonly distantShards: THREE.InstancedMesh;
  private readonly distantShardAccents: THREE.InstancedMesh;
  private readonly distantShardMeta: { angle: number; dist: number; y: number; sx: number; sy: number; sz: number; phase: number; speed: number }[] = [];
  private readonly ringArcA: THREE.Mesh;
  private readonly ringArcB: THREE.Mesh;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly shardMat: THREE.MeshStandardMaterial;
  private readonly shardAccentMat: THREE.MeshBasicMaterial;

  // Shattered planet + tumbling debris ring
  private readonly planetGroup = new THREE.Group();
  private readonly planetBodyMat: THREE.MeshStandardMaterial;
  private readonly planetCoreMat: THREE.MeshBasicMaterial;
  private readonly planetCap: THREE.Mesh;
  private readonly ringDebris: THREE.InstancedMesh;
  private readonly ringDebrisMat: THREE.MeshStandardMaterial;
  private readonly ringDebrisMeta: { angle: number; dist: number; y: number; s: number; speed: number; spin: number }[] = [];

  // Simple low-poly atmospheric weather clouds
  private readonly cloudMesh: THREE.InstancedMesh;
  private readonly cloudMat: THREE.MeshBasicMaterial;
  private readonly cloudMeta: { angle: number; dist: number; y: number; sx: number; sy: number; sz: number; speed: number; phase: number }[] = [];
  private cloudBaseColor = new THREE.Color('#f4f2ec');

  // Biome sky signatures
  private readonly auroraGroup = new THREE.Group();
  private readonly auroraMats: THREE.MeshBasicMaterial[] = [];
  private readonly tetherGroup = new THREE.Group();
  private readonly tetherBeads: THREE.InstancedMesh;
  private readonly tetherBeadMat: THREE.MeshBasicMaterial;
  private readonly gliderMesh: THREE.InstancedMesh;
  private readonly gliderMat: THREE.MeshBasicMaterial;
  private lightningTimer = 4.2;
  private lightningFlash = 0;

  // High-altitude orbital traffic, late-game flak & orbital drop streaks
  private readonly cruiserMesh: THREE.InstancedMesh;
  private readonly cruiserGlow: THREE.InstancedMesh;
  private readonly cruiserMeta: { angle: number; dist: number; y: number; speed: number; dir: 1 | -1; owner: 0 | 1; phase: number }[] = [];
  private readonly skyFlakMesh: THREE.InstancedMesh;
  private readonly flakPool: { x: number; y: number; z: number; dx: number; dy: number; dz: number; age: number; max: number; color: THREE.Color }[] = [];
  private flakCooldown = 0.8;
  private readonly orbitalStreakMesh: THREE.InstancedMesh;
  private readonly orbitalStreaks: { x: number; y: number; z: number; age: number; max: number; color: THREE.Color }[] = [];

  // Overhead match-reactive brass astrolabe / orrery
  private readonly orreryGroup = new THREE.Group();
  private readonly orreryOuter: THREE.Mesh;
  private readonly orreryInner: THREE.Mesh;
  private readonly orreryMomentumMat: THREE.MeshBasicMaterial;
  private readonly orreryMomentum: THREE.Mesh;
  private readonly orreryPips: THREE.InstancedMesh;
  private orreryVisible = true;
  private lastOrreryMomentumKey = '';

  private propLod0: THREE.InstancedMesh | null = null;
  private propLod1: THREE.InstancedMesh | null = null;
  private propAccent: THREE.InstancedMesh | null = null;
  private landmarkFxMesh: THREE.InstancedMesh | null = null;
  private skirtMesh: THREE.InstancedMesh | null = null;
  private stepPuffMesh: THREE.InstancedMesh;
  private stepPuffs: { x: number; y: number; z: number; age: number; max: number; scale: number }[] = [];
  private lastFocusDist = 28;
  private floorMesh: THREE.Mesh | null = null;
  private floorKind: BiomeSurfaceFloorKind | null = null;
  private floorTex: THREE.CanvasTexture | null = null;
  private floorNormalTex: THREE.CanvasTexture | null = null;
  private scatterMesh: THREE.InstancedMesh | null = null;
  private weatherMesh: THREE.InstancedMesh;
  private currentBiome: MapId = 'shattered-mesa';
  private qualityTier: 0 | 1 = 1;
  private time = 0;
  private lodTimer = 1;
  private lastMapDist = 28;
  private lastScatterCount = 0;
  private lastLod0Count = 0;
  private lastLod1Count = 0;
  private propLodState: Uint8Array = new Uint8Array(0);
  private lodOverride: 'auto' | 'lod0' | 'lod1' = 'auto';
  private passthrough = false;
  private lastFocusKey = '';

  setLodOverride(mode: 'auto' | 'lod0' | 'lod1'): void {
    this.lodOverride = mode;
    this.lodTimer = 1;
  }

  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene, mapRoot: THREE.Object3D) {
    this.scene = scene;
    // 1. Orbital Sky Dome (stays in room/scene space, never fogged)
    const skyMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(96, 24, 16), skyMat);
    this.skyDome.name = 'biome-sky-dome';
    this.skyDome.renderOrder = -10;
    this.skyDome.frustumCulled = false;
    this.skyDome.raycast = () => {};
    scene.add(this.skyDome);

    // 2. Distant Shattered Megastructure Ring Arcs + 8 Floating Shard Silhouettes
    this.distantGroup.name = 'distant-megastructure';
    this.ringMat = new THREE.MeshBasicMaterial({
      color: '#6fe6dc',
      transparent: true,
      opacity: 0.24,
      fog: false,
      side: THREE.DoubleSide,
    });
    this.ringArcA = new THREE.Mesh(new THREE.TorusGeometry(23, 0.26, 6, 42, Math.PI * 0.62), this.ringMat);
    this.ringArcA.rotation.set(Math.PI * 0.44, 0.25, -0.18);
    this.ringArcA.position.set(0, 6.2, -3.5);
    this.ringArcB = new THREE.Mesh(new THREE.TorusGeometry(26, 0.18, 6, 36, Math.PI * 0.45), this.ringMat);
    this.ringArcB.rotation.set(Math.PI * 0.56, -0.9, 0.24);
    this.ringArcB.position.set(0, -1.8, -2.5);
    this.distantGroup.add(this.ringArcA, this.ringArcB);

    this.shardMat = new THREE.MeshStandardMaterial({
      color: '#5a687e',
      emissive: '#1e2c42',
      emissiveIntensity: 0.42,
      roughness: 0.84,
      metalness: 0.16,
      flatShading: true,
      fog: false,
    });
    this.shardAccentMat = new THREE.MeshBasicMaterial({
      color: '#6fe6dc',
      transparent: true,
      opacity: 0.62,
      fog: false,
      depthWrite: false,
    });
    this.distantShards = new THREE.InstancedMesh(buildNeighborShardGeometry(), this.shardMat, DISTANT_SHARD_COUNT);
    this.distantShards.name = 'distant-neighbor-shards';
    this.distantShards.frustumCulled = false;
    this.distantShardAccents = new THREE.InstancedMesh(buildShardTailGeometry(), this.shardAccentMat, DISTANT_SHARD_COUNT);
    this.distantShardAccents.name = 'distant-shard-accents';
    this.distantShardAccents.frustumCulled = false;
    for (let i = 0; i < DISTANT_SHARD_COUNT; i++) {
      const a = (i / DISTANT_SHARD_COUNT) * Math.PI * 2 + 0.25 + (i % 2) * 0.12;
      this.distantShardMeta.push({
        angle: a,
        dist: 20 + (i % 4) * 4.4,
        y: -3.2 + ((i * 2.85) % 18.5),
        sx: 1.05 + (i % 3) * 0.5,
        sy: 0.85 + (i % 2) * 0.45,
        sz: 1.0 + ((i + 1) % 3) * 0.42,
        phase: i * 1.13,
        speed: 0.008 + (i % 3) * 0.0035,
      });
    }
    this.distantGroup.add(this.distantShards, this.distantShardAccents);

    // 2b. Shattered Planet + Sheared Crustal Cap + Glowing Core + Tumbling Debris Ring
    this.planetGroup.name = 'shattered-planet';
    this.planetGroup.position.set(-18, 21, -26);
    this.planetGroup.rotation.set(0.18, 0.4, -0.28);
    this.planetBodyMat = new THREE.MeshStandardMaterial({
      color: '#6b7e96',
      emissive: '#1e2c44',
      emissiveIntensity: 0.35,
      roughness: 0.9,
      metalness: 0.08,
      flatShading: true,
      fog: false,
    });
    const planetBody = new THREE.Mesh(new THREE.IcosahedronGeometry(6.6, 2), this.planetBodyMat);
    planetBody.frustumCulled = false;
    this.planetCoreMat = new THREE.MeshBasicMaterial({
      color: '#63f0e4',
      fog: false,
    });
    const planetCore = new THREE.Mesh(new THREE.IcosahedronGeometry(3.2, 1), this.planetCoreMat);
    planetCore.position.set(2.8, 2.2, 2.6);
    planetCore.frustumCulled = false;
    this.planetCap = new THREE.Mesh(new THREE.IcosahedronGeometry(3.5, 1), this.planetBodyMat);
    this.planetCap.scale.set(1.15, 0.72, 1.05);
    this.planetCap.position.set(4.9, 4.3, 4.4);
    this.planetCap.rotation.set(0.5, 0.3, -0.4);
    this.planetCap.frustumCulled = false;
    this.ringDebrisMat = new THREE.MeshStandardMaterial({
      color: '#9aa4b2',
      emissive: '#222b38',
      emissiveIntensity: 0.25,
      roughness: 0.85,
      metalness: 0.12,
      flatShading: true,
      fog: false,
    });
    this.ringDebris = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.42, 0), this.ringDebrisMat, RING_DEBRIS_COUNT);
    this.ringDebris.name = 'planet-ring-debris';
    this.ringDebris.frustumCulled = false;
    for (let i = 0; i < RING_DEBRIS_COUNT; i++) {
      this.ringDebrisMeta.push({
        angle: (i / RING_DEBRIS_COUNT) * Math.PI * 2,
        dist: 9.2 + (i % 5) * 1.15,
        y: ((i % 3) - 1) * 0.42,
        s: 0.5 + ((i * 7) % 5) * 0.24,
        speed: 0.055 + (i % 4) * 0.015,
        spin: 0.4 + (i % 3) * 0.28,
      });
    }
    this.planetGroup.add(planetBody, planetCore, this.planetCap, this.ringDebris);
    this.distantGroup.add(this.planetGroup);

    // 2c. Simple Low-Poly Atmospheric Weather Clouds (1 draw call)
    this.cloudMat = new THREE.MeshBasicMaterial({
      color: '#f4f2ec',
      transparent: true,
      opacity: 0.72,
      fog: false,
      depthWrite: false,
    });
    this.cloudMesh = new THREE.InstancedMesh(buildCloudGeometry(), this.cloudMat, CLOUD_COUNT);
    this.cloudMesh.name = 'weather-clouds';
    this.cloudMesh.frustumCulled = false;
    for (let i = 0; i < CLOUD_COUNT; i++) {
      this.cloudMeta.push({
        angle: (i / CLOUD_COUNT) * Math.PI * 2 + (i % 3) * 0.11,
        dist: 14 + ((i * 5.7) % 30),
        y: 10 + ((i * 2.3) % 12),
        sx: 1.8 + (i % 4) * 0.75,
        sy: 1.4 + (i % 3) * 0.42,
        sz: 1.6 + ((i + 1) % 4) * 0.65,
        speed: 0.008 + (i % 5) * 0.0028,
        phase: i * 0.9,
      });
    }
    this.distantGroup.add(this.cloudMesh);

    // 2d. Biome Sky Signatures (Aurora / Sky-Glider Flock / Broken Orbital Tether)
    this.auroraGroup.name = 'biome-aurora';
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i === 0 ? '#5ef2d6' : '#8fd3ff',
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      this.auroraMats.push(mat);
      const ribbon = new THREE.Mesh(
        new THREE.CylinderGeometry(28 + i * 5, 31 + i * 5, 8.5, 24, 1, true, -0.9 + i * 0.4, 2.2),
        mat,
      );
      ribbon.position.set(i === 0 ? -4 : 5, 19 + i * 3, -6);
      ribbon.rotation.set(0.18, i * 1.1, 0.08 * (i === 0 ? 1 : -1));
      ribbon.frustumCulled = false;
      this.auroraGroup.add(ribbon);
    }
    this.auroraGroup.visible = false;
    this.distantGroup.add(this.auroraGroup);

    this.tetherGroup.name = 'orbital-tether';
    const tetherPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.26, 52, 6),
      new THREE.MeshBasicMaterial({ color: '#9eb4cc', transparent: true, opacity: 0.34, fog: false, depthWrite: false }),
    );
    tetherPole.position.set(16, 22, -28);
    tetherPole.rotation.set(0.08, 0, 0.14);
    tetherPole.frustumCulled = false;
    this.tetherBeadMat = new THREE.MeshBasicMaterial({ color: '#7ef0e4', fog: false });
    this.tetherBeads = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.32, 0), this.tetherBeadMat, TETHER_BEAD_COUNT);
    this.tetherBeads.frustumCulled = false;
    this.tetherGroup.add(tetherPole, this.tetherBeads);
    this.distantGroup.add(this.tetherGroup);

    this.gliderMat = new THREE.MeshBasicMaterial({ color: '#fff6de', side: THREE.DoubleSide, fog: false });
    const gliderGeo = new THREE.ConeGeometry(0.45, 1.35, 3);
    gliderGeo.rotateX(Math.PI / 2);
    gliderGeo.scale(1.6, 0.2, 1.0);
    this.gliderMesh = new THREE.InstancedMesh(gliderGeo, this.gliderMat, GLIDER_COUNT);
    this.gliderMesh.name = 'biome-sky-gliders';
    this.gliderMesh.frustumCulled = false;
    this.gliderMesh.visible = false;
    this.distantGroup.add(this.gliderMesh);

    // 2e. High-Altitude Orbital Capital Ships & Late-Game Sky Battle Tracers
    const cruiserMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.55,
      metalness: 0.45,
      flatShading: true,
      fog: false,
    });
    this.cruiserMesh = new THREE.InstancedMesh(buildCruiserGeometry(), cruiserMat, CRUISER_COUNT);
    this.cruiserMesh.name = 'orbital-cruisers';
    this.cruiserMesh.frustumCulled = false;
    this.cruiserGlow = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.28, 6, 4),
      new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false }),
      CRUISER_COUNT,
    );
    this.cruiserGlow.name = 'orbital-cruiser-engines';
    this.cruiserGlow.frustumCulled = false;
    const redHull = new THREE.Color('#d8c8be');
    const varnHull = new THREE.Color('#4d6878');
    const redGlow = new THREE.Color('#ff8a5b');
    const varnGlow = new THREE.Color('#5ef2d6');
    for (let i = 0; i < CRUISER_COUNT; i++) {
      const owner: 0 | 1 = i < 3 ? 0 : 1;
      this.cruiserMeta.push({
        angle: (i / CRUISER_COUNT) * Math.PI * 2 + (owner === 0 ? 0.2 : 0.8),
        dist: 26 + (i % 3) * 6.5,
        y: 12.5 + (i % 3) * 4.2 + owner * 1.4,
        speed: 0.024 + (i % 3) * 0.008,
        dir: owner === 0 ? 1 : -1,
        owner,
        phase: i * 1.7,
      });
      this.cruiserMesh.setColorAt(i, owner === 0 ? redHull : varnHull);
      this.cruiserGlow.setColorAt(i, owner === 0 ? redGlow : varnGlow);
    }
    if (this.cruiserMesh.instanceColor) this.cruiserMesh.instanceColor.needsUpdate = true;
    if (this.cruiserGlow.instanceColor) this.cruiserGlow.instanceColor.needsUpdate = true;
    this.distantGroup.add(this.cruiserMesh, this.cruiserGlow);

    this.skyFlakMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.09, 0.09, 2.4),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.86, fog: false, depthWrite: false }),
      SKY_FLAK_COUNT,
    );
    this.skyFlakMesh.name = 'sky-battle-tracers';
    this.skyFlakMesh.count = 0;
    this.skyFlakMesh.frustumCulled = false;
    this.distantGroup.add(this.skyFlakMesh);

    this.orbitalStreakMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.04, 0.14, 1.0, 5),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
      ORBITAL_STREAK_CAP,
    );
    this.orbitalStreakMesh.name = 'orbital-drop-streaks';
    this.orbitalStreakMesh.count = 0;
    this.orbitalStreakMesh.frustumCulled = false;
    this.distantGroup.add(this.orbitalStreakMesh);

    this.distantGroup.traverse((o) => {
      o.raycast = () => {};
    });
    scene.add(this.distantGroup);

    // 2f. Match-Reactive Overhead Brass Astrolabe / Orrery (works on all map sizes)
    this.orreryGroup.name = 'overhead-orrery';
    this.orreryGroup.position.set(0, 4.85, -0.45);
    const orreryBrass = new THREE.MeshStandardMaterial({
      color: '#cfa156',
      roughness: 0.34,
      metalness: 0.72,
      fog: false,
    });
    this.orreryOuter = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.04, 6, 36), orreryBrass);
    this.orreryOuter.rotation.x = Math.PI / 2;
    this.orreryInner = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.032, 6, 32), orreryBrass);
    this.orreryInner.rotation.set(Math.PI / 2 + 0.28, 0.18, 0);
    this.orreryMomentumMat = new THREE.MeshBasicMaterial({
      color: '#6fe6dc',
      transparent: true,
      opacity: 0.56,
      fog: false,
      depthWrite: false,
    });
    this.orreryMomentum = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.028, 6, 28), this.orreryMomentumMat);
    this.orreryMomentum.rotation.x = Math.PI / 2;
    this.orreryPips = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.085, 0),
      new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false }),
      6,
    );
    this.orreryPips.name = 'orrery-relic-pips';
    this.orreryGroup.add(this.orreryOuter, this.orreryInner, this.orreryMomentum, this.orreryPips);
    this.orreryGroup.traverse((o) => {
      o.raycast = () => {};
    });
    scene.add(this.orreryGroup);

    // 3. Map-space container for biome props, surface floor & micro-scatter
    this.propGroup.name = 'biome-props';
    mapRoot.add(this.propGroup);

    // 4. Biome-specific Directional Weather Streaks (tapered crystals/sparks/wind streaks)
    this.weatherMesh = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.022, 0.13, 4),
      new THREE.MeshBasicMaterial({ color: '#ffe4a8', transparent: true, opacity: 0.56, depthWrite: false }),
      WEATHER_COUNT,
    );
    this.weatherMesh.name = 'biome-motes';
    this.weatherMesh.frustumCulled = false;
    this.weatherMesh.raycast = () => {};
    mapRoot.add(this.weatherMesh);

    // 5. Ground-reactive marching step puffs behind moving units (1 draw call)
    this.stepPuffMesh = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.18, 0),
      new THREE.MeshBasicMaterial({ color: '#d8d0bc', transparent: true, opacity: 0.42, depthWrite: false }),
      STEP_PUFF_CAP,
    );
    this.stepPuffMesh.name = 'unit-step-puffs';
    this.stepPuffMesh.count = 0;
    this.stepPuffMesh.frustumCulled = false;
    this.stepPuffMesh.raycast = () => {};
    mapRoot.add(this.stepPuffMesh);
  }

  setPassthrough(ar: boolean): void {
    this.passthrough = ar;
    this.skyDome.visible = !ar;
    this.distantGroup.visible = !ar;
    this.orreryGroup.visible = !ar && this.orreryVisible;
  }

  setBackdropVisible(visible: boolean): void {
    this.orreryVisible = visible;
    const show = visible && !this.passthrough;
    this.skyDome.visible = show;
    this.distantGroup.visible = show;
    this.orreryGroup.visible = show;
  }

  /** Trigger a brief orbital drop/telemetry beam arcing down from overhead cruisers toward the table. */
  triggerOrbitalStreak(colorHex: string): void {
    if (this.orbitalStreaks.length >= ORBITAL_STREAK_CAP) this.orbitalStreaks.shift();
    const angle = Math.random() * Math.PI * 2;
    this.orbitalStreaks.push({
      x: Math.cos(angle) * (6 + Math.random() * 14),
      y: 16 + Math.random() * 8,
      z: Math.sin(angle) * (6 + Math.random() * 14) - 4,
      age: 0,
      max: 0.85,
      color: new THREE.Color(colorHex),
    });
  }

  setCurveSmoothness(mult: number): void {
    const m = Math.max(1, Math.min(10, Math.round(mult)));
    const seg = (base: number, max = 256) => Math.min(max, Math.max(3, Math.round(base * m)));
    this.skyDome.geometry.dispose();
    this.skyDome.geometry = new THREE.SphereGeometry(96, seg(24, 96), seg(16, 48));
    this.ringArcA.geometry.dispose();
    this.ringArcA.geometry = new THREE.TorusGeometry(23, 0.26, seg(6, 24), seg(42), Math.PI * 0.62);
    this.ringArcB.geometry.dispose();
    this.ringArcB.geometry = new THREE.TorusGeometry(26, 0.18, seg(6, 24), seg(36), Math.PI * 0.45);
    this.orreryOuter.geometry.dispose();
    this.orreryOuter.geometry = new THREE.TorusGeometry(2.6, 0.04, seg(6, 20), seg(36));
    this.orreryInner.geometry.dispose();
    this.orreryInner.geometry = new THREE.TorusGeometry(1.85, 0.032, seg(6, 20), seg(32));
    this.orreryMomentum.geometry.dispose();
    this.orreryMomentum.geometry = new THREE.TorusGeometry(1.22, 0.028, seg(6, 20), seg(28));
  }

  applyBiome(sim: Simulation): void {
    this.currentBiome = sim.map.mapId;
    const theme = BIOME_THEMES[this.currentBiome];
    this.lastFocusKey = '';
    this.lodTimer = 1;

    // Sky dome & distant orbital megastructure tint
    const skyMat = this.skyDome.material as THREE.MeshBasicMaterial;
    skyMat.map = getBiomeSkyTexture(theme);
    skyMat.needsUpdate = true;
    this.ringMat.color.set(theme.propAccent);
    this.shardMat.color.set(theme.underHullColor);
    this.shardMat.emissive.set(theme.skyHorizon);
    this.shardAccentMat.color.set(theme.propAccent);
    this.planetBodyMat.color.set(theme.underHullColor).lerp(new THREE.Color(theme.skyHorizon), 0.28);
    this.planetBodyMat.emissive.set(theme.skyTop);
    this.planetCoreMat.color.set(theme.propAccent);
    this.ringDebrisMat.color.set(theme.lipColor);
    this.tetherBeadMat.color.set(theme.propAccent);

    if (this.currentBiome === 'sun-basin') {
      this.cloudBaseColor.set('#6e554e');
      this.cloudMat.opacity = 0.68;
    } else if (this.currentBiome === 'frost-rift') {
      this.cloudBaseColor.set('#e8f6ff');
      this.cloudMat.opacity = 0.68;
    } else if (this.currentBiome === 'mirror-atoll') {
      this.cloudBaseColor.set('#fbfdff');
      this.cloudMat.opacity = 0.74;
    } else if (this.currentBiome === 'twin-spires') {
      this.cloudBaseColor.set('#ddd6f2');
      this.cloudMat.opacity = 0.68;
    } else {
      this.cloudBaseColor.set('#f4efe4');
      this.cloudMat.opacity = 0.7;
    }
    this.cloudMat.color.copy(this.cloudBaseColor);

    this.auroraGroup.visible = this.currentBiome === 'frost-rift';
    this.gliderMesh.visible = this.currentBiome === 'mirror-atoll';
    this.tetherGroup.visible = this.currentBiome !== 'frost-rift' && this.currentBiome !== 'mirror-atoll' && this.currentBiome !== 'sun-basin';

    // Clear old prop / floor / scatter / skirt / landmarkFx meshes
    for (const old of [this.propLod0, this.propLod1, this.propAccent, this.landmarkFxMesh, this.skirtMesh, this.floorMesh, this.scatterMesh]) {
      if (!old) continue;
      this.propGroup.remove(old);
      old.geometry.dispose();
      const mats = Array.isArray(old.material) ? old.material : [old.material];
      for (const m of mats) m.dispose();
    }
    this.propLod0 = null;
    this.propLod1 = null;
    this.propAccent = null;
    this.landmarkFxMesh = null;
    this.skirtMesh = null;
    this.floorMesh = null;
    this.floorKind = null;
    this.floorTex = null;
    this.floorNormalTex = null;
    this.scatterMesh = null;
    this.stepPuffs.length = 0;
    this.stepPuffMesh.count = 0;
    this.distantGroup.scale.setScalar(sim.map.w > 64 || sim.map.h > 64 ? 2.4 : 1);

    // Hero landmarks (`lod0`, `lod1`, and glowing `accent`)
    const sites = sim.map.sites.props;
    this.propLodState = new Uint8Array(sites.length);
    this.propLodState.fill(1);
    if (sites.length > 0) {
      const geo = buildBiomeLandmarkPair(this.currentBiome);
      const meso = getBiomeMesoMaps(theme.groundStyle);
      const isGirderBiome =
        this.currentBiome === 'shattered-mesa' ||
        this.currentBiome === 'sandbox-mesa' ||
        this.currentBiome === 'grand-frontier';
      const girderPbr = isGirderBiome ? getIndustrialHullPBR(theme.propColor, theme.propAccent) : null;
      const propMat = new THREE.MeshStandardMaterial({
        color: girderPbr ? '#ffffff' : theme.propColor,
        map: girderPbr ? girderPbr.map : meso.albedo,
        normalMap: girderPbr ? girderPbr.normalMap : meso.normal,
        normalScale: new THREE.Vector2(girderPbr ? 0.95 : 0.92, girderPbr ? 0.95 : 0.92),
        roughnessMap: girderPbr ? girderPbr.roughnessMap : meso.roughness,
        ...(girderPbr?.metalnessMap ? { metalnessMap: girderPbr.metalnessMap } : {}),
        roughness: girderPbr ? 0.9 : theme.groundStyle === 'glacier' ? 0.42 : 0.82,
        metalness: girderPbr
          ? 0.72
          : this.currentBiome === 'stepped-quarry'
            ? 0.24
            : 0.14,
      });
      attachMicroDetail(propMat, theme.detailMode);

      const accentMat = new THREE.MeshBasicMaterial({
        color: theme.propAccent,
        transparent: true,
        opacity: 0.92,
      });

      this.propLod0 = new THREE.InstancedMesh(geo.lod0, propMat, sites.length);
      this.propLod1 = new THREE.InstancedMesh(geo.lod1, propMat, sites.length);
      this.propAccent = new THREE.InstancedMesh(geo.accent, accentMat, sites.length);
      for (const mesh of [this.propLod0, this.propLod1, this.propAccent]) {
        mesh.frustumCulled = false;
        mesh.raycast = () => {};
        this.propGroup.add(mesh);
      }

      // Fill accent matrices once (same sites regardless of LOD)
      sites.forEach((site, i) => {
        const y = sim.sampleHeight(site.x, site.z);
        _pos.set(site.x, y, site.z);
        _quat.setFromAxisAngle(_up, site.rot);
        _scale.setScalar(site.scale);
        _mat.compose(_pos, _quat, _scale);
        this.propAccent!.setMatrixAt(i, _mat);
      });
      this.propAccent.count = sites.length;
      this.propAccent.instanceMatrix.needsUpdate = true;

      // Secondary animated landmark FX (smoke plumes, orbiting rings, beacon pulses, ripples)
      const fxMat = new THREE.MeshBasicMaterial({
        color: this.currentBiome === 'sun-basin' ? '#d96e38' : theme.propAccent,
        transparent: true,
        opacity: this.currentBiome === 'sun-basin' ? 0.46 : 0.72,
        depthWrite: false,
      });
      this.landmarkFxMesh = new THREE.InstancedMesh(buildLandmarkFxGeo(this.currentBiome), fxMat, sites.length);
      this.landmarkFxMesh.name = 'biome-landmark-fx';
      this.landmarkFxMesh.frustumCulled = false;
      this.landmarkFxMesh.raycast = () => {};
      this.propGroup.add(this.landmarkFxMesh);
    }

    // Fractured geological shard-edge cliff skirt along outer 0..40 perimeter (1 draw call)
    const skirtMeso = getBiomeMesoMaps(theme.groundStyle);
    const skirtMat = new THREE.MeshStandardMaterial({
      color: theme.underHullColor,
      normalMap: skirtMeso.normal,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: skirtMeso.roughness,
      roughness: this.currentBiome === 'frost-rift' ? 0.44 : 0.86,
      metalness: 0.12,
      flatShading: true,
    });
    attachMicroDetail(skirtMat, theme.detailMode);
    this.skirtMesh = new THREE.InstancedMesh(buildSkirtGeo(this.currentBiome), skirtMat, SKIRT_COUNT);
    this.skirtMesh.name = 'biome-cliff-skirt';
    this.skirtMesh.frustumCulled = false;
    this.skirtMesh.raycast = () => {};
    let sIdx = 0;
    const w = sim.map.w;
    const h = sim.map.h;
    const perSide = SKIRT_COUNT / 4;
    for (let side = 0; side < 4; side++) {
      for (let k = 0; k < perSide && sIdx < SKIRT_COUNT; k++) {
        const tx = ((k + 0.5) / perSide) * w;
        const tz = ((k + 0.5) / perSide) * h;
        const jitter = (hashCell(side, k, 91) - 0.5) * 0.45;
        let px = tx;
        let pz = -0.35 + jitter * 0.4;
        let rotY = 0;
        if (side === 1) {
          px = tx;
          pz = h + 0.35 + jitter * 0.4;
          rotY = Math.PI;
        } else if (side === 2) {
          px = -0.35 + jitter * 0.4;
          pz = tz;
          rotY = Math.PI / 2;
        } else if (side === 3) {
          px = w + 0.35 + jitter * 0.4;
          pz = tz;
          rotY = -Math.PI / 2;
        }
        const edgeY = sim.sampleHeight(Math.max(0, Math.min(w, px)), Math.max(0, Math.min(h, pz)));
        _pos.set(px, edgeY - 0.52, pz);
        _euler.set((hashCell(side, k, 13) - 0.5) * 0.16, rotY + (hashCell(side, k, 27) - 0.5) * 0.25, (hashCell(side, k, 41) - 0.5) * 0.1);
        _quat.setFromEuler(_euler);
        const sx = 0.85 + hashCell(side, k, 53) * 0.55;
        const sy = 0.72 + hashCell(side, k, 67) * 0.65;
        _scale.set(sx, sy, 0.75 + hashCell(side, k, 79) * 0.35);
        _mat.compose(_pos, _quat, _scale);
        this.skirtMesh.setMatrixAt(sIdx++, _mat);
      }
    }
    this.skirtMesh.count = sIdx;
    this.skirtMesh.instanceMatrix.needsUpdate = true;
    this.propGroup.add(this.skirtMesh);

    // Animated Biome Liquid / Magma / Ice Surface Floor
    if (theme.surfaceFloor) {
      const sf = theme.surfaceFloor;
      const floorMaps = getSurfaceFloorMaps(sf.kind);
      this.floorTex = floorMaps.albedo;
      this.floorNormalTex = floorMaps.normal;
      this.floorKind = sf.kind;
      const mat = new THREE.MeshStandardMaterial({
        map: floorMaps.albedo,
        normalMap: floorMaps.normal,
        normalScale: new THREE.Vector2(0.55, 0.55),
        color: sf.color,
        emissive: sf.emissive ?? sf.color,
        emissiveMap: sf.kind === 'magma' ? floorMaps.albedo : null,
        emissiveIntensity: sf.kind === 'magma' ? 0.65 : sf.kind === 'ice' ? 0.22 : 0.16,
        roughness: sf.kind === 'ice' ? 0.12 : sf.kind === 'water' ? 0.16 : 0.55,
        metalness: sf.kind === 'ice' ? 0.28 : sf.kind === 'water' ? 0.36 : 0.08,
        transparent: sf.kind !== 'magma',
        opacity: sf.kind === 'water' ? 0.58 : sf.kind === 'ice' ? 0.72 : 0.96,
        depthWrite: sf.kind === 'magma',
      });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.15, h - 0.15, 1, 1), mat);
      plane.name = 'biome-water';
      plane.rotation.x = -Math.PI / 2;
      plane.position.set(w / 2, sf.level, h / 2);
      plane.renderOrder = 1;
      plane.raycast = () => {};
      this.propGroup.add(plane);
      this.floorMesh = plane;
    }

    // Close-range "Human-Scale" Ground Micro-Scatter Pool (1 draw call)
    const scatterColor =
      this.currentBiome === 'frost-rift'
        ? '#c8efff'
        : this.currentBiome === 'twin-spires'
          ? '#647392'
          : this.currentBiome === 'sun-basin'
            ? '#6c3e30'
            : theme.propColor;
    const scatterMat = new THREE.MeshStandardMaterial({
      color: scatterColor,
      roughness: this.currentBiome === 'frost-rift' ? 0.22 : 0.82,
      metalness: this.currentBiome === 'shattered-mesa' ? 0.28 : 0.1,
      flatShading: true,
    });
    attachMicroDetail(scatterMat, theme.detailMode);
    this.scatterMesh = new THREE.InstancedMesh(buildScatterGeo(this.currentBiome), scatterMat, SCATTER_CAP);
    this.scatterMesh.name = 'biome-micro-scatter';
    this.scatterMesh.count = 0;
    this.scatterMesh.visible = false;
    this.scatterMesh.frustumCulled = false;
    this.scatterMesh.raycast = () => {};
    this.propGroup.add(this.scatterMesh);

    // Weather color
    const wMat = this.weatherMesh.material as THREE.MeshBasicMaterial;
    if (theme.weather === 'snow') {
      wMat.color.set('#e8f7ff');
      wMat.opacity = 0.74;
    } else if (theme.weather === 'embers') {
      wMat.color.set('#ff9b42');
      wMat.opacity = 0.82;
    } else if (theme.weather === 'mist') {
      wMat.color.set('#aef5ee');
      wMat.opacity = 0.36;
    } else if (theme.weather === 'wisps') {
      wMat.color.set('#c49cff');
      wMat.opacity = 0.65;
    } else {
      wMat.color.set('#f4d6a0');
      wMat.opacity = 0.5;
    }

    const puffMat = this.stepPuffMesh.material as THREE.MeshBasicMaterial;
    if (this.currentBiome === 'frost-rift') puffMat.color.set('#e2f6ff');
    else if (this.currentBiome === 'sun-basin') puffMat.color.set('#a86848');
    else if (this.currentBiome === 'mirror-atoll') puffMat.color.set('#b8f5ee');
    else if (this.currentBiome === 'twin-spires') puffMat.color.set('#b6a8d8');
    else puffMat.color.set('#dfd0b0');
  }

  update(dt: number, sim: Simulation, camMapPos: THREE.Vector3, focusDist: number): void {
    this.time += dt;
    this.lastMapDist = focusDist;

    // Gentle drift on distant orbital megastructure ring arcs & sculpted neighbor shards
    this.ringArcA.rotation.z = -0.18 + Math.sin(this.time * 0.07) * 0.03;
    this.ringArcB.rotation.z = 0.24 - Math.cos(this.time * 0.05) * 0.025;
    for (let i = 0; i < this.distantShardMeta.length; i++) {
      const m = this.distantShardMeta[i];
      const a = m.angle + this.time * m.speed;
      _pos.set(
        Math.sin(a) * m.dist,
        m.y + Math.sin(this.time * 0.35 + m.phase) * 0.38,
        Math.cos(a) * m.dist - 1.5,
      );
      _euler.set(0.08 * Math.sin(this.time * 0.2 + m.phase), a + 0.5, 0.06 * Math.cos(this.time * 0.18 + m.phase));
      _quat.setFromEuler(_euler);
      _scale.set(m.sx, m.sy, m.sz);
      _mat.compose(_pos, _quat, _scale);
      this.distantShards.setMatrixAt(i, _mat);
      this.distantShardAccents.setMatrixAt(i, _mat);
    }
    this.distantShards.instanceMatrix.needsUpdate = true;
    this.distantShardAccents.instanceMatrix.needsUpdate = true;

    // Shattered planet gentle axial roll & tumbling debris belt
    this.planetCap.position.set(
      4.9 + Math.sin(this.time * 0.22) * 0.16,
      4.3 + Math.cos(this.time * 0.27) * 0.14,
      4.4,
    );
    for (let i = 0; i < this.ringDebrisMeta.length; i++) {
      const d = this.ringDebrisMeta[i];
      const a = d.angle + this.time * d.speed;
      _pos.set(Math.cos(a) * d.dist, d.y + Math.sin(a * 2 + this.time * 0.3) * 0.18, Math.sin(a) * d.dist);
      _euler.set(this.time * d.spin, a, this.time * d.spin * 0.6);
      _quat.setFromEuler(_euler);
      _scale.setScalar(d.s);
      _mat.compose(_pos, _quat, _scale);
      this.ringDebris.setMatrixAt(i, _mat);
    }
    this.ringDebris.instanceMatrix.needsUpdate = true;

    // Simple low-poly atmospheric clouds drifting overhead
    if (this.currentBiome === 'sun-basin') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 1;
        this.lightningTimer = 4.5 + ((Math.sin(this.time * 3.1) * 0.5 + 0.5) * 6.5);
      } else {
        this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.2);
      }
      this.cloudMat.color.copy(this.cloudBaseColor).lerp(_lightningColor, this.lightningFlash * 0.65);
    } else if (this.lightningFlash > 0) {
      this.lightningFlash = 0;
      this.cloudMat.color.copy(this.cloudBaseColor);
    }
    const cloudCount = this.qualityTier === 0 ? Math.floor(CLOUD_COUNT * 0.65) : CLOUD_COUNT;
    this.cloudMesh.count = cloudCount;
    for (let i = 0; i < cloudCount; i++) {
      const c = this.cloudMeta[i];
      const a = c.angle + this.time * c.speed;
      _pos.set(Math.sin(a) * c.dist, c.y + Math.sin(this.time * 0.18 + c.phase) * 0.25, Math.cos(a) * c.dist);
      _quat.setFromAxisAngle(_up, -a + Math.PI / 2);
      _scale.set(c.sx, c.sy, c.sz);
      _mat.compose(_pos, _quat, _scale);
      this.cloudMesh.setMatrixAt(i, _mat);
    }
    this.cloudMesh.instanceMatrix.needsUpdate = true;

    // Biome sky signatures
    if (this.auroraGroup.visible) {
      this.auroraGroup.rotation.y = Math.sin(this.time * 0.09) * 0.14;
      for (let i = 0; i < this.auroraMats.length; i++) {
        this.auroraMats[i].opacity = 0.16 + 0.08 * Math.sin(this.time * 0.75 + i * 1.9);
      }
    }
    if (this.tetherGroup.visible) {
      for (let i = 0; i < TETHER_BEAD_COUNT; i++) {
        const t = ((this.time * 0.14 + i / TETHER_BEAD_COUNT) % 1);
        const by = -2 + t * 48;
        const bx = 16 - (by - 22) * 0.14;
        const bz = -28 + (by - 22) * 0.08;
        _pos.set(bx, by, bz);
        _quat.setFromAxisAngle(_up, this.time * 1.6 + i);
        _scale.setScalar(0.85 + Math.sin(t * Math.PI) * 0.55);
        _mat.compose(_pos, _quat, _scale);
        this.tetherBeads.setMatrixAt(i, _mat);
      }
      this.tetherBeads.instanceMatrix.needsUpdate = true;
    }
    if (this.gliderMesh.visible) {
      for (let i = 0; i < GLIDER_COUNT; i++) {
        const a = this.time * 0.22 + (i / GLIDER_COUNT) * Math.PI * 2;
        const r = 18 + (i % 3) * 3.8;
        const gy = 13.5 + Math.sin(this.time * 0.8 + i) * 1.1;
        _pos.set(Math.sin(a) * r, gy, Math.cos(a) * r - 3);
        _euler.set(0.06 * Math.sin(this.time * 2.2 + i), a + Math.PI / 2, -0.22);
        _quat.setFromEuler(_euler);
        _scale.setScalar(0.85 + (i % 3) * 0.22);
        _mat.compose(_pos, _quat, _scale);
        this.gliderMesh.setMatrixAt(i, _mat);
      }
      this.gliderMesh.instanceMatrix.needsUpdate = true;
    }

    // Cruising orbital capital ships
    for (let i = 0; i < this.cruiserMeta.length; i++) {
      const c = this.cruiserMeta[i];
      const a = c.angle + this.time * c.speed * c.dir;
      const cx = Math.sin(a) * c.dist;
      const cz = Math.cos(a) * c.dist - 2;
      const cy = c.y + Math.sin(this.time * 0.4 + c.phase) * 0.35;
      _pos.set(cx, cy, cz);
      _quat.setFromAxisAngle(_up, a + (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2));
      _scale.setScalar(1.0);
      _mat.compose(_pos, _quat, _scale);
      this.cruiserMesh.setMatrixAt(i, _mat);
      const backX = cx - Math.sin(a + Math.PI / 2 * c.dir) * 1.5;
      const backZ = cz - Math.cos(a + Math.PI / 2 * c.dir) * 1.5;
      _pos.set(backX, cy, backZ);
      _scale.setScalar(0.7 + 0.35 * Math.abs(Math.sin(this.time * 3.5 + c.phase)));
      _mat.compose(_pos, _quat, _scale);
      this.cruiserGlow.setMatrixAt(i, _mat);
    }
    this.cruiserMesh.instanceMatrix.needsUpdate = true;
    this.cruiserGlow.instanceMatrix.needsUpdate = true;

    // Late-game distant sky battle flak tracers
    let combatCount = 0;
    for (const u of sim.units) {
      if (u.alive && u.kind !== 'courier') combatCount++;
    }
    const intense = sim.time > 90 || combatCount >= 10;
    if (intense) {
      this.flakCooldown -= dt;
      if (this.flakCooldown <= 0 && this.flakPool.length < SKY_FLAK_COUNT) {
        const fromRed = Math.random() < 0.5;
        const srcIdx = fromRed ? Math.floor(Math.random() * 3) : 3 + Math.floor(Math.random() * 3);
        const dstIdx = fromRed ? 3 + Math.floor(Math.random() * 3) : Math.floor(Math.random() * 3);
        const sm = this.cruiserMeta[srcIdx];
        const dm = this.cruiserMeta[dstIdx];
        const sa = sm.angle + this.time * sm.speed * sm.dir;
        const da = dm.angle + this.time * dm.speed * dm.dir;
        const sx = Math.sin(sa) * sm.dist;
        const sz = Math.cos(sa) * sm.dist - 2;
        const dx = Math.sin(da) * dm.dist - sx;
        const dy = dm.y - sm.y;
        const dz = Math.cos(da) * dm.dist - 2 - sz;
        const len = Math.max(1, Math.hypot(dx, dy, dz));
        this.flakPool.push({
          x: sx,
          y: sm.y,
          z: sz,
          dx: (dx / len) * 28,
          dy: (dy / len) * 28,
          dz: (dz / len) * 28,
          age: 0,
          max: 1.15,
          color: new THREE.Color(fromRed ? '#ff7a52' : '#5ef2d6'),
        });
        this.flakCooldown = combatCount >= 18 ? 0.25 : 0.65;
      }
    }
    for (let i = this.flakPool.length - 1; i >= 0; i--) {
      const f = this.flakPool[i];
      f.age += dt;
      if (f.age >= f.max) {
        this.flakPool.splice(i, 1);
        continue;
      }
      f.x += f.dx * dt;
      f.y += f.dy * dt;
      f.z += f.dz * dt;
      _pos.set(f.x, f.y, f.z);
      _mat.identity();
      _dirVec.set(f.dx, f.dy, f.dz).normalize();
      _quat.setFromUnitVectors(_fwd, _dirVec);
      _scale.set(1, 1, 1.1);
      _mat.compose(_pos, _quat, _scale);
      this.skyFlakMesh.setMatrixAt(i, _mat);
      this.skyFlakMesh.setColorAt(i, f.color);
    }
    this.skyFlakMesh.count = this.flakPool.length;
    if (this.flakPool.length > 0) {
      this.skyFlakMesh.instanceMatrix.needsUpdate = true;
      if (this.skyFlakMesh.instanceColor) this.skyFlakMesh.instanceColor.needsUpdate = true;
    }

    // Active orbital drop streaks from cruisers toward the table
    for (let i = this.orbitalStreaks.length - 1; i >= 0; i--) {
      const st = this.orbitalStreaks[i];
      st.age += dt;
      if (st.age >= st.max) {
        this.orbitalStreaks.splice(i, 1);
        continue;
      }
      const p = st.age / st.max;
      const curY = st.y * (1 - p);
      _pos.set(st.x * (1 - p * 0.65), curY, st.z * (1 - p * 0.65));
      _quat.identity();
      _scale.set(1 - p * 0.5, 4.5 * (1 - p * 0.4), 1 - p * 0.5);
      _mat.compose(_pos, _quat, _scale);
      this.orbitalStreakMesh.setMatrixAt(i, _mat);
      this.orbitalStreakMesh.setColorAt(i, st.color);
    }
    this.orbitalStreakMesh.count = this.orbitalStreaks.length;
    if (this.orbitalStreaks.length > 0) {
      this.orbitalStreakMesh.instanceMatrix.needsUpdate = true;
      if (this.orbitalStreakMesh.instanceColor) this.orbitalStreakMesh.instanceColor.needsUpdate = true;
    }

    // Match-reactive overhead brass astrolabe / orrery
    if (this.orreryGroup.visible) {
      this.orreryOuter.rotation.z = this.time * 0.08;
      this.orreryInner.rotation.z = -this.time * 0.14;
      this.orreryInner.rotation.y = 0.18 + Math.sin(this.time * 0.25) * 0.12;
      const obOwner = sim.obelisk.owner;
      const mKey = `${obOwner ?? -1}:${combatCount >= 12 ? 1 : 0}`;
      if (mKey !== this.lastOrreryMomentumKey) {
        this.lastOrreryMomentumKey = mKey;
        if (obOwner === 0) this.orreryMomentumMat.color.set('#ff6b57');
        else if (obOwner === 1) this.orreryMomentumMat.color.set('#5ef2d6');
        else this.orreryMomentumMat.color.set('#d9c7a4');
      }
      this.orreryMomentumMat.opacity = 0.42 + 0.18 * Math.sin(this.time * (combatCount >= 12 ? 4.2 : 1.4));
      const relicTotal = Math.min(6, (sim.players[0].prism ?? 0) + (sim.players[0].geode ?? 0) + (obOwner === 0 ? 1 : 0));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + this.time * 0.22;
        const lit = i < relicTotal;
        _pos.set(Math.cos(a) * 1.85, Math.sin(a * 2 + this.time * 0.4) * 0.12, Math.sin(a) * 1.85);
        _quat.setFromAxisAngle(_up, a * 2);
        _scale.setScalar(lit ? 1.35 : 0.65);
        _mat.compose(_pos, _quat, _scale);
        this.orreryPips.setMatrixAt(i, _mat);
        this.orreryPips.setColorAt(i, lit ? _goldColor : _slateColor);
      }
      this.orreryPips.instanceMatrix.needsUpdate = true;
      if (this.orreryPips.instanceColor) this.orreryPips.instanceColor.needsUpdate = true;
    }

    // Animated biome surface floor (water ripples / glowing magma / shimmering ice)
    const theme = BIOME_THEMES[this.currentBiome];
    if (this.floorMesh && theme.surfaceFloor) {
      const mat = this.floorMesh.material as THREE.MeshStandardMaterial;
      if (this.floorKind === 'water') {
        this.floorMesh.position.y = theme.surfaceFloor.level + Math.sin(this.time * 1.4) * 0.012;
        if (this.floorTex) {
          this.floorTex.offset.x = (this.time * 0.025) % 1;
          this.floorTex.offset.y = (this.time * 0.015) % 1;
          if (this.floorNormalTex) this.floorNormalTex.offset.copy(this.floorTex.offset);
        }
        mat.opacity = 0.54 + Math.sin(this.time * 2.0) * 0.05;
        mat.roughness = 0.14 + Math.sin(this.time * 1.5) * 0.04;
      } else if (this.floorKind === 'magma') {
        if (this.floorTex) {
          this.floorTex.offset.x = (this.time * 0.012) % 1;
          this.floorTex.offset.y = (this.time * 0.008) % 1;
          if (this.floorNormalTex) this.floorNormalTex.offset.copy(this.floorTex.offset);
        }
        mat.emissiveIntensity = 0.62 + Math.sin(this.time * 2.4) * 0.14;
      } else if (this.floorKind === 'ice') {
        mat.emissiveIntensity = 0.18 + Math.sin(this.time * 1.1) * 0.04;
        mat.roughness = 0.1 + Math.sin(this.time * 0.9) * 0.03;
      }
    }

    // Biome-specific weather motion + animated landmark life + unit step puffs
    this.updateWeather(theme.weather, sim, camMapPos);
    this.updateLandmarkFx(sim);
    this.updateStepPuffs(dt, sim, focusDist);

    // Distance-LOD split for hero landmarks (~10Hz)
    this.lodTimer += dt;
    if (this.lodTimer >= 0.1) {
      this.lodTimer = 0;
      this.updatePropLod(sim, camMapPos, focusDist);
      this.updateMicroScatter(sim, camMapPos, focusDist);
    }
  }

  setQualityTier(tier: 0 | 1): void {
    if (this.qualityTier === tier) return;
    this.qualityTier = tier;
    this.lastFocusKey = '';
  }

  private updateWeather(weather: string, sim: Simulation, camMapPos: THREE.Vector3): void {
    const activeCount = this.qualityTier === 0 ? Math.floor(WEATHER_COUNT * 0.5) : WEATHER_COUNT;
    this.weatherMesh.count = activeCount;
    const w = sim.map.w;
    const h = sim.map.h;
    // Keep weather dense around the camera on large maps (> 64x64) instead of stretching over 512x512.
    const local = w > 64 || h > 64;
    const spanX = local ? 48 : w;
    const spanZ = local ? 48 : h;
    const baseX = local ? Math.max(0, Math.min(w - spanX, camMapPos.x - spanX * 0.5)) : 0;
    const baseZ = local ? Math.max(0, Math.min(h - spanZ, camMapPos.z - spanZ * 0.5)) : 0;
    for (let i = 0; i < activeCount; i++) {
      const seed = i * 19.37 + 1.7;
      let x = (Math.sin(seed * 1.3) * 0.5 + 0.5) * (spanX - 2) + 1;
      let z = (Math.cos(seed * 2.1) * 0.5 + 0.5) * (spanZ - 2) + 1;
      let y = 1.0;
      let sx = 0.85;
      let sy = 0.85;
      let sz = 0.85;

      if (weather === 'snow') {
        x = baseX + (((x + this.time * 1.15 + Math.sin(this.time * 0.9 + i) * 0.55) % spanX + spanX) % spanX);
        z = baseZ + (((z + this.time * 0.48) % spanZ + spanZ) % spanZ);
        const cycle = ((seed * 0.37 - this.time * 0.75) % 2.8 + 2.8) % 2.8;
        y = sim.sampleHeight(x, z) + 0.25 + cycle;
        sx = sy = sz = 0.6 + (i % 3) * 0.2;
      } else if (weather === 'embers') {
        const cycle = ((seed * 0.29 + this.time * 1.15) % 4.2);
        x = baseX + x + Math.sin(this.time * 1.8 + i) * 0.55;
        z = baseZ + z + Math.cos(this.time * 1.4 + i) * 0.55;
        y = sim.sampleHeight(x, z) + 0.2 + cycle * 1.05;
        const fade = Math.max(0.1, 1 - cycle / 4.2);
        sx = sz = 0.55 * fade;
        sy = 1.4 * fade;
      } else if (weather === 'mist') {
        x = baseX + (((x + this.time * 0.45) % spanX + spanX) % spanX);
        z = baseZ + z;
        y = sim.sampleHeight(x, z) + 0.35 + Math.sin(this.time * 0.9 + i) * 0.14;
        sx = sz = 1.8 + Math.sin(this.time * 0.7 + i) * 0.4;
        sy = 0.28;
      } else if (weather === 'wisps') {
        const ang = this.time * 0.5 + i * 0.9;
        const rad = 3.5 + (i % 5) * 2.2;
        x = baseX + spanX / 2 + Math.cos(ang) * rad;
        z = baseZ + spanZ / 2 + Math.sin(ang) * rad;
        y = sim.sampleHeight(x, z) + 0.6 + ((this.time * 0.45 + i * 0.23) % 3.6);
        const s = 0.55 + Math.sin(this.time * 2.5 + i) * 0.25;
        sx = sz = s * 0.7;
        sy = s * 1.4;
      } else {
        // Horizontal sunlit desert/quarry dust motes
        x = baseX + (((x + this.time * 1.1) % spanX + spanX) % spanX);
        z = baseZ + z;
        y = sim.sampleHeight(x, z) + 0.5 + Math.sin(this.time * 0.8 + i) * 0.35;
        sx = 1.35;
        sy = 0.35;
        sz = 0.45;
      }
      _pos.set(x, y, z);
      if (weather === 'snow') {
        _euler.set(0.18, this.time * 0.5 + i, -0.52);
      } else if (weather === 'embers' || weather === 'wisps') {
        _euler.set(0.08 * Math.sin(this.time * 2 + i), this.time * 0.6 + i, 0.08 * Math.cos(this.time * 1.7 + i));
      } else if (weather === 'mist') {
        _euler.set(0, this.time * 0.15 + i, Math.PI / 2);
      } else {
        _euler.set(0, 0.1, -Math.PI / 2);
      }
      _quat.setFromEuler(_euler);
      _scale.set(sx, sy, sz);
      _mat.compose(_pos, _quat, _scale);
      this.weatherMesh.setMatrixAt(i, _mat);
    }
    this.weatherMesh.instanceMatrix.needsUpdate = true;
  }

  private updateLandmarkFx(sim: Simulation): void {
    if (!this.landmarkFxMesh) return;
    const sites = sim.map.sites.props;
    for (let i = 0; i < sites.length; i++) {
      const site = sites[i];
      const baseY = sim.sampleHeight(site.x, site.z);
      if (this.currentBiome === 'sun-basin') {
        const cycle = (this.time * 0.65 + i * 0.37) % 1.0;
        const drift = Math.sin(this.time * 1.2 + i) * 0.28 * cycle;
        _pos.set(site.x + drift, baseY + (1.3 + cycle * 2.1) * site.scale, site.z - drift * 0.55);
        _euler.set(this.time * 0.6 + i, this.time * 0.45, 0);
        const s = (0.95 + cycle * 1.65) * (1 - cycle * 0.68) * site.scale;
        _scale.setScalar(Math.max(0.05, s));
      } else if (this.currentBiome === 'twin-spires') {
        _pos.set(site.x, baseY + (2.4 + Math.sin(this.time * 1.6 + i) * 0.22) * site.scale, site.z);
        _euler.set(0.18 * Math.sin(this.time + i), this.time * 1.1 + i, 0.18 * Math.cos(this.time * 0.8 + i));
        _scale.setScalar(site.scale * (0.95 + Math.sin(this.time * 2.2 + i) * 0.08));
      } else if (this.currentBiome === 'mirror-atoll') {
        const cycle = (this.time * 0.48 + i * 0.29) % 1.0;
        _pos.set(site.x, Math.max(baseY + 0.08, (BIOME_THEMES['mirror-atoll'].surfaceFloor?.level ?? 0.34) + 0.04), site.z);
        _euler.set(0, this.time * 0.2, 0);
        const s = (0.9 + cycle * 1.85) * site.scale;
        _scale.set(s, 0.35, s);
      } else if (this.currentBiome === 'frost-rift') {
        const cycle = (this.time * 0.8 + i * 0.43) % 1.0;
        _pos.set(site.x + cycle * 1.1, baseY + (1.75 + Math.sin(this.time * 2 + i) * 0.25) * site.scale, site.z + cycle * 0.45);
        _euler.set(0, this.time * 1.5 + i, 0.4);
        _scale.setScalar(Math.max(0.05, (1 - cycle) * 0.9 * site.scale));
      } else {
        // Pulsing amber/cyan survey or girder clearance beacon
        const pulse = 0.72 + Math.abs(Math.sin(this.time * 2.4 + i * 1.3)) * 0.75;
        const ox = this.currentBiome === 'stepped-quarry' ? 0.84 : -0.44;
        const oy = this.currentBiome === 'stepped-quarry' ? 2.34 : 2.02;
        const cos = Math.cos(site.rot);
        const sin = Math.sin(site.rot);
        _pos.set(site.x + ox * cos * site.scale, baseY + oy * site.scale, site.z - ox * sin * site.scale);
        _euler.set(0, this.time * 1.8 + i, 0);
        _scale.setScalar(pulse * site.scale * 0.75);
      }
      _quat.setFromEuler(_euler);
      _mat.compose(_pos, _quat, _scale);
      this.landmarkFxMesh.setMatrixAt(i, _mat);
    }
    this.landmarkFxMesh.count = sites.length;
    this.landmarkFxMesh.instanceMatrix.needsUpdate = true;
  }

  /** Emit a subtle ground-contact dust puff directly at a planted footfall coordinate. */
  emitFootstep(x: number, y: number, z: number, scale = 1): void {
    if (this.lastFocusDist > 28) return;
    if (this.stepPuffs.length >= STEP_PUFF_CAP) return;
    this.stepPuffs.push({ x, y: y + 0.05, z, age: 0, max: 0.46, scale });
  }

  private updateStepPuffs(dt: number, _sim: Simulation, focusDist: number): void {
    this.lastFocusDist = focusDist;
    // Only show ground-reactive step puffs when reasonably zoomed in
    if (focusDist > 28) {
      this.stepPuffs.length = 0;
      this.stepPuffMesh.count = 0;
      return;
    }
    let count = 0;
    for (let i = this.stepPuffs.length - 1; i >= 0; i--) {
      const p = this.stepPuffs[i];
      p.age += dt;
      if (p.age >= p.max) {
        this.stepPuffs.splice(i, 1);
        continue;
      }
      const f = p.age / p.max;
      _pos.set(p.x, p.y + f * 0.2, p.z);
      _quat.identity();
      const s = (0.36 + f * 0.95) * (1 - f * 0.82) * p.scale;
      _scale.set(s, s * 0.48, s);
      _mat.compose(_pos, _quat, _scale);
      this.stepPuffMesh.setMatrixAt(count++, _mat);
    }
    this.stepPuffMesh.count = count;
    this.stepPuffMesh.instanceMatrix.needsUpdate = true;
  }

  private updatePropLod(sim: Simulation, camMapPos: THREE.Vector3, focusDist: number): void {
    if (!this.propLod0 || !this.propLod1) {
      this.lastLod0Count = 0;
      this.lastLod1Count = 0;
      return;
    }
    const sites = sim.map.sites.props;
    if (this.propLodState.length !== sites.length) {
      this.propLodState = new Uint8Array(sites.length);
      this.propLodState.fill(1);
    }
    const boost = focusDist < 26 ? 14 : 0;
    const nearDist = 30 + boost;
    const farDist = 36 + boost;
    let c0 = 0;
    let c1 = 0;
    for (let i = 0; i < sites.length; i++) {
      const site = sites[i];
      const y = sim.sampleHeight(site.x, site.z);
      const dx = site.x - camMapPos.x;
      const dz = site.z - camMapPos.z;
      const d2 = dx * dx + dz * dz;
      let isNear: boolean;
      if (this.lodOverride === 'lod0') {
        isNear = true;
      } else if (this.lodOverride === 'lod1') {
        isNear = false;
      } else {
        const wasNear = this.propLodState[i] === 0;
        isNear = resolveLodNear(d2, wasNear, nearDist, farDist);
      }
      this.propLodState[i] = isNear ? 0 : 1;
      _pos.set(site.x, y, site.z);
      _quat.setFromAxisAngle(_up, site.rot);
      _scale.setScalar(site.scale);
      _mat.compose(_pos, _quat, _scale);
      if (isNear) this.propLod0.setMatrixAt(c0++, _mat);
      else this.propLod1.setMatrixAt(c1++, _mat);
    }
    this.propLod0.count = c0;
    this.propLod1.count = c1;
    this.propLod0.instanceMatrix.needsUpdate = true;
    this.propLod1.instanceMatrix.needsUpdate = true;
    this.lastLod0Count = c0;
    this.lastLod1Count = c1;
  }

  private updateMicroScatter(sim: Simulation, camMapPos: THREE.Vector3, focusDist: number): void {
    if (!this.scatterMesh) {
      this.lastScatterCount = 0;
      return;
    }
    const zoomFade = smoothstep(24, 10, focusDist);
    if (zoomFade <= 0.02) {
      this.scatterMesh.count = 0;
      this.scatterMesh.visible = false;
      this.lastScatterCount = 0;
      this.lastFocusKey = '';
      return;
    }
    const w = sim.map.w;
    const h = sim.map.h;
    const fx = Math.max(2, Math.min(w - 2, camMapPos.x));
    const fz = Math.max(2, Math.min(h - 2, camMapPos.z));
    const gx0 = Math.floor(fx / SCATTER_CELL);
    const gz0 = Math.floor(fz / SCATTER_CELL);
    const key = `${gx0}:${gz0}:${Math.round(zoomFade * 10)}`;
    if (key === this.lastFocusKey) return;
    this.lastFocusKey = key;

    const theme = BIOME_THEMES[this.currentBiome];
    const minWaterY = theme.surfaceFloor?.kind === 'water' ? theme.surfaceFloor.level + 0.04 : -10;
    let count = 0;
    const scatterCap = this.qualityTier === 0 ? Math.floor(SCATTER_CAP * 0.45) : SCATTER_CAP;
    for (let dz = -SCATTER_HALF_GRID; dz < SCATTER_HALF_GRID && count < scatterCap; dz++) {
      for (let dx = -SCATTER_HALF_GRID; dx < SCATTER_HALF_GRID && count < scatterCap; dx++) {
        const ix = gx0 + dx;
        const iz = gz0 + dz;
        const rx = hashCell(ix, iz, 11);
        const rz = hashCell(ix, iz, 29);
        const sx = (ix + rx) * SCATTER_CELL;
        const sz = (iz + rz) * SCATTER_CELL;
        if (sx < 1 || sx > w - 1 || sz < 1 || sz > h - 1) continue;
        const cx = Math.floor(sx);
        const cz = Math.floor(sz);
        if (sim.map.terrainBlocked[cz * w + cx]) continue;
        const sy = sim.sampleHeight(sx, sz);
        if (sy < minWaterY) continue;
        const dist = Math.hypot(sx - fx, sz - fz);
        const radFade = smoothstep(SCATTER_HALF_GRID * SCATTER_CELL, SCATTER_HALF_GRID * SCATTER_CELL * 0.45, dist);
        const s = (0.65 + hashCell(ix, iz, 47) * 0.95) * zoomFade * radFade;
        if (s < 0.14) continue;
        _pos.set(sx, sy, sz);
        _quat.setFromAxisAngle(_up, hashCell(ix, iz, 73) * Math.PI * 2);
        _scale.setScalar(s);
        _mat.compose(_pos, _quat, _scale);
        this.scatterMesh.setMatrixAt(count++, _mat);
      }
    }
    this.scatterMesh.count = count;
    this.scatterMesh.visible = count > 0;
    this.scatterMesh.instanceMatrix.needsUpdate = true;
    this.lastScatterCount = count;
  }

  debugState(): {
    biome: MapId;
    mapDist: number;
    microScatterCount: number;
    lod0Props: number;
    lod1Props: number;
    hasSkyDome: boolean;
    surfaceFloorKind: BiomeSurfaceFloorKind | null;
    skyscape: {
      clouds: number;
      cruisers: number;
      shards: number;
      hasPlanet: boolean;
      hasOrrery: boolean;
      biomeSignature: 'aurora' | 'gliders' | 'lightning' | 'tether';
    };
  } {
    const biomeSignature =
      this.currentBiome === 'frost-rift'
        ? 'aurora'
        : this.currentBiome === 'mirror-atoll'
          ? 'gliders'
          : this.currentBiome === 'sun-basin'
            ? 'lightning'
            : 'tether';
    return {
      biome: this.currentBiome,
      mapDist: Number(this.lastMapDist.toFixed(2)),
      microScatterCount: this.lastScatterCount,
      lod0Props: this.lastLod0Count,
      lod1Props: this.lastLod1Count,
      hasSkyDome: this.skyDome.visible && this.scene.children.includes(this.skyDome),
      surfaceFloorKind: this.floorKind,
      skyscape: {
        clouds: this.cloudMesh.count,
        cruisers: CRUISER_COUNT,
        shards: DISTANT_SHARD_COUNT,
        hasPlanet: this.planetGroup.visible,
        hasOrrery: this.orreryGroup.visible,
        biomeSignature,
      },
    };
  }
}
