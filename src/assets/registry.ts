import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ATTACHMENTS, boundingRadiusOf, footprintOf, type AttachmentMap } from '../sim/defs.ts';
import { attachmentMap, structureTemplate, unitGeometry } from './placeholders.ts';
import { propTemplate } from '../training/props.ts';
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
import { buildForgeGameUnit } from './forge-bridge.ts';
import type { BuiltModel } from './rigkit.ts';
import { paintTeam } from '../render/materials.ts';

const RIGGED_BUILDERS: Record<RiggedUnitKind, { versions: readonly string[]; build: (v: string) => BuiltModel }> = {
  courier: { versions: COURIER_VERSIONS, build: buildCourier },
  dart: { versions: DART_VERSIONS, build: buildDart },
  rampart: { versions: RAMPART_VERSIONS, build: buildRampart },
  prism: { versions: PRISM_VERSIONS, build: buildPrism },
  bastion: { versions: BASTION_VERSIONS, build: buildBastion },
  warden: { versions: WARDEN_VERSIONS, build: buildWarden },
  skydrone: { versions: SKYDRONE_VERSIONS, build: buildSkydrone },
};

const STRUCTURE_BUILDERS: Record<StructureAssetKind, { versions: readonly string[]; build: (v: string) => BuiltModel }> = {
  foundry: { versions: FOUNDRY_VERSIONS, build: buildFoundry },
  armory: { versions: ARMORY_VERSIONS, build: buildArmory },
  waystation: { versions: WAYSTATION_VERSIONS, build: buildWaystation },
  spire: { versions: SPIRE_VERSIONS, build: buildSpire },
};

export interface Sidecar {
  id: string;
  footprint: [number, number];
  boundingRadius: number;
  attachments: AttachmentMap;
  lods: string[];
  animations: string[];
}

export interface ManifestEntry {
  id: string;
  category: string;
  glb: string;
  sidecar: string;
}

export interface GameAsset {
  id: string;
  source: 'gltf' | 'procedural';
  sidecar: Sidecar;
  /** Static mesh used for instancing. Null when the glTF is skinned. */
  geometry: THREE.BufferGeometry | null;
  skinnedTemplate: THREE.Object3D | null;
  clips: THREE.AnimationClip[];
  /** Optional world-scaled stride distance per `'walk'` clip cycle (overrides legacy lookup). */
  walkStrideLocal?: number;
  /** True for `threejs-asset-forge` Realistic PBR units (uses pure PBR for player + rival armor tint map). */
  isForgeUnit?: boolean;
  structure: (team: THREE.Color) => THREE.Group;
}

let gltfLoaderPromise: Promise<{ loadAsync(url: string): Promise<{ animations: THREE.AnimationClip[]; scene: THREE.Group }> }> | null = null;
async function getGltfLoader() {
  if (!gltfLoaderPromise) {
    gltfLoaderPromise = import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => new GLTFLoader());
  }
  return gltfLoaderPromise;
}

export async function loadRegistry(): Promise<Map<string, GameAsset>> {
  const base = import.meta.env.BASE_URL;
  const assets = new Map<string, GameAsset>();
  let entries: ManifestEntry[] = [];
  try {
    const res = await fetch(`${base}assets/manifest.json`);
    if (res.ok) {
      const manifest = (await res.json()) as { assets: ManifestEntry[] };
      entries = manifest.assets;
    }
  } catch (err) {
    console.warn('Asset manifest unavailable; using procedural ids only.', err);
  }
  if (!entries.length) {
    entries = Object.keys(ATTACHMENTS).map((id) => ({
      id,
      category: 'procedural',
      glb: '',
      sidecar: '',
    }));
  }
  await Promise.all(entries.map(async (entry) => assets.set(entry.id, await resolveEntry(base, entry))));
  if (!assets.has('spire')) {
    assets.set('spire', await resolveEntry(base, { id: 'spire', category: 'structures', glb: '', sidecar: '' }));
  }
  for (const unitId of ['prism', 'bastion', 'warden', 'skydrone'] as const) {
    if (!assets.has(unitId)) {
      assets.set(unitId, await resolveEntry(base, { id: unitId, category: 'units', glb: '', sidecar: '' }));
    }
  }
  return assets;
}

