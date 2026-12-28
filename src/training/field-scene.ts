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
import { attachMicroDetail, getBiomeMesoMaps } from '../render/detail-maps.ts';
import type { DrillMode } from './catalog.ts';
import type { DemoAnchors, DrillEvent, HandSample, PropView } from './carry.ts';
import { fieldDrillMeta, type FieldAudioCue, type FieldDrillId, type FieldDrillMeta, type FieldMechanic } from './field-catalog.ts';

function defaultFieldCue(mech: FieldMechanic): FieldAudioCue {
  if (mech === 'rivets') return 'rivet';
  if (mech === 'stakes') return 'stake';
  if (mech === 'cipher-timing') return 'cipher';
  return mech;
}
import type { TrainingScene } from './scenes.ts';
import type { WorkshopRoom } from './rooms.ts';
import { disposeTree } from './props.ts';

const GRAB_RADIUS = 0.22;
const HIT_RADIUS = 0.17;
const VALVE_HINGE = new THREE.Vector3(0.28, 1.34, -0.55);
const VALVE_ARM_LEN = 0.13;
const VALVE_Y_MIN = 1.22;
const VALVE_Y_MAX = 1.46;
const VALVE_HOME_Y = 1.44;
const CIPHER_CENTER = new THREE.Vector3(0, 1.46, -0.60);
const CIPHER_RADII = [0.27, 0.20, 0.13] as const;
const DISH_PIVOT = new THREE.Vector3(-0.18, 1.38, -0.52);
const _zAxis = new THREE.Vector3(0, 0, 1);
const _yAxis = new THREE.Vector3(0, 1, 0);
const _armDir = new THREE.Vector3();
const _tmpA = new THREE.Vector3();
const _tmpB = new THREE.Vector3();

