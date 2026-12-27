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
  if (kind === 'skydrone') {
    return put([
      xform(new THREE.BoxGeometry(0.14, 0.03, 0.16), -0.42, 0.44, 0.02, 1, 1, 1, 0, -0.2, 0.16),
      xform(new THREE.BoxGeometry(0.14, 0.03, 0.16), 0.42, 0.44, 0.02, 1, 1, 1, 0, 0.2, -0.16),
      xform(new THREE.OctahedronGeometry(0.06, 0), 0, 0.58, -0.06),
    ]);
  }
  return aegis(kind);
}

function varn(kind: UnitKind): THREE.BufferGeometry {
  const claws = (y: number, z: number, span: number) => [
    xform(new THREE.ConeGeometry(0.055, 0.34, 4), -span, y, z, 1, 1, 1, Math.PI / 2, 0.14, 0.42),
    xform(new THREE.ConeGeometry(0.055, 0.34, 4), span, y, z, 1, 1, 1, Math.PI / 2, -0.14, -0.42),
  ];
  const dorsal = (y: number, z: number, h: number) => [
    xform(new THREE.ConeGeometry(0.065, h, 4), 0, y + h * 0.42, z, 1, 1, 1, -0.42, 0, 0),
    xform(new THREE.ConeGeometry(0.048, h * 0.72, 4), -0.14, y + h * 0.25, z + 0.04, 1, 1, 1, -0.35, 0, 0.48),
    xform(new THREE.ConeGeometry(0.048, h * 0.72, 4), 0.14, y + h * 0.25, z + 0.04, 1, 1, 1, -0.35, 0, -0.48),
  ];
  if (kind === 'bastion' || kind === 'rampart') {
    return put([
      xform(new THREE.SphereGeometry(0.24, 6, 5), 0, 0.64, -0.04),
      xform(new THREE.SphereGeometry(0.11, 5, 4), -0.22, 0.68, -0.1),
      xform(new THREE.SphereGeometry(0.11, 5, 4), 0.22, 0.68, -0.1),
      ...dorsal(0.76, -0.06, 0.44),
      ...claws(0.36, 0.36, 0.3),
    ]);
  }
  if (kind === 'prism') {
    return put([
      xform(new THREE.SphereGeometry(0.14, 6, 5), 0, 0.56, 0.22),
      xform(new THREE.ConeGeometry(0.075, 0.42, 5), 0, 0.56, 0.44, 1, 1, 1, Math.PI / 2, 0, 0),
      ...dorsal(0.68, -0.08, 0.34),
      ...claws(0.4, 0.18, 0.2),
    ]);
  }
  return put([
    xform(new THREE.SphereGeometry(0.095, 5, 4), 0, 0.49, 0.16),
    ...dorsal(0.66, -0.06, 0.34),
    ...claws(0.36, 0.26, kind === 'courier' ? 0.17 : 0.22),
  ]);
}

function aegis(kind: UnitKind): THREE.BufferGeometry {
  const ringY = kind === 'bastion' || kind === 'warden' ? 0.96 : 0.8;
  const r = kind === 'courier' ? 0.18 : kind === 'bastion' || kind === 'warden' ? 0.31 : 0.24;
  const vaneSpan = kind === 'bastion' || kind === 'warden' ? 0.34 : 0.24;
  return put([
    xform(new THREE.TorusGeometry(r, 0.022, 5, 14), 0, ringY, 0, 1, 1, 1, Math.PI / 2.6, 0, 0),
    xform(new THREE.OctahedronGeometry(0.082, 0), 0, ringY + 0.2, 0.02),
    // Flanking crystalline shoulder vanes framing the regal silhouette
    xform(new THREE.ConeGeometry(0.052, 0.36, 4), -vaneSpan, ringY - 0.16, -0.04, 1, 1, 1, -0.22, 0, 0.55),
    xform(new THREE.ConeGeometry(0.052, 0.36, 4), vaneSpan, ringY - 0.16, -0.04, 1, 1, 1, -0.22, 0, -0.55),
    xform(new THREE.CylinderGeometry(0.02, 0.038, 0.44, 4), 0, ringY * 0.55, 0.12),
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
