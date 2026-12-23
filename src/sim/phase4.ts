/**
 * Phase 4 doctrine signature powers (mutually exclusive with Armory lock):
 * - Breach Doctrine (`lance`): **Rail Barrage** — orbital precision strike against enemy units & halls.
 * - Bulwark Doctrine (`plate`): **Aegis Dome** — temporary protective dome reducing incoming damage & mending allies.
 * Internal sim ids stay stable.
 */

import type { KilnFire, Owner } from './defs.ts';

export type DoctrinePowerKind = 'barrage' | 'dome';

export const DOCTRINE_POWER_COOLDOWN = 55;

export const BARRAGE_COST = { shard: 45, flux: 25, cinder: 0 } as const;
export const BARRAGE_RADIUS = 4.5;
export const BARRAGE_UNIT_DMG = 140;
export const BARRAGE_BUILDING_DMG = 220;

export const DOME_COST = { shard: 45, flux: 0, cinder: 25 } as const;
export const DOME_RADIUS = 6.5;
export const DOME_DURATION = 10;
export const DOME_DAMAGE_REDUCTION = 0.35;
export const DOME_UNIT_HEAL = 14;
export const DOME_BUILDING_HEAL = 28;

/** Three-way faction balance modifiers. */
export const VARN_SPEED_BONUS = 1.06;
export const AEGIS_PYLON_RANGE = 7.0;
export const AEGIS_PYLON_DAMAGE_MUL = 0.94;

export interface AegisDome {
  owner: Owner;
  x: number;
  z: number;
  left: number;
  radius: number;
}

export function doctrinePowerFor(fire: KilnFire): DoctrinePowerKind {
  return fire === 'plate' ? 'dome' : 'barrage';
}

export function doctrinePowerLabel(fire: KilnFire | null): string {
  if (fire === 'lance') return 'Rail Barrage';
  if (fire === 'plate') return 'Aegis Dome';
  return 'Power';
}

export function doctrinePowerShort(fire: KilnFire | null): string {
  if (fire === 'lance') return 'Rail';
  if (fire === 'plate') return 'Dome';
  return 'Power';
}

export function doctrinePowerCost(fire: KilnFire): { shard: number; flux: number; cinder: number } {
  return fire === 'plate' ? DOME_COST : BARRAGE_COST;
}

export function doctrinePowerRadius(fire: KilnFire | null): number {
  return fire === 'plate' ? DOME_RADIUS : BARRAGE_RADIUS;
}
