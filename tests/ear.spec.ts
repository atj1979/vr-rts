import { earSide } from '../src/audio/sfx.ts';

let failed = 0;

function check(cond: boolean, message: string): void {
  if (!cond) {
    failed++;
    console.error('FAIL', message);
  }
}

const ear: [number, number, number] = [0, 1.6, 0.4];
const up: [number, number, number] = [0, 1, 0];
const source: [number, number, number] = [0.4, 0.4, -0.2];

const lookingForward = earSide(ear, [0, 0, -1], up, source);
const turnedAround = earSide(ear, [0, 0, 1], up, source);

check(lookingForward > 0.05, 'a cue on the right is in the right ear');
check(turnedAround < -0.05, 'turning around puts that same cue in the left ear');
check(Math.sign(lookingForward) !== Math.sign(turnedAround), 'the ears swap when the head turns');

if (failed) {
  console.error(`${failed} ear check(s) failed`);
  process.exit(1);
}
console.log('ear checks passed');
