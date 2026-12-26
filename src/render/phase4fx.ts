/**
 * Procedural Phase 4 signature power effects:
 * - Breach **Rail Barrage**: 3 orbital crimson-gold lance beams + expanding ground shockwave.
 * - Bulwark **Aegis Dome**: translucent geodesic hemisphere + pulsing perimeter ring.
 * Original Three.js geometry only; zero per-frame allocations.
 */
import * as THREE from 'three';
import { DOME_DURATION, type AegisDome } from '../sim/phase4.ts';
import type { Simulation } from '../sim/sim.ts';

interface BarrageFx {
  group: THREE.Group;
  wave: THREE.Mesh;
  left: number;
  duration: number;
}

let cachedHexTex: THREE.CanvasTexture | null = null;
function getDomeHexTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (cachedHexTex) return cachedHexTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(180, 255, 248, 0.72)';
  ctx.lineWidth = 2;
  const r = 16;
  const h = Math.sqrt(3) * r;
  for (let row = -1; row < 6; row++) {
    for (let col = -1; col < 6; col++) {
      const cx = col * r * 1.5;
      const cy = row * h + (col % 2 === 0 ? 0 : h * 0.5);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const px = cx + Math.cos(a) * (r - 1);
        const py = cy + Math.sin(a) * (r - 1);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 3);
  cachedHexTex = tex;
  return tex;
}

export class Phase4Fx {
  readonly root = new THREE.Group();
  private readonly barrages: BarrageFx[] = [];
  private readonly domePool: { group: THREE.Group; shell: THREE.Mesh; ring: THREE.Mesh }[] = [];
  private readonly beamGeo = new THREE.CylinderGeometry(0.18, 0.34, 14, 8);
  private waveGeo = new THREE.RingGeometry(0.82, 1.0, 28);
  private domeGeo = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  private domeRingGeo = new THREE.RingGeometry(0.93, 1.0, 32);
  private time = 0;

  setCurveSmoothness(mult: number): void {
    const m = Math.max(1, Math.min(10, Math.round(mult)));
    const seg = (base: number, max = 256) => Math.min(max, Math.max(3, Math.round(base * m)));
    const nextWave = new THREE.RingGeometry(0.82, 1.0, seg(28));
    const nextDome = new THREE.SphereGeometry(1, seg(16, 96), seg(10, 48), 0, Math.PI * 2, 0, Math.PI / 2);
    const nextDomeRing = new THREE.RingGeometry(0.93, 1.0, seg(32));
    this.waveGeo.dispose();
    this.domeGeo.dispose();
    this.domeRingGeo.dispose();
    this.waveGeo = nextWave;
    this.domeGeo = nextDome;
    this.domeRingGeo = nextDomeRing;
    for (const slot of this.domePool) {
      slot.shell.geometry = nextDome;
      slot.ring.geometry = nextDomeRing;
    }
  }

  constructor(mapRoot: THREE.Object3D) {
    this.root.name = 'phase4-fx';
    mapRoot.add(this.root);

    // Pre-allocate 2 dome slots (max 1 per player) to avoid allocations on Quest 3.
    for (let i = 0; i < 2; i++) {
      const group = new THREE.Group();
      const hexTex = getDomeHexTexture();
      const shell = new THREE.Mesh(
        this.domeGeo,
        new THREE.MeshBasicMaterial({
          color: '#7ef0e4',
          ...(hexTex ? { map: hexTex } : {}),
          transparent: true,
          opacity: 0.28,
          side: THREE.FrontSide,
          depthWrite: false,
        }),
      );
      const ring = new THREE.Mesh(
        this.domeRingGeo,
        new THREE.MeshBasicMaterial({
          color: '#f7cf6a',
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.08;
      group.add(shell, ring);
      group.visible = false;
      group.traverse((o) => { o.raycast = () => {}; });
      this.root.add(group);
      this.domePool.push({ group, shell, ring });
    }
  }

  triggerRailBarrage(x: number, z: number, y = 0.2): void {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    const offsets: [number, number][] = [
      [0, 0],
      [-1.35, 0.9],
      [1.35, -0.8],
    ];
    for (const [ox, oz] of offsets) {
      const beam = new THREE.Mesh(
        this.beamGeo,
        new THREE.MeshBasicMaterial({
          color: ox === 0 ? '#ffe08a' : '#ff5a4a',
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
        }),
      );
      beam.position.set(ox, 7, oz);
      beam.raycast = () => {};
      group.add(beam);
    }
    const wave = new THREE.Mesh(
      this.waveGeo,
      new THREE.MeshBasicMaterial({
        color: '#ff6b4a',
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    wave.rotation.x = -Math.PI / 2;
    wave.position.y = 0.14;
    wave.raycast = () => {};
    group.add(wave);
    this.root.add(group);
    this.barrages.push({ group, wave, left: 1.15, duration: 1.15 });
  }

  update(dt: number, sim: Simulation): void {
    this.time += dt;
    this.syncDomes(sim.aegisDomes, sim);

    for (let i = this.barrages.length - 1; i >= 0; i--) {
      const fx = this.barrages[i]!;
      fx.left -= dt;
      if (fx.left <= 0) {
        this.root.remove(fx.group);
        fx.group.traverse((o) => {
          if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) o.material.dispose();
        });
        this.barrages.splice(i, 1);
        continue;
      }
      const t = 1 - fx.left / fx.duration;
      const fade = 1 - t;
      fx.wave.scale.setScalar(1.0 + t * 4.5);
      (fx.wave.material as THREE.MeshBasicMaterial).opacity = fade * 0.85;
      fx.group.children.forEach((child, idx) => {
        if (idx >= 3 || !(child instanceof THREE.Mesh)) return;
        const mat = child.material as THREE.MeshBasicMaterial;
        mat.opacity = fade * 0.92;
        child.scale.set(1 - t * 0.55, 1, 1 - t * 0.55);
      });
    }
  }

  private syncDomes(domes: readonly AegisDome[], sim: Simulation): void {
    if (cachedHexTex && domes.length > 0) {
      cachedHexTex.offset.y = (this.time * 0.14) % 1;
    }
    for (let i = 0; i < this.domePool.length; i++) {
      const slot = this.domePool[i]!;
      const dome = domes[i];
      if (!dome || dome.left <= 0) {
        slot.group.visible = false;
        continue;
      }
      slot.group.visible = true;
      const y = sim.sampleHeight(dome.x, dome.z);
      slot.group.position.set(dome.x, y, dome.z);
      slot.group.scale.setScalar(dome.radius);
      const frac = Math.min(1, dome.left / Math.min(2.0, DOME_DURATION));
      const pulse = 0.92 + 0.08 * Math.sin(this.time * 4.2);
      (slot.shell.material as THREE.MeshBasicMaterial).opacity = 0.22 * frac * pulse;
      (slot.ring.material as THREE.MeshBasicMaterial).opacity = 0.85 * frac;
    }
  }
}
