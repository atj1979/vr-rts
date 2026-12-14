import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ATTACHMENTS, type AttachmentMap } from '../sim/defs.ts';
import { hullMaterial, teamMaterial } from '../render/materials.ts';

function tagged(geo: THREE.BufferGeometry, mask: number, part: number): THREE.BufferGeometry {
  const count = geo.getAttribute('position').count;
  geo.setAttribute('teamMask', new THREE.BufferAttribute(new Float32Array(count).fill(mask), 1));
  geo.setAttribute('partId', new THREE.BufferAttribute(new Float32Array(count).fill(part), 1));
  return geo;
}

function xform(
  geo: THREE.BufferGeometry,
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1,
  rotX = 0,
  rotY = 0,
  rotZ = 0,
): THREE.BufferGeometry {
  const g = geo.clone();
  g.applyMatrix4(
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ)),
      new THREE.Vector3(sx, sy, sz),
    ),
  );
  return g;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const geo = mergeGeometries(parts, false);
  if (!geo) throw new Error('Failed to merge placeholder geometry');
  geo.computeBoundingSphere();
  return geo;
}

function empty(parent: THREE.Object3D, name: string, at: [number, number, number]): void {
  const node = new THREE.Object3D();
  node.name = name;
  node.position.set(at[0], at[1], at[2]);
  parent.add(node);
}

function attach(parent: THREE.Object3D, id: string): void {
  const map = ATTACHMENTS[id];
  empty(parent, 'muzzle', map.muzzle);
  empty(parent, 'carry', map.carry);
  empty(parent, 'selection_ring', map.selection_ring);
}

/** Low-poly unit mesh, origin on the ground, facing +Z. */
export function unitGeometry(id: string): THREE.BufferGeometry {
  if (id === 'dart') return dart();
  if (id === 'rampart') return rampart();
  if (id === 'prism') return prism();
  if (id === 'bastion') return bastion();
  if (id === 'warden') return warden();
  return courier();
}

function courier(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const leg = new THREE.CylinderGeometry(0.035, 0.05, 0.38, 5);
  parts.push(tagged(xform(leg, 0.12, 0.19, 0.08, 1, 1, 1, 0.35, 0, 0.4), 0, 1));
  parts.push(tagged(xform(leg, -0.12, 0.19, 0.08, 1, 1, 1, 0.35, 0, -0.4), 0, 2));
  parts.push(tagged(xform(leg, 0, 0.18, -0.12, 1, 1, 1, -0.45, 0, 0), 0, 1));
  parts.push(tagged(xform(new THREE.SphereGeometry(0.16, 8, 6), 0, 0.52, 0), 1, 0));
  parts.push(tagged(xform(new THREE.SphereGeometry(0.09, 8, 6), 0, 0.74, 0.06), 1, 0));
  parts.push(tagged(xform(new THREE.BoxGeometry(0.16, 0.12, 0.18), 0.2, 0.48, 0.02), 0, 4));
  parts.push(tagged(xform(new THREE.ConeGeometry(0.05, 0.16, 5), 0, 0.62, 0.22, 1, 1, 1, Math.PI / 2, 0, 0), 1, 3));
  return merge(parts);
}

function dart(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(tagged(xform(new THREE.ConeGeometry(0.12, 0.85, 6), 0, 0.28, 0.1, 1, 1, 1, Math.PI / 2, 0, 0), 0, 0));
  parts.push(tagged(xform(new THREE.BoxGeometry(0.34, 0.03, 0.22), 0, 0.3, -0.05), 1, 0));
  parts.push(tagged(xform(new THREE.BoxGeometry(0.08, 0.14, 0.2), 0, 0.22, -0.22), 0, 1));
  parts.push(tagged(xform(new THREE.SphereGeometry(0.06, 6, 5), 0, 0.32, 0.48), 1, 3));
  return merge(parts);
}

function rampart(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(tagged(xform(new THREE.BoxGeometry(0.62, 0.28, 0.48), 0, 0.28, 0), 0, 0));
  parts.push(tagged(xform(new THREE.BoxGeometry(0.5, 0.36, 0.08), 0, 0.42, 0.28), 1, 0));
  parts.push(tagged(xform(new THREE.CylinderGeometry(0.1, 0.12, 0.16, 6), 0, 0.52, -0.02), 1, 3));
  parts.push(tagged(xform(new THREE.BoxGeometry(0.1, 0.16, 0.12), -0.22, 0.1, 0.12), 0, 1));
  parts.push(tagged(xform(new THREE.BoxGeometry(0.1, 0.16, 0.12), 0.22, 0.1, 0.12), 0, 2));
  parts.push(tagged(xform(new THREE.BoxGeometry(0.1, 0.16, 0.12), -0.22, 0.1, -0.16), 0, 2));
  parts.push(tagged(xform(new THREE.BoxGeometry(0.1, 0.16, 0.12), 0.22, 0.1, -0.16), 0, 1));
  return merge(parts);
}

