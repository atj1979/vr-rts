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

export function generateMap(seed: number, mapId: MapId = 'shattered-mesa'): TerrainMap {
  const heights = new Float32Array((MAP_W + 1) * (MAP_H + 1));
  for (let z = 0; z <= MAP_H; z++) {
    for (let x = 0; x <= MAP_W; x++) {
      // Exact 180-degree rotational symmetry ensures terrain elevation is fair for both claims on any seed.
      const hA = rawBiomeHeight(x, z, seed, mapId);
      const hB = rawBiomeHeight(MAP_W - x, MAP_H - z, seed, mapId);
      heights[z * (MAP_W + 1) + x] = (hA + hB) * 0.5;
    }
  }

  flattenDisc(heights, 6.5, 6.5, 6.5);
  flattenDisc(heights, MAP_W - 6.5, MAP_H - 6.5, 6.5);

  const terrainBlocked = new Uint8Array(MAP_W * MAP_H);
  recomputeBlocked(heights, terrainBlocked);

  const playerCell = { x: 5, z: 5 };
  const aiCell = { x: MAP_W - 8, z: MAP_H - 8 };

  if (mapId === 'twin-spires' || mapId === 'frost-rift') {
    // Carve symmetric twin north & south lanes around the central feature.
    carveSymmetricWaypoints(heights, terrainBlocked, [
      { x: 7, z: 7 },
      { x: 18, z: 7 },
      { x: 31, z: 9 },
      { x: aiCell.x + 1, z: aiCell.z + 1 },
    ]);
    if (mapId === 'frost-rift') {
      // Also carve the central glacial bridge directly across the Sun Obelisk.
      carveSymmetricCorridor(heights, terrainBlocked, playerCell.x + 1, playerCell.z + 1, aiCell.x + 1, aiCell.z + 1);
    }
  } else if (mapId === 'stepped-quarry') {
    // Carve 4 clean symmetric quarry ramp staircases linking high perimeter shelves, middle terraces, and sunken pit.
    carveRampSymmetric(heights, 9, 9, 16, 16);
    carveRampSymmetric(heights, 9, 20, 15, 20);
    carveRampSymmetric(heights, 20, 9, 20, 15);
    recomputeBlocked(heights, terrainBlocked);
    carveSymmetricCorridor(heights, terrainBlocked, playerCell.x + 1, playerCell.z + 1, aiCell.x + 1, aiCell.z + 1);
  } else {
    carveSymmetricCorridor(heights, terrainBlocked, playerCell.x + 1, playerCell.z + 1, aiCell.x + 1, aiCell.z + 1);
  }

  const nodes = placeBalancedNodes(terrainBlocked, seed, mapId);
  const features = placeBalancedFeatures(terrainBlocked, nodes, seed, mapId);
  const { surfaces, resonantPads } = buildSurfaces(terrainBlocked, heights, nodes, mapId);
  const props = placeBiomeProps(terrainBlocked, heights, nodes, seed, mapId);
  const decor = placeBiomeDecor(terrainBlocked, heights, nodes, features, seed);
  const relicAnchors = contestedAnchors(mapId);

  return {
    w: MAP_W,
    h: MAP_H,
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

export function sampleHeight(heights: Float32Array, x: number, z: number): number {
  const x0 = clamp(Math.floor(x), 0, MAP_W);
  const z0 = clamp(Math.floor(z), 0, MAP_H);
  const x1 = clamp(x0 + 1, 0, MAP_W);
  const z1 = clamp(z0 + 1, 0, MAP_H);
  const tx = x - Math.floor(x);
  const tz = z - Math.floor(z);
  const h00 = heights[z0 * (MAP_W + 1) + x0];
  const h10 = heights[z0 * (MAP_W + 1) + x1];
  const h01 = heights[z1 * (MAP_W + 1) + x0];
  const h11 = heights[z1 * (MAP_W + 1) + x1];
  const a = h00 + (h10 - h00) * tx;
  const b = h01 + (h11 - h01) * tx;
  return a + (b - a) * tz;
}

function rawBiomeHeight(x: number, z: number, seed: number, mapId: MapId): number {
  const sx = seed * 0.017;
  const n = fbm(x * 0.085 + sx, z * 0.085 + sx * 1.7);
  const dx = x - MAP_W / 2;
  const dz = z - MAP_H / 2;

  if (mapId === 'twin-spires') {
    let h = Math.pow(n, 1.15) * 0.95;
    // Tall central massif splitting the mesa into twin northern/southern lanes
    const coreDist = Math.hypot(dx / 5.2, dz / 5.4);
    const massif = Math.exp(-(coreDist * coreDist) * 1.15) * 2.1;
    h += massif;
    // Side tactical high-ground perches overlooking each lane
    const perchA = Math.exp(-((dx + 8) ** 2 + (dz - 10) ** 2) / 14) * 0.72;
    const perchB = Math.exp(-((dx - 8) ** 2 + (dz + 10) ** 2) / 14) * 0.72;
    return Math.max(0, h + perchA + perchB);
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
    let h = Math.pow(n, 1.1) * 0.72 + rim;
    // Carve 4 broad ramp channels into the caldera
    const ramp1 = Math.exp(-((dx - dz) ** 2) / 18) * 0.45;
    const ramp2 = Math.exp(-((dx + dz) ** 2) / 18) * 0.45;
    h = Math.max(0.08, h - (ramp1 + ramp2) * smooth(clamp((r - 7) / 8, 0, 1)));
    return h;
  }

  if (mapId === 'mirror-atoll') {
    // Shallow shimmering lagoon (y ~ 0.18..0.28) with dry corner islands, central sanctuary & winding stone causeways
    let h = 0.17 + Math.pow(n, 1.2) * 0.14;
    const cornerA = Math.exp(-((x - 6.5) ** 2 + (z - 6.5) ** 2) / 56) * 0.52;
    const cornerB = Math.exp(-((x - (MAP_W - 6.5)) ** 2 + (z - (MAP_H - 6.5)) ** 2) / 56) * 0.52;
    const centerIsle = Math.exp(-(dx * dx + dz * dz) / 22) * 0.44;
    // Central diagonal causeway
    const diagDist = Math.abs(dx - dz) / Math.SQRT2;
    const midCauseway = Math.exp(-(diagDist * diagDist) / 4.2) * 0.34;
    // Twin curved stepping-stone flank islands
    const sideIsleA = Math.exp(-((dx + 9) ** 2 + (dz - 9) ** 2) / 24) * 0.48;
    const sideIsleB = Math.exp(-((dx - 9) ** 2 + (dz + 9) ** 2) / 24) * 0.48;
    const outerArcA = Math.exp(-((x - 19) ** 2 / 44 + (z - 7.5) ** 2 / 7)) * 0.36;
    const outerArcB = Math.exp(-((x - 21) ** 2 / 44 + (z - 32.5) ** 2 / 7)) * 0.36;
    h += Math.max(cornerA, cornerB, centerIsle, midCauseway, sideIsleA, sideIsleB, outerArcA, outerArcB);
    return Math.max(0.12, Math.min(0.88, h));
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
  let h = Math.pow(n, 1.2) * 1.15;
  const ridgeX = dx / 2.25;
  const ridge = Math.exp(-(ridgeX * ridgeX));
  const gapZ = dz / 3.4;
  const gap = Math.exp(-(gapZ * gapZ));
  h += ridge * 0.88 * (1 - gap * 0.92);
  const shelf = Math.exp(-((dx + 5) ** 2 + (dz - 8) ** 2) / 18) * 0.65;
  return Math.max(0, h + shelf);
}

function flattenDisc(heights: Float32Array, cx: number, cz: number, radius: number): void {
  let sum = 0;
  let count = 0;
  for (let z = 0; z <= MAP_H; z++) {
    for (let x = 0; x <= MAP_W; x++) {
      if (Math.hypot(x - cx, z - cz) <= radius) {
        sum += heights[z * (MAP_W + 1) + x];
        count++;
      }
    }
  }
  const avg = count ? sum / count : 0.4;
  const r2 = radius + 1.5;
  for (let z = 0; z <= MAP_H; z++) {
    for (let x = 0; x <= MAP_W; x++) {
      const d = Math.hypot(x - cx, z - cz);
      if (d <= radius) heights[z * (MAP_W + 1) + x] = avg;
      else if (d < r2) {
        const t = (d - radius) / (r2 - radius);
        const i = z * (MAP_W + 1) + x;
        heights[i] = avg * (1 - t) + heights[i] * t;
      }
    }
  }
}

function recomputeBlocked(heights: Float32Array, blocked: Uint8Array): void {
  blocked.fill(0);
  for (let z = 0; z < MAP_H; z++) {
    for (let x = 0; x < MAP_W; x++) {
      const h00 = heights[z * (MAP_W + 1) + x];
      const h10 = heights[z * (MAP_W + 1) + x + 1];
      const h01 = heights[(z + 1) * (MAP_W + 1) + x];
      const h11 = heights[(z + 1) * (MAP_W + 1) + x + 1];
      const max = Math.max(h00, h10, h01, h11);
      const min = Math.min(h00, h10, h01, h11);
      if (max - min > SLOPE_LIMIT) blocked[z * MAP_W + x] = 1;
    }
  }
}

function carveSymmetricWaypoints(heights: Float32Array, blocked: Uint8Array, pts: { x: number; z: number }[]): void {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    carveSegmentSymmetric(heights, blocked, a.x, a.z, b.x, b.z);
  }
  recomputeBlocked(heights, blocked);
}

/** Guarantee a symmetric navigable route between the two claims if terrain slopes would block A*. */
function carveSymmetricCorridor(
  heights: Float32Array,
  blocked: Uint8Array,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
): void {
  if (reachable(blocked, x0, z0, x1, z1)) return;
  carveSegmentSymmetric(heights, blocked, x0, z0, x1, z1);
  recomputeBlocked(heights, blocked);
}

/** Always grade a symmetric walkable ramp between two points (for stepped quarry staircases). */
function carveRampSymmetric(heights: Float32Array, x0: number, z0: number, x1: number, z1: number): void {
  const h0 = heights[z0 * (MAP_W + 1) + x0];
  const h1 = heights[z1 * (MAP_W + 1) + x1];
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0));
  for (let i = 0; i <= steps; i++) {
    const t = steps === 0 ? 0 : i / steps;
    const x = Math.round(x0 + (x1 - x0) * t);
    const z = Math.round(z0 + (z1 - z0) * t);
    const h = h0 + (h1 - h0) * t;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const vx = x + dx;
        const vz = z + dz;
        if (vx < 0 || vz < 0 || vx > MAP_W || vz > MAP_H) continue;
        heights[vz * (MAP_W + 1) + vx] = h;
        heights[(MAP_H - vz) * (MAP_W + 1) + (MAP_W - vx)] = h;
      }
    }
  }
}

