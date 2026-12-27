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
    color: new THREE.Color('#273038'),
    roughness: 0.88,
    metalness: 0.14,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c89c52'),
    roughness: 0.3,
    metalness: 0.82,
  });
  const crystal = new THREE.MeshStandardMaterial({
    name: 'shardglass',
    color: new THREE.Color('#8bf6ec'),
    emissive: new THREE.Color('#1daea4'),
    emissiveIntensity: 0.68,
    roughness: 0.14,
    metalness: 0.14,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e2fffc'),
    emissive: new THREE.Color('#5ef0e4'),
    emissiveIntensity: 0.9,
    roughness: 0.1,
    metalness: 0.08,
  });
  // Tiered dark-basalt fissure plinth
  mesh(new THREE.CylinderGeometry(0.76, 0.92, 0.16, 6), baseMat, group, 0.08);
  mesh(new THREE.CylinderGeometry(0.56, 0.68, 0.1, 6), baseMat, group, 0.2);
  // Glowing fissure seam ring
  const seam = mesh(new THREE.TorusGeometry(0.52, 0.032, 6, 12), coreMat, group, 0.22);
  seam.rotation.x = Math.PI / 2;
  // 3 angled brass surveyor stakes framing the vein
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const stake = mesh(new THREE.CylinderGeometry(0.025, 0.034, 0.44, 6), brassMat, group, 0.26);
    stake.position.set(Math.cos(a) * 0.7, 0.26, Math.sin(a) * 0.7);
    stake.rotation.set(Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22);
  }
  // 7 beveled cyan crystal spires + bright core shards
  const spires: [number, number, number, number, number, number, boolean][] = [
    [0, 0.66, 0, 0.24, 1.06, 0.08, true],
    [0.36, 0.46, 0.16, 0.16, 0.74, -0.24, false],
    [-0.34, 0.42, -0.14, 0.15, 0.68, 0.26, false],
    [0.12, 0.48, -0.34, 0.14, 0.78, 0.18, false],
    [-0.14, 0.36, 0.34, 0.13, 0.56, -0.18, false],
    [0.24, 0.32, -0.28, 0.1, 0.44, -0.3, true],
    [-0.28, 0.3, 0.22, 0.1, 0.42, 0.32, true],
  ];
  for (const [x, y, z, r, h, tilt, bright] of spires) {
    const m = mesh(new THREE.ConeGeometry(r, h, 5), bright ? coreMat : crystal, group, y);
    m.position.x = x;
    m.position.z = z;
    m.rotation.z = tilt;
    m.rotation.y = x * 2.1 + z;
  }
}

function fluxwell(group: THREE.Group): void {
  const basinMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2a2030'),
    roughness: 0.84,
    metalness: 0.22,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c89c52'),
    roughness: 0.28,
    metalness: 0.84,
  });
  const ring = new THREE.MeshStandardMaterial({
    name: 'fluxwell',
    color: new THREE.Color('#ff84dc'),
    emissive: new THREE.Color('#b8288c'),
    emissiveIntensity: 0.72,
    roughness: 0.18,
    metalness: 0.18,
  });
  const poolMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e048b4'),
    emissive: new THREE.Color('#9c1e76'),
    emissiveIntensity: 0.65,
    roughness: 0.1,
    metalness: 0.22,
  });
  // Obsidian caldera with brass containment rings
  mesh(new THREE.CylinderGeometry(0.76, 0.92, 0.2, 8), basinMat, group, 0.1);
  const rimA = mesh(new THREE.TorusGeometry(0.74, 0.045, 6, 16), brassMat, group, 0.21);
  rimA.rotation.x = Math.PI / 2;
  const rimB = mesh(new THREE.TorusGeometry(0.56, 0.055, 6, 14), ring, group, 0.23);
  rimB.rotation.x = Math.PI / 2;
  // Glowing magenta liquid pool
  mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.06, 12), poolMat, group, 0.2);
  // Central brass-collared geyser spire
  mesh(new THREE.CylinderGeometry(0.14, 0.28, 0.62, 8), ring, group, 0.48);
  const collar = mesh(new THREE.TorusGeometry(0.24, 0.032, 6, 12), brassMat, group, 0.36);
  collar.rotation.x = Math.PI / 2;
  // 4 containment cage ribs
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const rib = mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.52, 6), brassMat, group, 0.42);
    rib.position.set(Math.cos(a) * 0.42, 0.42, Math.sin(a) * 0.42);
    rib.rotation.set(-Math.sin(a) * 0.38, 0, Math.cos(a) * 0.38);
  }
  // Hovering flux orb
  const orb = mesh(new THREE.SphereGeometry(0.21, 12, 10), ring, group, 0.96);
  orb.userData.bob = true;
  orb.userData.baseY = 0.96;
}

