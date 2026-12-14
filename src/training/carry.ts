import * as THREE from 'three';
import type { SceneMeta } from './catalog.ts';
import { PLACE_POINTS } from './boosts.ts';
import { disposeTree } from './props.ts';

const GRAB_RADIUS = 0.14;
const PLACE_RADIUS = 0.16;

const HOME = new THREE.Vector3(-0.3, 1.36, -0.5);
const SLOT = new THREE.Vector3(0.24, 1.34, -0.52);
const HOME_EXTRA = new THREE.Vector3(-0.3, 1.48, -0.72);
const SLOT_EXTRA = new THREE.Vector3(0.5, 1.4, -0.52);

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
  flash: number;
}

/**
 * One obvious job: pick up the glowing piece and set it on the lit cradle.
 * A second cradle (or a second kind of piece) can appear later. The first job keeps working.
 */
export class CarryScene {
  readonly root = new THREE.Group();
  instruction: string;
  score = 0;
  private readonly pieces: Piece[] = [];
  private readonly slots: Slot[] = [];
  private escalated = false;
  private readonly local = new THREE.Vector3();
  private readonly world = new THREE.Vector3();

  constructor(
    private readonly meta: SceneMeta,
    private readonly make: (id: string) => THREE.Group,
  ) {
    this.instruction = meta.instruction;
    this.root.name = meta.id;
    this.pieces.push(this.makePiece(meta.propId, meta.extraKind ? 'primary' : meta.propId, HOME, true));
    this.slots.push(this.makeSlot(meta.socketId, meta.extraKind ? 'primary' : meta.propId, SLOT, true));
  }

  /** Local-space ends of the opening action, for the example ghost. */
  demoAnchors(): { from: THREE.Vector3; to: THREE.Vector3 } {
    const piece = this.pieces.find((item) => item.primary) ?? this.pieces[0];
    const slot = this.slots.find((item) => item.primary) ?? this.slots[0];
    return { from: piece.home.clone(), to: slot.object.position.clone() };
  }

  update(dt: number, hands: readonly HandSample[], elapsed: number, duration: number): void {
    if (!this.escalated && duration > 0 && elapsed >= duration * 0.5) {
      this.escalated = true;
      this.instruction = this.meta.escalation;
      this.revealExtra();
    }
    for (const slot of this.slots) slot.flash = Math.max(0, slot.flash - dt);
    this.paintSlots();

    for (const hand of hands) {
      if (hand.grabDown) this.tryGrab(hand.id, hand.position);
    }
    for (const piece of this.pieces) {
      if (piece.holder === null) {
        piece.object.position.copy(piece.home);
        continue;
      }
      const hand = hands.find((item) => item.id === piece.holder);
      if (hand?.grabHeld) {
        this.root.worldToLocal(this.local.copy(hand.position));
        // Gentle magnetic snap preview when hovering a matching socket
        for (const slot of this.slots) {
          if (!slot.object.visible || slot.kind !== piece.kind) continue;
          if (this.local.distanceTo(slot.object.position) < PLACE_RADIUS * 1.35) {
            this.local.lerp(slot.object.position, 0.42);
            break;
          }
        }
        piece.object.position.copy(this.local);
      }
      if (!hand || !hand.grabHeld) {
        if (hand?.releaseDown) this.release(piece, hand.position);
        else piece.holder = null;
      }
    }
  }

  snapshot(): PropView[] {
    const views: PropView[] = [];
    for (const piece of this.pieces) {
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
      views.push({
        id: slot.id,
        role: 'socket',
        x: this.world.x,
        y: this.world.y,
        z: this.world.z,
        held: false,
        filled: false,
        primary: slot.primary,
      });
    }
    return views;
  }

  dispose(): void {
    disposeTree(this.root);
  }

  private revealExtra(): void {
    if (this.meta.extraKind && this.meta.extraPropId && this.meta.extraSocketId) {
      this.pieces.push(this.makePiece(this.meta.extraPropId, this.meta.extraKind, HOME_EXTRA, false));
      this.slots.push(this.makeSlot(this.meta.extraSocketId, this.meta.extraKind, SLOT_EXTRA, false));
      return;
    }
    this.slots.push(this.makeSlot(this.meta.socketId, this.kindOfPrimary(), SLOT_EXTRA, false));
  }

  private kindOfPrimary(): string {
    return this.meta.extraKind ? 'primary' : this.meta.propId;
  }

  private makePiece(id: string, kind: string, home: THREE.Vector3, primary: boolean): Piece {
    const object = this.make(id);
    object.position.copy(home);
    this.root.add(object);
    return { id, kind, object, home: home.clone(), holder: null, primary };
  }

  private makeSlot(id: string, kind: string, at: THREE.Vector3, primary: boolean): Slot {
    const object = this.make(id);
    object.position.copy(at);
    this.root.add(object);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.12, 0.008, 6, 20),
      new THREE.MeshBasicMaterial({ color: primary ? '#f0c27a' : '#ff9adf' }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.01;
    ring.name = 'slot-ring';
    object.add(ring);
    return { id, kind, object, primary, flash: 0 };
  }

  private tryGrab(handId: string, position: THREE.Vector3): void {
    if (this.pieces.some((piece) => piece.holder === handId)) return;
    let best: Piece | null = null;
    let bestD = GRAB_RADIUS;
    for (const piece of this.pieces) {
      if (piece.holder !== null) continue;
      piece.object.getWorldPosition(this.world);
      const dist = this.world.distanceTo(position);
      if (dist < bestD) {
        bestD = dist;
        best = piece;
      }
    }
    if (best) best.holder = handId;
  }

  private release(piece: Piece, position: THREE.Vector3): void {
    piece.holder = null;
    let best: Slot | null = null;
    let bestD = PLACE_RADIUS;
    for (const slot of this.slots) {
      if (!slot.object.visible || slot.kind !== piece.kind) continue;
      slot.object.getWorldPosition(this.world);
      const dist = this.world.distanceTo(position);
      if (dist < bestD) {
        bestD = dist;
        best = slot;
      }
    }
    if (!best) return;
    this.score += PLACE_POINTS;
    best.flash = 0.35;
    piece.object.position.copy(piece.home);
  }

  private paintSlots(): void {
    const now = performance.now();
    for (const slot of this.slots) {
      const ring = slot.object.getObjectByName('slot-ring') as THREE.Mesh | undefined;
      const mat = ring?.material as THREE.MeshBasicMaterial | undefined;
      if (!mat) continue;
      const hot = slot.flash > 0;
      const near = !hot && this.pieces.some(
        (p) => p.holder !== null && p.kind === slot.kind && p.object.position.distanceTo(slot.object.position) < PLACE_RADIUS * 1.35,
      );
      mat.color.set(hot ? '#ffffff' : near ? '#7ef0e4' : slot.primary ? '#f0c27a' : '#ff9adf');
      const pulse = 1 + Math.sin(now * 0.006) * 0.08;
      const burst = hot ? 1 + (1 - slot.flash / 0.35) * 0.55 : near ? 1.18 : pulse;
      ring?.scale.setScalar(burst);
    }
  }
}