function carveSegmentSymmetric(
  heights: Float32Array,
  blocked: Uint8Array,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
): void {
  if (reachable(blocked, x0, z0, x1, z1)) return;
  const h0 = heights[z0 * (MAP_W + 1) + x0];
  const h1 = heights[z1 * (MAP_W + 1) + x1];
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0));
  for (let i = 0; i <= steps; i++) {
    const t = steps === 0 ? 0 : i / steps;
    const x = Math.round(x0 + (x1 - x0) * t);
    const z = Math.round(z0 + (z1 - z0) * t);
    const h = h0 + (h1 - h0) * t;
    for (let dz = -1; dz <= 2; dz++) {
      for (let dx = -1; dx <= 2; dx++) {
        const vx = x + dx;
        const vz = z + dz;
        if (vx < 0 || vz < 0 || vx > MAP_W || vz > MAP_H) continue;
        heights[vz * (MAP_W + 1) + vx] = h;
        heights[(MAP_H - vz) * (MAP_W + 1) + (MAP_W - vx)] = h;
      }
    }
  }
}

function reachable(blocked: Uint8Array, x0: number, z0: number, x1: number, z1: number): boolean {
  const seen = new Uint8Array(MAP_W * MAP_H);
  const q: number[] = [z0 * MAP_W + x0];
  seen[z0 * MAP_W + x0] = 1;
  const goal = z1 * MAP_W + x1;
  for (let qi = 0; qi < q.length; qi++) {
    const cur = q[qi];
    if (cur === goal) return true;
    const x = cur % MAP_W;
    const z = (cur / MAP_W) | 0;
    const nbs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dz] of nbs) {
      const nx = x + dx;
      const nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= MAP_W || nz >= MAP_H) continue;
      const ni = nz * MAP_W + nx;
      if (seen[ni] || blocked[ni]) continue;
      seen[ni] = 1;
      q.push(ni);
    }
  }
  return false;
}

