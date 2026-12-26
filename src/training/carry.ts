import * as THREE from 'three';
import type { DrillMode, SceneMeta } from './catalog.ts';
import type { FieldAudioCue } from './field-catalog.ts';
import { PLACE_POINTS } from './boosts.ts';
import { disposeTree } from './props.ts';

export type DrillEvent =
  | { kind: 'score'; points: number; streak: boolean; mode: DrillMode; fieldCue?: FieldAudioCue }
  | { kind: 'quenchReady' }
  | { kind: 'miss' };

interface FloatingFx {
  mesh: THREE.Object3D;
  life: number;
  maxLife: number;
  vy: number;
  grow: number;
  baseScale: number;
  material: THREE.Material;
  texture?: THREE.Texture;
}

const GRAB_RADIUS = 0.16;
const PLACE_RADIUS = 0.17;
const KILN_SECONDS = 0.55;
const QUENCH_SECONDS = 0.45;
const STRIKE_COOLDOWN = 0.28;

// Ergonomic workbench coordinates (bench surface sits at y = 1.18)
const KILN_HOME = new THREE.Vector3(-0.40, 1.32, -0.48);
const KILN_MOLD = new THREE.Vector3(0.0, 1.31, -0.54);
const KILN_RACK = new THREE.Vector3(0.40, 1.32, -0.48);

const QUENCH_HOME = new THREE.Vector3(-0.38, 1.30, -0.48);
const QUENCH_TROUGH = new THREE.Vector3(0.0, 1.24, -0.50);
const QUENCH_RAIL = new THREE.Vector3(0.38, 1.48, -0.52);

const HAMMER_HOME = new THREE.Vector3(-0.38, 1.24, -0.44);
const ANVIL_BASE = new THREE.Vector3(0.08, 1.18, -0.52);
const ANVIL_PLATE_L = new THREE.Vector3(-0.04, 1.345, -0.52);
const ANVIL_PLATE_R = new THREE.Vector3(0.20, 1.345, -0.52);

const SORT_HOME = new THREE.Vector3(0.0, 1.215, -0.40);
const SORT_LEFT = new THREE.Vector3(-0.40, 1.24, -0.56);
const SORT_RIGHT = new THREE.Vector3(0.40, 1.24, -0.56);

const PUMP_FULCRUM = new THREE.Vector3(0.14, 1.41, -0.62);
const PUMP_HIGH = new THREE.Vector3(0.14, 1.56, -0.46);
const PUMP_LOW = new THREE.Vector3(0.14, 1.27, -0.46);
const PUMP_REST = new THREE.Vector3(0.14, 1.415, -0.46);

const SPIRE_CRYSTAL_TARGET = new THREE.Vector3(0, 1.62, -1.22);
const SPIRE_HOME = new THREE.Vector3(-0.40, 1.27, -0.46);
const SPIRE_ARC: readonly THREE.Vector3[] = [
  new THREE.Vector3(-0.10, 1.26, -0.54),
  new THREE.Vector3(0.14, 1.32, -0.64),
  new THREE.Vector3(0.38, 1.26, -0.54),
];

export interface HandSample {
  id: string;
  hand: 'left' | 'right' | 'none';
  position: THREE.Vector3;
  grabDown: boolean;
  grabHeld: boolean;
  releaseDown: boolean;
}

export interface PropView {
  id: string;
  role: 'grabbable' | 'socket';
  x: number;
  y: number;
  z: number;
  held: boolean;
  filled: boolean;
  primary: boolean;
}

export interface DemoAnchors {
  from: THREE.Vector3;
  to: THREE.Vector3;
  mid?: THREE.Vector3;
  toAlt?: THREE.Vector3;
  fromAlt?: THREE.Vector3;
  parts?: { prop: string; from: THREE.Vector3; to: THREE.Vector3 }[];
}

interface Piece {
  id: string;
  kind: string;
  object: THREE.Object3D;
  home: THREE.Vector3;
  holder: string | null;
  primary: boolean;
  locked: boolean;
}

interface Slot {
  id: string;
  kind: string;
  object: THREE.Object3D;
  basePos: THREE.Vector3;
  primary: boolean;
  active: boolean;
  stage: 'process' | 'rack' | 'normal';
  flash: number;
  missFlash: number;
  beam?: THREE.Mesh;
}

/**
 * Tactile VR & desktop drill controller supporting all 8 building-specific mechanics:
 * - `kiln` (`foundry-cylinder`): gather molten glass -> inflate inside revolving mold -> rack
 * - `quench` (`foundry-quench`): dip hot ingot -> cool cyan in trough -> lift onto cooling rail
 * - `assemble` (`armory-assemble`): 3-part lance build on jig with ghosted silhouettes
 * - `strike` (`armory-hammer`): grip hammer & strike alternating hot plates on horned anvil
 * - `sort` (`waystation-sort`): route Shard (cyan) & Flux (magenta) crates into matching hoppers
 * - `pump` (`waystation-valve`): pivot brass manifold lever between high/low stops, filling tank
 * - `align` (`spire-align`): seat prism mirrors to lock cyan laser beams into Spire crystal
 * - `sequence` (`spire-charge`): load glowing condenser cells across curved conduit cradles
 */
export class CarryScene {
  readonly root = new THREE.Group();
  instruction: string;
  score = 0;

  private readonly pieces: Piece[] = [];
  private readonly slots: Slot[] = [];
  private readonly fx: FloatingFx[] = [];
  private readonly events: DrillEvent[] = [];
  private readonly meta: SceneMeta;
  private readonly make: (id: string) => THREE.Group;

  private escalated = false;
  private activeSlotIdx = 0;
  private lastScoreAt = -10;
  private lastScoreHand: 'left' | 'right' | 'none' = 'none';
  private strikeCd = 0;
  private processT = 0;
  private processReady = false;
  private sortStep = 0;
  private assembleStep = 0;
  private assembleResetT = 0;
  private pumpLevel = 0.16;
  private alignCount = 0;
  private alignResetT = 0;

