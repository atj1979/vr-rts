import type { BuildingKind } from '../sim/defs.ts';

/** A drill lasts twenty seconds of real time (tuned for snappy VR sessions). Harness runs may override it. */
export const TRAINING_SECONDS = 20;
/** Match-seconds a successful boost stays up. Retraining refreshes this. */
export const BOOST_DURATION = 90;
/** Match-seconds before the same building can be drilled again. */
export const BOOST_COOLDOWN = 45;
export const PLACE_POINTS = 10;
export const STACK_CAP = 3;
export const MAGNITUDE_CAP = 0.38;

export interface BoostMemory {
  magnitude: number;
  stacks: number;
  remaining: number;
}

export interface ResolvedBoost {
  magnitude: number;
  stacks: number;
  remaining: number;
  cooldown: number;
  tier: string;
}

/**
 * Score is points from completed placements (10 pts each).
 * Tuned for a snappy 20-second VR drill: 2 placements earn a glint, 10+ reach beacon.
 * Retraining while a boost is still up adds a stack and a little more strength, capped.
 */
export function magnitudeForScore(score: number): number {
  if (score < 20) return 0;
  if (score < 40) return 0.08;
  if (score < 70) return 0.14;
  if (score < 100) return 0.2;
  return 0.26;
}

export function tierName(magnitude: number): string {
  if (magnitude <= 0) return 'none';
  if (magnitude < 0.1) return 'glint';
  if (magnitude < 0.16) return 'glow';
  if (magnitude < 0.23) return 'flare';
  return 'beacon';
}

export function nextBoost(prev: BoostMemory | null, score: number): ResolvedBoost {
  const base = magnitudeForScore(score);
  if (base <= 0) {
    const keep = prev && prev.remaining > 0 && prev.magnitude > 0 ? prev : null;
    return {
      magnitude: keep?.magnitude ?? 0,
      stacks: keep?.stacks ?? 0,
      remaining: keep?.remaining ?? 0,
      cooldown: BOOST_COOLDOWN,
      tier: keep ? tierName(keep.magnitude) : 'none',
    };
  }
  if (prev && prev.remaining > 0 && prev.magnitude > 0) {
    const stacks = Math.min(STACK_CAP, Math.max(1, prev.stacks) + 1);
    const added = stacks > prev.stacks ? 0.04 : 0;
    const magnitude = Math.min(MAGNITUDE_CAP, Math.max(prev.magnitude, base) + added);
    return { magnitude, stacks, remaining: BOOST_DURATION, cooldown: BOOST_COOLDOWN, tier: tierName(magnitude) };
  }
  return { magnitude: base, stacks: 1, remaining: BOOST_DURATION, cooldown: BOOST_COOLDOWN, tier: tierName(base) };
}

export function effectLine(kind: BuildingKind, magnitude: number, stacks: number): string {
  if (magnitude <= 0) return 'No boost — the shift was too light';
  const pct = Math.round(magnitude * 100);
  const stack = stacks > 1 ? ` · stack ${stacks}` : '';
  if (kind === 'foundry') {
    const gather = Math.round(magnitude * 50);
    return `+${pct}% courier training, +${gather}% gather${stack}`;
  }
  if (kind === 'armory') return `+${pct}% hp and damage on units trained here${stack}`;
  if (kind === 'waystation') return `+${pct}% haul speed, wider drop-off${stack}`;
  if (kind === 'spire') return `+${pct}% prism fire rate & range${stack}`;
  return 'No drill boost';
}

export function productionRate(kind: BuildingKind, magnitude: number): number {
  if (kind !== 'foundry' || magnitude <= 0) return 1;
  return 1 + magnitude;
}

export function gatherRateFor(kind: BuildingKind, magnitude: number): number {
  if (magnitude <= 0) return 1;
  if (kind === 'foundry') return 1 + magnitude * 0.5;
  if (kind === 'waystation') return 1 + magnitude * 0.35;
  return 1;
}

export function haulSpeedFor(kind: BuildingKind, magnitude: number): number {
  if (kind !== 'waystation' || magnitude <= 0) return 1;
  return 1 + magnitude;
}

export function dropReachFor(kind: BuildingKind, magnitude: number): number {
  if (kind !== 'waystation' || magnitude <= 0) return 0.7;
  return 0.7 + 0.55 * magnitude;
}

export function temperFor(kind: BuildingKind, magnitude: number): number {
  if (kind !== 'armory' || magnitude <= 0) return 0;
  return magnitude;
}

export function boostGlyph(kind: BuildingKind): 'diamond' | 'lance' | 'crate' {
  if (kind === 'foundry') return 'diamond';
  if (kind === 'armory') return 'lance';
  return 'crate';
}
