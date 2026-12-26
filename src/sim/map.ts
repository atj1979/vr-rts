import { MAP_H, MAP_W, NODE_AMOUNT, type MapFeatureKind, type MapId, type ResourceKind } from './defs.ts';

export interface PropSite {
  x: number;
  z: number;
  scale: number;
  rot: number;
}

export interface DecorSite {
  kind: 'rock' | 'tuft' | 'bush' | 'tree';
  x: number;
  z: number;
  scale: number;
  rot: number;
}

export interface FeatureSite {
  kind: MapFeatureKind;
  cx: number;
  cz: number;
}

export const SURFACE_NORMAL = 0;
export const SURFACE_CAUSEWAY = 1;
export const SURFACE_SCREE = 2;
export const SURFACE_RESONANT = 3;

export interface TerrainMap {
  w: number;
  h: number;
  mapId: MapId;
  /** Vertex heights, length (w+1)*(h+1), row = z. */
  heights: Float32Array;
  /** Terrain impassable (cliffs). Buildings/nodes are layered on later. */
  terrainBlocked: Uint8Array;
  /** Per-cell surface type: 0 = normal, 1 = causeway (+10% speed), 2 = scree (-15% speed), 3 = resonant pad (+sight). */
  surfaces: Uint8Array;
  sites: {
    playerFoundry: { x: number; z: number };
    aiFoundry: { x: number; z: number };
    nodes: { kind: ResourceKind; x: number; z: number; amount: number }[];
    props: PropSite[];
    decor: DecorSite[];
    features: FeatureSite[];
    relicAnchors: { x: number; z: number }[];
    resonantPads: { x: number; z: number }[];
  };
}

const SLOPE_LIMIT = 0.5;

export function generateMap(seed: number, mapId: MapId = 'shattered-mesa', w: number = MAP_W, h: number = MAP_H): TerrainMap {
  const heights = new Float32Array((w + 1) * (h + 1));
  for (let z = 0; z <= h; z++) {
    for (let x = 0; x <= w; x++) {
      // Exact 180-degree rotational symmetry ensures terrain elevation is fair for both claims on any seed.
      const hA = rawBiomeHeight(x, z, seed, mapId, w, h);
      const hB = rawBiomeHeight(w - x, h - z, seed, mapId, w, h);
      heights[z * (w + 1) + x] = (hA + hB) * 0.5;
    }
  }

  flattenDisc(heights, 6.5, 6.5, 6.5, w, h);
  flattenDisc(heights, w - 6.5, h - 6.5, 6.5, w, h);

  const terrainBlocked = new Uint8Array(w * h);
  recomputeBlocked(heights, terrainBlocked, w, h);

  const playerCell = { x: 5, z: 5 };
  const aiCell = { x: w - 8, z: h - 8 };
  const sx = w / 40;
  const sz = h / 40;

  if (mapId === 'twin-spires' || mapId === 'frost-rift') {
    // Carve symmetric twin north & south lanes around the central feature.
    carveSymmetricWaypoints(heights, terrainBlocked, w, h, [
      { x: 7, z: 7 },
      { x: Math.round(18 * sx), z: Math.round(7 * sz) },
      { x: Math.round(31 * sx), z: Math.round(9 * sz) },
      { x: aiCell.x + 1, z: aiCell.z + 1 },
    ]);
    if (mapId === 'frost-rift') {
      // Also carve the central glacial bridge directly across the Sun Obelisk.
      carveSymmetricCorridor(heights, terrainBlocked, w, h, playerCell.x + 1, playerCell.z + 1, aiCell.x + 1, aiCell.z + 1);
    }
  } else if (mapId === 'stepped-quarry') {
    // Carve 4 clean symmetric quarry ramp staircases linking high perimeter shelves, middle terraces, and sunken pit.
    carveRampSymmetric(heights, w, h, Math.round(9 * sx), Math.round(9 * sz), Math.round(16 * sx), Math.round(16 * sz));
    carveRampSymmetric(heights, w, h, Math.round(9 * sx), Math.round(20 * sz), Math.round(15 * sx), Math.round(20 * sz));
    carveRampSymmetric(heights, w, h, Math.round(20 * sx), Math.round(9 * sz), Math.round(20 * sx), Math.round(15 * sz));
    recomputeBlocked(heights, terrainBlocked, w, h);
    carveSymmetricCorridor(heights, terrainBlocked, w, h, playerCell.x + 1, playerCell.z + 1, aiCell.x + 1, aiCell.z + 1);
  } else {
    carveSymmetricCorridor(heights, terrainBlocked, w, h, playerCell.x + 1, playerCell.z + 1, aiCell.x + 1, aiCell.z + 1);
  }

  const nodes = placeBalancedNodes(terrainBlocked, seed, mapId, w, h);
  const features = placeBalancedFeatures(terrainBlocked, nodes, seed, mapId, w, h);
  const { surfaces, resonantPads } = buildSurfaces(terrainBlocked, heights, nodes, mapId, w, h);
  const props = placeBiomeProps(terrainBlocked, heights, nodes, seed, mapId, w, h);
  const decor = placeBiomeDecor(terrainBlocked, heights, nodes, features, seed, w, h);
  const relicAnchors = contestedAnchors(mapId, w, h);

  return {
    w,
    h,
    mapId,
    heights,
    terrainBlocked,
    surfaces,
    sites: {
      playerFoundry: playerCell,
      aiFoundry: aiCell,
      nodes,
      props,
      decor,
      features,
      relicAnchors,
      resonantPads,
    },
  };
}