function normalizeAngle(a: number): number {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}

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
  vx: number;
  vy: number;
  vz: number;
  spin: number;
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

  // Ground terrain slab matching the shard, with subtle procedural strata/regolith grain + cached PBR normal/roughness
  const meso = typeof document !== 'undefined' ? getBiomeMesoMaps(theme.groundStyle) : null;
  const slabTex = makeArenaTexture(theme.mid, theme.propAccent);
  const slabMat = new THREE.MeshStandardMaterial({
    color: slabTex ? '#ffffff' : theme.mid,
    ...(slabTex ? { map: slabTex } : {}),
    ...(meso ? { normalMap: meso.normal, normalScale: new THREE.Vector2(0.95, 0.95), roughnessMap: meso.roughness } : {}),
    roughness: mapId === 'frost-rift' ? 0.36 : 0.84,
    metalness: mapId === 'frost-rift' ? 0.22 : 0.08,
    flatShading: true,
  });
  if (meso) attachMicroDetail(slabMat, theme.detailMode, meso.height, 0.02);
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
    ...(meso ? { normalMap: meso.normal, normalScale: new THREE.Vector2(0.85, 0.85), roughnessMap: meso.roughness } : {}),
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

  // 6 small biome scatter pebbles nestled around the arena rim
  const pebbleCoords: [number, number, number, number][] = [
    [-0.78, 1.195, -0.34, 0.048],
    [-0.64, 1.195, -0.82, 0.042],
    [0.72, 1.195, -0.32, 0.052],
    [0.68, 1.195, -0.88, 0.046],
    [-0.28, 1.195, -0.94, 0.038],
    [0.36, 1.195, -0.96, 0.044],
  ];
  for (const [px, py, pz, s] of pebbleCoords) {
    const p = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rockMat);
    p.scale.set(1.25, 0.55, 0.95);
    p.position.set(px, py, pz);
    p.rotation.y = px * 3.1;
    group.add(p);
  }

  // Distant tilted orbital megastructure ring arc + 4 floating shard silhouettes behind crags
  const orbitalRing = new THREE.Mesh(
    new THREE.TorusGeometry(3.4, 0.045, 6, 48, Math.PI * 0.72),
    new THREE.MeshBasicMaterial({ color: theme.propAccent, transparent: true, opacity: 0.36 }),
  );
  orbitalRing.position.set(0.2, 1.45, -2.2);
  orbitalRing.rotation.set(Math.PI * 0.38, 0.18, 0.58);
  group.add(orbitalRing);

  const farShards: { mesh: THREE.Mesh; baseY: number; phase: number }[] = [];
  const farShardMat = new THREE.MeshStandardMaterial({
    color: theme.underHullColor,
    emissive: theme.skyHorizon,
    emissiveIntensity: 0.42,
    roughness: 0.85,
    metalness: 0.12,
    flatShading: true,
  });
  const farCoords: [number, number, number, number][] = [
    [-2.1, 2.05, -3.2, 0.28],
    [2.25, 1.9, -3.4, 0.32],
    [-1.4, 2.45, -3.8, 0.22],
    [1.45, 2.38, -3.6, 0.24],
  ];
  farCoords.forEach(([fx, fy, fz, fs], i) => {
    const sh = new THREE.Mesh(new THREE.DodecahedronGeometry(fs, 0), farShardMat);
    sh.scale.set(1.45, 0.58, 1.1);
    sh.position.set(fx, fy, fz);
    sh.rotation.set(0.18 * i, i * 0.9, 0.12);
    group.add(sh);
    farShards.push({ mesh: sh, baseY: fy, phase: i * 1.6 });
  });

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
      orbitalRing.rotation.z = 0.58 + Math.sin(elapsed * 0.18) * 0.04;
      for (const sh of farShards) {
        sh.mesh.position.y = sh.baseY + Math.sin(elapsed * 0.45 + sh.phase) * 0.08;
      }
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
        : meta.mechanic === 'stakes' || meta.mechanic === 'dig'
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
  private readonly steamRings: { mesh: THREE.Mesh; phase: number; baseY: number }[] = [];
  private readonly localPos = new THREE.Vector3();
  private boulderMesh: THREE.Object3D | null = null;
  private boulderPulse = 0;
  private valveArm: THREE.Mesh | null = null;
  private valveNeedle: THREE.Group | null = null;
  private valvePressure = 0;
  private valveSteamMat: THREE.MeshBasicMaterial | null = null;
  private plungerHandle: THREE.Object3D | null = null;
  private plungerPressT = 0;
  private chargeSnapLock = new Set<string>();
  private chargeDetonateT = 0;
  private toolHalo: THREE.Mesh | null = null;
  private digHalos: THREE.Mesh[] = [];
  private cipherBeam: THREE.Mesh | null = null;
  private cipherBracketMat: THREE.MeshBasicMaterial | null = null;
  private cipherRingHolder: string | null = null;
  private cipherRingIndex = 0;
  private cipherCelebrateT = 0;
  private cipherMissFlash = 0;
  private dishBeam: THREE.Mesh | null = null;
  private dishYoke: THREE.Group | null = null;
  private dishLockT = 0;
  private weldCable: THREE.Mesh | null = null;
  private readonly weldCableAnchor = new THREE.Vector3(0.41, 1.28, -0.58);
  private weldRodMesh: THREE.Mesh | null = null;
  private weldArcFlash: THREE.Group | null = null;
  private weldGuide: THREE.Group | null = null;
  private weldSeamMarkerGroup: THREE.Group | null = null;
  private weldBeads: {
    x: number;
    mesh: THREE.Mesh;
    mat: THREE.MeshStandardMaterial;
    fill: number;
    heat: number;
    driftSum: number;
    samples: number;
  }[] = [];
  private weldAligned = false;
  private weldSparkT = 0;
  private weldAudioT = 0;
  private weldInspectT = 0;
  private readonly _weldTip = new THREE.Vector3();
  private readonly _weldButt = new THREE.Vector3();
  private spliceCables: { mesh: THREE.Mesh; anchor: THREE.Vector3; leadId: string }[] = [];
  private rivetHatch: THREE.Mesh | null = null;
  private wardenVisorMat: THREE.MeshStandardMaterial | null = null;
  private sliceBugs: {
    item: FieldItem;
    angle: number;
    speed: number;
    radius: number;
    baseY: number;
    wingL: THREE.Mesh;
    wingR: THREE.Mesh;
  }[] = [];
  private hiddenResource: THREE.Group | null = null;
  private hiddenResourceKind: 'shard' | 'flux' | 'cinder' = 'shard';
  private hiddenRevealT = 0;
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

  private pop(pos: THREE.Vector3, color: string, count = 6, spread = 1.0): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + this.time * 2.3;
      const spd = (0.32 + (i % 3) * 0.16) * spread;
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
      const size = i % 2 === 0 ? 0.036 : 0.024;
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(size * Math.min(1.5, spread), 0), mat);
      m.position.copy(pos);
      this.root.add(m);
      this.pops.push({
        mesh: m,
        life: 0,
        max: 0.42 + (i % 3) * 0.1,
        vx: Math.cos(a) * spd,
        vy: (0.48 + (i % 2) * 0.28) * spread,
        vz: Math.sin(a) * spd * 0.7,
        spin: 6 + i * 2,
      });
    }
  }

  private award(points: number, cue?: FieldAudioCue): void {
    this.score += points;
    this.events.push({
      kind: 'score',
      points,
      streak: this.score >= 75,
      mode: this.meta.mode,
      fieldCue: cue ?? defaultFieldCue(this.fieldMeta.mechanic),
    });
  }

  private buildMechanic(): void {
    const theme = BIOME_THEMES[this.mapId];
    const mech = this.fieldMeta.mechanic;

    // 1. SLICE: Clear Brush (swat 4 buzzing bugs -> grab Frontier Machete -> hack 4 dense brush clumps -> reveal random resource)
    if (mech === 'slice') {
      const meso = typeof document !== 'undefined' ? getBiomeMesoMaps(theme.groundStyle) : null;
      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(0.29, 0.36, 0.075, 10),
        new THREE.MeshStandardMaterial({
          color: '#3f3224',
          ...(meso ? { normalMap: meso.normal, normalScale: new THREE.Vector2(0.85, 0.85), roughnessMap: meso.roughness } : {}),
          roughness: 0.92,
          metalness: 0.06,
        }),
      );
      plinth.position.set(0, 1.215, -0.62);
      this.root.add(plinth);
      const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.014, 5, 18), makeMat('#4b7548', '#1d3a1c', 0.15, 0.8, 0.12));
      collarRing.rotation.x = Math.PI / 2;
      collarRing.position.set(0, 1.25, -0.62);
      this.root.add(collarRing);

      // Hidden mystery resource buried inside the brush thicket
      const resGroup = new THREE.Group();
      resGroup.position.set(0, 1.32, -0.62);
      resGroup.scale.setScalar(0.25);
      this.root.add(resGroup);
      this.hiddenResource = resGroup;
      this.setSliceHiddenResource(this.hiddenResourceKind);

      // Frontier Machete (wrapped handle, brass cross-guard, heavy curved steel blade)
      const machete = new THREE.Group();
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.13, 8), makeMat('#4d3320', '#000000', 0, 0.82, 0.12));
      const pommel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.022, 8), makeMat('#d4aa5a', '#442c08', 0.25, 0.35, 0.6));
      pommel.position.y = -0.07;
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.022, 0.036), makeMat('#d4aa5a', '#442c08', 0.25, 0.35, 0.65));
      guard.position.y = 0.07;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.23, 0.056), makeMat('#a8b4c4', '#182430', 0.18, 0.28, 0.88));
      blade.position.set(0, 0.19, 0.008);
      blade.rotation.x = -0.08;
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.22, 0.016), makeMat('#e2f6ff', '#8ee6ff', 0.72, 0.18, 0.65));
      edge.position.set(0, 0.19, 0.036);
      edge.rotation.x = -0.08;
      machete.add(grip, pommel, guard, blade, edge);
      machete.position.set(-0.36, 1.30, -0.42);
      machete.rotation.z = -0.22;
      this.addItem({ id: 'cutter', role: 'grabbable', obj: machete, home: machete.position.clone(), holder: null, done: false, progress: 0, primary: true, group: 'machete' });

      // Stage 2: 4 dense leafy brush clusters shielding the hidden resource
      const brushCoords: [number, number, number, number][] = [
        [-0.17, 1.34, -0.53, 0.35],
        [0.17, 1.34, -0.53, -0.35],
        [-0.13, 1.44, -0.64, 0.18],
        [0.13, 1.44, -0.64, -0.18],
      ];
      brushCoords.forEach(([x, y, z, yaw], i) => {
        const bush = new THREE.Group();
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.024, 0.18, 5), makeMat('#4d3b28', '#000000', 0, 0.9, 0.05));
        stem.rotation.z = i % 2 === 0 ? -0.25 : 0.25;
        bush.add(stem);
        const leafMatA = makeMat('#3a8244', '#16381c', 0.18, 0.76, 0.06);
        const leafMatB = makeMat('#54a85a', '#1e4a22', 0.22, 0.7, 0.06);
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2 + yaw;
          const frond = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.2, 4), k % 2 === 0 ? leafMatA : leafMatB);
          frond.rotation.x = 0.85;
          frond.rotation.y = a;
          frond.position.set(Math.sin(a) * 0.06, 0.04 + (k % 2) * 0.03, Math.cos(a) * 0.06);
          bush.add(frond);
        }
        const clump = new THREE.Mesh(new THREE.DodecahedronGeometry(0.072, 0), leafMatA);
        clump.scale.set(1.2, 0.85, 1.0);
        clump.position.y = 0.05;
        bush.add(clump);
        bush.position.set(x, y, z);
        this.addItem({ id: `vine-${i}`, role: 'socket', obj: bush, home: bush.position.clone(), holder: null, done: false, progress: 0, primary: i === 0, group: 'brush' });
      });

      // Stage 1: 4 buzzing iridescent bugs orbiting over the brush thicket
      this.sliceBugs = [];
      for (let i = 0; i < 4; i++) {
        const bug = new THREE.Group();
        const body = new THREE.Mesh(new THREE.SphereGeometry(0.032, 7, 6), makeMat('#243028', '#ffe066', 0.25, 0.35, 0.5));
        body.scale.set(0.85, 0.85, 1.45);
        const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.007, 4, 10), makeMat('#ffe066', '#ffb84d', 1.1));
        stripe.position.z = -0.005;
        const eyeMat = makeMat('#ff5c38', '#ff3b14', 1.2);
        const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.008, 5, 5), eyeMat);
        eyeL.position.set(-0.014, 0.01, 0.036);
        const eyeR = eyeL.clone();
        eyeR.position.x = 0.014;
        const wingMat = new THREE.MeshBasicMaterial({ color: '#c8f6ff', transparent: true, opacity: 0.72, side: THREE.DoubleSide });
        const wingL = new THREE.Mesh(new THREE.PlaneGeometry(0.072, 0.028), wingMat);
        wingL.position.set(-0.038, 0.022, -0.004);
        const wingR = new THREE.Mesh(new THREE.PlaneGeometry(0.072, 0.028), wingMat);
        wingR.position.set(0.038, 0.022, -0.004);
        bug.add(body, stripe, eyeL, eyeR, wingL, wingR);

        const angle = (i / 4) * Math.PI * 2;
        const radius = 0.16 + (i % 2) * 0.08;
        const baseY = 1.48 + (i % 2) * 0.07;
        bug.position.set(Math.cos(angle) * radius, baseY, -0.5 + Math.sin(angle) * 0.08);
        const item = this.addItem({ id: `bug-${i}`, role: 'socket', obj: bug, home: bug.position.clone(), holder: null, done: false, progress: 0, primary: i === 0, group: 'bug' });
        this.sliceBugs.push({
          item,
          angle,
          speed: (i % 2 === 0 ? 1 : -1) * (1.25 + i * 0.2),
          radius,
          baseY,
          wingL,
          wingR,
        });
      }
      return;
    }

    // 2. CHARGE: Layered ore boulder with glowing mineral fissures, foreground seams, and wired detonator
    if (mech === 'charge') {
      const meso = typeof document !== 'undefined' ? getBiomeMesoMaps(theme.groundStyle) : null;
      const boulderGroup = new THREE.Group();
      const boulderGeo = new THREE.DodecahedronGeometry(0.26, 1);
      const bPos = boulderGeo.getAttribute('position');
      const bNorm = new Float32Array(bPos.count * 3);
      for (let i = 0; i < bPos.count; i++) {
        const px = bPos.getX(i);
        const py = bPos.getY(i);
        const pz = bPos.getZ(i);
        const inv = 1 / Math.max(1e-6, Math.hypot(px, py, pz));
        bNorm[i * 3] = px * inv;
        bNorm[i * 3 + 1] = py * inv;
        bNorm[i * 3 + 2] = pz * inv;
      }
      boulderGeo.setAttribute('normal', new THREE.BufferAttribute(bNorm, 3));
      const boulderMat = new THREE.MeshStandardMaterial({
        color: theme.propColor,
        ...(meso
          ? {
              map: meso.albedo,
              normalMap: meso.normal,
              normalScale: new THREE.Vector2(0.75, 0.75),
              roughnessMap: meso.roughness,
              displacementMap: meso.height,
              displacementScale: 0.04,
              displacementBias: -0.02,
            }
          : {}),
        roughness: 0.9,
        metalness: 0.08,
      });
      if (meso) attachMicroDetail(boulderMat, theme.detailMode, meso.height, 0.02);
      const rock = new THREE.Mesh(boulderGeo, boulderMat);
      rock.scale.set(1.55, 0.92, 0.62);
      const fissure = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.025, 0.24),
        makeMat('#ffae42', '#ff6418', 1.1),
      );
      fissure.rotation.z = 0.24;
      fissure.position.set(0, 0.02, 0.06);
      boulderGroup.add(rock, fissure);
      boulderGroup.position.set(0, 1.36, -0.82);
      this.root.add(boulderGroup);
      this.boulderMesh = boulderGroup;

      const slots: [number, number, number][] = [
        [-0.2, 1.36, -0.58],
        [0, 1.44, -0.58],
        [0.2, 1.36, -0.58],
      ];
      slots.forEach(([x, y, z], i) => {
        const sock = new THREE.Mesh(
          new THREE.TorusGeometry(0.06, 0.014, 6, 16),
          makeMat('#ffb14a', '#ff7a18', 0.95),
        );
        sock.position.set(x, y, z);
        this.addItem({ id: `seam-${i}`, role: 'socket', obj: sock, home: sock.position.clone(), holder: null, done: false, progress: 0, primary: i === 0, group: 'seam' });

        const charge = new THREE.Group();
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.066, 0.056), makeMat('#e85d2a', '#ff6420', 0.45, 0.42, 0.35));
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.015, 0.06), makeMat('#ffe066', '#cc9000', 0.45));
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.014, 0.04), makeMat('#5a6878', '#141c24', 0.2, 0.45, 0.35));
        cap.position.y = 0.038;
        const led = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), makeMat('#ff3b30', '#ff3b30', 1.45));
        led.position.set(0.025, 0.038, 0.02);
        charge.add(body, stripe, cap, led);
        charge.position.set(-0.36 + i * 0.14, 1.215, -0.40);
        this.addItem({ id: `charge-${i}`, role: 'grabbable', obj: charge, home: charge.position.clone(), holder: null, done: false, progress: 0, primary: i === 0, group: 'charge' });
      });

      const det = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.095, 0.11), makeMat('#586474', '#141c24', 0.22, 0.5, 0.35));
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.136, 0.016, 0.116), makeMat('#d4aa5a', '#442c08', 0.25, 0.38, 0.45));
      trim.position.y = 0.042;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.085, 6), makeMat('#c8cfd8', '#1c2430', 0.15, 0.3, 0.5));
      stem.position.y = 0.085;
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.028, 0.032), makeMat('#ff4438', '#ff2214', 1.05));
      handle.position.y = 0.125;
      this.plungerHandle = handle;
      det.add(box, trim, stem, handle);
      det.position.set(0.36, 1.225, -0.42);
      this.addItem({ id: 'detonator', role: 'socket', obj: det, home: det.position.clone(), holder: null, done: false, progress: 0, primary: false, group: 'detonator' });

      const wireCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(0.31, 1.20, -0.44),
        new THREE.Vector3(0.16, 1.19, -0.50),
        new THREE.Vector3(0.08, 1.24, -0.58),
      );
      const wire = new THREE.Mesh(new THREE.TubeGeometry(wireCurve, 10, 0.008, 5, false), makeMat('#ffae42', '#cc6208', 0.5));
      this.root.add(wire);
      return;
    }

    // 3. DIG: Excavation tray, sweep arrows, scoop + 3 layered biome mounds with peeking glowing crystal pods
    if (mech === 'dig') {
      const tray = new THREE.Mesh(
        new THREE.BoxGeometry(0.72, 0.03, 0.28),
        makeMat('#28323e', '#000000', 0, 0.78, 0.35),
      );
      tray.position.set(0, 1.195, -0.54);
      this.root.add(tray);
      // Subtle glowing chevron arrows along the front lip indicating left <-> right sweeping motion
      const chevMat = new THREE.MeshBasicMaterial({ color: '#7ef0e4', transparent: true, opacity: 0.72, depthWrite: false });
      for (const cx of [-0.11, 0, 0.11]) {
        const chev = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.045, 3), chevMat);
        chev.rotation.z = -Math.PI / 2;
        chev.position.set(cx, 1.22, -0.39);
        this.root.add(chev);
      }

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

      this.digHalos = [];
      const xs = [-0.22, 0, 0.22];
      xs.forEach((x, i) => {
        // Taller glowing crystal pod so its cyan apex visibly peeks above the dirt mound!
        const pod = new THREE.Mesh(new THREE.OctahedronGeometry(0.082, 0), makeMat('#7ef0e4', '#38e8dc', 1.05));
        pod.scale.set(0.95, 1.38, 0.95);
        pod.position.set(x, 1.255, -0.56);
        this.root.add(pod);
        this.coreGlows.push(pod);

        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(0.11, 0.012, 6, 18),
          new THREE.MeshBasicMaterial({ color: '#7ef0e4', transparent: true, opacity: 0.7, depthWrite: false }),
        );
        halo.rotation.x = Math.PI / 2;
        halo.position.set(x, 1.215, -0.54);
        this.root.add(halo);
        this.digHalos.push(halo);

        const mound = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.12, 0),
          makeMat(theme.propColor, '#000000', 0, 0.92, 0.05),
        );
        mound.scale.set(1.12, 0.66, 0.98);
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

      // Steam rings rising from wellhead nozzle (tint cyan once collar caps the vent)
      const steamMat = new THREE.MeshBasicMaterial({ color: '#ffd9b0', transparent: true, opacity: 0.38, depthWrite: false });
      this.valveSteamMat = steamMat;
      for (let i = 0; i < 3; i++) {
        const sr = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.014, 5, 16), steamMat);
        sr.rotation.x = Math.PI / 2;
        sr.position.set(-0.1, 1.48 + i * 0.11, -0.58);
        this.root.add(sr);
        this.steamRings.push({ mesh: sr, phase: i * 0.33, baseY: 1.48 });
      }

      const capSock = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.018, 6, 18), makeMat('#ffb14a', '#ff7a18', 0.9));
      capSock.rotation.x = Math.PI / 2;
      capSock.position.set(-0.1, 1.465, -0.58);
      this.addItem({ id: 'vent-seat', role: 'socket', obj: capSock, home: capSock.position.clone(), holder: null, done: false, progress: 0, primary: true, group: 'seat' });

      const collar = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.145, 0.075, 10), makeMat('#d4aa5a', '#442c08', 0.32, 0.36, 0.42));
      const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.158, 0.158, 0.024, 10), makeMat('#9c7442', '#261808', 0.18, 0.42, 0.4));
      flange.position.y = -0.025;
      for (const side of [-1, 1]) {
        const lug = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.028, 0.032), makeMat('#627286', '#16202c', 0.2, 0.45, 0.35));
        lug.position.set(side * 0.16, 0.01, 0);
        collar.add(lug);
      }
      collar.add(ring, flange);
      collar.position.set(-0.42, 1.225, -0.44);
      this.addItem({ id: 'collar', role: 'grabbable', obj: collar, home: collar.position.clone(), holder: null, done: false, progress: 0, primary: true, group: 'collar' });

      // Manifold pipe bridging wellhead to valve stanchion so the assembly reads as one machine
      const manifold = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.036, 0.40, 10),
        makeMat('#5b6774', '#141c24', 0.18, 0.48, 0.62),
      );
      manifold.rotation.z = Math.PI / 2;
      manifold.position.set(0.09, 1.28, -0.58);
      this.root.add(manifold);

      // Stanchion frame + brass pivot hub + circular pressure gauge dial behind lever & green gauge
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.36, 0.068), makeMat('#627286', '#16202c', 0.25, 0.48, 0.35));
      post.position.set(0.28, 1.36, -0.58);
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.044, 0.048, 0.042, 12),
        makeMat('#d4aa5a', '#442c08', 0.28, 0.36, 0.48),
      );
      hub.rotation.x = Math.PI / 2;
      hub.position.copy(VALVE_HINGE);
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.026, 14), makeMat('#d4aa5a', '#442c08', 0.28, 0.36, 0.4));
      dial.rotation.x = Math.PI / 2;
      dial.position.set(0.28, 1.56, -0.55);
      const face = new THREE.Mesh(new THREE.CircleGeometry(0.044, 14), makeMat('#1b2e3a', '#45f086', 0.55));
      face.position.set(0.28, 1.56, -0.535);
      const needlePivot = new THREE.Group();
      needlePivot.position.set(0.28, 1.56, -0.53);
      const needleBar = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.036, 0.006), makeMat('#ff5a3c', '#ff3d1a', 1.0));
      needleBar.position.y = 0.014;
      needlePivot.add(needleBar);
      needlePivot.rotation.z = 1.1;
      this.valveNeedle = needlePivot;
      this.root.add(post, hub, dial, face, needlePivot);

      // Pivoting arm rod connecting VALVE_HINGE to the T-bar valve handle
      const armGeo = new THREE.CylinderGeometry(0.013, 0.015, 1, 8);
      armGeo.rotateX(Math.PI / 2);
      const arm = new THREE.Mesh(armGeo, makeMat('#9ba8b6', '#18222d', 0.16, 0.32, 0.68));
      this.valveArm = arm;
      this.root.add(arm);

      // Compact T-bar handle permanently constrained to the hinge arc
      const lever = new THREE.Group();
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.20, 8), makeMat('#6fe6dc', '#28c4b8', 0.7, 0.3, 0.55));
      grip.rotation.z = Math.PI / 2;
      const capMat = makeMat('#d4aa5a', '#442c08', 0.24, 0.36, 0.5);
      const capL = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.022, 8), capMat);
      capL.rotation.z = Math.PI / 2;
      capL.position.x = -0.10;
      const capR = capL.clone();
      capR.position.x = 0.10;
      const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.044, 0.044), capMat);
      lever.add(grip, capL, capR, sleeve);
      const homeZ = VALVE_HINGE.z + Math.sqrt(Math.max(0.002, VALVE_ARM_LEN * VALVE_ARM_LEN - (VALVE_HOME_Y - VALVE_HINGE.y) ** 2));
      lever.position.set(VALVE_HINGE.x, VALVE_HOME_Y, homeZ);
      this.addItem({ id: 'valve-lever', role: 'grabbable', obj: lever, home: lever.position.clone(), holder: null, done: false, progress: 0, primary: false, group: 'lever' });

      const stop = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.048, 0.08), makeMat('#45f086', '#22d062', 0.95));
      stop.position.set(VALVE_HINGE.x, 1.24, -0.47);
      this.addItem({ id: 'green-zone', role: 'socket', obj: stop, home: stop.position.clone(), holder: null, done: false, progress: 0, primary: false, group: 'green' });
      this.syncValveArm();
      return;
    }

    // 5. CIPHER (A = rotatable dial turning, B = spinning safe-cracker timing lock)
    if (mech === 'cipher' || mech === 'cipher-timing') {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.05, 8), makeMat('#2f3640', '#000000', 0, 0.5, 0.75));
      stand.position.set(0, 1.205, -0.60);
      this.root.add(stand);

      const chevron = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.06, 3), makeMat('#ffe066', '#ffb84d', 1.2));
      chevron.rotation.z = Math.PI;
      chevron.position.set(0, 1.79, -0.60);
      this.root.add(chevron);

      const sightline = new THREE.Mesh(
        new THREE.BoxGeometry(0.008, 0.30, 0.006),
        new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.45 }),
      );
      sightline.position.set(0, 1.62, -0.59);
      this.root.add(sightline);

      if (mech === 'cipher-timing') {
        const bracketMat = new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.72, side: THREE.DoubleSide });
        this.cipherBracketMat = bracketMat;
        const winArc = new THREE.Mesh(new THREE.RingGeometry(0.29, 0.325, 16, 1, Math.PI / 2 - 0.32, 0.64), bracketMat);
        winArc.position.set(0, 1.46, -0.585);
        this.root.add(winArc);
      }

      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.072, 0), makeMat('#ffe066', '#e6b15a', 1.1));
      core.position.copy(CIPHER_CENTER);
      this.root.add(core);
      this.coreGlows.push(core);

      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.04, 0.75, 10),
        new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.85, depthWrite: false }),
      );
      beam.position.set(0, 1.84, -0.60);
      beam.visible = false;
      this.root.add(beam);
      this.cipherBeam = beam;

      // Outer (0) -> Middle (1) -> Inner (2)
      CIPHER_RADII.forEach((r, i) => {
        const ring = new THREE.Group();
        const torus = new THREE.Mesh(
          new THREE.TorusGeometry(r, 0.017, 6, 28),
          makeMat('#245864', '#163844', 0.45, 0.35, 0.45),
        );
        torus.name = 'ring-torus';
        const notch = new THREE.Mesh(
          new THREE.BoxGeometry(0.056, 0.072, 0.042),
          makeMat('#ffe066', '#ffb84d', 1.2),
        );
        notch.name = 'ring-notch';
        notch.position.set(0, r, 0.008);
        ring.add(torus, notch);
        const startAng = (i % 2 === 0 ? 1 : -1) * (1.25 + i * 0.55);
        ring.rotation.z = startAng;
        ring.position.copy(CIPHER_CENTER);
        this.addItem({ id: `ring-${i}`, role: 'socket', obj: ring, home: ring.position.clone(), holder: null, done: false, progress: startAng, primary: i === 0 });
      });
      this.cipherRingIndex = 0;
      this.cipherRingHolder = null;
      this.paintCipherRings();
      return;
    }

    // 6. SPLICE: Detailed Dormant Aegis Warden armored bust behind 2 color-coded cables + starter core
    if (mech === 'splice') {
      const torso = new THREE.Group();
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.44, 0.11), makeMat('#56687d', '#1c2b3a', 0.35, 0.52, 0.32));
      const chestBevel = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.30, 0.05), makeMat('#64778d', '#1c2b3a', 0.25, 0.48, 0.35));
      chestBevel.position.set(0, -0.02, 0.06);
      const gorget = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.065, 8), makeMat('#d4aa5a', '#442c08', 0.32, 0.4, 0.38));
      gorget.position.set(0, 0.22, 0.02);
      const plateL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.14), makeMat('#d4aa5a', '#442c08', 0.35, 0.4, 0.35));
      plateL.position.set(-0.35, 0.12, 0.02);
      plateL.rotation.z = 0.14;
      const plateR = plateL.clone();
      plateR.position.x = 0.35;
      plateR.rotation.z = -0.14;
      const visorMat = makeMat('#3a7e78', '#28e0d0', 0.45);
      this.wardenVisorMat = visorMat;
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.044, 0.022), visorMat);
      visor.position.set(0, 0.25, 0.06);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.11), makeMat('#6a7c92', '#1c2b3a', 0.25, 0.48, 0.32));
      head.position.set(0, 0.26, 0);
      torso.add(chassis, chestBevel, gorget, plateL, plateR, head, visor);
      torso.position.set(0, 1.34, -0.70);
      this.root.add(torso);

      const colors: [string, string][] = [
        ['#7ef0e4', '#28e0d0'],
        ['#ffe066', '#e6a028'],
      ];
      colors.forEach(([col, em], i) => {
        const y = 1.50 - i * 0.16;
        const anchor = new THREE.Vector3(-0.36, y, -0.56);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.05, 8), makeMat('#5a6878', '#141c24', 0.2, 0.45, 0.5));
        post.rotation.x = Math.PI / 2;
        post.position.copy(anchor);
        this.root.add(post);

        const lead = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), makeMat(col, em, 0.9));
        lead.position.set(-0.28, y, -0.48);
        this.addItem({ id: `lead-${i}`, role: 'grabbable', obj: lead, home: lead.position.clone(), holder: null, done: false, progress: 0, primary: i === 0, group: `c${i}` });

        const cableGeo = new THREE.CylinderGeometry(0.011, 0.011, 1, 6);
        cableGeo.rotateX(Math.PI / 2);
        const cable = new THREE.Mesh(cableGeo, makeMat(col, em, 0.55));
        this.root.add(cable);
        this.spliceCables.push({ mesh: cable, anchor, leadId: `lead-${i}` });

        const term = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.015, 6, 14), makeMat(col, em, 0.9));
        term.position.set(0.22, y, -0.58);
        this.addItem({ id: `term-${i}`, role: 'socket', obj: term, home: term.position.clone(), holder: null, done: false, progress: 0, primary: i === 0, group: `c${i}` });
      });
      this.syncSpliceCables();
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.068, 0), makeMat('#45f086', '#22d062', 1.0));
      core.position.set(-0.34, 1.24, -0.38);
      this.addItem({ id: 'starter-core', role: 'grabbable', obj: core, home: core.position.clone(), holder: null, done: false, progress: 0, primary: false, group: 'core' });
      const cradle = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.016, 6, 14), makeMat('#45f086', '#22d062', 0.85));
      cradle.position.set(0, 1.38, -0.58);
      this.addItem({ id: 'core-cradle', role: 'socket', obj: cradle, home: cradle.position.clone(), holder: null, done: false, progress: 0, primary: false, group: 'core' });
      return;
    }

    // 7. RIVETS: Torch 4 glowing orange thermal rivets, pop stationary hatch off, then pull fusion cell out
    if (mech === 'rivets') {
      const hatch = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.06), makeMat('#3a424e', '#101620', 0.2, 0.4, 0.78));
      hatch.name = 'rivet-hatch';
      hatch.position.set(0, 1.38, -0.56);
      this.root.add(hatch);
      this.rivetHatch = hatch;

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
      this.coreGlows.push(cell);
      this.addItem({ id: 'fusion-cell', role: 'grabbable', obj: cell, home: cell.position.clone(), holder: null, done: false, progress: 0, primary: false, group: 'cell' });
      return;
    }

    // 8. WELD: Fit-up anchor bracket flush against baseplate + stick arc weld seam + grade output
    if (mech === 'weld') {
      const steelMat = makeMat('#424c58', '#0e141c', 0.14, 0.45, 0.78);
      const darkMat = makeMat('#2b323c', '#000000', 0, 0.58, 0.65);
      const brassMat = makeMat('#d4aa5a', '#442c08', 0.24, 0.35, 0.65);
      const chevronMat = makeMat('#7ef0e4', '#28e0d0', 0.95);

      // Fixed Anchor Baseplate + rear Tether Cable Drum (bolted at z = -0.63)
      const baseGroup = new THREE.Group();
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.14), steelMat);
      baseGroup.add(plate);
      for (const bx of [-0.17, 0.17]) {
        for (const bz of [-0.045, 0.045]) {
          const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.016, 6), brassMat);
          bolt.position.set(bx, 0.036, bz);
          baseGroup.add(bolt);
        }
      }
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.18, 12), darkMat);
      drum.rotation.z = Math.PI / 2;
      drum.position.set(0, 0.05, -0.1);
      baseGroup.add(drum);
      const cableSpan = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.42, 8), darkMat);
      cableSpan.rotation.x = Math.PI / 2.2;
      cableSpan.position.set(0, 0.08, -0.32);
      baseGroup.add(cableSpan);
      for (const cx of [-0.09, 0.09]) {
        const chev = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.032, 3), chevronMat);
        chev.rotation.x = Math.PI / 2;
        chev.position.set(cx, 0.035, 0.065);
        baseGroup.add(chev);
      }
      baseGroup.position.set(0, 1.23, -0.63);
      this.root.add(baseGroup);

      // Field Arc Welder Power Box on right bench
      const boxGroup = new THREE.Group();
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.15, 0.16), makeMat('#d49e2a', '#3b2406', 0.18, 0.42, 0.35));
      const face = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.015), darkMat);
      face.position.set(0, 0, 0.076);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.01, 6, 6), makeMat('#45f086', '#22d062', 1.25));
      led.position.set(0.04, 0.025, 0.085);
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.016, 10), brassMat);
      dial.rotation.x = Math.PI / 2;
      dial.position.set(-0.025, 0.01, 0.086);
      const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.024, 8), brassMat);
      lug.rotation.x = Math.PI / 2;
      lug.position.set(-0.05, -0.02, 0.088);
      boxGroup.add(chassis, face, led, dial, lug);
      boxGroup.position.set(0.46, 1.29, -0.62);
      this.root.add(boxGroup);
      this.weldCableAnchor.set(0.41, 1.27, -0.53);

      // Stage 1: Glowing cyan fit-up outline guide (target socket)
      const guide = new THREE.Group();
      const guideMat = new THREE.MeshBasicMaterial({ color: '#7ef0e4', transparent: true, opacity: 0.72, depthWrite: false });
      const gFront = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.01, 0.012), guideMat);
      gFront.position.set(0, 0.005, 0.06);
      const gLeft = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.01, 0.12), guideMat);
      gLeft.position.set(-0.19, 0.005, 0);
      const gRight = gLeft.clone();
      gRight.position.x = 0.19;
      guide.add(gFront, gLeft, gRight);
      guide.position.set(0, 1.21, -0.50);
      this.weldGuide = guide;
      this.addItem({ id: 'fit-target', role: 'socket', obj: guide, home: guide.position.clone(), holder: null, done: false, progress: 0, primary: true, group: 'fit' });

      // Stage 1: Loose Anchor Bracket with twin clevis ears, cross-pin & matching alignment chevrons
      const bracket = new THREE.Group();
      const bPlate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.06, 0.12), steelMat);
      const earL = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.08, 0.07), steelMat);
      earL.position.set(-0.08, 0.065, 0.01);
      const earR = earL.clone();
      earR.position.x = 0.08;
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.21, 8), brassMat);
      pin.rotation.z = Math.PI / 2;
      pin.position.set(0, 0.075, 0.01);
      for (const cx of [-0.09, 0.09]) {
        const chev = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.032, 3), chevronMat);
        chev.rotation.x = -Math.PI / 2;
        chev.position.set(cx, 0.035, -0.055);
        bracket.add(chev);
      }
      bracket.add(bPlate, earL, earR, pin);
      bracket.position.set(-0.1, 1.24, -0.34);
      bracket.rotation.y = 0.22;
      this.addItem({ id: 'anchor-bracket', role: 'grabbable', obj: bracket, home: bracket.position.clone(), holder: null, done: false, progress: 0, primary: true, group: 'bracket' });

      // Stage 2: V-groove seam guide strip + 10 raised cooling weld beads (revealed once aligned)
      const seamGroup = new THREE.Group();
      seamGroup.visible = false;
      const groove = new THREE.Mesh(
        new THREE.BoxGeometry(0.37, 0.012, 0.022),
        new THREE.MeshBasicMaterial({ color: '#ffb14a', transparent: true, opacity: 0.72, depthWrite: false }),
      );
      groove.position.set(0, 1.268, -0.56);
      seamGroup.add(groove);
      this.weldBeads = [];
      for (let i = 0; i < 10; i++) {
        const bx = -0.162 + i * 0.036;
        const mat = new THREE.MeshStandardMaterial({
          color: '#c8d6e4',
          emissive: '#ff7a18',
          emissiveIntensity: 0,
          roughness: 0.28,
          metalness: 0.78,
        });
        const bead = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), mat);
        bead.scale.set(1.25, 0.72, 1.05);
        bead.position.set(bx, 1.27, -0.56);
        bead.visible = false;
        seamGroup.add(bead);
        this.weldBeads.push({ x: bx, mesh: bead, mat, fill: 0, heat: 0, driftSum: 0, samples: 0 });
      }
      this.weldSeamMarkerGroup = seamGroup;
      this.root.add(seamGroup);

      // Stick Welder Stinger + Consumable Flux Rod (rod tip right at local (0, -0.015, -0.015))
      const welder = new THREE.Group();
      const tipPos = new THREE.Vector3(0, -0.015, -0.015);
      const clampPos = new THREE.Vector3(0.13, 0.14, 0.06);
      const rodDir = clampPos.clone().sub(tipPos);
      const rodLen = rodDir.length();
      const rodGeo = new THREE.CylinderGeometry(0.006, 0.006, rodLen, 6);
      rodGeo.translate(0, rodLen / 2, 0);
      const rod = new THREE.Mesh(rodGeo, makeMat('#8d97a4', '#182430', 0.12, 0.55, 0.35));
      rod.position.copy(tipPos);
      rod.quaternion.setFromUnitVectors(_yAxis, rodDir.clone().normalize());
      this.weldRodMesh = rod;

      const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.026, 0.048), brassMat);
      jaw.position.copy(clampPos);
      jaw.rotation.set(0.3, -0.45, -0.55);

      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.125, 8), makeMat('#e86a24', '#381604', 0.15, 0.55, 0.2));
      handle.position.set(0.17, 0.175, 0.085);
      handle.rotation.set(0.38, -0.32, -0.78);

      const flash = new THREE.Group();
      const arcCore = new THREE.Mesh(
        new THREE.SphereGeometry(0.026, 8, 6),
        new THREE.MeshBasicMaterial({ color: '#eefaff', transparent: true, opacity: 0.95, depthWrite: false }),
      );
      const arcHalo = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 10, 8),
        new THREE.MeshBasicMaterial({ color: '#58dcff', transparent: true, opacity: 0.45, depthWrite: false }),
      );
      flash.add(arcCore, arcHalo);
      flash.position.copy(tipPos);
      flash.visible = false;
      this.weldArcFlash = flash;

      welder.add(rod, jaw, handle, flash);
      welder.position.set(0.24, 1.29, -0.38);
      this.addItem({ id: 'welder', role: 'grabbable', obj: welder, home: welder.position.clone(), holder: null, done: false, progress: 0, primary: false, group: 'tool' });

      const wCableGeo = new THREE.CylinderGeometry(0.008, 0.008, 1, 6);
      wCableGeo.rotateX(Math.PI / 2);
      const wCable = new THREE.Mesh(wCableGeo, darkMat);
      this.weldCable = wCable;
      this.root.add(wCable);
      this.syncWeldCable();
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

    // 10. DISH: Articulated 2-axis alt-azimuth gimbal (tripod + brass azimuth ring + swiveling U-yoke + trunnion bearings)
    const tripodMat = makeMat('#4a5664', '#101822', 0.14, 0.48, 0.55);
    const yokeBrass = makeMat('#d4aa5a', '#442c08', 0.25, 0.34, 0.62);
    const padPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.018, 14), tripodMat);
    padPlate.position.set(DISH_PIVOT.x, 1.199, DISH_PIVOT.z);
    this.root.add(padPlate);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      const foot = new THREE.Vector3(DISH_PIVOT.x + Math.cos(a) * 0.105, 1.202, DISH_PIVOT.z + Math.sin(a) * 0.105);
      const top = new THREE.Vector3(DISH_PIVOT.x + Math.cos(a) * 0.042, 1.268, DISH_PIVOT.z + Math.sin(a) * 0.042);
      const legVec = top.clone().sub(foot);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.017, legVec.length(), 6), tripodMat);
      leg.position.copy(foot).addScaledVector(legVec, 0.5);
      leg.quaternion.setFromUnitVectors(_yAxis, legVec.normalize());
      this.root.add(leg);
    }
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.068, 0.048, 14), tripodMat);
    pedestal.position.set(DISH_PIVOT.x, 1.268, DISH_PIVOT.z);
    const azRing = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.011, 8, 24), yokeBrass);
    azRing.rotation.x = Math.PI / 2;
    azRing.position.set(DISH_PIVOT.x, 1.288, DISH_PIVOT.z);
    this.root.add(pedestal, azRing);

    // Swiveling U-shaped azimuth yoke
    const yoke = new THREE.Group();
    yoke.name = 'dish-yoke';
    yoke.position.set(DISH_PIVOT.x, 1.29, DISH_PIVOT.z);
    const yokeBase = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.026, 0.054), tripodMat);
    yoke.add(yokeBase);
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.115, 0.048), tripodMat);
      arm.position.set(side * 0.165, 0.055, 0);
      const bearing = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.046, 12), yokeBrass);
      bearing.rotation.z = Math.PI / 2;
      bearing.position.set(side * 0.165, 0.09, 0);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.056, 8), tripodMat);
      cap.rotation.z = Math.PI / 2;
      cap.position.set(side * 0.165, 0.09, 0);
      yoke.add(arm, bearing, cap);
    }
    const elevArc = new THREE.Mesh(
      new THREE.TorusGeometry(0.088, 0.009, 6, 18, Math.PI * 0.65),
      yokeBrass,
    );
    elevArc.rotation.y = Math.PI / 2;
    elevArc.rotation.z = -Math.PI * 0.2;
    elevArc.position.set(0.184, 0.09, 0);
    const servo = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.046, 0.044), makeMat('#3a4858', '#14202c', 0.18, 0.42, 0.5));
    servo.position.set(0.195, 0.068, -0.022);
    yoke.add(elevArc, servo);
    this.dishYoke = yoke;
    this.root.add(yoke);

    // Pivoting parabolic dish seated directly on its horizontal steel trunnion axle
    const dish = new THREE.Group();
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.35, 10), makeMat('#9aa8b8', '#182430', 0.15, 0.32, 0.78));
    axle.rotation.z = Math.PI / 2;
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.062, 0.092, 18), makeMat('#b8d2e6', '#2a6e76', 0.26, 0.3, 0.45));
    bowl.position.y = 0.065;
    const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.011, 6, 22), yokeBrass);
    rimRing.rotation.x = Math.PI / 2;
    rimRing.position.y = 0.11;
    const counterweight = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.036, 0.048), tripodMat);
    counterweight.position.set(0, 0.008, -0.035);
    dish.add(axle, bowl, rimRing, counterweight);
    const feedPos = new THREE.Vector3(0, 0.225, 0);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const rimPt = new THREE.Vector3(Math.cos(a) * 0.165, 0.105, Math.sin(a) * 0.165);
      const sVec = feedPos.clone().sub(rimPt);
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, sVec.length(), 6), yokeBrass);
      strut.position.copy(rimPt).addScaledVector(sVec, 0.5);
      strut.quaternion.setFromUnitVectors(_yAxis, sVec.normalize());
      dish.add(strut);
    }
    const feed = new THREE.Mesh(new THREE.OctahedronGeometry(0.024, 0), makeMat('#7ef0e4', '#3ad0c4', 1.1));
    feed.position.copy(feedPos);
    dish.add(feed);
    dish.position.copy(DISH_PIVOT);
    this.addItem({ id: 'dish', role: 'grabbable', obj: dish, home: DISH_PIVOT.clone(), holder: null, done: false, progress: 0, primary: true });

    const beamGeo = new THREE.CylinderGeometry(0.011, 0.011, 1, 8);
    const beam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({ color: '#64f8ff', transparent: true, opacity: 0.72, depthWrite: false }),
    );
    this.dishBeam = beam;
    this.root.add(beam);
    this.aimDishToward(new THREE.Vector3(0.06, 1.56, -0.58));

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

  private setSliceHiddenResource(kind: 'shard' | 'flux' | 'cinder'): void {
    const group = this.hiddenResource;
    if (!group) return;
    while (group.children.length > 0) {
      const child = group.children.pop()!;
      disposeTree(child);
    }
    if (kind === 'shard') {
      const main = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), makeMat('#7ef0e4', '#38e8dc', 1.0, 0.14, 0.22));
      main.scale.set(0.85, 1.5, 0.85);
      const side = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), makeMat('#9efaf0', '#38e8dc', 0.9, 0.14, 0.2));
      side.position.set(-0.08, -0.02, 0.03);
      side.rotation.z = 0.4;
      group.add(main, side);
    } else if (kind === 'flux') {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.16, 10), makeMat('#ff7ad9', '#ff34b8', 1.05, 0.18, 0.2));
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), makeMat('#ffc2ef', '#ff4ec6', 1.1));
      dome.position.y = 0.09;
      group.add(pod, dome);
    } else {
      const barA = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.07, 0.08), makeMat('#ffb84d', '#ff8c1a', 0.85, 0.3, 0.65));
      barA.position.set(-0.03, 0, 0.02);
      const barB = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.065, 0.075), makeMat('#ffd97d', '#ffb84d', 0.9, 0.25, 0.7));
      barB.position.set(0.04, 0.055, -0.02);
      barB.rotation.y = 0.45;
      group.add(barA, barB);
    }
  }

  private ensureToolHalo(): void {
    const mech = this.fieldMeta.mechanic;
    if (mech !== 'slice' && mech !== 'dig' && mech !== 'rivets' && mech !== 'weld' && mech !== 'stakes' && mech !== 'charge') return;
    if (this.toolHalo) return;
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.012, 6, 20),
      new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.75, depthWrite: false }),
    );
    halo.rotation.x = Math.PI / 2;
    this.toolHalo = halo;
    this.root.add(halo);
  }

  private paintCipherRings(): void {
    const rings = this.items.filter((it) => it.id.startsWith('ring-'));
    rings.forEach((it, i) => {
      it.primary = !it.done && i === this.cipherRingIndex;
      const torus = it.obj.getObjectByName('ring-torus') as THREE.Mesh | undefined;
      if (!torus) return;
      const mat = torus.material as THREE.MeshStandardMaterial;
      if (it.done) {
        mat.color.set('#ffe066');
        mat.emissive.set('#ffb84d');
        mat.emissiveIntensity = 1.25;
      } else if (i === this.cipherRingIndex) {
        mat.color.set('#7ef0e4');
        mat.emissive.set('#28e0d0');
        mat.emissiveIntensity = 1.05;
      } else {
        mat.color.set('#245864');
        mat.emissive.set('#12323c');
        mat.emissiveIntensity = 0.35;
      }
    });
  }

  private syncSpliceCables(): void {
    for (const c of this.spliceCables) {
      const lead = this.items.find((it) => it.id === c.leadId);
      if (!lead) continue;
      _tmpA.subVectors(lead.obj.position, c.anchor);
      const len = _tmpA.length();
      if (len < 1e-4) {
        c.mesh.visible = false;
        continue;
      }
      c.mesh.visible = true;
      c.mesh.position.copy(c.anchor).addScaledVector(_tmpA, 0.5);
      c.mesh.scale.set(1, 1, len);
      _tmpA.multiplyScalar(1 / len);
      c.mesh.quaternion.setFromUnitVectors(_zAxis, _tmpA);
    }
  }

  private syncWeldCable(): void {
    if (!this.weldCable) return;
    const welder = this.items.find((it) => it.id === 'welder');
    if (!welder) return;
    this._weldButt.copy(welder.obj.position).add(new THREE.Vector3(0.21, 0.21, 0.11));
    _tmpA.subVectors(this._weldButt, this.weldCableAnchor);
    const len = _tmpA.length();
    if (len < 1e-4) {
      this.weldCable.visible = false;
      return;
    }
    this.weldCable.visible = true;
    this.weldCable.position.copy(this.weldCableAnchor).addScaledVector(_tmpA, 0.5);
    this.weldCable.scale.set(1, 1, len);
    _tmpA.multiplyScalar(1 / len);
    this.weldCable.quaternion.setFromUnitVectors(_zAxis, _tmpA);
  }

  private aimDishToward(target: THREE.Vector3): void {
    const dish = this.items.find((it) => it.id === 'dish');
    if (!dish) return;
    _tmpA.subVectors(target, DISH_PIVOT);
    if (_tmpA.y < 0.04) _tmpA.y = 0.04;
    if (_tmpA.lengthSq() < 1e-4) _tmpA.set(0, 1, 0);
    _tmpA.normalize();
    const yaw = Math.atan2(_tmpA.x, _tmpA.z);
    const tilt = Math.acos(THREE.MathUtils.clamp(_tmpA.y, -1, 1));
    if (this.dishYoke) this.dishYoke.rotation.y = yaw;
    dish.obj.position.copy(DISH_PIVOT);
    dish.obj.rotation.set(tilt, yaw, 0, 'YXZ');
    if (this.dishBeam) {
      const startOff = 0.18;
      const len = 0.54;
      this.dishBeam.position.copy(DISH_PIVOT).addScaledVector(_tmpA, startOff + len * 0.5);
      this.dishBeam.scale.set(1, len, 1);
      this.dishBeam.quaternion.setFromUnitVectors(_yAxis, _tmpA);
    }
  }

  private nextOpen(role: 'grabbable' | 'socket', group?: string): FieldItem | undefined {
    return this.items.find((it) => it.role === role && !it.done && (group === undefined || it.group === group));
  }

  private constrainValveLever(pos: THREE.Vector3): void {
    pos.x = VALVE_HINGE.x;
    pos.y = THREE.MathUtils.clamp(pos.y, VALVE_Y_MIN, VALVE_Y_MAX);
    const dy = pos.y - VALVE_HINGE.y;
    pos.z = VALVE_HINGE.z + Math.sqrt(Math.max(0.002, VALVE_ARM_LEN * VALVE_ARM_LEN - dy * dy));
  }

  private syncValveArm(): void {
    if (!this.valveArm) return;
    const lever = this.items.find((it) => it.id === 'valve-lever');
    if (!lever) return;
    _armDir.subVectors(lever.obj.position, VALVE_HINGE);
    const len = _armDir.length();
    if (len < 1e-4) return;
    this.valveArm.position.copy(VALVE_HINGE).addScaledVector(_armDir, 0.5);
    this.valveArm.scale.set(1, 1, len);
    _armDir.multiplyScalar(1 / len);
    this.valveArm.quaternion.setFromUnitVectors(_zAxis, _armDir);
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
        it.obj.visible = true;
        it.obj.position.copy(it.home);
      } else if (it.role === 'grabbable') {
        it.holder = null;
        it.obj.visible = true;
        it.obj.position.copy(it.home);
      }
    }
    if (this.fieldMeta.mechanic === 'dig') {
      for (const h of this.digHalos) h.visible = true;
    }
    if (this.fieldMeta.mechanic === 'slice') {
      const kinds: readonly ('shard' | 'flux' | 'cinder')[] = ['shard', 'flux', 'cinder'];
      this.hiddenResourceKind = kinds[(this.waveCount + Math.floor(Math.random() * 2 + 1)) % kinds.length] ?? 'shard';
      this.setSliceHiddenResource(this.hiddenResourceKind);
      if (this.hiddenResource) this.hiddenResource.scale.setScalar(0.25);
      this.hiddenRevealT = 0;
    }
    if (this.fieldMeta.mechanic === 'cipher' || this.fieldMeta.mechanic === 'cipher-timing') {
      this.cipherRingIndex = 0;
      this.cipherRingHolder = null;
      if (this.cipherBeam) this.cipherBeam.visible = false;
      this.items.filter((it) => it.id.startsWith('ring-')).forEach((it, i) => {
        const startAng = (i % 2 === 0 ? 1 : -1) * (1.25 + i * 0.55 + this.waveCount * 0.3);
        it.obj.rotation.z = startAng;
        it.progress = startAng;
      });
      this.paintCipherRings();
    }
    if (this.fieldMeta.mechanic === 'charge') {
      this.chargeSnapLock.clear();
      this.chargeDetonateT = 0;
      if (this.plungerHandle) {
        this.plungerHandle.position.y = 0.125;
        this.plungerPressT = 0;
      }
    }
    if (this.fieldMeta.mechanic === 'dish') {
      this.dishLockT = 0;
      this.items.filter((it) => it.role === 'socket').forEach((it, i) => { it.obj.visible = i === 0; });
    }
    if (this.fieldMeta.mechanic === 'weld') {
      this.weldAligned = false;
      this.weldInspectT = 0;
      const bracket = this.items.find((it) => it.id === 'anchor-bracket');
      if (bracket) {
        bracket.done = false;
        bracket.holder = null;
        bracket.obj.position.copy(bracket.home);
        bracket.obj.rotation.set(0, 0.22, 0);
        bracket.primary = true;
      }
      const fit = this.items.find((it) => it.id === 'fit-target');
      if (fit) {
        fit.done = false;
        fit.obj.visible = true;
      }
      const welder = this.items.find((it) => it.id === 'welder');
      if (welder) {
        welder.done = false;
        welder.holder = null;
        welder.obj.position.copy(welder.home);
        welder.primary = false;
      }
      if (this.weldGuide) this.weldGuide.visible = true;
      if (this.weldSeamMarkerGroup) this.weldSeamMarkerGroup.visible = false;
      if (this.weldArcFlash) this.weldArcFlash.visible = false;
      if (this.weldRodMesh) this.weldRodMesh.scale.y = 1;
      for (const b of this.weldBeads) {
        b.fill = 0;
        b.heat = 0;
        b.driftSum = 0;
        b.samples = 0;
        b.mesh.visible = false;
      }
      this.syncWeldCable();
    }
    if (this.fieldMeta.mechanic === 'rivets') {
      if (this.rivetHatch) this.rivetHatch.visible = true;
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
    if (this.boulderMesh && this.boulderPulse > 0) {
      this.boulderPulse = Math.max(0, this.boulderPulse - dt * 2.5);
      this.boulderMesh.scale.setScalar(1 + this.boulderPulse * 0.18);
    }
    if (this.chargeDetonateT > 0) {
      this.chargeDetonateT -= dt;
      if (this.chargeDetonateT <= 0) this.resetWave();
    }
    if (this.plungerHandle && this.plungerPressT > 0) {
      this.plungerPressT = Math.max(0, this.plungerPressT - dt);
      this.plungerHandle.position.y = this.plungerPressT > 0 ? 0.095 : 0.125;
    } else if (this.plungerHandle && this.fieldMeta.mechanic === 'charge') {
      this.plungerHandle.position.y = THREE.MathUtils.lerp(this.plungerHandle.position.y, 0.125, Math.min(1, dt * 8));
    }
    if (this.cipherCelebrateT > 0) {
      this.cipherCelebrateT -= dt;
      if (this.cipherCelebrateT <= 0) {
        if (this.cipherBeam) this.cipherBeam.visible = false;
        this.resetWave();
      }
    }
    if (this.cipherMissFlash > 0) {
      this.cipherMissFlash = Math.max(0, this.cipherMissFlash - dt);
    }
    if (this.cipherBracketMat) {
      this.cipherBracketMat.color.set(this.cipherMissFlash > 0 ? '#ff5a3c' : '#ffe066');
    }
    for (const s of this.steamRings) {
      const f = (this.time * 0.7 + s.phase) % 1;
      s.mesh.position.y = s.baseY + f * 0.38;
      s.mesh.scale.setScalar(0.85 + f * 0.75);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - f) * 0.38;
    }

    // Animate radial spark/chunk burst particles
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
      p.vy -= 1.65 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += p.spin * dt;
      p.mesh.rotation.y += p.spin * 0.7 * dt;
      const f = 1 - p.life / p.max;
      p.mesh.scale.setScalar(Math.max(0.05, f));
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = f;
    }

    // Convert hand positions into scene-local space so VR head-anchored rooms match props.
    const localHands = hands.map((h) => ({
      sample: h,
      pos: this.root.worldToLocal(this.localPos.copy(h.position)).clone(),
    }));

    // Release any item whose holding hand disappeared (e.g. VR hand tracking lost).
    for (const it of this.items) {
      if (it.holder && !hands.some((h) => h.id === it.holder)) {
        it.holder = null;
      }
    }

    const mech = this.fieldMeta.mechanic;

    // Handle grabbing and moving grabbables (except permanently tripod-mounted `dish`)
    for (const { sample: h, pos: hPos } of localHands) {
      if (!h.grabHeld) this.chargeSnapLock.delete(h.id);
      if (mech === 'dish') continue;
      const holding = this.items.find((it) => it.holder === h.id);
      if (holding) {
        if (h.releaseDown || !h.grabHeld) {
          // Generous snap on release for charge seams / splice terminals / valve seat
          if (mech === 'charge' && holding.group === 'charge' && !holding.done) {
            let sock: FieldItem | null = null;
            let bestSockDist = HIT_RADIUS * 1.05;
            for (const it of this.items) {
              if (it.group !== 'seam' || it.done) continue;
              const d = it.obj.position.distanceTo(holding.obj.position);
              if (d < bestSockDist) {
                bestSockDist = d;
                sock = it;
              }
            }
            if (sock) {
              sock.done = true;
              holding.done = true;
              holding.obj.position.copy(sock.obj.position);
              this.chargeSnapLock.add(h.id);
              this.pop(sock.obj.position, '#ffb14a');
              this.award(5, 'charge');
            }
          } else if (mech === 'splice' && holding.group && !holding.done) {
            const sock = this.items.find(
              (it) => it.role === 'socket' && it.group === holding.group && !it.done && it.obj.position.distanceTo(holding.obj.position) < HIT_RADIUS * 1.2,
            );
            if (sock) {
              holding.done = true;
              sock.done = true;
              holding.obj.position.copy(sock.obj.position);
              this.pop(sock.obj.position, '#7ef0e4');
              this.award(30);
            }
          } else if (mech === 'valve' && holding.id === 'collar' && !holding.done) {
            const seat = this.items.find((it) => it.id === 'vent-seat' && !it.done);
            if (seat && holding.obj.position.distanceTo(seat.obj.position) < HIT_RADIUS * 1.2) {
              seat.done = true;
              holding.done = true;
              holding.obj.position.copy(seat.obj.position);
              this.pop(seat.obj.position, '#7ef0e4');
              this.award(30);
            }
          }
          holding.holder = null;
        } else {
          this.localPos.copy(hPos);
          // Keep held breaching charges in front of the boulder face (z = -0.66) so they never clip inside.
          if (mech === 'charge' && holding.group === 'charge') {
            this.localPos.z = Math.max(-0.64, this.localPos.z);
          } else if (holding.id === 'valve-lever') {
            this.constrainValveLever(this.localPos);
          }
          holding.obj.position.lerp(this.localPos, Math.min(1, dt * 22));
          if (holding.id === 'valve-lever') {
            this.constrainValveLever(holding.obj.position);
          }
        }
        continue;
      }
      // For Plant Charges, guard against auto-chaining onto the next charge right after a snap
      if (mech === 'charge' && this.chargeDetonateT > 0) continue;
      const wantsGrab = mech === 'charge'
        ? h.grabDown || (h.grabHeld && !this.chargeSnapLock.has(h.id))
        : (h.grabDown || h.grabHeld);
      if (wantsGrab) {
        let best: FieldItem | null = null;
        let bestDist = mech === 'charge' ? 0.20 : GRAB_RADIUS;
        for (const it of this.items) {
          if (it.role !== 'grabbable' || it.done || !it.obj.visible || it.holder) continue;
          const d = it.obj.position.distanceTo(hPos);
          if (d < bestDist) {
            bestDist = d;
            best = it;
          }
        }
        if (best) best.holder = h.id;
      }
    }

    // Return any dropped, unplaced grabbable smoothly back to home so a prop can never be lost.
    const returnBlend = Math.min(1, dt * 10);
    for (const it of this.items) {
      if (it.role !== 'grabbable' || it.done || it.holder || !it.obj.visible) continue;
      const dist = it.obj.position.distanceTo(it.home);
      if (dist > 1.2) {
        it.obj.position.copy(it.home);
      } else if (dist > 0.002) {
        it.obj.position.lerp(it.home, returnBlend);
        if (it.id === 'valve-lever') this.constrainValveLever(it.obj.position);
        if (it.obj.position.distanceTo(it.home) <= 0.002) it.obj.position.copy(it.home);
      }
    }

    // Pulsing golden pickup halo around unheld primary tools so tool-first affordance is obvious
    this.ensureToolHalo();
    if (this.toolHalo) {
      if (mech === 'charge') {
        if (this.chargeDetonateT > 0) {
          this.toolHalo.visible = false;
        } else {
          const seamsLeft = this.items.filter((it) => it.group === 'seam' && !it.done).length;
          const holdingCharge = this.items.some((it) => it.group === 'charge' && it.holder !== null);
          if (seamsLeft > 0) {
            this.instruction = `Stick breaching charges onto glowing seams (${seamsLeft} left).`;
            const nextCharge = this.items.find((it) => it.group === 'charge' && !it.done && !it.holder);
            if (nextCharge && !holdingCharge) {
              this.toolHalo.visible = true;
              this.toolHalo.position.set(nextCharge.obj.position.x, nextCharge.obj.position.y - 0.03, nextCharge.obj.position.z);
              this.toolHalo.scale.setScalar(0.84 + Math.sin(this.time * 5.2) * 0.14);
            } else {
              this.toolHalo.visible = false;
            }
          } else {
            this.instruction = 'Charges armed! Press the red ignition plunger on the right!';
            const det = this.items.find((it) => it.id === 'detonator');
            if (det && !det.done) {
              this.toolHalo.visible = true;
              this.toolHalo.position.set(det.obj.position.x, det.obj.position.y - 0.04, det.obj.position.z);
              this.toolHalo.scale.setScalar(1.0 + Math.sin(this.time * 6.4) * 0.16);
            } else {
              this.toolHalo.visible = false;
            }
          }
        }
      } else {
        const bugsPending = mech === 'slice' && this.items.some((it) => it.group === 'bug' && !it.done);
        const primaryTool = this.items.find((it) => it.role === 'grabbable' && it.primary && !it.done && it.obj.visible);
        if (primaryTool && !primaryTool.holder && !bugsPending) {
          this.toolHalo.visible = true;
          this.toolHalo.position.set(primaryTool.obj.position.x, primaryTool.obj.position.y - 0.04, primaryTool.obj.position.z);
          this.toolHalo.scale.setScalar(0.92 + Math.sin(this.time * 5.2) * 0.14);
        } else {
          this.toolHalo.visible = false;
        }
      }
    }

    // Animate buzzing bugs & hidden resource reveal on Clear Brush
    if (mech === 'slice') {
      const speedMul = 1 + Math.min(0.6, this.waveCount * 0.15);
      for (const b of this.sliceBugs) {
        if (b.item.done || !b.item.obj.visible) continue;
        b.angle += dt * b.speed * speedMul;
        const flap = Math.sin(this.time * 48 + b.angle * 3) * 0.65;
        b.wingL.rotation.z = flap;
        b.wingR.rotation.z = -flap;
        b.item.obj.position.set(
          Math.cos(b.angle) * b.radius,
          b.baseY + Math.sin(b.angle * 2.1) * 0.04,
          -0.5 + Math.sin(b.angle) * 0.09,
        );
        b.item.obj.rotation.y = -b.angle;
      }
      const bugsLeft = this.items.filter((it) => it.group === 'bug' && !it.done).length;
      const brushLeft = this.items.filter((it) => it.group === 'brush' && !it.done).length;
      const machete = this.items.find((it) => it.group === 'machete');
      if (this.hiddenResource) {
        this.hiddenResource.rotation.y += dt * 1.1;
        const targetScale = this.hiddenRevealT > 0 ? 1.15 : 0.25 + ((4 - brushLeft) / 4) * 0.8;
        const nextScale = THREE.MathUtils.lerp(this.hiddenResource.scale.x, targetScale, Math.min(1, dt * 8));
        this.hiddenResource.scale.setScalar(nextScale);
      }
      if (this.hiddenRevealT > 0) {
        this.hiddenRevealT -= dt;
        if (this.hiddenRevealT <= 0) this.resetWave();
      } else if (bugsLeft > 0) {
        this.instruction = `Swat the buzzing bugs (${bugsLeft} left) — tap or swipe!`;
      } else if (!machete?.holder) {
        this.instruction = 'Bugs cleared! Grab the machete to hack the brush!';
      } else {
        this.instruction = `Hack through the overgrown brush (${brushLeft} left)!`;
      }
    }

    // Held-tool positions (enforced on tool drills so players actually use the tool!)
    const toolPoints: THREE.Vector3[] = [];
    for (const it of this.items) {
      if (it.role === 'grabbable' && it.holder) toolPoints.push(it.obj.position);
    }
    const activePoints: THREE.Vector3[] = localHands
      .filter(({ sample: h }) => h.grabHeld || h.grabDown)
      .map(({ pos }) => pos);
    for (const pt of toolPoints) activePoints.push(pt);

    if (mech === 'slice' && this.cooldown <= 0 && this.hiddenRevealT <= 0) {
      const bugs = this.items.filter((it) => it.group === 'bug' && !it.done);
      if (bugs.length > 0) {
        const swatPoints: THREE.Vector3[] = localHands.map(({ pos }) => pos);
        for (const pt of activePoints) swatPoints.push(pt);
        for (const bug of bugs) {
          if (swatPoints.some((pt) => pt.distanceTo(bug.obj.position) < HIT_RADIUS * 1.15)) {
            bug.done = true;
            bug.obj.visible = false;
            this.pop(bug.obj.position, '#ffe066', 7, 1.0);
            this.award(15, 'stake');
            this.cooldown = 0.1;
            break;
          }
        }
      } else {
        for (const brush of this.items) {
          if (brush.group !== 'brush' || brush.done) continue;
          if (toolPoints.some((pt) => pt.distanceTo(brush.obj.position) < HIT_RADIUS * 1.1)) {
            brush.done = true;
            brush.obj.visible = false;
            this.pop(brush.obj.position, '#5ee87a', 9, 1.15);
            this.award(25, 'slice');
            this.cooldown = 0.14;
            break;
          }
        }
        if (!this.items.some((it) => it.group === 'brush' && !it.done)) {
          this.pop(new THREE.Vector3(0, 1.38, -0.62), '#ffe066', 12, 1.35);
          this.award(20, 'slice');
          this.hiddenRevealT = 0.55;
        }
      }
    } else if (mech === 'charge') {
      if (this.chargeDetonateT <= 0) {
        // Only snap a charge that the player is actively HOLDING (never unheld charges!).
        for (const ch of this.items.filter((it) => it.group === 'charge' && !it.done && it.holder !== null)) {
          let sock: FieldItem | null = null;
          let bestSockDist = HIT_RADIUS * 1.05;
          for (const it of this.items) {
            if (it.group !== 'seam' || it.done) continue;
            const d = it.obj.position.distanceTo(ch.obj.position);
            if (d < bestSockDist) {
              bestSockDist = d;
              sock = it;
            }
          }
          if (sock) {
            sock.done = true;
            ch.done = true;
            if (ch.holder) this.chargeSnapLock.add(ch.holder);
            ch.holder = null;
            ch.obj.position.copy(sock.obj.position);
            this.pop(sock.obj.position, '#ffb14a');
            this.award(5, 'charge');
            break;
          }
        }
        const seamsLeft = this.items.some((it) => it.group === 'seam' && !it.done);
        const det = this.items.find((it) => it.id === 'detonator');
        // Require an intentional fresh press (`grabDown`) on the ignition box or red plunger handle (or poke()).
        let detTriggered = false;
        if (det && !det.done) {
          _tmpA.copy(det.obj.position);
          _tmpA.y += 0.125;
          detTriggered = localHands.some(
            ({ sample: h, pos }) =>
              h.grabDown && Math.min(pos.distanceTo(det.obj.position), pos.distanceTo(_tmpA)) < HIT_RADIUS * 1.45,
          );
        }
        if (this.cooldown <= 0 && !seamsLeft && det && detTriggered) {
          det.done = true;
          this.plungerPressT = 0.45;
          this.boulderPulse = 1.0;
          this.chargeDetonateT = 0.45;
          this.instruction = 'BOOM! Seam breached! (+85)';
          this.pop(new THREE.Vector3(0, 1.38, -0.56), '#ff8a2a', 12, 1.55);
          for (const s of this.items) {
            if (s.group === 'seam') this.pop(s.obj.position, '#ffe066', 7, 1.25);
          }
          this.award(85, 'detonate');
          this.cooldown = 0.3;
        }
      }
    } else if (mech === 'dig' && this.cooldown <= 0) {
      let moundIdx = 0;
      for (const mound of this.items) {
        if (mound.role !== 'socket') continue;
        const halo = this.digHalos[moundIdx];
        moundIdx++;
        if (mound.done) continue;
        if (toolPoints.some((pt) => pt.distanceTo(mound.obj.position) < HIT_RADIUS)) {
          mound.progress += 0.52;
          mound.obj.scale.set(0.86, 0.4, 0.78);
          this.pop(mound.obj.position, BIOME_THEMES[this.mapId].mid);
          this.cooldown = 0.18;
          if (mound.progress >= 1) {
            mound.done = true;
            mound.obj.visible = false;
            if (halo) halo.visible = false;
            this.award(25);
          }
          break;
        }
      }
      if (!this.nextOpen('socket')) {
        for (const it of this.items) {
          if (it.role === 'socket') it.obj.scale.set(1.12, 0.66, 0.98);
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
        if (this.valveSteamMat) this.valveSteamMat.color.set('#7ef0e4');
        this.pop(seat.obj.position, '#7ef0e4');
        this.award(30);
        this.cooldown = 0.2;
      }
      const green = this.items.find((it) => it.id === 'green-zone');
      const lever = this.items.find((it) => it.id === 'valve-lever');
      if (seat?.done && green && lever && lever.obj.position.distanceTo(green.obj.position) < HIT_RADIUS) {
        this.valvePressure = Math.min(1, this.valvePressure + 0.34);
        this.pop(green.obj.position, '#45f086');
        this.award(25);
        lever.holder = null;
        lever.obj.position.copy(lever.home);
        this.cooldown = 0.28;
      }
    } else if (mech === 'cipher' && this.cipherCelebrateT <= 0) {
      const rings = this.items.filter((it) => it.id.startsWith('ring-'));
      const active = rings[this.cipherRingIndex];
      if (active && !active.done) {
        const radius = CIPHER_RADII[this.cipherRingIndex] ?? 0.2;
        if (this.cipherRingHolder) {
          const holder = localHands.find((lh) => lh.sample.id === this.cipherRingHolder);
          if (!holder || holder.sample.releaseDown || !holder.sample.grabHeld) {
            this.cipherRingHolder = null;
          } else {
            const ang = Math.atan2(-(holder.pos.x - CIPHER_CENTER.x), holder.pos.y - CIPHER_CENTER.y);
            active.obj.rotation.z = ang;
            active.progress = ang;
            if (Math.abs(normalizeAngle(ang)) <= 0.24) {
              this.lockCipherRing(active, 35, '#ffe066');
            }
          }
        } else {
          for (const lh of localHands) {
            if (!lh.sample.grabDown && !lh.sample.grabHeld) continue;
            const dFromCenter = Math.hypot(lh.pos.x - CIPHER_CENTER.x, lh.pos.y - CIPHER_CENTER.y);
            if (Math.abs(dFromCenter - radius) < 0.14) {
              this.cipherRingHolder = lh.sample.id;
              break;
            }
          }
        }
      }
    } else if (mech === 'cipher-timing' && this.cipherCelebrateT <= 0) {
      const rings = this.items.filter((it) => it.id.startsWith('ring-'));
      const active = rings[this.cipherRingIndex];
      if (active && !active.done) {
        const dir = this.cipherRingIndex % 2 === 0 ? 1 : -1;
        const speed = (1.45 + this.cipherRingIndex * 0.65 + this.waveCount * 0.25) * dir;
        active.obj.rotation.z += speed * dt;
        active.progress = active.obj.rotation.z;
        if (this.cooldown <= 0 && localHands.some((lh) => lh.sample.grabDown)) {
          this.attemptTimingLock(active);
        }
      }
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
        if (this.wardenVisorMat) {
          this.wardenVisorMat.color.set('#b8fff6');
          this.wardenVisorMat.emissiveIntensity = 1.5;
        }
        this.pop(cradle.obj.position, '#45f086', 9, 1.25);
        this.award(40);
        this.cooldown = 0.25;
        this.resetWave();
      }
    } else if (mech === 'rivets' && this.cooldown <= 0) {
      for (const riv of this.items.filter((it) => it.group === 'rivet' && !it.done)) {
        if (toolPoints.some((pt) => pt.distanceTo(riv.obj.position) < HIT_RADIUS)) {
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
        if (this.rivetHatch?.visible) {
          this.rivetHatch.visible = false;
          this.pop(new THREE.Vector3(0, 1.38, -0.54), '#ffb14a', 8, 1.25);
        }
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
    } else if (mech === 'weld') {
      this.weldSparkT = Math.max(0, this.weldSparkT - dt);
      this.weldAudioT = Math.max(0, this.weldAudioT - dt);
      this.syncWeldCable();

      if (this.weldInspectT > 0) {
        this.weldInspectT -= dt;
        if (this.weldArcFlash) this.weldArcFlash.visible = false;
        if (this.weldInspectT <= 0) this.resetWave();
      } else if (!this.weldAligned) {
        const bracket = this.items.find((it) => it.id === 'anchor-bracket');
        const fit = this.items.find((it) => it.id === 'fit-target');
        const welder = this.items.find((it) => it.id === 'welder');
        if (this.weldArcFlash) this.weldArcFlash.visible = false;
        this.instruction = 'Line up the anchor bracket flush against the baseplate!';
        if (bracket && fit && bracket.obj.position.distanceTo(new THREE.Vector3(0, 1.24, -0.50)) < 0.12) {
          bracket.obj.position.set(0, 1.24, -0.50);
          bracket.obj.rotation.set(0, 0, 0);
          bracket.done = true;
          bracket.holder = null;
          bracket.primary = false;
          fit.done = true;
          if (this.weldGuide) this.weldGuide.visible = false;
          if (this.weldSeamMarkerGroup) this.weldSeamMarkerGroup.visible = true;
          if (welder) welder.primary = true;
          this.weldAligned = true;
          this.pop(new THREE.Vector3(0, 1.27, -0.56), '#7ef0e4', 8, 1.05);
          this.award(20, 'weld');
          this.instruction = 'Aligned! Grab the welding stick and run a steady bead across the seam!';
        }
      } else {
        const welder = this.items.find((it) => it.id === 'welder');
        const held = !!welder?.holder;
        let arcing = false;
        if (held && welder) {
          this._weldTip.copy(welder.obj.position).add(new THREE.Vector3(0, -0.015, -0.015));
          const drift = Math.hypot(this._weldTip.y - 1.268, this._weldTip.z - -0.56);
          if (this._weldTip.x >= -0.21 && this._weldTip.x <= 0.21 && drift < 0.085) {
            arcing = true;
            for (const b of this.weldBeads) {
              const dx = Math.abs(b.x - this._weldTip.x);
              if (dx < 0.056) {
                const w = Math.max(0.32, 1 - dx / 0.056);
                b.fill = Math.min(2.0, b.fill + dt * 3.0 * w);
                b.heat = 1.0;
                b.driftSum += drift;
                b.samples += 1;
              }
            }
            if (this.weldSparkT <= 0) {
              this.weldSparkT = 0.07;
              this.pop(this._weldTip, '#ffcf6e', 3, 0.85);
            }
            if (this.weldAudioT <= 0) {
              this.weldAudioT = 0.24;
              this.events.push({ kind: 'score', points: 0, streak: false, mode: this.meta.mode, fieldCue: 'weld' });
            }
          }
        }
        if (this.weldArcFlash) {
          this.weldArcFlash.visible = arcing;
          if (arcing) this.weldArcFlash.scale.setScalar(0.75 + Math.sin(this.time * 57) * 0.25 + Math.cos(this.time * 43) * 0.15);
        }
        let filled = 0;
        let avgFill = 0;
        for (const b of this.weldBeads) {
          b.heat = Math.max(0, b.heat - dt * 0.75);
          if (b.fill >= 0.65) filled++;
          avgFill += Math.min(1, b.fill);
          if (b.fill > 0.08) {
            b.mesh.visible = true;
            b.mesh.scale.set(1.25, Math.min(1.45, 0.45 + b.fill * 0.62), 1.05);
            if (b.heat > 0.5) {
              b.mat.color.set('#fff2c4');
              b.mat.emissive.set('#ff7a18');
              b.mat.emissiveIntensity = 1.25 * b.heat;
            } else if (b.heat > 0.12) {
              b.mat.color.set('#e86a3a');
              b.mat.emissive.set('#b82c10');
              b.mat.emissiveIntensity = 0.8 * b.heat;
            } else if (b.fill > 1.6) {
              b.mat.color.set('#5c4338');
              b.mat.emissive.set('#000000');
              b.mat.emissiveIntensity = 0;
            } else {
              b.mat.color.set('#c8d6e4');
              b.mat.emissive.set('#000000');
              b.mat.emissiveIntensity = 0;
            }
          }
        }
        avgFill /= Math.max(1, this.weldBeads.length);
        if (this.weldRodMesh) this.weldRodMesh.scale.y = Math.max(0.45, 1 - avgFill * 0.55);
        if (!held) {
          this.instruction = 'Aligned! Grab the welding stick and run a steady bead across the seam!';
        } else {
          this.instruction = `Welding seam (${filled}/10) — keep a steady pace along the groove!`;
        }
        if (filled >= this.weldBeads.length) {
          const coverage = filled / this.weldBeads.length;
          let consSum = 0;
          let precSum = 0;
          for (const b of this.weldBeads) {
            consSum += Math.max(0, 1 - Math.abs(b.fill - 1.05) / 0.95);
            precSum += b.samples > 0 ? Math.max(0, 1 - b.driftSum / b.samples / 0.085) : 0.7;
          }
          const qualityPct = Math.round(
            coverage * 40 +
              (consSum / this.weldBeads.length) * 35 +
              (precSum / this.weldBeads.length) * 25,
          );
          const grade = qualityPct >= 90 ? 'S' : qualityPct >= 78 ? 'A' : qualityPct >= 62 ? 'B' : 'C';
          const pts = Math.max(40, Math.round(qualityPct * 1.05));
          if (this.weldArcFlash) this.weldArcFlash.visible = false;
          this.pop(new THREE.Vector3(-0.12, 1.28, -0.56), '#7ef0e4', 8, 1.15);
          this.pop(new THREE.Vector3(0.12, 1.28, -0.56), '#ffe066', 8, 1.15);
          this.award(pts, 'weld');
          this.instruction = `Weld Grade ${grade} (${qualityPct}%) — Anchor locked!`;
          this.weldInspectT = 0.85;
        }
      }
    } else if (mech === 'stakes' && this.cooldown <= 0) {
      for (const stake of this.items) {
        if (stake.role !== 'socket' || stake.done) continue;
        if (toolPoints.some((pt) => pt.distanceTo(stake.obj.position) < HIT_RADIUS)) {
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
        const aimHand = localHands.find((lh) => lh.sample.grabHeld || lh.sample.grabDown);
        if (aimHand) this.aimDishToward(aimHand.pos);
        // Measure perpendicular distance from live dish beam ray to active orbital ring
        _tmpA.set(0, 1, 0).applyQuaternion(dish.obj.quaternion).normalize();
        _tmpB.subVectors(band.obj.position, DISH_PIVOT);
        const proj = Math.max(0, _tmpB.dot(_tmpA));
        const perp = _tmpB.addScaledVector(_tmpA, -proj).length();
        if (perp < 0.14) {
          this.dishLockT += dt;
          if (this.dishLockT >= 0.18) {
            this.dishLockT = 0;
            band.done = true;
            band.obj.visible = false;
            this.pop(band.obj.position, '#45f086');
            this.award(35, 'dish');
            this.cooldown = 0.25;
            const next = this.nextOpen('socket');
            if (next) next.obj.visible = true;
            else this.resetWave();
          }
        } else {
          this.dishLockT = Math.max(0, this.dishLockT - dt * 2);
        }
      }
    }
    if (mech === 'valve') {
      this.syncValveArm();
      if (this.valveNeedle) {
        const targetRot = 1.1 - this.valvePressure * 2.1;
        this.valveNeedle.rotation.z = THREE.MathUtils.lerp(this.valveNeedle.rotation.z, targetRot, Math.min(1, dt * 8));
      }
    }
    if (mech === 'splice') this.syncSpliceCables();
  }

  private lockCipherRing(ring: FieldItem, pts: number, color: string): void {
    ring.obj.rotation.z = 0;
    ring.progress = 0;
    ring.done = true;
    this.cipherRingHolder = null;
    this.pop(ring.obj.position, color, 8, 1.15);
    this.award(pts, 'cipher');
    this.cipherRingIndex++;
    this.paintCipherRings();
    if (!this.nextOpen('socket')) {
      if (this.cipherBeam) this.cipherBeam.visible = true;
      this.award(this.fieldMeta.mechanic === 'cipher-timing' ? 45 : 40, 'cipher');
      this.cipherCelebrateT = 0.35;
    }
  }

  private attemptTimingLock(active: FieldItem): void {
    const err = Math.abs(normalizeAngle(active.obj.rotation.z));
    if (err <= 0.18) {
      this.lockCipherRing(active, 40, '#ffe066');
      this.cooldown = 0.18;
    } else if (err <= 0.36) {
      this.lockCipherRing(active, 30, '#7ef0e4');
      this.cooldown = 0.18;
    } else {
      this.cipherMissFlash = 0.24;
      this.events.push({ kind: 'miss' });
      this.cooldown = 0.22;
    }
  }

  /** Handle direct tap/click pokes (e.g. tapping the detonator plunger, cipher timing lock, or weld lever). */
  poke(worldPoint: THREE.Vector3): void {
    if (this.cooldown > 0) return;
    this.root.worldToLocal(this.localPos.copy(worldPoint));
    const mech = this.fieldMeta.mechanic;
    if (mech === 'slice' && this.hiddenRevealT <= 0) {
      const bug = this.items.find((it) => it.group === 'bug' && !it.done && this.localPos.distanceTo(it.obj.position) < HIT_RADIUS * 1.35);
      if (bug) {
        bug.done = true;
        bug.obj.visible = false;
        this.pop(bug.obj.position, '#ffe066', 7, 1.0);
        this.award(15, 'stake');
        this.cooldown = 0.1;
      }
      return;
    }
    if (mech === 'charge') {
      const seamsLeft = this.items.some((it) => it.group === 'seam' && !it.done);
      const det = this.items.find((it) => it.id === 'detonator');
      if (this.chargeDetonateT <= 0 && !seamsLeft && det && !det.done) {
        _tmpA.copy(det.obj.position);
        _tmpA.y += 0.125;
        const detDist = Math.min(this.localPos.distanceTo(det.obj.position), this.localPos.distanceTo(_tmpA));
        if (detDist < HIT_RADIUS * 1.6) {
          det.done = true;
          this.plungerPressT = 0.45;
          this.boulderPulse = 1.0;
          this.chargeDetonateT = 0.45;
          this.instruction = 'BOOM! Seam breached! (+85)';
          this.pop(new THREE.Vector3(0, 1.38, -0.56), '#ff8a2a', 12, 1.55);
          for (const s of this.items) {
            if (s.group === 'seam') this.pop(s.obj.position, '#ffe066', 7, 1.25);
          }
          this.award(85, 'detonate');
          this.cooldown = 0.3;
        }
      }
    } else if (mech === 'cipher-timing' && this.cipherCelebrateT <= 0) {
      const rings = this.items.filter((it) => it.id.startsWith('ring-'));
      const active = rings[this.cipherRingIndex];
      if (active && !active.done) this.attemptTimingLock(active);
    } else if (mech === 'weld') {
      // Weld Anchor is a direct fit-up + stick arc weld pass; poke does not bypass welding.
      return;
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
    if (this.fieldMeta.mechanic === 'dig') {
      for (const h of this.digHalos) h.visible = true;
    }
    if (this.fieldMeta.mechanic === 'slice') {
      const nextBug = this.items.find((it) => it.group === 'bug' && !it.done);
      if (nextBug) {
        return {
          from: new THREE.Vector3(0.32, 1.48, -0.34),
          to: nextBug.obj.position.clone(),
        };
      }
      const machete = this.items.find((it) => it.group === 'machete');
      const nextBrush = this.items.find((it) => it.group === 'brush' && !it.done);
      return {
        from: (machete?.obj.position ?? new THREE.Vector3(-0.36, 1.3, -0.42)).clone(),
        to: (nextBrush?.obj.position ?? new THREE.Vector3(0, 1.36, -0.56)).clone(),
      };
    }
    if (this.fieldMeta.mechanic === 'weld') {
      if (!this.weldAligned) {
        const bracket = this.items.find((it) => it.id === 'anchor-bracket');
        return {
          from: (bracket?.obj.position ?? new THREE.Vector3(-0.1, 1.24, -0.34)).clone(),
          to: new THREE.Vector3(0, 1.24, -0.50),
        };
      }
      return {
        from: new THREE.Vector3(-0.16, 1.29, -0.56),
        to: new THREE.Vector3(0.16, 1.29, -0.56),
      };
    }
    if (this.fieldMeta.mechanic === 'dig') {
      const scoop = this.items.find((it) => it.id === 'scoop');
      return {
        from: (scoop?.obj.position ?? new THREE.Vector3(-0.38, 1.32, -0.42)).clone(),
        to: new THREE.Vector3(-0.26, 1.29, -0.54),
        toAlt: new THREE.Vector3(0.26, 1.29, -0.54),
      };
    }
    if (this.fieldMeta.mechanic === 'charge') {
      const seamsLeft = this.items.some((it) => it.group === 'seam' && !it.done);
      if (!seamsLeft) {
        const det = this.items.find((it) => it.id === 'detonator');
        const dp = (det?.obj.position ?? new THREE.Vector3(0.36, 1.225, -0.42)).clone();
        return { from: dp.clone().add(new THREE.Vector3(0, 0.22, 0.06)), to: dp };
      }
    }
    if (this.fieldMeta.mechanic === 'dish') {
      return {
        from: new THREE.Vector3(-0.22, 1.58, -0.62),
        to: new THREE.Vector3(0.2, 1.54, -0.58),
        toAlt: new THREE.Vector3(0.2, 1.54, -0.58),
      };
    }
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
