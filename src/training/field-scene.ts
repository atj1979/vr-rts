/**
 * All 10 open-air Environmental Field Drills in biome-matched close-up arenas.
 * Shares the exact `TrainingScene` contract with `CarryScene` so `TrainingSession`
 * and `ExampleDemo` ghost guidance work identically across VR, Desktop, and iPhone touch.
 *
 * Ergonomic invariants (matching `rooms.ts`):
 * - Eyes: ~(0, 1.60, 0.14) facing -Z toward (0, 1.38, -0.56)
 * - Field bench surface: y = 1.18, x ∈ [-0.72, 0.72], z ∈ [-0.82, -0.24]
 * - Floating HUD panel sits above at y = 1.94, z = -1.12
 */
import * as THREE from 'three';
import { BIOME_THEMES, type MapId } from '../sim/defs.ts';
import type { DrillMode } from './catalog.ts';
import type { DemoAnchors, DrillEvent, HandSample, PropView } from './carry.ts';
import { fieldDrillMeta, type FieldDrillId, type FieldDrillMeta } from './field-catalog.ts';
import type { TrainingScene } from './scenes.ts';
import type { WorkshopRoom } from './rooms.ts';
import { disposeTree } from './props.ts';

const GRAB_RADIUS = 0.18;
const HIT_RADIUS = 0.17;

interface FieldItem {
  id: string;
  role: 'grabbable' | 'socket';
  obj: THREE.Object3D;
  home: THREE.Vector3;
  holder: string | null;
  done: boolean;
  progress: number;
  primary: boolean;
  group?: string;
}

interface PopFx {
  mesh: THREE.Mesh;
  life: number;
  max: number;
  vy: number;
}

function makeArenaTexture(baseHex: string, accentHex: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  // Subtle concentric strata & regolith grain
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 2;
  for (let r = 24; r < 126; r += 22) {
    ctx.beginPath();
    ctx.arc(128, 128, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 900; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const s = 1 + rand() * 2.4;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.08)';
    ctx.fillRect(x, y, s, s);
  }
  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Open-air biome-matched close-up field arena replacing indoor workshop walls. */
export function buildFieldArena(mapId: MapId, drillId: FieldDrillId): WorkshopRoom {
  const theme = BIOME_THEMES[mapId];
  const group = new THREE.Group();
  group.name = `field-arena-${mapId}-${drillId}`;

  // Ground terrain slab matching the shard, with subtle procedural strata/regolith grain
  const slabTex = makeArenaTexture(theme.mid, theme.propAccent);
  const slabMat = new THREE.MeshStandardMaterial({
    color: slabTex ? '#ffffff' : theme.mid,
    map: slabTex ?? undefined,
    roughness: mapId === 'frost-rift' ? 0.36 : 0.84,
    metalness: mapId === 'frost-rift' ? 0.22 : 0.08,
    flatShading: true,
  });
  const slab = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.38, 0.18, 24), slabMat);
  slab.position.set(0, 1.09, -0.56);
  group.add(slab);

  // Carved stone bezel rim separating playable surface from orbital dropoff
  const bezel = new THREE.Mesh(
    new THREE.TorusGeometry(1.13, 0.032, 6, 36),
    new THREE.MeshStandardMaterial({ color: theme.underHullColor, roughness: 0.72, metalness: 0.24, flatShading: true }),
  );
  bezel.rotation.x = Math.PI / 2;
  bezel.position.set(0, 1.18, -0.56);
  group.add(bezel);

  // Outer lower ring apron so the arena feels carved out of the floating shard
  const apronMat = new THREE.MeshStandardMaterial({
    color: theme.underHullColor,
    roughness: 0.82,
    metalness: 0.16,
    flatShading: true,
  });
  const apron = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 0.86, 0.56, 12), apronMat);
  apron.position.set(0, 0.76, -0.56);
  group.add(apron);

  // Layered framing biome crags pushed outward so foreground props breathe
  const rockMat = new THREE.MeshStandardMaterial({
    color: theme.propColor,
    roughness: mapId === 'frost-rift' ? 0.35 : 0.88,
    metalness: mapId === 'frost-rift' ? 0.22 : 0.1,
    flatShading: true,
  });
  const cragAccentMat = new THREE.MeshStandardMaterial({
    color: theme.propAccent,
    emissive: theme.propAccent,
    emissiveIntensity: 0.25,
    roughness: 0.35,
    metalness: 0.25,
    flatShading: true,
  });
  const rockCoords: [number, number, number, number, number, number][] = [
    [-1.08, 1.38, -1.16, 0.36, 1.5, 0.4],
    [1.06, 1.34, -1.12, 0.34, 1.4, -0.5],
    [-0.78, 1.24, -1.38, 0.25, 1.15, 0.8],
    [0.82, 1.28, -1.34, 0.28, 1.25, -0.7],
  ];
  for (const [rx, ry, rz, s, sy, rot] of rockCoords) {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rockMat);
    r.scale.set(1.12, sy, 0.82);
    r.rotation.y = rot;
    r.position.set(rx, ry, rz);
    group.add(r);
  }
  // Small glowing mineral spires echoing shard biome
  const spireCoords: [number, number, number, number][] = [
    [-0.92, 1.36, -0.96, 0.16],
    [0.94, 1.34, -0.94, 0.14],
  ];
  for (const [sx, sy, sz, h] of spireCoords) {
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.055, h * 2.4, 5), cragAccentMat);
    spire.position.set(sx, sy, sz);
    spire.rotation.z = sx < 0 ? -0.18 : 0.2;
    group.add(spire);
  }

  // Atmospheric gradient orbital sky dome with subtle distant ring band
  const skyUniforms = {
    uHorizon: { value: new THREE.Color(theme.skyHorizon) },
    uZenith: { value: new THREE.Color(theme.skyTop) },
    uGlow: { value: new THREE.Color(theme.rimColor) },
  };
  const backdrop = new THREE.Mesh(
    new THREE.SphereGeometry(5.5, 24, 16),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uHorizon;
        uniform vec3 uZenith;
        uniform vec3 uGlow;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y * 0.85 + 0.15, 0.0, 1.0);
          vec3 col = mix(uHorizon * 1.28 + vec3(0.04, 0.05, 0.08), uZenith * 1.45 + vec3(0.05, 0.07, 0.12), smoothstep(0.0, 0.85, h));
          float band = exp(-pow((vDir.y - 0.12) * 8.0, 2.0));
          col += uGlow * band * 0.24;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  backdrop.position.set(0, 1.45, -0.6);
  group.add(backdrop);

  const glowRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.06, 0.014, 6, 40),
    new THREE.MeshBasicMaterial({ color: theme.propAccent, transparent: true, opacity: 0.48 }),
  );
  glowRing.rotation.x = Math.PI / 2;
  glowRing.position.set(0, 1.186, -0.56);
  group.add(glowRing);

  // Subtle ambient rising motes so the open-air shard feels alive
  const moteGroup = new THREE.Group();
  const moteMat = new THREE.MeshBasicMaterial({ color: theme.propAccent, transparent: true, opacity: 0.55 });
  const motes: { mesh: THREE.Mesh; baseY: number; phase: number; speed: number }[] = [];
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.014, 0), moteMat);
    const a = (i / 14) * Math.PI * 2;
    const rad = 0.65 + (i % 3) * 0.22;
    const baseY = 1.24 + (i % 4) * 0.14;
    m.position.set(Math.cos(a) * rad, baseY, -0.56 + Math.sin(a) * rad * 0.55);
    moteGroup.add(m);
    motes.push({ mesh: m, baseY, phase: i * 1.1, speed: 0.6 + (i % 3) * 0.25 });
  }
  group.add(moteGroup);

  const hemi = new THREE.HemisphereLight(theme.hemiSky, theme.hemiGround, 0.75);
  group.add(hemi);

  const rim = new THREE.DirectionalLight(theme.rimColor, 1.15);
  rim.position.set(-1.5, 2.2, -1.8);
  group.add(rim);

  const key = new THREE.DirectionalLight('#fff4e0', 0.9);
  key.position.set(1.2, 2.6, 1.4);
  group.add(key);

  return {
    group,
    update(elapsed: number) {
      glowRing.material.opacity = 0.34 + Math.sin(elapsed * 2.2) * 0.14;
      for (const m of motes) {
        m.mesh.position.y = m.baseY + Math.sin(elapsed * m.speed + m.phase) * 0.08;
        m.mesh.rotation.y = elapsed * 0.8 + m.phase;
      }
    },
    dispose() {
      disposeTree(group);
    },
  };
}

