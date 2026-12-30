import * as THREE from 'three';
import { BIOME_THEMES, type MapId } from '../src/sim/defs.ts';
import { buildBiomeLandmarkPair } from '../src/render/environment.ts';
import { attachMicroDetail } from '../src/render/detail-maps.ts';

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

// Shader regression check: no reversed GLSL smoothstep bounds and no dFdx/dFdy inside if (sfMicroFade ...)
const dummyHeight = new THREE.DataTexture(new Uint8Array(4), 1, 1);
for (const [label, withHeight] of [['std', false], ['pom', true]] as const) {
  const mat = new THREE.MeshStandardMaterial();
  attachMicroDetail(mat, 'sand', withHeight ? dummyHeight : undefined);
  const mockShader = {
    uniforms: {} as Record<string, unknown>,
    vertexShader: '#include <common>\n#include <worldpos_vertex>',
    fragmentShader:
      '#include <common>\n#include <map_fragment>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <emissivemap_fragment>',
  };
  mat.onBeforeCompile(mockShader as never, null as never);
  const frag = mockShader.fragmentShader;
  const smoothMatches = [...frag.matchAll(/smoothstep\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,/g)];
  assert(smoothMatches.length >= 2, `${label} shader has smoothstep calls`);
  for (const m of smoothMatches) {
    const e0 = Number(m[1]);
    const e1 = Number(m[2]);
    assert(e0 < e1, `${label} shader has reversed smoothstep(${e0}, ${e1}, ...)`);
  }
  assert(frag.includes('1.0 - smoothstep(5.5, 20.0, sfMapDist)'), `${label} shader monotonic distance fade`);
  assert(frag.includes('1.0 - smoothstep(0.14, 0.32, sfMicroVal)'), `${label} shader monotonic magma crack fade`);
  // Verify no dFdx/dFdy call sits inside any `if (sfMicroFade ...)` brace block
  const ifRegex = /if\s*\([^)]*\bsfMicroFade\b[^)]*\)\s*\{/g;
  let match: RegExpExecArray | null;
  while ((match = ifRegex.exec(frag)) !== null) {
    let depth = 1;
    let j = match.index + match[0].length;
    while (j < frag.length && depth > 0) {
      if (frag[j] === '{') depth++;
      else if (frag[j] === '}') depth--;
      j++;
    }
    const body = frag.slice(match.index + match[0].length, j - 1);
    assert(!/\bdFd[xy]\s*\(/.test(body), `${label} shader has dFdx/dFdy inside if (sfMicroFade)`);
  }
  mat.dispose();
}
dummyHeight.dispose();

console.log('environment checks passed');
