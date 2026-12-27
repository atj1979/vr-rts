/**
 * First-Person Direct Fire Combat & Tabletop Ordnance controller:
 * - Spire Gunner Seat (stationary cockpit, rapid cannon + AP lance, heat + Active Vent sweet spot)
 * - Orbital Cruiser Gunship (overhead AC-130 scope, delayed Heavy Shells + Rotary Autocannon)
 * - Direct Unit Pilot (Prism Railgun sniper, Bastion Seismic Slam cockpit, Sky Relay Hover Gunner + Overboost Pulse)
 * - Zero-switch Tabletop Ordnance (Laser Designator orbital lance + parabolic EMP Mortar Charge)
 */
import * as THREE from 'three';
import { UNIT_STATS } from '../sim/defs.ts';
import type { Simulation } from '../sim/sim.ts';

export type FpMode = 'spire' | 'orbital' | 'prism' | 'bastion' | 'skydrone';
export type OrdnanceMode = 'laser' | 'mortar';

export interface FpPublicState {
  active: boolean;
  mode: FpMode | null;
  ordnance: OrdnanceMode | null;
  targetId: number | null;
  timeLeft: number;
  heat: number;
  overheated: boolean;
  shellsLeft: number;
  cannonLeft: number;
  charge: number;
  pendingImpacts: number;
  kills: number;
  hits: number;
}

interface PendingImpact {
  kind: 'orbitalShell' | 'mortar' | 'laser';
  sx: number;
  sy: number;
  sz: number;
  tx: number;
  tz: number;
  radius: number;
  unitDmg: number;
  buildingDmg: number;
  stunSec?: number;
  age: number;
  duration: number;
}

const MAX_PENDING = 8;
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _mat = new THREE.Matrix4();
const _color = new THREE.Color();

export class FpCombatController {
  mode: FpMode | null = null;
  ordnance: OrdnanceMode | null = null;
  targetId: number | null = null;
  timeLeft = 0;
  duration = 18;
  heat = 0;
  overheated = false;
  shellsLeft = 4;
  cannonLeft = 28;
  charge = 0;
  fireCd = 0;
  altCd = 0;
  pulseCd = 0;
  kills = 0;
  hits = 0;
  aimX = 20;
  aimZ = 20;
  camX = 20;
  camZ = 20;
  camYaw = 0;
  camPitch = -0.25;
  recoil = 0;
  hitFlash = 0;
  private critFlash = false;
  private readonly pending: PendingImpact[] = [];
  private laserLock: { x: number; z: number; left: number } | null = null;

  // Lightweight 3D FX (shared scene/map space, non-raycast, zero shadows)
  private readonly fxGroup = new THREE.Group();
  private readonly warningRings: THREE.InstancedMesh;
  private readonly shellsMesh: THREE.InstancedMesh;
  private readonly arcLine: THREE.Line;
  private readonly arcGeo: THREE.BufferGeometry;
  private readonly cockpitGroup = new THREE.Group();
  private readonly barrelL: THREE.Mesh;
  private readonly barrelR: THREE.Mesh;

  // Compact DOM overlay (auto-hidden when inactive or in VR)
  private readonly hudEl: HTMLElement | null;
  private presenting = false;
  private readonly onTriggerExit: () => void;