function makeMat(color: string, emissive = '#000000', emissiveIntensity = 0.2, roughness = 0.45, metalness = 0.35) {
  return new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity, roughness, metalness });
}

function asSceneMeta(meta: FieldDrillMeta) {
  const fakeMode: DrillMode =
    meta.mechanic === 'charge' || meta.mechanic === 'splice'
      ? 'assemble'
      : meta.mechanic === 'valve'
        ? 'pump'
        : meta.mechanic === 'stakes'
          ? 'strike'
          : meta.mechanic === 'dish' || meta.mechanic === 'cipher'
            ? 'align'
            : 'kiln';
  return {
    id: meta.id,
    building: 'foundry' as const,
    title: meta.title,
    mode: fakeMode,
    duration: meta.duration,
    dragPlane: meta.dragPlane,
    instruction: meta.instruction,
    escalation: meta.escalation,
    propId: meta.id,
    socketId: meta.id,
  };
}

export class FieldScene implements TrainingScene {
  readonly id: string;
  readonly meta: ReturnType<typeof asSceneMeta>;
  readonly fieldMeta: FieldDrillMeta;
  readonly root = new THREE.Group();
  instruction: string;
  score = 0;

  private readonly mapId: MapId;
  private readonly items: FieldItem[] = [];
  private readonly events: DrillEvent[] = [];
  private readonly pops: PopFx[] = [];
  private readonly coreGlows: THREE.Mesh[] = [];
  private cooldown = 0;
  private time = 0;
  private escalated = false;
  private waveCount = 0;

  constructor(drillId: FieldDrillId, mapId: MapId = 'shattered-mesa') {
    const meta = fieldDrillMeta(drillId);
    if (!meta) throw new Error(`Unknown field drill ${drillId}`);
    this.id = meta.id;
    this.fieldMeta = meta;
    this.meta = asSceneMeta(meta);
    this.instruction = meta.instruction;
    this.mapId = mapId;
    this.root.name = `field-scene-${drillId}`;
    this.buildMechanic();
  }

  private addItem(item: FieldItem): FieldItem {
    this.items.push(item);
    this.root.add(item.obj);
    return item;
  }

