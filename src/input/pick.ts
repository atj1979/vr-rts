import * as THREE from 'three';
import {
  BUILDING_STATS,
  UNIT_STATS,
  type MapFeatureKind,
  type Owner,
  type ResourceKind,
} from '../sim/defs.ts';
import type { Simulation } from '../sim/sim.ts';

export type PickHit =
  | { kind: 'unit'; id: number; owner: Owner; t: number; x: number; z: number }
  | { kind: 'building'; id: number; owner: Owner; t: number; x: number; z: number }
  | { kind: 'node'; id: number; resource: ResourceKind; t: number; x: number; z: number }
  | { kind: 'feature'; id: number; featureKind: MapFeatureKind; t: number; x: number; z: number }
  | { kind: 'obelisk'; t: number; x: number; z: number }
  | { kind: 'ground'; t: number; x: number; z: number; y: number };

const _ray = new THREE.Ray();

export function rayToMap(ray: THREE.Ray, mapRoot: THREE.Object3D, target: THREE.Ray = _ray): THREE.Ray {
  mapRoot.updateWorldMatrix(true, false);
  const inv = _inv.copy(mapRoot.matrixWorld).invert();
  _origin.copy(ray.origin).applyMatrix4(inv);
  _dir.copy(ray.direction).transformDirection(inv).normalize();
  target.set(_origin, _dir);
  return target;
}

export interface PickOptions {
  /** When set, skips friendly units of this owner and widens node hitboxes for easier command targeting. */
  commandOwner?: Owner;
  /** Placement aims at the mesa itself so a unit standing nearby cannot steal the pad. */
  groundOnly?: boolean;
}

