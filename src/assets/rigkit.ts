import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AttachmentMap } from '../sim/defs.ts';
import { getArchitecturalGlassPBR, getIndustrialHullPBR } from '../render/pbr-surfaces.ts';

export interface TextureStat {
  name: string;
  width: number;
  height: number;
}

export interface AssetStats {
  triangles: { lod0: number; lod1: number };
  drawCalls: { lod0: number; lod1: number };
  bones: number;
  influencesPerVertex: number;
  textures: TextureStat[];
  boundingRadius: number;
  footprint: [number, number];
  animations: string[];
}

export interface BuiltModel {
  id: string;
  version: string;
  root: THREE.Group;
  clips: THREE.AnimationClip[];
  stats: AssetStats;
  attachments: AttachmentMap;
  footprint: [number, number];
}

export interface Chunk<B extends string = string> {
  geo: THREE.BufferGeometry;
  bone: B;
  bone2?: B;
  weight?: number;
  team: boolean;
}

export interface MaterialOptions {
  hullDark?: boolean;
  hullHex?: string;
  hullAccent?: string;
  metalness?: number;
  roughness?: number;
  glassRough?: number;
  glow?: number;
  glassPattern?: 'kiln' | 'prism' | 'lattice';
}

export const TEX = 512;

export function makeSkeleton<B extends string>(
  names: readonly B[],
  parent: Record<B, B | null>,
  world: Record<B, [number, number, number]>,
): { bones: THREE.Bone[]; index: Record<B, number> } {
  const bones: THREE.Bone[] = [];
  const index = {} as Record<B, number>;
  const byName = new Map<B, THREE.Bone>();
  for (const name of names) {
    const bone = new THREE.Bone();
    bone.name = name;
    const parentName = parent[name];
    const parentWorld = parentName ? world[parentName] : [0, 0, 0];
    const at = world[name];
    bone.position.set(at[0] - parentWorld[0], at[1] - parentWorld[1], at[2] - parentWorld[2]);
    if (parentName) byName.get(parentName)?.add(bone);
    byName.set(name, bone);
    index[name] = bones.length;
    bones.push(bone);
  }
  return { bones, index };
}

export function assembleSkinnedUnit<B extends string>(opts: {
  id: string;
  version: string;
  bones: THREE.Bone[];
  index: Record<B, number>;
  lod0Parts: Chunk<B>[];
  lod1Parts: Chunk<B>[];
  materials: { hull: THREE.MeshStandardMaterial; team: THREE.MeshStandardMaterial; textures: TextureStat[] };
  clips: THREE.AnimationClip[];
  attachments: AttachmentMap;
  footprint?: [number, number];
}): BuiltModel {
  const { id, version, bones, index, lod0Parts, lod1Parts, materials, clips, attachments } = opts;
  const footprint = opts.footprint ?? [1, 1];
  const root = new THREE.Group();
  root.name = `${id}@${version}`;
  const armature = new THREE.Group();
  armature.name = 'armature';
  armature.add(bones[0]);
  root.add(armature);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const lod0 = new THREE.Group();
  lod0.name = `${id}_lod0`;
  const lod1 = new THREE.Group();
  lod1.name = `${id}_lod1`;
  lod1.visible = false;
  const hull0 = skinnedMesh(lod0Parts.filter((p) => !p.team), index, skeleton, materials.hull);
  const team0 = skinnedMesh(lod0Parts.filter((p) => p.team), index, skeleton, materials.team);
  const hull1 = skinnedMesh(lod1Parts.filter((p) => !p.team), index, skeleton, materials.hull);
  const team1 = skinnedMesh(lod1Parts.filter((p) => p.team), index, skeleton, materials.team);
  hull0.name = 'hull';
  team0.name = 'team_color';
  hull1.name = 'hull';
  team1.name = 'team_color';
  lod0.add(hull0, team0);
  lod1.add(hull1, team1);
  root.add(lod0, lod1);
  const identity = new THREE.Matrix4();
  for (const mesh of [hull0, team0, hull1, team1]) mesh.bind(skeleton, identity);
  placeEmpties(root, attachments);
  const rest: Record<string, { p: number[]; q: number[]; s: number[] }> = {};
  for (const bone of bones) {
    rest[bone.name] = { p: bone.position.toArray(), q: bone.quaternion.toArray(), s: bone.scale.toArray() };
  }
  root.userData.rest = rest;
  const stats = measureSkinned(hull0, team0, hull1, team1, bones.length, materials.textures, footprint);
  stats.animations = clips.map((clip) => clip.name);
  root.userData.stats = stats;
  root.userData.version = version;
  return { id, version, root, clips, stats, attachments, footprint };
}

