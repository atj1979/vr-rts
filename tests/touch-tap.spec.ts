import { twoFingerTap } from '../src/input/touch-tap.ts';

let failed = 0;

function check(cond: boolean, message: string): void {
  if (!cond) {
    failed++;
    console.error('FAIL', message);
  }
}

// The lift that iPhone used to read as a pinch: a little slow, a little wider, a little off center.
check(twoFingerTap({ elapsed: 650, spread: 30, drift: 16, twist: 0.05 }), 'a slow lift with a little spread is still a command');
check(twoFingerTap({ elapsed: 80, spread: 24, drift: 14, twist: 0 }), 'the jitter in the phone proof is still a command');
check(twoFingerTap({ elapsed: 799, spread: 44, drift: 28, twist: 0.2 }), 'the threshold itself still commands');

check(!twoFingerTap({ elapsed: 200, spread: 60, drift: 0, twist: 0 }), 'a real pinch is not a command');
check(!twoFingerTap({ elapsed: 200, spread: 0, drift: 40, twist: 0 }), 'a two-finger drag is not a command');
check(!twoFingerTap({ elapsed: 200, spread: 4, drift: 4, twist: 0.4 }), 'a twist is not a command');
check(!twoFingerTap({ elapsed: 900, spread: 0, drift: 0, twist: 0 }), 'a long two-finger hold is not a tap');

if (failed) {
  console.error(`${failed} two-finger tap check(s) failed`);
  process.exit(1);
}
console.log('two-finger tap checks passed');