export function pickMap(sim: Simulation, ray: THREE.Ray, options: PickOptions = {}): PickHit | null {
  if (options.groundOnly) return marchGround(sim, ray);
  let best: PickHit | null = null;
  const consider = (hit: PickHit) => {
    if (hit.t > 0 && (!best || hit.t < best.t)) best = hit;
  };

  for (const unit of sim.units) {
    if (options.commandOwner !== undefined && unit.owner === options.commandOwner) continue;
    const visible = unit.owner === 0 || sim.cellVisible(0, unit.x, unit.z);
    if (unit.alive && !visible) continue;
    if (!unit.alive && !unit.deathVisible) continue;
    const baseY = sim.sampleHeight(unit.x, unit.z);
    const stat = UNIT_STATS[unit.kind];
    if (stat.flying && unit.alive) {
      const alt = stat.flyAltitude ?? 2.15;
      const airT = raySphere(ray, unit.x, baseY + alt + 0.35, unit.z, 0.72);
      if (airT !== null) consider({ kind: 'unit', id: unit.id, owner: unit.owner, t: airT, x: unit.x, z: unit.z });
      const groundT = raySphere(ray, unit.x, baseY + 0.25, unit.z, 0.45);
      if (groundT !== null) consider({ kind: 'unit', id: unit.id, owner: unit.owner, t: groundT, x: unit.x, z: unit.z });
      continue;
    }
    const y = baseY + 0.45;
    const radius =
      unit.kind === 'bastion' ? 0.78 : unit.kind === 'rampart' || unit.kind === 'prism' || unit.kind === 'warden' ? 0.68 : 0.55;
    const t = raySphere(ray, unit.x, y, unit.z, radius);
    if (t !== null) consider({ kind: 'unit', id: unit.id, owner: unit.owner, t, x: unit.x, z: unit.z });
  }

  const seenEnemyBuildings = new Set<number>();
  for (const building of sim.buildings) {
    if (!building.alive) continue;
    if (building.owner !== 0) {
      const stat = BUILDING_STATS[building.kind];
      if (!sim.footprintVisible(0, building.cx, building.cz, stat.w, stat.h)) continue;
      seenEnemyBuildings.add(building.id);
    }
    const hit = buildingHit(sim, ray, building.cx, building.cz, building.kind, building.owner, building.id);
    if (hit) consider(hit);
  }
  for (const ghost of sim.ghosts.values()) {
    if (seenEnemyBuildings.has(ghost.id)) continue;
    const live = sim.buildingById(ghost.id);
    if (live?.alive && live.owner === 0) continue;
    const seen = live?.alive || sim.ghosts.has(ghost.id);
    if (!seen) continue;
    const stat = BUILDING_STATS[ghost.kind];
    if (!live?.alive && sim.footprintVisible(0, ghost.cx, ghost.cz, stat.w, stat.h)) continue;
    const hit = buildingHit(sim, ray, ghost.cx, ghost.cz, ghost.kind, ghost.owner, ghost.id);
    if (hit) consider(hit);
  }

  const pad = options.commandOwner !== undefined ? 0.25 : 0;
  for (const node of sim.nodes) {
    if (node.amount <= 0) continue;
    if (!sim.footprintExplored(0, node.cx, node.cz, 2, 2)) continue;
    const baseY = sim.sampleHeight(node.cx + 1, node.cz + 1);
    const t = rayAabb(ray, node.cx - pad, baseY - 0.1, node.cz - pad, node.cx + 2 + pad, baseY + 1.5, node.cz + 2 + pad);
    if (t !== null) {
      consider({
        kind: 'node',
        id: node.id,
        resource: node.kind,
        t,
        x: node.cx + 1,
        z: node.cz + 1,
      });
    }
  }

  for (const feat of sim.features) {
    if (!feat.active && feat.respawnLeft <= 0) continue;
    if (!sim.footprintExplored(0, feat.cx, feat.cz, 1, 1)) continue;
    if (options.commandOwner !== undefined && !feat.active) continue;
    const baseY = sim.sampleHeight(feat.cx + 0.5, feat.cz + 0.5);
    const t = rayAabb(ray, feat.cx - pad, baseY - 0.1, feat.cz - pad, feat.cx + 1 + pad, baseY + 1.25, feat.cz + 1 + pad);
    if (t !== null) {
      consider({
        kind: 'feature',
        id: feat.id,
        featureKind: feat.kind,
        t,
        x: feat.cx + 0.5,
        z: feat.cz + 0.5,
      });
    }
  }

  const ob = sim.obelisk;
  const obY = sim.sampleHeight(ob.x, ob.z);
  const obT = rayAabb(ray, ob.x - 1.1, obY - 0.1, ob.z - 1.1, ob.x + 1.1, obY + 2.8, ob.z + 1.1);
  if (obT !== null) {
    consider({ kind: 'obelisk', t: obT, x: ob.x, z: ob.z });
  }

  const ground = marchGround(sim, ray);
  if (ground) consider(ground);
  return best;
}

function buildingHit(
  sim: Simulation,
  ray: THREE.Ray,
  cx: number,
  cz: number,
  kind: keyof typeof BUILDING_STATS,
  owner: Owner,
  id: number,
): PickHit | null {
  const stat = BUILDING_STATS[kind];
  const top = kind === 'foundry' ? 2.3 : kind === 'armory' ? 1.5 : 1.5;
  const baseY = sim.sampleHeight(cx + stat.w / 2, cz + stat.h / 2);
  const t = rayAabb(ray, cx, baseY - 0.1, cz, cx + stat.w, baseY + top, cz + stat.h);
  if (t === null) return null;
  return { kind: 'building', id, owner, t, x: cx + stat.w / 2, z: cz + stat.h / 2 };
}

