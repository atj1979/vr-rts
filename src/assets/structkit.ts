import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AttachmentMap } from '../sim/defs.ts';
import {
  box,
  cyl,
  makeUnitMaterials,
  place,
  placeEmpties,
  taperBox,
  type AssetStats,
  type BuiltModel,
  type MaterialOptions,
  type TextureStat,
} from './rigkit.ts';

export interface StructurePart {
  geo: THREE.BufferGeometry;
  team: boolean;
}

export interface StructureBounds {
  min: [number, number, number];
  max: [number, number, number];
}

/**
 * Assemble a static or ambient-lit structure / resource node / prop with
 * strict LOD0/LOD1 groups, at most 2 draw calls (`hull` + `team_color`),
 * and standardized attachment empties.
 */
export function assembleStructure(opts: {
  id: string;
  version: string;
  lod0Parts: StructurePart[];
  lod1Parts: StructurePart[];
  materials?: MaterialOptions;
  attachments: AttachmentMap;
  footprint: [number, number];
}): BuiltModel {
  const { id, version, lod0Parts, lod1Parts, attachments, footprint } = opts;
  const mats = makeUnitMaterials(opts.materials ?? { glassPattern: 'lattice', glow: 1.15 });
  const root = new THREE.Group();
  root.name = `${id}@${version}`;

  const lod0 = new THREE.Group();
  lod0.name = `${id}_lod0`;
  const lod1 = new THREE.Group();
  lod1.name = `${id}_lod1`;
  lod1.visible = false;

  const hull0 = staticMesh(lod0Parts.filter((p) => !p.team).map((p) => p.geo), mats.hull, 'hull');
  const team0 = staticMesh(lod0Parts.filter((p) => p.team).map((p) => p.geo), mats.team, 'team_color');
  const hull1 = staticMesh(lod1Parts.filter((p) => !p.team).map((p) => p.geo), mats.hull, 'hull');
  const team1 = staticMesh(lod1Parts.filter((p) => p.team).map((p) => p.geo), mats.team, 'team_color');

  if (hull0) lod0.add(hull0);
  if (team0) lod0.add(team0);
  if (hull1) lod1.add(hull1);
  if (team1) lod1.add(team1);

  root.add(lod0, lod1);
  placeEmpties(root, attachments);

  const stats = measureStructure(lod0, lod1, mats.textures, footprint);
  root.userData.stats = stats;
  root.userData.version = version;
  root.userData.bounds = computeGroupBounds(lod0);
  return { id, version, root, clips: [], stats, attachments, footprint };
}

function staticMesh(geos: THREE.BufferGeometry[], mat: THREE.Material, name: string): THREE.Mesh | null {
  if (!geos.length) return null;
  const normalized = geos.map((g) => {
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const count = g.getAttribute('position').count;
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    return g.index ? g.toNonIndexed() : g;
  });
  const merged = normalized.length === 1 ? normalized[0] : mergeGeometries(normalized, false);
  if (!merged) throw new Error(`Failed to merge structure ${name} geometry`);
  merged.computeBoundingSphere();
  const mesh = new THREE.Mesh(merged, mat);
  mesh.name = name;
  return mesh;
}

function measureStructure(
  lod0: THREE.Group,
  lod1: THREE.Group,
  textures: TextureStat[],
  footprint: [number, number],
): AssetStats {
  const countGroup = (group: THREE.Group) => {
    let tris = 0;
    let calls = 0;
    group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      calls++;
      const geo = m.geometry;
      tris += geo.index ? geo.index.count / 3 : geo.getAttribute('position').count / 3;
    });
    return { tris, calls };
  };
  const m0 = countGroup(lod0);
  const m1 = countGroup(lod1);
  const box3 = new THREE.Box3().setFromObject(lod0);
  const sphere = new THREE.Sphere();
  box3.getBoundingSphere(sphere);
  return {
    triangles: { lod0: Math.round(m0.tris), lod1: Math.round(m1.tris) },
    drawCalls: { lod0: m0.calls, lod1: m1.calls },
    bones: 0,
    influencesPerVertex: 0,
    textures,
    boundingRadius: Number(sphere.radius.toFixed(3)),
    footprint,
    animations: [],
  };
}

/** World-aligned bounding box of a model root's visible LOD0 meshes. */
export function computeGroupBounds(group: THREE.Object3D): StructureBounds {
  group.updateMatrixWorld(true);
  const b = new THREE.Box3();
  group.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    m.geometry.computeBoundingBox();
    if (m.geometry.boundingBox) {
      const copy = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld);
      b.union(copy);
    }
  });
  if (b.isEmpty()) return { min: [0, 0, 0], max: [0, 0, 0] };
  return {
    min: [Number(b.min.x.toFixed(3)), Number(b.min.y.toFixed(3)), Number(b.min.z.toFixed(3))],
    max: [Number(b.max.x.toFixed(3)), Number(b.max.y.toFixed(3)), Number(b.max.z.toFixed(3))],
  };
}

/** Chamfered stepped plinth sitting on y = y0. */
export function steppedPlinth(w: number, d: number, tiers: number, tierH: number, y0 = 0): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < tiers; i++) {
    const shrink = 1 - i * 0.14;
    const topShrink = shrink - 0.08;
    parts.push(
      taperBox(
        w * topShrink,
        tierH,
        w * shrink,
        tierH,
        d * shrink,
        0,
        y0 + i * tierH + tierH * 0.5,
        0,
      ),
    );
  }
  return parts;
}

/** Ring of tapered pillars around `(0, y, 0)` leaning slightly inward. */
export function pillarRing(
  count: number,
  radius: number,
  rTop: number,
  rBot: number,
  h: number,
  y: number,
  tiltIn = 0.12,
): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    parts.push(cyl(rTop, rBot, h, 6, x, y + h * 0.5, z, -Math.sin(a) * tiltIn, a, Math.cos(a) * tiltIn));
  }
  return parts;
}

/** Faceted crystal spire for Shardglass veins and beacons. */
export function crystalSpire(
  r: number,
  h: number,
  facets: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  const tipH = h * 0.34;
  const shaftH = h - tipH;
  const shaft = place(new THREE.CylinderGeometry(r * 0.72, r, shaftH, facets), 0, shaftH * 0.5, 0, 0, 0, 0);
  const tip = place(new THREE.ConeGeometry(r * 0.72, tipH, facets), 0, shaftH + tipH * 0.5, 0, 0, 0, 0);
  const merged = mergeGeometries([shaft.toNonIndexed(), tip.toNonIndexed()], false);
  if (!merged) throw new Error('crystalSpire merge failed');
  merged.computeVertexNormals();
  return place(merged, x, y, z, rx, ry, rz);
}

/** Glowing furnace slit / window recessed into an architectural face. */
export function kilnSlit(w: number, h: number, d: number, x: number, y: number, z: number, ry = 0): THREE.BufferGeometry {
  return box(w, h, d, x, y, z, 0, ry, 0);
}