/** Lazily registers all historical `@v*` unit and structure builds for the Asset Gallery. */
export function registerHistoryAssets(assets: Map<string, GameAsset>): void {
  for (const kind of ['courier', 'dart', 'rampart', 'prism', 'bastion', 'warden', 'skydrone'] as const) {
    for (const version of RIGGED_BUILDERS[kind].versions) {
      const id = `${kind}@${version}`;
      if (!assets.has(id)) assets.set(id, assetFromUnit(kind, version, id));
    }
  }
  for (const kind of ['foundry', 'armory', 'waystation', 'spire'] as const) {
    for (const version of STRUCTURE_BUILDERS[kind].versions) {
      const id = `${kind}@${version}`;
      if (!assets.has(id)) assets.set(id, assetFromStructure(kind, version, id));
    }
  }
}

async function resolveEntry(base: string, entry: ManifestEntry): Promise<GameAsset> {
  if (entry.id in RIGGED_BUILDERS) {
    const kind = entry.id as RiggedUnitKind;
    return assetFromUnit(kind, APPROVED_UNIT_VERSION[kind], kind);
  }
  if (entry.id in STRUCTURE_BUILDERS) {
    const kind = entry.id as StructureAssetKind;
    return assetFromStructure(kind, APPROVED_STRUCTURE_VERSION[kind], kind);
  }
  const sidecar = await loadSidecar(base, entry);
  const prop = entry.category === 'props';
  let source: GameAsset['source'] = 'procedural';
  let geometry: THREE.BufferGeometry | null = prop || isStructure(entry.id) ? null : unitGeometry(entry.id);
  let skinnedTemplate: THREE.Object3D | null = null;
  let clips: THREE.AnimationClip[] = [];
  if (entry.glb) {
    try {
      const loader = await getGltfLoader();
      const gltf = await loader.loadAsync(`${base}${entry.glb}`);
      clips = gltf.animations ?? [];
      let skinned = false;
      gltf.scene.traverse((obj) => {
        if ((obj as THREE.SkinnedMesh).isSkinnedMesh) skinned = true;
      });
      if (skinned) {
        skinnedTemplate = gltf.scene;
        source = 'gltf';
        geometry = null;
      } else {
        const baked = bakeStatic(gltf.scene);
        if (baked) {
          geometry = baked;
          source = 'gltf';
        }
      }
      copyAttachments(gltf.scene, sidecar);
    } catch {
      source = 'procedural';
    }
  }
  return {
    id: entry.id,
    source,
    sidecar,
    geometry,
    skinnedTemplate,
    clips,
    structure: (team) => {
      if (!prop) return structureTemplate(entry.id, team);
      if (source === 'gltf' && geometry) {
        const group = new THREE.Group();
        group.name = entry.id;
        const mat = new THREE.MeshStandardMaterial({ color: '#f4efe4', roughness: 0.4, metalness: 0.3 });
        group.add(new THREE.Mesh(geometry, mat));
        return group;
      }
      return propTemplate(entry.id);
    },
  };
}

async function loadSidecar(base: string, entry: ManifestEntry): Promise<Sidecar> {
  const fallback = fallbackSidecar(entry.id);
  if (!entry.sidecar) return fallback;
  try {
    const res = await fetch(`${base}${entry.sidecar}`);
    if (!res.ok) return fallback;
    const data = (await res.json()) as Sidecar;
    return {
      ...fallback,
      ...data,
      attachments: { ...fallback.attachments, ...data.attachments },
    };
  } catch {
    return fallback;
  }
}

function fallbackSidecar(id: string): Sidecar {
  const attachments = attachmentMap(id);
  return {
    id,
    footprint: footprintOf(id),
    boundingRadius: boundingRadiusOf(id),
    attachments,
    lods: [`${id}_lod0`, `${id}_lod1`],
    animations: ['idle', 'walk', 'run', 'attack', 'death', 'build', 'gather', 'work'],
  };
}

