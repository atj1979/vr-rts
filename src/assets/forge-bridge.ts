/**
 * Runtime adapter wiring all 7 `threejs-asset-forge` Realistic PBR units into
 * Shattered Frontier's `SkinnedMesh` + hybrid GPU-instanced `LOD0/LOD1` pipeline.
 *
 * Key optimizations for smooth Desktop & Quest VR performance:
 * - Deduplicates identical PBR materials and merges rigid meshes per material
 *   (dropping each unit from 167–484 meshes down to ~6–16 draw calls in LOD0).
 * - Builds a 2-draw-call vertex-colored LOD1 `SkinnedMesh` pair (`hull` + `team_color`)
 *   plus a static merged `BufferGeometry` (`teamMask` / `partId`) for far instancing.
 * - Skips `'piston'` linkage subtrees (avoids floating rods during `death_explode`
 *   and saves draw calls at tabletop scale).
 * - Bakes `forge_root` position/quaternion alongside every joint so `seatDeathOnGround`
 *   stays flush on terrain in all 5 death variants, and spins Rigger B's plasma saw.
 * - Adds diegetic `team_color` livery trims plus live animated dual-implement muzzle
 *   anchors (`muzzleL`, `muzzleR`) for Warden, Bastion, and Sky Relay.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AttachmentMap } from '../sim/defs.ts';
import type { RiggedUnitKind } from './approved.ts';
import type { ForgeClipMeta, ForgeFxState, ForgeUnitRig } from './forge-kit.ts';
import { DEATH_CLIP_NAMES, type AssetStats, type BuiltModel } from './rigkit.ts';

import { buildRiggerB } from './rigger_b/build.ts';
import { RIGGER_B_CLIPS, evaluateRiggerBClip, resetRiggerBToRest } from './rigger_b/animate.ts';

import { buildDartB } from './dart_b/build.ts';
import { DART_B_CLIPS, evaluateDartBClip, resetDartBToRest } from './dart_b/animate.ts';

import { buildRampartB } from './rampart_b/build.ts';
import { RAMPART_B_CLIPS, evaluateRampartBClip, resetRampartBToRest } from './rampart_b/animate.ts';

import { buildPrismB } from './prism_b/build.ts';
import { PRISM_B_CLIPS, evaluatePrismBClip, resetPrismBToRest } from './prism_b/animate.ts';

import { buildBastionB } from './bastion_b/build.ts';
import { BASTION_B_CLIPS, evaluateBastionBClip, resetBastionBToRest } from './bastion_b/animate.ts';

import { buildWardenB } from './warden_b/build.ts';
import { WARDEN_B_CLIPS, evaluateWardenBClip, resetWardenBToRest } from './warden_b/animate.ts';

import { buildSkydroneB } from './skydrone_b/build.ts';
import { SKYDRONE_B_CLIPS, evaluateSkydroneBClip, resetSkydroneBToRest } from './skydrone_b/animate.ts';

export interface ForgeGameUnit {
  model: BuiltModel;
  staticGeometry: THREE.BufferGeometry;
  walkStrideLocal?: number;
}

interface ForgeSpec {
  scale: number;
  flying?: boolean;
  clips: readonly ForgeClipMeta[];
  build: () => ForgeUnitRig<Record<string, THREE.Object3D>>;
  reset: (rig: ForgeUnitRig<Record<string, THREE.Object3D>>) => void;
  evaluate: (rig: ForgeUnitRig<Record<string, THREE.Object3D>>, clipName: string, timeSec: number) => ForgeFxState;
  sawSpin?: boolean;
  liveryJoint: string;
  liveryBoxes: { size: [number, number, number]; pos: [number, number, number]; rot?: [number, number, number] }[];
  extraMuzzles?: { name: 'muzzleL' | 'muzzleR'; joint: string; localPos: [number, number, number] }[];
  clipAliases: Record<string, string>;
}

const FORGE_SPECS: Record<RiggedUnitKind, ForgeSpec> = {
  courier: {
    scale: 0.48,
    clips: RIGGER_B_CLIPS,
    build: () => buildRiggerB({ style: 'realistic' }) as unknown as ForgeUnitRig<Record<string, THREE.Object3D>>,
    reset: (rig) => resetRiggerBToRest(rig as never),
    evaluate: (rig, name, t) => {
      const fx = evaluateRiggerBClip(rig as never, name as never, t);
      return { toolRpm: fx.sawRpm, muzzleGlow: fx.muzzleGlow, visorGlow: fx.visorGlow, explodeFlash: fx.explodeFlash };
    },
    sawSpin: true,
    liveryJoint: 'torso',
    liveryBoxes: [
      { size: [0.14, 0.22, 0.56], pos: [-0.46, 0.36, 0.02] },
      { size: [0.14, 0.22, 0.56], pos: [0.46, 0.36, 0.02] },
      { size: [0.44, 0.08, 0.14], pos: [0, 0.54, 0.24] },
    ],
    clipAliases: {},
  },
  dart: {
    scale: 0.42,
    clips: DART_B_CLIPS,
    build: () => buildDartB({ style: 'realistic' }) as unknown as ForgeUnitRig<Record<string, THREE.Object3D>>,
    reset: (rig) => resetDartBToRest(rig as never),
    evaluate: (rig, name, t) => evaluateDartBClip(rig as never, name, t),
    liveryJoint: 'torso',
    liveryBoxes: [
      { size: [0.12, 0.14, 0.34], pos: [-0.30, 0.28, 0.02] },
      { size: [0.12, 0.14, 0.34], pos: [0.30, 0.28, 0.02] },
      { size: [0.34, 0.07, 0.10], pos: [0, 0.36, 0.18] },
    ],
    clipAliases: { build: 'aim', gather: 'aim', work: 'aim' },
  },
  rampart: {
    scale: 0.46,
    clips: RAMPART_B_CLIPS,
    build: () => buildRampartB({ style: 'realistic' }) as unknown as ForgeUnitRig<Record<string, THREE.Object3D>>,
    reset: (rig) => resetRampartBToRest(rig as never),
    evaluate: (rig, name, t) => evaluateRampartBClip(rig as never, name as never, t),
    liveryJoint: 'torso',
    liveryBoxes: [
      { size: [0.16, 0.20, 0.54], pos: [-0.54, 0.42, 0.04] },
      { size: [0.16, 0.20, 0.54], pos: [0.54, 0.42, 0.04] },
      { size: [0.56, 0.09, 0.12], pos: [0, 0.48, 0.34] },
    ],
    clipAliases: { build: 'work', gather: 'brace' },
  },
  prism: {
    scale: 0.45,
    clips: PRISM_B_CLIPS,
    build: () => buildPrismB({ style: 'realistic' }) as unknown as ForgeUnitRig<Record<string, THREE.Object3D>>,
    reset: (rig) => resetPrismBToRest(rig as never),
    evaluate: (rig, name, t) => evaluatePrismBClip(rig as never, name, t),
    liveryJoint: 'torso',
    liveryBoxes: [
      { size: [0.12, 0.16, 0.46], pos: [-0.46, 0.34, 0.0] },
      { size: [0.12, 0.16, 0.46], pos: [0.46, 0.34, 0.0] },
      { size: [0.44, 0.07, 0.10], pos: [0, 0.44, 0.24] },
    ],
    clipAliases: { build: 'deploy', gather: 'reload', work: 'deploy' },
  },
  bastion: {
    scale: 0.46,
    clips: BASTION_B_CLIPS,
    build: () => buildBastionB({ style: 'realistic' }) as unknown as ForgeUnitRig<Record<string, THREE.Object3D>>,
    reset: (rig) => resetBastionBToRest(rig as never),
    evaluate: (rig, name, t) => evaluateBastionBClip(rig as never, name as never, t),
    liveryJoint: 'torso',
    liveryBoxes: [
      { size: [0.22, 0.12, 0.48], pos: [-0.66, 0.18, 0.0], rot: [0, 0, -0.35] },
      { size: [0.22, 0.12, 0.48], pos: [0.66, 0.18, 0.0], rot: [0, 0, 0.35] },
      { size: [0.58, 0.10, 0.14], pos: [0, 0.14, 0.58] },
    ],
    extraMuzzles: [
      { name: 'muzzleL', joint: 'ramSlideL', localPos: [0, 0, 0.44] },
      { name: 'muzzleR', joint: 'ramSlideR', localPos: [0, 0, 0.44] },
    ],
    clipAliases: { build: 'brace', gather: 'brace', work: 'siege_slam' },
  },
  warden: {
    scale: 0.55,
    clips: WARDEN_B_CLIPS,
    build: () => buildWardenB({ style: 'realistic' }) as unknown as ForgeUnitRig<Record<string, THREE.Object3D>>,
    reset: (rig) => resetWardenBToRest(rig as never),
    evaluate: (rig, name, t) => evaluateWardenBClip(rig as never, name, t),
    liveryJoint: 'torso',
    liveryBoxes: [
      { size: [0.16, 0.08, 0.28], pos: [-0.36, 0.28, 0.0], rot: [0, 0, -0.25] },
      { size: [0.16, 0.08, 0.28], pos: [0.36, 0.28, 0.0], rot: [0, 0, 0.25] },
      { size: [0.26, 0.06, 0.08], pos: [0, 0.08, 0.18] },
    ],
    extraMuzzles: [
      { name: 'muzzleL', joint: 'lanceL', localPos: [0, -0.78, 0] },
      { name: 'muzzleR', joint: 'lanceR', localPos: [0, -0.78, 0] },
    ],
    clipAliases: { build: 'channel', gather: 'awaken', work: 'channel' },
  },
  skydrone: {
    scale: 0.48,
    flying: true,
    clips: SKYDRONE_B_CLIPS,
    build: () => buildSkydroneB({ style: 'realistic' }) as unknown as ForgeUnitRig<Record<string, THREE.Object3D>>,
    reset: (rig) => resetSkydroneBToRest(rig as never),
    evaluate: (rig, name, t) => evaluateSkydroneBClip(rig as never, name as never, t),
    liveryJoint: 'hull',
    liveryBoxes: [
      { size: [0.10, 0.08, 0.62], pos: [-0.46, 0.16, 0.0] },
      { size: [0.10, 0.08, 0.62], pos: [0.46, 0.16, 0.0] },
      { size: [0.54, 0.06, 0.12], pos: [0, 0.30, 0.28] },
    ],
    extraMuzzles: [
      { name: 'muzzleL', joint: 'barrelL', localPos: [0, 0, 0.645] },
      { name: 'muzzleR', joint: 'barrelR', localPos: [0, 0, 0.645] },
    ],
    clipAliases: { build: 'scan', gather: 'scan', work: 'aura_pulse' },
  },
};

const _hsl = { h: 0, s: 0, l: 0 };

function materialKey(mat: THREE.Material): string {
  const std = mat as THREE.MeshStandardMaterial;
  const col = std.color ? std.color.getHexString() : 'nocol';
  const emi = std.emissive ? std.emissive.getHexString() : 'noemi';
  const ei = std.emissiveIntensity ?? 0;
  const r = (std.roughness ?? 0.5).toFixed(2);
  const m = (std.metalness ?? 0).toFixed(2);
  const map = std.map?.uuid ?? '';
  const nrm = std.normalMap?.uuid ?? '';
  const rmp = std.roughnessMap?.uuid ?? '';
  const mmp = std.metalnessMap?.uuid ?? '';
  const tr = std.transparent ? 'T' : 'O';
  const op = (std.opacity ?? 1).toFixed(2);
  const fs = std.flatShading ? 'F' : 'S';
  const sd = std.side ?? THREE.FrontSide;
  return `${mat.type}|${col}|${emi}|${ei.toFixed(2)}|${r}|${m}|${map}|${nrm}|${rmp}|${mmp}|${tr}|${op}|${fs}|${sd}`;
}

function isPrimaryArmorMaterial(mat: THREE.Material): boolean {
  const std = mat as THREE.MeshStandardMaterial;
  if (!(std instanceof THREE.MeshStandardMaterial)) return false;
  if (std.transparent || (std.opacity ?? 1) < 0.92) return false;
  const emiSum = std.emissive ? std.emissive.r + std.emissive.g + std.emissive.b : 0;
  if (emiSum > 0.03 && (std.emissiveIntensity ?? 0) >= 0.15) return false;
  if (!std.color) return false;
  std.color.getHSL(_hsl);
  // Bright painted hulls or saturated faction armor — exclude dark gunmetal/rubber/tires
  if (_hsl.l < 0.24) return false;
  if (std.map) {
    // Textured PBR panels often use neutral white/pewter multiplier color so check metalness
    if ((std.metalness ?? 0) > 0.78 && _hsl.s < 0.12) return false;
    return true;
  }
  return _hsl.s >= 0.18 || _hsl.l >= 0.52;
}

function hasNamedAncestor(obj: THREE.Object3D, name: string, stopAt: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur && cur !== stopAt) {
    if (cur.name === name) return true;
    cur = cur.parent;
  }
  return false;
}

function normalizeForSkinnedMerge(
  srcGeo: THREE.BufferGeometry,
  relMatrix: THREE.Matrix4,
  boneIdx: number,
  colorHex?: number,
): THREE.BufferGeometry {
  const geo = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  geo.applyMatrix4(relMatrix);
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const count = geo.getAttribute('position').count;
  if (!geo.getAttribute('uv')) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  const skinIndex = new Uint16Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    skinIndex[i * 4] = boneIdx;
    skinWeight[i * 4] = 1;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  if (colorHex !== undefined) {
    const col = new THREE.Color(colorHex);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  for (const name of Object.keys(geo.attributes)) {
    if (name === 'position' || name === 'normal' || name === 'uv' || name === 'skinIndex' || name === 'skinWeight') continue;
    if (colorHex !== undefined && name === 'color') continue;
    geo.deleteAttribute(name);
  }
  return geo;
}

function normalizeForStaticMerge(
  srcGeo: THREE.BufferGeometry,
  worldMatrix: THREE.Matrix4,
  teamFlag: number,
  colorHex?: number,
): THREE.BufferGeometry {
  const geo = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  geo.applyMatrix4(worldMatrix);
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const count = geo.getAttribute('position').count;
  if (!geo.getAttribute('uv')) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  geo.setAttribute('teamMask', new THREE.BufferAttribute(new Float32Array(count).fill(teamFlag), 1));
  geo.setAttribute('partId', new THREE.BufferAttribute(new Float32Array(count), 1));
  if (colorHex !== undefined) {
    const col = new THREE.Color(colorHex);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  for (const name of Object.keys(geo.attributes)) {
    if (name === 'position' || name === 'normal' || name === 'uv' || name === 'teamMask' || name === 'partId') continue;
    geo.deleteAttribute(name);
  }
  return geo;
}

function safeMerge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (!geos.length) return null;
  if (geos.length === 1) return geos[0];
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  return merged ?? null;
}

const _matInv = new THREE.Matrix4();
const _matRel = new THREE.Matrix4();
const _scaleMat = new THREE.Matrix4();
const _tmpVec = new THREE.Vector3();

function colorOfMaterial(mat: THREE.Material): number {
  const std = mat as THREE.MeshStandardMaterial;
  if (std.color) return std.color.getHex();
  return 0xb8bec6;
}

export function buildForgeGameUnit(kind: RiggedUnitKind): ForgeGameUnit {
  const spec = FORGE_SPECS[kind];
  const scale = spec.scale;
  const rig = spec.build();
  spec.reset(rig);
  rig.root.updateMatrixWorld(true);

  // 1. Collect all animated nodes + intermediate ancestors from rig.root -> joints
  const nodeSet = new Set<THREE.Object3D>([rig.root]);
  for (const obj of Object.values(rig.joints)) {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      nodeSet.add(cur);
      if (cur === rig.root) break;
      cur = cur.parent;
    }
  }
  // Ensure deterministic parent-before-child bone ordering via DFS from rig.root
  const orderedNodes: THREE.Object3D[] = [];
  const visit = (obj: THREE.Object3D) => {
    if (!nodeSet.has(obj)) return;
    orderedNodes.push(obj);
    for (const child of obj.children) visit(child);
  };
  visit(rig.root);

  const jointNameByObj = new Map<THREE.Object3D, string>();
  for (const [jName, jObj] of Object.entries(rig.joints)) {
    if (jObj === rig.root) continue;
    jointNameByObj.set(jObj, jName);
  }

  const bones: THREE.Bone[] = [];
  const boneByObj = new Map<THREE.Object3D, THREE.Bone>();
  const boneIndexByObj = new Map<THREE.Object3D, number>();
  const usedBoneNames = new Set<string>();

  for (const obj of orderedNodes) {
    const bone = new THREE.Bone();
    let baseName = obj === rig.root ? 'forge_root' : jointNameByObj.get(obj) || obj.name || `bone_${bones.length}`;
    if (usedBoneNames.has(baseName)) baseName = `${baseName}_${bones.length}`;
    usedBoneNames.add(baseName);
    bone.name = baseName;
    bone.position.copy(obj.position).multiplyScalar(scale);
    bone.quaternion.copy(obj.quaternion);
    bone.scale.set(1, 1, 1);

    const parentBone = obj.parent ? boneByObj.get(obj.parent) : undefined;
    if (parentBone) parentBone.add(bone);

    boneIndexByObj.set(obj, bones.length);
    boneByObj.set(obj, bone);
    bones.push(bone);
  }

  // 2. Gather rigid meshes in rest pose, deduplicate materials, skip 'piston' subtrees
  const lod0Buckets = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  const lod1HullGeos: THREE.BufferGeometry[] = [];
  const staticHullGeos: THREE.BufferGeometry[] = [];
  const staticTeamGeos: THREE.BufferGeometry[] = [];
  const matCache = new Map<string, THREE.Material>();

  _scaleMat.makeScale(scale, scale, scale);

  rig.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (hasNamedAncestor(mesh, 'piston', rig.root)) return;

    // Nearest bone-mapped ancestor
    let boneNode: THREE.Object3D | null = mesh;
    while (boneNode && !boneIndexByObj.has(boneNode)) boneNode = boneNode.parent;
    if (!boneNode) boneNode = rig.root;
    const boneIdx = boneIndexByObj.get(boneNode) ?? 0;

    // Bind-pose world-space matrix scaled by unit scale (matches SkinnedMesh.bind(skeleton, identity))
    _matRel.multiplyMatrices(_scaleMat, mesh.matrixWorld);
    const relScale = new THREE.Vector3();
    _matRel.decompose(_tmpVec, new THREE.Quaternion(), relScale);

    const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!rawMat) return;
    // Custom non-skinned ShaderMaterials (e.g. skydrone thruster plumes) would ignore bone transforms;
    // replace them with a skinning-compatible additive MeshBasicMaterial and exclude from LOD1/static silhouette.
    const isCustomShader = rawMat instanceof THREE.ShaderMaterial;
    const effectiveMat = isCustomShader
      ? new THREE.MeshBasicMaterial({
          color: '#63f0e4',
          transparent: true,
          opacity: 0.30,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      : rawMat;
    const key = isCustomShader ? 'forge_plume_cyan' : materialKey(effectiveMat);
    let sharedMat = matCache.get(key);
    if (!sharedMat) {
      sharedMat = isCustomShader ? effectiveMat : effectiveMat.clone();
      sharedMat.name = isCustomShader ? 'forge_plume' : 'forge_pbr';
      sharedMat.userData = {
        ...rawMat.userData,
        shared: true,
        forgePrimaryArmor: !isCustomShader && isPrimaryArmorMaterial(effectiveMat),
      };
      matCache.set(key, sharedMat);
    }

    let bucket = lod0Buckets.get(key);
    if (!bucket) {
      bucket = { mat: sharedMat, geos: [] };
      lod0Buckets.set(key, bucket);
    }
    bucket.geos.push(normalizeForSkinnedMerge(mesh.geometry, _matRel, boneIdx));

    // Drop tiny micro-parts & additive plumes in LOD1 & far instanced silhouette for fast rendering
    if (isCustomShader) return;
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    const partRadius = (mesh.geometry.boundingSphere?.radius ?? 0) * Math.max(relScale.x, relScale.y, relScale.z);
    if (partRadius >= 0.032 * scale || mesh.geometry.getAttribute('position').count >= 72) {
      lod1HullGeos.push(normalizeForSkinnedMerge(mesh.geometry, _matRel, boneIdx, colorOfMaterial(rawMat)));
    }
  });

  // 3. Build diegetic team_color livery strips in bind-pose world space bound to torso/hull bone
  const liveryNode = rig.joints[spec.liveryJoint] ?? rig.root;
  const liveryBoneIdx = boneIndexByObj.get(liveryNode) ?? 0;
  const teamMat = new THREE.MeshStandardMaterial({
    name: 'team_color',
    color: new THREE.Color('#e39b3a'),
    emissive: new THREE.Color('#e39b3a'),
    emissiveIntensity: 0.28,
    roughness: 0.32,
    metalness: 0.28,
  });
  const teamGeos: THREE.BufferGeometry[] = [];
  for (const box of spec.liveryBoxes) {
    const g = new THREE.BoxGeometry(box.size[0], box.size[1], box.size[2]);
    const q = new THREE.Quaternion();
    if (box.rot) q.setFromEuler(new THREE.Euler(box.rot[0], box.rot[1], box.rot[2]));
    const localM = new THREE.Matrix4().compose(
      new THREE.Vector3(box.pos[0], box.pos[1], box.pos[2]),
      q,
      new THREE.Vector3(1, 1, 1),
    );
    _matRel.multiplyMatrices(_scaleMat, liveryNode.matrixWorld).multiply(localM);
    teamGeos.push(normalizeForSkinnedMerge(g, _matRel, liveryBoneIdx));
    g.dispose();
  }
  const mergedTeamGeo = safeMerge(teamGeos);

  // 4. Assemble SkinnedMesh root, LOD0, LOD1 & Skeleton
  const root = new THREE.Group();
  root.name = kind;
  const armature = new THREE.Group();
  armature.name = 'armature';
  armature.add(bones[0]);
  root.add(armature);
  root.updateMatrixWorld(true);

  const skeleton = new THREE.Skeleton(bones);
  const identity = new THREE.Matrix4();

  const lod0 = new THREE.Group();
  lod0.name = `${kind}_lod0`;
  let lod0Tris = 0;
  let lod0Draw = 0;
  for (const bucket of lod0Buckets.values()) {
    const merged = safeMerge(bucket.geos);
    if (!merged) continue;
    const sm = new THREE.SkinnedMesh(merged, bucket.mat);
    sm.name = bucket.mat.userData?.forgePrimaryArmor ? 'forge_armor' : 'forge_detail';
    sm.bind(skeleton, identity);
    lod0.add(sm);
    lod0Tris += merged.getAttribute('position').count / 3;
    lod0Draw += 1;
  }
  if (mergedTeamGeo) {
    const team0 = new THREE.SkinnedMesh(mergedTeamGeo, teamMat);
    team0.name = 'team_color';
    team0.bind(skeleton, identity);
    lod0.add(team0);
    lod0Tris += mergedTeamGeo.getAttribute('position').count / 3;
    lod0Draw += 1;
  }

  const lod1 = new THREE.Group();
  lod1.name = `${kind}_lod1`;
  lod1.visible = false;
  let lod1Tris = 0;
  let lod1Draw = 0;
  const mergedLod1Hull = safeMerge(lod1HullGeos);
  if (mergedLod1Hull) {
    const hull1Mat = new THREE.MeshStandardMaterial({
      name: 'forge_lod1_hull',
      color: new THREE.Color('#ffffff'),
      vertexColors: true,
      roughness: 0.55,
      metalness: 0.35,
    });
    hull1Mat.userData.shared = true;
    const hull1 = new THREE.SkinnedMesh(mergedLod1Hull, hull1Mat);
    hull1.name = 'hull';
    hull1.bind(skeleton, identity);
    lod1.add(hull1);
    lod1Tris += mergedLod1Hull.getAttribute('position').count / 3;
    lod1Draw += 1;
  }
  if (mergedTeamGeo) {
    const team1 = new THREE.SkinnedMesh(mergedTeamGeo.clone(), teamMat);
    team1.name = 'team_color';
    team1.bind(skeleton, identity);
    lod1.add(team1);
    lod1Tris += mergedTeamGeo.getAttribute('position').count / 3;
    lod1Draw += 1;
  }
  root.add(lod0, lod1);

  // 5. Place live animated attachment empties inside their parent bones
  const restAttachments: AttachmentMap = {
    muzzle: [0, 0.4, 0.3],
    carry: [0, 0.5, 0],
    selection_ring: [0, 0.03, 0],
  };
  for (const name of ['muzzle', 'carry'] as const) {
    const srcAtt = rig.attachments[name];
    let boneNode: THREE.Object3D = srcAtt.parent ?? rig.root;
    while (boneNode && !boneByObj.has(boneNode)) boneNode = boneNode.parent ?? rig.root;
    const targetBone = boneByObj.get(boneNode) ?? bones[0];
    _matInv.copy(boneNode.matrixWorld).invert();
    srcAtt.getWorldPosition(_tmpVec);
    _tmpVec.applyMatrix4(_matInv).multiplyScalar(scale);

    const node = new THREE.Object3D();
    node.name = name;
    node.position.copy(_tmpVec);
    targetBone.add(node);

    srcAtt.getWorldPosition(_tmpVec);
    restAttachments[name] = [_tmpVec.x * scale, _tmpVec.y * scale, _tmpVec.z * scale];
  }
  const selNode = new THREE.Object3D();
  selNode.name = 'selection_ring';
  selNode.position.set(0, 0.03, 0);
  root.add(selNode);

  if (spec.extraMuzzles) {
    for (const em of spec.extraMuzzles) {
      const jointObj = rig.joints[em.joint];
      const targetBone = jointObj ? boneByObj.get(jointObj) : undefined;
      if (!targetBone) continue;
      const node = new THREE.Object3D();
      node.name = em.name;
      node.position.set(em.localPos[0] * scale, em.localPos[1] * scale, em.localPos[2] * scale);
      targetBone.add(node);
    }
  }

  // 6. Bake AnimationClips (16 fps) including forge_root ground-seating & Rigger saw spin
  const fps = 16;
  const clipList: THREE.AnimationClip[] = [];
  const clipByName = new Map<string, THREE.AnimationClip>();
  const bakeEntries: [THREE.Object3D, THREE.Bone][] = orderedNodes.map((n) => [n, boneByObj.get(n)!]);

  for (const meta of spec.clips) {
    const count = Math.max(2, Math.ceil(meta.duration * fps) + 1);
    const times: number[] = [];
    const posBuf = new Map<string, number[]>();
    const quatBuf = new Map<string, number[]>();
    for (const [, bone] of bakeEntries) {
      posBuf.set(bone.name, []);
      quatBuf.set(bone.name, []);
    }

    // Pre-compute seamless saw spin turns for Rigger B
    let sawTurns = 0;
    if (spec.sawSpin && rig.joints.sawWheel && (meta.name === 'gather' || meta.name === 'build' || meta.name === 'work' || meta.name === 'attack')) {
      let rpmSum = 0;
      for (let i = 0; i < count; i++) {
        const fx = spec.evaluate(rig, meta.name, (i / (count - 1)) * meta.duration);
        rpmSum += fx.toolRpm;
      }
      sawTurns = Math.max(1, Math.round((rpmSum / count) * meta.duration * 2.0));
    }

    for (let i = 0; i < count; i++) {
      const frac = i / (count - 1);
      const t = frac * meta.duration;
      times.push(t);
      spec.evaluate(rig, meta.name, t);
      if (sawTurns > 0 && rig.joints.sawWheel) {
        rig.joints.sawWheel.rotation.z = -frac * sawTurns * Math.PI * 2;
      }
      for (const [srcObj, bone] of bakeEntries) {
        posBuf.get(bone.name)!.push(srcObj.position.x * scale, srcObj.position.y * scale, srcObj.position.z * scale);
        quatBuf.get(bone.name)!.push(srcObj.quaternion.x, srcObj.quaternion.y, srcObj.quaternion.z, srcObj.quaternion.w);
      }
    }

    const tracks: THREE.KeyframeTrack[] = [];
    for (const [, bone] of bakeEntries) {
      tracks.push(new THREE.VectorKeyframeTrack(`${bone.name}.position`, times, posBuf.get(bone.name)!));
      tracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, quatBuf.get(bone.name)!));
    }
    const clip = new THREE.AnimationClip(meta.name, meta.duration, tracks);
    clipList.push(clip);
    clipByName.set(meta.name, clip);
  }

  // Ensure standard gameplay aliases exist
  for (const [alias, sourceName] of Object.entries(spec.clipAliases)) {
    if (clipByName.has(alias)) continue;
    const src = clipByName.get(sourceName) ?? clipByName.get('idle');
    if (!src) continue;
    const cloned = src.clone();
    cloned.name = alias;
    clipList.push(cloned);
    clipByName.set(alias, cloned);
  }
  for (const dName of DEATH_CLIP_NAMES) {
    if (!clipByName.has(dName)) {
      const fallback = clipByName.get('death');
      if (fallback) {
        const cloned = fallback.clone();
        cloned.name = dName;
        clipList.push(cloned);
        clipByName.set(dName, cloned);
      }
    }
  }

  // 7. Bake static far-instance silhouette matching turnaround pose
  spec.reset(rig);
  spec.evaluate(rig, 'turnaround', 0);
  rig.root.updateMatrixWorld(true);
  rig.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (rawMat instanceof THREE.ShaderMaterial) return;
    if (hasNamedAncestor(mesh, 'piston', rig.root)) return;
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    const mScale = new THREE.Vector3();
    mesh.matrixWorld.decompose(_tmpVec, new THREE.Quaternion(), mScale);
    const r = (mesh.geometry.boundingSphere?.radius ?? 0) * Math.max(mScale.x, mScale.y, mScale.z);
    if (r < 0.032 && mesh.geometry.getAttribute('position').count < 72) return;
    _matRel.multiplyMatrices(_scaleMat, mesh.matrixWorld);
    staticHullGeos.push(normalizeForStaticMerge(mesh.geometry, _matRel, 0));
  });
  for (const box of spec.liveryBoxes) {
    const g = new THREE.BoxGeometry(box.size[0], box.size[1], box.size[2]);
    const q = new THREE.Quaternion();
    if (box.rot) q.setFromEuler(new THREE.Euler(box.rot[0], box.rot[1], box.rot[2]));
    const localM = new THREE.Matrix4().compose(
      new THREE.Vector3(box.pos[0], box.pos[1], box.pos[2]),
      q,
      new THREE.Vector3(1, 1, 1),
    );
    _matRel.multiplyMatrices(_scaleMat, liveryNode.matrixWorld).multiply(localM);
    staticTeamGeos.push(normalizeForStaticMerge(g, _matRel, 1));
    g.dispose();
  }
  const staticGeometry =
    safeMerge([...staticHullGeos, ...staticTeamGeos]) ?? new THREE.BoxGeometry(0.4, 0.4, 0.4);
  staticGeometry.computeBoundingSphere();

  // Compute exact world-scaled walk cycle stride for zero-slide foot locking
  const walkMeta = spec.clips.find((c) => c.name === 'walk');
  const walkStrideLocal =
    !spec.flying && walkMeta && walkMeta.groundSpeed > 0
      ? walkMeta.groundSpeed * walkMeta.duration * scale
      : undefined;

  // Apply turnaround rest pose to exported bones & compute bounds
  for (const [srcObj, bone] of bakeEntries) {
    bone.position.copy(srcObj.position).multiplyScalar(scale);
    bone.quaternion.copy(srcObj.quaternion);
    bone.scale.set(1, 1, 1);
  }
  root.updateMatrixWorld(true);
  const bbox = new THREE.Box3().setFromObject(lod0);
  const sphere = new THREE.Sphere();
  bbox.getBoundingSphere(sphere);

  const stats: AssetStats = {
    triangles: { lod0: Math.round(lod0Tris), lod1: Math.round(lod1Tris) },
    drawCalls: { lod0: lod0Draw, lod1: lod1Draw },
    bones: bones.length,
    influencesPerVertex: 1,
    textures: [],
    boundingRadius: Number((sphere.radius || 0.5).toFixed(3)),
    footprint: [1, 1],
    animations: clipList.map((c) => c.name),
  };

  // Dispose unreferenced raw source geometries (keep cloned textures alive for merged LOD0 materials)
  const usedGeos = new Set<THREE.BufferGeometry>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry) usedGeos.add(m.geometry);
  });
  rig.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry && !usedGeos.has(m.geometry)) m.geometry.dispose();
  });

  return {
    model: {
      id: kind,
      version: 'forge-b',
      root,
      clips: clipList,
      stats,
      attachments: restAttachments,
      footprint: [1, 1],
    },
    staticGeometry,
    walkStrideLocal,
  };
}
