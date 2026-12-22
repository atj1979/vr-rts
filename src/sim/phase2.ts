/**
 * Phase 2 skirmish verbs: drop-pod reinforcements and drawn attack arcs.
 * Sim ids stay stable. These helpers keep the rules in one place.
 */

import type { KilnFire, UnitKind } from './defs.ts';

export const DROP_DELAY = 1.15;
export const DROP_COOLDOWN = 42;
export const DROP_COST = { shard: 25, flux: 20, cinder: 0 } as const;
export const DROP_FLARE_LIFE = 8;

export interface DropSquad {
  kind: UnitKind;
  count: number;
  crew: number;
}

/** Breach drops three Rifle Troopers. Bulwark drops two Bulwarks. */
export function dropSquadFor(fire: KilnFire): DropSquad {
  if (fire === 'plate') return { kind: 'rampart', count: 2, crew: 4 };
  return { kind: 'dart', count: 3, crew: 3 };
}

export interface MapPoint {
  x: number;
  z: number;
}

/** Keep a drawn stroke readable: clamp, drop jitter, and cap the waypoint count. */
export function simplifyArc(points: readonly MapPoint[], maxPoints = 8): MapPoint[] {
  const cleaned: MapPoint[] = [];
  for (const point of points) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.z)) continue;
    const next = {
      x: Math.max(0.5, Math.min(39.5, point.x)),
      z: Math.max(0.5, Math.min(39.5, point.z)),
    };
    const prev = cleaned[cleaned.length - 1];
    if (prev && Math.hypot(next.x - prev.x, next.z - prev.z) < 0.55) continue;
    cleaned.push(next);
  }
  if (cleaned.length <= maxPoints) return cleaned;
  const out: MapPoint[] = [cleaned[0]];
  const step = (cleaned.length - 1) / (maxPoints - 1);
  for (let i = 1; i < maxPoints - 1; i++) {
    out.push(cleaned[Math.round(i * step)]!);
  }
  out.push(cleaned[cleaned.length - 1]!);
  return out;
}

/** Parabola samples from a toss origin to a landing cell, in map meters. */
export function tossArc(from: MapPoint, to: MapPoint, samples = 14, lift = 4.2): { x: number; y: number; z: number }[] {
  const out: { x: number; y: number; z: number }[] = [];
  const dist = Math.hypot(to.x - from.x, to.z - from.z);
  const peak = Math.max(1.6, Math.min(lift, 1.4 + dist * 0.18));
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    out.push({
      x: from.x + (to.x - from.x) * t,
      y: 0.35 + Math.sin(t * Math.PI) * peak,
      z: from.z + (to.z - from.z) * t,
    });
  }
  return out;
}