function sunstone(group: THREE.Group): void {
  const rockMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#34251c'),
    roughness: 0.9,
    metalness: 0.14,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c89c52'),
    roughness: 0.32,
    metalness: 0.8,
  });
  const ore = new THREE.MeshStandardMaterial({
    name: 'sunstone',
    color: new THREE.Color('#ffc458'),
    emissive: new THREE.Color('#c0640a'),
    emissiveIntensity: 0.72,
    roughness: 0.2,
    metalness: 0.28,
  });
  const magma = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ff8a2a'),
    emissive: new THREE.Color('#e04c00'),
    emissiveIntensity: 0.95,
    roughness: 0.18,
  });
  // Fractured volcanic outcrop + magma seam + brass rim
  mesh(new THREE.CylinderGeometry(0.78, 0.96, 0.18, 7), rockMat, group, 0.09);
  const seam = mesh(new THREE.TorusGeometry(0.6, 0.036, 6, 12), magma, group, 0.19);
  seam.rotation.x = Math.PI / 2;
  const collar = mesh(new THREE.TorusGeometry(0.78, 0.03, 6, 14), brassMat, group, 0.16);
  collar.rotation.x = Math.PI / 2;
  // 5 tiered hexagonal golden crystal pillars
  const pillars: [number, number, number, number, number, number][] = [
    [0, 0.56, 0, 0.24, 0.92, 0.06],
    [0.36, 0.42, -0.14, 0.18, 0.68, -0.22],
    [-0.34, 0.44, 0.18, 0.19, 0.72, 0.22],
    [-0.14, 0.36, -0.34, 0.15, 0.56, 0.14],
    [0.18, 0.32, 0.34, 0.14, 0.48, -0.16],
  ];
  for (const [x, y, z, r, h, tilt] of pillars) {
    const m = mesh(new THREE.CylinderGeometry(r * 0.55, r, h, 6), ore, group, y);
    m.position.x = x;
    m.position.z = z;
    m.rotation.z = tilt;
    m.rotation.y = x * 1.4;
  }
}

function relicPedestal(group: THREE.Group, baseHex: string, glowName: string, colorHex: string, emissiveHex: string): THREE.MeshStandardMaterial {
  const baseMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(baseHex),
    roughness: 0.76,
    metalness: 0.26,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d4aa58'),
    roughness: 0.26,
    metalness: 0.86,
  });
  mesh(new THREE.CylinderGeometry(0.72, 0.92, 0.18, 8), baseMat, group, 0.09);
  mesh(new THREE.CylinderGeometry(0.56, 0.66, 0.14, 8), baseMat, group, 0.24);
  const trim = mesh(new THREE.TorusGeometry(0.68, 0.036, 6, 16), brassMat, group, 0.19);
  trim.rotation.x = Math.PI / 2;
  return new THREE.MeshStandardMaterial({
    name: glowName,
    color: new THREE.Color(colorHex),
    emissive: new THREE.Color(emissiveHex),
    emissiveIntensity: 0.92,
    roughness: 0.12,
    metalness: 0.22,
  });
}

function prismheart(group: THREE.Group): void {
  const mat = relicPedestal(group, '#1d2b24', 'prismheart', '#7dff9b', '#1b9146');
  const brassMat = new THREE.MeshStandardMaterial({ color: '#d4aa58', roughness: 0.26, metalness: 0.86 });
  // Twin angled brass caliper arches cradling the emerald heart
  const archA = mesh(new THREE.TorusGeometry(0.54, 0.038, 6, 16, Math.PI), brassMat, group, 0.42);
  archA.rotation.y = Math.PI / 4;
  const archB = mesh(new THREE.TorusGeometry(0.54, 0.038, 6, 16, Math.PI), brassMat, group, 0.42);
  archB.rotation.y = -Math.PI / 4;
  // Rotating brass halo + bobbing emerald bipyramid
  const halo = mesh(new THREE.TorusGeometry(0.42, 0.028, 6, 16), mat, group, 0.82);
  halo.rotation.x = Math.PI / 2 - 0.35;
  halo.userData.spin = 1.4;
  const heart = mesh(new THREE.OctahedronGeometry(0.32, 0), mat, group, 0.84);
  heart.scale.set(0.82, 1.38, 0.82);
  heart.userData.bob = true;
  heart.userData.baseY = 0.84;
}

