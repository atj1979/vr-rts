import * as THREE from 'three';
import type { SceneMeta } from './catalog.ts';
import { PLACE_POINTS } from './boosts.ts';
import { disposeTree } from './props.ts';

const GRAB_RADIUS = 0.14;
const PLACE_RADIUS = 0.16;
const QUENCH_SECONDS = 0.45;
const STRIKE_COOLDOWN = 0.28;

const HOME = new THREE.Vector3(-0.3, 1.36, -0.5);
const SLOT = new THREE.Vector3(0.24, 1.34, -0.52);
const SLOT_EXTRA = new THREE.Vector3(0.5, 1.4, -0.52);
const SLOT_THIRD = new THREE.Vector3(0.12, 1.56, -0.64);
const VALVE_HIGH = new THREE.Vector3(0.24, 1.62, -0.52);
const VALVE_LOW = new THREE.Vector3(0.24, 1.24, -0.52);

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

interface Piece {
  id: string;
  kind: string;
  object: THREE.Object3D;
  home: THREE.Vector3;
  holder: string | null;
  primary: boolean;
}

interface Slot {
  id: string;
  kind: string;
  object: THREE.Object3D;
  primary: boolean;
  active: boolean;
  flash: number;
  missFlash: number;
}

/**
 * Tactile VR drill controller supporting 4 distinct <=20s physical mechanics:
 * - `sequence`: alternating hot stations across the bench (with quick-streak bonus)
 * - `sort`: single feeder spawning alternating Shard/Flux crates into color-matched bins
 * - `strike`: hold tool once & swing/pump across alternating glowing plates or high/low stops
 * - `quench`: dip & hold piece submerged until cooled cyan, then lift/release to score
 */
export class CarryScene {
  readonly root = new THREE.Group();
  instruction: string;
  score = 0;
  private readonly pieces: Piece[] = [];
  private readonly slots: Slot[] = [];
  private escalated = false;
  private activeSlotIdx = 0;
  private lastScoreAt = -10;
  private strikeCd = 0;
  private quenchT = 0;
  private quenchReady = false;
  private sortStep = 0;
  private readonly local = new THREE.Vector3();
  private readonly world = new THREE.Vector3();

  constructor(
    private readonly meta: SceneMeta,
    private readonly make: (id: string) => THREE.Group,
  ) {
    this.instruction = meta.instruction;
    this.root.name = meta.id;

    if (meta.mode === 'sort') {
      const shardPiece = this.makePiece(meta.propId, 'primary', HOME, true);
      const fluxPiece = this.makePiece(meta.extraPropId ?? meta.propId, 'flux', HOME, false);
      fluxPiece.object.visible = false;
      this.pieces.push(shardPiece, fluxPiece);
      this.slots.push(this.makeSlot(meta.socketId, 'primary', SLOT, true, true));
      this.slots.push(this.makeSlot(meta.extraSocketId ?? meta.socketId, 'flux', SLOT_EXTRA, false, true));
    } else if (meta.mode === 'strike') {
      this.pieces.push(this.makePiece(meta.propId, meta.propId, HOME, true));
      const a = meta.id === 'waystation-valve' ? VALVE_LOW : SLOT;
      const b = meta.id === 'waystation-valve' ? VALVE_HIGH : SLOT_EXTRA;
      this.slots.push(this.makeSlot(meta.socketId, meta.propId, a, true, true));
      this.slots.push(this.makeSlot(meta.socketId, meta.propId, b, false, false));
    } else if (meta.mode === 'quench') {
      this.pieces.push(this.makePiece(meta.propId, meta.propId, HOME, true));
      this.slots.push(this.makeSlot(meta.socketId, meta.propId, SLOT, true, true));
    } else {
      // `sequence`: 2 alternating stations from start, 3rd station at 50% time
      this.pieces.push(this.makePiece(meta.propId, meta.propId, HOME, true));
      this.slots.push(this.makeSlot(meta.socketId, meta.propId, SLOT, true, true));
      this.slots.push(this.makeSlot(meta.socketId, meta.propId, SLOT_EXTRA, false, false));
    }
  }

  /** Local-space ends of the opening action, for the example ghost. */
  demoAnchors(): { from: THREE.Vector3; to: THREE.Vector3 } {
    const piece = this.pieces.find((item) => item.object.visible && item.primary) ?? this.pieces[0];
    const slot = this.slots.find((item) => item.active) ?? this.slots[0];
    return { from: piece.home.clone(), to: slot.object.position.clone() };
  }

