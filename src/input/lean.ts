/**
 * Mesa pitch in radians. Negative tips the near edge up, toward the player.
 * −0.22 is the drafting angle Settings labels “12°”.
 * Flat play cycles level, that angle, and about 25°. Drafting tilt starts at 12°
 * and adds one deeper stop, about 34°.
 */
export const LEAN_FLAT = [0, -0.22, -0.44] as const;
export const LEAN_DRAFTING = [-0.22, -0.44, -0.6] as const;
/** Haptic clicks while a one-hand grab pitches through either cycle. */
export const LEAN_DETENTS = [0, -0.22, -0.44, -0.6] as const;
