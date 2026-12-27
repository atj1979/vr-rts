import * as THREE from 'three';
import { ATTACHMENTS, assetCategory, boundingRadiusOf, footprintOf, type AttachmentMap } from '../sim/defs.ts';
import { structureTemplate, unitGeometry } from './placeholders.ts';
import { hullMaterial, teamMaterial } from '../render/materials.ts';
import {
  APPROVED_STRUCTURE_VERSION,
  APPROVED_UNIT_VERSION,
  type RiggedUnitKind,
  type StructureAssetKind,
} from './approved.ts';
import { ARMORY_VERSIONS, buildArmory } from './armory/build.ts';
import { BASTION_VERSIONS, buildBastion } from './bastion/build.ts';
import { buildCourier, COURIER_VERSIONS } from './courier/build.ts';
import { buildDart, DART_VERSIONS } from './dart/build.ts';
import { FOUNDRY_VERSIONS, buildFoundry } from './foundry/build.ts';
import { buildPrism, PRISM_VERSIONS } from './prism/build.ts';
import { buildRampart, RAMPART_VERSIONS } from './rampart/build.ts';
import { SPIRE_VERSIONS, buildSpire } from './spire/build.ts';
import { buildWarden, WARDEN_VERSIONS } from './warden/build.ts';
import { buildSkydrone, SKYDRONE_VERSIONS } from './skydrone/build.ts';
import { WAYSTATION_VERSIONS, buildWaystation } from './waystation/build.ts';
import {
  BEETLE_VERSIONS,
  BLOOM_VERSIONS,
  buildBeetle,
  buildBloom,
  buildDormantWarden,
  DORMANT_WARDEN_VERSIONS,
} from './flora/build.ts';
import type { AssetStats, BuiltModel } from './rigkit.ts';

export const UNIT_RIGS: Record<
  RiggedUnitKind,
  { versions: readonly string[]; build: (version: string) => BuiltModel }
> = {
  courier: { versions: COURIER_VERSIONS, build: buildCourier },
  dart: { versions: DART_VERSIONS, build: buildDart },
  rampart: { versions: RAMPART_VERSIONS, build: buildRampart },
  prism: { versions: PRISM_VERSIONS, build: buildPrism },
  bastion: { versions: BASTION_VERSIONS, build: buildBastion },
  warden: { versions: WARDEN_VERSIONS, build: buildWarden },
  skydrone: { versions: SKYDRONE_VERSIONS, build: buildSkydrone },
};

export const STRUCTURE_RIGS: Record<
  StructureAssetKind,
  { versions: readonly string[]; build: (version: string) => BuiltModel }
> = {
  foundry: { versions: FOUNDRY_VERSIONS, build: buildFoundry },
  armory: { versions: ARMORY_VERSIONS, build: buildArmory },
  waystation: { versions: WAYSTATION_VERSIONS, build: buildWaystation },
  spire: { versions: SPIRE_VERSIONS, build: buildSpire },
};

export const FEATURE_RIGS: Record<
  'bloom' | 'beetle' | 'dormant-warden',
  { versions: readonly string[]; build: (version: string) => BuiltModel }
> = {
  bloom: { versions: BLOOM_VERSIONS, build: buildBloom },
  beetle: { versions: BEETLE_VERSIONS, build: buildBeetle },
  'dormant-warden': { versions: DORMANT_WARDEN_VERSIONS, build: buildDormantWarden },
};

let gltfLoaderPromise: Promise<{ loadAsync(url: string): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }> }> | null = null;
async function getGltfLoader() {
  if (!gltfLoaderPromise) {
    gltfLoaderPromise = import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => new GLTFLoader());
  }
  return gltfLoaderPromise;
}

/** Procedural builder or glTF, for the render studio and the showroom. */
export async function loadShowcase(id: string, version?: string): Promise<BuiltModel> {
  const parsed = parseAssetId(id, version);
  if (parsed.base in UNIT_RIGS) {
    const kind = parsed.base as RiggedUnitKind;
    const spec = UNIT_RIGS[kind];
    const which = parsed.version ?? APPROVED_UNIT_VERSION[kind];
    if (!spec.versions.includes(which)) throw new Error(`Unknown ${kind} version ${which}`);
    return spec.build(which);
  }
  if (parsed.base in STRUCTURE_RIGS) {
    const kind = parsed.base as StructureAssetKind;
    const spec = STRUCTURE_RIGS[kind];
    const which = parsed.version ?? APPROVED_STRUCTURE_VERSION[kind];
    if (!spec.versions.includes(which)) throw new Error(`Unknown ${kind} version ${which}`);
    return spec.build(which);
  }
  if (parsed.base in FEATURE_RIGS) {
    const kind = parsed.base as keyof typeof FEATURE_RIGS;
    const spec = FEATURE_RIGS[kind];
    const which = parsed.version ?? spec.versions[spec.versions.length - 1];
    if (!spec.versions.includes(which)) throw new Error(`Unknown ${kind} version ${which}`);
    return spec.build(which);
  }
  const glb = await tryGlb(parsed.base);
  if (glb) return glb;
  return proceduralStandIn(parsed.base);
}

export function parseAssetId(id: string, version?: string): { base: string; version: string | null } {
  const at = id.indexOf('@');
  if (at >= 0) return { base: id.slice(0, at), version: version || id.slice(at + 1) };
  return { base: id, version: version ?? null };
}