function marchGround(sim: Simulation, ray: THREE.Ray): PickHit | null {
  const w = sim.map.w;
  const hMap = sim.map.h;
  const span = rayBoxSpan(ray, -1, -2, -1, w + 1, 6, hMap + 1);
  if (!span) return null;
  const startT = Math.max(0.05, span[0] - 0.1);
  const endT = span[1] + 0.1;
  let prevT = startT;
  const sx = ray.origin.x + ray.direction.x * startT;
  const sy = ray.origin.y + ray.direction.y * startT;
  const sz = ray.origin.z + ray.direction.z * startT;
  let prevDiff = sy - sim.sampleHeight(clamp(sx, 0, w), clamp(sz, 0, hMap));
  const step = w > 128 ? 1.5 : 0.85;
  for (let t = startT + step; t <= endT + step * 0.5; t += step) {
    const curT = Math.min(t, endT);
    const x = ray.origin.x + ray.direction.x * curT;
    const y = ray.origin.y + ray.direction.y * curT;
    const z = ray.origin.z + ray.direction.z * curT;
    const h = sim.sampleHeight(clamp(x, 0, w), clamp(z, 0, hMap));
    const diff = y - h;
    if (prevDiff >= 0 && diff <= 0) {
      let lo = prevT;
      let hi = curT;
      let loDiff = prevDiff;
      let hiDiff = diff;
      for (let iter = 0; iter < 5; iter++) {
        const mid = (lo + hi) * 0.5;
        const mx = ray.origin.x + ray.direction.x * mid;
        const my = ray.origin.y + ray.direction.y * mid;
        const mz = ray.origin.z + ray.direction.z * mid;
        const md = my - sim.sampleHeight(clamp(mx, 0, w), clamp(mz, 0, hMap));
        if (md >= 0) {
          lo = mid;
          loDiff = md;
        } else {
          hi = mid;
          hiDiff = md;
        }
      }
      const spanDiff = loDiff - hiDiff || 1;
      const u = loDiff / spanDiff;
      const hitT = lo + (hi - lo) * u;
      const hx = ray.origin.x + ray.direction.x * hitT;
      const hz = ray.origin.z + ray.direction.z * hitT;
      if (hx < -1 || hz < -1 || hx > w + 1 || hz > hMap + 1) {
        prevDiff = diff;
        prevT = curT;
        if (curT >= endT) break;
        continue;
      }
      return {
        kind: 'ground',
        t: hitT,
        x: hx,
        z: hz,
        y: sim.sampleHeight(clamp(hx, 0, w), clamp(hz, 0, hMap)),
      };
    }
    prevDiff = diff;
    prevT = curT;
    if (curT >= endT) break;
  }
  return null;
}

function raySphere(ray: THREE.Ray, cx: number, cy: number, cz: number, radius: number): number | null {
  const ox = ray.origin.x - cx;
  const oy = ray.origin.y - cy;
  const oz = ray.origin.z - cz;
  const b = ox * ray.direction.x + oy * ray.direction.y + oz * ray.direction.z;
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  const t0 = -b - s;
  if (t0 > 0.02) return t0;
  const t1 = -b + s;
  return t1 > 0.02 ? t1 : null;
}

function rayBoxSpan(
  ray: THREE.Ray,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
): [number, number] | null {
  const inv = (v: number) => (Math.abs(v) < 1e-8 ? 1e8 * Math.sign(v || 1) : 1 / v);
  const ix = inv(ray.direction.x);
  const iy = inv(ray.direction.y);
  const iz = inv(ray.direction.z);
  let tmin = (x0 - ray.origin.x) * ix;
  let tmax = (x1 - ray.origin.x) * ix;
  if (tmin > tmax) [tmin, tmax] = [tmax, tmin];
  let tymin = (y0 - ray.origin.y) * iy;
  let tymax = (y1 - ray.origin.y) * iy;
  if (tymin > tymax) [tymin, tymax] = [tymax, tymin];
  if (tmin > tymax || tymin > tmax) return null;
  if (tymin > tmin) tmin = tymin;
  if (tymax < tmax) tmax = tymax;
  let tzmin = (z0 - ray.origin.z) * iz;
  let tzmax = (z1 - ray.origin.z) * iz;
  if (tzmin > tzmax) [tzmin, tzmax] = [tzmax, tzmin];
  if (tmin > tzmax || tzmin > tmax) return null;
  if (tzmin > tmin) tmin = tzmin;
  if (tzmax < tmax) tmax = tzmax;
  if (tmax <= 0.02) return null;
  return [tmin, tmax];
}

function rayAabb(
  ray: THREE.Ray,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
): number | null {
  const span = rayBoxSpan(ray, x0, y0, z0, x1, y1, z1);
  if (!span) return null;
  if (span[0] > 0.02) return span[0];
  return span[1] > 0.02 ? span[1] : null;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

const _inv = new THREE.Matrix4();
const _origin = new THREE.Vector3();
const _dir = new THREE.Vector3();
