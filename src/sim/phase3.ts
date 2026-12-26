/**
 * Phase 3 skirmish systems: floating shard decks, physical tether bridges,
 * and Varn Brood subterranean tunneling threats.
 * Internal sim ids stay stable.
 */

import { MAP_H, MAP_W, type MapId, type Owner } from './defs.ts';

export type DeckFocus = 'all' | 'upper' | 'mid' | 'under';

export const DECK_CYCLE: readonly DeckFocus[] = ['all', 'upper', 'mid', 'under'];

export const DECK_LABEL: Record<DeckFocus, string> = {
  all: 'Deck',
  upper: 'Upper',
  mid: 'Main',
  under: 'Under',
};

export const TETHER_COST = { shard: 40, flux: 15, cinder: 0 } as const;
export const TUNNEL_DURATION = 14;
export const TUNNEL_INTERVAL = 75;
export const TUNNEL_FIRST_AT = 95;

export interface TetherCell {
  cx: number;
  cz: number;
}

export interface TetherBridge {
  id: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  cells: TetherCell[];
  linked: boolean;
  owner: Owner | null;
}

export interface ShardDeckInfo {
  focus: Exclude<DeckFocus, 'all'>;
  x: number;
  z: number;
  y: number;
  label: string;
}

export interface BroodTunnel {
  id: number;
  startX: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  x: number;
  z: number;
  progress: number;
  duration: number;
  active: boolean;
  surfaced: boolean;
}

export interface TetherAnchorHit {
  bridge: TetherBridge;
  end: 'a' | 'b';
  x: number;
  z: number;
}

function snapWalkable(
  terrainBlocked: Uint8Array,
  avoid: readonly { x: number; z: number; r: number }[],
  prefX: number,
  prefZ: number,
  w: number,
  h: number,
): { x: number; z: number } | null {
  const clear = (x: number, z: number) => {
    if (x < 3 || z < 3 || x >= w - 3 || z >= h - 3) return false;
    if (terrainBlocked[z * w + x]) return false;
    for (const a of avoid) {
      if (Math.hypot(x + 0.5 - a.x, z + 0.5 - a.z) < a.r) return false;
    }
    return true;
  };
  for (let rad = 0; rad <= 5; rad++) {
    for (let dz = -rad; dz <= rad; dz++) {
      for (let dx = -rad; dx <= rad; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== rad) continue;
        const x = Math.round(prefX + dx);
        const z = Math.round(prefZ + dz);
        if (clear(x, z)) return { x, z };
      }
    }
  }
  return null;
}

