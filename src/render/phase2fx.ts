/**
 * Procedural Phase 2 tabletop effects: beacon toss, drop-pod impact,
 * doctrine lever, and drawn attack-arc markers. Original meshes only.
 */
import * as THREE from 'three';
import type { KilnFire } from '../sim/defs.ts';
import { tossArc, type MapPoint } from '../sim/phase2.ts';

const ARC_DOTS = 18;

export class Phase2Fx {
  readonly root = new THREE.Group();
  readonly lever = new THREE.Group();
  private readonly tossLine: THREE.Line;
  private readonly tossGhost: THREE.Mesh;
  private readonly beacon: THREE.Group;
  private readonly pod: THREE.Group;
  private readonly arcDots: THREE.InstancedMesh;
  private readonly heldBeacon: THREE.Mesh;
  private beaconLife = 0;
  private podLife = 0;
  private podFrom = new THREE.Vector3();
  private podTo = new THREE.Vector3();
  private arcLife = 0;
  private arcPoints: MapPoint[] = [];
  private leverAngle = 0;
  private leverTarget = 0;
  private sparkLife = 0;
  private readonly sparks: THREE.Points;
  private time = 0;

  constructor(mapRoot: THREE.Object3D) {
    this.root.name = 'phase2-fx';
    mapRoot.add(this.root);

    const tossGeo = new THREE.BufferGeometry().setFromPoints(
      Array.from({ length: 16 }, () => new THREE.Vector3()),
    );
    this.tossLine = new THREE.Line(
      tossGeo,
      new THREE.LineBasicMaterial({ color: '#ffb14a', transparent: true, opacity: 0.9 }),
    );
    this.tossLine.visible = false;
    this.tossLine.frustumCulled = false;
    this.root.add(this.tossLine);

    this.tossGhost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.22, 0.42, 8),
      new THREE.MeshStandardMaterial({ color: '#ff8a3a', emissive: '#ff6a22', emissiveIntensity: 0.8, roughness: 0.35 }),
    );
    this.tossGhost.visible = false;
    this.root.add(this.tossGhost);

    this.heldBeacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.16, 0.38, 8),
      new THREE.MeshStandardMaterial({ color: '#ffd27a', emissive: '#ff9a3a', emissiveIntensity: 1.1 }),
    );
    this.heldBeacon.visible = false;
    this.root.add(this.heldBeacon);

    this.beacon = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.12, 1.4, 8),
      new THREE.MeshStandardMaterial({ color: '#ff7a32', emissive: '#ff4a18', emissiveIntensity: 1.2, transparent: true, opacity: 0.85 }),
    );
    shaft.position.y = 0.7;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.045, 6, 16),
      new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.8 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.08;
    this.beacon.add(shaft, ring);
    this.beacon.visible = false;
    this.root.add(this.beacon);

    this.pod = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.28, 0.7, 4, 8),
      new THREE.MeshStandardMaterial({ color: '#c9d0d8', metalness: 0.55, roughness: 0.32, emissive: '#ff6a22', emissiveIntensity: 0.35 }),
    );
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.55, 7),
      new THREE.MeshBasicMaterial({ color: '#ffb14a', transparent: true, opacity: 0.85 }),
    );
    flame.position.y = 0.7;
    flame.rotation.x = Math.PI;
    this.pod.add(hull, flame);
    this.pod.visible = false;
    this.root.add(this.pod);

    const dotGeo = new THREE.SphereGeometry(0.16, 8, 6);
    const dotMat = new THREE.MeshBasicMaterial({ color: '#7ef0e4', transparent: true, opacity: 0.85 });
    this.arcDots = new THREE.InstancedMesh(dotGeo, dotMat, ARC_DOTS);
    this.arcDots.count = 0;
    this.arcDots.frustumCulled = false;
    this.root.add(this.arcDots);

    this.lever.name = 'doctrine-lever';
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 0.12, 0.28),
      new THREE.MeshStandardMaterial({ color: '#3a3328', metalness: 0.4, roughness: 0.45 }),
    );
    const arm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.055, 0.72, 8),
      new THREE.MeshStandardMaterial({ color: '#d8a658', metalness: 0.62, roughness: 0.28, emissive: '#6a4810', emissiveIntensity: 0.35 }),
    );
    arm.name = 'lever-arm';
    arm.position.y = 0.38;
    const knob = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 8),
      new THREE.MeshStandardMaterial({ color: '#ffe08a', emissive: '#ffb14a', emissiveIntensity: 0.9 }),
    );
    knob.name = 'lever-knob';
    knob.position.y = 0.76;
    this.lever.add(base, arm, knob);
    this.lever.visible = false;
    this.root.add(this.lever);

    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 3), 3));
    this.sparks = new THREE.Points(
      sparkGeo,
      new THREE.PointsMaterial({ color: '#ffe08a', size: 0.12, transparent: true, opacity: 0.9 }),
    );
    this.sparks.visible = false;
    this.root.add(this.sparks);
  }

  showToss(from: MapPoint, to: MapPoint | null, heldAt?: MapPoint | null): void {
    if (!to) {
      this.tossLine.visible = false;
      this.tossGhost.visible = false;
    } else {
      const samples = tossArc(from, to);
      const pos = this.tossLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < 16; i++) {
        const sample = samples[Math.min(samples.length - 1, Math.round((i / 15) * (samples.length - 1)))]!;
        pos.setXYZ(i, sample.x, sample.y, sample.z);
      }
      pos.needsUpdate = true;
      this.tossLine.visible = true;
      this.tossGhost.visible = true;
      this.tossGhost.position.set(to.x, 0.28, to.z);
    }
    if (heldAt) {
      this.heldBeacon.visible = true;
      this.heldBeacon.position.set(heldAt.x, 1.15, heldAt.z);
    } else {
      this.heldBeacon.visible = false;
    }
  }

  plantBeacon(x: number, z: number): void {
    this.beacon.position.set(x, 0, z);
    this.beacon.visible = true;
    this.beaconLife = 8;
  }

  launchPod(x: number, z: number): void {
    this.podTo.set(x, 0.45, z);
    this.podFrom.set(x + 1.4, 9.5, z - 1.1);
    this.pod.position.copy(this.podFrom);
    this.pod.visible = true;
    this.podLife = 1.15;
  }

  showAttackArc(points: readonly MapPoint[], fade = false): void {
    this.arcPoints = points.map((point) => ({ x: point.x, z: point.z }));
    this.arcLife = fade ? 4.5 : 999;
    this.paintArc(1);
  }

  clearAttackArc(): void {
    this.arcPoints = [];
    this.arcDots.count = 0;
    this.arcLife = 0;
  }

  placeLever(x: number, z: number, fire: KilnFire | null, visible: boolean): void {
    this.lever.visible = visible;
    if (!visible) return;
    this.lever.position.set(x, 0.12, z);
    this.leverTarget = fire === 'lance' ? -0.72 : fire === 'plate' ? 0.72 : 0;
  }

  throwLever(fire: KilnFire | null): void {
    this.leverTarget = fire === 'lance' ? -0.72 : fire === 'plate' ? 0.72 : 0;
    this.sparkLife = 0.35;
    this.sparks.visible = true;
    const pos = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < 24; i++) {
      pos.setXYZ(
        i,
        this.lever.position.x + (Math.random() - 0.5) * 0.5,
        0.7 + Math.random() * 0.5,
        this.lever.position.z + (Math.random() - 0.5) * 0.4,
      );
    }
    pos.needsUpdate = true;
  }

  leverPoint(): { x: number; y: number; z: number } | null {
    if (!this.lever.visible) return null;
    return { x: this.lever.position.x, y: 0.9, z: this.lever.position.z };
  }

  update(dt: number): void {
    this.time += dt;
    this.leverAngle += (this.leverTarget - this.leverAngle) * Math.min(1, dt * 10);
    const arm = this.lever.getObjectByName('lever-arm');
    const knob = this.lever.getObjectByName('lever-knob');
    if (arm) arm.rotation.z = this.leverAngle;
    if (knob) {
      knob.position.x = Math.sin(this.leverAngle) * 0.76;
      knob.position.y = Math.cos(this.leverAngle) * 0.76;
    }
    const glow = this.lever.getObjectByName('lever-knob') as THREE.Mesh | undefined;
    if (glow && glow.material instanceof THREE.MeshStandardMaterial) {
      glow.material.emissiveIntensity = 0.7 + 0.35 * Math.sin(this.time * 4.2);
    }

    if (this.beaconLife > 0) {
      this.beaconLife -= dt;
      this.beacon.visible = this.beaconLife > 0;
      const pulse = 0.7 + 0.3 * Math.sin(this.time * 7);
      this.beacon.scale.setScalar(pulse);
    }

    if (this.podLife > 0) {
      this.podLife -= dt;
      const t = 1 - Math.max(0, this.podLife) / 1.15;
      this.pod.position.lerpVectors(this.podFrom, this.podTo, t * t);
      this.pod.visible = this.podLife > 0;
    }

    if (this.sparkLife > 0) {
      this.sparkLife -= dt;
      (this.sparks.material as THREE.PointsMaterial).opacity = Math.max(0, this.sparkLife / 0.35);
      if (this.sparkLife <= 0) this.sparks.visible = false;
    }

    if (this.arcLife > 0 && this.arcLife < 900) {
      this.arcLife -= dt;
      this.paintArc(Math.max(0, this.arcLife / 4.5));
      if (this.arcLife <= 0) this.clearAttackArc();
    }
  }

  private paintArc(opacity: number): void {
    const dummy = new THREE.Object3D();
    const count = Math.min(ARC_DOTS, this.arcPoints.length);
    this.arcDots.count = count;
    (this.arcDots.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.7 * opacity;
    for (let i = 0; i < count; i++) {
      const point = this.arcPoints[Math.round((i / Math.max(1, count - 1)) * (this.arcPoints.length - 1))]!;
      dummy.position.set(point.x, 0.22, point.z);
      dummy.scale.setScalar(0.7 + 0.3 * opacity);
      dummy.updateMatrix();
      this.arcDots.setMatrixAt(i, dummy.matrix);
    }
    this.arcDots.instanceMatrix.needsUpdate = true;
  }
}