export function sampleHeight(heights: Float32Array, x: number, z: number, w: number = MAP_W, h: number = MAP_H): number {
  const x0 = clamp(Math.floor(x), 0, w);
  const z0 = clamp(Math.floor(z), 0, h);
  const x1 = clamp(x0 + 1, 0, w);
  const z1 = clamp(z0 + 1, 0, h);
  const tx = x - Math.floor(x);
  const tz = z - Math.floor(z);
  const stride = w + 1;
  const h00 = heights[z0 * stride + x0];
  const h10 = heights[z0 * stride + x1];
  const h01 = heights[z1 * stride + x0];
  const h11 = heights[z1 * stride + x1];
  const a = h00 + (h10 - h00) * tx;
  const b = h01 + (h11 - h01) * tx;
  return a + (b - a) * tz;
}

function rawBiomeHeight(x: number, z: number, seed: number, mapId: MapId, w: number, h: number): number {
  const sx = seed * 0.017;
  if (mapId === 'grand-frontier') {
    const nx = x / w;
    const nz = z / h;
    const cdx = nx - 0.5;
    const cdz = nz - 0.5;
    const med = fbm(x * 0.022 + sx, z * 0.022 + sx * 1.7);
    const fine = fbm(x * 0.068 + sx * 1.3, z * 0.068 + sx * 0.9);
    // Gentle rolling frontier basins with a diagonal mountain spine & 3 broad passes
    let y = 0.16 + Math.pow(med, 1.1) * 1.05 + (fine - 0.5) * 0.24;
    const spine = Math.exp(-((cdx + cdz * 0.35) ** 2) / 0.0042) * 0.92;
    const passA = Math.exp(-((cdz + 0.28) ** 2) / 0.0036);
    const passB = Math.exp(-(cdz ** 2) / 0.0048);
    const passC = Math.exp(-((cdz - 0.28) ** 2) / 0.0036);
    y += spine * (1 - Math.min(0.95, (passA + passB + passC) * 0.95));
    // Flanking mesa plateaus for tactical high ground
    const plateauA = Math.exp(-((cdx + 0.22) ** 2 + (cdz - 0.18) ** 2) / 0.018) * 0.55;
    const plateauB = Math.exp(-((cdx - 0.22) ** 2 + (cdz + 0.18) ** 2) / 0.018) * 0.55;
    return Math.max(0.08, Math.min(1.85, y + plateauA + plateauB));
  }

  const isScaled = w !== 40 || h !== 40;
  const ux = isScaled ? (x / w) * 40 : x;
  const uz = isScaled ? (z / h) * 40 : z;
  const n = isScaled
    ? fbm(ux * 0.085 + sx, uz * 0.085 + sx * 1.7) * 0.65 + fbm(x * 0.055 + sx * 1.3, z * 0.055 + sx * 0.9) * 0.35
    : fbm(x * 0.085 + sx, z * 0.085 + sx * 1.7);
  const dx = ux - 20;
  const dz = uz - 20;

  if (mapId === 'twin-spires') {
    let ht = Math.pow(n, 1.15) * 0.95;
    // Tall central massif splitting the mesa into twin northern/southern lanes
    const coreDist = Math.hypot(dx / 5.2, dz / 5.4);
    const massif = Math.exp(-(coreDist * coreDist) * 1.15) * 2.1;
    ht += massif;
    // Side tactical high-ground perches overlooking each lane
    const perchA = Math.exp(-((dx + 8) ** 2 + (dz - 10) ** 2) / 14) * 0.72;
    const perchB = Math.exp(-((dx - 8) ** 2 + (dz + 10) ** 2) / 14) * 0.72;
    return Math.max(0, ht + perchA + perchB);
  }

  if (mapId === 'frost-rift') {
    // Diagonal glacial chasm flanked by elevated frost shelves and three narrow bridges
    const diag = Math.abs(dx + dz) / Math.SQRT2;
    const chasm = Math.exp(-(diag * diag) / 18) * 0.55;
    const shelf = smooth(clamp((diag - 5.5) / 6.5, 0, 1)) * 0.72;
    const ridgeA = Math.exp(-((dx - 7) ** 2 + (dz + 7) ** 2) / 22) * 0.85;
    const ridgeB = Math.exp(-((dx + 7) ** 2 + (dz - 7) ** 2) / 22) * 0.85;
    return Math.max(0.05, Math.pow(n, 1.15) * 0.65 + shelf + ridgeA + ridgeB - chasm);
  }

  if (mapId === 'sun-basin') {
    // Sunken terraced caldera bowl surrounded by elevated outer rim plateaus
    const r = Math.hypot(dx, dz);
    const rim = smooth(clamp((r - 8.5) / 6.5, 0, 1)) * 0.85;
    let ht = Math.pow(n, 1.1) * 0.72 + rim;
    // Carve 4 broad ramp channels into the caldera
    const ramp1 = Math.exp(-((dx - dz) ** 2) / 18) * 0.45;
    const ramp2 = Math.exp(-((dx + dz) ** 2) / 18) * 0.45;
    ht = Math.max(0.08, ht - (ramp1 + ramp2) * smooth(clamp((r - 7) / 8, 0, 1)));
    return ht;
  }

  if (mapId === 'mirror-atoll') {
    // Shallow shimmering lagoon (y ~ 0.18..0.28) with dry corner islands, central sanctuary & winding stone causeways
    let ht = 0.17 + Math.pow(n, 1.2) * 0.14;
    const cornerA = Math.exp(-((ux - 6.5) ** 2 + (uz - 6.5) ** 2) / 56) * 0.52;
    const cornerB = Math.exp(-((ux - 33.5) ** 2 + (uz - 33.5) ** 2) / 56) * 0.52;
    const centerIsle = Math.exp(-(dx * dx + dz * dz) / 22) * 0.44;
    // Central diagonal causeway
    const diagDist = Math.abs(dx - dz) / Math.SQRT2;
    const midCauseway = Math.exp(-(diagDist * diagDist) / 4.2) * 0.34;
    // Twin curved stepping-stone flank islands
    const sideIsleA = Math.exp(-((dx + 9) ** 2 + (dz - 9) ** 2) / 24) * 0.48;
    const sideIsleB = Math.exp(-((dx - 9) ** 2 + (dz + 9) ** 2) / 24) * 0.48;
    const outerArcA = Math.exp(-((ux - 19) ** 2 / 44 + (uz - 7.5) ** 2 / 7)) * 0.36;
    const outerArcB = Math.exp(-((ux - 21) ** 2 / 44 + (uz - 32.5) ** 2 / 7)) * 0.36;
    ht += Math.max(cornerA, cornerB, centerIsle, midCauseway, sideIsleA, sideIsleB, outerArcA, outerArcB);
    return Math.max(0.12, Math.min(0.88, ht));
  }

  if (mapId === 'stepped-quarry') {
    // Crisp 3-tier amphitheater quarry: sunken central pit (0.14) -> mid terrace (0.68) -> outer quarry rim (1.24)
    const r = Math.hypot(dx, dz);
    const tier1 = smooth(clamp((r - 5.6) / 1.15, 0, 1));
    const tier2 = smooth(clamp((r - 12.2) / 1.15, 0, 1));
    const overlookA = smooth(clamp((5.2 - Math.hypot(dx + 8, dz - 8)) / 1.1, 0, 1)) * 0.56;
    const overlookB = smooth(clamp((5.2 - Math.hypot(dx - 8, dz + 8)) / 1.1, 0, 1)) * 0.56;
    const micro = (n - 0.5) * 0.06;
    return Math.max(0.1, Math.min(1.42, 0.14 + tier1 * 0.54 + tier2 * 0.54 + Math.max(overlookA, overlookB) + micro));
  }

  if (mapId === 'sandbox-mesa') {
    // Open sunlit practice plateau with gentle rolling overlooks and plenty of buildable ground
    const ridge = Math.exp(-((dx * dx + dz * dz) / 90)) * 0.24;
    const perchA = Math.exp(-((dx + 10) ** 2 + (dz - 10) ** 2) / 18) * 0.62;
    const perchB = Math.exp(-((dx - 10) ** 2 + (dz + 10) ** 2) / 18) * 0.62;
    return Math.max(0.12, Math.pow(n, 1.15) * 0.55 + ridge + perchA + perchB);
  }

  // 'shattered-mesa': central sandstone rift with passable mid corridor and high flanking mesas
  let ht = Math.pow(n, 1.2) * 1.15;
  const ridgeX = dx / 2.25;
  const ridge = Math.exp(-(ridgeX * ridgeX));
  const gapZ = dz / 3.4;
  const gap = Math.exp(-(gapZ * gapZ));
  ht += ridge * 0.88 * (1 - gap * 0.92);
  const shelf = Math.exp(-((dx + 5) ** 2 + (dz - 8) ** 2) / 18) * 0.65;
  return Math.max(0, ht + shelf);
}