export function poseModel(model: BuiltModel, clipName: string, time: number): THREE.AnimationMixer {
  const rest = model.root.userData.rest as Record<string, { p: number[]; q: number[]; s: number[] }> | undefined;
  model.root.traverse((obj) => {
    const bone = obj as THREE.Bone;
    if (!bone.isBone) return;
    const saved = rest?.[bone.name];
    if (!saved) return;
    bone.position.fromArray(saved.p);
    bone.quaternion.fromArray(saved.q);
    bone.scale.fromArray(saved.s);
  });
  const mixer = new THREE.AnimationMixer(model.root);
  const clip = THREE.AnimationClip.findByName(model.clips, clipName);
  if (!clip) throw new Error(`Missing clip ${clipName}`);
  const action = mixer.clipAction(clip);
  action.reset();
  action.play();
  mixer.setTime(time);
  model.root.updateMatrixWorld(true);
  return mixer;
}

export function makeUnitMaterials(opts: MaterialOptions): {
  hull: THREE.MeshStandardMaterial;
  team: THREE.MeshStandardMaterial;
  textures: TextureStat[];
} {
  const hullHex = typeof opts.hullHex === 'string' ? opts.hullHex : opts.hullDark ? '#58606a' : '#858e99';
  const hullAccent = opts.hullAccent ?? '#9e7d47';
  const hullPbr = getIndustrialHullPBR(hullHex, hullAccent);
  const glassPbr = getArchitecturalGlassPBR(opts.glassPattern ?? 'kiln');
  const hullMap = hullPbr?.map ?? paintHull(opts.hullHex ?? Boolean(opts.hullDark), opts.hullAccent);
  const teamMap = glassPbr?.map ?? paintGlass(opts.glassPattern ?? 'kiln');
  const hull = new THREE.MeshStandardMaterial({
    name: 'hull',
    color: hullMap ? new THREE.Color('#ffffff') : new THREE.Color('#c5ccd4'),
    map: hullMap,
    ...(hullPbr ? { normalMap: hullPbr.normalMap, normalScale: new THREE.Vector2(0.85, 0.85), roughnessMap: hullPbr.roughnessMap, metalnessMap: hullPbr.metalnessMap } : {}),
    roughness: hullPbr ? 0.92 : (opts.roughness ?? 0.48),
    metalness: hullPbr ? 0.86 : (opts.metalness ?? 0.68),
  });
  const team = new THREE.MeshStandardMaterial({
    name: 'team_color',
    color: new THREE.Color('#e39b3a'),
    map: teamMap,
    ...(glassPbr ? { normalMap: glassPbr.normalMap, normalScale: new THREE.Vector2(0.65, 0.65), roughnessMap: glassPbr.roughnessMap } : {}),
    emissive: new THREE.Color('#e39b3a'),
    emissiveIntensity: Math.min(0.62, (opts.glow ?? 1.0) * 0.45),
    roughness: glassPbr ? 0.85 : (opts.glassRough ?? 0.14),
    metalness: 0.14,
  });
  return {
    hull,
    team,
    textures: [
      { name: 'hull', width: TEX, height: TEX },
      { name: 'team_color', width: TEX, height: TEX },
    ],
  };
}

export function paintHull(darkOrHex: boolean | string, accent = '#8d734c'): THREE.CanvasTexture | null {
  const canvas = canvas2d();
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = typeof darkOrHex === 'string' ? darkOrHex : darkOrHex ? '#6e767e' : '#c9cfd6';
  ctx.fillRect(0, 0, TEX, TEX);
  ctx.strokeStyle = 'rgba(90, 98, 108, 0.45)';
  ctx.lineWidth = 1;
  for (let y = 0; y < TEX; y += 3) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(TEX, y + Math.sin(y * 0.15) * 1.5);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(48, 54, 62, 0.7)';
  ctx.lineWidth = 4;
  ctx.strokeRect(28, 28, TEX - 56, TEX - 56);
  ctx.strokeRect(56, 150, 200, 180);
  ctx.strokeRect(280, 170, 160, 140);
  ctx.fillStyle = accent;
  for (let i = 0; i < 18; i++) {
    const x = 48 + (i % 6) * 78;
    const y = 70 + Math.floor(i / 6) * 140;
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255, 244, 220, 0.35)';
  ctx.fillRect(0, 40, TEX, 18);
  return finishTexture(canvas);
}

