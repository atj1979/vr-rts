import * as THREE from 'three';
import type { DrillMode } from './catalog.ts';
import type { DemoAnchors } from './carry.ts';
import { spawnProp } from './props.ts';

/**
 * Looping animated ghost demonstrating the EXACT motion required for every drill:
 * - `kiln`: gather molten bulb -> hold in mold while expanding/cooling cyan -> seat on rack
 * - `quench`: dip hot ingot -> hold cyan -> lift to elevated cooling rail
 * - `assemble`: 3-step part loop showing shaft -> collar -> crystal tip snapping onto jig
 * - `strike`: grip hammer and swing back-and-forth across glowing anvil plates
 * - `sort`: 2-beat alternating loop showing BOTH cyan crate LEFT & magenta crate RIGHT
 * - `pump`: grip brass lever and pump smoothly high-to-low between stops
 * - `align`: carry mirror lens into mount and flash preview cyan beam into Spire crystal
 * - `sequence`: carry glowing condenser cell into lit cradle
 */
export class ExampleDemo {
  readonly root = new THREE.Group();
  private readonly hand: THREE.Group;
  private readonly piece: THREE.Group;
  private altPiece: THREE.Group | null = null;
  private readonly partPieces: THREE.Group[] = [];
  private previewBeam: THREE.Mesh | null = null;
  private readonly from = new THREE.Vector3();
  private readonly mid = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly toAlt = new THREE.Vector3();
  private partPaths: { from: THREE.Vector3; to: THREE.Vector3 }[] = [];
  private hasMid = false;
  private hasAlt = false;
  private mode: DrillMode = 'sequence';
  private hint: 'none' | 'cipher-dial' | 'cipher-timing' | 'dish-aim' | 'dig-sweep' = 'none';
  private readonly tmpPos = new THREE.Vector3();
  private clock = 0;
  private readonly period: number;

  constructor(
    propId: string,
    baked: THREE.BufferGeometry | null,
    mode: DrillMode = 'sequence',
    extraPropId?: string,
    extraBaked?: THREE.BufferGeometry | null,
    parts?: readonly { prop: string; baked: THREE.BufferGeometry | null }[],
  ) {
    this.mode = mode;
    if (propId === 'field-cipher-dial') this.hint = 'cipher-dial';
    else if (propId === 'field-cipher-timing') this.hint = 'cipher-timing';
    else if (propId === 'field-dish-aim') this.hint = 'dish-aim';
    else if (propId === 'field-scoop') this.hint = 'dig-sweep';
    this.period = this.hint === 'dig-sweep' ? 3.8 : mode === 'assemble' ? 5.2 : mode === 'sort' ? 4.8 : mode === 'kiln' || mode === 'quench' ? 4.2 : 3.2;
    this.root.name = 'example-demo';
    this.hand = ghostHand();
    const useOwnPiece = this.hint === 'none' || this.hint === 'dig-sweep';
    const spawnId = useOwnPiece ? propId : 'prism-lens';
    this.piece = ghostPiece(spawnId, useOwnPiece ? baked : null, mode === 'sort' ? '#7ef0e4' : '#f4efe4');
    if (!useOwnPiece) this.piece.visible = false;
    this.root.add(this.hand, this.piece);

    if (mode === 'sort' && extraPropId) {
      this.altPiece = ghostPiece(extraPropId, extraBaked ?? null, '#ff7ad9');
      this.altPiece.visible = false;
      this.root.add(this.altPiece);
    }

    if (mode === 'assemble' && parts && parts.length > 0) {
      this.piece.visible = false;
      for (const p of parts) {
        const gp = ghostPiece(p.prop, p.baked, '#7ef0e4');
        gp.visible = false;
        this.root.add(gp);
        this.partPieces.push(gp);
      }
    }

    this.root.traverse((obj) => {
      obj.raycast = () => {};
    });
  }