function flattenDisc(heights: Float32Array, cx: number, cz: number, radius: number, w: number, h: number): void {
  const stride = w + 1;
  const r2 = radius + 1.5;
  const xMin = Math.max(0, Math.floor(cx - r2));
  const xMax = Math.min(w, Math.ceil(cx + r2));
  const zMin = Math.max(0, Math.floor(cz - r2));
  const zMax = Math.min(h, Math.ceil(cz + r2));
  let sum = 0;
  let count = 0;
  for (let z = zMin; z <= zMax; z++) {
    for (let x = xMin; x <= xMax; x++) {
      if (Math.hypot(x - cx, z - cz) <= radius) {
        sum += heights[z * stride + x];
        count++;
      }
    }
  }
  const avg = count ? sum / count : 0.4;
  for (let z = zMin; z <= zMax; z++) {
    for (let x = xMin; x <= xMax; x++) {
      const d = Math.hypot(x - cx, z - cz);
      if (d <= radius) heights[z * stride + x] = avg;
      else if (d < r2) {
        const t = (d - radius) / (r2 - radius);
        const i = z * stride + x;
        heights[i] = avg * (1 - t) + heights[i] * t;
      }
    }
  }
}

function recomputeBlocked(heights: Float32Array, blocked: Uint8Array, w: number, h: number): void {
  blocked.fill(0);
  const stride = w + 1;
  for (let z = 0; z < h; z++) {
    const r0 = z * stride;
    const r1 = (z + 1) * stride;
    const brow = z * w;
    for (let x = 0; x < w; x++) {
      const h00 = heights[r0 + x];
      const h10 = heights[r0 + x + 1];
      const h01 = heights[r1 + x];
      const h11 = heights[r1 + x + 1];
      const max = Math.max(h00, h10, h01, h11);
      const min = Math.min(h00, h10, h01, h11);
      if (max - min > SLOPE_LIMIT) blocked[brow + x] = 1;
    }
  }
}

function carveSymmetricWaypoints(heights: Float32Array, blocked: Uint8Array, w: number, h: number, pts: { x: number; z: number }[]): void {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    carveSegmentSymmetric(heights, blocked, w, h, a.x, a.z, b.x, b.z);
  }
  recomputeBlocked(heights, blocked, w, h);
}

