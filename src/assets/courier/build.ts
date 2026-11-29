import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AttachmentMap } from '../../sim/defs.ts';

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

interface Profile {
  id: string;
  /** Radial segments on the stilts. */
  legSeg: number;
  /** Crucible segments (width, height). */
  crucible: [number, number];
  /** Glass plates around the crucible. */
  panels: number;
  panelOrbit: number;
  panelDepth: number;
  panelSize: [number, number, number];
  crucibleScale: [number, number, number];
  conduits: number;
  yoke: 'bar' | 'cradle' | 'basket';
  yokeAt: [number, number, number];
  crystalAt: [number, number, number];
  crystalSize: number;
  head: 'cap' | 'chimney' | 'lantern';
  tool: 'rod' | 'paddle' | 'iron';
  feet: 'peg' | 'pad';
  collar: boolean;
  core: boolean;
  neck: boolean;
  studs: boolean;
  basketLiner: boolean;
  headDrop: number;
  hullDark: boolean;
  equator: boolean;
  hoopSeg: [number, number];
  glassRough: number;
  /** When set, conduits end at the seated lamp instead of the old chimney height. */
  seatedConduits: boolean;
  lampStyle: 'pane' | 'core';
  glow: number;
  walkStride: number;
  gatherDip: number;
  buildSwing: number;
  bob: number;
}

const TEX = 512;

const PROFILES: Record<string, Profile> = {
  v1: {
    id: 'v1',
    legSeg: 9,
    crucible: [16, 12],
    panels: 4,
    panelOrbit: 0.145,
    panelDepth: 0.1,
    panelSize: [0.09, 0.16, 0.012],
    crucibleScale: [1, 1, 1],
    conduits: 3,
    yoke: 'cradle',
    yokeAt: [-0.3, 0.58, -0.08],
    crystalAt: [-0.3, 0.56, -0.08],
    crystalSize: 0.09,
    head: 'chimney',
    tool: 'paddle',
    feet: 'pad',
    collar: true,
    core: true,
    neck: false,
    studs: true,
    basketLiner: false,
    headDrop: 0,
    hullDark: false,
    equator: false,
    hoopSeg: [8, 12],
    glassRough: 0.16,
    seatedConduits: false,
    lampStyle: 'pane',
    glow: 0.62,
    walkStride: 0.55,
    gatherDip: 0.1,
    buildSwing: 0.85,
    bob: 0.02,
  },
  v2: {
    id: 'v2',
    legSeg: 9,
    crucible: [16, 12],
    panels: 5,
    panelOrbit: 0.22,
    panelDepth: 0.16,
    panelSize: [0.11, 0.2, 0.02],
    crucibleScale: [1.18, 0.78, 1.02],
    conduits: 4,
    yoke: 'basket',
    yokeAt: [-0.48, 0.5, 0.06],
    crystalAt: [-0.48, 0.5, 0.06],
    crystalSize: 0.12,
    head: 'lantern',
    tool: 'iron',
    feet: 'pad',
    collar: true,
    core: false,
    neck: true,
    studs: true,
    basketLiner: true,
    headDrop: 0,
    hullDark: false,
    equator: false,
    hoopSeg: [8, 12],
    glassRough: 0.16,
    seatedConduits: false,
    lampStyle: 'pane',
    glow: 0.95,
    walkStride: 0.72,
    gatherDip: 0.16,
    buildSwing: 1.35,
    bob: 0.028,
  },
  v3: {
    id: 'v3',
    legSeg: 9,
    crucible: [16, 12],
    panels: 4,
    panelOrbit: 0.22,
    panelDepth: 0.16,
    panelSize: [0.038, 0.24, 0.014],
    crucibleScale: [1.16, 0.8, 1.04],
    conduits: 4,
    yoke: 'basket',
    yokeAt: [-0.48, 0.5, 0.06],
    crystalAt: [-0.48, 0.5, 0.06],
    crystalSize: 0.12,
    head: 'lantern',
    tool: 'iron',
    feet: 'pad',
    collar: false,
    core: false,
    neck: true,
    studs: false,
    basketLiner: false,
    headDrop: 0.09,
    hullDark: true,
    equator: true,
    hoopSeg: [12, 18],
    glassRough: 0.08,
    seatedConduits: false,
    lampStyle: 'pane',
    glow: 1.2,
    walkStride: 0.72,
    gatherDip: 0.16,
    buildSwing: 1.35,
    bob: 0.028,
  },
  v4: {
    id: 'v4',
    legSeg: 9,
    crucible: [16, 12],
    panels: 3,
    panelOrbit: 0.21,
    panelDepth: 0.15,
    panelSize: [0.036, 0.15, 0.014],
    crucibleScale: [1.16, 0.8, 1.04],
    conduits: 4,
    yoke: 'basket',
    yokeAt: [-0.48, 0.5, 0.06],
    crystalAt: [-0.48, 0.5, 0.06],
    crystalSize: 0.12,
    head: 'lantern',
    tool: 'iron',
    feet: 'pad',
    collar: false,
    core: false,
    neck: true,
    studs: false,
    basketLiner: false,
    headDrop: 0.09,
    hullDark: true,
    equator: true,
    hoopSeg: [12, 18],
    glassRough: 0.08,
    seatedConduits: true,
    lampStyle: 'core',
    glow: 1.25,
    walkStride: 0.72,
    gatherDip: 0.16,
    buildSwing: 1.35,
    bob: 0.028,
  },
};