  private pop(pos: THREE.Vector3, color: string): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 });
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), mat);
    m.position.copy(pos);
    this.root.add(m);
    this.pops.push({ mesh: m, life: 0, max: 0.45, vy: 0.55 });
  }

  private award(points: number): void {
    this.score += points;
    this.events.push({ kind: 'score', points, streak: this.score >= 75, mode: this.meta.mode });
  }

  private buildMechanic(): void {
    const theme = BIOME_THEMES[this.mapId];
    const mech = this.fieldMeta.mechanic;

    // 1. SLICE: Cut Overgrowth (detailed plasma cutter + 4 curved organic vines around crystal cluster)
    if (mech === 'slice') {
      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.3, 0.07, 8),
        makeMat(theme.propColor, '#000000', 0, 0.9, 0.08),
      );
      plinth.position.set(0, 1.215, -0.62);
      this.root.add(plinth);

      const cluster = new THREE.Group();
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.11, 0),
        makeMat('#7ef0e4', '#38e8dc', 0.95, 0.14, 0.22),
      );
      crystal.scale.set(0.85, 1.45, 0.85);
      const shardL = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), makeMat('#9efaf0', '#38e8dc', 0.85, 0.15, 0.2));
      shardL.position.set(-0.08, -0.02, 0.02);
      shardL.rotation.z = 0.4;
      const shardR = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), makeMat('#9efaf0', '#38e8dc', 0.85, 0.15, 0.2));
      shardR.position.set(0.08, -0.03, -0.01);
      shardR.rotation.z = -0.35;
      cluster.add(crystal, shardL, shardR);
      cluster.position.set(0, 1.38, -0.62);
      this.root.add(cluster);
      this.coreGlows.push(crystal);

      const cutter = new THREE.Group();
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.13, 8), makeMat('#262e3a', '#000000', 0, 0.72, 0.35));
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.022, 0.046), makeMat('#5a6678', '#000000', 0, 0.38, 0.78));
      guard.position.y = 0.065;
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.028, 0.06, 8), makeMat('#8d9aa8', '#000000', 0, 0.32, 0.85));
      nozzle.position.y = 0.095;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.14, 0.034), makeMat('#ff944d', '#ff5a1f', 1.35));
      blade.position.y = 0.185;
      cutter.add(grip, guard, nozzle, blade);
      cutter.position.set(-0.34, 1.30, -0.44);
      cutter.rotation.z = -0.25;
      this.addItem({ id: 'cutter', role: 'grabbable', obj: cutter, home: cutter.position.clone(), holder: null, done: false, progress: 0, primary: true });

      const vineCurves: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [
        [new THREE.Vector3(-0.24, 1.18, -0.64), new THREE.Vector3(-0.18, 1.38, -0.50), new THREE.Vector3(-0.04, 1.48, -0.58)],
        [new THREE.Vector3(0.24, 1.18, -0.64), new THREE.Vector3(0.18, 1.38, -0.50), new THREE.Vector3(0.04, 1.48, -0.58)],
        [new THREE.Vector3(-0.20, 1.18, -0.56), new THREE.Vector3(-0.14, 1.30, -0.49), new THREE.Vector3(0.02, 1.35, -0.54)],
        [new THREE.Vector3(0.20, 1.18, -0.56), new THREE.Vector3(0.14, 1.30, -0.49), new THREE.Vector3(-0.02, 1.35, -0.54)],
      ];
      vineCurves.forEach(([p0, p1, p2], i) => {
        const vineGroup = new THREE.Group();
        const curve = new THREE.QuadraticBezierCurve3(p0.clone().sub(p1), new THREE.Vector3(0, 0, 0), p2.clone().sub(p1));
        const stem = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 10, 0.017, 6, false),
          makeMat('#6e2f5c', '#40183a', 0.25, 0.65, 0.15),
        );
        const node = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.032, 0),
          makeMat('#ff7ad9', '#ff40c0', 1.1, 0.22, 0.2),
        );
        vineGroup.add(stem, node);
        vineGroup.position.copy(p1);
        this.addItem({ id: `vine-${i}`, role: 'socket', obj: vineGroup, home: vineGroup.position.clone(), holder: null, done: false, progress: 0, primary: i === 0 });
      });
      return;
    }

    // 2. CHARGE: Plant 3 breaching charges clearly IN FRONT of boulder + T-handle detonator
    if (mech === 'charge') {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 0), makeMat(theme.propColor, '#000000', 0, 0.9, 0.1));
      rock.scale.set(1.55, 0.92, 0.62);
      rock.position.set(0, 1.36, -0.82);
      this.root.add(rock);
      this.coreGlows.push(rock);

      const slots: [number, number, number][] = [
        [-0.2, 1.36, -0.58],
        [0, 1.44, -0.58],
        [0.2, 1.36, -0.58],
      ];
      slots.forEach(([x, y, z], i) => {
        const sock = new THREE.Mesh(
          new THREE.TorusGeometry(0.06, 0.014, 6, 16),
          makeMat('#ffb14a', '#ff7a18', 0.9),
        );
        sock.position.set(x, y, z);
        this.addItem({ id: `seam-${i}`, role: 'socket', obj: sock, home: sock.position.clone(), holder: null, done: false, progress: 0, primary: i === 0, group: 'seam' });

        const charge = new THREE.Group();
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.065, 0.055), makeMat('#e85d2a', '#ff6420', 0.45, 0.42, 0.45));
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.014, 0.058), makeMat('#ffe066', '#cc9000', 0.4));
        const led = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), makeMat('#ff3b30', '#ff3b30', 1.4));
        led.position.set(0.025, 0.036, 0.02);
        charge.add(body, stripe, led);
        charge.position.set(-0.36 + i * 0.14, 1.215, -0.40);
        this.addItem({ id: `charge-${i}`, role: 'grabbable', obj: charge, home: charge.position.clone(), holder: null, done: false, progress: 0, primary: i === 0, group: 'charge' });
      });

      const det = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.1), makeMat('#586474', '#141c24', 0.2, 0.5, 0.35));
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.08, 6), makeMat('#c8cfd8', '#000000', 0, 0.3, 0.85));
      stem.position.y = 0.08;
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.028, 0.032), makeMat('#ff4438', '#ff2214', 1.0));
      handle.position.y = 0.12;
      det.add(box, stem, handle);
      det.position.set(0.36, 1.225, -0.42);
      this.addItem({ id: 'detonator', role: 'socket', obj: det, home: det.position.clone(), holder: null, done: false, progress: 0, primary: false, group: 'detonator' });
      return;
    }

    // 3. DIG: Excavator scoop + 3 layered biome mounds hiding crystal pods
    if (mech === 'dig') {
      const scoop = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.22, 6), makeMat('#c89c52', '#000000', 0, 0.45, 0.6));
      const grip = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 6, 10), makeMat('#262e3a'));
      grip.position.y = 0.11;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.12), makeMat('#7c8c9e', '#000000', 0, 0.35, 0.78));
      blade.position.set(0, -0.095, 0.04);
      blade.rotation.x = 0.22;
      scoop.add(shaft, grip, blade);
      scoop.position.set(-0.38, 1.32, -0.42);
      this.addItem({ id: 'scoop', role: 'grabbable', obj: scoop, home: scoop.position.clone(), holder: null, done: false, progress: 0, primary: true });

      const xs = [-0.22, 0, 0.22];
      xs.forEach((x, i) => {
        const pod = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), makeMat('#7ef0e4', '#38e8dc', 0.9));
        pod.position.set(x, 1.24, -0.56);
        this.root.add(pod);
        this.coreGlows.push(pod);

        const mound = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.125, 0),
          makeMat(theme.propColor, '#000000', 0, 0.92, 0.05),
        );
        mound.scale.set(1.15, 0.7, 1.0);
        mound.position.set(x, 1.24, -0.54);
        this.addItem({ id: `mound-${i}`, role: 'socket', obj: mound, home: mound.position.clone(), holder: null, done: false, progress: 0, primary: i === 0 });
      });
      return;
    }

    // 4. VALVE: Flanged wellhead, seated brass collar, and mounted pressure lever stanchion
    if (mech === 'valve') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.29, 0.04, 12), makeMat('#2f3640', '#000000', 0, 0.55, 0.72));
      base.position.set(-0.1, 1.2, -0.58);
      this.root.add(base);
      const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.24, 10), makeMat('#3a2a24', '#ff5a1f', 0.45, 0.62, 0.55));
      vent.position.set(-0.1, 1.32, -0.58);
      this.root.add(vent);
      const nozzleGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.02, 10), makeMat('#ffae42', '#ff6420', 1.2));
      nozzleGlow.position.set(-0.1, 1.44, -0.58);
      this.root.add(nozzleGlow);
      this.coreGlows.push(vent);

      const capSock = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.018, 6, 18), makeMat('#ffb14a', '#ff7a18', 0.9));
      capSock.rotation.x = Math.PI / 2;
      capSock.position.set(-0.1, 1.465, -0.58);
      this.addItem({ id: 'vent-seat', role: 'socket', obj: capSock, home: capSock.position.clone(), holder: null, done: false, progress: 0, primary: true, group: 'seat' });

      const collar = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.145, 0.075, 10), makeMat('#c89c52', '#442c08', 0.25, 0.35, 0.82));
      const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.022, 10), makeMat('#8d6844', '#000000', 0, 0.42, 0.78));
      flange.position.y = -0.025;
      collar.add(ring, flange);
      collar.position.set(-0.42, 1.225, -0.44);
      this.addItem({ id: 'collar', role: 'grabbable', obj: collar, home: collar.position.clone(), holder: null, done: false, progress: 0, primary: true, group: 'collar' });

      // Stanchion frame behind lever & green gauge
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.06), makeMat('#627286', '#16202c', 0.25, 0.48, 0.35));
      post.position.set(0.28, 1.35, -0.58);
      this.root.add(post);

      const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.22, 8), makeMat('#6fe6dc', '#28c4b8', 0.7, 0.3, 0.55));
      lever.rotation.z = Math.PI / 2;
      lever.position.set(0.28, 1.44, -0.52);
      this.addItem({ id: 'valve-lever', role: 'grabbable', obj: lever, home: lever.position.clone(), holder: null, done: false, progress: 0, primary: false, group: 'lever' });

      const stop = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.048, 0.08), makeMat('#45f086', '#22d062', 0.95));
      stop.position.set(0.28, 1.24, -0.52);
      this.addItem({ id: 'green-zone', role: 'socket', obj: stop, home: stop.position.clone(), holder: null, done: false, progress: 0, primary: false, group: 'green' });
      return;
    }

    // 5. CIPHER: 3 concentric glowing Aegis rings sized cleanly inside viewport + 12 o'clock chevron
    if (mech === 'cipher') {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.05, 8), makeMat('#2f3640', '#000000', 0, 0.5, 0.75));
      stand.position.set(0, 1.205, -0.60);
      this.root.add(stand);
      const chevron = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.055, 3), makeMat('#ffe066', '#ffb84d', 1.1));
      chevron.rotation.z = Math.PI;
      chevron.position.set(0, 1.78, -0.60);
      this.root.add(chevron);

      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), makeMat('#ffe066', '#e6b15a', 1.05));
      core.position.set(0, 1.46, -0.60);
      this.root.add(core);
      this.coreGlows.push(core);

      const radii = [0.15, 0.21, 0.27];
      radii.forEach((r, i) => {
        const ring = new THREE.Group();
        const torus = new THREE.Mesh(new THREE.TorusGeometry(r, 0.017, 6, 24), makeMat('#7ef0e4', '#3ad0c4', 0.72));
        const notch = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.06, 0.036), makeMat('#ffe066', '#ffb84d', 1.05));
        notch.position.set(0, r, 0);
        ring.add(torus, notch);
        ring.rotation.z = (i + 1) * 1.1;
        ring.position.set(0, 1.46, -0.60);
        this.addItem({ id: `ring-${i}`, role: 'socket', obj: ring, home: ring.position.clone(), holder: null, done: false, progress: ring.rotation.z, primary: i === 0 });
      });
      return;
    }

    // 6. SPLICE: Dormant Aegis Warden armored torso plate behind 2 color-coded cables + starter core
    if (mech === 'splice') {
      const torso = new THREE.Group();
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.44, 0.10), makeMat('#56687d', '#1c2b3a', 0.35, 0.52, 0.32));
      const plateL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.12), makeMat('#d4aa5a', '#442c08', 0.35, 0.4, 0.35));
      plateL.position.set(-0.34, 0.12, 0.02);
      const plateR = plateL.clone();
      plateR.position.x = 0.34;
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.042, 0.02), makeMat('#7ef0e4', '#38e8dc', 0.9));
      visor.position.set(0, 0.26, 0.05);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.10), makeMat('#6a7c92', '#1c2b3a', 0.25, 0.48, 0.32));
      head.position.set(0, 0.27, 0);
      torso.add(chassis, plateL, plateR, head, visor);
      torso.position.set(0, 1.40, -0.70);
      this.root.add(torso);

      const colors: [string, string][] = [
        ['#7ef0e4', '#28e0d0'],
        ['#ffe066', '#e6a028'],
      ];
      colors.forEach(([col, em], i) => {
        const y = 1.50 - i * 0.16;
        const lead = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), makeMat(col, em, 0.9));
        lead.position.set(-0.28, y, -0.48);
        this.addItem({ id: `lead-${i}`, role: 'grabbable', obj: lead, home: lead.position.clone(), holder: null, done: false, progress: 0, primary: i === 0, group: `c${i}` });

        const term = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.015, 6, 14), makeMat(col, em, 0.9));
        term.position.set(0.22, y, -0.58);
        this.addItem({ id: `term-${i}`, role: 'socket', obj: term, home: term.position.clone(), holder: null, done: false, progress: 0, primary: i === 0, group: `c${i}` });
      });
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.068, 0), makeMat('#45f086', '#22d062', 1.0));
      core.position.set(-0.34, 1.24, -0.38);
      this.addItem({ id: 'starter-core', role: 'grabbable', obj: core, home: core.position.clone(), holder: null, done: false, progress: 0, primary: false, group: 'core' });
      const cradle = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.016, 6, 14), makeMat('#45f086', '#22d062', 0.85));
      cradle.position.set(0, 1.38, -0.58);
      this.addItem({ id: 'core-cradle', role: 'socket', obj: cradle, home: cradle.position.clone(), holder: null, done: false, progress: 0, primary: false, group: 'core' });
      return;
    }

    // 7. RIVETS: Torch 4 glowing orange thermal rivets, then pull fusion cell out
    if (mech === 'rivets') {
      const hatch = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.06), makeMat('#3a424e', '#101620', 0.2, 0.4, 0.78));
      hatch.position.set(0, 1.38, -0.56);
      this.root.add(hatch);
      this.coreGlows.push(hatch);

      const torch = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.22, 6), makeMat('#ff8040', '#ff5a1f', 1.1));
      torch.position.set(-0.38, 1.3, -0.4);
      this.addItem({ id: 'torch', role: 'grabbable', obj: torch, home: torch.position.clone(), holder: null, done: false, progress: 0, primary: true, group: 'tool' });

      const corners: [number, number][] = [[-0.16, 1.5], [0.16, 1.5], [-0.16, 1.26], [0.16, 1.26]];
      corners.forEach(([x, y], i) => {
        const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.06, 6), makeMat('#ff9438', '#ff5e12', 1.0));
        rivet.rotation.x = Math.PI / 2;
        rivet.position.set(x, y, -0.52);
        this.addItem({ id: `rivet-${i}`, role: 'socket', obj: rivet, home: rivet.position.clone(), holder: null, done: false, progress: 0, primary: i === 0, group: 'rivet' });
      });

      const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.16, 8), makeMat('#7ef0e4', '#3ad0c4', 0.95));
      cell.position.set(0, 1.38, -0.56);
      cell.visible = false;
      this.addItem({ id: 'fusion-cell', role: 'grabbable', obj: cell, home: cell.position.clone(), holder: null, done: false, progress: 0, primary: false, group: 'cell' });
      return;
    }

    // 8. WELD: Weld 2 anchor clamps, then pull tension lever
    if (mech === 'weld') {
      const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.032, 0.22, 6), makeMat('#6fe6dc', '#28e0d0', 1.0));
      torch.position.set(-0.38, 1.3, -0.4);
      this.addItem({ id: 'welder', role: 'grabbable', obj: torch, home: torch.position.clone(), holder: null, done: false, progress: 0, primary: true, group: 'tool' });

      const clamps: [number, number, number][] = [[-0.18, 1.26, -0.54], [0.16, 1.26, -0.54]];
      clamps.forEach(([x, y, z], i) => {
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.08), makeMat('#ffb14a', '#ff7a18', 0.85));
        seam.position.set(x, y, z);
        this.addItem({ id: `clamp-${i}`, role: 'socket', obj: seam, home: seam.position.clone(), holder: null, done: false, progress: 0, primary: i === 0, group: 'clamp' });
      });

      const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.22, 8), makeMat('#45f086', '#22d062', 0.8));
      lever.position.set(0.36, 1.34, -0.46);
      this.addItem({ id: 'tension-lever', role: 'socket', obj: lever, home: lever.position.clone(), holder: null, done: false, progress: 0, primary: false, group: 'lever' });
      return;
    }

    // 9. STAKES: Seismic mallet + 3 glowing seismic stakes
    if (mech === 'stakes') {
      const mallet = new THREE.Group();
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.22, 6), makeMat('#8d6844'));
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.08), makeMat('#c89c52', '#442c08', 0.2, 0.35, 0.85));
      head.position.y = 0.12;
      mallet.add(handle, head);
      mallet.position.set(-0.38, 1.3, -0.4);
      this.addItem({ id: 'mallet', role: 'grabbable', obj: mallet, home: mallet.position.clone(), holder: null, done: false, progress: 0, primary: true });

      [-0.18, 0.04, 0.26].forEach((x, i) => {
        const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.048, 0.28, 6), makeMat('#45f086', '#28d068', 0.8));
        stake.position.set(x, 1.34, -0.54);
        this.addItem({ id: `stake-${i}`, role: 'socket', obj: stake, home: stake.position.clone(), holder: null, done: false, progress: 0, primary: i === 0 });
      });
      return;
    }

    // 10. DISH: Tilt parabolic survey dish into green lock ring
    const dish = new THREE.Group();
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.08, 0.12, 12), makeMat('#b8d2e6', '#3a8c92', 0.3, 0.3, 0.72));
    const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.22, 6), makeMat('#7ef0e4', '#3ad0c4', 0.9));
    feed.position.y = 0.16;
    dish.add(bowl, feed);
    dish.position.set(-0.18, 1.38, -0.52);
    this.addItem({ id: 'dish', role: 'grabbable', obj: dish, home: dish.position.clone(), holder: null, done: false, progress: 0, primary: true });

    const targets: [number, number, number][] = [
      [0.2, 1.54, -0.58],
      [-0.22, 1.58, -0.62],
      [0.14, 1.46, -0.62],
    ];
    targets.forEach(([x, y, z], i) => {
      const beacon = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.018, 6, 14), makeMat('#45f086', '#28e070', 0.95));
      beacon.position.set(x, y, z);
      beacon.visible = i === 0;
      this.addItem({ id: `band-${i}`, role: 'socket', obj: beacon, home: beacon.position.clone(), holder: null, done: false, progress: 0, primary: i === 0 });
    });
  }

  private nextOpen(role: 'grabbable' | 'socket', group?: string): FieldItem | undefined {
    return this.items.find((it) => it.role === role && !it.done && (group === undefined || it.group === group));
  }

  private resetWave(): void {
    this.waveCount++;
    for (const it of this.items) {
      if (it.role === 'socket') {
        it.done = false;
        it.progress = 0;
        it.obj.visible = true;
        it.obj.position.copy(it.home);
        if (this.fieldMeta.mechanic === 'cipher') {
          it.obj.rotation.z = (this.waveCount + 1) * 1.15;
          it.progress = it.obj.rotation.z;
        }
      } else if (this.fieldMeta.mechanic === 'charge' || this.fieldMeta.mechanic === 'splice') {
        it.done = false;
        it.holder = null;
        it.obj.position.copy(it.home);
      }
    }
    if (this.fieldMeta.mechanic === 'dish') {
      this.items.filter((it) => it.role === 'socket').forEach((it, i) => { it.obj.visible = i === 0; });
    }
    if (this.fieldMeta.mechanic === 'rivets') {
      const cell = this.items.find((it) => it.id === 'fusion-cell');
      if (cell) {
        cell.obj.visible = false;
        cell.done = false;
        cell.obj.position.copy(cell.home);
      }
    }
  }

  update(dt: number, hands: readonly HandSample[], elapsed: number, duration: number): void {
    this.time += dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (!this.escalated && elapsed >= duration * 0.5) {
      this.escalated = true;
      this.instruction = this.fieldMeta.escalation;
    }

    for (const g of this.coreGlows) {
      g.rotation.y += dt * 0.8;
    }

    // Animate pop particles
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i];
      p.life += dt;
      if (p.life >= p.max) {
        this.root.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.pops.splice(i, 1);
        continue;
      }
      p.mesh.position.y += p.vy * dt;
      const f = 1 - p.life / p.max;
      p.mesh.scale.setScalar(f);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = f;
    }

    // Handle grabbing and moving grabbables
    for (const h of hands) {
      const holding = this.items.find((it) => it.holder === h.id);
      if (holding) {
        if (h.releaseDown || !h.grabHeld) {
          holding.holder = null;
        } else {
          holding.obj.position.lerp(h.position, Math.min(1, dt * 22));
        }
        continue;
      }
      if (h.grabDown || h.grabHeld) {
        let best: FieldItem | null = null;
        let bestDist = GRAB_RADIUS;
        for (const it of this.items) {
          if (it.role !== 'grabbable' || it.done || !it.obj.visible || it.holder) continue;
          const d = it.obj.position.distanceTo(h.position);
          if (d < bestDist) {
            bestDist = d;
            best = it;
          }
        }
        if (best) best.holder = h.id;
      }
    }

    // Run mechanic-specific completion logic (works with held tool OR direct hand touch for easy touch/VR play!)
    const mech = this.fieldMeta.mechanic;
    const activePoints: THREE.Vector3[] = hands.filter((h) => h.grabHeld || h.grabDown).map((h) => h.position);
    for (const it of this.items) {
      if (it.role === 'grabbable' && it.holder) activePoints.push(it.obj.position);
    }

    if (mech === 'slice' && this.cooldown <= 0) {
      for (const vine of this.items) {
        if (vine.role !== 'socket' || vine.done) continue;
        if (activePoints.some((pt) => pt.distanceTo(vine.obj.position) < HIT_RADIUS)) {
          vine.done = true;
          vine.obj.visible = false;
          this.pop(vine.obj.position, '#7ef0e4');
          this.award(25);
          this.cooldown = 0.14;
          break;
        }
      }
      if (!this.nextOpen('socket')) this.resetWave();
    } else if (mech === 'charge' && this.cooldown <= 0) {
      for (const ch of this.items.filter((it) => it.group === 'charge' && !it.done)) {
        const sock = this.items.find((it) => it.group === 'seam' && !it.done && it.obj.position.distanceTo(ch.obj.position) < HIT_RADIUS);
        if (sock) {
          sock.done = true;
          ch.done = true;
          ch.holder = null;
          ch.obj.position.copy(sock.obj.position);
          this.pop(sock.obj.position, '#ffb14a');
          this.award(20);
          this.cooldown = 0.12;
          break;
        }
      }
      const seamsLeft = this.items.some((it) => it.group === 'seam' && !it.done);
      const det = this.items.find((it) => it.id === 'detonator');
      if (!seamsLeft && det && !det.done && activePoints.some((pt) => pt.distanceTo(det.obj.position) < HIT_RADIUS)) {
        det.done = true;
        this.pop(new THREE.Vector3(0, 1.38, -0.56), '#ff6a28');
        this.award(40);
        this.cooldown = 0.3;
        this.resetWave();
      }
    } else if (mech === 'dig' && this.cooldown <= 0) {
      for (const mound of this.items) {
        if (mound.role !== 'socket' || mound.done) continue;
        if (activePoints.some((pt) => pt.distanceTo(mound.obj.position) < HIT_RADIUS)) {
          mound.progress += 0.52;
          mound.obj.scale.multiplyScalar(0.72);
          this.pop(mound.obj.position, BIOME_THEMES[this.mapId].mid);
          this.cooldown = 0.18;
          if (mound.progress >= 1) {
            mound.done = true;
            mound.obj.visible = false;
            this.award(25);
          }
          break;
        }
      }
      if (!this.nextOpen('socket')) {
        for (const it of this.items) {
          if (it.role === 'socket') it.obj.scale.set(1.15, 0.72, 1.0);
        }
        this.resetWave();
      }
    } else if (mech === 'valve' && this.cooldown <= 0) {
      const collar = this.items.find((it) => it.id === 'collar');
      const seat = this.items.find((it) => it.id === 'vent-seat');
      if (collar && seat && !seat.done && collar.obj.position.distanceTo(seat.obj.position) < HIT_RADIUS) {
        seat.done = true;
        collar.done = true;
        collar.holder = null;
        collar.obj.position.copy(seat.obj.position);
        this.pop(seat.obj.position, '#7ef0e4');
        this.award(30);
        this.cooldown = 0.2;
      }
      const green = this.items.find((it) => it.id === 'green-zone');
      const lever = this.items.find((it) => it.id === 'valve-lever');
      if (seat?.done && green && lever && lever.obj.position.distanceTo(green.obj.position) < HIT_RADIUS) {
        this.pop(green.obj.position, '#45f086');
        this.award(25);
        lever.holder = null;
        lever.obj.position.copy(lever.home);
        this.cooldown = 0.28;
      }
    } else if (mech === 'cipher' && this.cooldown <= 0) {
      for (const ring of this.items) {
        if (ring.role !== 'socket' || ring.done) continue;
        if (activePoints.some((pt) => pt.distanceTo(ring.obj.position) < 0.34)) {
          ring.obj.rotation.z = 0;
          ring.done = true;
          this.pop(ring.obj.position, '#ffe066');
          this.award(35);
          this.cooldown = 0.22;
          break;
        }
      }
      if (!this.nextOpen('socket')) this.resetWave();
    } else if (mech === 'splice' && this.cooldown <= 0) {
      for (const grp of ['c0', 'c1']) {
        const lead = this.items.find((it) => it.role === 'grabbable' && it.group === grp && !it.done);
        const term = this.items.find((it) => it.role === 'socket' && it.group === grp && !it.done);
        if (lead && term && lead.obj.position.distanceTo(term.obj.position) < HIT_RADIUS) {
          lead.done = true;
          term.done = true;
          lead.holder = null;
          lead.obj.position.copy(term.obj.position);
          this.pop(term.obj.position, '#7ef0e4');
          this.award(30);
          this.cooldown = 0.16;
        }
      }
      const leadsDone = !this.items.some((it) => (it.group === 'c0' || it.group === 'c1') && !it.done);
      const core = this.items.find((it) => it.id === 'starter-core');
      const cradle = this.items.find((it) => it.id === 'core-cradle');
      if (leadsDone && core && cradle && !cradle.done && core.obj.position.distanceTo(cradle.obj.position) < HIT_RADIUS) {
        core.done = true;
        cradle.done = true;
        core.holder = null;
        core.obj.position.copy(cradle.obj.position);
        this.pop(cradle.obj.position, '#45f086');
        this.award(40);
        this.cooldown = 0.25;
        this.resetWave();
      }
    } else if (mech === 'rivets' && this.cooldown <= 0) {
      for (const riv of this.items.filter((it) => it.group === 'rivet' && !it.done)) {
        if (activePoints.some((pt) => pt.distanceTo(riv.obj.position) < HIT_RADIUS)) {
          riv.done = true;
          riv.obj.visible = false;
          this.pop(riv.obj.position, '#ff8040');
          this.award(20);
          this.cooldown = 0.14;
          break;
        }
      }
      const rivLeft = this.items.some((it) => it.group === 'rivet' && !it.done);
      const cell = this.items.find((it) => it.id === 'fusion-cell');
      if (!rivLeft && cell && !cell.done) {
        cell.obj.visible = true;
        if (cell.obj.position.distanceTo(cell.home) > 0.18 || activePoints.some((pt) => pt.distanceTo(cell.obj.position) < HIT_RADIUS)) {
          cell.done = true;
          cell.holder = null;
          this.pop(cell.obj.position, '#7ef0e4');
          this.award(30);
          this.cooldown = 0.3;
          this.resetWave();
        }
      }
    } else if (mech === 'weld' && this.cooldown <= 0) {
      for (const cl of this.items.filter((it) => it.group === 'clamp' && !it.done)) {
        if (activePoints.some((pt) => pt.distanceTo(cl.obj.position) < HIT_RADIUS)) {
          cl.done = true;
          (cl.obj as THREE.Mesh).material = makeMat('#7ef0e4', '#3ad0c4', 0.9);
          this.pop(cl.obj.position, '#7ef0e4');
          this.award(30);
          this.cooldown = 0.18;
          break;
        }
      }
      const clampsDone = !this.items.some((it) => it.group === 'clamp' && !it.done);
      const lever = this.items.find((it) => it.id === 'tension-lever');
      if (clampsDone && lever && !lever.done && activePoints.some((pt) => pt.distanceTo(lever.obj.position) < HIT_RADIUS)) {
        lever.done = true;
        this.pop(lever.obj.position, '#45f086');
        this.award(40);
        this.cooldown = 0.3;
        this.resetWave();
      }
    } else if (mech === 'stakes' && this.cooldown <= 0) {
      for (const stake of this.items) {
        if (stake.role !== 'socket' || stake.done) continue;
        if (activePoints.some((pt) => pt.distanceTo(stake.obj.position) < HIT_RADIUS)) {
          stake.progress += 0.55;
          stake.obj.position.y -= 0.06;
          this.pop(stake.obj.position, '#45f086');
          this.cooldown = 0.2;
          if (stake.progress >= 1) {
            stake.done = true;
            this.award(30);
          }
          break;
        }
      }
      if (!this.nextOpen('socket')) this.resetWave();
    } else if (mech === 'dish' && this.cooldown <= 0) {
      const band = this.nextOpen('socket');
      const dish = this.items.find((it) => it.id === 'dish');
      if (band && dish) {
        band.obj.visible = true;
        if (dish.obj.position.distanceTo(band.obj.position) < 0.22 || activePoints.some((pt) => pt.distanceTo(band.obj.position) < HIT_RADIUS)) {
          band.done = true;
          band.obj.visible = false;
          this.pop(band.obj.position, '#45f086');
          this.award(35);
          this.cooldown = 0.25;
          const next = this.nextOpen('socket');
          if (next) next.obj.visible = true;
          else this.resetWave();
        }
      }
    }
  }

  snapshot(): PropView[] {
    return this.items.map((it) => ({
      id: it.id,
      role: it.role,
      x: it.obj.position.x,
      y: it.obj.position.y,
      z: it.obj.position.z,
      held: it.holder !== null,
      filled: it.done,
      primary: it.primary,
    }));
  }

  demoAnchors(): DemoAnchors {
    const tool = this.nextOpen('grabbable') ?? this.items.find((it) => it.role === 'grabbable');
    const target = this.nextOpen('socket') ?? this.items.find((it) => it.role === 'socket');
    return {
      from: (tool?.obj.position ?? new THREE.Vector3(-0.34, 1.32, -0.44)).clone(),
      to: (target?.obj.position ?? new THREE.Vector3(0, 1.34, -0.54)).clone(),
    };
  }

  drainEvents(): DrillEvent[] {
    const out = this.events.slice();
    this.events.length = 0;
    return out;
  }

  dispose(): void {
    disposeTree(this.root);
  }
}

export function createFieldScene(drillId: FieldDrillId, mapId: MapId = 'shattered-mesa'): TrainingScene {
  return new FieldScene(drillId, mapId);
}