function prism(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Hovering crystal striker: beveled hex thruster base, tri-fin stabilizer cradle,
  // suspended bipyramid crystal core, angled focusing halo ring, and twin tapered tuning prongs.
  parts.push(tagged(xform(new THREE.CylinderGeometry(0.22, 0.3, 0.12, 6), 0, 0.14, 0), 0, 0));
  parts.push(tagged(xform(new THREE.CylinderGeometry(0.14, 0.2, 0.08, 6), 0, 0.24, 0), 0, 0));
  // 3 swept stabilizer fins
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    parts.push(
      tagged(
        xform(new THREE.BoxGeometry(0.06, 0.22, 0.24), Math.cos(a) * 0.24, 0.22, Math.sin(a) * 0.24, 1, 1, 1, 0, -a, 0.32),
        0,
        i === 1 ? 2 : 1,
      ),
    );
  }
  // Central suspended crystal spire (partId 4: orbiting hover animation)
  parts.push(tagged(xform(new THREE.ConeGeometry(0.17, 0.38, 4), 0, 0.74, 0.02), 1, 4));
  parts.push(tagged(xform(new THREE.ConeGeometry(0.17, 0.28, 4), 0, 0.41, 0.02, 1, -1, 1), 1, 4));
  // Angled focusing ring orbiting the crystal
  parts.push(tagged(xform(new THREE.TorusGeometry(0.24, 0.026, 6, 12), 0, 0.56, 0.02, 1, 1, 1, Math.PI / 2 - 0.38, 0, 0), 0, 4));
  // Twin tapered forward beam prongs + emitter tips
  parts.push(tagged(xform(new THREE.ConeGeometry(0.055, 0.48, 4), -0.15, 0.52, 0.26, 1, 1, 1, Math.PI / 2, 0, 0), 1, 3));
  parts.push(tagged(xform(new THREE.ConeGeometry(0.055, 0.48, 4), 0.15, 0.52, 0.26, 1, 1, 1, Math.PI / 2, 0, 0), 1, 3));
  parts.push(tagged(xform(new THREE.BoxGeometry(0.05, 0.08, 0.22), -0.15, 0.48, 0.08), 0, 0));
  parts.push(tagged(xform(new THREE.BoxGeometry(0.05, 0.08, 0.22), 0.15, 0.48, 0.08), 0, 0));
  return merge(parts);
}

function bastion(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Heavy siege crawler: wide twin tread sponsons, sloped armored hull, forward siege prow,
  // rear reactor housing, elevated armored turret, and dual collared siege mortar barrels.
  // Left & right armored tread pods
  for (const side of [-1, 1] as const) {
    parts.push(tagged(xform(new THREE.BoxGeometry(0.18, 0.22, 0.78), side * 0.34, 0.13, 0), 0, side < 0 ? 1 : 2));
    parts.push(tagged(xform(new THREE.CylinderGeometry(0.11, 0.11, 0.19, 6), side * 0.34, 0.13, 0.38, 1, 1, 1, 0, 0, Math.PI / 2), 0, side < 0 ? 1 : 2));
    parts.push(tagged(xform(new THREE.CylinderGeometry(0.11, 0.11, 0.19, 6), side * 0.34, 0.13, -0.38, 1, 1, 1, 0, 0, Math.PI / 2), 0, side < 0 ? 1 : 2));
    // Side armor skirt trim
    parts.push(tagged(xform(new THREE.BoxGeometry(0.05, 0.12, 0.64), side * 0.44, 0.2, 0), 1, 0));
  }
  // Core sloped chassis + rear reactor bustle
  parts.push(tagged(xform(new THREE.BoxGeometry(0.56, 0.26, 0.68), 0, 0.26, -0.02), 0, 0));
  parts.push(tagged(xform(new THREE.BoxGeometry(0.46, 0.16, 0.24), 0, 0.42, -0.24), 0, 0));
  // Sloped forward siege dozer prow
  parts.push(tagged(xform(new THREE.BoxGeometry(0.64, 0.26, 0.12), 0, 0.24, 0.38, 1, 1, 1, -0.35, 0, 0), 1, 0));
  // Heavy elevated mortar turret + brow shield
  parts.push(tagged(xform(new THREE.CylinderGeometry(0.24, 0.3, 0.22, 6), 0, 0.48, 0.04), 0, 0));
  parts.push(tagged(xform(new THREE.BoxGeometry(0.46, 0.2, 0.12), 0, 0.52, 0.24, 1, 1, 1, -0.18, 0, 0), 1, 0));
  // Twin siege cannons with heavy muzzle brakes
  for (const side of [-1, 1] as const) {
    parts.push(tagged(xform(new THREE.CylinderGeometry(0.06, 0.075, 0.56, 6), side * 0.14, 0.54, 0.42, 1, 1, 1, Math.PI / 2 - 0.12, 0, 0), 1, 3));
    parts.push(tagged(xform(new THREE.CylinderGeometry(0.082, 0.082, 0.1, 6), side * 0.14, 0.57, 0.66, 1, 1, 1, Math.PI / 2 - 0.12, 0, 0), 0, 3));
  }
  return merge(parts);
}

