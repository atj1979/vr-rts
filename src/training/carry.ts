import * as THREE from 'three';
import type { DrillMode, SceneMeta } from './catalog.ts';
import { PLACE_POINTS } from './boosts.ts';
import { disposeTree } from './props.ts';

export type DrillEvent =
  | { kind: 'score'; points: number; streak: boolean; mode: DrillMode }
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
  basePos: THREE.Vector3;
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
  private readonly fx: FloatingFx[] = [];
  private readonly events: DrillEvent[] = [];
  private escalated = false;
  private activeSlotIdx = 0;
  private lastScoreAt = -10;
  private strikeCd = 0;
  private quenchT = 0;
  private quenchReady = false;
  private sortStep = 0;
  private readonly local = new THREE.Vector3();
  private readonly world = new THREE.Vector3();
  private readonly meta: SceneMeta;
  private readonly make: (id: string) => THREE.Group;

  constructor(meta: SceneMeta, make: (id: string) => THREE.Group) {
    this.meta = meta;
    this.make = make;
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
  demoAnchors(): { from: THREE.Vector3; to: THREE.Vector3; toAlt?: THREE.Vector3 } {
    const piece = this.pieces.find((item) => item.object.visible && item.primary) ?? this.pieces[0];
    const slot = this.slots.find((item) => item.active) ?? this.slots[0];
    const alt = this.slots.length > 1 ? this.slots.find((item) => item !== slot) : undefined;
    return {
      from: piece.home.clone(),
      to: slot.basePos.clone(),
      toAlt: alt ? alt.basePos.clone() : undefined,
    };
  }

  /** Consume gameplay events emitted since the last frame (for SFX & VR haptics). */
  drainEvents(): DrillEvent[] {
    if (this.events.length === 0) return [];
    return this.events.splice(0, this.events.length);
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
    this.stepFx(dt);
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
    const dist = piece.object.position.distanceTo(target.basePos);
    if (dist <= PLACE_RADIUS * 1.18) {
      const wasReady = this.quenchReady;
      this.quenchT = Math.min(QUENCH_SECONDS, this.quenchT + dt);
      if (this.quenchT >= QUENCH_SECONDS) {
        this.quenchReady = true;
        if (!wasReady) {
          this.events.push({ kind: 'quenchReady' });
          this.spawnSteam(target.basePos);
          this.spawnPopup(target.basePos, 'COOL! LIFT!', '#7ef0e4');
        }
      }
    } else if (this.quenchReady && dist > PLACE_RADIUS * 1.45) {
      // Pulled freshly quenched piece out of the bath!
      this.quenchT = 0;
      this.quenchReady = false;
      this.spawnSteam(target.basePos);
      this.award(target, elapsed, PLACE_POINTS + 5);
      piece.holder = null;
      piece.object.position.copy(piece.home);
      this.advanceActiveSlot();
    }
  }

  private award(slot: Slot, elapsed: number, basePoints: number): void {
    const streak = elapsed - this.lastScoreAt <= 2.2;
    const points = basePoints + (streak ? 5 : 0);
    this.lastScoreAt = elapsed;
    this.score += points;
    slot.flash = 0.35;
    this.events.push({ kind: 'score', points, streak, mode: this.meta.mode });
    this.spawnRing(slot.basePos, streak ? '#7dff9b' : '#7ef0e4');
    this.spawnPopup(slot.basePos, streak ? `+${points} FAST!` : `+${points}`, streak ? '#7dff9b' : '#ffe066');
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
    const ringColor = this.meta.mode === 'sort' ? (kind === 'flux' ? '#ff7ad9' : '#7ef0e4') : '#f0c27a';
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.12, 0.009, 6, 20),
      new THREE.MeshBasicMaterial({ color: ringColor }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.01;
    ring.name = 'slot-ring';
    object.add(ring);

    if (this.meta.mode === 'quench') {
      const quenchRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.155, 0.012, 6, 24),
        new THREE.MeshBasicMaterial({ color: '#7ef0e4', transparent: true, opacity: 0 }),
      );
      quenchRing.rotation.x = Math.PI / 2;
      quenchRing.position.y = 0.02;
      quenchRing.name = 'quench-ring';
      object.add(quenchRing);
    } else if (this.meta.mode === 'sort') {
      const beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.014, 0.022, 0.16, 10),
        new THREE.MeshBasicMaterial({ color: ringColor, transparent: true, opacity: 0.45 }),
      );
      beacon.position.y = 0.11;
      beacon.name = 'sort-beacon';
      object.add(beacon);
    }

    return { id, kind, object, basePos: at.clone(), primary, active, flash: 0, missFlash: 0 };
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
      // The prop is where it was last held, including the magnetic preview.
      // A hand-tracking release jumps to the fingertip, and a flat pointer
      // can sit a few centimeters off a raised socket, so either the prop
      // or the hand being inside the ring counts.
      const alongProp = piece.object.position.distanceTo(slot.object.position);
      slot.object.getWorldPosition(this.world);
      const alongHand = this.world.distanceTo(position);
      const dist = Math.min(alongProp, alongHand);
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
      // Subtle horizontal wobble on wrong-bin miss
      if (slot.missFlash > 0) {
        slot.object.position.set(
          slot.basePos.x + Math.sin(slot.missFlash * 46) * 0.022,
          slot.basePos.y,
          slot.basePos.z,
        );
      } else {
        slot.object.position.copy(slot.basePos);
      }

      const qRing = slot.object.getObjectByName('quench-ring') as THREE.Mesh | undefined;
      if (qRing) {
        const qMat = qRing.material as THREE.MeshBasicMaterial;
        const frac = slot.active ? Math.min(1, this.quenchT / QUENCH_SECONDS) : 0;
        qMat.opacity = frac > 0 ? 0.35 + frac * 0.65 : 0;
        qMat.color.set(this.quenchReady ? '#7ef0e4' : '#ff9944');
        qRing.scale.setScalar(0.55 + frac * 0.65);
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
        mat.color.set('#3a404a');
        ring?.scale.setScalar(0.72);
        continue;
      }
      const near = !hot && this.pieces.some(
        (p) => p.object.visible && p.holder !== null && p.kind === slot.kind && p.object.position.distanceTo(slot.basePos) < PLACE_RADIUS * 1.35,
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

  private spawnRing(at: THREE.Vector3, color: string): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.01, 6, 20), mat);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(at.x, at.y + 0.02, at.z);
    this.root.add(mesh);
    this.fx.push({ mesh, life: 0.35, maxLife: 0.35, vy: 0.06, grow: 2.2, baseScale: 1, material: mat });
  }

  private spawnSteam(at: THREE.Vector3): void {
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: '#b8f9f3', transparent: true, opacity: 0.7, depthWrite: false });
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
    ctx.font = '800 36px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(12, 14, 18, 0.85)';
    ctx.strokeText(text, 128, 44);
    ctx.fillStyle = color;
    ctx.fillText(text, 128, 44);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(at.x, at.y + 0.14, at.z);
    sprite.scale.set(0.28, 0.07, 1);
    this.root.add(sprite);
    this.fx.push({ mesh: sprite, life: 0.65, maxLife: 0.65, vy: 0.26, grow: 0.15, baseScale: 1, material: mat, texture: tex });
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
        item.mesh.scale.set(0.28 * s, 0.07 * s, 1);
      } else {
        item.mesh.scale.setScalar(item.baseScale + progress * item.grow);
      }
      if ('opacity' in item.material) {
        (item.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - progress);
      }
    }
  }
}