export function paintGlass(pattern: 'kiln' | 'prism' | 'lattice' = 'kiln'): THREE.CanvasTexture | null {
  const canvas = canvas2d();
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#f4f1ea';
  ctx.fillRect(0, 0, TEX, TEX);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = pattern === 'prism' ? 10 : 8;
  for (let i = -4; i < 12; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 48, TEX);
    ctx.lineTo(i * 48 + (pattern === 'prism' ? 140 : 220), 0);
    ctx.stroke();
  }
  if (pattern === 'lattice') {
    ctx.strokeStyle = 'rgba(90, 82, 68, 0.35)';
    ctx.lineWidth = 6;
    for (let y = 64; y < TEX; y += 96) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(TEX, y);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = 'rgba(70, 60, 48, 0.28)';
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, TEX - 36, TEX - 36);
  const glow = ctx.createRadialGradient(TEX * 0.5, TEX * 0.45, 20, TEX * 0.5, TEX * 0.45, 220);
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, TEX, TEX);
  return finishTexture(canvas);
}

function canvas2d(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = TEX;
  canvas.height = TEX;
  return canvas;
}

function finishTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function skinnedMesh<B extends string>(
  parts: Chunk<B>[],
  index: Record<B, number>,
  skeleton: THREE.Skeleton,
  material: THREE.Material,
): THREE.SkinnedMesh {
  const geos = parts.map((part) => {
    const tagged = tagSkin(part, index);
    return tagged.index ? tagged.toNonIndexed() : tagged;
  });
  const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
  if (!merged) throw new Error('Skinned unit geometry failed to merge');
  merged.computeBoundingSphere();
  const mesh = new THREE.SkinnedMesh(merged, material);
  mesh.frustumCulled = false;
  mesh.skeleton = skeleton;
  return mesh;
}

