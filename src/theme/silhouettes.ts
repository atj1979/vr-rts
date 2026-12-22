/**
 * Original procedural faction marks. One shared geometry per kind+skin,
 * drawn as a single instanced mesh so Quest draw calls stay flat.
 * These sit on the approved rigs and change the tabletop read:
 * Redline rifles and hazard plates, Varn claws and sacs, Aegis rings.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { UnitKind } from '../sim/defs.ts';
import type { FactionSkin } from './frontier.ts';

const cache = new Map<string, THREE.BufferGeometry>();

function put(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const geo = parts.length === 1 ? parts[0] : merge(parts);
  geo.computeBoundingSphere();
  return geo;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const geo = mergeGeometries(parts, false);
  if (!geo) throw new Error('faction mark merge failed');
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
  const source = geo.index ? geo.toNonIndexed() : geo;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', source.getAttribute('position').clone());
  g.applyMatrix4(
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ)),
      new THREE.Vector3(sx, sy, sz),
    ),
  );
  return g;
}

function redline(kind: UnitKind): THREE.BufferGeometry {
  if (kind === 'dart') {
    // Visored rifle: long barrel, stock, and a hazard chevron on the pack.
    return put([
      xform(new THREE.CylinderGeometry(0.035, 0.045, 0.72, 5), 0.16, 0.48, 0.28, 1, 1, 1, Math.PI / 2, 0, 0),
      xform(new THREE.BoxGeometry(0.08, 0.1, 0.16), 0.1, 0.46, 0.02),
      xform(new THREE.BoxGeometry(0.22, 0.06, 0.08), 0, 0.62, -0.12),
      xform(new THREE.BoxGeometry(0.16, 0.035, 0.1), 0, 0.7, -0.08),
    ]);
  }
  if (kind === 'prism') {
    return put([
      xform(new THREE.CylinderGeometry(0.04, 0.055, 0.95, 5), 0, 0.62, 0.34, 1, 1, 1, Math.PI / 2, 0, 0),
      xform(new THREE.BoxGeometry(0.2, 0.05, 0.28), 0, 0.58, 0.05),
      xform(new THREE.TorusGeometry(0.16, 0.018, 4, 10), 0, 0.78, 0.1, 1, 1, 1, Math.PI / 2, 0, 0),
    ]);
  }
  if (kind === 'rampart') {
    return put([
      xform(new THREE.BoxGeometry(0.46, 0.62, 0.06), 0, 0.48, 0.28),
      xform(new THREE.BoxGeometry(0.5, 0.06, 0.08), 0, 0.62, 0.3),
      xform(new THREE.BoxGeometry(0.28, 0.05, 0.08), 0, 0.34, 0.3),
    ]);
  }
  if (kind === 'bastion') {
    return put([
      xform(new THREE.BoxGeometry(0.62, 0.08, 0.16), 0, 0.72, 0.2),
      xform(new THREE.CylinderGeometry(0.07, 0.09, 0.7, 5), -0.16, 0.58, 0.36, 1, 1, 1, Math.PI / 2, 0, 0),
      xform(new THREE.CylinderGeometry(0.07, 0.09, 0.7, 5), 0.16, 0.58, 0.36, 1, 1, 1, Math.PI / 2, 0, 0),
    ]);
  }
  if (kind === 'courier') {
    return put([
      xform(new THREE.BoxGeometry(0.2, 0.08, 0.16), 0, 0.58, 0.12),
      xform(new THREE.BoxGeometry(0.22, 0.04, 0.05), 0, 0.46, -0.16),
      xform(new THREE.CylinderGeometry(0.04, 0.05, 0.28, 5), 0.18, 0.4, 0.16, 1, 1, 1, Math.PI / 2.4, 0, 0.4),
    ]);
  }
  return aegis(kind);
}

function varn(kind: UnitKind): THREE.BufferGeometry {
  const claws = (y: number, z: number, span: number) => [
    xform(new THREE.ConeGeometry(0.05, 0.28, 4), -span, y, z, 1, 1, 1, Math.PI / 2, 0, 0.4),
    xform(new THREE.ConeGeometry(0.05, 0.28, 4), span, y, z, 1, 1, 1, Math.PI / 2, 0, -0.4),
  ];
  if (kind === 'bastion' || kind === 'rampart') {
    return put([
      xform(new THREE.SphereGeometry(0.22, 6, 5), 0, 0.62, -0.02),
      xform(new THREE.ConeGeometry(0.08, 0.34, 4), 0, 0.92, -0.04),
      xform(new THREE.ConeGeometry(0.06, 0.26, 4), -0.16, 0.78, 0.02),
      xform(new THREE.ConeGeometry(0.06, 0.26, 4), 0.16, 0.78, 0.02),
      ...claws(0.36, 0.32, 0.28),
    ]);
  }
  if (kind === 'prism') {
    return put([
      xform(new THREE.SphereGeometry(0.12, 6, 5), 0, 0.55, 0.22),
      xform(new THREE.ConeGeometry(0.07, 0.36, 5), 0, 0.55, 0.42, 1, 1, 1, Math.PI / 2, 0, 0),
      ...claws(0.4, 0.16, 0.18),
    ]);
  }
  return put([
    xform(new THREE.ConeGeometry(0.07, 0.32, 4), 0, 0.78, -0.04),
    xform(new THREE.SphereGeometry(0.08, 5, 4), 0, 0.48, 0.16),
    ...claws(0.36, 0.24, kind === 'courier' ? 0.16 : 0.2),
  ]);
}

function aegis(kind: UnitKind): THREE.BufferGeometry {
  const ringY = kind === 'bastion' || kind === 'warden' ? 0.95 : 0.78;
  const r = kind === 'courier' ? 0.16 : kind === 'bastion' || kind === 'warden' ? 0.28 : 0.22;
  return put([
    xform(new THREE.TorusGeometry(r, 0.02, 5, 12), 0, ringY, 0, 1, 1, 1, Math.PI / 2.6, 0, 0),
    xform(new THREE.OctahedronGeometry(0.07, 0), 0, ringY + 0.16, 0.02),
    xform(new THREE.CylinderGeometry(0.02, 0.035, 0.42, 4), 0, ringY * 0.55, 0.12),
  ]);
}

export function factionMarkGeometry(kind: UnitKind, skin: FactionSkin): THREE.BufferGeometry {
  const key = `${kind}:${skin}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const geo = skin === 'varn' ? varn(kind) : skin === 'aegis' || kind === 'warden' ? aegis(kind) : redline(kind);
  cache.set(key, geo);
  return geo;
}

const MATS: Partial<Record<FactionSkin, THREE.MeshBasicMaterial>> = {};

export function factionMarkMaterial(skin: FactionSkin): THREE.MeshBasicMaterial {
  const existing = MATS[skin];
  if (existing) return existing;
  const color = skin === 'varn' ? '#7dff9a' : skin === 'aegis' ? '#f0c56a' : '#ff3b30';
  const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false });
  mat.name = `faction-mark-${skin}`;
  MATS[skin] = mat;
  return mat;
}