  // Dynamic visual sub-objects
  private moldSpinner: THREE.Object3D | null = null;
  private leverArm: THREE.Mesh | null = null;
  private fluxLiquid: THREE.Mesh | null = null;
  private readonly assembledLances: THREE.Object3D[] = [];
  private readonly ghostSilhouettes: THREE.Object3D[] = [];
  private readonly conduitBars: THREE.Mesh[] = [];
  private readonly local = new THREE.Vector3();
  private readonly world = new THREE.Vector3();

  constructor(meta: SceneMeta, make: (id: string) => THREE.Group) {
    this.meta = meta;
    this.make = make;
    this.instruction = meta.instruction;
    this.root.name = meta.id;
    this.build();
  }

  private build(): void {
    const { meta } = this;

    if (meta.mode === 'kiln') {
      this.pieces.push(this.makePiece(meta.propId, 'primary', KILN_HOME, true));
      const moldSlot = this.makeSlot(meta.socketId, 'primary', KILN_MOLD, true, true, 'process');
      moldSlot.object.traverse((obj) => {
        if (obj.userData.spinner) this.moldSpinner = obj;
      });
      this.slots.push(moldSlot);
      this.slots.push(this.makeSlot(meta.rackProp ?? 'anneal-rack', 'primary', KILN_RACK, false, false, 'rack'));
      return;
    }

    if (meta.mode === 'quench') {
      this.pieces.push(this.makePiece(meta.propId, 'primary', QUENCH_HOME, true));
      this.slots.push(this.makeSlot(meta.socketId, 'primary', QUENCH_TROUGH, true, true, 'process'));
      this.slots.push(this.makeSlot(meta.rackProp ?? 'cooling-rail', 'primary', QUENCH_RAIL, false, false, 'rack'));
      return;
    }

    if (meta.mode === 'assemble') {
      // Static central lance jig cradle
      const jig = this.make(meta.socketId);
      jig.position.set(0.02, 1.25, -0.52);
      jig.userData.scenery = true;
      this.root.add(jig);

      const parts = meta.parts ?? [];
      parts.forEach((p, idx) => {
        const home = new THREE.Vector3(...p.home);
        const slotPos = new THREE.Vector3(...p.slot);
        const piece = this.makePiece(p.prop, `part-${idx}`, home, idx === 0);
        this.pieces.push(piece);

        // Translucent ghost silhouette on the jig showing exact part orientation
        const ghost = this.make(p.prop);
        ghost.position.copy(slotPos);
        ghost.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh) return;
          m.material = new THREE.MeshBasicMaterial({
            color: idx === 0 ? '#7ef0e4' : '#6c7a8c',
            transparent: true,
            opacity: idx === 0 ? 0.38 : 0.16,
            wireframe: true,
          });
        });
        this.root.add(ghost);
        this.ghostSilhouettes.push(ghost);

        const slotObj = new THREE.Group();
        slotObj.position.copy(slotPos);
        this.root.add(slotObj);
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(0.068, 0.006, 6, 20),
          new THREE.MeshBasicMaterial({ color: '#7ef0e4' }),
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = -0.065;
        ring.name = 'slot-ring';
        slotObj.add(ring);

        this.slots.push({
          id: `${meta.socketId}-${idx}`,
          kind: `part-${idx}`,
          object: slotObj,
          basePos: slotPos.clone(),
          primary: idx === 0,
          active: idx === 0,
          stage: 'normal',
          flash: 0,
          missFlash: 0,
        });
      });
      return;
    }

    if (meta.mode === 'strike') {
      if (meta.rackProp) {
        const anvil = this.make(meta.rackProp);
        anvil.position.copy(ANVIL_BASE);
        anvil.userData.scenery = true;
        this.root.add(anvil);
      }
      this.pieces.push(this.makePiece(meta.propId, 'primary', HAMMER_HOME, true));
      this.slots.push(this.makeSlot(meta.socketId, 'primary', ANVIL_PLATE_L, true, true));
      this.slots.push(this.makeSlot(meta.socketId, 'primary', ANVIL_PLATE_R, false, false));
      return;
    }

    if (meta.mode === 'sort') {
      // Conveyor roller pad under spawn crate
      const roller = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.03, 0.24),
        new THREE.MeshStandardMaterial({ color: '#39414a', roughness: 0.45, metalness: 0.72 }),
      );
      roller.position.set(SORT_HOME.x, 1.195, SORT_HOME.z);
      this.root.add(roller);
      for (const rz of [-0.08, -0.025, 0.025, 0.08]) {
        const bar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.012, 0.012, 0.26, 8),
          new THREE.MeshStandardMaterial({ color: '#c89c52', roughness: 0.3, metalness: 0.85 }),
        );
        bar.rotation.z = Math.PI / 2;
        bar.position.set(SORT_HOME.x, 1.212, SORT_HOME.z + rz);
        this.root.add(bar);
      }

      const shardPiece = this.makePiece(meta.propId, 'primary', SORT_HOME, true);
      const fluxPiece = this.makePiece(meta.extraPropId ?? meta.propId, 'flux', SORT_HOME, false);
      fluxPiece.object.visible = false;
      this.pieces.push(shardPiece, fluxPiece);

      const leftBin = this.makeSlot(meta.socketId, 'primary', SORT_LEFT, true, true);
      const rightBin = this.makeSlot(meta.extraSocketId ?? meta.socketId, 'flux', SORT_RIGHT, false, true);
      this.tintSortBin(leftBin.object, '#7ef0e4', 'CRYSTAL');
      this.tintSortBin(rightBin.object, '#ff7ad9', 'FUEL');
      this.slots.push(leftBin, rightBin);
      return;
    }

    if (meta.mode === 'pump') {
      // Brass manifold fulcrum bracket
      const housing = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.34, 0.14),
        new THREE.MeshStandardMaterial({ color: '#343844', roughness: 0.45, metalness: 0.78 }),
      );
      housing.position.set(PUMP_FULCRUM.x, PUMP_FULCRUM.y, PUMP_FULCRUM.z - 0.04);
      this.root.add(housing);
      const pivotCap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.042, 0.042, 0.18, 12),
        new THREE.MeshStandardMaterial({ color: '#c89c52', roughness: 0.28, metalness: 0.85 }),
      );
      pivotCap.rotation.z = Math.PI / 2;
      pivotCap.position.copy(PUMP_FULCRUM);
      this.root.add(pivotCap);

      // Pivoting brass lever arm connecting fulcrum to handle
      this.leverArm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.015, 0.018, 1, 10),
        new THREE.MeshStandardMaterial({ color: '#c89c52', roughness: 0.28, metalness: 0.85 }),
      );
      this.root.add(this.leverArm);

      // Live glass Flux Pressure Column beside the manifold
      const colX = -0.22;
      const colZ = -0.56;
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.095, 0.11, 0.05, 16),
        new THREE.MeshStandardMaterial({ color: '#343844', roughness: 0.4, metalness: 0.8 }),
      );
      base.position.set(colX, 1.205, colZ);
      this.root.add(base);
      const shell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.072, 0.072, 0.44, 18),
        new THREE.MeshStandardMaterial({
          color: '#e6c8e0',
          transparent: true,
          opacity: 0.24,
          roughness: 0.12,
          metalness: 0.1,
          depthWrite: false,
        }),
      );
      shell.position.set(colX, 1.445, colZ);
      this.root.add(shell);
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.088, 0.088, 0.04, 16),
        new THREE.MeshStandardMaterial({ color: '#c89c52', roughness: 0.28, metalness: 0.85 }),
      );
      cap.position.set(colX, 1.675, colZ);
      this.root.add(cap);
      this.fluxLiquid = new THREE.Mesh(
        new THREE.CylinderGeometry(0.058, 0.058, 0.4, 16),
        new THREE.MeshStandardMaterial({
          color: '#ff96e0',
          emissive: '#e63bb8',
          emissiveIntensity: 0.9,
          roughness: 0.16,
          transparent: true,
          opacity: 0.92,
        }),
      );
      this.fluxLiquid.position.set(colX, 1.29, colZ);
      this.root.add(this.fluxLiquid);
      this.syncFluxLiquid();

      const handle = this.makePiece(meta.propId, 'primary', PUMP_REST, true);
      this.pieces.push(handle);
      this.slots.push(this.makeSlot(meta.socketId, 'primary', PUMP_LOW, true, true));
      this.slots.push(this.makeSlot(meta.socketId, 'primary', PUMP_HIGH, false, false));
      this.syncPumpVisuals(PUMP_REST);
      return;
    }

    if (meta.mode === 'align') {
      this.pieces.push(this.makePiece(meta.propId, 'primary', SPIRE_HOME, true));
      SPIRE_ARC.forEach((pos, idx) => {
        const slot = this.makeSlot(meta.socketId, 'primary', pos, idx === 0, idx === 0);
        // Pre-build laser beam from this lens cradle to the central Spire crystal
        const start = pos.clone().add(new THREE.Vector3(0, 0.05, 0));
        const beam = makeBeam(start, SPIRE_CRYSTAL_TARGET, '#5ceeff', 0.011);
        beam.visible = false;
        this.root.add(beam);
        slot.beam = beam;
        this.slots.push(slot);
      });
      return;
    }

    // `sequence` (`spire-charge`): load condenser cells across 3 curved conduit cradles
    this.pieces.push(this.makePiece(meta.propId, 'primary', SPIRE_HOME, true));
    SPIRE_ARC.forEach((pos, idx) => {
      const slot = this.makeSlot(meta.socketId, 'primary', pos, idx === 0, idx === 0);
      const barStart = pos.clone().add(new THREE.Vector3(0, -0.02, -0.04));
      const barEnd = new THREE.Vector3(SPIRE_CRYSTAL_TARGET.x, 1.24, SPIRE_CRYSTAL_TARGET.z + 0.14);
      const bar = makeBeam(barStart, barEnd, '#7ef0e4', 0.014);
      bar.material = new THREE.MeshBasicMaterial({ color: '#264454', transparent: true, opacity: 0.45 });
      this.root.add(bar);
      this.conduitBars.push(bar);
      this.slots.push(slot);
    });
  }

  /** Local-space anchors for the animated ghost demonstration. */
  demoAnchors(): DemoAnchors {
    const { meta } = this;
    if (meta.mode === 'kiln') {
      return { from: KILN_HOME.clone(), mid: KILN_MOLD.clone(), to: KILN_RACK.clone() };
    }
    if (meta.mode === 'quench') {
      return { from: QUENCH_HOME.clone(), mid: QUENCH_TROUGH.clone(), to: QUENCH_RAIL.clone() };
    }
    if (meta.mode === 'assemble') {
      const parts = (meta.parts ?? []).map((p) => ({
        prop: p.prop,
        from: new THREE.Vector3(...p.home),
        to: new THREE.Vector3(...p.slot),
      }));
      return {
        from: parts[0]?.from.clone() ?? KILN_HOME.clone(),
        to: parts[0]?.to.clone() ?? KILN_MOLD.clone(),
        parts,
      };
    }
    if (meta.mode === 'sort') {
      return { from: SORT_HOME.clone(), to: SORT_LEFT.clone(), toAlt: SORT_RIGHT.clone() };
    }
    if (meta.mode === 'pump') {
      return { from: PUMP_REST.clone(), to: PUMP_HIGH.clone(), toAlt: PUMP_LOW.clone() };
    }
    if (meta.mode === 'strike') {
      return { from: HAMMER_HOME.clone(), to: ANVIL_PLATE_L.clone(), toAlt: ANVIL_PLATE_R.clone() };
    }
    if (meta.mode === 'align') {
      return { from: SPIRE_HOME.clone(), to: SPIRE_ARC[1].clone(), toAlt: SPIRE_CRYSTAL_TARGET.clone() };
    }
    return {
      from: SPIRE_HOME.clone(),
      to: SPIRE_ARC[0].clone(),
      toAlt: SPIRE_ARC[1].clone(),
    };
  }

  drainEvents(): DrillEvent[] {
    if (this.events.length === 0) return [];
    return this.events.splice(0, this.events.length);
  }

  update(dt: number, hands: readonly HandSample[], elapsed: number, duration: number): void {
    if (this.strikeCd > 0) this.strikeCd = Math.max(0, this.strikeCd - dt);
    if (!this.escalated && duration > 0 && elapsed >= duration * 0.5) {
      this.escalated = true;
      this.instruction = this.meta.escalation;
    }

    // Handle post-completion reset delays for assemble / align
    if (this.assembleResetT > 0) {
      this.assembleResetT -= dt;
      for (const p of this.pieces) {
        if (p.locked) p.object.position.y += dt * 0.22;
      }
      if (this.assembleResetT <= 0) this.resetAssembly();
    }
    if (this.alignResetT > 0) {
      this.alignResetT -= dt;
      if (this.alignResetT <= 0) this.resetAlign();
    }

    for (const slot of this.slots) {
      slot.flash = Math.max(0, slot.flash - dt);
      slot.missFlash = Math.max(0, slot.missFlash - dt);
    }

    for (const hand of hands) {
      if (hand.grabDown) this.tryGrab(hand.id, hand.position);
    }

    for (const piece of this.pieces) {
      if (!piece.object.visible || piece.locked) continue;
      if (piece.holder === null) {
        piece.object.position.copy(piece.home);
        if (this.meta.mode === 'pump') {
          this.syncPumpVisuals(piece.object.position);
        }
        continue;
      }
      const hand = hands.find((item) => item.id === piece.holder);
      if (hand?.grabHeld) {
        this.root.worldToLocal(this.local.copy(hand.position));
        if (this.meta.mode === 'pump') {
          this.local.x = PUMP_FULCRUM.x;
          this.local.z = PUMP_HIGH.z;
          this.local.y = THREE.MathUtils.clamp(this.local.y, PUMP_LOW.y - 0.03, PUMP_HIGH.y + 0.03);
          piece.object.position.copy(this.local);
          this.syncPumpVisuals(piece.object.position);
          this.checkPumpStroke(piece, elapsed);
        } else {
          // Gentle magnetic snap preview toward active matching socket
          for (const slot of this.slots) {
            if (!slot.object.visible || !slot.active || slot.kind !== piece.kind) continue;
            if (this.local.distanceTo(slot.basePos) < PLACE_RADIUS * 1.35) {
              this.local.lerp(slot.basePos, 0.42);
              break;
            }
          }
          piece.object.position.copy(this.local);

          if (this.meta.mode === 'strike') {
            this.checkStrikeHit(piece, elapsed);
          } else if (this.meta.mode === 'kiln') {
            this.stepKiln(piece, dt, elapsed);
          } else if (this.meta.mode === 'quench') {
            this.stepQuench(piece, dt, elapsed);
          }
        }
      }
      if (!hand || !hand.grabHeld) {
        if (hand?.releaseDown) this.release(piece, hand.position, elapsed, hand.hand);
        else {
          piece.holder = null;
          if (this.meta.mode === 'kiln' || this.meta.mode === 'quench') {
            if (!this.processReady) this.processT = 0;
          }
        }
      }
    }

    // Gentle decay on flux column between pump strokes
    if (this.meta.mode === 'pump' && this.fluxLiquid) {
      this.pumpLevel = Math.max(0.22, this.pumpLevel - dt * 0.02);
      this.syncFluxLiquid();
    }

    // Subtle spin on idle mold
    if (this.moldSpinner) {
      this.moldSpinner.rotation.y += dt * (this.processT > 0 ? 5.2 : 0.7);
    }

    this.stepFx(dt);
    this.paintSlots();
  }

  snapshot(): PropView[] {
    const views: PropView[] = [];
    for (const piece of this.pieces) {
      if (!piece.object.visible || piece.locked) continue;
      piece.object.getWorldPosition(this.world);
      views.push({
        id: piece.id,
        role: 'grabbable',
        x: this.world.x,
        y: this.world.y,
        z: this.world.z,
        held: piece.holder !== null,
        filled: false,
        primary: piece.primary,
      });
    }
    for (const slot of this.slots) {
      if (!slot.object.visible) continue;
      slot.object.getWorldPosition(this.world);
      const isPrimary =
        this.meta.mode === 'sort'
          ? this.pieces.some((p) => p.object.visible && !p.locked && p.kind === slot.kind)
          : slot.active;
      views.push({
        id: slot.id,
        role: 'socket',
        x: this.world.x,
        y: this.world.y,
        z: this.world.z,
        held: false,
        filled: slot.flash > 0,
        primary: isPrimary,
      });
    }
    return views;
  }

  dispose(): void {
    for (const item of this.fx) {
      this.root.remove(item.mesh);
      item.texture?.dispose();
      item.material.dispose();
      if ((item.mesh as THREE.Mesh).isMesh) {
        (item.mesh as THREE.Mesh).geometry?.dispose();
      }
    }
    this.fx.length = 0;
    this.events.length = 0;
    this.assembledLances.length = 0;
    this.ghostSilhouettes.length = 0;
    this.conduitBars.length = 0;
    disposeTree(this.root);
    this.pieces.length = 0;
    this.slots.length = 0;
  }

  /* ─── Mode handlers ───────────────────────────────────────────── */

  private stepKiln(piece: Piece, dt: number, elapsed: number): void {
    const mold = this.slots[0];
    const rack = this.slots[1];
    if (!mold || !rack) return;

    if (!this.processReady) {
      const dist = piece.object.position.distanceTo(mold.basePos);
      if (dist <= PLACE_RADIUS * 1.15) {
        this.processT = Math.min(KILN_SECONDS, this.processT + dt);
        const frac = this.processT / KILN_SECONDS;
        this.morphGather(piece.object, frac);
        if (this.processT >= KILN_SECONDS) {
          this.processReady = true;
          this.events.push({ kind: 'quenchReady' });
          this.spawnSteam(mold.basePos, '#ffd080');
          this.spawnPopup(mold.basePos, 'BLOWN! RACK IT!', '#7ef0e4');
          // Flip active primary socket from mold -> anneal rack!
          mold.active = false;
          mold.primary = false;
          rack.active = true;
          rack.primary = true;
        }
      }
    } else if (piece.object.position.distanceTo(rack.basePos) <= PLACE_RADIUS * 1.2) {
      this.completeKilnCycle(piece, rack, elapsed);
    }
  }

  private completeKilnCycle(piece: Piece, rack: Slot, elapsed: number): void {
    this.award(rack, elapsed, PLACE_POINTS + 5);
    this.spawnSteam(rack.basePos, '#7ef0e4');
    this.processT = 0;
    this.processReady = false;
    this.morphGather(piece.object, 0);
    piece.holder = null;
    piece.object.position.copy(piece.home);
    this.slots[0].active = true;
    this.slots[0].primary = true;
    rack.active = false;
    rack.primary = false;
  }

  private stepQuench(piece: Piece, dt: number, elapsed: number): void {
    const trough = this.slots[0];
    const rail = this.slots[1];
    if (!trough || !rail) return;

    if (!this.processReady) {
      const dist = piece.object.position.distanceTo(trough.basePos);
      if (dist <= PLACE_RADIUS * 1.2) {
        this.processT = Math.min(QUENCH_SECONDS, this.processT + dt);
        const frac = this.processT / QUENCH_SECONDS;
        this.tintGlowMeshes(piece.object, frac);
        if (this.processT >= QUENCH_SECONDS) {
          this.processReady = true;
          this.events.push({ kind: 'quenchReady' });
          this.spawnSteam(trough.basePos, '#b8f9f3');
          this.spawnPopup(trough.basePos, 'COOL! LIFT TO RAIL!', '#7ef0e4');
          trough.active = false;
          trough.primary = false;
          rail.active = true;
          rail.primary = true;
        }
      }
    } else if (piece.object.position.distanceTo(rail.basePos) <= PLACE_RADIUS * 1.25) {
      this.completeQuenchCycle(piece, rail, elapsed);
    }
  }

  private completeQuenchCycle(piece: Piece, rail: Slot, elapsed: number): void {
    this.award(rail, elapsed, PLACE_POINTS + 5);
    this.spawnSteam(this.slots[0].basePos, '#b8f9f3');
    this.processT = 0;
    this.processReady = false;
    this.tintGlowMeshes(piece.object, 0);
    piece.holder = null;
    piece.object.position.copy(piece.home);
    this.slots[0].active = true;
    this.slots[0].primary = true;
    rail.active = false;
    rail.primary = false;
  }

  private checkStrikeHit(piece: Piece, elapsed: number): void {
    if (this.strikeCd > 0) return;
    const target = this.slots.find((s) => s.object.visible && s.active);
    if (!target) return;
    if (piece.object.position.distanceTo(target.basePos) <= PLACE_RADIUS * 1.15) {
      this.strikeCd = STRIKE_COOLDOWN;
      this.award(target, elapsed, PLACE_POINTS);
      this.spawnSteam(target.basePos, '#ffc066');
      // Flatten & briefly dim struck plate
      const hotPlate = target.object.getObjectByName('hot-plate') as THREE.Mesh | undefined;
      if (hotPlate) hotPlate.scale.y = 0.7;
      this.advanceActiveSlot();
    }
  }

  private checkPumpStroke(piece: Piece, elapsed: number): void {
    if (this.strikeCd > 0) return;
    const target = this.slots.find((s) => s.object.visible && s.active);
    if (!target) return;
    if (piece.object.position.distanceTo(target.basePos) <= 0.14) {
      this.strikeCd = 0.24;
      this.pumpLevel = Math.min(1, this.pumpLevel + 0.18);
      this.award(target, elapsed, PLACE_POINTS);
      this.spawnSteam(target.basePos, '#ff9adf');
      this.advanceActiveSlot();
    }
  }

  private syncPumpVisuals(handlePos: THREE.Vector3): void {
    if (!this.leverArm) return;
    const dir = new THREE.Vector3().subVectors(handlePos, PUMP_FULCRUM);
    const len = Math.max(0.05, dir.length());
    this.leverArm.position.copy(PUMP_FULCRUM).addScaledVector(dir, 0.5);
    this.leverArm.scale.set(1, len, 1);
    this.leverArm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  }

  private syncFluxLiquid(): void {
    if (!this.fluxLiquid) return;
    const h = 0.06 + this.pumpLevel * 0.36;
    this.fluxLiquid.scale.y = h / 0.4;
    this.fluxLiquid.position.set(-0.22, 1.23 + h / 2, -0.56);
  }

  private advanceActiveSlot(): void {
    if (this.slots.length <= 1) return;
    this.activeSlotIdx = (this.activeSlotIdx + 1) % this.slots.length;
    this.slots.forEach((slot, i) => {
      slot.active = i === this.activeSlotIdx;
      slot.primary = slot.active;
      const hotPlate = slot.object.getObjectByName('hot-plate') as THREE.Mesh | undefined;
      if (hotPlate && slot.active) hotPlate.scale.y = 1;
    });
  }

  private morphGather(pieceObj: THREE.Object3D, frac: number): void {
    const blob = pieceObj.getObjectByName('glow-blob') as THREE.Mesh | undefined;
    const core = pieceObj.getObjectByName('glow-core') as THREE.Mesh | undefined;
    if (blob) {
      // Stretch spherical gather into an elongated glowing glass cylinder!
      blob.scale.set(1 - frac * 0.15, 1 + frac * 1.45, 1 - frac * 0.15);
      const mat = blob.material as THREE.MeshStandardMaterial;
      if (mat.color && mat.emissive) {
        const hot = new THREE.Color('#ff8c28');
        const cool = new THREE.Color('#64f2e8');
        mat.color.lerpColors(new THREE.Color('#ffba52'), new THREE.Color('#c8fffb'), frac);
        mat.emissive.lerpColors(hot, cool, frac);
      }
    }
    if (core) {
      core.scale.set(0.85, 1 + frac * 1.35, 0.85);
    }
  }

  private tintGlowMeshes(pieceObj: THREE.Object3D, frac: number): void {
    pieceObj.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || !m.userData.glowBlob) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat.color && mat.emissive) {
        mat.color.lerpColors(new THREE.Color('#ffba52'), new THREE.Color('#b8f9ff'), frac);
        mat.emissive.lerpColors(new THREE.Color('#ff7018'), new THREE.Color('#2ad8f0'), frac);
      }
    });
  }

  private resetAssembly(): void {
    this.assembleStep = 0;
    this.pieces.forEach((p, idx) => {
      p.locked = false;
      p.holder = null;
      p.primary = idx === 0;
      p.object.visible = true;
      p.object.position.copy(p.home);
    });
    this.slots.forEach((s, idx) => {
      s.active = idx === 0;
      s.primary = idx === 0;
    });
    this.ghostSilhouettes.forEach((g, idx) => {
      g.visible = true;
      g.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (!m.isMesh) return;
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.color.set(idx === 0 ? '#7ef0e4' : '#6c7a8c');
        mat.opacity = idx === 0 ? 0.38 : 0.16;
      });
    });
  }

  private resetAlign(): void {
    this.alignCount = 0;
    this.activeSlotIdx = 0;
    this.slots.forEach((s, idx) => {
      s.active = idx === 0;
      s.primary = idx === 0;
      if (s.beam) s.beam.visible = false;
    });
  }

  private tintSortBin(obj: THREE.Object3D, color: string, label: string): void {
    const pad = obj.getObjectByName('bin-tint') as THREE.Mesh | undefined;
    if (pad) (pad.material as THREE.MeshBasicMaterial).color.set(color);
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#181c22';
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 248, 56);
    ctx.fillStyle = color;
    ctx.font = '800 32px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 128, 34);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.19, 0.048),
      new THREE.MeshBasicMaterial({ map: tex }),
    );
    plate.position.set(0, 0.22, -0.05);
    obj.add(plate);
  }

  /* ─── Grab / Release ──────────────────────────────────────────── */

  private tryGrab(handId: string, position: THREE.Vector3): void {
    if (this.pieces.some((piece) => piece.holder === handId)) return;
    let best: Piece | null = null;
    let bestD = GRAB_RADIUS;
    for (const piece of this.pieces) {
      if (!piece.object.visible || piece.locked || piece.holder !== null) continue;
      // Allow two-handed assembly: off-hand can pre-grab future parts while main hand places the primary piece!
      piece.object.getWorldPosition(this.world);
      const dist = this.world.distanceTo(position);
      if (dist < bestD) {
        bestD = dist;
        best = piece;
      }
    }
    if (best) best.holder = handId;
  }

  private release(piece: Piece, position: THREE.Vector3, elapsed: number, handSide: 'left' | 'right' | 'none' = 'none'): void {
    piece.holder = null;
    this.root.worldToLocal(this.local.copy(position));
    let best: Slot | null = null;
    let bestD = PLACE_RADIUS * 1.15;
    for (const slot of this.slots) {
      if (!slot.object.visible || !slot.active) continue;
      // The prop is where it was last held, including the magnetic preview.
      // A hand-tracking release jumps to the fingertip, and a flat pointer
      // can sit a few centimeters off a raised socket, so either the prop
      // or the hand being inside the ring counts.
      const alongProp = piece.object.position.distanceTo(slot.basePos);
      const alongHand = this.local.distanceTo(slot.basePos);
      const dist = Math.min(alongProp, alongHand);
      if (dist < bestD) {
        bestD = dist;
        best = slot;
      }
    }
    if (!best) {
      if (this.meta.mode === 'kiln' || this.meta.mode === 'quench') {
        if (!this.processReady) this.processT = 0;
      }
      return;
    }

    if (this.meta.mode === 'sort') {
      if (best.kind !== piece.kind) {
        best.missFlash = 0.4;
        this.events.push({ kind: 'miss' });
        this.spawnPopup(best.basePos, 'WRONG BIN', '#ff5a3c');
        piece.object.position.copy(piece.home);
        return;
      }
      this.award(best, elapsed, PLACE_POINTS + 5);
      piece.object.position.copy(piece.home);
      this.spawnNextSortCrate();
      return;
    }

    if (this.meta.mode === 'kiln') {
      if (best.stage === 'rack' && this.processReady) {
        this.completeKilnCycle(piece, best, elapsed);
      } else if (best.stage === 'process' && !this.processReady) {
        // Released early inside mold — gently complete if nearly done
        if (this.processT >= KILN_SECONDS * 0.65) {
          this.processReady = true;
          this.morphGather(piece.object, 1);
          this.slots[0].active = false;
          this.slots[0].primary = false;
          this.slots[1].active = true;
          this.slots[1].primary = true;
        }
      }
      return;
    }

    if (this.meta.mode === 'quench') {
      if (best.stage === 'rack' && this.processReady) {
        this.completeQuenchCycle(piece, best, elapsed);
      } else if (best.stage === 'process' && this.processReady) {
        this.completeQuenchCycle(piece, best, elapsed);
      } else if (best.stage === 'process') {
        this.award(best, elapsed, PLACE_POINTS);
        this.processT = 0;
        this.processReady = false;
        this.tintGlowMeshes(piece.object, 0);
        piece.object.position.copy(piece.home);
      }
      return;
    }

    if (this.meta.mode === 'assemble') {
      if (best.kind !== piece.kind || !piece.primary) {
        // Released a pre-held future part before its step — return cleanly to tray
        piece.object.position.copy(piece.home);
        return;
      }
      piece.locked = true;
      piece.primary = false;
      piece.object.position.copy(best.basePos);
      if (this.ghostSilhouettes[this.assembleStep]) {
        this.ghostSilhouettes[this.assembleStep].visible = false;
      }
      best.active = false;
      best.primary = false;
      const isFinal = this.assembleStep === this.pieces.length - 1;
      this.award(best, elapsed, isFinal ? PLACE_POINTS + 15 : PLACE_POINTS, handSide);
      if (isFinal) {
        this.spawnPopup(best.basePos, 'LANCE COMPLETE +25!', '#7dff9b');
        this.assembleResetT = 0.65;
      } else {
        this.assembleStep++;
        const nextP = this.pieces[this.assembleStep];
        const nextS = this.slots[this.assembleStep];
        if (nextP) nextP.primary = true;
        if (nextS) {
          nextS.active = true;
          nextS.primary = true;
        }
        const ghost = this.ghostSilhouettes[this.assembleStep];
        if (ghost) {
          ghost.traverse((obj) => {
            const m = obj as THREE.Mesh;
            if (!m.isMesh) return;
            const mat = m.material as THREE.MeshBasicMaterial;
            mat.color.set('#7ef0e4');
            mat.opacity = 0.42;
          });
        }
      }
      return;
    }

    if (this.meta.mode === 'align') {
      this.award(best, elapsed, PLACE_POINTS + 5);
      if (best.beam) best.beam.visible = true;
      piece.object.position.copy(piece.home);
      this.alignCount++;
      if (this.alignCount >= this.slots.length) {
        this.spawnPopup(SPIRE_ARC[1], 'BEAMS LOCKED!', '#7dff9b');
        this.alignResetT = 0.7;
        best.active = false;
        best.primary = false;
      } else {
        this.advanceActiveSlot();
      }
      return;
    }

    if (this.meta.mode === 'sequence') {
      this.award(best, elapsed, PLACE_POINTS);
      const bar = this.conduitBars[this.activeSlotIdx];
      if (bar) {
        const bm = bar.material as THREE.MeshBasicMaterial;
        bm.color.set('#64f8ff');
        bm.opacity = 0.95;
      }
      piece.object.position.copy(piece.home);
      this.advanceActiveSlot();
      return;
    }

    // Fallback release on `strike` / `pump`
    this.award(best, elapsed, PLACE_POINTS);
    piece.object.position.copy(piece.home);
    this.advanceActiveSlot();
  }

  private spawnNextSortCrate(): void {
    this.sortStep++;
    const wantFlux = (this.sortStep % 2 === 1) !== (this.sortStep % 5 === 0);
    for (const p of this.pieces) {
      const show = wantFlux ? p.kind === 'flux' : p.kind === 'primary';
      p.object.visible = show;
      p.primary = show;
      p.object.position.copy(p.home);
    }
  }

  private makePiece(id: string, kind: string, home: THREE.Vector3, primary: boolean): Piece {
    const object = this.make(id);
    object.position.copy(home);
    this.root.add(object);
    return { id, kind, object, home: home.clone(), holder: null, primary, locked: false };
  }

  private makeSlot(
    id: string,
    kind: string,
    at: THREE.Vector3,
    primary: boolean,
    active: boolean,
    stage: Slot['stage'] = 'normal',
  ): Slot {
    const object = this.make(id);
    object.position.copy(at);
    this.root.add(object);
    const ringColor =
      this.meta.mode === 'sort'
        ? kind === 'flux'
          ? '#ff7ad9'
          : '#7ef0e4'
        : this.meta.mode === 'pump'
          ? '#ff7ad9'
          : this.meta.mode === 'align' || this.meta.mode === 'sequence'
            ? '#64f2ff'
            : '#f0c27a';
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.007, 6, 20),
      new THREE.MeshBasicMaterial({ color: ringColor }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y =
      id === 'cylinder-mold' ? -0.052 :
      id === 'anneal-rack' ? -0.036 :
      id === 'quench-trough' ? -0.052 :
      id === 'cooling-rail' ? -0.042 :
      id === 'lens-mount' || id === 'condenser-cradle' ? -0.036 :
      id === 'sort-bin' ? -0.022 :
      0.01;
    ring.name = 'slot-ring';
    object.add(ring);

    if (stage === 'process') {
      const procRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.15, 0.011, 6, 24),
        new THREE.MeshBasicMaterial({ color: '#7ef0e4', transparent: true, opacity: 0 }),
      );
      procRing.rotation.x = Math.PI / 2;
      procRing.position.y = 0.025;
      procRing.name = 'process-ring';
      object.add(procRing);
    } else if (this.meta.mode === 'sort') {
      const arrow = new THREE.Mesh(
        new THREE.ConeGeometry(0.026, 0.052, 8),
        new THREE.MeshBasicMaterial({ color: ringColor, transparent: true, opacity: 0.78 }),
      );
      arrow.rotation.x = Math.PI;
      arrow.position.y = 0.115;
      arrow.name = 'sort-beacon';
      object.add(arrow);
    }

    return { id, kind, object, basePos: at.clone(), primary, active, stage, flash: 0, missFlash: 0 };
  }

  private award(slot: Slot, elapsed: number, basePoints: number, handSide: 'left' | 'right' | 'none' = 'none'): void {
    const streak = elapsed - this.lastScoreAt <= 2.4;
    const twoHand =
      handSide !== 'none' &&
      this.lastScoreHand !== 'none' &&
      handSide !== this.lastScoreHand &&
      elapsed - this.lastScoreAt <= 3.2;
    const points = basePoints + (streak ? 5 : 0) + (twoHand ? 5 : 0);
    this.lastScoreAt = elapsed;
    if (handSide !== 'none') this.lastScoreHand = handSide;
    this.score += points;
    slot.flash = 0.35;
    this.events.push({ kind: 'score', points, streak: streak || twoHand, mode: this.meta.mode });
    this.spawnRing(slot.basePos, twoHand ? '#64f2ff' : streak ? '#7dff9b' : '#7ef0e4');
    const tag = twoHand ? `2-HAND +${points}!` : streak ? `+${points} FAST!` : `+${points}`;
    this.spawnPopup(slot.basePos, tag, twoHand ? '#64f2ff' : streak ? '#7dff9b' : '#ffe066');
  }

  private paintSlots(): void {
    const now = performance.now();
    for (const slot of this.slots) {
      if (slot.missFlash > 0) {
        slot.object.position.set(
          slot.basePos.x + Math.sin(slot.missFlash * 46) * 0.022,
          slot.basePos.y,
          slot.basePos.z,
        );
      } else {
        slot.object.position.copy(slot.basePos);
      }

      const procRing = slot.object.getObjectByName('process-ring') as THREE.Mesh | undefined;
      if (procRing) {
        const pMat = procRing.material as THREE.MeshBasicMaterial;
        const maxT = this.meta.mode === 'kiln' ? KILN_SECONDS : QUENCH_SECONDS;
        const frac = slot.active ? Math.min(1, this.processT / maxT) : 0;
        pMat.opacity = frac > 0 ? 0.38 + frac * 0.62 : 0;
        pMat.color.set(this.processReady ? '#7ef0e4' : '#ff9944');
        procRing.scale.setScalar(0.55 + frac * 0.68);
      }

      const ring = slot.object.getObjectByName('slot-ring') as THREE.Mesh | undefined;
      const mat = ring?.material as THREE.MeshBasicMaterial | undefined;
      if (!mat) continue;
      const hot = slot.flash > 0;
      const miss = slot.missFlash > 0;
      if (miss) {
        mat.color.set('#ff5a3c');
        ring?.scale.setScalar(1.16);
        continue;
      }
      if (!slot.active) {
        mat.color.set('#3a424c');
        ring?.scale.setScalar(0.7);
        continue;
      }
      const baseColor =
        this.meta.mode === 'sort'
          ? slot.kind === 'flux'
            ? '#ff7ad9'
            : '#7ef0e4'
          : this.meta.mode === 'pump'
            ? '#ff7ad9'
            : this.meta.mode === 'align' || this.meta.mode === 'sequence'
              ? '#64f2ff'
              : slot.stage === 'rack'
                ? '#7ef0e4'
                : '#f0c27a';
      mat.color.set(hot ? '#ffffff' : baseColor);
      const pulse = 1 + Math.sin(now * 0.007) * 0.1;
      const burst = hot ? 1 + (1 - slot.flash / 0.35) * 0.55 : pulse;
      ring?.scale.setScalar(burst);
    }
  }

  private spawnRing(at: THREE.Vector3, color: string): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.01, 6, 20), mat);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(at.x, at.y + 0.02, at.z);
    this.root.add(mesh);
    this.fx.push({ mesh, life: 0.35, maxLife: 0.35, vy: 0.06, grow: 2.2, baseScale: 1, material: mat });
  }

  private spawnSteam(at: THREE.Vector3, color = '#b8f9f3'): void {
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.72, depthWrite: false });
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), mat);
      const angle = (i / 4) * Math.PI * 2;
      puff.position.set(at.x + Math.cos(angle) * 0.045, at.y + 0.03, at.z + Math.sin(angle) * 0.045);
      this.root.add(puff);
      this.fx.push({ mesh: puff, life: 0.55, maxLife: 0.55, vy: 0.28 + i * 0.04, grow: 1.6, baseScale: 1, material: mat });
    }
  }

  private spawnPopup(at: THREE.Vector3, text: string, color: string): void {
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 256, 64);
    ctx.font = '800 32px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(12, 14, 18, 0.88)';
    ctx.strokeText(text, 128, 44);
    ctx.fillStyle = color;
    ctx.fillText(text, 128, 44);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(at.x, at.y + 0.16, at.z);
    sprite.scale.set(0.32, 0.08, 1);
    this.root.add(sprite);
    this.fx.push({ mesh: sprite, life: 0.68, maxLife: 0.68, vy: 0.24, grow: 0.14, baseScale: 1, material: mat, texture: tex });
  }

  private stepFx(dt: number): void {
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const item = this.fx[i];
      item.life -= dt;
      if (item.life <= 0) {
        this.root.remove(item.mesh);
        item.texture?.dispose();
        item.material.dispose();
        if ((item.mesh as THREE.Mesh).isMesh) {
          (item.mesh as THREE.Mesh).geometry?.dispose();
        }
        this.fx.splice(i, 1);
        continue;
      }
      const progress = 1 - item.life / item.maxLife;
      item.mesh.position.y += item.vy * dt;
      if ((item.mesh as THREE.Sprite).isSprite) {
        const s = 1 + progress * item.grow;
        item.mesh.scale.set(0.32 * s, 0.08 * s, 1);
      } else {
        item.mesh.scale.setScalar(item.baseScale + progress * item.grow);
      }
      if ('opacity' in item.material) {
        (item.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - progress);
      }
    }
  }
}

function makeBeam(start: THREE.Vector3, end: THREE.Vector3, color: string, radius: number): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = Math.max(0.05, dir.length());
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, len, 8),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }),
  );
  mesh.position.copy(start).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}