function tagSkin<B extends string>(part: Chunk<B>, index: Record<B, number>): THREE.BufferGeometry {
  const geo = part.geo;
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const count = geo.getAttribute('position').count;
  if (!geo.getAttribute('uv')) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  const skinIndex = new Uint16Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  const a = index[part.bone];
  const b = part.bone2 ? index[part.bone2] : 0;
  const w = part.bone2 ? (part.weight ?? 0.75) : 1;
  for (let i = 0; i < count; i++) {
    skinIndex[i * 4] = a;
    skinIndex[i * 4 + 1] = b;
    skinWeight[i * 4] = w;
    skinWeight[i * 4 + 1] = part.bone2 ? 1 - w : 0;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  return geo;
}

export function placeEmpties(root: THREE.Group, attachments: AttachmentMap): void {
  for (const name of ['muzzle', 'carry', 'selection_ring'] as const) {
    const node = new THREE.Object3D();
    node.name = name;
    const at = attachments[name];
    node.position.set(at[0], at[1], at[2]);
    root.add(node);
  }
}

export function measureSkinned(
  hull0: THREE.SkinnedMesh,
  team0: THREE.SkinnedMesh,
  hull1: THREE.SkinnedMesh,
  team1: THREE.SkinnedMesh,
  bones: number,
  textures: TextureStat[],
  footprint: [number, number] = [1, 1],
): AssetStats {
  const lod0 = triCount(hull0.geometry) + triCount(team0.geometry);
  const lod1 = triCount(hull1.geometry) + triCount(team1.geometry);
  const box = new THREE.Box3();
  for (const mesh of [hull0, team0]) {
    mesh.geometry.computeBoundingBox();
    if (mesh.geometry.boundingBox) box.union(mesh.geometry.boundingBox);
  }
  const sphere = new THREE.Sphere();
  box.getBoundingSphere(sphere);
  return {
    triangles: { lod0, lod1 },
    drawCalls: { lod0: 2, lod1: 2 },
    bones,
    influencesPerVertex: maxInfluences(hull0.geometry, team0.geometry, hull1.geometry, team1.geometry),
    textures,
    boundingRadius: Number(sphere.radius.toFixed(3)),
    footprint,
    animations: [],
  };
}

function triCount(geo: THREE.BufferGeometry): number {
  if (geo.index) return geo.index.count / 3;
  return geo.getAttribute('position').count / 3;
}

function maxInfluences(...geos: THREE.BufferGeometry[]): number {
  let max = 1;
  for (const geo of geos) {
    const weights = geo.getAttribute('skinWeight');
    if (!weights) continue;
    for (let i = 0; i < weights.count; i++) {
      let n = 0;
      for (let k = 0; k < weights.itemSize; k++) if (weights.getComponent(i, k) > 0.001) n++;
      if (n > max) max = n;
    }
  }
  return max;
}

export function box(w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  return place(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
}

export function cyl(
  rTop: number,
  rBot: number,
  height: number,
  seg: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  return place(new THREE.CylinderGeometry(rTop, rBot, height, seg), x, y, z, rx, ry, rz);
}

export function sph(r: number, w: number, h: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(r, w, h);
  if (sx !== 1 || sy !== 1 || sz !== 1) geo.scale(sx, sy, sz);
  return place(geo, x, y, z, 0, 0, 0);
}

export function cone(r: number, h: number, seg: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  return place(new THREE.ConeGeometry(r, h, seg), x, y, z, rx, ry, rz);
}

/** Frustum-tapered box narrowing or widening along local Z (+Z is front). */
export function taperBox(
  wFront: number,
  hFront: number,
  wBack: number,
  hBack: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(1, 1, depth);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const front = pos.getZ(i) > 0;
    pos.setX(i, pos.getX(i) * (front ? wFront : wBack));
    pos.setY(i, pos.getY(i) * (front ? hFront : hBack));
  }
  geo.computeVertexNormals();
  return place(geo, x, y, z, rx, ry, rz);
}

/** Swept delta blade tapering from root at `x` toward outer wingtip (`side` = -1 left, +1 right). */
export function sweptBlade(
  side: -1 | 1,
  rootChord: number,
  tipChord: number,
  span: number,
  thick: number,
  sweepZ: number,
  liftY: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(span, 1, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const isTip = pos.getX(i) * side > 0;
    const chord = isTip ? tipChord : rootChord;
    const h = isTip ? thick * 0.42 : thick;
    pos.setZ(i, pos.getZ(i) * chord + (isTip ? sweepZ : 0));
    pos.setY(i, pos.getY(i) * h + (isTip ? liftY : 0));
  }
  geo.computeVertexNormals();
  return place(geo, x, y, z, rx, ry, rz);
}

export function torus(
  radius: number,
  tube: number,
  radial: number,
  tubular: number,
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
): THREE.BufferGeometry {
  return place(new THREE.TorusGeometry(radius, tube, radial, tubular), x, y, z, rx, ry, rz);
}

export function along(from: [number, number, number], to: [number, number, number], radius: number, seg: number): THREE.BufferGeometry {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const dir = b.clone().sub(a);
  const len = Math.max(0.001, dir.length());
  const geo = new THREE.CylinderGeometry(radius, radius, len, seg);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const mid = a.add(b).multiplyScalar(0.5);
  geo.applyMatrix4(new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
  return geo;
}

export function place(geo: THREE.BufferGeometry, x: number, y: number, z: number, rx: number, ry: number, rz: number): THREE.BufferGeometry {
  geo.applyMatrix4(
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1),
    ),
  );
  return geo;
}

export function frames(duration: number): number[] {
  const steps = Math.round(duration * 30);
  const times: number[] = [];
  for (let i = 0; i <= steps; i++) times.push(i / 30);
  return times;
}

export function quatTrack(bone: string, times: number[], eulers: Array<[number, number, number]>): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  let prev: THREE.Quaternion | null = null;
  for (const [x, y, z] of eulers) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ'));
    if (prev && prev.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    prev = q.clone();
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, values);
}

