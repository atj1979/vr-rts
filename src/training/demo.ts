import * as THREE from 'three';
import { spawnProp } from './props.ts';

/**
 * Looping ghost of the one job: a translucent pair of hands carries a copy of
 * the piece from the pad to the cradle. Procedural meshes only.
 */
export class ExampleDemo {
  readonly root = new THREE.Group();
  private readonly right: THREE.Group;
  private readonly left: THREE.Group;
  private readonly piece: THREE.Group;
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly tmpPos = new THREE.Vector3();
  private clock = 0;
  private readonly period = 3.4;

  constructor(propId: string, baked: THREE.BufferGeometry | null) {
    this.root.name = 'example-demo';
    this.right = ghostHand(1);
    this.left = ghostHand(-1);
    this.piece = ghostPiece(propId, baked);
    this.root.add(this.right, this.left, this.piece);
    this.root.traverse((obj) => {
      obj.raycast = () => {};
    });
  }

  setPath(from: THREE.Vector3, to: THREE.Vector3): void {
    this.from.copy(from);
    this.to.copy(to);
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
    const carry = smooth(u, 0.22, 0.68);
    const closed = smooth(u, 0.12, 0.24) * (1 - smooth(u, 0.7, 0.82));
    this.tmpPos.lerpVectors(this.from, this.to, carry);
    this.tmpPos.y += Math.sin(carry * Math.PI) * 0.08;
    this.right.position.copy(this.tmpPos);
    this.right.position.x += 0.04;
    this.left.position.copy(this.tmpPos);
    this.left.position.x -= 0.12;
    this.left.position.y += 0.02;
    curl(this.right, closed);
    curl(this.left, closed * 0.85);
    const showPiece = u < 0.84;
    this.piece.visible = showPiece;
    if (showPiece) {
      this.piece.position.copy(this.tmpPos);
      this.piece.position.y -= 0.06;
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
    finger.rotation.x = -1.15 * amount * (0.75 + index * 0.08);
  });
  thumb.rotation.z = 0.8 * amount;
}

function ghostHand(side: number): THREE.Group {
  const mat = new THREE.MeshStandardMaterial({
    color: '#f4efe4',
    emissive: '#e39b3a',
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.4,
    roughness: 0.22,
    metalness: 0.05,
    depthWrite: false,
  });
  const hand = new THREE.Group();
  hand.add(new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.022, 0.1), mat));
  const fingers: THREE.Object3D[] = [];
  for (let i = 0; i < 4; i++) {
    const finger = new THREE.Group();
    const bone = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.014, 0.05), mat);
    bone.position.z = 0.025;
    finger.add(bone);
    finger.position.set(side * (-0.03 + i * 0.02), 0.01, 0.05);
    hand.add(finger);
    fingers.push(finger);
  }
  const thumb = new THREE.Group();
  const thumbBone = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.014, 0.038), mat);
  thumbBone.position.z = 0.016;
  thumb.add(thumbBone);
  thumb.position.set(side * -0.05, 0.008, 0.01);
  hand.add(thumb);
  hand.userData.fingers = fingers;
  hand.userData.thumb = thumb;
  return hand;
}

function ghostPiece(id: string, baked: THREE.BufferGeometry | null): THREE.Group {
  const piece = spawnProp(id, baked);
  piece.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const source = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mesh.material = source.map((mat) => {
      const clone = mat.clone();
      clone.transparent = true;
      clone.opacity = 0.55;
      clone.depthWrite = false;
      clone.userData.shared = false;
      return clone;
    });
  });
  return piece;
}
