import * as THREE from 'three';

interface CompiledShader {
  mat: WeakRef<THREE.Material>;
  uniforms: { uTime: { value: number } };
}

const compiled: CompiledShader[] = [];

/** Lit unit material. White vertices in `teamMask` take the per-instance team color. */
export function createUnitMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#9aa3ad'),
    roughness: 0.46,
    metalness: 0.4,
    emissive: new THREE.Color('#000000'),
    emissiveIntensity: 1,
  });
  material.customProgramCacheKey = () => 'glassreach-unit-v1';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    const entry: CompiledShader = {
      mat: new WeakRef(material),
      uniforms: shader.uniforms as { uTime: { value: number } },
    };
    compiled.push(entry);
    material.addEventListener('dispose', () => {
      const idx = compiled.indexOf(entry);
      if (idx >= 0) compiled.splice(idx, 1);
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float teamMask;
attribute float partId;
attribute vec3 aAnim;
attribute vec3 aTeam;
uniform float uTime;
varying float vTeamMask;
varying vec3 vTeamColor;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float st = aAnim.y;
float moving = step(0.5, st) * (1.0 - step(1.5, st));
float attacking = step(1.5, st) * (1.0 - step(2.5, st));
float working = step(2.5, st);
float swing = sin(uTime * 9.0 + aAnim.x);
transformed.y += sin(uTime * 8.0 + aAnim.x) * (0.04 * moving + 0.012);
float legL = step(0.5, partId) * (1.0 - step(1.5, partId));
float legR = step(1.5, partId) * (1.0 - step(2.5, partId));
transformed.z += (legL - legR) * swing * 0.16 * moving;
float nose = step(2.5, partId) * (1.0 - step(3.5, partId));
transformed.z -= nose * attacking * abs(sin(uTime * 16.0 + aAnim.x)) * 0.14;
float halo = step(3.5, partId);
float haloAng = (uTime * (1.6 + attacking * 2.2) + aAnim.x) * halo;
float hc = cos(haloAng);
float hs = sin(haloAng);
float rx = transformed.x * hc - transformed.z * hs;
float rz = transformed.x * hs + transformed.z * hc;
transformed.x = mix(transformed.x, rx, halo);
transformed.z = mix(transformed.z, rz, halo);
transformed.y += halo * (sin(uTime * 3.8 + aAnim.x) * 0.045 + working * sin(uTime * 7.0 + aAnim.x) * 0.05);
vTeamMask = teamMask;
vTeamColor = aTeam;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying float vTeamMask;
varying vec3 vTeamColor;`,
      )
      .replace('#include <color_fragment>', 'diffuseColor.rgb = mix(diffuseColor.rgb, vTeamColor, vTeamMask);')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
totalEmissiveRadiance += vTeamColor * vTeamMask * 0.32;`,
      );
  };
  return material;
}

export function setUnitTime(time: number): void {
  for (let i = compiled.length - 1; i >= 0; i--) {
    const entry = compiled[i];
    if (!entry.mat.deref()) {
      compiled.splice(i, 1);
      continue;
    }
    entry.uniforms.uTime.value = time;
  }
}

export function hullMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    name: 'hull',
    color: new THREE.Color('#8e98a3'),
    roughness: 0.52,
    metalness: 0.62,
  });
}

export function teamMaterial(color: THREE.Color): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    name: 'team_color',
    color: color.clone(),
    roughness: 0.4,
    metalness: 0.35,
    emissive: color.clone(),
    emissiveIntensity: 0.22,
  });
}

const WOUND_GLASS = new THREE.Color('#241c22');
const WOUND_WHITE = new THREE.Color('#ffffff');

/** Team color pulled toward dark glass as health falls. A hit flash still flares white. */
export function woundTint(team: THREE.Color, frac: number, flash: number, out: THREE.Color): THREE.Color {
  out.copy(team);
  const missing = 1 - Math.min(1, Math.max(0, frac));
  if (missing > 0) out.lerp(WOUND_GLASS, Math.min(0.84, 0.34 + missing * 0.5));
  if (flash > 0) out.lerp(WOUND_WHITE, Math.min(1, flash / 0.14));
  return out;
}

/** Height of the glass crack. Zero at full health. Halls grow a taller shard than figurines. */
export function crackHeight(frac: number, hall: boolean): number {
  const missing = 1 - Math.min(1, Math.max(0, frac));
  if (missing <= 0.001) return 0;
  return (hall ? 1.35 : 0.85) + missing * (hall ? 1.6 : 0.9);
}

export function paintTeam(root: THREE.Object3D, color: THREE.Color, ghost: boolean): void {
  const tint = color.clone();
  if (ghost) tint.lerp(new THREE.Color('#6d7690'), 0.72);
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if (std.name !== 'team_color' || !std.color) continue;
      std.color.copy(tint);
      if (std.emissive) {
        std.emissive.copy(tint);
        std.emissiveIntensity = ghost ? 0.05 : 0.22;
      }
    }
  });
}