  setAnchors(anchors: DemoAnchors): void {
    this.from.copy(anchors.from);
    this.to.copy(anchors.to);
    this.hasMid = !!anchors.mid;
    if (anchors.mid) this.mid.copy(anchors.mid);
    this.hasAlt = !!anchors.toAlt;
    if (anchors.toAlt) this.toAlt.copy(anchors.toAlt);
    if (anchors.parts) {
      this.partPaths = anchors.parts.map((p) => ({ from: p.from.clone(), to: p.to.clone() }));
    }
    if (this.mode === 'align' && this.hasAlt && !this.previewBeam) {
      const start = this.to.clone().add(new THREE.Vector3(0, 0.05, 0));
      const dir = new THREE.Vector3().subVectors(this.toAlt, start);
      const len = Math.max(0.05, dir.length());
      this.previewBeam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.01, 0.01, len, 8),
        new THREE.MeshBasicMaterial({ color: '#64f8ff', transparent: true, opacity: 0.65, depthWrite: false }),
      );
      this.previewBeam.position.copy(start).addScaledVector(dir, 0.5);
      this.previewBeam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      this.previewBeam.visible = false;
      this.root.add(this.previewBeam);
    }
  }

  restart(): void {
    this.clock = 0;
  }

  setVisible(on: boolean): void {
    this.root.visible = on;
    if (on) this.restart();
  }

  update(dt: number): void {
    if (!this.root.visible) return;
    this.clock = (this.clock + dt) % this.period;
    const u = this.clock / this.period;
    let closed = 0;
    let activePiece: THREE.Object3D = this.piece;
    let showPiece = true;
    let cyanTint = false;
    let stretch = 0;

    if (this.previewBeam) this.previewBeam.visible = false;
    if (this.altPiece) this.altPiece.visible = false;
    for (const gp of this.partPieces) gp.visible = false;

    if (this.hint === 'cipher-dial') {
      // Orbit hand smoothly from 3 o'clock up to 12 o'clock along outer ring
      const t = smooth(u, 0.14, 0.78);
      const ang = (1 - t) * (-Math.PI / 2);
      const r = 0.27;
      this.tmpPos.set(-Math.sin(ang) * r, 1.46 + Math.cos(ang) * r, -0.56);
      closed = smooth(u, 0.08, 0.16) * (1 - smooth(u, 0.80, 0.90));
      showPiece = false;
    } else if (this.hint === 'cipher-timing') {
      // Hover at 12 o'clock capture window and rhythmically tap/pinch
      this.tmpPos.set(0, 1.72, -0.54);
      const tapPulse = (u * 2) % 1;
      closed = tapPulse > 0.4 && tapPulse < 0.65 ? 1 : 0;
      this.tmpPos.z = -0.54 - closed * 0.04;
      showPiece = false;
    } else if (this.hint === 'dig-sweep' && this.hasAlt) {
      // 4-beat sweeping excavation loop: grab scoop -> sweep L->R -> sweep R->L -> lift
      closed = smooth(u, 0.05, 0.14) * (1 - smooth(u, 0.88, 0.96));
      if (u < 0.22) {
        const t = smooth(u, 0.06, 0.22);
        this.tmpPos.lerpVectors(this.from, this.to, t);
        this.tmpPos.y += Math.sin(t * Math.PI) * 0.07;
      } else if (u < 0.56) {
        const t = smooth(u, 0.22, 0.56);
        this.tmpPos.lerpVectors(this.to, this.toAlt, t);
        this.tmpPos.y += Math.abs(Math.sin(t * Math.PI * 3)) * 0.032 - 0.01;
      } else if (u < 0.88) {
        const t = smooth(u, 0.56, 0.88);
        this.tmpPos.lerpVectors(this.toAlt, this.to, t);
        this.tmpPos.y += Math.abs(Math.sin(t * Math.PI * 3)) * 0.032 - 0.01;
      } else {
        const t = smooth(u, 0.88, 1.0);
        this.tmpPos.lerpVectors(this.to, this.from, t);
        this.tmpPos.y += Math.sin(t * Math.PI) * 0.06;
      }
      showPiece = true;
    } else if (this.hint === 'dish-aim') {
      // Sweep hand gently across orbital target arc with live preview beam
      const t = smooth(u, 0.15, 0.85);
      this.tmpPos.lerpVectors(this.from, this.to, t);
      this.tmpPos.y += Math.sin(t * Math.PI) * 0.06;
      closed = smooth(u, 0.08, 0.16) * (1 - smooth(u, 0.86, 0.94));
      showPiece = false;
      if (this.previewBeam && u >= 0.2 && u < 0.92) this.previewBeam.visible = true;
    } else if (this.mode === 'kiln' && this.hasMid) {
      // 3-beat loop: furnace home -> hold inside revolving mold (stretch+cyan) -> annealing rack
      closed = smooth(u, 0.06, 0.14) * (1 - smooth(u, 0.86, 0.94));
      if (u < 0.30) {
        const t = smooth(u, 0.12, 0.30);
        this.tmpPos.lerpVectors(this.from, this.mid, t);
        this.tmpPos.y += Math.sin(t * Math.PI) * 0.08;
      } else if (u < 0.60) {
        this.tmpPos.copy(this.mid);
        stretch = smooth(u, 0.32, 0.56);
        cyanTint = stretch > 0.55;
      } else {
        const t = smooth(u, 0.62, 0.85);
        this.tmpPos.lerpVectors(this.mid, this.to, t);
        this.tmpPos.y += Math.sin(t * Math.PI) * 0.09;
        stretch = 1;
        cyanTint = true;
      }
      showPiece = u < 0.95;
    } else if (this.mode === 'quench' && this.hasMid) {
      // 3-beat loop: hot cradle -> dip into trough (cool cyan) -> lift to elevated cooling rail
      closed = smooth(u, 0.06, 0.14) * (1 - smooth(u, 0.86, 0.94));
      if (u < 0.30) {
        const t = smooth(u, 0.12, 0.30);
        this.tmpPos.lerpVectors(this.from, this.mid, t);
        this.tmpPos.y += Math.sin(t * Math.PI) * 0.09;
      } else if (u < 0.56) {
        this.tmpPos.copy(this.mid);
        this.tmpPos.y -= 0.015;
        cyanTint = u > 0.44;
      } else {
        const t = smooth(u, 0.58, 0.85);
        this.tmpPos.lerpVectors(this.mid, this.to, t);
        this.tmpPos.y += Math.sin(t * Math.PI) * 0.08;
        cyanTint = true;
      }
      showPiece = u < 0.95;
    } else if (this.mode === 'assemble' && this.partPaths.length > 0) {
      // Multi-part sequential assembly loop across all 3 parts
      const n = this.partPaths.length;
      const seg = Math.min(n - 1, Math.floor(u * n));
      const lu = u * n - seg;
      const p = this.partPaths[seg];
      const t = smooth(lu, 0.16, 0.78);
      closed = smooth(lu, 0.08, 0.18) * (1 - smooth(lu, 0.80, 0.92));
      this.tmpPos.lerpVectors(p.from, p.to, t);
      this.tmpPos.y += Math.sin(t * Math.PI) * 0.07;
      activePiece = this.partPieces[seg] ?? this.piece;
      showPiece = lu < 0.92;
      // Keep previously placed parts faintly visible on the jig
      for (let i = 0; i < seg; i++) {
        const prev = this.partPieces[i];
        if (prev) {
          prev.visible = true;
          prev.position.copy(this.partPaths[i].to);
        }
      }
      this.piece.visible = false;
    } else if (this.mode === 'sort' && this.altPiece && this.hasAlt) {
      // 2-beat alternating loop showing BOTH cyan left bin AND magenta right bin
      const second = u >= 0.5;
      const lu = second ? (u - 0.5) * 2 : u * 2;
      const dest = second ? this.toAlt : this.to;
      activePiece = second ? this.altPiece : this.piece;
      this.piece.visible = !second && lu < 0.88;
      this.altPiece.visible = second && lu < 0.88;
      const t = smooth(lu, 0.18, 0.76);
      closed = smooth(lu, 0.10, 0.20) * (1 - smooth(lu, 0.78, 0.90));
      this.tmpPos.lerpVectors(this.from, dest, t);
      this.tmpPos.y += Math.sin(t * Math.PI) * 0.09;
      showPiece = lu < 0.88;
    } else if (this.mode === 'pump' && this.hasAlt) {
      // Vertical pump motion up to high stop and down to low stop
      closed = smooth(u, 0.06, 0.14) * (1 - smooth(u, 0.90, 0.96));
      if (u < 0.35) {
        this.tmpPos.lerpVectors(this.from, this.to, smooth(u, 0.10, 0.35));
      } else if (u < 0.68) {
        this.tmpPos.lerpVectors(this.to, this.toAlt, smooth(u, 0.38, 0.66));
      } else {
        this.tmpPos.lerpVectors(this.toAlt, this.to, smooth(u, 0.70, 0.90));
      }
    } else if (this.mode === 'strike' && this.hasAlt) {
      // Pick up hammer and swing left-to-right across anvil plates
      closed = smooth(u, 0.06, 0.14) * (1 - smooth(u, 0.90, 0.96));
      if (u < 0.30) {
        const t = smooth(u, 0.12, 0.30);
        this.tmpPos.lerpVectors(this.from, this.to, t);
        this.tmpPos.y += Math.sin(t * Math.PI) * 0.09;
      } else if (u < 0.58) {
        const t = smooth(u, 0.34, 0.56);
        this.tmpPos.lerpVectors(this.to, this.toAlt, t);
        this.tmpPos.y += Math.sin(t * Math.PI) * 0.11;
      } else {
        const t = smooth(u, 0.62, 0.86);
        this.tmpPos.lerpVectors(this.toAlt, this.to, t);
        this.tmpPos.y += Math.sin(t * Math.PI) * 0.11;
      }
    } else if (this.mode === 'align') {
      const t = smooth(u, 0.18, 0.68);
      closed = smooth(u, 0.10, 0.20) * (1 - smooth(u, 0.70, 0.82));
      this.tmpPos.lerpVectors(this.from, this.to, t);
      this.tmpPos.y += Math.sin(t * Math.PI) * 0.08;
      showPiece = u < 0.9;
      if (this.previewBeam && u >= 0.66 && u < 0.94) this.previewBeam.visible = true;
    } else {
      const t = smooth(u, 0.18, 0.72);
      closed = smooth(u, 0.10, 0.20) * (1 - smooth(u, 0.74, 0.86));
      this.tmpPos.lerpVectors(this.from, this.to, t);
      this.tmpPos.y += Math.sin(t * Math.PI) * 0.09;
      showPiece = u < 0.88;
    }

    this.hand.position.copy(this.tmpPos);
    this.hand.position.y += 0.06;
    curl(this.hand, closed);

    activePiece.visible = showPiece;
    if (showPiece) {
      activePiece.position.copy(this.tmpPos);
      if (this.mode === 'kiln') {
        const blob = activePiece.getObjectByName('glow-blob') as THREE.Mesh | undefined;
        if (blob) blob.scale.set(1 - stretch * 0.12, 1 + stretch * 1.35, 1 - stretch * 0.12);
      }
      if (this.mode === 'kiln' || this.mode === 'quench') {
        activePiece.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) {
            const std = mat as THREE.MeshStandardMaterial;
            if (std.emissive) {
              std.emissive.set(cyanTint ? '#64f8ff' : '#ff8c30');
              std.emissiveIntensity = cyanTint ? 0.95 : 0.65;
            }
          }
        });
      }
    }
  }

  dispose(): void {
    this.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) mat.dispose();
    });
  }
}

