import assert from 'node:assert/strict';
import {
  BIOME_THEMES,
  MAX_BUILDINGS_PER_PLAYER,
  MAX_CREW_PER_PLAYER,
  MAX_UNITS_PER_PLAYER,
  type MapId,
} from '../src/sim/defs.ts';
import { buildBiomeLandmarkPair, resolveLodNear } from '../src/render/environment.ts';

function luminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function triCount(geo: { index: { count: number } | null; getAttribute(name: string): { count: number } | undefined }): number {
  if (geo.index) return Math.floor(geo.index.count / 3);
  const pos = geo.getAttribute('position');
  return pos ? Math.floor(pos.count / 3) : 0;
}

// 1. Updated performance caps (Quest VR ~150-unit / 20-building comfort target)
assert.equal(MAX_UNITS_PER_PLAYER, 60);
assert.equal(MAX_BUILDINGS_PER_PLAYER, 16);
assert.equal(MAX_CREW_PER_PLAYER, 64);

// 2. Every biome theme lifted out of dark navy/black void into bright, readable daylight hues
for (const [id, theme] of Object.entries(BIOME_THEMES)) {
  const bgLum = luminance(theme.bgHex);
  const horizonLum = luminance(theme.skyHorizon);
  const plinthLum = luminance(theme.plinthColor);
  assert.ok(bgLum >= 0.3, `${id} bgHex too dark: ${theme.bgHex} (lum=${bgLum.toFixed(2)})`);
  assert.ok(horizonLum >= 0.65, `${id} skyHorizon too dark: ${theme.skyHorizon} (lum=${horizonLum.toFixed(2)})`);
  assert.ok(plinthLum >= 0.28, `${id} plinthColor too dark: ${theme.plinthColor} (lum=${plinthLum.toFixed(2)})`);
  assert.ok(theme.sunIntensity >= 1.9, `${id} sunIntensity too low: ${theme.sunIntensity}`);
}

// 3. Consistent LOD hysteresis helper (no boundary flicker)
assert.equal(resolveLodNear(20 * 20, false, 26, 31), true, 'inside near threshold switches to LOD0');
assert.equal(resolveLodNear(28 * 28, false, 26, 31), false, 'far object entering hysteresis band stays LOD1');
assert.equal(resolveLodNear(28 * 28, true, 26, 31), true, 'near object inside hysteresis band stays LOD0');
assert.equal(resolveLodNear(32 * 32, true, 26, 31), false, 'beyond far threshold drops to LOD1');

// 4. Every biome hero landmark has strictly lighter LOD1 geometry and non-degenerate bounds
const landmarkBiomes: MapId[] = [
  'shattered-mesa',
  'twin-spires',
  'sun-basin',
  'frost-rift',
  'mirror-atoll',
  'stepped-quarry',
];
for (const mapId of landmarkBiomes) {
  const pair = buildBiomeLandmarkPair(mapId);
  const t0 = triCount(pair.lod0);
  const t1 = triCount(pair.lod1);
  assert.ok(t0 > 0, `${mapId} landmark lod0 has 0 tris`);
  assert.ok(t1 > 0, `${mapId} landmark lod1 has 0 tris`);
  assert.ok(t1 < t0, `${mapId} landmark lod1 (${t1}) must be lighter than lod0 (${t0})`);
  pair.lod0.computeBoundingBox();
  pair.lod1.computeBoundingBox();
  assert.ok(pair.lod0.boundingBox && pair.lod0.boundingBox.max.y > pair.lod0.boundingBox.min.y);
  assert.ok(pair.lod1.boundingBox && pair.lod1.boundingBox.max.y > pair.lod1.boundingBox.min.y);
}

console.log('vr-lod-polish.spec.ts passed');