/** Guarantee a symmetric navigable route between the two claims if terrain slopes would block A*. */
function carveSymmetricCorridor(
  heights: Float32Array,
  blocked: Uint8Array,
  w: number,
  h: number,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
): void {
  if (reachable(blocked, w, h, x0, z0, x1, z1)) return;
  carveSegmentSymmetric(heights, blocked, w, h, x0, z0, x1, z1);
  recomputeBlocked(heights, blocked, w, h);
}

/** Always grade a symmetric walkable ramp between two points (for stepped quarry staircases). */
function carveRampSymmetric(heights: Float32Array, w: number, h: number, x0: number, z0: number, x1: number, z1: number): void {
  const stride = w + 1;
  const cx0 = clamp(x0, 0, w);
  const cz0 = clamp(z0, 0, h);
  const cx1 = clamp(x1, 0, w);
  const cz1 = clamp(z1, 0, h);
  const h0 = heights[cz0 * stride + cx0];
  const h1 = heights[cz1 * stride + cx1];
  const steps = Math.max(Math.abs(cx1 - cx0), Math.abs(cz1 - cz0));
  for (let i = 0; i <= steps; i++) {
    const t = steps === 0 ? 0 : i / steps;
    const x = Math.round(cx0 + (cx1 - cx0) * t);
    const z = Math.round(cz0 + (cz1 - cz0) * t);
    const ht = h0 + (h1 - h0) * t;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const vx = x + dx;
        const vz = z + dz;
        if (vx < 0 || vz < 0 || vx > w || vz > h) continue;
        heights[vz * stride + vx] = ht;
        heights[(h - vz) * stride + (w - vx)] = ht;
      }
    }
  }
}

function carveSegmentSymmetric(
  heights: Float32Array,
  blocked: Uint8Array,
  w: number,
  h: number,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
): void {
  if (reachable(blocked, w, h, x0, z0, x1, z1)) return;
  const stride = w + 1;
  const h0 = heights[z0 * stride + x0];
  const h1 = heights[z1 * stride + x1];
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0));
  for (let i = 0; i <= steps; i++) {
    const t = steps === 0 ? 0 : i / steps;
    const x = Math.round(x0 + (x1 - x0) * t);
    const z = Math.round(z0 + (z1 - z0) * t);
    const ht = h0 + (h1 - h0) * t;
    for (let dz = -1; dz <= 2; dz++) {
      for (let dx = -1; dx <= 2; dx++) {
        const vx = x + dx;
        const vz = z + dz;
        if (vx < 0 || vz < 0 || vx > w || vz > h) continue;
        heights[vz * stride + vx] = ht;
        heights[(h - vz) * stride + (w - vx)] = ht;
      }
    }
  }
}

function reachable(blocked: Uint8Array, w: number, h: number, x0: number, z0: number, x1: number, z1: number): boolean {
  const total = w * h;
  const seen = new Uint8Array(total);
  const q = new Int32Array(total);
  const start = z0 * w + x0;
  const goal = z1 * w + x1;
  if (start < 0 || start >= total || goal < 0 || goal >= total) return false;
  let head = 0;
  let tail = 0;
  q[tail++] = start;
  seen[start] = 1;
  while (head < tail) {
    const cur = q[head++];
    if (cur === goal) return true;
    const x = cur % w;
    const z = (cur / w) | 0;
    if (x + 1 < w) {
      const ni = cur + 1;
      if (!seen[ni] && !blocked[ni]) { seen[ni] = 1; q[tail++] = ni; }
    }
    if (x > 0) {
      const ni = cur - 1;
      if (!seen[ni] && !blocked[ni]) { seen[ni] = 1; q[tail++] = ni; }
    }
    if (z + 1 < h) {
      const ni = cur + w;
      if (!seen[ni] && !blocked[ni]) { seen[ni] = 1; q[tail++] = ni; }
    }
    if (z > 0) {
      const ni = cur - w;
      if (!seen[ni] && !blocked[ni]) { seen[ni] = 1; q[tail++] = ni; }
    }
  }
  return false;
}