  update(dt: number, hands: readonly HandSample[], elapsed: number, duration: number): void {
    if (this.strikeCd > 0) this.strikeCd = Math.max(0, this.strikeCd - dt);
    if (!this.escalated && duration > 0 && elapsed >= duration * 0.5) {
      this.escalated = true;
      this.instruction = this.meta.escalation;
      this.revealExtra();
    }
    for (const slot of this.slots) {
      slot.flash = Math.max(0, slot.flash - dt);
      slot.missFlash = Math.max(0, slot.missFlash - dt);
    }

    for (const hand of hands) {
      if (hand.grabDown) this.tryGrab(hand.id, hand.position);
    }

    for (const piece of this.pieces) {
      if (!piece.object.visible) continue;
      if (piece.holder === null) {
        piece.object.position.copy(piece.home);
        continue;
      }
      const hand = hands.find((item) => item.id === piece.holder);
      if (hand?.grabHeld) {
        this.root.worldToLocal(this.local.copy(hand.position));
        // Gentle magnetic snap preview toward active matching socket
        for (const slot of this.slots) {
          if (!slot.object.visible || !slot.active || slot.kind !== piece.kind) continue;
          if (this.local.distanceTo(slot.object.position) < PLACE_RADIUS * 1.35) {
            this.local.lerp(slot.object.position, 0.42);
            break;
          }
        }
        piece.object.position.copy(this.local);

        if (this.meta.mode === 'strike') {
          this.checkStrikeHit(piece, elapsed);
        } else if (this.meta.mode === 'quench') {
          this.stepQuench(piece, dt, elapsed);
        }
      }
      if (!hand || !hand.grabHeld) {
        if (hand?.releaseDown) this.release(piece, hand.position, elapsed);
        else {
          piece.holder = null;
          this.quenchT = 0;
          this.quenchReady = false;
        }
      }
    }
    this.paintSlots();
  }