function smooth(u: number, a: number, b: number): number {
  if (u <= a) return 0;
  if (u >= b) return 1;
  const t = (u - a) / (b - a);
  return t * t * (3 - 2 * t);
}

function curl(hand: THREE.Group, amount: number): void {
  const fingers = hand.userData.fingers as THREE.Object3D[];
  const thumb = hand.userData.thumb as THREE.Object3D;
  fingers.forEach((finger, index) => {
    finger.rotation.x = -1.1 * amount * (0.75 + index * 0.08);
  });
  thumb.rotation.z = 0.8 * amount;
}

function ghostHand(): THREE.Group {
  const mat = new THREE.MeshStandardMaterial({
    color: '#fff4df',
    emissive: '#ffb84d',
    emissiveIntensity: 0.72,
    transparent: true,
    opacity: 0.62,
    roughness: 0.2,
    metalness: 0.05,
    depthWrite: false,
  });
  const hand = new THREE.Group();
  hand.add(new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.022, 0.095), mat));
  const fingers: THREE.Object3D[] = [];
  for (let i = 0; i < 4; i++) {
    const finger = new THREE.Group();
    const bone = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.014, 0.048), mat);
    bone.position.z = 0.024;
    finger.add(bone);
    finger.position.set(-0.028 + i * 0.019, 0.008, 0.048);
    hand.add(finger);
    fingers.push(finger);
  }
  const thumb = new THREE.Group();
  const thumbBone = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.014, 0.036), mat);
  thumbBone.position.z = 0.016;
  thumb.add(thumbBone);
  thumb.position.set(-0.048, 0.006, 0.01);
  hand.add(thumb);
  hand.userData.fingers = fingers;
  hand.userData.thumb = thumb;
  return hand;
}

function ghostPiece(id: string, baked: THREE.BufferGeometry | null, tint: string): THREE.Group {
  const piece = spawnProp(id, baked);
  piece.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const source = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mesh.material = source.map((mat) => {
      const clone = mat.clone() as THREE.MeshStandardMaterial;
      clone.transparent = true;
      clone.opacity = 0.65;
      clone.depthWrite = false;
      clone.userData.shared = false;
      if (clone.emissive && tint !== '#f4efe4') {
        clone.emissive.set(tint);
        clone.emissiveIntensity = 0.6;
      }
      return clone;
    });
  });
  return piece;
}