/** Places rotationally symmetric base & contested veins with matching seeded amounts per pair. */
function placeBalancedNodes(blocked: Uint8Array, seed: number, mapId: MapId, w: number, h: number): TerrainMap['sites']['nodes'] {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const amountRng = mulberry32(seed ^ 0x517cc1b7);
  const jx = (span: number) => Math.round((rng() - 0.5) * span);
  const isDefault = w === 40 && h === 40;
  const sx = w / 40;
  const sz = h / 40;

  // Player-half wishes (each automatically spawns an exact 180-degree mirrored AI twin with identical amount).
  const homeHalf: { kind: ResourceKind; x: number; z: number }[] = [
    { kind: 'shard', x: 12, z: 6 },
    { kind: 'shard', x: 6, z: 13 },
    { kind: 'flux', x: 14, z: 13 },
    { kind: 'cinder', x: 16, z: 7 },
  ];

  // Biome-flavored mid-map expansion & contested pairs (mirrored around map center for total balance).
  const baseMidHalf: { kind: ResourceKind; x: number; z: number }[] =
    mapId === 'twin-spires'
      ? [
          { kind: 'shard', x: 18 + jx(2), z: 6 + jx(2) },
          { kind: 'flux', x: 10 + jx(2), z: 22 + jx(2) },
          { kind: 'cinder', x: 15 + jx(2), z: 13 + jx(2) },
        ]
      : mapId === 'sun-basin'
        ? [
            { kind: 'cinder', x: 15 + jx(2), z: 19 + jx(2) },
            { kind: 'cinder', x: 19 + jx(2), z: 15 + jx(2) },
            { kind: 'shard', x: 12 + jx(2), z: 23 + jx(2) },
            { kind: 'flux', x: 22 + jx(2), z: 12 + jx(2) },
          ]
        : mapId === 'frost-rift'
          ? [
              { kind: 'shard', x: 17 + jx(2), z: 11 + jx(2) },
              { kind: 'flux', x: 11 + jx(2), z: 19 + jx(2) },
              { kind: 'cinder', x: 16 + jx(2), z: 22 + jx(2) },
            ]
          : mapId === 'mirror-atoll'
            ? [
                { kind: 'shard', x: 18 + jx(2), z: 7 + jx(2) },
                { kind: 'flux', x: 11 + jx(2), z: 27 + jx(2) },
                { kind: 'cinder', x: 14 + jx(2), z: 15 + jx(2) },
              ]
            : mapId === 'stepped-quarry'
              ? [
                  { kind: 'shard', x: 18 + jx(2), z: 8 + jx(2) },
                  { kind: 'flux', x: 11 + jx(2), z: 25 + jx(2) },
                  { kind: 'cinder', x: 14 + jx(2), z: 16 + jx(2) },
                ]
              : mapId === 'sandbox-mesa'
                ? [
                    { kind: 'shard', x: 15, z: 10 },
                    { kind: 'flux', x: 11, z: 18 },
                    { kind: 'cinder', x: 18, z: 15 },
                    { kind: 'shard', x: 19, z: 22 },
                  ]
                : [
                    { kind: 'shard', x: 18, z: 18 },
                    { kind: 'flux', x: 20, z: 22 },
                    { kind: 'cinder', x: 15, z: 23 },
                  ];

  const midHalf = isDefault
    ? baseMidHalf
    : baseMidHalf.map((n) => ({
        kind: n.kind,
        x: clamp(Math.round(n.x * sx), 6, w - 8),
        z: clamp(Math.round(n.z * sz), 6, h - 8),
      }));

  if (!isDefault) {
    const extraPairs = w >= 512 ? 18 : w >= 128 ? 8 : 3;
    const kinds: ResourceKind[] = ['shard', 'flux', 'cinder'];
    for (let i = 0; i < extraPairs; i++) {
      const fx = 0.16 + rng() * 0.62;
      const fz = 0.16 + rng() * 0.62;
      midHalf.push({
        kind: kinds[i % 3],
        x: clamp(Math.round(fx * w), 8, w - 10),
        z: clamp(Math.round(fz * h), 8, h - 10),
      });
    }
  }

  const placed: TerrainMap['sites']['nodes'] = [];
  const occupied = blocked.slice();

  const occupyPad = (cx: number, cz: number) => {
    for (let dz = 0; dz < 2; dz++) {
      for (let dx = 0; dx < 2; dx++) {
        occupied[(cz + dz) * w + (cx + dx)] = 1;
      }
    }
  };

  for (const wish of [...homeHalf, ...midHalf]) {
    const spot = findSymmetricPairPad(occupied, w, h, wish.x, wish.z, 2, rng);
    if (!spot) continue;
    const mx = w - 2 - spot.x;
    const mz = h - 2 - spot.z;
    const variance = 0.8 + amountRng() * 0.4;
    const amount = Math.round(NODE_AMOUNT[wish.kind] * variance);
    occupyPad(spot.x, spot.z);
    placed.push({ kind: wish.kind, x: spot.x, z: spot.z, amount });
    if (mx !== spot.x || mz !== spot.z) {
      occupyPad(mx, mz);
      placed.push({ kind: wish.kind, x: mx, z: mz, amount });
    }
  }
  return placed;
}

function findSymmetricPairPad(
  blocked: Uint8Array,
  w: number,
  h: number,
  x: number,
  z: number,
  size: number,
  rng: () => number,
): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let bestScore = Infinity;
  for (let dz = -8; dz <= 8; dz++) {
    for (let dx = -8; dx <= 8; dx++) {
      const cx = x + dx;
      const cz = z + dz;
      const mx = w - size - cx;
      const mz = h - size - cz;
      // Do not allow mirror pair to overlap each other
      if (Math.abs(cx - mx) < size + 2 && Math.abs(cz - mz) < size + 2) continue;
      if (!padFree(blocked, w, h, cx, cz, size) || !padFree(blocked, w, h, mx, mz, size)) continue;
      const score = dx * dx + dz * dz + rng() * 0.35;
      if (score < bestScore) {
        bestScore = score;
        best = { x: cx, z: cz };
      }
    }
  }
  return best;
}

function padFree(blocked: Uint8Array, w: number, h: number, x: number, z: number, size: number): boolean {
  if (x < 1 || z < 1 || x + size >= w - 1 || z + size >= h - 1) return false;
  for (let dz = -1; dz <= size; dz++) {
    for (let dx = -1; dx <= size; dx++) {
      const cx = x + dx;
      const cz = z + dz;
      if (cx < 0 || cz < 0 || cx >= w || cz >= h) return false;
      if (blocked[cz * w + cx]) return false;
    }
  }
  return true;
}