/** Places rotationally symmetric base & contested veins with matching seeded amounts per pair. */
function placeBalancedNodes(blocked: Uint8Array, seed: number, mapId: MapId): TerrainMap['sites']['nodes'] {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const amountRng = mulberry32(seed ^ 0x517cc1b7);
  const jx = (span: number) => Math.round((rng() - 0.5) * span);

  // Player-half wishes (each automatically spawns an exact 180-degree mirrored AI twin with identical amount).
  const homeHalf: { kind: ResourceKind; x: number; z: number }[] = [
    { kind: 'shard', x: 12, z: 6 },
    { kind: 'shard', x: 6, z: 13 },
    { kind: 'flux', x: 14, z: 13 },
    { kind: 'cinder', x: 16, z: 7 },
  ];

  // Biome-flavored mid-map expansion & contested pairs (mirrored around map center for total balance).
  const midHalf: { kind: ResourceKind; x: number; z: number }[] =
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

  const placed: TerrainMap['sites']['nodes'] = [];
  const occupied = blocked.slice();

  const occupyPad = (cx: number, cz: number) => {
    for (let dz = 0; dz < 2; dz++) {
      for (let dx = 0; dx < 2; dx++) {
        occupied[(cz + dz) * MAP_W + (cx + dx)] = 1;
      }
    }
  };

  for (const wish of [...homeHalf, ...midHalf]) {
    const spot = findSymmetricPairPad(occupied, wish.x, wish.z, 2, rng);
    if (!spot) continue;
    const mx = MAP_W - 2 - spot.x;
    const mz = MAP_H - 2 - spot.z;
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
      const mx = MAP_W - size - cx;
      const mz = MAP_H - size - cz;
      // Do not allow mirror pair to overlap each other
      if (Math.abs(cx - mx) < size + 2 && Math.abs(cz - mz) < size + 2) continue;
      if (!padFree(blocked, cx, cz, size) || !padFree(blocked, mx, mz, size)) continue;
      const score = dx * dx + dz * dz + rng() * 0.35;
      if (score < bestScore) {
        bestScore = score;
        best = { x: cx, z: cz };
      }
    }
  }
  return best;
}