function warden(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Awakened Relic Golem matching the dormant statue motif: hovering basalt thruster plinth,
  // sculpted sentinel torso, glowing chest core, broad winged pauldrons, crowned floating halo,
  // and twin heavy relic lance emitter arms.
  parts.push(tagged(xform(new THREE.CylinderGeometry(0.24, 0.34, 0.14, 6), 0, 0.16, 0), 0, 0));
  parts.push(tagged(xform(new THREE.TorusGeometry(0.27, 0.032, 6, 12), 0, 0.12, 0, 1, 1, 1, Math.PI / 2, 0, 0), 1, 0));
  // Sculpted waist + broad armored torso
  parts.push(tagged(xform(new THREE.CylinderGeometry(0.2, 0.15, 0.22, 6), 0, 0.34, 0), 0, 0));
  parts.push(tagged(xform(new THREE.BoxGeometry(0.46, 0.34, 0.3), 0, 0.58, 0), 0, 0));
  // Glowing diamond chest relic core
  parts.push(tagged(xform(new THREE.ConeGeometry(0.1, 0.16, 4), 0, 0.58, 0.18, 1, 1, 1, Math.PI / 2, 0, 0), 1, 3));
  // Armored head + crest + floating halo ring (partId 4: animated floating crown)
  parts.push(tagged(xform(new THREE.BoxGeometry(0.18, 0.2, 0.18), 0, 0.84, 0.02), 0, 0));
  parts.push(tagged(xform(new THREE.ConeGeometry(0.07, 0.22, 4), 0, 1.02, 0.02), 1, 4));
  parts.push(tagged(xform(new THREE.TorusGeometry(0.24, 0.032, 6, 14), 0, 0.88, -0.1, 1, 1, 1, 0.18, 0, 0), 1, 4));
  // Winged shoulder pauldrons + twin relic lance arms
  for (const side of [-1, 1] as const) {
    parts.push(tagged(xform(new THREE.ConeGeometry(0.14, 0.44, 5), side * 0.34, 0.72, -0.02, 1, 1, 1, 0, 0, -side * 0.42), 1, 0));
    parts.push(tagged(xform(new THREE.BoxGeometry(0.12, 0.18, 0.2), side * 0.3, 0.52, 0.08), 0, side < 0 ? 1 : 2));
    parts.push(tagged(xform(new THREE.CylinderGeometry(0.048, 0.062, 0.5, 6), side * 0.3, 0.54, 0.36, 1, 1, 1, Math.PI / 2, 0, 0), 1, 3));
  }
  return merge(parts);
}

