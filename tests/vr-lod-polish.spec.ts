import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  BIOME_THEMES,
  MAX_BUILDINGS_PER_PLAYER,
  MAX_CREW_PER_PLAYER,
  MAX_UNITS_PER_PLAYER,
  type MapFeatureKind,
  type MapId,
} from '../src/sim/defs.ts';
import { buildFeatureModel } from '../src/assets/flora/build.ts';
import { buildBiomeLandmarkPair, lodMetricSq, resolveLodNear } from '../src/render/environment.ts';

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

// 3b. Focus-weighted desktop LOD metric upgrades zoomed subjects even when camera eye is high
{
  const highCam = { x: 20, y: 38, z: 54 };
  const focus = { x: 20, z: 20 };
  const deskD2 = lodMetricSq(22, 0.5, 22, highCam, focus, false);
  const vrD2 = lodMetricSq(22, 0.5, 22, highCam, focus, true);
  assert.ok(Math.sqrt(deskD2) < 5, `desktop focus-weighted distance should be near focus (got ${Math.sqrt(deskD2).toFixed(1)})`);
  assert.ok(Math.sqrt(vrD2) > 40, `VR distance must remain eye-relative (got ${Math.sqrt(vrD2).toFixed(1)})`);
  assert.equal(resolveLodNear(deskD2, false, 44, 52), true, 'desktop zoomed subject resolves to LOD0');
  assert.equal(resolveLodNear(vrD2, false, 20, 25), false, 'VR distant subject stays LOD1');
}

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

// 5. Interactive flora/fauna feature LOD1 silhouette height matches LOD0 (<= 15% delta, < 35% tris)
function subtreeStats(root: THREE.Object3D, suffix: '_lod0' | '_lod1'): { tris: number; height: number } {
  let tris = 0;
  const box = new THREE.Box3();
  const tmp = new THREE.Box3();
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    let match = false;
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur.name.endsWith(suffix)) { match = true; break; }
      if (cur === root) break;
      cur = cur.parent;
    }
    if (!match || !mesh.geometry) return;
    const pos = mesh.geometry.getAttribute('position');
    if (mesh.geometry.index) tris += Math.floor(mesh.geometry.index.count / 3);
    else if (pos) tris += Math.floor(pos.count / 3);
    mesh.geometry.computeBoundingBox();
    if (mesh.geometry.boundingBox) {
      tmp.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
      box.union(tmp);
    }
  });
  return { tris, height: box.isEmpty() ? 0 : box.max.y - box.min.y };
}

for (const kind of ['bloom', 'beetle', 'warden'] as MapFeatureKind[]) {
  const model = buildFeatureModel(kind, 'v3');
  const s0 = subtreeStats(model.root, '_lod0');
  const s1 = subtreeStats(model.root, '_lod1');
  const dhPct = s0.height > 0 ? ((s1.height - s0.height) / s0.height) * 100 : 0;
  const cutPct = s0.tris > 0 ? (1 - s1.tris / s0.tris) * 100 : 0;
  console.log(`FEATURE_LOD ${kind}: lod0=${s0.tris}t/${s0.height.toFixed(3)}m lod1=${s1.tris}t/${s1.height.toFixed(3)}m cut=${cutPct.toFixed(1)}% dH=${dhPct.toFixed(1)}%`);
  assert.ok(s1.tris < s0.tris * 0.35, `${kind} lod1 tris (${s1.tris}) must be < 35% of lod0 (${s0.tris})`);
  assert.ok(Math.abs(dhPct) <= 15, `${kind} lod1 height delta (${dhPct.toFixed(1)}%) exceeds ±15%`);
}

console.log('vr-lod-polish.spec.ts passed');
