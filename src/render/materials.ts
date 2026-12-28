import * as THREE from 'three';
import type { FactionSkin } from '../theme/frontier.ts';
import { attachMicroDetail } from './detail-maps.ts';
import { getIndustrialHullPBR } from './pbr-surfaces.ts';

interface CompiledShader {
  mat: WeakRef<THREE.Material>;
  uniforms: { uTime: { value: number } };
}

const compiled: CompiledShader[] = [];

/** Lit unit material. White vertices in `teamMask` take per-instance team color; hull takes per-instance hull finish. */
export function createUnitMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'),
    roughness: 0.44,
    metalness: 0.44,
    emissive: new THREE.Color('#000000'),
    emissiveIntensity: 1,
  });
  material.customProgramCacheKey = () => 'glassreach-unit-v5';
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
attribute vec3 aHull;
uniform float uTime;
varying float vTeamMask;
varying vec3 vTeamColor;
varying vec3 vHullColor;
varying float vSelected;
varying float vLocalY;`,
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
float isLeg = legL + legR;
float hipY = 0.36;
float legAng = (legL - legR) * swing * 0.45 * moving;
float lc = cos(legAng);
float ls = sin(legAng);
float dyLeg = transformed.y - hipY;
float rotY = hipY + dyLeg * lc - transformed.z * ls;
float rotZ = dyLeg * ls + transformed.z * lc;
float swingLift = max(0.0, (legL - legR) * cos(uTime * 9.0 + aAnim.x)) * 0.08 * moving;
float belowHip = step(transformed.y, hipY + 0.02) * isLeg;
transformed.y = mix(transformed.y, max(0.0, rotY + swingLift), belowHip);
transformed.z = mix(transformed.z, rotZ, belowHip);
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
vTeamColor = aTeam;
vHullColor = aHull;
vSelected = aAnim.z;
vLocalY = transformed.y;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
varying float vTeamMask;
varying vec3 vTeamColor;
varying vec3 vHullColor;
varying float vSelected;
varying float vLocalY;`,
      )
      .replace('#include <color_fragment>', 'diffuseColor.rgb = mix(vHullColor, vTeamColor, vTeamMask);')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