function contestedAnchors(mapId: MapId, w: number, h: number): { x: number; z: number }[] {
  const base: { x: number; z: number }[] =
    mapId === 'twin-spires'
      ? [
          { x: 19, z: 7 },
          { x: 19, z: 31 },
          { x: 10, z: 26 },
          { x: 28, z: 12 },
          { x: 12, z: 19 },
          { x: 26, z: 19 },
        ]
      : mapId === 'frost-rift'
        ? [
            { x: 19, z: 19 },
            { x: 10, z: 28 },
            { x: 28, z: 10 },
            { x: 15, z: 23 },
            { x: 23, z: 15 },
            { x: 11, z: 17 },
            { x: 27, z: 21 },
          ]
        : mapId === 'sun-basin'
          ? [
              { x: 19, z: 19 },
              { x: 13, z: 20 },
              { x: 25, z: 18 },
              { x: 19, z: 13 },
              { x: 19, z: 25 },
              { x: 11, z: 27 },
              { x: 27, z: 11 },
            ]
          : mapId === 'mirror-atoll'
            ? [
                { x: 19, z: 19 },
                { x: 11, z: 28 },
                { x: 28, z: 11 },
                { x: 19, z: 8 },
                { x: 20, z: 31 },
                { x: 14, z: 14 },
                { x: 25, z: 25 },
              ]
            : mapId === 'stepped-quarry'
              ? [
                  { x: 19, z: 19 },
                  { x: 12, z: 27 },
                  { x: 27, z: 12 },
                  { x: 19, z: 9 },
                  { x: 20, z: 30 },
                  { x: 14, z: 20 },
                  { x: 25, z: 19 },
                ]
              : [
                  { x: 19, z: 19 },
                  { x: 12, z: 25 },
                  { x: 26, z: 13 },
                  { x: 15, z: 20 },
                  { x: 23, z: 18 },
                  { x: 17, z: 12 },
                  { x: 21, z: 26 },
                ];
  if (w === 40 && h === 40) return base;
  const sx = w / 40;
  const sz = h / 40;
  return base.map((p) => ({ x: Math.round(p.x * sx), z: Math.round(p.z * sz) }));
}

function placeBiomeProps(
  blocked: Uint8Array,
  heights: Float32Array,
  nodes: TerrainMap['sites']['nodes'],
  seed: number,
  mapId: MapId,
  w: number,
  h: number,
): PropSite[] {
  const rng = mulberry32(seed ^ 0x3c6ef372);
  const props: PropSite[] = [];
  const candidates: { x: number; z: number }[] = [];
  const isDefault = w === 40 && h === 40;
  const step = Math.max(2, Math.floor(w / 24));
  const midX = w * 0.5;
  const midZ = h * 0.5;
  const moundR = 6 * (w / 40);
  for (let z = 2; z < h - 2; z += step) {
    for (let x = 2; x < w - 2; x += step) {
      if (x < 10 && z < 10) continue;
      if (x > w - 10 && z > h - 10) continue;
      const cellBlocked = blocked[z * w + x] === 1;
      const edgeCliff = x <= 3 || z <= 3 || x >= w - 4 || z >= h - 4;
      const highMound = mapId === 'twin-spires' && Math.hypot(x - midX, z - midZ) < moundR;
      if (!cellBlocked && !edgeCliff && !highMound) continue;
      const nearNode = nodes.some((n) => Math.hypot(n.x + 1 - (x + 0.5), n.z + 1 - (z + 0.5)) < 2.6);
      if (nearNode) continue;
      candidates.push({ x: x + 0.5, z: z + 0.5 });
    }
  }
  const maxProps = isDefault ? 36 : Math.min(240, Math.round(36 * Math.sqrt((w * h) / 1600)));
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  for (const c of candidates.slice(0, maxProps)) {
    const ht = sampleHeight(heights, c.x, c.z, w, h);
    if (ht < 0.05) continue;
    props.push({
      x: c.x,
      z: c.z,
      scale: 0.75 + rng() * 0.65,
      rot: rng() * Math.PI * 2,
    });
  }
  return props;
}

/** Places ~30% interactive symmetric landscape features (renewable flora/fauna + dormant Wardens). */
function placeBalancedFeatures(
  blocked: Uint8Array,
  nodes: TerrainMap['sites']['nodes'],
  seed: number,
  mapId: MapId,
  w: number,
  h: number,
): FeatureSite[] {
  const rng = mulberry32(seed ^ 0x7f4a7c15);
  const occupied = blocked.slice();
  const isDefault = w === 40 && h === 40;
  // Reserve Foundry aprons and node footprints
  for (let z = 3; z < 10; z++) {
    for (let x = 3; x < 10; x++) {
      occupied[z * w + x] = 1;
      occupied[(h - 1 - z) * w + (w - 1 - x)] = 1;
    }
  }
  for (const n of nodes) {
    for (let dz = -1; dz <= 2; dz++) {
      for (let dx = -1; dx <= 2; dx++) {
        const cx = clamp(n.x + dx, 0, w - 1);
        const cz = clamp(n.z + dz, 0, h - 1);
        occupied[cz * w + cx] = 1;
      }
    }
  }
  const wishes: { kind: MapFeatureKind; x: number; z: number }[] = [
    { kind: 'bloom', x: 11, z: 10 },
    { kind: 'beetle', x: 16, z: 12 },
    { kind: 'warden', x: 12, z: 22 },
  ];
  if (mapId === 'sun-basin') wishes.push({ kind: 'bloom', x: 17, z: 22 });
  else if (mapId === 'twin-spires') wishes.push({ kind: 'beetle', x: 18, z: 9 });
  else if (mapId === 'frost-rift') wishes.push({ kind: 'bloom', x: 14, z: 18 });
  else if (mapId === 'mirror-atoll') wishes.push({ kind: 'bloom', x: 11, z: 27 });
  else if (mapId === 'stepped-quarry') wishes.push({ kind: 'beetle', x: 18, z: 9 });

  if (!isDefault) {
    const extraPairs = w >= 512 ? 11 : w >= 128 ? 5 : 2;
    const kinds: MapFeatureKind[] = ['bloom', 'beetle', 'warden'];
    for (let i = 0; i < extraPairs; i++) {
      wishes.push({
        kind: kinds[i % 3],
        x: clamp(Math.round((0.12 + rng() * 0.65) * w), 10, w - 12),
        z: clamp(Math.round((0.12 + rng() * 0.65) * h), 10, h - 12),
      });
    }
  }

  const features: FeatureSite[] = [];
  for (const wish of wishes) {
    if (features.length >= 36) break;
    const spot = findSymmetricPairPad(occupied, w, h, wish.x, wish.z, 1, rng);
    if (!spot) continue;
    const mx = w - 1 - spot.x;
    const mz = h - 1 - spot.z;
    occupied[spot.z * w + spot.x] = 1;
    occupied[mz * w + mx] = 1;
    features.push({ kind: wish.kind, cx: spot.x, cz: spot.z });
    if (mx !== spot.x || mz !== spot.z) features.push({ kind: wish.kind, cx: mx, cz: mz });
  }
  return features;
}