function assetFromUnit(kind: RiggedUnitKind, version: string, id: string): GameAsset {
  if (id === kind) {
    const forged = buildForgeGameUnit(kind);
    const built = forged.model;
    built.root.name = id;
    return {
      id,
      source: 'procedural',
      sidecar: {
        id,
        footprint: built.footprint,
        boundingRadius: built.stats.boundingRadius,
        attachments: built.attachments,
        lods: [`${kind}_lod0`, `${kind}_lod1`],
        animations: built.clips.map((clip) => clip.name),
      },
      geometry: forged.staticGeometry,
      skinnedTemplate: built.root,
      clips: built.clips,
      walkStrideLocal: forged.walkStrideLocal,
      isForgeUnit: true,
      structure: () => new THREE.Group(),
    };
  }
  const built: BuiltModel = RIGGED_BUILDERS[kind].build(version);
  built.root.name = id;
  return {
    id,
    source: 'procedural',
    sidecar: {
      id,
      footprint: built.footprint,
      boundingRadius: built.stats.boundingRadius,
      attachments: built.attachments,
      lods: [`${kind}_lod0`, `${kind}_lod1`],
      animations: built.clips.map((clip) => clip.name),
    },
    geometry: unitGeometry(kind),
    skinnedTemplate: built.root,
    clips: built.clips,
    structure: () => new THREE.Group(),
  };
}

function assetFromStructure(kind: StructureAssetKind, version: string, id: string): GameAsset {
  const sample = STRUCTURE_BUILDERS[kind].build(version);
  sample.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) mesh.userData.sharedGeometry = true;
  });
  return {
    id,
    source: 'procedural',
    sidecar: {
      id,
      footprint: sample.footprint,
      boundingRadius: sample.stats.boundingRadius,
      attachments: sample.attachments,
      lods: [`${kind}_lod0`, `${kind}_lod1`],
      animations: [],
    },
    geometry: null,
    skinnedTemplate: null,
    clips: [],
    structure: (team) => {
      const root = sample.root.clone(true);
      root.name = id;
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.userData.sharedGeometry = true;
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => (m.userData?.shared ? m : m.clone()));
        } else if (mesh.material && !mesh.material.userData?.shared) {
          mesh.material = mesh.material.clone();
        }
      });
      paintTeam(root, team, false);
      return root;
    },
  };
}

function isStructure(id: string): boolean {
  return (
    id === 'foundry' ||
    id === 'armory' ||
    id === 'waystation' ||
    id === 'spire' ||
    id === 'shardglass' ||
    id === 'fluxwell' ||
    id === 'sunstone' ||
    id === 'prismheart' ||
    id === 'voidgeode' ||
    id === 'suncore'
  );
}

function bakeStatic(root: THREE.Object3D): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = [];
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const raw = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    raw.applyMatrix4(mesh.matrixWorld);
    if (!raw.getAttribute('normal')) raw.computeVertexNormals();
    const count = raw.getAttribute('position').count;
    const mask = new Float32Array(count);
    const part = new Float32Array(count);
    const matName = materialName(mesh.material);
    const team = matName === 'team_color' ? 1 : 0;
    mask.fill(team);
    raw.setAttribute('teamMask', new THREE.BufferAttribute(mask, 1));
    raw.setAttribute('partId', new THREE.BufferAttribute(part, 1));
    parts.push(raw);
  });
  if (!parts.length) return null;
  if (parts.length === 1) {
    parts[0].computeBoundingSphere();
    return parts[0];
  }
  const hasUv = parts.some((geo) => !!geo.getAttribute('uv'));
  for (const geo of parts) {
    if (hasUv && !geo.getAttribute('uv')) {
      const count = geo.getAttribute('position').count;
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    for (const name of Object.keys(geo.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv' && name !== 'teamMask' && name !== 'partId') {
        geo.deleteAttribute(name);
      }
    }
  }
  const merged = mergeGeometries(parts, false);
  merged?.computeBoundingSphere();
  return merged;
}

function materialName(material: THREE.Material | THREE.Material[]): string {
  const mat = Array.isArray(material) ? material[0] : material;
  return mat?.name ?? '';
}

function copyAttachments(root: THREE.Object3D, sidecar: Sidecar): void {
  for (const name of ['muzzle', 'carry', 'selection_ring'] as const) {
    const node = root.getObjectByName(name);
    if (!node) continue;
    sidecar.attachments[name] = [node.position.x, node.position.y, node.position.z];
  }
}