export const COURIER_VERSIONS: readonly string[] = Object.keys(PROFILES);

const BONE_NAMES = [
  'root',
  'pelvis',
  'spine',
  'chest',
  'head',
  'lamp',
  'tool',
  'yoke',
  'load',
  'hipL',
  'kneeL',
  'footL',
  'hipR',
  'kneeR',
  'footR',
] as const;

type BoneName = (typeof BONE_NAMES)[number];

const WORLD: Record<BoneName, [number, number, number]> = {
  root: [0, 0, 0],
  pelvis: [0, 0.42, 0],
  spine: [0, 0.54, 0.012],
  chest: [0, 0.68, 0.03],
  head: [0, 0.9, 0.02],
  lamp: [0, 1.05, 0.03],
  tool: [0.13, 0.7, 0.12],
  yoke: [-0.04, 0.66, -0.02],
  load: [-0.3, 0.56, -0.08],
  hipL: [-0.1, 0.4, 0.01],
  kneeL: [-0.1, 0.22, 0.02],
  footL: [-0.1, 0.045, 0.07],
  hipR: [0.1, 0.4, 0.01],
  kneeR: [0.1, 0.22, 0.02],
  footR: [0.1, 0.045, 0.07],
};

const PARENT: Record<BoneName, BoneName | null> = {
  root: null,
  pelvis: 'root',
  spine: 'pelvis',
  chest: 'spine',
  head: 'chest',
  lamp: 'head',
  tool: 'chest',
  yoke: 'chest',
  load: 'yoke',
  hipL: 'pelvis',
  kneeL: 'hipL',
  footL: 'kneeL',
  hipR: 'pelvis',
  kneeR: 'hipR',
  footR: 'kneeR',
};

interface Chunk {
  geo: THREE.BufferGeometry;
  bone: BoneName;
  bone2?: BoneName;
  weight?: number;
  team: boolean;
}

export function buildCourier(version: string): BuiltModel {
  const profile = PROFILES[version];
  if (!profile) throw new Error(`Unknown courier version ${version}`);
  const { bones, index } = makeBones(profile);
  const lod0Parts = meshParts(profile, 0);
  const lod1Parts = meshParts(profile, 1);
  const materials = makeMaterials(profile);
  const root = new THREE.Group();
  root.name = `courier@${version}`;
  const armature = new THREE.Group();
  armature.name = 'armature';
  armature.add(bones[0]);
  root.add(armature);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const lod0 = new THREE.Group();
  lod0.name = 'courier_lod0';
  const lod1 = new THREE.Group();
  lod1.name = 'courier_lod1';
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
  const attachments = placeEmpties(root, profile);
  const clips = buildClips(profile);
  const rest: Record<string, { p: number[]; q: number[]; s: number[] }> = {};
  for (const bone of bones) {
    rest[bone.name] = { p: bone.position.toArray(), q: bone.quaternion.toArray(), s: bone.scale.toArray() };
  }
  root.userData.rest = rest;
  const stats = measure(hull0, team0, hull1, team1, bones.length, materials.textures);
  stats.animations = clips.map((clip) => clip.name);
  root.userData.stats = stats;
  root.userData.version = version;
  return {
    id: 'courier',
    version,
    root,
    clips,
    stats,
    attachments,
    footprint: [1, 1],
  };
}