/** Places non-interactive biome ground dressing (rocks, flora tufts, leafy shrubs & trees) away from paths/nodes. */
function placeBiomeDecor(
  blocked: Uint8Array,
  heights: Float32Array,
  nodes: TerrainMap['sites']['nodes'],
  features: FeatureSite[],
  seed: number,
  w: number,
  h: number,
): DecorSite[] {
  const rng = mulberry32(seed ^ 0x243f6a88);
  const candidates: DecorSite[] = [];
  const isDefault = w === 40 && h === 40;
  const step = Math.max(2, Math.floor(w / 32));
  const addSite = (x: number, z: number, out: DecorSite[]) => {
    if (x < 2 || z < 2 || x >= w - 2 || z >= h - 2) return;
    if (blocked[z * w + x]) return;
    if (x < 9 && z < 9) return;
    if (x > w - 9 && z > h - 9) return;
    const wx = x + 0.2 + rng() * 0.6;
    const wz = z + 0.2 + rng() * 0.6;
    if (nodes.some((n) => Math.hypot(n.x + 1 - wx, n.z + 1 - wz) < 2.2)) return;
    if (features.some((f) => Math.hypot(f.cx + 0.5 - wx, f.cz + 0.5 - wz) < 1.8)) return;
    if (sampleHeight(heights, wx, wz, w, h) < 0.05) return;
    const r = rng();
    const kind: DecorSite['kind'] = r < 0.32 ? 'bush' : r < 0.52 ? 'tree' : r < 0.78 ? 'tuft' : 'rock';
    out.push({
      kind,
      x: wx,
      z: wz,
      scale: kind === 'tree' ? 0.78 + rng() * 0.48 : 0.65 + rng() * 0.55,
      rot: rng() * Math.PI * 2,
    });
  };

  for (let z = 2; z < h - 2; z += step) {
    for (let x = 2; x < w - 2; x += step) {
      addSite(x, z, candidates);
    }
  }
  const maxDecor = isDefault ? 86 : Math.min(720, Math.round(86 * Math.sqrt((w * h) / 1600)));
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  if (isDefault) return candidates.slice(0, maxDecor);

  // Ensure both starting bases have immediate lush ground dressing on large maps.
  const baseDecor: DecorSite[] = [];
  for (let z = 4; z < 36; z += 4) {
    for (let x = 4; x < 36; x += 4) {
      addSite(x, z, baseDecor);
      addSite(w - 1 - x, h - 1 - z, baseDecor);
    }
  }
  const cap = Math.max(0, maxDecor - baseDecor.length);
  return [...baseDecor.slice(0, maxDecor), ...candidates.slice(0, cap)];
}