export function posTrack(bone: string, times: number[], values: number[]): THREE.VectorKeyframeTrack {
  return new THREE.VectorKeyframeTrack(`${bone}.position`, times, values);
}

export function scaleTrack(bone: string, times: number[], values: number[]): THREE.VectorKeyframeTrack {
  return new THREE.VectorKeyframeTrack(`${bone}.scale`, times, values);
}

export function smooth(t: number, a: number, b: number): number {
  if (t <= a) return 0;
  if (t >= b) return 1;
  const u = (t - a) / (b - a);
  return u * u * (3 - 2 * u);
}

export function bell(t: number, a: number, b: number): number {
  if (t <= a || t >= b) return 0;
  const u = (t - a) / (b - a);
  return Math.sin(u * Math.PI);
}

/** Local-space ground travel distance per full `'walk'` clip cycle (`2 * halfStride / stanceFrac`). */
export const WALK_STRIDE_CYCLE_LOCAL: Record<string, number> = {
  courier: 0.76,   // halfStride 0.19 / stanceFrac 0.50
  dart: 0.9565,    // halfStride 0.22 / stanceFrac 0.46
  rampart: 0.4821, // halfStride 0.135 / stanceFrac 0.56
  bastion: 0.3548, // halfStride 0.11 / stanceFrac 0.62
};