export function poseCourier(model: BuiltModel, clipName: string, time: number): THREE.AnimationMixer {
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

function makeBones(profile: Profile): { bones: THREE.Bone[]; index: Record<BoneName, number> } {
  const bones: THREE.Bone[] = [];
  const index = {} as Record<BoneName, number>;
  const byName = new Map<BoneName, THREE.Bone>();
  const world: Record<BoneName, [number, number, number]> = { ...WORLD, head: [...WORLD.head], lamp: [...WORLD.lamp] };
  world.head[1] -= profile.headDrop;
  world.lamp[1] -= profile.headDrop;
  for (const name of BONE_NAMES) {
    const bone = new THREE.Bone();
    bone.name = name;
    const parentName = PARENT[name];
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

function makeMaterials(profile: Profile): { hull: THREE.MeshStandardMaterial; team: THREE.MeshStandardMaterial; textures: TextureStat[] } {
  const hullMap = paintHull(profile.hullDark);
  const teamMap = paintGlass();
  const hull = new THREE.MeshStandardMaterial({
    name: 'hull',
    color: hullMap ? new THREE.Color('#ffffff') : new THREE.Color('#c5ccd4'),
    map: hullMap,
    roughness: 0.4,
    metalness: 0.74,
  });
  const team = new THREE.MeshStandardMaterial({
    name: 'team_color',
    color: new THREE.Color('#e39b3a'),
    map: teamMap,
    emissive: new THREE.Color('#e39b3a'),
    emissiveIntensity: profile.glow,
    roughness: profile.glassRough,
    metalness: 0.08,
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

function paintHull(dark: boolean): THREE.CanvasTexture | null {
  const canvas = canvas2d();
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = dark ? '#6e767e' : '#c9cfd6';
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
  ctx.fillStyle = '#8d734c';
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

function paintGlass(): THREE.CanvasTexture | null {
  const canvas = canvas2d();
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#f4f1ea';
  ctx.fillRect(0, 0, TEX, TEX);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 8;
  for (let i = -4; i < 12; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 48, TEX);
    ctx.lineTo(i * 48 + 220, 0);
    ctx.stroke();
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

function skinnedMesh(
  parts: Chunk[],
  index: Record<BoneName, number>,
  skeleton: THREE.Skeleton,
  material: THREE.Material,
): THREE.SkinnedMesh {
  const geos = parts.map((part) => {
    const tagged = tagSkin(part, index);
    return tagged.index ? tagged.toNonIndexed() : tagged;
  });
  const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
  if (!merged) throw new Error('Courier geometry failed to merge');
  merged.computeBoundingSphere();
  const mesh = new THREE.SkinnedMesh(merged, material);
  mesh.frustumCulled = false;
  mesh.skeleton = skeleton;
  return mesh;
}

function tagSkin(part: Chunk, index: Record<BoneName, number>): THREE.BufferGeometry {
  const geo = part.geo;
  const count = geo.getAttribute('position').count;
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

function meshParts(profile: Profile, lod: 0 | 1): Chunk[] {
  const parts: Chunk[] = [];
  const leg = lod === 0 ? profile.legSeg : 5;
  limb(parts, -1, leg, profile, lod);
  limb(parts, 1, leg, profile, lod);
  body(parts, profile, lod);
  yoke(parts, profile, lod);
  tool(parts, profile, lod);
  loadCrystal(parts, profile, lod);
  return parts;
}

function limb(parts: Chunk[], side: -1 | 1, seg: number, profile: Profile, lod: 0 | 1): void {
  const hip: BoneName = side < 0 ? 'hipL' : 'hipR';
  const knee: BoneName = side < 0 ? 'kneeL' : 'kneeR';
  const foot: BoneName = side < 0 ? 'footL' : 'footR';
  const x = side * 0.1;
  if (lod === 0) {
    parts.push({ geo: cyl(0.045, 0.055, 0.2, seg, x, 0.31, 0.012, 0.08, 0, side * 0.04), bone: hip, bone2: knee, weight: 0.72, team: false });
    parts.push({ geo: cyl(0.038, 0.048, 0.18, seg, x, 0.13, 0.03, -0.12, 0, 0), bone: knee, bone2: foot, weight: 0.8, team: false });
    parts.push({ geo: sph(0.055, 8, 6, x, 0.22, 0.02), bone: knee, team: false });
  } else {
    parts.push({ geo: box(0.07, 0.2, 0.07, x, 0.31, 0.01), bone: hip, team: false });
    parts.push({ geo: box(0.06, 0.18, 0.06, x, 0.13, 0.03), bone: knee, team: false });
  }
  if (profile.feet === 'pad' && lod === 0) {
    parts.push({ geo: box(0.1, 0.035, 0.18, x, 0.02, 0.07), bone: foot, team: false });
    parts.push({ geo: box(0.06, 0.02, 0.08, x, 0.045, 0.12), bone: foot, team: true });
  } else {
    parts.push({ geo: box(0.08, 0.04, 0.14, x, 0.02, 0.06), bone: foot, team: false });
  }
}

function body(parts: Chunk[], profile: Profile, lod: 0 | 1): void {
  const [cw, ch] = lod === 0 ? profile.crucible : [6, 5];
  parts.push({ geo: box(0.22, 0.1, 0.16, 0, 0.44, 0), bone: 'pelvis', team: false });
  parts.push({ geo: cyl(0.06, 0.08, 0.16, lod === 0 ? 8 : 5, 0, 0.54, 0.015), bone: 'spine', team: false });
  const [sx, sy, sz] = profile.crucibleScale;
  parts.push({ geo: sph(lod === 0 ? 0.155 : 0.15, cw, ch, 0, 0.7, 0.04, sx, sy, sz), bone: 'chest', team: true });
  if (profile.core) {
    parts.push({ geo: sph(0.07, lod === 0 ? 10 : 6, lod === 0 ? 8 : 5, 0, 0.7, 0.04), bone: 'chest', team: true });
  }
  if (profile.neck) {
    parts.push({ geo: cyl(0.045, 0.07, 0.16, lod === 0 ? 8 : 5, 0, 0.86, 0.03), bone: 'chest', bone2: 'head', weight: 0.55, team: true });
  }
  if (profile.collar) {
    parts.push({ geo: torus(0.12, 0.018, lod === 0 ? 8 : 5, lod === 0 ? 14 : 8, 0, 0.84, 0.03, Math.PI / 2, 0, 0), bone: 'chest', team: false });
  }
  if (profile.equator) {
    parts.push({ geo: torus(0.2, 0.012, lod === 0 ? 6 : 4, lod === 0 ? 16 : 8, 0, 0.7, 0.04, Math.PI / 2, 0, 0), bone: 'chest', team: true });
  }
  if (profile.studs && lod === 0) {
    parts.push({ geo: sph(0.05, 8, 6, 0.12, 0.66, 0.02), bone: 'chest', team: false });
    parts.push({ geo: sph(0.045, 8, 6, -0.08, 0.64, -0.02), bone: 'chest', team: false });
    parts.push({ geo: box(0.16, 0.04, 0.08, 0, 0.8, 0.02), bone: 'chest', team: false });
  }
  const plates = lod === 0 ? profile.panels : Math.min(profile.panels, 2);
  for (let i = 0; i < plates; i++) {
    const ang = -0.7 + (i * 1.5) / Math.max(1, plates - 1);
    const px = Math.sin(ang) * profile.panelOrbit;
    const pz = 0.04 + Math.cos(ang) * profile.panelDepth;
    const [pw, ph, pd] = profile.panelSize;
    parts.push({
      geo: box(pw, ph, pd, px, 0.7, pz, 0, ang, 0),
      bone: 'chest',
      team: true,
    });
  }
  const pipes = lod === 0 ? profile.conduits : 1;
  const seat = profile.seatedConduits ? profile.headDrop : 0;
  if (pipes > 0) {
    const tipZ = profile.seatedConduits ? 0.03 : 0.025;
    parts.push({ geo: along([0, 0.8, 0.03], [0, 0.98 - seat, tipZ], 0.012, lod === 0 ? 6 : 4), bone: 'chest', bone2: 'head', weight: 0.6, team: true });
  }
  if (pipes > 1 && lod === 0) {
    parts.push({ geo: along([0.08, 0.72, 0.08], [0.14, 0.7, 0.16], 0.01, 5), bone: 'chest', team: true });
  }
  if (pipes > 2 && lod === 0) {
    if (profile.yoke === 'basket') {
      const [yx, yy, yz] = profile.yokeAt;
      parts.push({ geo: along([-0.08, 0.72, 0.02], [yx * 0.55, yy + 0.08, yz], 0.014, 6), bone: 'chest', team: true });
    } else {
      parts.push({ geo: along([-0.06, 0.7, 0], [-0.16, 0.62, -0.06], 0.01, 5), bone: 'chest', team: true });
    }
  }
  if (pipes > 3 && lod === 0) {
    const from: [number, number, number] = profile.seatedConduits ? [0.02, 0.82, 0.05] : [0.02, 0.82, 0.08];
    const to: [number, number, number] = profile.seatedConduits ? [0.01, 0.98 - seat, 0.035] : [0.02, 0.98, 0.1];
    parts.push({ geo: along(from, to, 0.01, 5), bone: 'head', team: true });
  }
  head(parts, profile, lod);
}

function head(parts: Chunk[], profile: Profile, lod: 0 | 1): void {
  const seg = lod === 0 ? 8 : 5;
  const drop = profile.headDrop;
  if (profile.head === 'cap') {
    parts.push({ geo: box(0.12, 0.08, 0.12, 0, 0.94 - drop, 0.02), bone: 'head', team: false });
    parts.push({ geo: sph(0.045, seg, 5, 0, 1.02 - drop, 0.03), bone: 'lamp', team: true });
    return;
  }
  parts.push({ geo: cyl(0.07, 0.09, 0.14, seg, 0, 0.96 - drop, 0.02), bone: 'head', team: false });
  parts.push({ geo: cyl(0.045, 0.06, 0.08, seg, 0, 1.06 - drop, 0.03), bone: 'lamp', team: true });
  if (profile.head === 'lantern' && lod === 0 && profile.lampStyle === 'pane') {
    parts.push({ geo: box(0.11, 0.09, 0.02, 0, 1.05 - drop, 0.07), bone: 'lamp', team: true });
    parts.push({ geo: torus(0.06, 0.012, 5, 8, 0, 1.1 - drop, 0.03, Math.PI / 2, 0, 0), bone: 'lamp', team: false });
  } else if (profile.head === 'lantern' && profile.lampStyle === 'core') {
    parts.push({ geo: sph(lod === 0 ? 0.042 : 0.04, lod === 0 ? 8 : 5, lod === 0 ? 6 : 4, 0, 1.02 - drop, 0.03), bone: 'lamp', team: true });
    if (lod === 0) parts.push({ geo: torus(0.055, 0.01, 5, 10, 0, 1.08 - drop, 0.03, Math.PI / 2, 0, 0), bone: 'lamp', team: false });
  } else if (lod === 0) {
    parts.push({ geo: cone(0.07, 0.08, seg, 0, 1.12 - drop, 0.03), bone: 'lamp', team: false });
  }
}

function yoke(parts: Chunk[], profile: Profile, lod: 0 | 1): void {
  const seg = lod === 0 ? 6 : 4;
  if (profile.yoke === 'bar') {
    parts.push({ geo: box(0.28, 0.04, 0.06, -0.16, 0.64, -0.04), bone: 'yoke', team: false });
    parts.push({ geo: box(0.08, 0.12, 0.1, -0.28, 0.56, -0.06), bone: 'yoke', team: true });
    return;
  }
  const [yx, yy, yz] = profile.yokeAt;
  if (profile.yoke === 'basket') {
    parts.push({ geo: along([-0.04, 0.66, 0.02], [yx + 0.08, yy + 0.08, yz], 0.02, seg), bone: 'yoke', team: false });
    parts.push({ geo: along([-0.02, 0.5, 0.04], [yx + 0.06, yy - 0.02, yz], 0.016, seg), bone: 'yoke', team: false });
    const [hoopR, hoopT] = profile.hoopSeg;
    parts.push({ geo: torus(lod === 0 ? 0.12 : 0.11, lod === 0 ? 0.02 : 0.028, lod === 0 ? hoopR : 5, lod === 0 ? hoopT : 7, yx, yy, yz, 0, 0.6, Math.PI / 2), bone: 'yoke', team: false });
    parts.push({ geo: box(0.16, 0.02, 0.16, yx, yy - 0.08, yz), bone: 'load', team: true });
    if (profile.basketLiner && lod === 0) parts.push({ geo: torus(0.08, 0.012, 5, 8, yx, yy, yz, Math.PI / 2, 0, 0), bone: 'yoke', team: true });
    return;
  }
  parts.push({ geo: along([-0.02, 0.68, -0.02], [-0.22, 0.7, -0.08], 0.016, seg), bone: 'yoke', team: false });
  parts.push({ geo: along([-0.02, 0.62, 0.02], [-0.24, 0.52, -0.02], 0.014, seg), bone: 'yoke', team: false });
  parts.push({ geo: torus(0.09, lod === 0 ? 0.016 : 0.02, lod === 0 ? 6 : 4, lod === 0 ? 8 : 6, -0.3, 0.58, -0.08, 0, 0.4, Math.PI / 2), bone: 'yoke', team: false });
  parts.push({ geo: box(0.1, 0.025, 0.1, -0.3, 0.5, -0.08), bone: 'load', team: true });
}

function tool(parts: Chunk[], profile: Profile, lod: 0 | 1): void {
  const seg = lod === 0 ? 6 : 4;
  parts.push({ geo: along([0.13, 0.7, 0.12], [0.05, 0.58, 0.46], lod === 0 ? 0.016 : 0.02, seg), bone: 'tool', team: false });
  if (profile.tool === 'rod') {
    parts.push({ geo: sph(0.03, seg, 4, 0.05, 0.58, 0.46), bone: 'tool', team: true });
    return;
  }
  parts.push({ geo: box(0.07, 0.012, 0.1, 0.04, 0.56, 0.5, 0.4, 0.2, 0), bone: 'tool', team: true });
  if (profile.tool === 'iron' && lod === 0) {
    parts.push({ geo: box(0.045, 0.045, 0.08, 0.1, 0.69, 0.2), bone: 'tool', team: false });
    parts.push({ geo: cone(0.02, 0.08, 5, 0.02, 0.54, 0.56, Math.PI / 2, 0, 0), bone: 'tool', team: true });
  }
}

function loadCrystal(parts: Chunk[], profile: Profile, lod: 0 | 1): void {
  const size = lod === 0 ? profile.crystalSize : profile.crystalSize * 0.85;
  const geo = new THREE.OctahedronGeometry(size, lod === 0 ? 1 : 0);
  geo.translate(...profile.crystalAt);
  parts.push({ geo, bone: 'load', team: true });
  if (lod === 0 && profile.yoke === 'basket') {
    const chip = new THREE.OctahedronGeometry(size * 0.45, 0);
    chip.translate(profile.crystalAt[0] + 0.06, profile.crystalAt[1] + 0.04, profile.crystalAt[2] - 0.04);
    parts.push({ geo: chip, bone: 'load', team: true });
  }
}

function placeEmpties(root: THREE.Group, profile: Profile): AttachmentMap {
  const attachments: AttachmentMap = {
    muzzle: [0.04, 0.55, 0.52],
    carry: profile.crystalAt,
    selection_ring: [0, 0.03, 0.02],
  };
  for (const name of ['muzzle', 'carry', 'selection_ring'] as const) {
    const node = new THREE.Object3D();
    node.name = name;
    const at = attachments[name];
    node.position.set(at[0], at[1], at[2]);
    root.add(node);
  }
  return attachments;
}

function measure(
  hull0: THREE.SkinnedMesh,
  team0: THREE.SkinnedMesh,
  hull1: THREE.SkinnedMesh,
  team1: THREE.SkinnedMesh,
  bones: number,
  textures: TextureStat[],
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
    footprint: [1, 1],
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

function box(w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  return place(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
}

function cyl(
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

function sph(r: number, w: number, h: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(r, w, h);
  if (sx !== 1 || sy !== 1 || sz !== 1) geo.scale(sx, sy, sz);
  return place(geo, x, y, z, 0, 0, 0);
}

function cone(r: number, h: number, seg: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  return place(new THREE.ConeGeometry(r, h, seg), x, y, z, rx, ry, rz);
}

function torus(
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

function along(from: [number, number, number], to: [number, number, number], radius: number, seg: number): THREE.BufferGeometry {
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

function place(geo: THREE.BufferGeometry, x: number, y: number, z: number, rx: number, ry: number, rz: number): THREE.BufferGeometry {
  geo.applyMatrix4(
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1),
    ),
  );
  return geo;
}

function buildClips(profile: Profile): THREE.AnimationClip[] {
  return [
    clipIdle(profile),
    clipWalk('walk', 0.8, profile.walkStride, profile.bob),
    clipWalk('run', 0.48, profile.walkStride * 1.35, profile.bob * 1.8),
    clipGather(profile),
    clipBuild(profile),
    clipWork(),
    clipDeath(),
    clipAttack(),
  ];
}

function clipIdle(profile: Profile): THREE.AnimationClip {
  const times = frames(2);
  const n = times.length;
  const chest: Array<[number, number, number]> = [];
  const head: Array<[number, number, number]> = [];
  const tool: Array<[number, number, number]> = [];
  const pelvis: number[] = [];
  const lamp: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const breath = Math.sin(t * Math.PI * 2);
    chest.push([breath * 0.05, 0, 0]);
    head.push([0, Math.sin(t * Math.PI * 2) * 0.18, 0]);
    tool.push([0.05, 0, Math.sin(t * Math.PI * 4) * 0.08]);
    pelvis.push(0, WORLD.pelvis[1] + breath * profile.bob * 0.6, 0);
    const s = 1 + breath * 0.05;
    lamp.push(s, s, s);
  }
  return new THREE.AnimationClip('idle', 2, [
    quatTrack('chest', times, chest),
    quatTrack('head', times, head),
    quatTrack('tool', times, tool),
    posTrack('pelvis', times, pelvis),
    scaleTrack('lamp', times, lamp),
    hiddenLoad(times),
  ]);
}

function clipWalk(name: string, duration: number, stride: number, bob: number): THREE.AnimationClip {
  const times = frames(duration);
  const n = times.length;
  const hipL: Array<[number, number, number]> = [];
  const hipR: Array<[number, number, number]> = [];
  const kneeL: Array<[number, number, number]> = [];
  const kneeR: Array<[number, number, number]> = [];
  const footL: Array<[number, number, number]> = [];
  const footR: Array<[number, number, number]> = [];
  const chest: Array<[number, number, number]> = [];
  const tool: Array<[number, number, number]> = [];
  const pelvis: number[] = [];
  const pelvisRot: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const left = strideAt(t, 0);
    const right = strideAt(t, 0.5);
    hipL.push([left.hip * stride, 0, 0]);
    hipR.push([right.hip * stride, 0, 0]);
    kneeL.push([left.knee, 0, 0]);
    kneeR.push([right.knee, 0, 0]);
    footL.push([left.foot * stride, 0, 0]);
    footR.push([right.foot * stride, 0, 0]);
    const sway = Math.sin(t * Math.PI * 4);
    chest.push([0.06, -left.hip * 0.2, sway * 0.04]);
    tool.push([0.15 + sway * 0.08, 0, 0]);
    pelvis.push(0, WORLD.pelvis[1] + Math.abs(sway) * bob, 0);
    pelvisRot.push([0, 0, left.hip * 0.08]);
  }
  return new THREE.AnimationClip(name, duration, [
    quatTrack('hipL', times, hipL),
    quatTrack('hipR', times, hipR),
    quatTrack('kneeL', times, kneeL),
    quatTrack('kneeR', times, kneeR),
    quatTrack('footL', times, footL),
    quatTrack('footR', times, footR),
    quatTrack('chest', times, chest),
    quatTrack('tool', times, tool),
    quatTrack('pelvis', times, pelvisRot),
    posTrack('pelvis', times, pelvis),
    hiddenLoad(times),
  ]);
}

/** Positive hip swings the foot toward -Z (back). Negative hip steps forward, toward +Z. */
function strideAt(t: number, phase: number): { hip: number; knee: number; foot: number } {
  const theta = (t + phase) * Math.PI * 2;
  const s = Math.sin(theta);
  return {
    hip: -s,
    knee: Math.max(0, -s) * 1.15,
    foot: s * 0.35,
  };
}

function clipGather(profile: Profile): THREE.AnimationClip {
  const duration = 2.4;
  const times = frames(duration);
  const n = times.length;
  const pelvis: number[] = [];
  const pelvisRot: Array<[number, number, number]> = [];
  const chest: Array<[number, number, number]> = [];
  const kneeL: Array<[number, number, number]> = [];
  const kneeR: Array<[number, number, number]> = [];
  const hipL: Array<[number, number, number]> = [];
  const hipR: Array<[number, number, number]> = [];
  const tool: Array<[number, number, number]> = [];
  const load: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const crouch = bell(t, 0.08, 0.78);
    const reach = bell(t, 0.22, 0.62);
    const show = smooth(t, 0.48, 0.66);
    pelvis.push(0, WORLD.pelvis[1] - crouch * profile.gatherDip, crouch * 0.03);
    pelvisRot.push([crouch * 0.2, 0, 0]);
    chest.push([crouch * 0.45, reach * 0.1, 0]);
    kneeL.push([crouch * 0.95, 0, 0]);
    kneeR.push([crouch * 0.95, 0, 0]);
    hipL.push([crouch * 0.35, 0, 0]);
    hipR.push([crouch * 0.35, 0, 0]);
    tool.push([0.1 + reach * 1.15, 0, reach * -0.15]);
    const s = 0.02 + show * 0.98;
    load.push(s, s, s);
  }
  return new THREE.AnimationClip('gather', duration, [
    posTrack('pelvis', times, pelvis),
    quatTrack('pelvis', times, pelvisRot),
    quatTrack('chest', times, chest),
    quatTrack('kneeL', times, kneeL),
    quatTrack('kneeR', times, kneeR),
    quatTrack('hipL', times, hipL),
    quatTrack('hipR', times, hipR),
    quatTrack('tool', times, tool),
    scaleTrack('load', times, load),
  ]);
}

function clipBuild(profile: Profile): THREE.AnimationClip {
  const duration = 1;
  const times = frames(duration);
  const n = times.length;
  const tool: Array<[number, number, number]> = [];
  const chest: Array<[number, number, number]> = [];
  const head: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const raised = t < 0.62 ? t / 0.62 : 1 - (t - 0.62) / 0.38;
    const down = (1 - raised) * profile.buildSwing;
    tool.push([-0.35 + down, 0, 0]);
    chest.push([down * 0.15, 0, 0]);
    head.push([down * 0.2, 0, 0]);
  }
  return new THREE.AnimationClip('build', duration, [
    quatTrack('tool', times, tool),
    quatTrack('chest', times, chest),
    quatTrack('head', times, head),
    hiddenLoad(times),
  ]);
}

function clipWork(): THREE.AnimationClip {
  const times = frames(1.4);
  const n = times.length;
  const tool: Array<[number, number, number]> = [];
  const chest: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const a = t * Math.PI * 2;
    tool.push([0.25 + Math.sin(a) * 0.35, 0, Math.cos(a) * 0.4]);
    chest.push([0.08, Math.sin(a) * 0.08, 0]);
  }
  return new THREE.AnimationClip('work', 1.4, [
    quatTrack('tool', times, tool),
    quatTrack('chest', times, chest),
    hiddenLoad(times),
  ]);
}

function clipDeath(): THREE.AnimationClip {
  const times = frames(1.6);
  const n = times.length;
  const pelvis: number[] = [];
  const chest: Array<[number, number, number]> = [];
  const kneeL: Array<[number, number, number]> = [];
  const kneeR: Array<[number, number, number]> = [];
  const hipL: Array<[number, number, number]> = [];
  const hipR: Array<[number, number, number]> = [];
  const tool: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const fall = smooth(t, 0.15, 0.7);
    pelvis.push(0, WORLD.pelvis[1] - fall * 0.22, fall * 0.06);
    chest.push([fall * 1.15, 0, fall * 0.2]);
    kneeL.push([fall * 1.35, 0, 0]);
    kneeR.push([fall * 1.2, 0, 0]);
    hipL.push([fall * 0.4, 0, 0]);
    hipR.push([fall * 0.2, 0, fall * 0.15]);
    tool.push([fall * 0.9, 0, fall * 0.5]);
  }
  return new THREE.AnimationClip('death', 1.6, [
    posTrack('pelvis', times, pelvis),
    quatTrack('chest', times, chest),
    quatTrack('kneeL', times, kneeL),
    quatTrack('kneeR', times, kneeR),
    quatTrack('hipL', times, hipL),
    quatTrack('hipR', times, hipR),
    quatTrack('tool', times, tool),
    hiddenLoad(times),
  ]);
}

function clipAttack(): THREE.AnimationClip {
  const times = frames(0.7);
  const n = times.length;
  const tool: Array<[number, number, number]> = [];
  const chest: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const jab = Math.sin(t * Math.PI);
    tool.push([0.2 - jab * 0.9, 0, 0]);
    chest.push([jab * 0.25, 0, 0]);
  }
  return new THREE.AnimationClip('attack', 0.7, [
    quatTrack('tool', times, tool),
    quatTrack('chest', times, chest),
    hiddenLoad(times),
  ]);
}

function frames(duration: number): number[] {
  const steps = Math.round(duration * 30);
  const times: number[] = [];
  for (let i = 0; i <= steps; i++) times.push(i / 30);
  return times;
}

function hiddenLoad(times: number[]): THREE.VectorKeyframeTrack {
  const values: number[] = [];
  for (let i = 0; i < times.length; i++) values.push(0.02, 0.02, 0.02);
  return scaleTrack('load', times, values);
}

function quatTrack(bone: string, times: number[], eulers: Array<[number, number, number]>): THREE.QuaternionKeyframeTrack {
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

function posTrack(bone: string, times: number[], values: number[]): THREE.VectorKeyframeTrack {
  return new THREE.VectorKeyframeTrack(`${bone}.position`, times, values);
}

function scaleTrack(bone: string, times: number[], values: number[]): THREE.VectorKeyframeTrack {
  return new THREE.VectorKeyframeTrack(`${bone}.scale`, times, values);
}

function smooth(t: number, a: number, b: number): number {
  if (t <= a) return 0;
  if (t >= b) return 1;
  const u = (t - a) / (b - a);
  return u * u * (3 - 2 * u);
}

function bell(t: number, a: number, b: number): number {
  if (t <= a || t >= b) return 0;
  const u = (t - a) / (b - a);
  return Math.sin(u * Math.PI);
}