totalEmissiveRadiance += vTeamColor * vTeamMask * 0.32;
float unitRim = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 3.0);
totalEmissiveRadiance += mix(vHullColor, vTeamColor, 0.45 + 0.45 * vTeamMask) * unitRim * 0.22;
if (vSelected > 0.25) {
  float rim = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 1.9);
  float scan = 0.72 + 0.28 * sin(vLocalY * 14.0 - uTime * 7.5);
  float selPulse = 0.72 + 0.28 * sin(uTime * 6.0);
  if (vSelected > 2.25) {
    // Hovered enemy unit: crisp coral-amber Fresnel rim + scanline
    totalEmissiveRadiance += vec3(1.0, 0.52, 0.36) * (0.20 + rim * 1.45) * scan;
  } else if (vSelected > 1.25) {
    // Selected + hovered: selection pulse + bright hover rim crest
    totalEmissiveRadiance += vec3(0.49, 0.94, 0.89) * (0.26 + rim * 1.55) * selPulse
      + vec3(0.65, 1.0, 0.96) * (0.14 + rim * 0.85) * scan;
  } else if (vSelected > 0.75) {
    // Selected unit
    totalEmissiveRadiance += vec3(0.49, 0.94, 0.89) * (0.24 + rim * 1.45) * selPulse;
  } else {
    // Hovered friendly unit: crisp cyan-white Fresnel rim + rising holographic scanline
    totalEmissiveRadiance += vec3(0.55, 0.98, 0.94) * (0.18 + rim * 1.40) * scan;
  }
}`,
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
  const hullPbr = getIndustrialHullPBR('#727b86', '#9a7e52');
  const mat = new THREE.MeshStandardMaterial({
    name: 'hull',
    color: hullPbr ? new THREE.Color('#ffffff') : new THREE.Color('#8e98a3'),
    ...(hullPbr ? { map: hullPbr.map, normalMap: hullPbr.normalMap, normalScale: new THREE.Vector2(0.85, 0.85), roughnessMap: hullPbr.roughnessMap, metalnessMap: hullPbr.metalnessMap } : {}),
    roughness: hullPbr ? 0.92 : 0.52,
    metalness: hullPbr ? 0.84 : 0.62,
  });
  return attachMicroDetail(mat, 'metal');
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

const SEL_RIM = new THREE.Color('#7ef0e4');

/** Additive Fresnel rim + rising holographic scanline overlay for desktop hover selection feedback. */
export function createHoverHighlightMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#7ef0e4') },
      uExpand: { value: 0.028 },
      uOpacity: { value: 0.92 },
    },
    vertexShader: `
      uniform float uExpand;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying float vWorldY;
      void main() {
        vec3 n = length(normal) > 0.0 ? normalize(normal) : vec3(0.0, 1.0, 0.0);
        vec3 p = position + n * uExpand;
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        vec4 worldPos = modelMatrix * vec4(p, 1.0);
        vNormalView = normalize(normalMatrix * n);
        vViewDir = -mvPos.xyz;
        vWorldY = worldPos.y;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying float vWorldY;
      void main() {
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewDir);
        float rim = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 1.9);
        float scan = 0.72 + 0.28 * sin(vWorldY * 14.0 - uTime * 7.5);
        vec3 glow = uColor * (0.14 + rim * 1.35) * scan;
        float alpha = clamp((0.12 + rim * 0.95) * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(glow, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

/** Applies or clears a luminous cyan-gold emissive selection glow on skinned units and structures. */
export function setSelectionHighlight(root: THREE.Object3D, selected: boolean, pulse = 1): void {
  const prev = !!root.userData._selLit;
  if (!selected && !prev) return;
  root.userData._selLit = selected;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!(m instanceof THREE.MeshStandardMaterial)) continue;
      // Never mutate shared per-side hull materials when a single unit is selected.
      if (m.userData.shared) continue;
      if (m.userData._baseEmissive === undefined) {
        m.userData._baseEmissive = m.emissive.getHex();
        m.userData._baseEmissiveIntensity = m.emissiveIntensity;
      }
      if (selected) {
        m.emissive.copy(SEL_RIM);
        m.emissiveIntensity = (0.34 + 0.16 * pulse) + (m.name === 'team_color' ? 0.18 : 0);
      } else {
        m.emissive.setHex(m.userData._baseEmissive as number);
        m.emissiveIntensity = m.userData._baseEmissiveIntensity as number;
      }
    }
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

/** Gunmetal Redline, chitinous Varn, or obsidian-bronze Aegis hull finish. */
export function paintHullFinish(
  root: THREE.Object3D,
  hullColor: THREE.Color,
  owner: number,
  ghost: boolean,
  skin: FactionSkin = owner === 0 ? 'redline' : 'varn',
): void {
  const tint = hullColor.clone();
  if (skin === 'redline') tint.lerp(new THREE.Color('#66707c'), 0.55);
  else if (skin === 'aegis') tint.lerp(new THREE.Color('#564836'), 0.48);
  else tint.lerp(new THREE.Color('#3d2c28'), 0.58);
  if (ghost) tint.lerp(new THREE.Color('#4a5266'), 0.65);
  const finish = skin === 'redline'
    ? { roughness: 0.38, metalness: 0.84, mapRough: 0.92, mapMetal: 0.88, detail: 'metal' as const }
    : skin === 'aegis'
      ? { roughness: 0.22, metalness: 0.72, mapRough: 0.72, mapMetal: 0.82, detail: 'ceramic' as const }
      : { roughness: 0.78, metalness: 0.1, mapRough: 0.96, mapMetal: 0.24, detail: 'chitin' as const };
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if (std.name !== 'hull' || !std.color || std.userData.shared) continue;
      const hasPbrMaps = Boolean(std.roughnessMap || std.metalnessMap);
      // Preserve painted PBR contrast on upgraded buildings instead of flattening to pale untextured tint.
      if (hasPbrMaps && std.map) std.color.set('#ffffff').lerp(tint, skin === 'redline' ? 0.35 : 0.65);
      else std.color.copy(tint);
      std.roughness = hasPbrMaps ? finish.mapRough : finish.roughness;
      std.metalness = hasPbrMaps ? finish.mapMetal : finish.metalness;
      attachMicroDetail(std, finish.detail);
      if (skin === 'varn' && std.emissive && !ghost) {
        std.emissive.set('#16331c');
        std.emissiveIntensity = Math.max(std.emissiveIntensity, 0.12);
      }
      if (skin === 'aegis' && std.emissive && !ghost) {
        std.emissive.set('#6a4a22');
        std.emissiveIntensity = Math.max(std.emissiveIntensity, 0.08);
      }
    }
  });
}