  constructor(
    scene: THREE.Scene,
    mapRoot: THREE.Object3D,
    camera: THREE.PerspectiveCamera,
    parent: HTMLElement | null,
    onExit: () => void,
  ) {
    this.onTriggerExit = onExit;
    this.fxGroup.name = 'fp-combat-fx';

    const ringGeo = new THREE.RingGeometry(0.86, 1.0, 28);
    ringGeo.rotateX(-Math.PI / 2);
    this.warningRings = new THREE.InstancedMesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: '#ff5a3c', transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false }),
      MAX_PENDING,
    );
    this.warningRings.count = 0;
    this.warningRings.frustumCulled = false;

    this.shellsMesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.32, 0),
      new THREE.MeshBasicMaterial({ color: '#ffe066', fog: false }),
      MAX_PENDING,
    );
    this.shellsMesh.count = 0;
    this.shellsMesh.frustumCulled = false;

    this.arcGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 20 }, () => new THREE.Vector3()));
    this.arcLine = new THREE.Line(
      this.arcGeo,
      new THREE.LineBasicMaterial({ color: '#7ef0e4', transparent: true, opacity: 0.85, depthWrite: false }),
    );
    this.arcLine.visible = false;
    this.arcLine.frustumCulled = false;

    this.fxGroup.add(this.warningRings, this.shellsMesh, this.arcLine);
    this.fxGroup.traverse((o) => { o.raycast = () => {}; });
    mapRoot.add(this.fxGroup);

    // Subtle armored cockpit gun-mount (attached to camera, visible only in cockpit FP modes)
    this.cockpitGroup.name = 'fp-cockpit-mount';
    const frameMat = new THREE.MeshStandardMaterial({ color: '#2b3340', roughness: 0.45, metalness: 0.7 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#cfa156', roughness: 0.35, metalness: 0.75 });
    const bGeo = new THREE.CylinderGeometry(0.022, 0.032, 0.48, 8);
    bGeo.rotateX(Math.PI / 2);
    this.barrelL = new THREE.Mesh(bGeo, frameMat);
    this.barrelL.position.set(-0.24, -0.18, -0.52);
    this.barrelR = new THREE.Mesh(bGeo, frameMat);
    this.barrelR.position.set(0.24, -0.18, -0.52);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.024, 0.08), brassMat);
    sill.position.set(0, -0.26, -0.46);
    this.cockpitGroup.add(this.barrelL, this.barrelR, sill);
    this.cockpitGroup.visible = false;
    this.cockpitGroup.traverse((o) => { o.raycast = () => {}; });
    camera.add(this.cockpitGroup);
    if (!camera.parent && scene instanceof THREE.Scene) scene.add(camera);

    // Optional DOM HUD overlay (null-safe for headless Node tests)
    if (parent && typeof document !== 'undefined') {
      const el = document.createElement('div');
      el.className = 'fp-hud hidden';
      el.dataset.testid = 'fp-hud';
      el.innerHTML = `
        <div class="fp-topbar">
          <strong class="fp-title" data-testid="fp-title">SPIRE GUNNER</strong>
          <span class="fp-timer" data-testid="fp-timer">18s</span>
          <span class="fp-stats" data-testid="fp-stats">0 hits · 0 KO</span>
          <button type="button" class="fp-btn exit" data-fp="exit" data-testid="fp-exit">Exit [Esc]</button>
        </div>
        <div class="fp-reticle" data-testid="fp-reticle"></div>
        <div class="fp-bottom">
          <div class="fp-meter">
            <div class="fp-meter-label" data-testid="fp-meter-label">HEAT</div>
            <div class="fp-meter-track">
              <div class="fp-sweet"></div>
              <div class="fp-meter-fill" data-testid="fp-meter-fill"></div>
            </div>
          </div>
          <div class="fp-actions">
            <button type="button" class="fp-btn primary" data-fp="fire" data-testid="fp-fire">Fire [Click]</button>
            <button type="button" class="fp-btn" data-fp="alt" data-testid="fp-alt">AP / Vent [R]</button>
          </div>
        </div>`;
      parent.appendChild(el);
      this.hudEl = el;
    } else {
      this.hudEl = null;
    }
  }

  get active(): boolean {
    return this.mode !== null;
  }

  bindButtons(handlers: { onFire: () => void; onAlt: () => void; onExit: () => void }): void {
    this.hudEl?.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest('[data-fp]');
      if (!btn) return;
      ev.stopPropagation();
      const act = btn.getAttribute('data-fp');
      if (act === 'fire') handlers.onFire();
      else if (act === 'alt') handlers.onAlt();
      else if (act === 'exit') handlers.onExit();
    });
  }

  setPresenting(presenting: boolean): void {
    this.presenting = presenting;
    this.syncHud();
  }

  enter(mode: FpMode, sim: Simulation, targetId: number | null = null): void {
    this.mode = mode;
    this.ordnance = null;
    this.targetId = targetId;
    this.duration = mode === 'spire' || mode === 'orbital' ? 18 : 20;
    this.timeLeft = this.duration;
    this.heat = 0;
    this.overheated = false;
    this.shellsLeft = 4;
    this.cannonLeft = 28;
    this.charge = 0;
    this.fireCd = 0;
    this.altCd = 0;
    this.pulseCd = 0;
    this.kills = 0;
    this.hits = 0;
    this.recoil = 0;
    this.hitFlash = 0;
    this.critFlash = false;
    this.camX = sim.map.w * 0.5;
    this.camZ = sim.map.h * 0.5;
    this.aimX = this.camX;
    this.aimZ = this.camZ;
    this.cockpitGroup.visible = mode !== 'orbital';
    this.syncHud();
  }

  armOrdnance(kind: OrdnanceMode | null): void {
    this.ordnance = this.ordnance === kind ? null : kind;
    this.arcLine.visible = false;
  }

  exit(): void {
    this.mode = null;
    this.targetId = null;
    this.timeLeft = 0;
    this.charge = 0;
    this.cockpitGroup.visible = false;
    this.syncHud();
  }

  /** Instant vent with sweet-spot bonus (0.45..0.80 clears all heat immediately). */
  vent(): boolean {
    if (this.mode !== 'spire') return false;
    if (this.heat >= 0.45 && this.heat <= 0.8 && !this.overheated) {
      this.heat = 0;
      return true;
    }
    this.heat = Math.max(0, this.heat - 0.35);
    if (this.heat < 0.25) this.overheated = false;
    return false;
  }

  firePrimary(sim: Simulation, x: number, z: number): boolean {
    if (!this.mode || this.fireCd > 0) return false;
    this.aimX = x;
    this.aimZ = z;

    if (this.mode === 'spire') {
      if (this.overheated) return false;
      const b = this.targetId !== null ? sim.buildingById(this.targetId) : null;
      const sx = b ? b.cx + 1 : x;
      const sz = b ? b.cz + 1 : z;
      const isCrit = sim.units.some((u) => u.alive && u.owner !== 0 && Math.hypot(u.x - x, u.z - z) < 0.85);
      const dmg = Math.round(26 * (isCrit ? 1.6 : 1));
      const res = sim.fpStrikeHit(0, { x, z, radius: 0, unitDmg: dmg, buildingDmg: 24, weapon: 'spire', sx, sz, crit: isCrit });
      this.recordHit(res.hits, res.kills, isCrit);
      this.heat = Math.min(1, this.heat + 0.14);
      if (this.heat >= 1) this.overheated = true;
      this.fireCd = 0.22;
      this.recoil = 1;
      return true;
    }

    if (this.mode === 'orbital') {
      if (this.cannonLeft <= 0) return false;
      this.cannonLeft--;
      const res = sim.fpStrikeHit(0, { x, z, radius: 1.0, unitDmg: 22, buildingDmg: 18, weapon: 'orbitalCannon', sx: this.camX, sz: this.camZ });
      this.recordHit(res.hits, res.kills, false);
      this.fireCd = 0.14;
      this.recoil = 0.5;
      return true;
    }

    if (this.mode === 'prism') {
      const u = this.targetId !== null ? sim.unitById(this.targetId) : null;
      if (!u?.alive) return false;
      const full = this.charge >= 0.5;
      const dmg = full ? 85 : 36;
      const res = sim.fpStrikeHit(0, {
        x,
        z,
        radius: 0,
        unitDmg: dmg,
        buildingDmg: dmg,
        weapon: 'prism',
        sx: u.x,
        sz: u.z,
        crit: full,
        chainRange: full ? 4.2 : 0,
        chainFrac: 0.55,
      });
      this.recordHit(res.hits, res.kills, full);
      this.charge = 0;
      this.fireCd = full ? 0.72 : 0.35;
      this.recoil = 1;
      return true;
    }

    if (this.mode === 'bastion') {
      const u = this.targetId !== null ? sim.unitById(this.targetId) : null;
      if (!u?.alive) return false;
      const res = sim.fpStrikeHit(0, {
        x: u.x,
        z: u.z,
        radius: 3.6,
        unitDmg: 62,
        buildingDmg: 110,
        weapon: 'bastion',
        sx: u.x,
        sz: u.z,
        stunSec: 1.6,
      });
      this.recordHit(res.hits, res.kills, false);
      this.fireCd = 1.05;
      this.recoil = 1;
      return true;
    }

    if (this.mode === 'skydrone') {
      const u = this.targetId !== null ? sim.unitById(this.targetId) : null;
      if (!u?.alive) return false;
      const res = sim.fpStrikeHit(0, {
        x,
        z,
        radius: 0.85,
        unitDmg: 14,
        buildingDmg: 12,
        weapon: 'skydrone',
        sx: u.x,
        sz: u.z,
      });
      this.recordHit(res.hits, res.kills, false);
      this.fireCd = 0.18;
      this.recoil = 0.55;
      return true;
    }
    return false;
  }

  fireSecondary(sim: Simulation, x: number, z: number): boolean {
    if (!this.mode) return false;
    if (this.mode === 'spire') {
      if (this.heat >= 0.45 && this.heat <= 0.8 && !this.overheated) return this.vent();
      if (this.altCd > 0 || this.overheated) return false;
      const b = this.targetId !== null ? sim.buildingById(this.targetId) : null;
      const res = sim.fpStrikeHit(0, {
        x,
        z,
        radius: 1.4,
        unitDmg: 58,
        buildingDmg: 64,
        weapon: 'spire',
        sx: b ? b.cx + 1 : x,
        sz: b ? b.cz + 1 : z,
        crit: true,
      });
      this.recordHit(res.hits, res.kills, true);
      this.heat = Math.min(1, this.heat + 0.34);
      if (this.heat >= 1) this.overheated = true;
      this.altCd = 2.2;
      this.recoil = 1;
      return true;
    }
    if (this.mode === 'orbital') {
      if (this.shellsLeft <= 0 || this.altCd > 0 || this.pending.length >= MAX_PENDING) return false;
      this.shellsLeft--;
      this.altCd = 0.85;
      this.pending.push({
        kind: 'orbitalShell',
        sx: this.camX,
        sy: 25,
        sz: this.camZ,
        tx: x,
        tz: z,
        radius: 3.2,
        unitDmg: 65,
        buildingDmg: 85,
        age: 0,
        duration: 0.85,
      });
      return true;
    }
    if (this.mode === 'skydrone') {
      if (this.pulseCd > 0 || this.targetId === null) return false;
      const res = sim.fpSkydronePulse(0, this.targetId);
      if (res.ok) this.pulseCd = 4.0;
      return res.ok;
    }
    if (this.mode === 'bastion') {
      return this.firePrimary(sim, x, z);
    }
    return false;
  }

  /** Tabletop zero-switch ordnance trigger (Laser Designator or EMP Mortar). */
  launchOrdnance(sim: Simulation, x: number, z: number): { ok: boolean; reason?: string } {
    const kind = this.ordnance;
    if (!kind) return { ok: false };
    const start = sim.beginFpAction(0, kind);
    if (!start.ok) return start;
    this.ordnance = null;
    if (kind === 'laser') {
      this.laserLock = { x, z, left: 1.2 };
      return { ok: true };
    }
    const foundry = sim.buildings.find((b) => b.alive && b.owner === 0 && b.kind === 'foundry');
    const sx = foundry ? foundry.cx + 1.5 : x;
    const sz = foundry ? foundry.cz + 1.5 : z;
    if (this.pending.length < MAX_PENDING) {
      this.pending.push({
        kind: 'mortar',
        sx,
        sy: 1.8,
        sz,
        tx: x,
        tz: z,
        radius: 3.0,
        unitDmg: 42,
        buildingDmg: 36,
        stunSec: 3.0,
        age: 0,
        duration: 0.65,
      });
    }
    return { ok: true };
  }

  private recordHit(hits: number, kills: number, crit: boolean): void {
    if (hits > 0) {
      this.hits += hits;
      this.kills += kills;
      this.hitFlash = 0.25;
      this.critFlash = crit;
    }
  }

  update(dt: number, sim: Simulation, hoverX: number, hoverZ: number): void {
    this.fireCd = Math.max(0, this.fireCd - dt);
    this.altCd = Math.max(0, this.altCd - dt);
    this.pulseCd = Math.max(0, this.pulseCd - dt);
    this.recoil = Math.max(0, this.recoil - dt * 5.5);
    this.hitFlash = Math.max(0, this.hitFlash - dt);

    // Heat cooling in Spire mode
    if (this.mode === 'spire' && this.heat > 0) {
      this.heat = Math.max(0, this.heat - dt * (this.overheated ? 0.3 : 0.22));
      if (this.overheated && this.heat <= 0.08) this.overheated = false;
    }

    // Prism charge builds gently while active
    if (this.mode === 'prism') {
      this.charge = Math.min(1, this.charge + dt * 1.45);
    }

    // Sortie countdown & alive check
    if (this.mode) {
      this.timeLeft -= dt;
      const deadTarget =
        (this.mode === 'spire' && (this.targetId === null || !sim.buildingById(this.targetId)?.alive)) ||
        ((this.mode === 'prism' || this.mode === 'bastion' || this.mode === 'skydrone') &&
          (this.targetId === null || !sim.unitById(this.targetId)?.alive));
      if (this.timeLeft <= 0 || deadTarget) {
        this.exit();
        this.onTriggerExit();
      }
    }

    // Recoil on cockpit barrels
    if (this.cockpitGroup.visible) {
      this.barrelL.position.z = -0.52 + this.recoil * 0.09;
      this.barrelR.position.z = -0.52 + this.recoil * 0.09;
    }

    // Laser lock-on countdown
    if (this.laserLock) {
      this.laserLock.left -= dt;
      if (this.laserLock.left <= 0) {
        const res = sim.fpStrikeHit(0, {
          x: this.laserLock.x,
          z: this.laserLock.z,
          radius: 2.6,
          unitDmg: 90,
          buildingDmg: 110,
          weapon: 'laser',
          sx: this.laserLock.x,
          sz: this.laserLock.z,
          crit: true,
        });
        this.recordHit(res.hits, res.kills, true);
        this.laserLock = null;
      }
    }

    // Step delayed orbital shells & mortar arcs
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i]!;
      p.age += dt;
      if (p.age >= p.duration) {
        const res = sim.fpStrikeHit(0, {
          x: p.tx,
          z: p.tz,
          radius: p.radius,
          unitDmg: p.unitDmg,
          buildingDmg: p.buildingDmg,
          weapon: p.kind,
          sx: p.sx,
          sz: p.sz,
          stunSec: p.stunSec,
          crit: p.kind === 'orbitalShell',
        });
        this.recordHit(res.hits, res.kills, p.kind === 'orbitalShell');
        this.pending.splice(i, 1);
      }
    }

    // Update warning rings & flying shells
    const pCount = this.pending.length;
    for (let i = 0; i < pCount; i++) {
      const p = this.pending[i]!;
      const t = Math.min(1, p.age / Math.max(0.01, p.duration));
      const gy = sim.sampleHeight(p.tx, p.tz);
      _pos.set(p.tx, gy + 0.08, p.tz);
      _quat.identity();
      const pulse = 0.92 + 0.08 * Math.sin(p.age * 16);
      _scale.set(p.radius * pulse, 1, p.radius * pulse);
      _mat.compose(_pos, _quat, _scale);
      this.warningRings.setMatrixAt(i, _mat);
      this.warningRings.setColorAt(i, _color.set(p.kind === 'mortar' ? '#7ef0e4' : '#ff5a3c'));

      const sx = p.sx + (p.tx - p.sx) * t;
      const sz = p.sz + (p.tz - p.sz) * t;
      const sy = p.kind === 'mortar'
        ? p.sy + (gy - p.sy) * t + Math.sin(t * Math.PI) * 7.5
        : p.sy + (gy - p.sy) * t;
      _pos.set(sx, sy, sz);
      _scale.setScalar(p.kind === 'mortar' ? 0.95 : 1.45);
      _mat.compose(_pos, _quat, _scale);
      this.shellsMesh.setMatrixAt(i, _mat);
    }
    this.warningRings.count = pCount;
    this.shellsMesh.count = pCount;
    if (pCount > 0) {
      this.warningRings.instanceMatrix.needsUpdate = true;
      if (this.warningRings.instanceColor) this.warningRings.instanceColor.needsUpdate = true;
      this.shellsMesh.instanceMatrix.needsUpdate = true;
    }

    // Parabolic mortar preview arc or live laser designator tracking beam
    if (this.laserLock) {
      const gy = sim.sampleHeight(this.laserLock.x, this.laserLock.z);
      const pts = this.arcGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < 20; i++) {
        const f = i / 19;
        pts.setXYZ(i, this.laserLock.x, gy + f * 24, this.laserLock.z);
      }
      pts.needsUpdate = true;
      (this.arcLine.material as THREE.LineBasicMaterial).color.set('#ff4757');
      this.arcLine.visible = true;
    } else if (this.ordnance === 'mortar') {
      const foundry = sim.buildings.find((b) => b.alive && b.owner === 0 && b.kind === 'foundry');
      const sx = foundry ? foundry.cx + 1.5 : hoverX;
      const sz = foundry ? foundry.cz + 1.5 : hoverZ;
      const sy = sim.sampleHeight(sx, sz) + 1.6;
      const ty = sim.sampleHeight(hoverX, hoverZ) + 0.1;
      const pts = this.arcGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < 20; i++) {
        const t = i / 19;
        pts.setXYZ(
          i,
          sx + (hoverX - sx) * t,
          sy + (ty - sy) * t + Math.sin(t * Math.PI) * 7.5,
          sz + (hoverZ - sz) * t,
        );
      }
      pts.needsUpdate = true;
      (this.arcLine.material as THREE.LineBasicMaterial).color.set('#7ef0e4');
      this.arcLine.visible = true;
    } else if (this.ordnance === 'laser') {
      const gy = sim.sampleHeight(hoverX, hoverZ);
      const pts = this.arcGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < 20; i++) {
        pts.setXYZ(i, hoverX, gy + (i / 19) * 20, hoverZ);
      }
      pts.needsUpdate = true;
      (this.arcLine.material as THREE.LineBasicMaterial).color.set('#9ef5ff');
      this.arcLine.visible = true;
    } else {
      this.arcLine.visible = false;
    }

    this.syncHud();
  }

  /** Computes world camera eye + look-at target inside map-local space for the active FP mode. */
  cameraTarget(sim: Simulation): { eye: THREE.Vector3; look: THREE.Vector3 } | null {
    if (!this.mode) return null;
    if (this.mode === 'spire') {
      const b = this.targetId !== null ? sim.buildingById(this.targetId) : null;
      if (!b) return null;
      const ex = b.cx + 1;
      const ez = b.cz + 1;
      const ey = sim.sampleHeight(ex, ez) + 2.45;
      return {
        eye: new THREE.Vector3(ex, ey, ez),
        look: new THREE.Vector3(this.aimX, sim.sampleHeight(this.aimX, this.aimZ) + 0.5, this.aimZ),
      };
    }
    if (this.mode === 'orbital') {
      return {
        eye: new THREE.Vector3(this.camX, 26, this.camZ + 4.5),
        look: new THREE.Vector3(this.camX, sim.sampleHeight(this.camX, this.camZ), this.camZ),
      };
    }
    const u = this.targetId !== null ? sim.unitById(this.targetId) : null;
    if (!u) return null;
    const gy = sim.sampleHeight(u.x, u.z);
    const alt = this.mode === 'skydrone' ? (UNIT_STATS.skydrone.flyAltitude ?? 2.15) + 0.55 : this.mode === 'bastion' ? 1.45 : 1.3;
    return {
      eye: new THREE.Vector3(u.x, gy + alt, u.z),
      look: new THREE.Vector3(this.aimX, sim.sampleHeight(this.aimX, this.aimZ) + 0.55, this.aimZ),
    };
  }

  private syncHud(): void {
    const show = this.active && !this.presenting;
    if (typeof document !== 'undefined') {
      document.getElementById('hud')?.classList.toggle('fp-active', show);
    }
    if (!this.hudEl) return;
    this.hudEl.classList.toggle('hidden', !show);
    if (!show) return;
    const titles: Record<FpMode, string> = {
      spire: 'SPIRE GUNNER',
      orbital: 'ORBITAL BATTERY',
      prism: 'RAILGUN SNIPER',
      bastion: 'SIEGE MECH',
      skydrone: 'SKY RELAY PILOT',
    };
    const titleEl = this.hudEl.querySelector('[data-testid="fp-title"]');
    const timerEl = this.hudEl.querySelector('[data-testid="fp-timer"]');
    const statsEl = this.hudEl.querySelector('[data-testid="fp-stats"]');
    const labelEl = this.hudEl.querySelector('[data-testid="fp-meter-label"]');
    const fillEl = this.hudEl.querySelector<HTMLElement>('[data-testid="fp-meter-fill"]');
    const retEl = this.hudEl.querySelector<HTMLElement>('[data-testid="fp-reticle"]');
    const altBtn = this.hudEl.querySelector('[data-testid="fp-alt"]');
    if (titleEl && this.mode) titleEl.textContent = titles[this.mode];
    if (timerEl) timerEl.textContent = `${Math.max(0, Math.ceil(this.timeLeft))}s`;
    if (statsEl) statsEl.textContent = `${this.hits} hits · ${this.kills} KO`;
    if (fillEl && labelEl) {
      if (this.mode === 'spire') {
        labelEl.textContent = this.overheated ? 'OVERHEATED' : 'HEAT';
        fillEl.style.width = `${Math.round(this.heat * 100)}%`;
        fillEl.classList.toggle('hot', this.overheated || this.heat > 0.78);
      } else if (this.mode === 'orbital') {
        labelEl.textContent = `SHELLS ${this.shellsLeft}/4 · CANNON ${this.cannonLeft}`;
        fillEl.style.width = `${Math.round((this.cannonLeft / 28) * 100)}%`;
        fillEl.classList.toggle('hot', this.cannonLeft <= 6);
      } else if (this.mode === 'prism') {
        labelEl.textContent = this.charge >= 0.5 ? 'RAIL CHARGED' : 'CHARGING';
        fillEl.style.width = `${Math.round(this.charge * 100)}%`;
        fillEl.classList.remove('hot');
      } else if (this.mode === 'skydrone') {
        labelEl.textContent = this.pulseCd > 0 ? `PULSE ${Math.ceil(this.pulseCd)}s` : 'OVERBOOST READY';
        fillEl.style.width = `${Math.round(Math.max(0, 1 - this.pulseCd / 4) * 100)}%`;
        fillEl.classList.remove('hot');
      } else {
        labelEl.textContent = this.fireCd > 0 ? 'HYDRAULICS' : 'SLAM READY';
        fillEl.style.width = `${Math.round(Math.max(0, 1 - this.fireCd / 1.05) * 100)}%`;
        fillEl.classList.remove('hot');
      }
    }
    if (altBtn) {
      altBtn.textContent =
        this.mode === 'spire'
          ? 'AP / Vent [R]'
          : this.mode === 'orbital'
            ? `Shell (${this.shellsLeft}) [Right]`
            : this.mode === 'skydrone'
              ? 'Overboost [Right]'
              : 'Slam [Right]';
    }
    if (retEl) {
      retEl.classList.toggle('hit', this.hitFlash > 0);
      retEl.classList.toggle('crit', this.hitFlash > 0 && this.critFlash);
    }
  }

  publicState(): FpPublicState {
    return {
      active: this.active,
      mode: this.mode,
      ordnance: this.ordnance,
      targetId: this.targetId,
      timeLeft: Number(this.timeLeft.toFixed(2)),
      heat: Number(this.heat.toFixed(2)),
      overheated: this.overheated,
      shellsLeft: this.shellsLeft,
      cannonLeft: this.cannonLeft,
      charge: Number(this.charge.toFixed(2)),
      pendingImpacts: this.pending.length,
      kills: this.kills,
      hits: this.hits,
    };
  }
}
