/**
 * Two fingers that lift within this are still a command, even if the lift is a little slow.
 * A real pinch crosses the spread threshold well before this.
 */
export const TOUCH_TWO_TAP_MS = 800;
/** How far the finger gap may change and still count as a tap. A lift jitters the spread. */
export const TOUCH_TWO_SPREAD_PX = 44;
/** How far the midpoint may drift and still count as a tap, not a two-finger pan. */
export const TOUCH_TWO_DRIFT_PX = 28;
/** Twist, in radians, that is still a tap. Past this the gesture orbits. */
export const TOUCH_TWO_TWIST = 0.2;

/** A two-finger lift is a command when it is quick and the fingers have not really pinched, dragged, or twisted. */
export function twoFingerTap(sample: { elapsed: number; spread: number; drift: number; twist: number }): boolean {
  return sample.elapsed < TOUCH_TWO_TAP_MS
    && sample.spread <= TOUCH_TWO_SPREAD_PX
    && sample.drift <= TOUCH_TWO_DRIFT_PX
    && Math.abs(sample.twist) <= TOUCH_TWO_TWIST;
}