export function structureTemplate(id: string, team: THREE.Color): THREE.Group {
  const group = new THREE.Group();
  group.name = id;
  if (id === 'foundry') foundry(group, team);
  else if (id === 'armory') armory(group, team);
  else if (id === 'waystation') waystation(group, team);
  else if (id === 'spire') spire(group, team);
  else if (id === 'fluxwell') fluxwell(group);
  else if (id === 'sunstone') sunstone(group);
  else if (id === 'prismheart') prismheart(group);
  else if (id === 'voidgeode') voidgeode(group);
  else if (id === 'suncore') suncore(group);
  else shardglass(group);
  attach(group, id in ATTACHMENTS ? id : 'shardglass');
  return group;
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, y = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.y = y;
  m.castShadow = false;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

function foundry(group: THREE.Group, team: THREE.Color): void {
  const hull = hullMaterial();
  const color = teamMaterial(team);
  mesh(new THREE.CylinderGeometry(1.15, 1.35, 0.35, 8), hull, group, 0.18);
  mesh(new THREE.CylinderGeometry(0.42, 0.7, 1.7, 8), hull, group, 1.15);
  mesh(new THREE.TorusGeometry(0.62, 0.06, 6, 10), color, group, 1.55).rotation.x = Math.PI / 2;
  mesh(new THREE.OctahedronGeometry(0.18, 0), color, group, 2.15);
}

function armory(group: THREE.Group, team: THREE.Color): void {
  const hull = hullMaterial();
  const color = teamMaterial(team);
  mesh(new THREE.BoxGeometry(2.4, 0.7, 2.2), hull, group, 0.35);
  mesh(new THREE.CylinderGeometry(0.7, 0.7, 2.2, 6, 1, false, 0, Math.PI), hull, group, 1.05).rotation.z = Math.PI / 2;
  mesh(new THREE.BoxGeometry(0.28, 0.7, 0.28), color, group, 1.45).position.x = 0.7;
  mesh(new THREE.BoxGeometry(1.6, 0.12, 0.12), color, group, 0.78).position.z = 1.05;
}

function waystation(group: THREE.Group, team: THREE.Color): void {
  const hull = hullMaterial();
  const color = teamMaterial(team);
  mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.22, 8), hull, group, 0.11);
  mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.15, 6), hull, group, 0.75);
  mesh(new THREE.SphereGeometry(0.16, 8, 6), color, group, 1.4);
  mesh(new THREE.TorusGeometry(0.55, 0.035, 5, 10), color, group, 0.28).rotation.x = Math.PI / 2;
}

function spire(group: THREE.Group, team: THREE.Color): void {
  const hull = hullMaterial();
  const trim = teamMaterial(team);
  mesh(new THREE.CylinderGeometry(0.68, 0.84, 0.24, 6), hull, group, 0.12);
  mesh(new THREE.CylinderGeometry(0.32, 0.56, 0.96, 6), hull, group, 0.72);
  const ring = mesh(new THREE.TorusGeometry(0.46, 0.055, 6, 14), trim, group, 1.38);
  ring.rotation.x = Math.PI / 2 - 0.25;
  mesh(new THREE.OctahedronGeometry(0.32, 0), trim, group, 1.65);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const fin = mesh(new THREE.BoxGeometry(0.1, 0.62, 0.28), hull, group, 0.56);
    fin.position.set(Math.cos(a) * 0.52, 0.56, Math.sin(a) * 0.52);
    fin.rotation.y = -a;
  }
}

function shardglass(group: THREE.Group): void {
  const baseMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2b3338'),
    roughness: 0.9,
    metalness: 0.1,
  });
  mesh(new THREE.CylinderGeometry(0.76, 0.9, 0.14, 7), baseMat, group, 0.07);
  const crystal = new THREE.MeshStandardMaterial({
    name: 'shardglass',
    color: new THREE.Color('#7ef0e4'),
    emissive: new THREE.Color('#1a9c94'),
    emissiveIntensity: 0.6,
    roughness: 0.16,
    metalness: 0.1,
  });
  const spires: [number, number, number, number, number, number][] = [
    [0, 0.56, 0, 0.24, 0.96, 0.1],
    [0.36, 0.4, 0.16, 0.16, 0.68, -0.22],
    [-0.32, 0.36, -0.14, 0.15, 0.62, 0.24],
    [0.1, 0.44, -0.34, 0.14, 0.72, 0.18],
    [-0.14, 0.32, 0.34, 0.13, 0.52, -0.16],
  ];
  for (const [x, y, z, r, h, tilt] of spires) {
    const m = mesh(new THREE.ConeGeometry(r, h, 5), crystal, group, y);
    m.position.x = x;
    m.position.z = z;
    m.rotation.z = tilt;
    m.rotation.y = x * 2;
  }
}

