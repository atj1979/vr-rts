import {
  biomeDefaultTrack,
  isTrackId,
  SOUNDTRACK_TRACKS,
  SoundtrackEngine,
  TRACK_IDS,
  trackById,
} from '../src/audio/soundtrack.ts';
import type { MapId } from '../src/sim/defs.ts';

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`Soundtrack check failed: ${msg}`);
}

assert(SOUNDTRACK_TRACKS.length === 12, `expected 12 tracks, got ${SOUNDTRACK_TRACKS.length}`);
assert(TRACK_IDS.length === 12, 'TRACK_IDS length matches 12');

const ids = new Set<string>();
const titles = new Set<string>();
const keys = new Set<string>();
const bpms = new Set<number>();
const vibes = new Set<string>();

for (const track of SOUNDTRACK_TRACKS) {
  assert(!ids.has(track.id), `duplicate track id ${track.id}`);
  assert(!titles.has(track.title), `duplicate track title ${track.title}`);
  ids.add(track.id);
  titles.add(track.title);
  keys.add(track.keyLabel);
  bpms.add(track.bpm);
  vibes.add(track.vibe);

  assert(isTrackId(track.id), `isTrackId(${track.id})`);
  assert(trackById(track.id).title === track.title, `trackById(${track.id})`);
  assert(track.bpm >= 70 && track.bpm <= 140, `${track.id} bpm out of range: ${track.bpm}`);
  assert(track.stepsPerBar === 12 || track.stepsPerBar === 16, `${track.id} invalid stepsPerBar ${track.stepsPerBar}`);

  for (const key of ['A', 'B', 'C'] as const) {
    const sec = track.sections[key];
    assert(sec.chords.length === 4, `${track.id} section ${key} needs 4 chords`);
    for (const chord of sec.chords) {
      assert(chord.length >= 3, `${track.id} section ${key} chord has >= 3 notes`);
      for (const midi of chord) {
        assert(midi >= 24 && midi <= 96, `${track.id} section ${key} midi out of range: ${midi}`);
      }
    }
    assert(sec.melody.length >= track.stepsPerBar, `${track.id} section ${key} melody length`);
    assert(sec.melody.some((n) => n !== null), `${track.id} section ${key} has melody notes`);
    assert(sec.bass.length === track.stepsPerBar, `${track.id} section ${key} bass length`);
    assert(sec.bass.some((n) => n !== null), `${track.id} section ${key} has bass notes`);
    assert(sec.arp.length === track.stepsPerBar, `${track.id} section ${key} arp length`);
    assert(sec.drums.kick.length === track.stepsPerBar, `${track.id} section ${key} kick length`);
    assert(sec.drums.snare.length === track.stepsPerBar, `${track.id} section ${key} snare length`);
    assert(sec.drums.hat.length === track.stepsPerBar, `${track.id} section ${key} hat length`);
    assert(sec.drums.perc.length === track.stepsPerBar, `${track.id} section ${key} perc length`);
  }
}

assert(keys.size >= 6, `expected >= 6 distinct keys, got ${keys.size}`);
assert(bpms.size >= 8, `expected >= 8 distinct BPMs, got ${bpms.size}`);
assert(vibes.size === 12, `expected 12 unique vibes, got ${vibes.size}`);

// Verify 6/8 compound meter track exists
assert(SOUNDTRACK_TRACKS.some((t) => t.stepsPerBar === 12), 'includes a 6/8 compound-meter track');

// Biome mapping covers all 7 shards cleanly
const maps: MapId[] = [
  'shattered-mesa',
  'twin-spires',
  'sun-basin',
  'frost-rift',
  'mirror-atoll',
  'stepped-quarry',
  'sandbox-mesa',
];
const mapped = new Set<string>();
for (const m of maps) {
  const t = biomeDefaultTrack(m);
  assert(isTrackId(t.id), `biome ${m} maps to valid track`);
  mapped.add(t.id);
}
assert(mapped.size === 7, `all 7 biomes map to distinct default tracks (got ${mapped.size})`);

// Headless engine selection & cycling
const engine = new SoundtrackEngine();
engine.setBiome('frost-rift');
assert(engine.getCurrentTrack().id === 'rime-cathedral', 'auto mode picks biome track');
engine.setSelection('iron-kiln');
assert(engine.getCurrentTrack().id === 'iron-kiln', 'explicit track selection pins track');
engine.setSelection('auto');
engine.setBiome('sun-basin');
assert(engine.getCurrentTrack().id === 'caldera-pulse', 'auto mode follows biome changes');
const seenAuto = new Set<string>();
for (let i = 0; i < 12; i++) seenAuto.add(engine.advanceTrackForAuto().id);
assert(seenAuto.size === 12, 'auto track cycle covers all 12 tracks');

// Calling tick headless without AudioContext is a safe no-op
engine.tick(0.016);

console.log('soundtrack checks passed (12 tracks, 7 biome defaults, 3 sections each)');