/** Wrap angle to [-PI, PI]. */
export function wrapPi(a: number): number {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/** Encode a quaternion list directly into a track with shortest-hemisphere continuity. */
export function quatListTrack(bone: string, times: number[], quats: THREE.Quaternion[]): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  let prev: THREE.Quaternion | null = null;
  for (const raw of quats) {
    const q = raw.clone().normalize();
    if (prev && prev.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    prev = q.clone();
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, values);
}

export interface FootCycleOpts {
  stanceFrac: number;
  halfStride: number;
  centerZ: number;
  restY: number;
  lift: number;
  heelStrikePitch: number;
  toeOffPitch: number;
}

export interface FootCycleSample {
  y: number;
  z: number;
  pitch: number;
  stance: boolean;
}

/**
 * Sample a grounded footfall trajectory in unit local space (+Z forward, +Y up):
 * - Stance (`0 <= u < stanceFrac`): exact constant-velocity linear sweep backward along -Z, pinned flat at `restY`.
 * - Swing (`stanceFrac <= u < 1`): smooth S-curve forward return with crisp vertical clearance arc.
 */
export function sampleFootCycle(phase: number, opts: FootCycleOpts): FootCycleSample {
  const u = ((phase % 1) + 1) % 1;
  const { stanceFrac, halfStride, centerZ, restY, lift, heelStrikePitch, toeOffPitch } = opts;
  if (u < stanceFrac) {
    const s = u / stanceFrac;
    const z = centerZ + halfStride * (1 - 2 * s);
    let pitch = 0;
    if (s < 0.12) {
      const k = 1 - smooth(s, 0, 0.12);
      pitch = heelStrikePitch * k;
    } else if (s > 0.84) {
      const k = smooth(s, 0.84, 1);
      pitch = toeOffPitch * k;
    }
    return { y: restY, z, pitch, stance: true };
  }
  const w = (u - stanceFrac) / Math.max(0.001, 1 - stanceFrac);
  const prog = w * w * w * (w * (w * 6 - 15) + 10);
  const z = centerZ + halfStride * (-1 + 2 * prog);
  const y = restY + lift * Math.pow(Math.sin(w * Math.PI), 0.85);
  let pitch: number;
  if (w < 0.45) {
    const k = smooth(w, 0, 0.45);
    pitch = toeOffPitch * (1 - k) + 0.08 * k;
  } else {
    const k = smooth(w, 0.45, 1);
    pitch = 0.08 * (1 - k) + heelStrikePitch * k;
  }
  return { y, z, pitch, stance: false };
}

/** Max vertical hip height that can still reach `(footZ, footY)` without hyper-extending. */
export function maxHipYForReach(
  hipRest: readonly [number, number, number],
  kneeRest: readonly [number, number, number],
  footRest: readonly [number, number, number],
  hipZ: number,
  footZ: number,
  footY: number,
  safety = 0.992,
): number {
  const l1 = Math.hypot(kneeRest[2] - hipRest[2], kneeRest[1] - hipRest[1]);
  const l2 = Math.hypot(footRest[2] - kneeRest[2], footRest[1] - kneeRest[1]);
  const maxReach = (l1 + l2) * safety;
  const dz = footZ - hipZ;
  if (Math.abs(dz) >= maxReach) return footY + 0.02;
  return footY + Math.sqrt(maxReach * maxReach - dz * dz);
}

/**
 * Analytical 2-bone sagittal IK around local +X (`alpha = atan2(z, y)`):
 * - `bendSign = -1` for forward humanoid knees (`courier`, `rampart`)
 * - `bendSign = +1` for backward digitigrade knees (`dart`)
 * Returns local delta Euler X angles `[hipRx, kneeRx, footRx]`.
 */
export function solveSagittalLegIK(
  hipRest: readonly [number, number, number],
  kneeRest: readonly [number, number, number],
  footRest: readonly [number, number, number],
  hipCurY: number,
  hipCurZ: number,
  targetY: number,
  targetZ: number,
  bendSign: -1 | 1,
  footPitchWorld: number,
): { hipRx: number; kneeRx: number; footRx: number } {
  const u1y = kneeRest[1] - hipRest[1];
  const u1z = kneeRest[2] - hipRest[2];
  const u2y = footRest[1] - kneeRest[1];
  const u2z = footRest[2] - kneeRest[2];
  const l1 = Math.hypot(u1z, u1y);
  const l2 = Math.hypot(u2z, u2y);
  const a1Rest = Math.atan2(u1z, u1y);
  const a2Rest = Math.atan2(u2z, u2y);

  const dy = targetY - hipCurY;
  const dz = targetZ - hipCurZ;
  const rawD = Math.hypot(dz, dy);
  const dMin = Math.abs(l1 - l2) + 0.004;
  const dMax = (l1 + l2) * 0.996;
  const d = Math.min(dMax, Math.max(dMin, rawD));

  const cosBeta = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const cosGamma = Math.max(-1, Math.min(1, (l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2)));
  const beta = Math.acos(cosBeta);
  const gamma = Math.acos(cosGamma);

  const aTarget = Math.atan2(dz, dy);
  const a1 = aTarget + bendSign * beta;
  const a2 = a1 - bendSign * (Math.PI - gamma);

  const hipRx = wrapPi(a1 - a1Rest);
  const kneeRx = wrapPi(a2 - a2Rest - hipRx);
  const footRx = wrapPi(footPitchWorld - (hipRx + kneeRx));
  return { hipRx, kneeRx, footRx };
}

function basisFromDirAndSide(dir: THREE.Vector3, side: THREE.Vector3): THREE.Quaternion {
  const x = dir.clone().normalize();
  const z = side.clone().normalize();
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

/**
 * Analytical 3D 2-bone leg IK for splayed quadruped walkers (`bastion`).
 * Exact at rest (`hipCur == hipRest && footTarget == footRest` => identity rotations) and
 * keeps the ankle/foot pad level at `footWorldPitch` during stance.
 */
export function solve3DLegIK(
  hipRest: readonly [number, number, number],
  kneeRest: readonly [number, number, number],
  footRest: readonly [number, number, number],
  hipCur: readonly [number, number, number],
  footTarget: readonly [number, number, number],
  poleDir: readonly [number, number, number],
  footWorldPitch = 0,
): { qHip: THREE.Quaternion; qKnee: THREE.Quaternion; qFoot: THREE.Quaternion } {
  const h0 = new THREE.Vector3(...hipRest);
  const k0 = new THREE.Vector3(...kneeRest);
  const f0 = new THREE.Vector3(...footRest);
  const u0 = k0.clone().sub(h0);
  const v0 = f0.clone().sub(k0);
  const d0 = f0.clone().sub(h0);
  const l1 = u0.length();
  const l2 = v0.length();
  const pole = new THREE.Vector3(...poleDir).normalize();

  const d0Dir = d0.clone().normalize();
  const restBend = pole.clone().addScaledVector(d0Dir, -pole.dot(d0Dir)).normalize();
  const restSide = new THREE.Vector3().crossVectors(d0Dir, restBend).normalize();

  const h = new THREE.Vector3(...hipCur);
  const f = new THREE.Vector3(...footTarget);
  const toFoot = f.clone().sub(h);
  const rawD = toFoot.length();
  const dMin = Math.abs(l1 - l2) + 0.004;
  const dMax = (l1 + l2) * 0.996;
  const d = Math.min(dMax, Math.max(dMin, rawD));
  const dir = rawD > 1e-6 ? toFoot.divideScalar(rawD) : d0Dir.clone();

  const bendDir = pole.clone().addScaledVector(dir, -pole.dot(dir));
  if (bendDir.lengthSq() < 1e-8) bendDir.copy(restBend);
  else bendDir.normalize();
  const solvedSide = new THREE.Vector3().crossVectors(dir, bendDir).normalize();

  const cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const knee = h.clone().addScaledVector(dir, l1 * cosA).addScaledVector(bendDir, l1 * sinA);
  const u = knee.clone().sub(h);
  const v = f.clone().sub(knee);

  const qRestU = basisFromDirAndSide(u0, restSide);
  const qSolvedU = basisFromDirAndSide(u, solvedSide);
  const qRestV = basisFromDirAndSide(v0, restSide);
  const qSolvedV = basisFromDirAndSide(v, solvedSide);

  const qHipWorld = qSolvedU.multiply(qRestU.invert());
  const qKneeWorld = qSolvedV.multiply(qRestV.invert());
  const qFootWorld = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), footWorldPitch);

  const qHip = qHipWorld.clone();
  const qKnee = qHipWorld.clone().invert().multiply(qKneeWorld);
  const qFoot = qKneeWorld.clone().invert().multiply(qFootWorld);
  return { qHip, qKnee, qFoot };
}