/** Paint rotationally symmetric terrain surfaces: Ancient Causeways, Scree flanks, and Resonant Glass Pads. */
function buildSurfaces(
  blocked: Uint8Array,
  heights: Float32Array,
  nodes: TerrainMap['sites']['nodes'],
  mapId: MapId,
  w: number,
  h: number,
): { surfaces: Uint8Array; resonantPads: { x: number; z: number }[] } {
  const surfaces = new Uint8Array(w * h);
  const sx = w / 40;
  const sz = h / 40;
  const scalePt = (p: [number, number]): [number, number] => [
    clamp(Math.round(p[0] * sx), 1, w - 2),
    clamp(Math.round(p[1] * sz), 1, h - 2),
  ];
  const markSym = (x: number, z: number, kind: number) => {
    if (x < 1 || z < 1 || x >= w - 1 || z >= h - 1) return;
    const mx = w - 1 - x;
    const mz = h - 1 - z;
    if (!blocked[z * w + x]) surfaces[z * w + x] = kind;
    if (!blocked[mz * w + mx]) surfaces[mz * w + mx] = kind;
  };
  const paintRoad = (pts: readonly [number, number][], halfWidth = 1) => {
    const scaled = w === 40 && h === 40 ? pts : pts.map(scalePt);
    for (let i = 0; i < scaled.length - 1; i++) {
      const [x0, z0] = scaled[i];
      const [x1, z1] = scaled[i + 1];
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0));
      for (let s = 0; s <= steps; s++) {
        const t = steps === 0 ? 0 : s / steps;
        const cx = Math.round(x0 + (x1 - x0) * t);
        const cz = Math.round(z0 + (z1 - z0) * t);
        for (let dz = -halfWidth; dz <= halfWidth; dz++) {
          for (let dx = -halfWidth; dx <= halfWidth; dx++) {
            if (Math.abs(dx) + Math.abs(dz) > halfWidth + 1) continue;
            const px = cx + dx;
            const pz = cz + dz;
            // Don't paint inside Foundry starting aprons
            if ((px < 9 && pz < 9) || (px > w - 10 && pz > h - 10)) continue;
            markSym(px, pz, SURFACE_CAUSEWAY);
          }
        }
      }
    }
  };

  // 1. Ancient Causeways guiding natural lanes for each biome
  if (mapId === 'twin-spires') {
    paintRoad([[8, 8], [18, 7], [30, 10], [32, 32]], 1);
  } else if (mapId === 'frost-rift') {
    paintRoad([[8, 8], [20, 20], [32, 32]], 1);
    paintRoad([[8, 8], [19, 8], [31, 10]], 0);
  } else if (mapId === 'mirror-atoll') {
    paintRoad([[8, 8], [20, 20], [32, 32]], 1);
    // Dry high-ground island rings
    const step = w > 128 ? 2 : 1;
    for (let z = 3; z < h - 3; z += step) {
      for (let x = 3; x < w - 3; x += step) {
        if ((x < 9 && z < 9) || (x > w - 10 && z > h - 10)) continue;
        if (!blocked[z * w + x] && sampleHeight(heights, x + 0.5, z + 0.5, w, h) >= 0.45) {
          markSym(x, z, SURFACE_CAUSEWAY);
        }
      }
    }
  } else if (mapId === 'stepped-quarry') {
    paintRoad([[8, 8], [16, 16], [20, 20]], 1);
    paintRoad([[9, 20], [16, 20]], 1);
    paintRoad([[20, 9], [20, 16]], 1);
  } else {
    paintRoad([[8, 8], [20, 20], [32, 32]], 1);
  }

  // 2. Symmetric Basalt Scree / Deep Drift shortcut patches on off-lane flanks
  const baseScree: [number, number] =
    mapId === 'twin-spires'
      ? [14, 24]
      : mapId === 'frost-rift'
        ? [13, 25]
        : mapId === 'mirror-atoll'
          ? [14, 21]
          : [13, 25];
  const screeCenter = w === 40 && h === 40 ? baseScree : scalePt(baseScree);
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (dx * dx + dz * dz > 5) continue;
      const scx = screeCenter[0] + dx;
      const scz = screeCenter[1] + dz;
      if (scx < 1 || scz < 1 || scx >= w - 1 || scz >= h - 1) continue;
      const nearNode = nodes.some((n) => Math.hypot(n.x + 1 - (scx + 0.5), n.z + 1 - (scz + 0.5)) < 2.2);
      if (nearNode || surfaces[scz * w + scx] === SURFACE_CAUSEWAY) continue;
      markSym(scx, scz, SURFACE_SCREE);
    }
  }

  // 3. Symmetric Resonant Glass Pads (high-value flank scouting perches)
  const basePad: [number, number] =
    mapId === 'twin-spires'
      ? [11, 29]
      : mapId === 'mirror-atoll'
        ? [11, 28]
        : mapId === 'stepped-quarry'
          ? [11, 27]
          : [11, 28];
  const padWish = w === 40 && h === 40 ? basePad : scalePt(basePad);
  const resonantPads: { x: number; z: number }[] = [];
  let chosen: { x: number; z: number } | null = null;
  for (let r = 0; r <= 5 && !chosen; r++) {
    for (let dz = -r; dz <= r && !chosen; dz++) {
      for (let dx = -r; dx <= r && !chosen; dx++) {
        const cx = padWish[0] + dx;
        const cz = padWish[1] + dz;
        const mx = w - 2 - cx;
        const mz = h - 2 - cz;
        if (!padFree(blocked, w, h, cx, cz, 2) || !padFree(blocked, w, h, mx, mz, 2)) continue;
        const nearNode = nodes.some((n) => Math.hypot(n.x - cx, n.z - cz) < 3.0 || Math.hypot(n.x - mx, n.z - mz) < 3.0);
        if (nearNode) continue;
        chosen = { x: cx, z: cz };
      }
    }
  }
  if (chosen) {
    for (let dz = 0; dz < 2; dz++) {
      for (let dx = 0; dx < 2; dx++) {
        markSym(chosen.x + dx, chosen.z + dz, SURFACE_RESONANT);
      }
    }
    resonantPads.push(
      { x: chosen.x + 1, z: chosen.z + 1 },
      { x: w - 1 - chosen.x, z: h - 1 - chosen.z },
    );
  }
  return { surfaces, resonantPads };
}

function fbm(x: number, y: number): number {
  let amp = 0.55;
  let sum = 0;
  let norm = 0;
  let fx = x;
  let fy = y;
  for (let i = 0; i < 4; i++) {
    sum += amp * valueNoise(fx, fy);
    norm += amp;
    amp *= 0.5;
    fx = fx * 2.03 + 11;
    fy = fy * 2.03 + 7;
  }
  return sum / norm;
}

function valueNoise(x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = smooth(x - x0);
  const ty = smooth(y - y0);
  const v00 = hash2(x0, y0);
  const v10 = hash2(x0 + 1, y0);
  const v01 = hash2(x0, y0 + 1);
  const v11 = hash2(x0 + 1, y0 + 1);
  const a = v00 + (v10 - v00) * tx;
  const b = v01 + (v11 - v01) * tx;
  return a + (b - a) * ty;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function hash2(ix: number, iy: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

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

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