function fluxwell(group: THREE.Group): void {
  const basinMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#302636'),
    roughness: 0.85,
    metalness: 0.2,
  });
  mesh(new THREE.CylinderGeometry(0.74, 0.88, 0.16, 8), basinMat, group, 0.08);
  const ring = new THREE.MeshStandardMaterial({
    name: 'fluxwell',
    color: new THREE.Color('#ff7ad9'),
    emissive: new THREE.Color('#9e2978'),
    emissiveIntensity: 0.7,
    roughness: 0.2,
    metalness: 0.2,
  });
  const core = mesh(new THREE.TorusGeometry(0.56, 0.08, 6, 14), ring, group, 0.22);
  core.rotation.x = Math.PI / 2;
  mesh(new THREE.CylinderGeometry(0.14, 0.26, 0.72, 7), ring, group, 0.44);
  mesh(new THREE.SphereGeometry(0.22, 10, 8), ring, group, 0.88);
}

function sunstone(group: THREE.Group): void {
  const rockMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3b2c20'),
    roughness: 0.9,
    metalness: 0.15,
  });
  mesh(new THREE.CylinderGeometry(0.78, 0.94, 0.16, 7), rockMat, group, 0.08);
  const ore = new THREE.MeshStandardMaterial({
    name: 'sunstone',
    color: new THREE.Color('#ffb84d'),
    emissive: new THREE.Color('#a8580e'),
    emissiveIntensity: 0.65,
    roughness: 0.22,
    metalness: 0.3,
  });
  const veins: [number, number, number, number, number, number][] = [
    [0, 0.46, 0, 0.28, 0.74, 0.08],
    [0.34, 0.34, -0.16, 0.2, 0.56, -0.22],
    [-0.32, 0.38, 0.2, 0.21, 0.62, 0.24],
    [-0.14, 0.32, -0.34, 0.16, 0.48, 0.14],
  ];
  for (const [x, y, z, r, h, tilt] of veins) {
    const m = mesh(new THREE.DodecahedronGeometry(r, 0), ore, group, y);
    m.position.x = x;
    m.position.z = z;
    m.scale.set(1, h / Math.max(0.1, r * 2), 1);
    m.rotation.z = tilt;
  }
}

function relicPedestal(group: THREE.Group, baseHex: string, glowName: string, colorHex: string, emissiveHex: string): THREE.MeshStandardMaterial {
  const baseMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(baseHex),
    roughness: 0.78,
    metalness: 0.25,
  });
  mesh(new THREE.CylinderGeometry(0.68, 0.86, 0.18, 8), baseMat, group, 0.09);
  return new THREE.MeshStandardMaterial({
    name: glowName,
    color: new THREE.Color(colorHex),
    emissive: new THREE.Color(emissiveHex),
    emissiveIntensity: 0.9,
    roughness: 0.14,
    metalness: 0.25,
  });
}

function prismheart(group: THREE.Group): void {
  const mat = relicPedestal(group, '#1d2b24', 'prismheart', '#7dff9b', '#1b9146');
  const ring = mesh(new THREE.TorusGeometry(0.52, 0.055, 6, 16), mat, group, 0.28);
  ring.rotation.x = Math.PI / 2;
  const heart = mesh(new THREE.OctahedronGeometry(0.32, 0), mat, group, 0.78);
  heart.scale.set(0.85, 1.35, 0.85);
}

function voidgeode(group: THREE.Group): void {
  const mat = relicPedestal(group, '#251d33', 'voidgeode', '#b48cff', '#5524b8');
  mesh(new THREE.DodecahedronGeometry(0.36, 0), mat, group, 0.56);
  const shardA = mesh(new THREE.ConeGeometry(0.14, 0.56, 5), mat, group, 0.88);
  shardA.position.set(0.18, 0.78, 0.08);
  shardA.rotation.z = -0.28;
  const shardB = mesh(new THREE.ConeGeometry(0.12, 0.48, 5), mat, group, 0.72);
  shardB.position.set(-0.2, 0.68, -0.1);
  shardB.rotation.z = 0.32;
}

function suncore(group: THREE.Group): void {
  const mat = relicPedestal(group, '#362714', 'suncore', '#ffe066', '#ba7e0c');
  mesh(new THREE.SphereGeometry(0.3, 12, 10), mat, group, 0.74);
  const orbitA = mesh(new THREE.TorusGeometry(0.48, 0.045, 6, 18), mat, group, 0.74);
  orbitA.rotation.set(0.6, 0.3, 0);
  const orbitB = mesh(new THREE.TorusGeometry(0.48, 0.045, 6, 18), mat, group, 0.74);
  orbitB.rotation.set(-0.6, -0.3, 0.5);
}

export function attachmentMap(id: string): AttachmentMap {
  return ATTACHMENTS[id] ?? ATTACHMENTS.courier;
}