function padFree(blocked: Uint8Array, x: number, z: number, size: number): boolean {
  if (x < 1 || z < 1 || x + size >= MAP_W - 1 || z + size >= MAP_H - 1) return false;
  for (let dz = -1; dz <= size; dz++) {
    for (let dx = -1; dx <= size; dx++) {
      const cx = x + dx;
      const cz = z + dz;
      if (cx < 0 || cz < 0 || cx >= MAP_W || cz >= MAP_H) return false;
      if (blocked[cz * MAP_W + cx]) return false;
    }
  }
  return true;
}

function contestedAnchors(mapId: MapId): { x: number; z: number }[] {
  if (mapId === 'twin-spires') {
    return [
      { x: 19, z: 7 },
      { x: 19, z: 31 },
      { x: 10, z: 26 },
      { x: 28, z: 12 },
      { x: 12, z: 19 },
      { x: 26, z: 19 },
    ];
  }
  if (mapId === 'frost-rift') {
    return [
      { x: 19, z: 19 },
      { x: 10, z: 28 },
      { x: 28, z: 10 },
      { x: 15, z: 23 },
      { x: 23, z: 15 },
      { x: 11, z: 17 },
      { x: 27, z: 21 },
    ];
  }
  if (mapId === 'sun-basin') {
    return [
      { x: 19, z: 19 },
      { x: 13, z: 20 },
      { x: 25, z: 18 },
      { x: 19, z: 13 },
      { x: 19, z: 25 },
      { x: 11, z: 27 },
      { x: 27, z: 11 },
    ];
  }
  if (mapId === 'mirror-atoll') {
    return [
      { x: 19, z: 19 },
      { x: 11, z: 28 },
      { x: 28, z: 11 },
      { x: 19, z: 8 },
      { x: 20, z: 31 },
      { x: 14, z: 14 },
      { x: 25, z: 25 },
    ];
  }
  if (mapId === 'stepped-quarry') {
    return [
      { x: 19, z: 19 },
      { x: 12, z: 27 },
      { x: 27, z: 12 },
      { x: 19, z: 9 },
      { x: 20, z: 30 },
      { x: 14, z: 20 },
      { x: 25, z: 19 },
    ];
  }
  return [
    { x: 19, z: 19 },
    { x: 12, z: 25 },
    { x: 26, z: 13 },
    { x: 15, z: 20 },
    { x: 23, z: 18 },
    { x: 17, z: 12 },
    { x: 21, z: 26 },
  ];
}