  snapshot(): PropView[] {
    const views: PropView[] = [];
    for (const piece of this.pieces) {
      if (!piece.object.visible) continue;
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
      const isPrimary = this.meta.mode === 'sort'
        ? this.pieces.some((p) => p.object.visible && p.kind === slot.kind)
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
    disposeTree(this.root);
    this.pieces.length = 0;
    this.slots.length = 0;
  }

  private revealExtra(): void {
    if (this.meta.mode === 'sequence') {
      this.slots.push(this.makeSlot(this.meta.socketId, this.meta.propId, SLOT_THIRD, false, false));
    } else if (this.meta.mode === 'quench') {
      this.slots.push(this.makeSlot(this.meta.socketId, this.meta.propId, SLOT_EXTRA, false, false));
    }
  }

  private advanceActiveSlot(): void {
    if (this.slots.length <= 1) return;
    const prev = this.activeSlotIdx;
    this.activeSlotIdx = (this.activeSlotIdx + 1) % this.slots.length;
    if (this.activeSlotIdx === prev && this.slots.length > 1) {
      this.activeSlotIdx = (prev + 1) % this.slots.length;
    }
    this.slots.forEach((slot, i) => {
      slot.active = i === this.activeSlotIdx;
      slot.primary = slot.active;
    });
  }

  private checkStrikeHit(piece: Piece, elapsed: number): void {
    if (this.strikeCd > 0) return;
    const target = this.slots.find((s) => s.object.visible && s.active);
    if (!target) return;
    if (piece.object.position.distanceTo(target.object.position) <= PLACE_RADIUS * 1.15) {
      this.strikeCd = STRIKE_COOLDOWN;
      this.award(target, elapsed, PLACE_POINTS);
      this.advanceActiveSlot();
    }
  }

  private stepQuench(piece: Piece, dt: number, elapsed: number): void {
    const target = this.slots.find((s) => s.object.visible && s.active);
    if (!target) return;
    const dist = piece.object.position.distanceTo(target.object.position);
    if (dist <= PLACE_RADIUS * 1.18) {
      this.quenchT = Math.min(QUENCH_SECONDS, this.quenchT + dt);
      if (this.quenchT >= QUENCH_SECONDS) this.quenchReady = true;
    } else if (this.quenchReady && dist > PLACE_RADIUS * 1.45) {
      // Pulled freshly quenched piece out of the bath!
      this.quenchT = 0;
      this.quenchReady = false;
      this.award(target, elapsed, PLACE_POINTS + 5);
      piece.holder = null;
      piece.object.position.copy(piece.home);
      this.advanceActiveSlot();
    }
  }

  private award(slot: Slot, elapsed: number, basePoints: number): void {
    const streak = elapsed - this.lastScoreAt <= 2.2 ? 5 : 0;
    this.lastScoreAt = elapsed;
    this.score += basePoints + streak;
    slot.flash = 0.35;
  }

  private makePiece(id: string, kind: string, home: THREE.Vector3, primary: boolean): Piece {
    const object = this.make(id);
    object.position.copy(home);
    this.root.add(object);
    return { id, kind, object, home: home.clone(), holder: null, primary };
  }

  private makeSlot(id: string, kind: string, at: THREE.Vector3, primary: boolean, active: boolean): Slot {
    const object = this.make(id);
    object.position.copy(at);
    this.root.add(object);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.12, 0.009, 6, 20),
      new THREE.MeshBasicMaterial({ color: kind === 'flux' ? '#ff7ad9' : '#f0c27a' }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.01;
    ring.name = 'slot-ring';
    object.add(ring);
    return { id, kind, object, primary, active, flash: 0, missFlash: 0 };
  }

  private tryGrab(handId: string, position: THREE.Vector3): void {
    if (this.pieces.some((piece) => piece.holder === handId)) return;
    let best: Piece | null = null;
    let bestD = GRAB_RADIUS;
    for (const piece of this.pieces) {
      if (!piece.object.visible || piece.holder !== null) continue;
      piece.object.getWorldPosition(this.world);
      const dist = this.world.distanceTo(position);
      if (dist < bestD) {
        bestD = dist;
        best = piece;
      }
    }
    if (best) best.holder = handId;
  }

  private release(piece: Piece, position: THREE.Vector3, elapsed: number): void {
    piece.holder = null;
    let best: Slot | null = null;
    let bestD = PLACE_RADIUS;
    for (const slot of this.slots) {
      if (!slot.object.visible || !slot.active) continue;
      slot.object.getWorldPosition(this.world);
      const dist = this.world.distanceTo(position);
      if (dist < bestD) {
        bestD = dist;
        best = slot;
      }
    }
    if (!best) {
      this.quenchT = 0;
      this.quenchReady = false;
      return;
    }

    if (this.meta.mode === 'sort') {
      if (best.kind !== piece.kind) {
        best.missFlash = 0.35;
        piece.object.position.copy(piece.home);
        return;
      }
      this.award(best, elapsed, PLACE_POINTS + 5);
      piece.object.position.copy(piece.home);
      this.spawnNextSortCrate();
      return;
    }

    if (this.meta.mode === 'quench') {
      // Releasing inside bath also completes quench if dipped (or grants base points on quick drop)
      this.award(best, elapsed, this.quenchReady ? PLACE_POINTS + 5 : PLACE_POINTS);
      this.quenchT = 0;
      this.quenchReady = false;
      piece.object.position.copy(piece.home);
      this.advanceActiveSlot();
      return;
    }

    // `sequence` or fallback release on `strike`
    this.award(best, elapsed, PLACE_POINTS);
    piece.object.position.copy(piece.home);
    this.advanceActiveSlot();
  }

  private spawnNextSortCrate(): void {
    this.sortStep++;
    // Deterministic alternating + pseudo-random mix so players genuinely sort both Shard and Flux
    const wantFlux = (this.sortStep % 2 === 1) !== (this.sortStep % 5 === 0);
    for (const p of this.pieces) {
      const show = wantFlux ? p.kind === 'flux' : p.kind === 'primary';
      p.object.visible = show;
      p.primary = show;
      p.object.position.copy(p.home);
    }
  }

  private paintSlots(): void {
    const now = performance.now();
    for (const slot of this.slots) {
      const ring = slot.object.getObjectByName('slot-ring') as THREE.Mesh | undefined;
      const mat = ring?.material as THREE.MeshBasicMaterial | undefined;
      if (!mat) continue;
      const hot = slot.flash > 0;
      const miss = slot.missFlash > 0;
      if (miss) {
        mat.color.set('#ff5a3c');
        ring?.scale.setScalar(1.12);
        continue;
      }
      if (!slot.active) {
        mat.color.set('#3a404a');
        ring?.scale.setScalar(0.72);
        continue;
      }
      const near = !hot && this.pieces.some(
        (p) => p.object.visible && p.holder !== null && p.kind === slot.kind && p.object.position.distanceTo(slot.object.position) < PLACE_RADIUS * 1.35,
      );
      if (this.meta.mode === 'quench' && this.quenchT > 0) {
        mat.color.set(this.quenchReady ? '#7ef0e4' : '#ff8a3d');
        ring?.scale.setScalar(1 + (this.quenchT / QUENCH_SECONDS) * 0.45);
        continue;
      }
      const baseColor =
        this.meta.mode === 'sort'
          ? (slot.kind === 'flux' ? '#ff7ad9' : '#7ef0e4')
          : '#f0c27a';
      mat.color.set(hot ? '#ffffff' : near ? '#7ef0e4' : baseColor);
      const pulse = 1 + Math.sin(now * 0.007) * 0.1;
      const burst = hot ? 1 + (1 - slot.flash / 0.35) * 0.55 : near ? 1.2 : pulse;
      ring?.scale.setScalar(burst);
    }
  }
}
