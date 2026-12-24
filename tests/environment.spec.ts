import { BIOME_THEMES, type MapId } from '../src/sim/defs.ts';
import { buildBiomeLandmarkPair } from '../src/render/environment.ts';

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`Environment check failed: ${msg}`);
}

const mapIds: MapId[] = [
  'shattered-mesa',
  'twin-spires',
  'sun-basin',
  'frost-rift',
  'mirror-atoll',
  'stepped-quarry',
  'sandbox-mesa',
];

for (const id of mapIds) {
  const theme = BIOME_THEMES[id];
  assert(theme, `missing theme for ${id}`);
  assert(/^#[0-9a-f]{6}$/i.test(theme.skyTop), `${id} skyTop hex`);
  assert(/^#[0-9a-f]{6}$/i.test(theme.skyHorizon), `${id} skyHorizon hex`);
  assert(/^#[0-9a-f]{6}$/i.test(theme.skyBottom), `${id} skyBottom hex`);
  assert(/^#[0-9a-f]{6}$/i.test(theme.rimColor), `${id} rimColor hex`);
  assert(theme.rimIntensity > 0 && theme.rimIntensity < 2, `${id} rimIntensity range`);
  assert(/^#[0-9a-f]{6}$/i.test(theme.underHullColor), `${id} underHullColor hex`);
  assert(/^#[0-9a-f]{6}$/i.test(theme.underCoreColor), `${id} underCoreColor hex`);

  const pair = buildBiomeLandmarkPair(id);
  for (const [label, geo] of [['lod0', pair.lod0], ['lod1', pair.lod1], ['accent', pair.accent]] as const) {
    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    assert(pos && pos.count > 0, `${id} ${label} has positions`);
    assert(norm && norm.count === pos.count, `${id} ${label} has matching normals`);
    for (let i = 0; i < pos.count; i++) {
      assert(
        Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)),
        `${id} ${label} finite vertex`,
      );
    }
    geo.dispose();
  }
}

assert(BIOME_THEMES['frost-rift'].surfaceFloor?.kind === 'ice', 'frost-rift ice floor');
assert(BIOME_THEMES['sun-basin'].surfaceFloor?.kind === 'magma', 'sun-basin magma floor');
assert(BIOME_THEMES['mirror-atoll'].surfaceFloor?.kind === 'water', 'mirror-atoll water floor');

console.log('environment checks passed');