function placeBiomeProps(
  blocked: Uint8Array,
  heights: Float32Array,
  nodes: TerrainMap['sites']['nodes'],
  seed: number,
  mapId: MapId,
): PropSite[] {
  const rng = mulberry32(seed ^ 0x3c6ef372);
  const props: PropSite[] = [];
  const candidates: { x: number; z: number }[] = [];
  for (let z = 2; z < MAP_H - 2; z += 2) {
    for (let x = 2; x < MAP_W - 2; x += 2) {
      if (x < 10 && z < 10) continue;
      if (x > MAP_W - 10 && z > MAP_H - 10) continue;
      const cellBlocked = blocked[z * MAP_W + x] === 1;
      const edgeCliff = x <= 3 || z <= 3 || x >= MAP_W - 4 || z >= MAP_H - 4;
      const highMound = mapId === 'twin-spires' && Math.hypot(x - 20, z - 20) < 6;
      if (!cellBlocked && !edgeCliff && !highMound) continue;
      const nearNode = nodes.some((n) => Math.hypot(n.x + 1 - (x + 0.5), n.z + 1 - (z + 0.5)) < 2.6);
      if (nearNode) continue;
      candidates.push({ x: x + 0.5, z: z + 0.5 });
    }
  }
  // Deterministically thin out candidates to ~36 landmarks cleanly
  const maxProps = 36;
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  for (const c of candidates.slice(0, maxProps)) {
    const h = sampleHeight(heights, c.x, c.z);
    if (h < 0.05) continue;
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
): FeatureSite[] {
  const rng = mulberry32(seed ^ 0x7f4a7c15);
  const occupied = blocked.slice();
  // Reserve Foundry aprons and node footprints
  for (let z = 3; z < 10; z++) {
    for (let x = 3; x < 10; x++) {
      occupied[z * MAP_W + x] = 1;
      occupied[(MAP_H - 1 - z) * MAP_W + (MAP_W - 1 - x)] = 1;
    }
  }
  for (const n of nodes) {
    for (let dz = -1; dz <= 2; dz++) {
      for (let dx = -1; dx <= 2; dx++) {
        const cx = clamp(n.x + dx, 0, MAP_W - 1);
        const cz = clamp(n.z + dz, 0, MAP_H - 1);
        occupied[cz * MAP_W + cx] = 1;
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

  const features: FeatureSite[] = [];
  for (const wish of wishes) {
    const spot = findSymmetricPairPad(occupied, wish.x, wish.z, 1, rng);
    if (!spot) continue;
    const mx = MAP_W - 1 - spot.x;
    const mz = MAP_H - 1 - spot.z;
    occupied[spot.z * MAP_W + spot.x] = 1;
    occupied[mz * MAP_W + mx] = 1;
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
): DecorSite[] {
  const rng = mulberry32(seed ^ 0x243f6a88);
  const candidates: DecorSite[] = [];
  for (let z = 2; z < MAP_H - 2; z += 2) {
    for (let x = 2; x < MAP_W - 2; x += 2) {
      if (blocked[z * MAP_W + x]) continue;
      if (x < 9 && z < 9) continue;
      if (x > MAP_W - 9 && z > MAP_H - 9) continue;
      const wx = x + 0.2 + rng() * 0.6;
      const wz = z + 0.2 + rng() * 0.6;
      if (nodes.some((n) => Math.hypot(n.x + 1 - wx, n.z + 1 - wz) < 2.2)) continue;
      if (features.some((f) => Math.hypot(f.cx + 0.5 - wx, f.cz + 0.5 - wz) < 1.8)) continue;
      if (sampleHeight(heights, wx, wz) < 0.05) continue;
      const r = rng();
      const kind: DecorSite['kind'] = r < 0.32 ? 'bush' : r < 0.52 ? 'tree' : r < 0.78 ? 'tuft' : 'rock';
      candidates.push({
        kind,
        x: wx,
        z: wz,
        scale: kind === 'tree' ? 0.78 + rng() * 0.48 : 0.65 + rng() * 0.55,
        rot: rng() * Math.PI * 2,
      });
    }
  }
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  return candidates.slice(0, 86);
}

/** Paint rotationally symmetric terrain surfaces: Ancient Causeways, Scree flanks, and Resonant Glass Pads. */
function buildSurfaces(
  blocked: Uint8Array,
  heights: Float32Array,
  nodes: TerrainMap['sites']['nodes'],
  mapId: MapId,
): { surfaces: Uint8Array; resonantPads: { x: number; z: number }[] } {
  const surfaces = new Uint8Array(MAP_W * MAP_H);
  const markSym = (x: number, z: number, kind: number) => {
    if (x < 1 || z < 1 || x >= MAP_W - 1 || z >= MAP_H - 1) return;
    const mx = MAP_W - 1 - x;
    const mz = MAP_H - 1 - z;
    if (!blocked[z * MAP_W + x]) surfaces[z * MAP_W + x] = kind;
    if (!blocked[mz * MAP_W + mx]) surfaces[mz * MAP_W + mx] = kind;
  };
  const paintRoad = (pts: readonly [number, number][], halfWidth = 1) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i];
      const [x1, z1] = pts[i + 1];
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
            if ((px < 9 && pz < 9) || (px > MAP_W - 10 && pz > MAP_H - 10)) continue;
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
    for (let z = 3; z < MAP_H - 3; z++) {
      for (let x = 3; x < MAP_W - 3; x++) {
        if ((x < 9 && z < 9) || (x > MAP_W - 10 && z > MAP_H - 10)) continue;
        if (!blocked[z * MAP_W + x] && sampleHeight(heights, x + 0.5, z + 0.5) >= 0.45) {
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
  const screeCenter: [number, number] =
    mapId === 'twin-spires'
      ? [14, 24]
      : mapId === 'frost-rift'
        ? [13, 25]
        : mapId === 'mirror-atoll'
          ? [14, 21]
          : [13, 25];
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (dx * dx + dz * dz > 5) continue;
      const sx = screeCenter[0] + dx;
      const sz = screeCenter[1] + dz;
      const nearNode = nodes.some((n) => Math.hypot(n.x + 1 - (sx + 0.5), n.z + 1 - (sz + 0.5)) < 2.2);
      if (nearNode || surfaces[sz * MAP_W + sx] === SURFACE_CAUSEWAY) continue;
      markSym(sx, sz, SURFACE_SCREE);
    }
  }

  // 3. Two symmetric Resonant Glass Pads (high-value flank scouting perches)
  const padWish: [number, number] =
    mapId === 'twin-spires'
      ? [11, 29]
      : mapId === 'mirror-atoll'
        ? [11, 28]
        : mapId === 'stepped-quarry'
          ? [11, 27]
          : [11, 28];
  const resonantPads: { x: number; z: number }[] = [];
  let chosen: { x: number; z: number } | null = null;
  for (let r = 0; r <= 5 && !chosen; r++) {
    for (let dz = -r; dz <= r && !chosen; dz++) {
      for (let dx = -r; dx <= r && !chosen; dx++) {
        const cx = padWish[0] + dx;
        const cz = padWish[1] + dz;
        const mx = MAP_W - 2 - cx;
        const mz = MAP_H - 2 - cz;
        if (!padFree(blocked, cx, cz, 2) || !padFree(blocked, mx, mz, 2)) continue;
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
      { x: MAP_W - 1 - chosen.x, z: MAP_H - 1 - chosen.z },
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