async function tryGlb(id: string): Promise<BuiltModel | null> {
  if (typeof fetch === 'undefined') return null;
  try {
    const base = import.meta.env.BASE_URL;
    const res = await fetch(`${base}assets/manifest.json`);
    if (!res.ok) return null;
    const manifest = (await res.json()) as { assets: { id: string; glb: string }[] };
    const entry = manifest.assets.find((item) => item.id === id);
    if (!entry?.glb) return null;
    const loader = await getGltfLoader();
    const gltf = await loader.loadAsync(`${base}${entry.glb}`);
    const root = gltf.scene;
    root.name = id;
    const stats = statsFromRoot(root, id, footprintOf(id));
    return {
      id,
      version: 'glb',
      root: root as THREE.Group,
      clips: gltf.animations ?? [],
      stats,
      attachments: readAttachments(root, id),
      footprint: footprintOf(id),
    };
  } catch {
    return null;
  }
}

function proceduralStandIn(id: string): BuiltModel {
  const root = new THREE.Group();
  root.name = id;
  const footprint = footprintOf(id);
  if (assetCategory(id) === 'units') {
    const split = splitMask(unitGeometry(id));
    const hull = new THREE.Mesh(split.hull, hullMaterial());
    hull.name = 'hull';
    root.add(hull);
    if (split.team) {
      const team = new THREE.Mesh(split.team, teamMaterial(new THREE.Color('#e39b3a')));
      team.name = 'team_color';
      root.add(team);
    }
    const lod0 = new THREE.Group();
    lod0.name = `${id}_lod0`;
    while (root.children.length) lod0.add(root.children[0]);
    const lod1 = lod0.clone(true);
    lod1.name = `${id}_lod1`;
    lod1.visible = false;
    root.add(lod0, lod1);
  } else {
    const built = structureTemplate(id, new THREE.Color('#e39b3a'));
    const lod0 = new THREE.Group();
    lod0.name = `${id}_lod0`;
    lod0.add(built);
    const lod1 = lod0.clone(true);
    lod1.name = `${id}_lod1`;
    lod1.visible = false;
    root.add(lod0, lod1);
  }
  const attachments = { ...(ATTACHMENTS[id] ?? ATTACHMENTS.courier) };
  for (const name of ['muzzle', 'carry', 'selection_ring'] as const) {
    const node = new THREE.Object3D();
    node.name = name;
    node.position.set(...attachments[name]);
    root.add(node);
  }
  return {
    id,
    version: 'procedural',
    root,
    clips: [],
    stats: statsFromRoot(root, id, footprint),
    attachments,
    footprint,
  };
}

function splitMask(geo: THREE.BufferGeometry): { hull: THREE.BufferGeometry; team: THREE.BufferGeometry | null } {
  const src = geo.index ? geo.toNonIndexed() : geo;
  const position = src.getAttribute('position');
  const normal = src.getAttribute('normal');
  const uv = src.getAttribute('uv');
  const mask = src.getAttribute('teamMask');
  const buckets = [new Bucket(), new Bucket()];
  for (let i = 0; i < position.count; i += 3) {
    const team = mask && mask.getX(i) > 0.5 ? 1 : 0;
    const bucket = buckets[team];
    for (let k = 0; k < 3; k++) {
      const v = i + k;
      bucket.pos.push(position.getX(v), position.getY(v), position.getZ(v));
      if (normal) bucket.nrm.push(normal.getX(v), normal.getY(v), normal.getZ(v));
      if (uv) bucket.uv.push(uv.getX(v), uv.getY(v));
    }
  }
  return {
    hull: buckets[0].geometry(),
    team: buckets[1].pos.length ? buckets[1].geometry() : null,
  };
}

class Bucket {
  pos: number[] = [];
  nrm: number[] = [];
  uv: number[] = [];
  geometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    if (this.nrm.length) geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    else geo.computeVertexNormals();
    if (this.uv.length) geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return geo;
  }
}

function hasAncestorEnding(obj: THREE.Object3D, suffix: string): boolean {
  let cur: THREE.Object3D | null = obj.parent;
  while (cur) {
    if (cur.name.endsWith(suffix)) return true;
    cur = cur.parent;
  }
  return false;
}

function statsFromRoot(root: THREE.Object3D, id: string, footprint: [number, number]): AssetStats {
  const lodTris = { lod0: 0, lod1: 0 };
  const lodDraw = { lod0: 0, lod1: 0 };
  let bones = 0;
  let influences = 0;
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) bones++;
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const lod = hasAncestorEnding(mesh, '_lod1') ? 'lod1' : 'lod0';
    lodTris[lod] += mesh.geometry.index ? mesh.geometry.index.count / 3 : mesh.geometry.getAttribute('position').count / 3;
    lodDraw[lod] += 1;
    const weights = mesh.geometry.getAttribute('skinWeight');
    if (!weights) return;
    if (influences < 1) influences = 1;
    for (let i = 0; i < weights.count; i++) {
      let n = 0;
      for (let k = 0; k < weights.itemSize; k++) if (weights.getComponent(i, k) > 0.001) n++;
      if (n > influences) influences = n;
    }
  });
  const box = new THREE.Box3().setFromObject(root);
  const sphere = new THREE.Sphere();
  box.getBoundingSphere(sphere);
  return {
    triangles: lodTris,
    drawCalls: lodDraw,
    bones,
    influencesPerVertex: influences,
    textures: [],
    boundingRadius: Number((sphere.radius || boundingRadiusOf(id)).toFixed(3)),
    footprint,
    animations: [],
  };
}

function readAttachments(root: THREE.Object3D, id: string): AttachmentMap {
  const attachments = { ...(ATTACHMENTS[id] ?? ATTACHMENTS.courier) };
  for (const name of ['muzzle', 'carry', 'selection_ring'] as const) {
    const node = root.getObjectByName(name);
    if (!node) continue;
    attachments[name] = [node.position.x, node.position.y, node.position.z];
  }
  return attachments;
}