function voidgeode(group: THREE.Group): void {
  const mat = relicPedestal(group, '#251d33', 'voidgeode', '#b48cff', '#5524b8');
  const obsMat = new THREE.MeshStandardMaterial({ color: '#1b1626', roughness: 0.65, metalness: 0.42 });
  // Cracked obsidian shell + twin containment pylons
  mesh(new THREE.DodecahedronGeometry(0.42, 0), obsMat, group, 0.48);
  const shardA = mesh(new THREE.ConeGeometry(0.15, 0.6, 5), mat, group, 0.84);
  shardA.position.set(0.18, 0.82, 0.08);
  shardA.rotation.z = -0.32;
  const shardB = mesh(new THREE.ConeGeometry(0.13, 0.52, 5), mat, group, 0.72);
  shardB.position.set(-0.2, 0.72, -0.1);
  shardB.rotation.z = 0.36;
  const orbiter = new THREE.Group();
  orbiter.position.y = 0.72;
  orbiter.userData.spin = -1.6;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), mat);
    s.position.set(Math.cos(a) * 0.48, 0, Math.sin(a) * 0.48);
    orbiter.add(s);
  }
  group.add(orbiter);
}

function suncore(group: THREE.Group): void {
  const mat = relicPedestal(group, '#362714', 'suncore', '#ffe066', '#ba7e0c');
  const brassMat = new THREE.MeshStandardMaterial({ color: '#e2b85e', roughness: 0.24, metalness: 0.88 });
  const core = mesh(new THREE.SphereGeometry(0.28, 12, 10), mat, group, 0.82);
  core.userData.bob = true;
  core.userData.baseY = 0.82;
  const orbitA = mesh(new THREE.TorusGeometry(0.46, 0.04, 6, 18), brassMat, group, 0.82);
  orbitA.rotation.set(0.6, 0.3, 0);
  orbitA.userData.spin = 1.2;
  const orbitB = mesh(new THREE.TorusGeometry(0.56, 0.032, 6, 18), mat, group, 0.82);
  orbitB.rotation.set(-0.6, -0.3, 0.5);
  orbitB.userData.spin = -0.9;
}

export interface MergedLayer {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  bob?: boolean;
  baseY?: number;
}

const coreNodeLayerCache = new Map<'shard' | 'flux' | 'cinder', readonly MergedLayer[]>();

function normalizeForMerge(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  // Strip inconsistent optional attributes so mergeGeometries never rejects a pair.
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal') g.deleteAttribute(key);
  }
  return g;
}

/**
 * Returns material-merged InstancedMesh layers for core resource veins (`shard`, `flux`, `cinder`).
 * Cached per kind so all 50+ veins across a 512×512 map render in ~13 draw calls total.
 */
export function getCoreNodeLayers(kind: 'shard' | 'flux' | 'cinder'): readonly MergedLayer[] {
  const cached = coreNodeLayerCache.get(kind);
  if (cached) return cached;
  const temp = new THREE.Group();
  if (kind === 'shard') shardglass(temp);
  else if (kind === 'flux') fluxwell(temp);
  else sunstone(temp);
  temp.updateMatrixWorld(true);

  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const layers: MergedLayer[] = [];

  temp.traverse((child) => {
    const m = child as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if (!mat) return;
    const g = normalizeForMerge(m.geometry);
    g.applyMatrix4(m.matrixWorld);
    if (m.userData.bob) {
      layers.push({ geometry: g, material: mat, bob: true, baseY: typeof m.userData.baseY === 'number' ? m.userData.baseY : 0.96 });
      return;
    }
    const list = buckets.get(mat);
    if (list) list.push(g);
    else buckets.set(mat, [g]);
  });

  for (const [mat, geos] of buckets) {
    if (geos.length === 1) {
      layers.push({ geometry: geos[0], material: mat });
    } else {
      const merged = mergeGeometries(geos, false);
      if (merged) {
        layers.push({ geometry: merged, material: mat });
        for (const g of geos) g.dispose();
      } else {
        for (const g of geos) layers.push({ geometry: g, material: mat });
      }
    }
  }
  coreNodeLayerCache.set(kind, layers);
  return layers;
}

export function attachmentMap(id: string): AttachmentMap {
  return ATTACHMENTS[id] ?? ATTACHMENTS.courier;
}