export const DEATH_CLIP_NAMES = ['death', 'death_2', 'death_3', 'death_4', 'death_explode'] as const;
export type DeathClipName = (typeof DEATH_CLIP_NAMES)[number];

/** Detonation timestamp (seconds into `death_explode`) per unit kind for synced VFX/audio. */
export const DEATH_EXPLODE_AT: Record<string, number> = {
  courier: 0.35,
  dart: 0.34,
  rampart: 0.40,
  bastion: 0.44,
  prism: 0.36,
  warden: 0.40,
  skydrone: 0.34,
};

/**
 * Gravity-accelerated fall from 0 -> 1 over `[startT, impactT]`, followed by a damped
 * impact bounce settling smoothly at 1.0.
 */
export function impactFall(t: number, startT: number, impactT: number, bounce = 0.08): number {
  if (t <= startT) return 0;
  if (t <= impactT) {
    const u = (t - startT) / Math.max(1e-4, impactT - startT);
    return u * u;
  }
  const v = Math.min(1, (t - impactT) / Math.max(0.08, 0.32));
  return 1 - bounce * Math.sin(v * Math.PI) * Math.exp(-3.5 * v);
}

/**
 * Ballistic debris offset `(dx, dy, dz)` relative to bone origin for explosion fragments.
 * Launches parabolically for `tau > 0`, bounces once on the ground plane (`dy = -groundDrop`),
 * and damps horizontally to rest cleanly ON the ground.
 */
export function ballisticOffset(
  tau: number,
  vx: number,
  vy: number,
  vz: number,
  groundDrop: number,
  g = 7.5,
): [number, number, number] {
  if (tau <= 0) return [0, 0, 0];
  const drop = Math.max(0.0, groundDrop);
  const disc = Math.max(0, vy * vy + 2 * g * drop);
  const tHit = (vy + Math.sqrt(disc)) / g;
  if (tau <= tHit) {
    return [vx * tau, vy * tau - 0.5 * g * tau * tau, vz * tau];
  }
  // Single damped ground bounce then slide to rest flush at -groundDrop
  const rest = 0.28;
  const vy1 = Math.abs(vy - g * tHit) * rest;
  const tBounce = (2 * vy1) / g;
  const tb = tau - tHit;
  const drag = Math.exp(-tb * 4.5);
  const horiz = tHit + ((1 - drag) / 4.5) * 0.85;
  if (tb <= tBounce && tBounce > 0.01) {
    const y = Math.max(-drop, -drop + vy1 * tb - 0.5 * g * tb * tb);
    return [vx * horiz, y, vz * horiz];
  }
  return [vx * horiz, -drop, vz * horiz];
}