function interiorLineCells(ax: number, az: number, bx: number, bz: number): TetherCell[] {
  const out: TetherCell[] = [];
  const seen = new Set<string>();
  const steps = Math.max(4, Math.ceil(Math.hypot(bx - ax, bz - az) * 1.5));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const cx = Math.floor(ax + (bx - ax) * t);
    const cz = Math.floor(az + (bz - az) * t);
    if ((cx === Math.floor(ax) && cz === Math.floor(az)) || (cx === Math.floor(bx) && cz === Math.floor(bz))) {
      continue;
    }
    const key = `${cx},${cz}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ cx, cz });
  }
  return out;
}

/**
 * Generates two 180-degree rotationally symmetric flank tether bridge spans per shard map.
 * Main center lanes stay clear so existing pathing and matches remain untouched until players link flanks.
 */
export function generateTetherBridges(
  _heights: Float32Array,
  terrainBlocked: Uint8Array,
  _mapId: MapId,
  sites: {
    playerFoundry: { x: number; z: number };
    aiFoundry: { x: number; z: number };
    nodes: readonly { x: number; z: number }[];
    features: readonly { cx: number; cz: number }[];
  },
  w: number = MAP_W,
  h: number = MAP_H,
): TetherBridge[] {
  const avoid: { x: number; z: number; r: number }[] = [
    { x: sites.playerFoundry.x + 1.5, z: sites.playerFoundry.z + 1.5, r: 5.5 },
    { x: sites.aiFoundry.x + 1.5, z: sites.aiFoundry.z + 1.5, r: 5.5 },
    { x: w / 2, z: h / 2, r: 4.5 },
    ...sites.nodes.map((n) => ({ x: n.x + 1, z: n.z + 1, r: 2.6 })),
    ...sites.features.map((f) => ({ x: f.cx + 0.5, z: f.cz + 0.5, r: 2.0 })),
  ];

  // Primary flank tether on lower-left sector, paired with its exact 180-degree twin.
  const prefAx = w <= 64 ? Math.round((10 / 40) * w) : 14;
  const prefAz = h <= 64 ? Math.round((23 / 40) * h) : 26;
  const baseA = snapWalkable(terrainBlocked, avoid, prefAx, prefAz, w, h) ?? { x: prefAx, z: prefAz };
  const baseB = snapWalkable(terrainBlocked, avoid, prefAx + 4, prefAz + 4, w, h) ?? { x: prefAx + 4, z: prefAz + 4 };
  if (Math.hypot(baseB.x - baseA.x, baseB.z - baseA.z) < 3) {
    baseB.x = Math.min(w - 4, baseA.x + 4);
    baseB.z = Math.min(h - 4, baseA.z + 2);
  }

  const twinA = { x: w - 1 - baseA.x, z: h - 1 - baseA.z };
  const twinB = { x: w - 1 - baseB.x, z: h - 1 - baseB.z };

  const bridges: TetherBridge[] = [];
  const specs: [{ x: number; z: number }, { x: number; z: number }][] = [
    [baseA, baseB],
    [twinA, twinB],
  ];
  specs.forEach(([pa, pb], idx) => {
    const ax = pa.x + 0.5;
    const az = pa.z + 0.5;
    const bx = pb.x + 0.5;
    const bz = pb.z + 0.5;
    const cells = interiorLineCells(ax, az, bx, bz).filter((c) => {
      for (const n of sites.nodes) {
        if (c.cx >= n.x && c.cx < n.x + 2 && c.cz >= n.z && c.cz < n.z + 2) return false;
      }
      return true;
    });
    bridges.push({
      id: idx + 1,
      ax,
      az,
      bx,
      bz,
      cells,
      linked: false,
      owner: null,
    });
  });
  return bridges;
}

/** Finds the closest unlinked tether anchor within `radius` meters of `(x, z)`. */
export function tetherAnchorHit(
  bridges: readonly TetherBridge[],
  x: number,
  z: number,
  radius = 2.6,
): TetherAnchorHit | null {
  let best: TetherAnchorHit | null = null;
  let bestD = radius;
  for (const bridge of bridges) {
    if (bridge.linked) continue;
    const da = Math.hypot(bridge.ax - x, bridge.az - z);
    if (da <= bestD) {
      bestD = da;
      best = { bridge, end: 'a', x: bridge.ax, z: bridge.az };
    }
    const db = Math.hypot(bridge.bx - x, bridge.bz - z);
    if (db <= bestD) {
      bestD = db;
      best = { bridge, end: 'b', x: bridge.bx, z: bridge.bz };
    }
  }
  return best;
}

/** Computes camera/highlight focus anchors for stacked deck views on the current heightfield. */
export function deckPointsFor(heights: Float32Array, w: number = MAP_W, h: number = MAP_H): ShardDeckInfo[] {
  let hiX = w / 2;
  let hiZ = h / 2;
  let hiY = -Infinity;
  const step = Math.max(2, Math.floor(w / 20));
  const stride = w + 1;
  for (let z = 4; z <= h - 4; z += step) {
    for (let x = 4; x <= w - 4; x += step) {
      const y = heights[z * stride + x] ?? 0;
      if (y > hiY) {
        hiY = y;
        hiX = x;
        hiZ = z;
      }
    }
  }
  return [
    { focus: 'upper', x: hiX, z: hiZ, y: Math.max(0.4, hiY), label: 'Upper Overlook' },
    { focus: 'mid', x: w / 2, z: h / 2, y: 0.35, label: 'Main Deck' },
    { focus: 'under', x: w / 2, z: h / 2, y: -1.4, label: 'Underside Hull' },
  ];
}

/** Interpolates a curved subterranean Brood tunnel heading from start to breach target. */
export function tunnelPointAt(tunnel: Pick<BroodTunnel, 'startX' | 'startZ' | 'targetX' | 'targetZ' | 'progress'>): { x: number; z: number } {
  const t = Math.max(0, Math.min(1, tunnel.progress));
  const dx = tunnel.targetX - tunnel.startX;
  const dz = tunnel.targetZ - tunnel.startZ;
  const len = Math.hypot(dx, dz) || 1;
  const nx = -dz / len;
  const nz = dx / len;
  const curve = Math.sin(t * Math.PI) * 1.65;
  return {
    x: tunnel.startX + dx * t + nx * curve,
    z: tunnel.startZ + dz * t + nz * curve,
  };
}
