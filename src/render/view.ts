import * as THREE from 'three';
import {
  BIOME_THEMES,
  biomeFeatureStyle,
  BUILDING_STATS,
  GUILD_LIVERIES,
  isRelicKind,
  RESOURCE_ASSET_ID,
  RESOURCE_COLOR,
  UNIT_KINDS,
  UNIT_STATS,
  type GuildLivery,
  type KilnFire,
  type UnitKind,
} from '../sim/defs.ts';
import type { MapFeature, ResourceNode, Simulation, Unit } from '../sim/sim.ts';
import { SURFACE_CAUSEWAY, SURFACE_RESONANT, SURFACE_SCREE } from '../sim/map.ts';
import type { GameAsset } from '../assets/registry.ts';
import { getCoreNodeLayers } from '../assets/placeholders.ts';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildFeatureModel } from '../assets/flora/build.ts';
import { DEATH_CLIP_NAMES, DEATH_EXPLODE_AT, WALK_STRIDE_CYCLE_LOCAL } from '../assets/rigkit.ts';
import {
  crackHeight,
  createHoverHighlightMaterial,
  createUnitMaterial,
  paintHullFinish,
  paintTeam,
  setSelectionHighlight,
  setUnitTime,
  woundTint,
} from './materials.ts';

export type HoverTarget = {
  kind: 'unit' | 'building' | 'node' | 'feature' | 'obelisk';
  id: number;
  owner?: number;
};
import type { RoleCard } from '../ui/role-hints.ts';
import type { HoverTipSize } from '../ui/settings.ts';
import type { FieldDrillTarget } from '../training/field-catalog.ts';
import type { FactionSkin, RivalId } from '../theme/frontier.ts';
import { factionMarkGeometry, factionMarkMaterial } from '../theme/silhouettes.ts';
import { skinForOwner } from '../theme/frontier.ts';
import { Phase2Fx } from './phase2fx.ts';
import { Phase3Fx } from './phase3fx.ts';
import { Phase4Fx } from './phase4fx.ts';
import { EnvironmentLayer, lodMetricSq, resolveLodNear } from './environment.ts';
import { attachMicroDetail, getBiomeMesoMaps, setDetailTableScale } from './detail-maps.ts';
import { getFoliageCanopyPBR, getWoodBarkPBR } from './pbr-surfaces.ts';
import type { MapPoint } from '../sim/phase2.ts';

const MAX = 256;
const SKINNED_CAP_DESKTOP = 48;
const SKINNED_CAP_VR = 18;
const UNIT_SKIN_DIST_DESKTOP = 64;
const UNIT_SKIN_DIST_VR = 26;
const LOD_NEAR_DIST_DESKTOP = 44;
const LOD_FAR_DIST_DESKTOP = 52;
const LOD_NEAR_DIST_VR = 20;
const LOD_FAR_DIST_VR = 25;
const TERRAIN_CHUNK = 64;
const TERRAIN_LOD0_DIST = 96;
const TERRAIN_LOD1_DIST = 116;
const TERRAIN_LOD0_DIST_VR = 64;
const TERRAIN_LOD1_DIST_VR = 80;
const MAX_LOD0_BUILDS_PER_FRAME = 2;

interface TerrainChunk {
  group: THREE.Group;
  cx: number;
  cz: number;
  x0: number;
  z0: number;
  cw: number;
  ch: number;
  lod1Mesh: THREE.Mesh;
  lod0Mesh: THREE.Mesh | null;
}
const TEAM = [new THREE.Color(GUILD_LIVERIES.sunburst.color), new THREE.Color(GUILD_LIVERIES.amethyst.color)];
const HULL = [new THREE.Color(GUILD_LIVERIES.sunburst.lumenHull), new THREE.Color(GUILD_LIVERIES.amethyst.umbraHull)];
const LANCE_GLOW = new THREE.Color('#9ef5ff');
const PLATE_TRIM = new THREE.Color('#ffcf6e');
const _matrix = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _start = new THREE.Vector3();
const _end = new THREE.Vector3();
const _color = new THREE.Color();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _barQuat = new THREE.Quaternion();
const _barRight = new THREE.Vector3(1, 0, 0);
const _barFwd = new THREE.Vector3(0, 0, 1);

interface SkinnedSlot {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  action: string;
  activeAction: THREE.AnimationAction | null;
  lastOwner: number;
  lastFlash: boolean;
  lastWound: number;
  lastLivery: number;
  lastKiln: KilnFire | null;
  kilnCrest: THREE.Object3D | null;
  muzzleObj: THREE.Object3D | null;
  muzzleLObj: THREE.Object3D | null;
  muzzleRObj: THREE.Object3D | null;
}

interface UnitBatch {
  kind: UnitKind;
  mesh: THREE.InstancedMesh;
  anim: THREE.InstancedBufferAttribute;
  team: THREE.InstancedBufferAttribute;
  hull: THREE.InstancedBufferAttribute;
  hullMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] | null;
  forgeRivalMats: Map<THREE.Material, THREE.Material> | null;
  forgeOrigMats: Map<THREE.Material, THREE.Material> | null;
  skinnedById: Map<number, SkinnedSlot>;
  skinnedPool: SkinnedSlot[];
  asset: GameAsset;
}

interface Bolt {
  x: number;
  z: number;
  tx: number;
  tz: number;
  sy?: number;
  ty?: number;
  life: number;
  maxLife: number;
  color: number;
  focused: boolean;
  kiln: KilnFire | null;
  skin: FactionSkin;
  colorOverride?: string;
  thickScale?: number;
}

interface Beam {
  x: number;
  z: number;
  tx: number;
  tz: number;
  sy?: number;
  ty?: number;
  life: number;
  maxLife: number;
  owner: number;
  secondary: boolean;
  skin: FactionSkin;
  colorOverride?: string;
  thickScale?: number;
}

interface Wave {
  x: number;
  z: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
}

interface Ping {
  x: number;
  z: number;
  life: number;
}

interface Scar {
  x: number;
  z: number;
  radius: number;
  rot: number;
  life: number;
  maxLife: number;
  color: string;
}

interface Shard {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  spin: number;
  life: number;
  maxLife: number;
  scale: number;
  color: string;
}

interface MuzzleFx {
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
  color: string;
  scale: number;
}

interface SmokePuff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  color: string;
}

interface UnitPose {
  yaw: number;
  recoil: number;
  lastFlash: number;
  lastAttackT: number;
  prevX: number;
  prevZ: number;
  frameDist: number;
  speedSmooth: number;
  yawRate: number;
  slopePitch: number;
  slopeRoll: number;
  walkCycleNorm: number;
  exploded: boolean;
}

interface Flare {
  x: number;
  z: number;
  life: number;
  group: THREE.Group;
}

interface Callout {
  x: number;
  baseY: number;
  z: number;
  life: number;
  maxLife: number;
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  tex: THREE.CanvasTexture;
}

const FLARE_LIFE = 12;
const FLARE_CLUSTER = 6;
const FLARE_CAP = 4;
const CALLOUT_CAP = 12;
const CALLOUT_LIFE = 1.5;

const MAX_ORDER_VERTS = 512;

export class Battlefield {
  readonly table = new THREE.Group();
  readonly mapRoot = new THREE.Group();
  private readonly leanPivot = new THREE.Group();
  private coachCanvas = document.createElement('canvas');
  private coachTex: THREE.CanvasTexture;
  private coachMesh: THREE.Mesh;
  private coachText = '';
  private rimMinimapGroup: THREE.Group | null = null;
  private rimMinimapMesh: THREE.Mesh | null = null;
  private rimMinimapTex: THREE.CanvasTexture | null = null;
  private sim: Simulation;
  private batches = new Map<UnitKind, UnitBatch>();
  private farBuildingBatches = new Map<string, { hull: THREE.InstancedMesh; team: THREE.InstancedMesh; hullCount: number; teamCount: number; prevHull: number; prevTeam: number }>();
  private buildings = new Map<number, THREE.Group>();
  private nodeMeshes = new Map<number, THREE.Object3D>();
  private nodeSockets!: THREE.InstancedMesh;
  private nodeSocketMat!: THREE.MeshStandardMaterial;
  private coreNodeBatches!: Record<'shard' | 'flux' | 'cinder', { mesh: THREE.InstancedMesh; bob?: boolean; baseY?: number; prevCount: number }[]>;
  private featureMeshes = new Map<number, THREE.Group>();
  private fogMesh: THREE.Mesh | null = null;
  private fogColors: Float32Array | null = null;
  private fogTex: THREE.DataTexture | null = null;
  private fogTexData: Uint8Array | null = null;
  private terrainChunks: TerrainChunk[] = [];
  private terrainSharedMat: THREE.MeshStandardMaterial | null = null;
  private tableDressGroup = new THREE.Group();
  private dressedW = 0;
  private dressedH = 0;
  private rings: THREE.InstancedMesh;
  private umbraRings: THREE.InstancedMesh;
  private airAuraRings: THREE.InstancedMesh;
  private airAuraCones: THREE.InstancedMesh;
  private prevAirAuraCount = 0;
  private bars: THREE.InstancedMesh;
  private barBacks: THREE.InstancedMesh;
  private barCursor = 0;
  private liveries: [GuildLivery, GuildLivery] = [GUILD_LIVERIES.sunburst, GUILD_LIVERIES.amethyst];
  private playerSkin: FactionSkin = 'redline';
  private rivalSkin: FactionSkin = 'varn';
  private curveSmoothness = 1;
  private lowerRing: THREE.Mesh | null = null;
  private obeliskHalo: THREE.Mesh | null = null;
  private factionMarks = new Map<string, THREE.InstancedMesh>();
  private liverySerial = 0;
  private cornerLamps: THREE.Mesh[] = [];
  private plinthMat: THREE.MeshStandardMaterial | null = null;
  private lipMat: THREE.MeshStandardMaterial | null = null;
  private chamberGroup: THREE.Group | null = null;
  private chamberGlassMat: THREE.MeshBasicMaterial | null = null;
  private chamberTrimMat: THREE.MeshBasicMaterial | null = null;
  private buildingPads: THREE.InstancedMesh;
  private buildingPadCursor = 0;
  private grandGlasswright = false;
  private cornerCrowns: THREE.Mesh[] = [];
  private carries: THREE.InstancedMesh;
  private boltsMesh: THREE.InstancedMesh;
  private beamsMesh: THREE.InstancedMesh;
  private wavesMesh: THREE.InstancedMesh;
  private pingsMesh: THREE.InstancedMesh;
  private scarsMesh: THREE.InstancedMesh;
  private scars: Scar[] = [];
  private shardsMesh: THREE.InstancedMesh;
  private shards: Shard[] = [];
  private tetherBeams: THREE.InstancedMesh;
  private tetherBeamCursor = 0;
  private prevTetherBeamCount = 0;
  private workSparkT = 0;
  private muzzles: THREE.InstancedMesh;
  private muzzleFx: MuzzleFx[] = [];
  private smokeMesh: THREE.InstancedMesh;
  private smokePuffs: SmokePuff[] = [];
  private damageSmokeT = 0;
  private fieldMarkers: THREE.InstancedMesh;
  private waypointPips: THREE.InstancedMesh;
  private vetBadges: THREE.InstancedMesh;
  private shadows: THREE.InstancedMesh;
  private shadowCursor = 0;
  private prevShadowCount = 0;
  private readonly unitPoses = new Map<number, UnitPose>();
  onUnitExplode: ((x: number, z: number, kind: UnitKind) => void) | null = null;
  private weldSparkT = 0;
  private resonantPadMeshes: THREE.Mesh[] = [];
  private orderLines: THREE.LineSegments;
  private orderPos: Float32Array;
  private orderCol: Float32Array;
  private focusRing: THREE.Mesh;
  private fieldTargetRing: THREE.Mesh;
  private ghost: THREE.Group | null = null;
  private ghostKey = '';
  private ghostPadFill: THREE.MeshBasicMaterial | null = null;
  private ghostPadBorder: THREE.LineBasicMaterial | null = null;
  private ghostCornerMat: THREE.MeshBasicMaterial | null = null;
  private ghostLastOk: boolean | null = null;
  private cursorRing: THREE.Mesh;
  private cursorInner: THREE.Mesh;
  private sweepBubble: THREE.Group;
  private dropArc: THREE.Line;
  private dropArcPos = new Float32Array(17 * 3);
  private rallyFlag: THREE.Group;
  private hoverEntityId: number | null = null;
  private hoverTarget: HoverTarget | null = null;
  private hoverShaderMat = createHoverHighlightMaterial();
  private hoverOverlay = new THREE.Group();
  private hoverOverlayKey = '';
  private hoverProxyPairs: { proxy: THREE.Mesh; src: THREE.Mesh }[] = [];
  private readonly _invMapRoot = new THREE.Matrix4();
  private hoverCard: THREE.Sprite | null = null;
  private hoverCardCanvas: HTMLCanvasElement | null = null;
  private hoverCardTex: THREE.CanvasTexture | null = null;
  private hoverCardSig = '';
  private hoverTipSize: HoverTipSize = 'compact';
  private hoverCardBaseW = 1.95;
  private hoverCardBaseH = 0.28;
  private readonly _hoverWorldPos = new THREE.Vector3();
  private rangeRing: THREE.Mesh;
  private bolts: Bolt[] = [];
  private beams: Beam[] = [];
  private waves: Wave[] = [];
  private pings: Ping[] = [];
  private flares: Flare[] = [];
  private flarePool: THREE.Group[] = [];
  private callouts: Callout[] = [];
  private calloutPool: Callout[] = [];
  private time = 0;
  private fogSeen = -1;
  private vr = false;
  private readonly unitBuckets: Record<UnitKind, Unit[]> = {
    courier: [],
    dart: [],
    rampart: [],
    prism: [],
    bastion: [],
    warden: [],
    skydrone: [],
  };
  private readonly wantedNodes = new Set<number>();
  private readonly wantedSkinned = new Set<number>();
  private readonly wantedBuildings = new Set<number>();
  private prevRingCount = 0;
  private prevUmbraRingCount = 0;
  private prevBarCount = 0;
  private prevCarryCount = 0;
  private cracks: THREE.InstancedMesh;
  private crackCursor = 0;
  private crackMarks: { x: number; z: number; hall: boolean }[] = [];
  private motes: THREE.InstancedMesh;
  private moteCursor = 0;
  private prevCrackCount = 0;
  private compassTicks: THREE.InstancedMesh;
  private obeliskGroup: THREE.Group | null = null;
  private obeliskBeam: THREE.Mesh | null = null;
  private obeliskCrystal: THREE.Mesh | null = null;
  private obeliskRing: THREE.Mesh | null = null;
  private obeliskSocketMat: THREE.MeshStandardMaterial | null = null;
  readonly env: EnvironmentLayer;
  readonly phase2: Phase2Fx;
  readonly phase3: Phase3Fx;
  readonly phase4: Phase4Fx;
  private lodTimer = 1;
  private lastFocusDist = 28;
  private lod0Buildings = 0;
  private lod1Buildings = 0;
  private lodOverride: 'auto' | 'lod0' | 'lod1' = 'lod0';
  private readonly _camWorldPos = new THREE.Vector3();
  private readonly _camMapPos = new THREE.Vector3(20, 22, 38);
  private readonly _camForward = new THREE.Vector3();
  private readonly _camForwardMap = new THREE.Vector3();
  private readonly _focusPoint = new THREE.Vector3(20, 0.5, 20);
  private readonly _focusSummary = { x: 20, z: 20, span: 16 };
  private readonly _tmpMatInv = new THREE.Matrix4();

  private readonly rootScene: THREE.Scene;

  constructor(
    scene: THREE.Scene,
    sim: Simulation,
    private readonly assets: Map<string, GameAsset>,
  ) {
    this.rootScene = scene;
    this.sim = sim;
    this.table.name = 'table';
    this.table.position.set(0, 0.92, -0.45);
    this.table.scale.setScalar(0.04);
    scene.add(this.table);
    this.leanPivot.name = 'table-lean';
    this.table.add(this.leanPivot);
    this.mapRoot.position.set(-sim.map.w / 2, 0, -sim.map.h / 2);
    this.leanPivot.add(this.mapRoot);
    this.coachCanvas.width = 1024;
    this.coachCanvas.height = 192;
    this.coachTex = new THREE.CanvasTexture(this.coachCanvas);
    this.coachTex.colorSpace = THREE.SRGBColorSpace;
    this.coachMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 2.6),
      new THREE.MeshBasicMaterial({ map: this.coachTex, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.coachMesh.name = 'coach-plaque';
    this.coachMesh.position.set(0, 1.7, sim.map.h / 2 + 0.85);
    this.coachMesh.visible = false;
    this.leanPivot.add(this.coachMesh);
    this.tableDressGroup.name = 'table-dress';
    this.table.add(this.tableDressGroup);
    this.dressTable(sim.map.w, sim.map.h);
    this.env = new EnvironmentLayer(scene, this.mapRoot);
    this.phase2 = new Phase2Fx(this.mapRoot);
    this.phase3 = new Phase3Fx(this.mapRoot);
    this.phase4 = new Phase4Fx(this.mapRoot);
    this.chamberGroup = this.buildCommandChamber();
    scene.add(this.chamberGroup);
    this.rings = this.makeInstances(new THREE.RingGeometry(0.42, 0.55, 20), new THREE.MeshBasicMaterial({ color: '#f4efe4', side: THREE.DoubleSide }), 160);
    this.umbraRings = this.makeInstances(new THREE.RingGeometry(0.44, 0.59, 6), new THREE.MeshBasicMaterial({ color: '#f4efe4', side: THREE.DoubleSide }), 128);
    this.airAuraRings = this.makeInstances(
      new THREE.RingGeometry(0.94, 1.0, 32),
      new THREE.MeshBasicMaterial({ color: '#63f0e4', transparent: true, opacity: 0.44, side: THREE.DoubleSide, depthWrite: false }),
      32,
    );
    this.airAuraRings.geometry.rotateX(-Math.PI / 2);
    this.airAuraRings.name = 'air-aura-rings';
    this.airAuraRings.count = 0;
    this.airAuraRings.raycast = () => {};
    this.airAuraCones = this.makeInstances(
      new THREE.CylinderGeometry(0.14, 1.0, 1.0, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: '#63f0e4', transparent: true, opacity: 0.14, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }),
      32,
    );
    this.airAuraCones.name = 'air-aura-cones';
    this.airAuraCones.count = 0;
    this.airAuraCones.raycast = () => {};
    this.bars = this.makeInstances(new THREE.PlaneGeometry(1, 0.12), new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide, depthWrite: false }), 160);
    this.bars.renderOrder = 3;
    this.barBacks = this.makeInstances(
      new THREE.PlaneGeometry(1, 0.16),
      new THREE.MeshBasicMaterial({ color: '#0c1016', transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false }),
      160,
    );
    this.barBacks.renderOrder = 2;
    this.barBacks.name = 'health-bar-backs';
    this.cracks = this.makeInstances(
      new THREE.BoxGeometry(0.14, 1, 0.045),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.92, depthWrite: false }),
      160,
    );
    this.motes = this.makeInstances(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.95, depthWrite: false }),
      64,
    );
    this.motes.name = 'idle-motes';
    this.compassTicks = this.makeInstances(
      new THREE.BoxGeometry(0.9, 0.16, 0.24),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false }),
      16,
    );
    this.compassTicks.name = 'rim-compass';
    this.rangeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.0, 40),
      new THREE.MeshBasicMaterial({
        color: '#7ef0e4',
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.rangeRing.rotation.x = -Math.PI / 2;
    this.rangeRing.visible = false;
    this.rangeRing.raycast = () => {};
    this.rangeRing.name = 'range-ring';
    this.mapRoot.add(this.rangeRing);
    this.buildObelisk();
    this.carries = this.makeInstances(new THREE.OctahedronGeometry(0.1, 0), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.4, roughness: 0.2 }), 128);
    this.boltsMesh = this.makeInstances(new THREE.CylinderGeometry(0.04, 0.015, 1, 5), new THREE.MeshBasicMaterial({ color: '#ffffff' }), 48);
    this.beamsMesh = this.makeInstances(
      new THREE.CylinderGeometry(0.055, 0.055, 1, 6),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 }),
      40,
    );
    this.wavesMesh = this.makeInstances(
      new THREE.RingGeometry(0.22, 0.42, 18),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
      40,
    );
    this.pingsMesh = this.makeInstances(new THREE.RingGeometry(0.15, 0.28, 12), new THREE.MeshBasicMaterial({ color: '#f0c27a', transparent: true, opacity: 0.9, side: THREE.DoubleSide }), 12);
    this.scarsMesh = this.makeInstances(
      new THREE.CircleGeometry(0.55, 7),
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      48,
    );
    this.scarsMesh.name = 'battle-scars';
    this.shadows = this.makeInstances(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: blobShadowTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.62,
      }),
      560,
    );
    this.shadows.name = 'contact-shadows';
    this.shadows.renderOrder = 0;
    this.buildingPads = this.makeInstances(
      new THREE.BoxGeometry(1, 0.08, 1),
      new THREE.MeshStandardMaterial({
        color: '#2c333d',
        roughness: 0.82,
        metalness: 0.28,
      }),
      220,
    );
    this.buildingPads.name = 'building-foundation-pads';
    this.buildingPads.count = 0;
    this.buildingPads.raycast = () => {};
    this.nodeSocketMat = new THREE.MeshStandardMaterial({
      color: '#5a5a5a',
      roughness: 0.86,
      metalness: 0.14,
      flatShading: true,
    });
    this.nodeSockets = this.makeInstances(
      new THREE.CylinderGeometry(1.08, 1.48, 0.16, 8),
      this.nodeSocketMat,
      96,
    );
    this.nodeSockets.name = 'resource-node-sockets';
    this.nodeSockets.count = 0;
    this.nodeSockets.raycast = () => {};
    const makeCoreBatch = (kind: 'shard' | 'flux' | 'cinder') =>
      getCoreNodeLayers(kind).map((layer, idx) => {
        const mesh = this.makeInstances(layer.geometry, layer.material, 64);
        mesh.name = `core-node-${kind}-${idx}`;
        mesh.count = 0;
        mesh.raycast = () => {};
        return { mesh, bob: layer.bob, baseY: layer.baseY, prevCount: 0 };
      });
    this.coreNodeBatches = {
      shard: makeCoreBatch('shard'),
      flux: makeCoreBatch('flux'),
      cinder: makeCoreBatch('cinder'),
    };
    this.shardsMesh = this.makeInstances(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.18,
        metalness: 0.28,
        emissive: '#333333',
        emissiveIntensity: 0.42,
      }),
      160,
    );
    this.shardsMesh.name = 'glass-shards';
    this.tetherBeams = this.makeInstances(
      new THREE.CylinderGeometry(0.032, 0.032, 1, 5),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.78, depthWrite: false }),
      48,
    );
    this.tetherBeams.name = 'tether-beams';
    this.tetherBeams.raycast = () => {};
    this.muzzles = this.makeInstances(
      new THREE.OctahedronGeometry(0.16, 0),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.92, depthWrite: false }),
      32,
    );
    this.muzzles.name = 'muzzle-flashes';
    this.smokeMesh = this.makeInstances(
      new THREE.IcosahedronGeometry(0.16, 0),
      new THREE.MeshStandardMaterial({
        color: '#2b282c',
        roughness: 0.95,
        metalness: 0.05,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
      64,
    );
    this.smokeMesh.name = 'damage-smoke';
    this.fieldMarkers = this.makeInstances(
      new THREE.OctahedronGeometry(0.2, 0),
      new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.82, depthWrite: false }),
      24,
    );
    this.fieldMarkers.name = 'field-site-markers';
    this.fieldMarkers.raycast = () => {};
    this.waypointPips = this.makeInstances(
      new THREE.OctahedronGeometry(0.14, 0),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.88, depthWrite: false }),
      64,
    );
    this.waypointPips.name = 'waypoint-pips';
    this.waypointPips.raycast = () => {};
    this.vetBadges = this.makeInstances(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshBasicMaterial({ color: '#ffe066', depthWrite: false }),
      96,
    );
    this.vetBadges.name = 'veteran-badges';
    this.vetBadges.raycast = () => {};
    this.orientFlat(this.rings);
    this.orientFlat(this.umbraRings);
    this.orientFlat(this.wavesMesh);
    this.orientFlat(this.pingsMesh);
    this.orientFlat(this.scarsMesh);
    this.orientFlat(this.shadows);
    this.orderPos = new Float32Array(MAX_ORDER_VERTS * 3);
    this.orderCol = new Float32Array(MAX_ORDER_VERTS * 3);
    const orderGeo = new THREE.BufferGeometry();
    orderGeo.setAttribute('position', new THREE.BufferAttribute(this.orderPos, 3));
    orderGeo.setAttribute('color', new THREE.BufferAttribute(this.orderCol, 3));
    orderGeo.setDrawRange(0, 0);
    this.orderLines = new THREE.LineSegments(
      orderGeo,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.65 }),
    );
    this.orderLines.frustumCulled = false;
    this.mapRoot.add(this.orderLines);
    this.cursorRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.62, 20),
      new THREE.MeshBasicMaterial({ color: '#7ef0e4', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.cursorRing.rotation.x = -Math.PI / 2;
    this.cursorRing.visible = false;
    this.cursorInner = new THREE.Mesh(
      new THREE.RingGeometry(0.14, 0.24, 4),
      new THREE.MeshBasicMaterial({ color: '#7ef0e4', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.cursorInner.position.z = 0.01;
    this.cursorRing.add(this.cursorInner);
    this.mapRoot.add(this.cursorRing);
    this.sweepBubble = new THREE.Group();
    this.sweepBubble.name = 'vr-sweep-bubble';
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: '#7ef0e4',
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.0, 32),
      new THREE.MeshBasicMaterial({
        color: '#7ef0e4',
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.04;
    this.sweepBubble.add(dome, halo);
    this.sweepBubble.visible = false;
    this.sweepBubble.raycast = () => {};
    this.mapRoot.add(this.sweepBubble);
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute('position', new THREE.BufferAttribute(this.dropArcPos, 3));
    this.dropArc = new THREE.Line(
      arcGeo,
      new THREE.LineBasicMaterial({ color: '#8ee08a', transparent: true, opacity: 0.78, depthWrite: false }),
    );
    this.dropArc.visible = false;
    this.dropArc.frustumCulled = false;
    this.mapRoot.add(this.dropArc);
    this.rallyFlag = new THREE.Group();
    this.rallyFlag.name = 'rally-flag';
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.035, 1.05, 6),
      new THREE.MeshBasicMaterial({ color: '#f4efe4' }),
    );
    pole.position.y = 0.52;
    const pennant = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.52, 3),
      new THREE.MeshBasicMaterial({ color: '#f0c27a' }),
    );
    pennant.name = 'pennant';
    pennant.rotation.z = -Math.PI / 2;
    pennant.position.set(0.26, 0.9, 0);
    this.rallyFlag.add(pole, pennant);
    this.rallyFlag.visible = false;
    this.mapRoot.add(this.rallyFlag);
    const focusGeo = new THREE.RingGeometry(0.64, 0.84, 6);
    focusGeo.rotateX(-Math.PI / 2);
    this.focusRing = new THREE.Mesh(
      focusGeo,
      new THREE.MeshBasicMaterial({ color: '#ff9d73', transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
    );
    this.focusRing.visible = false;
    this.mapRoot.add(this.focusRing);
    this.fieldTargetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 0.96, 6),
      new THREE.MeshBasicMaterial({
        color: '#ffe066',
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.fieldTargetRing.rotation.x = -Math.PI / 2;
    this.fieldTargetRing.visible = false;
    this.fieldTargetRing.raycast = () => {};
    this.mapRoot.add(this.fieldTargetRing);
    this.hoverOverlay.name = 'hover-shader-overlay';
    this.hoverOverlay.visible = false;
    this.hoverOverlay.renderOrder = 20;
    this.hoverOverlay.raycast = () => {};
    this.mapRoot.add(this.hoverOverlay);
    for (const kind of UNIT_KINDS) this.batches.set(kind, this.makeBatch(kind));
    this.ensureFactionMarks();
    this.rebuildMap();
  }

  bind(sim: Simulation): void {
    this.sim = sim;
    this.fogSeen = -1;
    this.bolts = [];
    this.beams = [];
    this.waves = [];
    this.pings = [];
    this.scars = [];
    this.shards = [];
    this.tetherBeams.count = 0;
    this.tetherBeamCursor = 0;
    this.prevTetherBeamCount = 0;
    this.workSparkT = 0;
    this.muzzleFx = [];
    this.smokePuffs = [];
    this.damageSmokeT = 0;
    this.unitPoses.clear();
    this.clearFlares();
    this.crackCursor = 0;
    this.cracks.count = 0;
    this.prevCrackCount = 0;
    this.boltsMesh.count = 0;
    this.beamsMesh.count = 0;
    this.wavesMesh.count = 0;
    this.pingsMesh.count = 0;
    this.scarsMesh.count = 0;
    this.shardsMesh.count = 0;
    this.muzzles.count = 0;
    this.smokeMesh.count = 0;
    this.fieldMarkers.count = 0;
    this.waypointPips.count = 0;
    this.vetBadges.count = 0;
    this.shadows.count = 0;
    this.prevShadowCount = 0;
    this.rings.count = 0;
    this.umbraRings.count = 0;
    this.bars.count = 0;
    this.barBacks.count = 0;
    this.barCursor = 0;
    this.carries.count = 0;
    this.orderLines.geometry.setDrawRange(0, 0);
    this.cursorRing.visible = false;
    this.sweepBubble.visible = false;
    this.dropArc.visible = false;
    this.phase2.showToss({ x: 0, z: 0 }, null);
    this.phase2.clearAttackArc();
    this.rallyFlag.visible = false;
    this.hoverEntityId = null;
    this.hoverTarget = null;
    this.clearHoverOverlay();
    for (const batch of this.batches.values()) {
      for (const slot of batch.skinnedById.values()) {
        slot.mixer.stopAllAction();
        slot.action = '';
        slot.root.visible = false;
        batch.skinnedPool.push(slot);
      }
      batch.skinnedById.clear();
    }
    this.rebuildMap();
    for (const group of this.buildings.values()) {
      this.mapRoot.remove(group);
      disposeObject(group);
    }
    this.buildings.clear();
    if (this.ghost) {
      this.mapRoot.remove(this.ghost);
      disposeObject(this.ghost);
      this.ghost = null;
      this.ghostKey = '';
      this.ghostPadFill = null;
      this.ghostPadBorder = null;
      this.ghostCornerMat = null;
      this.ghostLastOk = null;
    }
  }

  /** Pre-compile shaders for all unit batches & chamber materials to eliminate first-spawn hitching on Quest 3. */
  warmShaders(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    try {
      renderer.compile(this.rootScene, camera);
    } catch {
      /* ignore headless mock failures */
    }
  }

  setChamberVisible(on: boolean): void {
    if (this.chamberGroup) this.chamberGroup.visible = on;
  }

  setBackdropVisible(on: boolean): void {
    this.env.setBackdropVisible(on);
  }

  triggerOrbitalStreak(colorHex: string): void {
    this.env.triggerOrbitalStreak(colorHex);
  }

  private unitAltitude(unit: Unit): number {
    const stat = UNIT_STATS[unit.kind];
    if (!stat.flying) return 0;
    const base = stat.flyAltitude ?? 2.15;
    if (!unit.alive) return base * Math.max(0, 1 - Math.min(1, unit.deathT / 0.85));
    return base + Math.sin(this.time * 2.6 + unit.id * 1.3) * 0.14;
  }

  setPassthrough(ar: boolean): void {
    this.env.setPassthrough(ar);
  }

  envDebug() {
    return {
      ...this.env.debugState(),
      lod0Buildings: this.lod0Buildings,
      lod1Buildings: this.lod1Buildings,
      chamberVisible: this.chamberGroup?.visible ?? false,
    };
  }

  setLodOverride(mode: 'auto' | 'lod0' | 'lod1'): void {
    this.lodOverride = mode;
    this.env.setLodOverride(mode);
    this.lodTimer = 1;
  }

  setVr(vr: boolean): void {
    this.vr = vr;
    if (this.rimMinimapGroup) {
      this.rimMinimapGroup.visible = vr && this.sim.map.w <= 64 && this.sim.map.h <= 64;
    }
    this.lodTimer = 1;
    for (const batch of this.batches.values()) {
      for (const slot of batch.skinnedById.values()) this.applyLod(slot.root);
      for (const slot of batch.skinnedPool) this.applyLod(slot.root);
    }
    for (const group of this.buildings.values()) this.applyLod(group);
    for (const group of this.featureMeshes.values()) this.applyLod(group);
  }

  /** Mount an inlaid brass minimap plaque along the near-right edge of the mesa for VR play. */
  mountRimMinimap(canvas: HTMLCanvasElement): { mesh: THREE.Mesh; texture: THREE.CanvasTexture } {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const group = new THREE.Group();
    group.name = 'rim-minimap';
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(6.1, 0.24, 6.1),
      new THREE.MeshStandardMaterial({ color: '#c4a670', roughness: 0.38, metalness: 0.45 }),
    );
    frame.position.y = -0.14;
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(5.5, 5.5),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }),
    );
    plane.name = 'rim-minimap-surface';
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = 0.01;
    group.add(frame, plane);
    group.position.set(this.sim.map.w / 2 - 4.2, 0.42, this.sim.map.h / 2 + 4.3);
    group.rotation.x = 0.36;
    group.visible = this.vr;
    this.leanPivot.add(group);
    this.rimMinimapGroup = group;
    this.rimMinimapMesh = plane;
    this.rimMinimapTex = tex;
    return { mesh: plane, texture: tex };
  }

  markRimMinimapDirty(): void {
    if (this.rimMinimapTex && this.rimMinimapMesh?.visible) {
      this.rimMinimapTex.needsUpdate = true;
    }
  }

  get leanAngle(): number {
    return this.leanPivot.rotation.x;
  }

  /** Pitch the mesa toward the player (negative) or back. The headset does not move. */
  setLean(radians: number): void {
    this.leanPivot.rotation.x = THREE.MathUtils.clamp(radians, -1.08, 0.24);
  }

  nudgeLean(sign: number, dt: number): void {
    this.setLean(this.leanAngle + sign * dt * 0.85);
  }

  setCoach(text: string | null): void {
    const next = text ?? '';
    if (next === this.coachText) return;
    this.coachText = next;
    this.coachMesh.visible = next.length > 0;
    if (!next) return;
    const ctx = this.coachCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 1024, 192);
    ctx.fillStyle = '#16130f';
    ctx.fillRect(0, 0, 1024, 192);
    ctx.strokeStyle = '#e39b3a';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, 1008, 176);
    ctx.fillStyle = '#f4efe4';
    ctx.font = '54px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(next, 512, 96);
    this.coachTex.needsUpdate = true;
  }

  worldPoint(x: number, y: number, z: number, target = new THREE.Vector3()): THREE.Vector3 {
    return this.mapRoot.localToWorld(target.set(x, y, z));
  }

  /** Rival silhouette. Redline is always the player. Call before or after bind(). */
  setQualityTier(tier: 0 | 1): void {
    this.env.setQualityTier(tier);
  }

  /** Scale radial segment counts across rings, circles, toruses, and domes (1..10x). */
  setCurveSmoothness(mult: number): void {
    const m = Math.max(1, Math.min(10, Math.round(mult)));
    if (m === this.curveSmoothness) return;
    this.curveSmoothness = m;
    const seg = (base: number, max = 256) => Math.min(max, Math.max(3, Math.round(base * m)));
    const swap = (mesh: THREE.Mesh | THREE.InstancedMesh | null, next: THREE.BufferGeometry) => {
      if (!mesh) {
        next.dispose();
        return;
      }
      mesh.geometry.dispose();
      mesh.geometry = next;
    };
    swap(this.rings, new THREE.RingGeometry(0.42, 0.55, seg(20)));
    swap(this.rangeRing, new THREE.RingGeometry(0.95, 1.0, seg(40)));
    swap(this.wavesMesh, new THREE.RingGeometry(0.22, 0.42, seg(18)));
    swap(this.pingsMesh, new THREE.RingGeometry(0.15, 0.28, seg(12)));
    swap(this.scarsMesh, new THREE.CircleGeometry(0.55, seg(7)));
    swap(this.cursorRing, new THREE.RingGeometry(0.45, 0.62, seg(20)));
    if (this.sweepBubble.children[0]) {
      swap(
        this.sweepBubble.children[0] as THREE.Mesh,
        new THREE.SphereGeometry(1, seg(20, 96), seg(12, 48), 0, Math.PI * 2, 0, Math.PI / 2),
      );
    }
    if (this.sweepBubble.children[1]) {
      swap(this.sweepBubble.children[1] as THREE.Mesh, new THREE.RingGeometry(0.92, 1.0, seg(32)));
    }
    swap(this.obeliskRing, new THREE.RingGeometry(4.25, 4.48, seg(36)));
    swap(this.obeliskHalo, new THREE.TorusGeometry(0.46, 0.035, seg(6, 24), seg(18)));
    swap(this.lowerRing, new THREE.TorusGeometry(this.sim.map.w * 0.42, 0.24, seg(6, 24), seg(36)));
    for (const crown of this.cornerCrowns) {
      swap(crown, new THREE.TorusGeometry(0.42, 0.055, seg(6, 24), seg(14)));
    }
    for (const group of this.buildings.values()) {
      const aura = group.getObjectByName('repair-aura') as THREE.Mesh | undefined;
      if (aura) {
        const range = (aura.userData.radius as number | undefined) ?? 4.8;
        swap(aura, new THREE.RingGeometry(range - 0.14, range, seg(36)));
      }
      const boostGlow = group.userData.boostGlow as THREE.Mesh | undefined;
      if (boostGlow) {
        const r = (boostGlow.userData.radius as number | undefined) ?? 1.7;
        swap(boostGlow, new THREE.TorusGeometry(r, 0.07, seg(8, 32), seg(28)));
      }
    }
    this.env.setCurveSmoothness(m);
    this.phase3.setCurveSmoothness(m);
    this.phase4.setCurveSmoothness(m);
  }

  /** Active camera ground focus & approximate visible span for minimap viewport rectangle. */
  cameraFocus(): { x: number; z: number; span: number } {
    this._focusSummary.x = this._focusPoint.x;
    this._focusSummary.z = this._focusPoint.z;
    this._focusSummary.span = Math.max(4, Math.min(this.sim.map.w, this._camMapPos.distanceTo(this._focusPoint) * 0.65));
    return this._focusSummary;
  }

  setRivalSkin(skin: FactionSkin): void {
    this.rivalSkin = skin === 'aegis' ? 'aegis' : 'varn';
    this.liverySerial++;
    this.ensureFactionMarks();
  }

  setPlayerSkin(skin: FactionSkin): void {
    this.playerSkin = skin === 'aegis' ? 'aegis' : 'redline';
    this.liverySerial++;
    this.ensureFactionMarks();
  }

  /** Update guild liveries (team glass, contrasting hulls, VFX, and table lamps). */
  setLiveries(lumen: GuildLivery, umbra: GuildLivery): void {
    this.liveries = [lumen, umbra];
    TEAM[0].set(lumen.color);
    TEAM[1].set(umbra.color);
    HULL[0].set(lumen.lumenHull).lerp(new THREE.Color('#7a828c'), 0.55);
    HULL[1].set(umbra.umbraHull).lerp(new THREE.Color(this.rivalSkin === 'aegis' ? '#3c342c' : '#241816'), this.rivalSkin === 'aegis' ? 0.45 : 0.62);
    this.liverySerial++;
    for (const batch of this.batches.values()) {
      if (batch.hullMats) {
        styleSharedHull(batch.hullMats[0], HULL[0], 'redline');
        styleSharedHull(batch.hullMats[1], HULL[1], this.rivalSkin);
      }
      if (batch.forgeRivalMats) {
        for (const [origMat, rivalMat] of batch.forgeRivalMats) {
          tintForgeRivalMaterial(origMat, rivalMat, HULL[1], TEAM[1]);
        }
      }
    }
    const lampHex = [lumen.color, umbra.color, '#7ecfc4', lumen.color];
    this.cornerLamps.forEach((lamp, i) => {
      const mat = lamp.material as THREE.MeshStandardMaterial;
      mat.color.set(lampHex[i] ?? lumen.color);
      mat.emissive.set(lampHex[i] ?? lumen.color);
    });
  }

  /** Unlock ceremonial gilded burnished-gold tabletop trim & lamp crowns upon clearing the 6-Mesa Circuit. */
  setGrandGlasswright(mastered: boolean): void {
    this.grandGlasswright = mastered;
    for (const crown of this.cornerCrowns) crown.visible = mastered;
    const theme = BIOME_THEMES[this.sim.map.mapId];
    this.syncTrimMaterial(theme.lipColor);
  }

  private syncTrimMaterial(defaultHex: string): void {
    if (!this.lipMat) return;
    if (this.grandGlasswright) {
      this.lipMat.color.set('#f4ca6e');
      this.lipMat.emissive.set('#6b4810');
      this.lipMat.emissiveIntensity = 0.25;
      this.lipMat.metalness = 0.64;
      this.lipMat.roughness = 0.28;
    } else {
      this.lipMat.color.set(defaultHex);
      this.lipMat.emissive.set('#000000');
      this.lipMat.emissiveIntensity = 0;
      this.lipMat.metalness = 0.18;
      this.lipMat.roughness = 0.42;
    }
  }

  addBolt(
    x: number,
    z: number,
    tx: number,
    tz: number,
    owner: number,
    focused = false,
    kiln: KilnFire | null = null,
    skin: FactionSkin = skinForOwner(owner, this.rivalSkin === 'aegis' ? 'aegis' : 'varn'),
    opts?: { sy?: number; ty?: number; colorOverride?: string; thickScale?: number; maxLife?: number },
  ): void {
    const dur = opts?.maxLife ?? 0.22;
    this.bolts.push({
      x,
      z,
      tx,
      tz,
      sy: opts?.sy,
      ty: opts?.ty,
      life: dur,
      maxLife: dur,
      color: owner,
      focused,
      kiln,
      skin,
      colorOverride: opts?.colorOverride,
      thickScale: opts?.thickScale,
    });
    if (this.bolts.length > 48) this.bolts.shift();
  }

  /** Bright 3D point flash at a muzzle plus an optional tight ground bounce ring. */
  addMuzzle(
    x: number,
    z: number,
    color: string,
    opts?: { yOverride?: number; scale?: number; groundRing?: boolean },
  ): void {
    if (opts?.groundRing !== false) {
      this.addWave(x, z, 0.22, color, 0.09);
    }
    const y =
      opts?.yOverride ??
      this.sim.sampleHeight(Math.max(0, Math.min(this.sim.map.w, x)), Math.max(0, Math.min(this.sim.map.h, z))) + 0.54;
    this.muzzleFx.push({ x, y, z, life: 0.11, maxLife: 0.11, color, scale: opts?.scale ?? 1.0 });
    if (this.muzzleFx.length > 32) this.muzzleFx.shift();
  }

  /** Soft rising smoke puffs for damaged halls and collapsed structures. */
  addSmoke(x: number, z: number, count: number, color = '#332f35', scale = 1): void {
    const baseY = this.sim.sampleHeight(Math.max(0, Math.min(this.sim.map.w, x)), Math.max(0, Math.min(this.sim.map.h, z))) + 0.55;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spread = Math.random() * 0.45 * scale;
      const dur = 0.9 + Math.random() * 0.65;
      this.smokePuffs.push({
        x: x + Math.cos(ang) * spread,
        y: baseY + Math.random() * 0.45,
        z: z + Math.sin(ang) * spread,
        vx: (Math.random() - 0.5) * 0.35,
        vy: 0.95 + Math.random() * 0.65,
        vz: (Math.random() - 0.5) * 0.35,
        life: dur,
        maxLife: dur,
        scale: scale * (0.7 + Math.random() * 0.55),
        color,
      });
      if (this.smokePuffs.length > 64) this.smokePuffs.shift();
    }
  }

  addBeam(
    x: number,
    z: number,
    tx: number,
    tz: number,
    owner: number,
    secondary = false,
    skin: FactionSkin = skinForOwner(owner, this.rivalSkin === 'aegis' ? 'aegis' : 'varn'),
    opts?: { sy?: number; ty?: number; colorOverride?: string; thickScale?: number; maxLife?: number },
  ): void {
    const dur = opts?.maxLife ?? (secondary ? 0.22 : 0.28);
    this.beams.push({
      x,
      z,
      tx,
      tz,
      sy: opts?.sy,
      ty: opts?.ty,
      life: dur,
      maxLife: dur,
      owner,
      secondary,
      skin,
      colorOverride: opts?.colorOverride,
      thickScale: opts?.thickScale,
    });
    if (this.beams.length > 40) this.beams.shift();
  }

  /** Resolve live 3D animated muzzle(s) and target point in `mapRoot` coordinates. */
  getAttackPoints(
    attackerId: number | undefined,
    targetId: number | undefined,
    kind: UnitKind,
    sx: number,
    sz: number,
    tx: number,
    tz: number,
  ): {
    primary: [number, number, number];
    left?: [number, number, number];
    right?: [number, number, number];
    target: [number, number, number];
  } {
    const clampedTx = Math.max(0, Math.min(this.sim.map.w, tx));
    const clampedTz = Math.max(0, Math.min(this.sim.map.h, tz));
    let ty = this.sim.sampleHeight(clampedTx, clampedTz) + 0.45;
    if (targetId !== undefined) {
      const targetUnit = this.sim.unitById(targetId);
      if (targetUnit) {
        ty = this.sim.sampleHeight(targetUnit.x, targetUnit.z) + this.unitAltitude(targetUnit) + 0.45;
      }
    }

    const batch = this.batches.get(kind);
    const slot = attackerId !== undefined ? batch?.skinnedById.get(attackerId) : undefined;
    if (slot) {
      this.mapRoot.updateMatrixWorld(true);
      this._invMapRoot.copy(this.mapRoot.matrixWorld).invert();
      const toMap = (obj: THREE.Object3D): [number, number, number] => {
        obj.getWorldPosition(_pos).applyMatrix4(this._invMapRoot);
        return [_pos.x, _pos.y, _pos.z];
      };
      const primary = slot.muzzleObj ? toMap(slot.muzzleObj) : toMap(slot.root);
      const left = slot.muzzleLObj ? toMap(slot.muzzleLObj) : undefined;
      const right = slot.muzzleRObj ? toMap(slot.muzzleRObj) : undefined;
      return { primary, left, right, target: [tx, ty, tz] };
    }

    const clampedSx = Math.max(0, Math.min(this.sim.map.w, sx));
    const clampedSz = Math.max(0, Math.min(this.sim.map.h, sz));
    const attacker = attackerId !== undefined ? this.sim.unitById(attackerId) : undefined;
    const alt = attacker ? this.unitAltitude(attacker) : 0;
    const yaw = attacker ? attacker.yaw : Math.atan2(tx - sx, tz - sz);
    const att = batch?.asset.sidecar.attachments.muzzle ?? [0, 0.5, 0.4];
    const unitScale = unitScaleFor(kind);
    _pos.set(att[0] * unitScale, att[1] * unitScale, att[2] * unitScale).applyQuaternion(_quat.setFromAxisAngle(_up, yaw));
    const baseY = this.sim.sampleHeight(clampedSx, clampedSz) + alt;
    const primary: [number, number, number] = [sx + _pos.x, baseY + _pos.y, sz + _pos.z];
    let left: [number, number, number] | undefined;
    let right: [number, number, number] | undefined;
    if (kind === 'warden' || kind === 'bastion' || kind === 'skydrone') {
      const side = (kind === 'skydrone' ? 0.08 : kind === 'bastion' ? 0.22 : 0.46) * unitScale;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      left = [primary[0] + cosY * side, primary[1], primary[2] - sinY * side];
      right = [primary[0] - cosY * side, primary[1], primary[2] + sinY * side];
    }
    return { primary, left, right, target: [tx, ty, tz] };
  }

  addWave(x: number, z: number, radius: number, color: string, dur = 0.36): void {
    this.waves.push({ x, z, radius, life: dur, maxLife: dur, color });
    if (this.waves.length > 40) this.waves.shift();
  }

  addPing(x: number, z: number): void {
    this.pings.push({ x, z, life: 0.6 });
  }

  /** Stamp a lasting scorch or glass-shatter scar onto the mesa (frozen on post-match diorama). */
  addScar(x: number, z: number, radius: number, color = '#1f181a', dur = 120): void {
    const rot = (x * 1.73 + z * 2.41) % (Math.PI * 2);
    this.scars.push({ x, z, radius, rot, life: dur, maxLife: dur, color });
    if (this.scars.length > 48) this.scars.shift();
  }

  /** Burst faceted glass-and-brass shards with gravity + tabletop bounce (1 GPU draw call). */
  addBurst(x: number, z: number, count: number, color: string, speed = 2.6, scale = 1): void {
    const baseY = this.sim.sampleHeight(Math.max(0, Math.min(this.sim.map.w, x)), Math.max(0, Math.min(this.sim.map.h, z))) + 0.35;
    for (let i = 0; i < count; i++) {
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + (Math.random() - 0.5) * 0.55;
      const spd = speed * (0.45 + Math.random() * 0.85);
      const life = 0.45 + Math.random() * 0.45;
      this.shards.push({
        x: x + (Math.random() - 0.5) * 0.25,
        y: baseY + Math.random() * 0.3,
        z: z + (Math.random() - 0.5) * 0.25,
        vx: Math.cos(ang) * spd,
        vy: 1.8 + Math.random() * (speed * 0.95),
        vz: Math.sin(ang) * spd,
        rx: Math.random() * Math.PI,
        ry: Math.random() * Math.PI,
        spin: 6 + Math.random() * 9,
        life,
        maxLife: life,
        scale: scale * (0.65 + Math.random() * 0.7),
        color,
      });
      if (this.shards.length > 160) this.shards.shift();
    }
  }

  /** Spawn a rising diegetic world-space callout pill on the mesa (works on Desktop, Touch, and VR). */
  addCallout(x: number, z: number, text: string, color = '#ffe066'): void {
    if (typeof document === 'undefined') return;
    let item = this.calloutPool.pop();
    if (!item) {
      if (this.callouts.length >= CALLOUT_CAP) {
        item = this.callouts.shift()!;
      } else {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 64;
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false });
        const sprite = new THREE.Sprite(mat);
        sprite.renderOrder = 25;
        this.mapRoot.add(sprite);
        item = { x, baseY: 0, z, life: 0, maxLife: CALLOUT_LIFE, sprite, canvas, tex };
      }
    }
    const ctx = item.canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 256, 64);
      ctx.fillStyle = 'rgba(14, 17, 24, 0.86)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      const r = 14;
      ctx.beginPath();
      ctx.moveTo(8 + r, 8);
      ctx.lineTo(248 - r, 8);
      ctx.quadraticCurveTo(248, 8, 248, 8 + r);
      ctx.lineTo(248, 56 - r);
      ctx.quadraticCurveTo(248, 56, 248 - r, 56);
      ctx.lineTo(8 + r, 56);
      ctx.quadraticCurveTo(8, 56, 8, 56 - r);
      ctx.lineTo(8, 8 + r);
      ctx.quadraticCurveTo(8, 8, 8 + r, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text.slice(0, 22), 128, 33);
      item.tex.needsUpdate = true;
    }
    item.x = x;
    item.z = z;
    item.baseY = this.sim.sampleHeight(x, z) + 1.05;
    item.life = CALLOUT_LIFE;
    item.maxLife = CALLOUT_LIFE;
    item.sprite.visible = true;
    item.sprite.position.set(x, item.baseY, z);
    item.sprite.scale.set(2.8, 0.7, 1);
    (item.sprite.material as THREE.SpriteMaterial).opacity = 1;
    this.callouts.push(item);
  }

  /** Raise or refresh a glass column at a contact. Nearby hits share one flare. */
  addContact(x: number, z: number): void {
    let flare = this.flares.find((item) => Math.hypot(item.x - x, item.z - z) < FLARE_CLUSTER);
    if (!flare) {
      if (this.flares.length >= FLARE_CAP) {
        flare = this.flares.reduce((best, item) => (item.life < best.life ? item : best));
      } else {
        const group = this.flarePool.pop() ?? this.makeFlare();
        group.visible = true;
        this.mapRoot.add(group);
        flare = { x, z, life: FLARE_LIFE, group };
        this.flares.push(flare);
      }
    }
    flare.x = x;
    flare.z = z;
    flare.life = FLARE_LIFE;
    this.placeFlare(flare);
  }

  contacts(): { x: number; z: number; life: number }[] {
    return this.flares.map((flare) => ({ x: flare.x, z: flare.z, life: flare.life }));
  }

  /** Glass cracks standing in wounded figurines and halls this frame. */
  crackCount(): number {
    return this.crackCursor;
  }

  /** Where each shard stands, so a hall crack can be checked against the contact column. */
  crackSites(): { x: number; z: number; hall: boolean }[] {
    return this.crackMarks;
  }

  /** Yellow motes over idle Couriers. The headset has no minimap. */
  moteCount(): number {
    return this.moteCursor;
  }

  private pushCrack(x: number, y: number, z: number, height: number, hall = false): void {
    let sx = x;
    let sz = z;
    if (hall) {
      const flare = this.flares.find((item) => Math.hypot(item.x - x, item.z - z) < 1.6);
      if (flare) {
        const dx = x - flare.x;
        const dz = z - flare.z;
        const dist = Math.hypot(dx, dz);
        const reach = 0.72;
        if (dist < 0.08) {
          sx = flare.x + reach;
          sz = flare.z;
        } else if (dist < reach) {
          sx = flare.x + (dx / dist) * reach;
          sz = flare.z + (dz / dist) * reach;
        }
      }
    }
    this.pushShard(sx, y, sz, height, 0.45, hall);
    this.pushShard(sx, y, sz, height * 0.72, -0.7, hall);
  }

  private pushShard(x: number, y: number, z: number, height: number, yaw: number, hall = false): void {
    if (this.crackCursor >= 96) return;
    this.crackMarks.push({ x, z, hall });
    _pos.set(x, y + height * 0.5, z);
    _quat.setFromAxisAngle(_up, yaw);
    _scale.set(1, height, 1);
    _matrix.compose(_pos, _quat, _scale);
    this.cracks.setMatrixAt(this.crackCursor, _matrix);
    this.cracks.setColorAt(this.crackCursor, _color.set('#f3fffb'));
    this.crackCursor++;
  }

  private finishCracks(): void {
    this.cracks.count = this.crackCursor;
    if (this.crackCursor > 0 || this.prevCrackCount > 0) {
      this.cracks.instanceMatrix.needsUpdate = true;
      if (this.cracks.instanceColor) this.cracks.instanceColor.needsUpdate = true;
    }
    this.prevCrackCount = this.crackCursor;
  }

  private finishMotes(): void {
    this.motes.count = this.moteCursor;
    if (this.moteCursor > 0) this.motes.instanceMatrix.needsUpdate = true;
  }

  private pushShadow(x: number, y: number, z: number, sx: number, sz = sx): void {
    if (this.shadowCursor >= 560) return;
    _pos.set(x, y + 0.025, z);
    _quat.identity();
    _scale.set(sx, 1, sz);
    _matrix.compose(_pos, _quat, _scale);
    this.shadows.setMatrixAt(this.shadowCursor, _matrix);
    this.shadowCursor++;
  }

  private finishShadows(): void {
    this.shadows.count = this.shadowCursor;
    if (this.shadowCursor > 0 || this.prevShadowCount > 0) {
      this.shadows.instanceMatrix.needsUpdate = true;
    }
    this.prevShadowCount = this.shadowCursor;
  }

  private pushHealthBar(x: number, y: number, z: number, width: number, frac: number, color: THREE.Color, heightScale = 1): void {
    if (this.barCursor >= 80) return;
    const clamped = Math.max(0.04, Math.min(1, frac));
    const idx = this.barCursor++;
    _pos.set(x, y, z);
    _scale.set(width + 0.08, heightScale, 1);
    _matrix.compose(_pos, _barQuat, _scale);
    this.barBacks.setMatrixAt(idx, _matrix);
    const fillW = Math.max(0.06, width * clamped);
    const shift = -(width - fillW) * 0.5;
    _pos.set(
      x + _barRight.x * shift + _barFwd.x * 0.015,
      y + _barRight.y * shift + _barFwd.y * 0.015,
      z + _barRight.z * shift + _barFwd.z * 0.015,
    );
    _scale.set(fillW, heightScale * 0.72, 1);
    _matrix.compose(_pos, _barQuat, _scale);
    this.bars.setMatrixAt(idx, _matrix);
    this.bars.setColorAt(idx, color);
  }

  private finishBars(): void {
    this.bars.count = this.barCursor;
    this.barBacks.count = this.barCursor;
    if (this.barCursor > 0 || this.prevBarCount > 0) {
      this.bars.instanceMatrix.needsUpdate = true;
      this.barBacks.instanceMatrix.needsUpdate = true;
      if (this.bars.instanceColor) this.bars.instanceColor.needsUpdate = true;
    }
    this.prevBarCount = this.barCursor;
  }

  private syncFieldMarkers(): void {
    let idx = 0;
    const push = (x: number, z: number, hex: string, scale = 1) => {
      if (idx >= 24) return;
      const y = this.sim.sampleHeight(x, z) + 1.55 + Math.sin(this.time * 2.8 + x * 0.5 + z * 0.3) * 0.16;
      _pos.set(x, y, z);
      _quat.setFromAxisAngle(_up, this.time * 1.6 + idx);
      _scale.set(0.85 * scale, 1.35 * scale, 0.85 * scale);
      _matrix.compose(_pos, _quat, _scale);
      this.fieldMarkers.setMatrixAt(idx, _matrix);
      this.fieldMarkers.setColorAt(idx, _color.set(hex));
      idx++;
    };
    for (const feat of this.sim.features) {
      if (!feat.active || !this.sim.footprintExplored(0, feat.cx, feat.cz, 1, 1)) continue;
      const fStyle = biomeFeatureStyle(this.sim.map.mapId, feat.kind);
      push(feat.cx + 0.5, feat.cz + 0.5, fStyle.color, feat.kind === 'warden' ? 1.15 : 0.92);
    }
    for (const site of this.sim.map.sites.props) {
      const sx = Math.floor(site.x);
      const sz = Math.floor(site.z);
      if (!this.sim.footprintExplored(0, sx, sz, 1, 1)) continue;
      push(site.x, site.z, '#ffe066', 0.82);
    }
    this.fieldMarkers.count = idx;
    if (idx > 0) {
      this.fieldMarkers.instanceMatrix.needsUpdate = true;
      if (this.fieldMarkers.instanceColor) this.fieldMarkers.instanceColor.needsUpdate = true;
    }
  }

  showCursor(x: number, z: number, tone: 'gather' | 'move' | 'attack' | 'build' | 'select' | null, radius = 0.7): void {
    if (!tone) {
      this.cursorRing.visible = false;
      return;
    }
    const colors: Record<'gather' | 'move' | 'attack' | 'build' | 'select', string> = {
      gather: '#7ef0e4',
      move: '#8ee08a',
      attack: '#ff6b6b',
      build: '#f0c27a',
      select: '#f4efe4',
    };
    this.cursorRing.visible = true;
    const h = this.sim.sampleHeight(Math.max(0, Math.min(this.sim.map.w, x)), Math.max(0, Math.min(this.sim.map.h, z)));
    this.cursorRing.position.set(x, h + 0.09, z);
    const freq = tone === 'attack' ? 10 : tone === 'build' ? 5 : 6.5;
    const amp = tone === 'attack' ? 0.11 : 0.07;
    const pulse = 1 + Math.sin(this.time * freq) * amp;
    this.cursorRing.scale.setScalar(radius * pulse);
    const mat = this.cursorRing.material as THREE.MeshBasicMaterial;
    mat.color.set(colors[tone]);
    const innerMat = this.cursorInner.material as THREE.MeshBasicMaterial;
    innerMat.color.set(colors[tone]);
    this.cursorInner.visible = tone !== 'select';
    this.cursorInner.rotation.z =
      tone === 'attack' ? this.time * 3.8 : tone === 'gather' ? this.time * 1.8 : Math.PI / 4;
    this.cursorInner.scale.setScalar(tone === 'attack' ? 1.25 : 0.9);
  }

  setHoverEntity(id: number | null): void {
    this.hoverEntityId = id;
  }

  setHoverTarget(target: HoverTarget | null): void {
    this.hoverTarget = target;
    this.hoverEntityId = target && (target.kind === 'unit' || target.kind === 'building') ? target.id : null;
  }

  private clearHoverOverlay(): void {
    while (this.hoverOverlay.children.length > 0) {
      this.hoverOverlay.remove(this.hoverOverlay.children[0]);
    }
    this.hoverProxyPairs = [];
    this.hoverOverlayKey = '';
    this.hoverOverlay.visible = false;
  }

  private syncHoverOverlay(): void {
    this.hoverShaderMat.uniforms.uTime.value = this.time;
    const t = this.hoverTarget;
    if (this.vr || !t) {
      if (this.hoverOverlay.visible) this.hoverOverlay.visible = false;
      return;
    }
    let source: THREE.Object3D | null = null;
    let colorHex = '#ffe066';
    if (t.kind === 'unit') {
      let skinnedRoot: THREE.Object3D | null = null;
      for (const batch of this.batches.values()) {
        const slot = batch.skinnedById.get(t.id);
        if (slot && slot.root.visible) {
          skinnedRoot = slot.root;
          break;
        }
      }
      // Instanced units are highlighted directly in `createUnitMaterial` v5 with zero extra draw calls.
      if (!skinnedRoot) {
        if (this.hoverOverlay.visible) this.hoverOverlay.visible = false;
        return;
      }
      source = skinnedRoot;
      colorHex = t.owner === 1 ? '#ff7a5c' : '#7ef0e4';
    } else if (t.kind === 'building') {
      source = this.buildings.get(t.id) ?? null;
      colorHex = t.owner === 1 ? '#ff7a5c' : '#7ef0e4';
    } else if (t.kind === 'node') {
      source = this.nodeMeshes.get(t.id) ?? null;
      colorHex = '#ffe066';
    } else if (t.kind === 'feature') {
      source = this.featureMeshes.get(t.id) ?? null;
      colorHex = '#ffe066';
    } else if (t.kind === 'obelisk') {
      source = this.obeliskGroup;
      colorHex = '#ffe066';
    }
    if (!source || !source.visible) {
      if (this.hoverOverlay.visible) this.hoverOverlay.visible = false;
      return;
    }
    (this.hoverShaderMat.uniforms.uColor.value as THREE.Color).set(colorHex);
    const key = `${t.kind}:${t.id}`;
    if (key !== this.hoverOverlayKey) {
      this.clearHoverOverlay();
      this.hoverOverlayKey = key;
      const skipNames = new Set([
        'mini-drill-diorama',
        'repair-aura',
        'hover-role-card',
        'build-scaffold',
        'kiln-crest',
        'boost-glow',
        'forge-glow',
      ]);
      const visit = (obj: THREE.Object3D) => {
        if (!obj.visible || skipNames.has(obj.name)) return;
        const asMesh = obj as THREE.Mesh;
        if (asMesh.isMesh && !(asMesh as THREE.SkinnedMesh).isSkinnedMesh && !(obj as THREE.Sprite).isSprite && asMesh.geometry) {
          const mat = Array.isArray(asMesh.material) ? asMesh.material[0] : asMesh.material;
          const isBasicTransparentVfx = mat instanceof THREE.MeshBasicMaterial && mat.transparent;
          if (!isBasicTransparentVfx && asMesh.geometry.getAttribute('normal')) {
            const proxy = new THREE.Mesh(asMesh.geometry, this.hoverShaderMat);
            proxy.matrixAutoUpdate = false;
            proxy.frustumCulled = false;
            proxy.renderOrder = 20;
            proxy.raycast = () => {};
            this.hoverOverlay.add(proxy);
            this.hoverProxyPairs.push({ proxy, src: asMesh });
          }
        }
        for (const child of obj.children) visit(child);
      };
      visit(source);
    }
    if (this.hoverProxyPairs.length === 0) {
      this.hoverOverlay.visible = false;
      return;
    }
    this.mapRoot.updateMatrixWorld(false);
    this._invMapRoot.copy(this.mapRoot.matrixWorld).invert();
    for (const pair of this.hoverProxyPairs) {
      if (!pair.src.visible) {
        pair.proxy.visible = false;
        continue;
      }
      pair.proxy.visible = true;
      pair.src.updateWorldMatrix(true, false);
      pair.proxy.matrix.copy(this._invMapRoot).multiply(pair.src.matrixWorld);
    }
    this.hoverOverlay.visible = true;
  }

  /** Glowing 3D VR sweep selection dome previewed while dragging the trigger across the mesa. */
  showSweepBubble(cx: number, cz: number, radius: number): void {
    if (radius <= 0.1) {
      this.sweepBubble.visible = false;
      return;
    }
    const clampedX = Math.max(0, Math.min(this.sim.map.w, cx));
    const clampedZ = Math.max(0, Math.min(this.sim.map.h, cz));
    const y = this.sim.sampleHeight(clampedX, clampedZ) + 0.06;
    this.sweepBubble.visible = true;
    this.sweepBubble.position.set(clampedX, y, clampedZ);
    this.sweepBubble.scale.set(radius, Math.min(2.2, Math.max(0.7, radius * 0.45)), radius);
  }

  showFieldTarget(target: FieldDrillTarget | null): void {
    if (!target) {
      this.fieldTargetRing.visible = false;
      return;
    }
    const h = this.sim.sampleHeight(Math.max(0, Math.min(this.sim.map.w, target.x)), Math.max(0, Math.min(this.sim.map.h, target.z)));
    this.fieldTargetRing.visible = true;
    this.fieldTargetRing.position.set(target.x, h + 0.14, target.z);
    const pulse = 1 + Math.sin(this.time * 5.2) * 0.1;
    this.fieldTargetRing.scale.setScalar(pulse);
    const mat = this.fieldTargetRing.material as THREE.MeshBasicMaterial;
    mat.color.set(target.cooldown > 0 ? '#7c8b99' : '#ffe066');
    mat.opacity = target.cooldown > 0 ? 0.35 : 0.72 + Math.sin(this.time * 5.2) * 0.18;
  }

  /** Show a subtle mesa ground ring for firing/aura radius (e.g. Prism Spire 6.8m, Prism 7.5m). */
  showRangeRing(x: number, z: number, radius: number, color = '#7ef0e4'): void {
    if (radius <= 0) {
      this.rangeRing.visible = false;
      return;
    }
    this.rangeRing.visible = true;
    const h = this.sim.sampleHeight(Math.max(0, Math.min(this.sim.map.w, x)), Math.max(0, Math.min(this.sim.map.h, z)));
    this.rangeRing.position.set(x, h + 0.08, z);
    this.rangeRing.scale.setScalar(radius);
    const mat = this.rangeRing.material as THREE.MeshBasicMaterial;
    mat.color.set(color);
    mat.opacity = 0.24 + 0.08 * Math.sin(this.time * 3.5);
  }

  /** Configure floating 3D hover status tip size ('off' | 'compact' | 'standard' | 'large'). */
  setHoverTipSize(size: HoverTipSize): void {
    if (this.hoverTipSize === size) return;
    this.hoverTipSize = size;
    this.hoverCardSig = '';
    if (size === 'off' && this.hoverCard) this.hoverCard.visible = false;
  }

  /** Float a crisp, camera-distance-scaled diegetic status tip above the hovered entity. */
  setHoverCard(card: RoleCard | null, x = 0, z = 0, hpFrac?: number, heightHint = 1.0): void {
    const size = this.hoverTipSize;
    if (!card || size === 'off' || typeof document === 'undefined') {
      if (this.hoverCard) this.hoverCard.visible = false;
      return;
    }
    const isVr = this.table.scale.x < 0.25;
    const canvasH = size === 'compact' ? 88 : size === 'standard' ? 116 : 136;
    const baseW =
      size === 'compact'
        ? isVr ? 2.85 : 6.2
        : size === 'standard'
          ? isVr ? 3.65 : 7.4
          : isVr ? 4.6 : 9.2;
    const baseH =
      size === 'compact'
        ? isVr ? 0.49 : 1.06
        : size === 'standard'
          ? isVr ? 0.83 : 1.68
          : isVr ? 1.22 : 2.44;
    const yPad = size === 'compact' ? 0.72 : size === 'standard' ? 1.05 : 1.4;
    this.hoverCardBaseW = baseW;
    this.hoverCardBaseH = baseH;

    if (!this.hoverCard) {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = canvasH;
      this.hoverCardCanvas = canvas;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.hoverCardTex = tex;
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(baseW, baseH, 1);
      sprite.renderOrder = 22;
      sprite.raycast = () => {};
      sprite.name = 'hover-role-card';
      this.mapRoot.add(sprite);
      this.hoverCard = sprite;
    } else if (this.hoverCardCanvas && this.hoverCardCanvas.height !== canvasH) {
      // Recreate CanvasTexture cleanly when canvas height changes so WebGL never hits a size mismatch.
      this.hoverCardCanvas.height = canvasH;
      const nextTex = new THREE.CanvasTexture(this.hoverCardCanvas);
      nextTex.colorSpace = THREE.SRGBColorSpace;
      const mat = this.hoverCard.material as THREE.SpriteMaterial;
      this.hoverCardTex?.dispose();
      mat.map = nextTex;
      mat.needsUpdate = true;
      this.hoverCardTex = nextTex;
      this.hoverCardSig = '';
    }

    const hpStep = hpFrac !== undefined ? Math.round(Math.max(0, Math.min(1, hpFrac)) * 20) : -1;
    const sig = `${size}|${card.title}|${card.role}|${card.perk}|${card.accent}|${hpStep}`;
    if (sig !== this.hoverCardSig && this.hoverCardCanvas && this.hoverCardTex) {
      this.hoverCardSig = sig;
      const ctx = this.hoverCardCanvas.getContext('2d');
      if (ctx) {
        const w = 512;
        const h = canvasH;
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(14, 17, 23, 0.88)';
        ctx.beginPath();
        ctx.roundRect(4, 4, w - 8, h - 8, size === 'compact' ? 14 : 18);
        ctx.fill();
        ctx.strokeStyle = card.accent;
        ctx.lineWidth = size === 'compact' ? 3 : 4;
        ctx.stroke();

        if (size === 'compact') {
          ctx.fillStyle = '#f4efe4';
          ctx.font = '700 36px system-ui, sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(card.title, 22, 48);

          ctx.fillStyle = card.accent;
          ctx.font = '600 26px system-ui, sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText(card.role, w - 22, 46);

          if (hpStep >= 0) {
            const frac = hpStep / 20;
            ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
            ctx.fillRect(22, 64, w - 44, 10);
            ctx.fillStyle = frac > 0.5 ? '#7ef0e4' : frac > 0.25 ? '#ffe066' : '#ff6b6b';
            ctx.fillRect(22, 64, Math.round((w - 44) * frac), 10);
          }
        } else if (size === 'standard') {
          ctx.fillStyle = '#f4efe4';
          ctx.font = '700 30px system-ui, sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(card.title, 22, 42);

          ctx.fillStyle = card.accent;
          ctx.font = '600 22px system-ui, sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText(card.role, w - 22, 40);

          ctx.textAlign = 'left';
          ctx.fillStyle = '#d5d0c6';
          ctx.font = '500 20px system-ui, sans-serif';
          ctx.fillText(card.perk.slice(0, 46), 22, 76);

          if (hpStep >= 0) {
            const frac = hpStep / 20;
            ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
            ctx.fillRect(22, 92, w - 44, 10);
            ctx.fillStyle = frac > 0.5 ? '#7ef0e4' : frac > 0.25 ? '#ffe066' : '#ff6b6b';
            ctx.fillRect(22, 92, Math.round((w - 44) * frac), 10);
          }
        } else {
          ctx.fillStyle = '#f4efe4';
          ctx.font = '700 34px system-ui, sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(card.title, 24, 48);

          ctx.fillStyle = card.accent;
          ctx.font = '600 24px system-ui, sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText(card.role, w - 24, 46);

          ctx.textAlign = 'left';
          ctx.fillStyle = '#d5d0c6';
          ctx.font = '500 22px system-ui, sans-serif';
          ctx.fillText(card.perk.slice(0, 44), 24, 86);

          if (hpStep >= 0) {
            const frac = hpStep / 20;
            ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
            ctx.fillRect(24, 104, w - 48, 12);
            ctx.fillStyle = frac > 0.5 ? '#7ef0e4' : frac > 0.25 ? '#ffe066' : '#ff6b6b';
            ctx.fillRect(24, 104, Math.round((w - 48) * frac), 12);
          }
        }
        this.hoverCardTex.needsUpdate = true;
      }
    }
    const y = this.sim.sampleHeight(Math.max(0, Math.min(this.sim.map.w, x)), Math.max(0, Math.min(this.sim.map.h, z)));
    this.hoverCard.position.set(x, y + heightHint + yPad, z);
    this.hoverCard.scale.set(baseW, baseH, 1);
    this.hoverCard.visible = true;
  }

  /** Render a glowing parabolic trajectory arc from a selected squad's centroid to the hovered landing spot. */
  showDropArc(
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    tone: 'gather' | 'move' | 'attack' | 'build' | 'select' | null,
  ): void {
    if (!tone || tone === 'select') {
      this.dropArc.visible = false;
      return;
    }
    const dist = Math.hypot(toX - fromX, toZ - fromZ);
    if (dist < 1.2) {
      this.dropArc.visible = false;
      return;
    }
    const colors: Record<'gather' | 'move' | 'attack' | 'build', string> = {
      gather: '#7ef0e4',
      move: '#8ee08a',
      attack: '#ff7373',
      build: '#f0c27a',
    };
    const startY = this.sim.sampleHeight(Math.max(0, Math.min(this.sim.map.w, fromX)), Math.max(0, Math.min(this.sim.map.h, fromZ))) + 0.55;
    const endY = this.sim.sampleHeight(Math.max(0, Math.min(this.sim.map.w, toX)), Math.max(0, Math.min(this.sim.map.h, toZ))) + 0.14;
    const lift = Math.min(3.4, 0.75 + dist * 0.2);
    const segs = 16;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const x = fromX + (toX - fromX) * t;
      const z = fromZ + (toZ - fromZ) * t;
      const y = startY + (endY - startY) * t + 4 * t * (1 - t) * lift;
      this.dropArcPos[i * 3] = x;
      this.dropArcPos[i * 3 + 1] = y;
      this.dropArcPos[i * 3 + 2] = z;
    }
    (this.dropArc.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.dropArc.material as THREE.LineBasicMaterial).color.set(colors[tone]);
    this.dropArc.visible = true;
  }

  showGhost(kind: string | null, cx: number, cz: number, ok: boolean): void {
    if (!kind) {
      if (this.ghost) this.ghost.visible = false;
      return;
    }
    const stat = BUILDING_STATS[kind as keyof typeof BUILDING_STATS];
    const w = stat?.w ?? 2;
    const h = stat?.h ?? 2;
    const key = `${kind}:${this.playerSkin}:${this.liverySerial}`;
    if (!this.ghost || this.ghostKey !== key) {
      if (this.ghost) {
        this.mapRoot.remove(this.ghost);
        disposeObject(this.ghost);
      }
      const root = new THREE.Group();
      root.name = kind;

      const asset = this.assets.get(kind);
      const structure = asset ? asset.structure(TEAM[0]) : new THREE.Group();
      structure.name = 'preview-building';
      const heraldry = buildStructureHeraldry(kind, 0, TEAM[0], HULL[0], this.playerSkin);
      if (heraldry) structure.add(heraldry);
      const paver = buildFactionPaver(kind, 0, TEAM[0], HULL[0], this.playerSkin);
      if (paver) structure.add(paver);
      paintTeam(structure, TEAM[0], false);
      paintHullFinish(structure, HULL[0], 0, false, this.playerSkin);
      structure.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.raycast = () => {};
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const cloned = mats.map((mat) => {
          const clone = mat.clone();
          clone.userData = { ...clone.userData, shared: false };
          clone.transparent = true;
          clone.depthWrite = true;
          const std = clone as THREE.MeshStandardMaterial;
          clone.userData._previewBase = {
            color: std.color ? std.color.clone() : null,
            emissive: std.emissive ? std.emissive.clone() : null,
            emissiveIntensity: typeof std.emissiveIntensity === 'number' ? std.emissiveIntensity : 0,
            opacity: typeof clone.opacity === 'number' ? clone.opacity : 1,
          };
          return clone;
        });
        mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
      });
      root.add(structure);

      // Crisp ground footprint outline showing exact placement tile bounds & corner brackets.
      const footprint = new THREE.Group();
      footprint.name = 'preview-footprint';
      const fillMat = new THREE.MeshBasicMaterial({
        color: '#5ef2b4',
        transparent: true,
        opacity: 0.15,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const fillMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), fillMat);
      fillMesh.rotation.x = -Math.PI / 2;
      fillMesh.position.y = 0.055;
      fillMesh.renderOrder = 6;
      fillMesh.raycast = () => {};
      footprint.add(fillMesh);

      const hw = w / 2;
      const hh = h / 2;
      const borderGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-hw, 0.08, -hh),
        new THREE.Vector3(hw, 0.08, -hh),
        new THREE.Vector3(hw, 0.08, hh),
        new THREE.Vector3(-hw, 0.08, hh),
      ]);
      const borderMat = new THREE.LineBasicMaterial({
        color: '#7ef5c8',
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const border = new THREE.LineLoop(borderGeo, borderMat);
      border.renderOrder = 7;
      border.raycast = () => {};
      footprint.add(border);

      const cornerMat = new THREE.MeshBasicMaterial({
        color: '#7ef5c8',
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      const armLen = Math.min(0.45, Math.min(w, h) * 0.28);
      const armThick = 0.08;
      const armHeight = 0.04;
      const geoX = new THREE.BoxGeometry(armLen, armHeight, armThick);
      const geoZ = new THREE.BoxGeometry(armThick, armHeight, armLen);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const barX = new THREE.Mesh(geoX, cornerMat);
          barX.userData.sharedGeometry = true;
          barX.position.set(sx * (hw - armLen / 2), 0.085, sz * hh);
          barX.renderOrder = 8;
          barX.raycast = () => {};
          const barZ = new THREE.Mesh(geoZ, cornerMat);
          barZ.userData.sharedGeometry = true;
          barZ.position.set(sx * hw, 0.085, sz * (hh - armLen / 2));
          barZ.renderOrder = 8;
          barZ.raycast = () => {};
          footprint.add(barX, barZ);
        }
      }
      // Dispose the two shared corner geometries cleanly via one owner flag.
      const firstX = footprint.children.find((c) => (c as THREE.Mesh).geometry === geoX);
      if (firstX) firstX.userData.sharedGeometry = false;
      const firstZ = footprint.children.find((c) => (c as THREE.Mesh).geometry === geoZ);
      if (firstZ) firstZ.userData.sharedGeometry = false;

      root.add(footprint);
      this.mapRoot.add(root);
      this.ghost = root;
      this.ghostKey = key;
      this.ghostPadFill = fillMat;
      this.ghostPadBorder = borderMat;
      this.ghostCornerMat = cornerMat;
      this.ghostLastOk = null;
    }

    const gx = cx + w / 2;
    const gz = cz + h / 2;
    this.ghost.visible = true;
    this.ghost.position.set(gx, this.sim.sampleHeight(gx, gz), gz);

    if (this.ghostLastOk !== ok) {
      const structure = this.ghost.getObjectByName('preview-building');
      const badColor = new THREE.Color('#ff4d4d');
      const badEmissive = new THREE.Color('#ff3b3b');
      structure?.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          const base = mat.userData?._previewBase as {
            color: THREE.Color | null;
            emissive: THREE.Color | null;
            emissiveIntensity: number;
            opacity: number;
          } | undefined;
          if (!base) continue;
          const std = mat as THREE.MeshStandardMaterial;
          if (ok) {
            if (std.color && base.color) std.color.copy(base.color);
            if (std.emissive && base.emissive) {
              std.emissive.copy(base.emissive);
              std.emissiveIntensity = base.emissiveIntensity;
            }
            mat.opacity = Math.min(base.opacity, 0.86);
          } else {
            if (std.color && base.color) std.color.copy(base.color).lerp(badColor, 0.58);
            if (std.emissive) {
              std.emissive.copy(badEmissive);
              std.emissiveIntensity = 0.36;
            }
            mat.opacity = Math.min(base.opacity, 0.56);
          }
        }
      });
      this.ghostLastOk = ok;
    }

    const pulse = 0.72 + 0.22 * Math.sin(this.time * 4.5);
    if (this.ghostPadFill) {
      this.ghostPadFill.color.set(ok ? '#5ef2b4' : '#ff5252');
      this.ghostPadFill.opacity = ok ? 0.15 : 0.26;
    }
    if (this.ghostPadBorder) {
      this.ghostPadBorder.color.set(ok ? '#7ef5c8' : '#ff6b6b');
      this.ghostPadBorder.opacity = pulse;
    }
    if (this.ghostCornerMat) {
      this.ghostCornerMat.color.set(ok ? '#7ef5c8' : '#ff6b6b');
      this.ghostCornerMat.opacity = pulse;
    }

    if (stat?.attackRange) {
      this.showRangeRing(gx, gz, stat.attackRange, ok ? '#7ef0e4' : '#ff6b6b');
    } else if (kind === 'waystation') {
      this.showRangeRing(gx, gz, 4.8, ok ? '#7dff9b' : '#ff6b6b');
    } else {
      this.showRangeRing(0, 0, 0);
    }
  }

  update(dt: number, selected: ReadonlySet<number>, camera?: THREE.Camera): void {
    this.time += dt;
    setUnitTime(this.time);
    setDetailTableScale(this.table.scale.x);
    const focusDist = this.updateCameraMetrics(camera);
    if (camera) {
      // Face camera cleanly in tabletop, VR, and Trench Zoom.
      const dx = this._camMapPos.x - this._focusPoint.x;
      const dy = Math.max(0.1, this._camMapPos.y - this._focusPoint.y);
      const dz = this._camMapPos.z - this._focusPoint.z;
      const horiz = Math.max(0.1, Math.hypot(dx, dz));
      const yaw = Math.atan2(dx, dz);
      const pitch = -Math.atan2(dy, horiz);
      _euler.set(pitch, yaw, 0, 'YXZ');
      _barQuat.setFromEuler(_euler);
    } else {
      _euler.set(-Math.PI / 4, 0, 0, 'YXZ');
      _barQuat.setFromEuler(_euler);
    }
    _barRight.set(1, 0, 0).applyQuaternion(_barQuat);
    _barFwd.set(0, 0, 1).applyQuaternion(_barQuat);
    this.syncFog();
    this.crackCursor = 0;
    this.crackMarks = [];
    this.moteCursor = 0;
    this.shadowCursor = 0;
    this.barCursor = 0;
    this.buildingPadCursor = 0;
    this.weldSparkT = Math.max(0, this.weldSparkT - dt);
    this.damageSmokeT -= dt;
    const emitDamageSmoke = this.damageSmokeT <= 0;
    if (emitDamageSmoke) this.damageSmokeT = 0.45;
    this.syncUnits(selected, dt);
    this.finishMotes();
    this.syncBuildings(selected, emitDamageSmoke);
    this.buildingPads.count = this.buildingPadCursor;
    this.buildingPads.instanceMatrix.needsUpdate = true;
    this.finishCracks();
    this.syncNodes();
    this.syncFeatures(selected);
    this.finishBars();
    this.syncFieldMarkers();
    // Ground biome landmarks, trees & larger rocks with contact shadows (reuses existing shadows instanced mesh = 0 extra draw calls)
    for (const site of this.sim.map.sites.props) {
      const sy = this.sim.sampleHeight(site.x, site.z);
      this.pushShadow(site.x, sy, site.z, 1.38 * site.scale);
    }
    for (let i = 0; i < this.sim.map.sites.decor.length && this.shadowCursor < 540; i++) {
      const d = this.sim.map.sites.decor[i];
      if (d.kind === 'tree') {
        this.pushShadow(d.x, this.sim.sampleHeight(d.x, d.z), d.z, 1.15 * d.scale);
      } else if (d.kind === 'rock' && d.scale >= 0.85) {
        this.pushShadow(d.x, this.sim.sampleHeight(d.x, d.z), d.z, 0.72 * d.scale);
      } else if (d.kind === 'bush' && d.scale >= 0.9) {
        this.pushShadow(d.x, this.sim.sampleHeight(d.x, d.z), d.z, 0.65 * d.scale);
      }
    }
    this.finishShadows();
    this.syncObelisk();
    this.syncHoverOverlay();
    if (this.hoverCard?.visible && camera) {
      const isVr = this.table.scale.x < 0.25;
      if (isVr) {
        this.hoverCard.scale.set(this.hoverCardBaseW, this.hoverCardBaseH, 1);
      } else {
        this.hoverCard.getWorldPosition(this._hoverWorldPos);
        const dist = this._hoverWorldPos.distanceTo(this._camWorldPos);
        // Scale proportionally to distance so desktop tips keep constant readable screen size across zoom.
        const zoomMul = Math.max(0.16, Math.min(1.4, dist / 36));
        this.hoverCard.scale.set(this.hoverCardBaseW * zoomMul, this.hoverCardBaseH * zoomMul, 1);
      }
    }
    this.env.update(dt, this.sim, this._focusPoint, focusDist);
    if (Math.abs(focusDist - this.lastFocusDist) > 1.5) {
      this.lodTimer = 1;
    }
    this.lodTimer += dt;
    if (this.lodTimer >= 0.1) {
      this.lodTimer = 0;
      this.lastFocusDist = focusDist;
      this.updateDistanceLod(focusDist);
    }
    if (this.resonantPadMeshes.length) {
      const pulse = 0.36 + 0.16 * Math.sin(this.time * 2.6);
      for (const pad of this.resonantPadMeshes) {
        (pad.material as THREE.MeshBasicMaterial).opacity = pulse;
      }
    }
    this.syncCompass();
    this.syncOrderLines(selected);
    this.syncDioramaBeams(dt);
    this.syncFx(dt);
    this.tickFlares(dt);
    if (this.table.visible) this.syncDoctrineLever();
    else this.phase2.placeLever(0, 0, null, false);
    this.phase2.update(dt);
    this.phase3.update(dt, this.sim);
    this.phase4.update(dt, this.sim);
  }

  private updateCameraMetrics(camera?: THREE.Camera): number {
    if (!camera) return 28;
    this.mapRoot.updateMatrixWorld(true);
    camera.getWorldPosition(this._camWorldPos);
    camera.getWorldDirection(this._camForward);
    this._camMapPos.copy(this._camWorldPos);
    this.mapRoot.worldToLocal(this._camMapPos);
    // Transform forward direction into mapRoot space (without translation)
    this._tmpMatInv.copy(this.mapRoot.matrixWorld).invert();
    this._camForwardMap.copy(this._camForward).transformDirection(this._tmpMatInv).normalize();
    if (this._camForwardMap.y < -0.05) {
      const t = (0.5 - this._camMapPos.y) / this._camForwardMap.y;
      if (t > 0 && t < 640) {
        this._focusPoint.set(
          Math.max(0, Math.min(this.sim.map.w, this._camMapPos.x + this._camForwardMap.x * t)),
          0.5,
          Math.max(0, Math.min(this.sim.map.h, this._camMapPos.z + this._camForwardMap.z * t)),
        );
        return this._camMapPos.distanceTo(this._focusPoint);
      }
    }
    this._focusPoint.set(
      Math.max(0, Math.min(this.sim.map.w, this._camMapPos.x)),
      0.5,
      Math.max(0, Math.min(this.sim.map.h, this._camMapPos.z)),
    );
    return Math.max(2, Math.hypot(this._camMapPos.x - this.sim.map.w / 2, this._camMapPos.y - 0.5, this._camMapPos.z - this.sim.map.h / 2));
  }

  private evalLodNear(x: number, y: number, z: number, obj: THREE.Object3D, focusDist: number): boolean {
    if (this.lodOverride === 'lod0') return true;
    if (this.lodOverride === 'lod1') return false;
    const boost = this.vr ? (focusDist < 18 ? 6 : 0) : (focusDist < 28 ? 14 : 0);
    const nearDist = (this.vr ? LOD_NEAR_DIST_VR : LOD_NEAR_DIST_DESKTOP) + boost;
    const farDist = (this.vr ? LOD_FAR_DIST_VR : LOD_FAR_DIST_DESKTOP) + boost;
    const d2 = lodMetricSq(x, y, z, this._camMapPos, this._focusPoint, this.vr);
    const wasNear = obj.userData._lodNear !== false;
    return resolveLodNear(d2, wasNear, nearDist, farDist);
  }

  private updateDistanceLod(focusDist: number): void {
    const evalNear = (obj: THREE.Object3D): boolean =>
      this.evalLodNear(obj.position.x, obj.position.y, obj.position.z, obj, focusDist);
    let b0 = 0;
    let b1 = 0;
    for (const group of this.buildings.values()) {
      const near = evalNear(group);
      this.applyLodNear(group, near);
      if (near) b0++;
      else b1++;
    }
    for (const group of this.featureMeshes.values()) {
      const near = evalNear(group);
      this.applyLodNear(group, near);
    }
    for (const batch of this.batches.values()) {
      for (const slot of batch.skinnedById.values()) {
        const near = evalNear(slot.root);
        this.applyLodNear(slot.root, near);
      }
    }
    this.lod0Buildings = b0;
    this.lod1Buildings = b1;
    this.updateTerrainChunkLod();
  }

  private updateTerrainChunkLod(): void {
    if (this.terrainChunks.length === 0) return;
    const refX = this.vr ? this._camMapPos.x : this._focusPoint.x;
    const refZ = this.vr ? this._camMapPos.z : this._focusPoint.z;
    const lod0Dist = this.vr ? TERRAIN_LOD0_DIST_VR : TERRAIN_LOD0_DIST;
    const lod1Dist = this.vr ? TERRAIN_LOD1_DIST_VR : TERRAIN_LOD1_DIST;
    const lod0Sq = lod0Dist * lod0Dist;
    const lod1Sq = lod1Dist * lod1Dist;
    let built = 0;
    const forceLod0 = this.lodOverride === 'lod0';
    const maxBuilds = forceLod0 ? 4 : MAX_LOD0_BUILDS_PER_FRAME;
    for (let i = 0; i < this.terrainChunks.length; i++) {
      const ch = this.terrainChunks[i];
      const dx = ch.cx - refX;
      const dz = ch.cz - refZ;
      const d2 = dx * dx + dz * dz;
      if (forceLod0 || d2 <= lod0Sq) {
        if (!ch.lod0Mesh && built < maxBuilds && this.terrainSharedMat) {
          ch.lod0Mesh = buildTerrainChunkMesh(this.sim, this.terrainSharedMat, ch.x0, ch.z0, ch.cw, ch.ch, ch.cw);
          ch.group.add(ch.lod0Mesh);
          built++;
        }
        if (ch.lod0Mesh) {
          ch.lod0Mesh.visible = true;
          ch.lod1Mesh.visible = false;
        } else {
          ch.lod1Mesh.visible = true;
        }
      } else if (d2 >= lod1Sq) {
        if (ch.lod0Mesh) ch.lod0Mesh.visible = false;
        ch.lod1Mesh.visible = true;
      }
    }
  }

  private applyLodNear(root: THREE.Object3D, near: boolean): void {
    if (root.userData._lodNear === near) return;
    root.userData._lodNear = near;
    root.traverse((obj) => {
      if (obj.name.endsWith('_lod0')) obj.visible = near;
      if (obj.name.endsWith('_lod1')) obj.visible = !near;
    });
  }

  showBeaconToss(from: MapPoint, to: MapPoint | null, heldAt?: MapPoint | null): void {
    this.phase2.showToss(from, to, heldAt);
  }

  plantDropBeacon(x: number, z: number): void {
    this.phase2.plantBeacon(x, z);
    this.phase2.launchPod(x, z);
    this.addWave(x, z, 2.4, '#ffb14a', 0.7);
    this.addBurst(x, z, 14, '#ff8a3a', 3.4, 1.15);
    this.addScar(x, z, 1.4, '#2a1810', 40);
  }

  showAttackArc(points: readonly MapPoint[], fade = false): void {
    this.phase2.showAttackArc(points, fade);
  }

  throwDoctrineLever(fire: KilnFire | null): void {
    this.phase2.throwLever(fire);
    const point = this.phase2.leverPoint();
    if (point) this.addBurst(point.x, point.z, 8, fire === 'plate' ? '#e6b15a' : '#ff5a4a', 2.2, 0.8);
  }

  leverHit(x: number, z: number): boolean {
    const point = this.phase2.leverPoint();
    if (!point) return false;
    return Math.hypot(point.x - x, point.z - z) < 0.95;
  }

  private syncDoctrineLever(): void {
    const armory = this.sim.buildings.find((b) => b.alive && b.owner === 0 && b.kind === 'armory' && b.buildLeft <= 0);
    if (!armory) {
      this.phase2.placeLever(0, 0, null, false);
      return;
    }
    this.phase2.placeLever(armory.cx + 1.5, armory.cz + 3.15, this.sim.kilnOf(0), true);
  }

  private makeFlare(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'contact-flare';
    const column = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.34, 12, 6),
      new THREE.MeshBasicMaterial({ color: '#ff5a3c', transparent: true, opacity: 0.88, depthWrite: false }),
    );
    column.position.y = 6.15;
    group.add(column);
    const tip = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.38, 0),
      new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.95, depthWrite: false }),
    );
    tip.position.y = 12.35;
    group.add(tip);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.2, 16),
      new THREE.MeshBasicMaterial({ color: '#ffb4a2', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.16;
    group.add(ring);
    return group;
  }

  private placeFlare(flare: Flare): void {
    const y = this.sim.sampleHeight(flare.x, flare.z);
    flare.group.position.set(flare.x, y, flare.z);
  }

  private tickFlares(dt: number): void {
    const pulse = 0.82 + Math.sin(this.time * 7) * 0.18;
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const flare = this.flares[i];
      flare.life -= dt;
      if (flare.life <= 0) {
        this.releaseFlare(flare);
        this.flares.splice(i, 1);
        continue;
      }
      flare.group.scale.set(pulse, 1, pulse);
      const fade = Math.min(1, flare.life / 1.5);
      flare.group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mat = mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = (mesh.position.y > 10 ? 0.95 : 0.88) * fade;
      });
    }
  }

  private releaseFlare(flare: Flare): void {
    flare.group.visible = false;
    this.mapRoot.remove(flare.group);
    this.flarePool.push(flare.group);
  }

  private clearFlares(): void {
    for (const flare of this.flares) this.releaseFlare(flare);
    this.flares = [];
  }

  private rebuildMap(): void {
    const oldTerrain = this.mapRoot.getObjectByName('terrain');
    if (oldTerrain) {
      this.mapRoot.remove(oldTerrain);
      disposeObject(oldTerrain, true);
    }
    for (const name of [
      'biome-decor-rocks',
      'biome-decor-tufts',
      'biome-veg-bushes',
      'biome-veg-trunks',
      'biome-veg-canopies',
      'biome-resonant-pads',
    ]) {
      const old = this.mapRoot.getObjectByName(name);
      if (old) {
        this.mapRoot.remove(old);
        disposeObject(old);
      }
    }
    this.resonantPadMeshes = [];
    if (this.fogMesh) {
      this.mapRoot.remove(this.fogMesh);
      disposeObject(this.fogMesh);
      this.fogMesh = null;
    }
    if (this.fogTex) {
      this.fogTex.dispose();
      this.fogTex = null;
      this.fogTexData = null;
    }
    this.terrainChunks = [];
    this.terrainSharedMat = null;
    for (const mesh of this.nodeMeshes.values()) {
      this.mapRoot.remove(mesh);
      disposeObject(mesh);
    }
    this.nodeMeshes.clear();
    for (const group of this.featureMeshes.values()) {
      this.mapRoot.remove(group);
      disposeObject(group);
    }
    this.featureMeshes.clear();

    const w = this.sim.map.w;
    const h = this.sim.map.h;
    this.mapRoot.position.set(-w / 2, 0, -h / 2);
    this.coachMesh.position.set(0, 1.7, h / 2 + 0.85);
    if (this.rimMinimapGroup) {
      this.rimMinimapGroup.position.set(w / 2 - 4.2, 0.42, h / 2 + 4.3);
      this.rimMinimapGroup.visible = this.vr && w <= 64 && h <= 64;
    }
    if (this.dressedW !== w || this.dressedH !== h) {
      this.dressTable(w, h);
    }
    const theme = BIOME_THEMES[this.sim.map.mapId];
    if (this.plinthMat) this.plinthMat.color.set(theme.plinthColor);
    if (this.obeliskSocketMat) this.obeliskSocketMat.color.set(theme.underHullColor);
    if (this.nodeSocketMat) {
      const meso = getBiomeMesoMaps(theme.groundStyle);
      this.nodeSocketMat.color.set(theme.underHullColor);
      this.nodeSocketMat.normalMap = meso.normal;
      this.nodeSocketMat.normalScale.set(0.45, 0.45);
      this.nodeSocketMat.roughnessMap = meso.roughness;
      this.nodeSocketMat.roughness = this.sim.map.mapId === 'frost-rift' ? 0.42 : 0.86;
      this.nodeSocketMat.needsUpdate = true;
    }
    if (this.chamberGlassMat) this.chamberGlassMat.color.set(theme.waterColor ?? theme.plinthColor).lerp(new THREE.Color('#4b7499'), 0.45);
    if (this.chamberTrimMat) this.chamberTrimMat.color.set(theme.propAccent);
    this.syncTrimMaterial(theme.lipColor);

    const terrain = buildTerrain(this.sim);
    this.terrainChunks = terrain.chunks;
    this.terrainSharedMat = terrain.sharedMat;
    this.mapRoot.add(terrain.obj);
    this.env.applyBiome(this.sim);
    this.phase3.applyBiome(this.sim.map.mapId, w, h);
    this.lodTimer = 1;
    for (const decoMesh of buildBiomeDecor(this.sim)) this.mapRoot.add(decoMesh);
    if (this.sim.map.sites.resonantPads.length) {
      const padGroup = new THREE.Group();
      padGroup.name = 'biome-resonant-pads';
      for (const pad of this.sim.map.sites.resonantPads) {
        const py = this.sim.sampleHeight(pad.x, pad.z) + 0.055;
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.85, 1.08, 6),
          new THREE.MeshBasicMaterial({
            color: '#7ef0e4',
            transparent: true,
            opacity: 0.44,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(pad.x, py, pad.z);
        ring.raycast = () => {};
        padGroup.add(ring);
        this.resonantPadMeshes.push(ring);
      }
      this.mapRoot.add(padGroup);
    }
    const fog = buildFog(this.sim);
    this.fogMesh = fog.mesh;
    this.fogColors = fog.colors;
    this.fogTex = fog.tex;
    this.fogTexData = fog.texData;
    this.mapRoot.add(fog.mesh);
    for (const node of this.sim.nodes) {
      if (isRelicKind(node.kind)) this.attachNode(node);
    }
    for (const feat of this.sim.features) {
      this.attachFeature(feat);
    }
    this.fogSeen = -1;
  }

  private attachFeature(feat: MapFeature): void {
    const built = buildFeatureModel(feat.kind, 'v3');
    const group = built.root;
    const style = biomeFeatureStyle(this.sim.map.mapId, feat.kind);
    paintTeam(group, new THREE.Color(style.color), false);
    if (feat.kind === 'warden') {
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.42, 0.03, 6, 16),
        new THREE.MeshBasicMaterial({ color: '#f0c56a', transparent: true, opacity: 0.85 }),
      );
      halo.name = 'aegis-halo';
      halo.rotation.x = Math.PI / 2.4;
      halo.position.y = 1.15;
      group.add(halo);
    }
    this.applyLod(group);
    const bx = feat.cx + 0.5;
    const bz = feat.cz + 0.5;
    const by = this.sim.sampleHeight(bx, bz);
    group.position.set(bx, by, bz);
    group.userData.baseX = bx;
    group.userData.baseY = by;
    group.userData.baseZ = bz;
    this.mapRoot.add(group);
    this.featureMeshes.set(feat.id, group);
  }

  private syncFeatures(selected: ReadonlySet<number>): void {
    for (const feat of this.sim.features) {
      const group = this.featureMeshes.get(feat.id);
      if (!group) continue;
      const explored = this.sim.footprintExplored(0, feat.cx, feat.cz, 1, 1);
      if (!explored || (!feat.active && feat.respawnLeft <= 0)) {
        group.visible = false;
        continue;
      }
      group.visible = true;
      const bx = (group.userData.baseX as number | undefined) ?? feat.cx + 0.5;
      const by = (group.userData.baseY as number | undefined) ?? this.sim.sampleHeight(bx, feat.cz + 0.5);
      const bz = (group.userData.baseZ as number | undefined) ?? feat.cz + 0.5;
      const s = feat.active ? 1 : 0.28;
      if (feat.active && feat.kind === 'bloom') {
        group.position.set(bx, by, bz);
        group.scale.setScalar(1 + 0.03 * Math.sin(this.time * 2.1 + feat.id));
        group.rotation.y = this.time * 0.28 + feat.id;
        group.rotation.z = Math.sin(this.time * 1.4 + feat.id) * 0.05;
      } else if (feat.active && feat.kind === 'beetle') {
        const phase = this.time * 0.75 + feat.id * 1.7;
        const dx = Math.cos(phase) * 0.14;
        const dz = Math.sin(phase * 0.72) * 0.11;
        const vx = -Math.sin(phase) * 0.14 * 0.75;
        const vz = Math.cos(phase * 0.72) * 0.11 * 0.75 * 0.72;
        const hurtShake = feat.hp < feat.hpMax ? Math.sin(this.time * 24) * 0.025 : 0;
        group.position.set(bx + dx + hurtShake, this.sim.sampleHeight(bx + dx, bz + dz), bz + dz);
        group.rotation.set(0, Math.atan2(vx, vz), 0);
        group.scale.setScalar(1);
      } else if (feat.active && feat.kind === 'warden') {
        group.position.set(bx, by, bz);
        group.scale.setScalar(1 + 0.022 * Math.sin(this.time * 1.9 + feat.id));
      } else {
        group.position.set(bx, by, bz);
        group.scale.setScalar(s);
        group.rotation.z = 0;
      }
      if (feat.active) {
        this.pushShadow(group.position.x, group.position.y, group.position.z, 1.35);
      }
      if (selected.has(feat.id)) {
        const y = this.sim.sampleHeight(feat.cx + 0.5, feat.cz + 0.5);
        const featColor = biomeFeatureStyle(this.sim.map.mapId, feat.kind).color;
        if (this.rings.count < 160) {
          const idx = this.rings.count;
          _pos.set(feat.cx + 0.5, y + 0.06, feat.cz + 0.5);
          _quat.identity();
          _scale.set(0.95, 1, 0.95);
          _matrix.compose(_pos, _quat, _scale);
          this.rings.setMatrixAt(idx, _matrix);
          this.rings.setColorAt(idx, _color.set(featColor));
          this.rings.count = idx + 1;
          this.rings.instanceMatrix.needsUpdate = true;
          if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true;
        }
        if (feat.active && feat.hp < feat.hpMax) {
          const frac = Math.max(0.05, feat.hp / feat.hpMax);
          this.pushHealthBar(feat.cx + 0.5, y + 1.0, feat.cz + 0.5, 0.72, frac, _color.set(featColor));
        }
      }
    }
  }

  private attachNode(node: ResourceNode): THREE.Object3D {
    const assetId = RESOURCE_ASSET_ID[node.kind];
    const asset = this.assets.get(assetId);
    const group = asset ? asset.structure(TEAM[0]) : new THREE.Group();
    if (isRelicKind(node.kind)) {
      const beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.3, 5.4, 10, 1, true),
        new THREE.MeshBasicMaterial({
          color: RESOURCE_COLOR[node.kind],
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      beacon.name = 'beacon';
      beacon.position.y = 2.7;
      group.add(beacon);
      const crown = new THREE.Mesh(
        new THREE.TorusGeometry(0.45, 0.055, 6, 16),
        new THREE.MeshBasicMaterial({ color: RESOURCE_COLOR[node.kind], transparent: true, opacity: 0.78 }),
      );
      crown.rotation.x = Math.PI / 2;
      crown.position.y = 4.6;
      group.add(crown);
    }
    group.position.set(node.cx + 1, this.sim.sampleHeight(node.cx + 1, node.cz + 1), node.cz + 1);
    this.mapRoot.add(group);
    this.nodeMeshes.set(node.id, group);
    return group;
  }

  private syncFog(): void {
    if (!this.fogMesh || this.fogSeen === this.sim.fogSerial) return;
    this.fogSeen = this.sim.fogSerial;
    const fog = this.sim.fog[0];
    if (this.fogTex && this.fogTexData) {
      const data = this.fogTexData;
      const diff = this.sim.consumeFogChanges();
      if (diff.full) {
        for (let i = 0; i < fog.length; i++) {
          const state = fog[i];
          const o = i * 4;
          if (state === 2) {
            data[o] = 0;
            data[o + 1] = 0;
            data[o + 2] = 0;
            data[o + 3] = 0;
          } else if (state === 1) {
            data[o] = 13;
            data[o + 1] = 18;
            data[o + 2] = 26;
            data[o + 3] = 128;
          } else {
            data[o] = 5;
            data[o + 1] = 6;
            data[o + 2] = 10;
            data[o + 3] = 240;
          }
        }
      } else {
        for (let k = 0; k < diff.cells.length; k++) {
          const i = diff.cells[k];
          const state = fog[i];
          const o = i * 4;
          if (state === 2) {
            data[o] = 0;
            data[o + 1] = 0;
            data[o + 2] = 0;
            data[o + 3] = 0;
          } else if (state === 1) {
            data[o] = 13;
            data[o + 1] = 18;
            data[o + 2] = 26;
            data[o + 3] = 128;
          } else {
            data[o] = 5;
            data[o + 1] = 6;
            data[o + 2] = 10;
            data[o + 3] = 240;
          }
        }
      }
      this.fogTex.needsUpdate = true;
      return;
    }
    if (!this.fogColors) return;
    const colors = this.fogColors;
    for (let i = 0; i < fog.length; i++) {
      const state = fog[i];
      let r = 0.02;
      let g = 0.025;
      let b = 0.04;
      let a = 0.94;
      if (state === 2) a = 0;
      else if (state === 1) {
        r = 0.05;
        g = 0.07;
        b = 0.1;
        a = 0.5;
      }
      const o = i * 16;
      for (let v = 0; v < 4; v++) {
        colors[o + v * 4] = r;
        colors[o + v * 4 + 1] = g;
        colors[o + v * 4 + 2] = b;
        colors[o + v * 4 + 3] = a;
      }
    }
    const attr = this.fogMesh.geometry.getAttribute('color') as THREE.BufferAttribute;
    attr.needsUpdate = true;
  }

  private syncUnits(selected: ReadonlySet<number>, dt: number): void {
    const buckets = this.unitBuckets;
    for (const kind of UNIT_KINDS) buckets[kind].length = 0;
    for (const unit of this.sim.units) {
      if (unit.alive && unit.owner !== 0 && !this.sim.cellVisible(0, unit.x, unit.z)) continue;
      if (!unit.alive && !unit.deathVisible) continue;
      buckets[unit.kind].push(unit);
    }
    const turnAlpha = Math.min(1, 1 - Math.exp(-14 * Math.max(dt, 0.016)));
    const tiltAlpha = Math.min(1, 1 - Math.exp(-10 * Math.max(dt, 0.016)));
    const safeDt = Math.max(dt, 1e-4);
    for (const kind of UNIT_KINDS) {
      for (const unit of buckets[kind]) {
        let pose = this.unitPoses.get(unit.id);
        if (!pose) {
          pose = {
            yaw: unit.yaw,
            recoil: 0,
            lastFlash: unit.flash,
            lastAttackT: unit.attackT,
            prevX: unit.x,
            prevZ: unit.z,
            frameDist: 0,
            speedSmooth: 0,
            yawRate: 0,
            slopePitch: 0,
            slopeRoll: 0,
            walkCycleNorm: (unit.id * 0.37) % 1,
            exploded: false,
          };
          this.unitPoses.set(unit.id, pose);
        } else {
          // Shortest-arc damped yaw interpolation + physical recoil on hit or shot
          const prevYaw = pose.yaw;
          let diff = unit.yaw - pose.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          pose.yaw += diff * turnAlpha;
          const rawYawRate = (pose.yaw - prevYaw) / safeDt;
          pose.yawRate += (Math.max(-6, Math.min(6, rawYawRate)) - pose.yawRate) * tiltAlpha;

          const dx = unit.x - pose.prevX;
          const dz = unit.z - pose.prevZ;
          const rawDist = Math.hypot(dx, dz);
          pose.frameDist = rawDist > 2.5 ? 0 : rawDist;
          pose.prevX = unit.x;
          pose.prevZ = unit.z;
          const instSpeed = pose.frameDist / safeDt;
          pose.speedSmooth += (Math.min(12, instSpeed) - pose.speedSmooth) * tiltAlpha;

          const sy = Math.sin(pose.yaw);
          const cy = Math.cos(pose.yaw);
          const probe = 0.35;
          const hF = this.sim.sampleHeight(unit.x + sy * probe, unit.z + cy * probe);
          const hB = this.sim.sampleHeight(unit.x - sy * probe, unit.z - cy * probe);
          const hR = this.sim.sampleHeight(unit.x + cy * probe, unit.z - sy * probe);
          const hL = this.sim.sampleHeight(unit.x - cy * probe, unit.z + sy * probe);
          const maxSlope = !unit.alive
            ? 0.58
            : unit.kind === 'bastion'
              ? 0.38
              : unit.kind === 'prism' || unit.kind === 'warden'
                ? 0.28
                : 0.22;
          const targetPitch = Math.max(-maxSlope, Math.min(maxSlope, Math.atan2(hB - hF, probe * 2)));
          const targetRoll = Math.max(-maxSlope, Math.min(maxSlope, Math.atan2(hR - hL, probe * 2)));
          const corpseAlpha = !unit.alive ? Math.min(1, tiltAlpha * 1.45) : tiltAlpha;
          pose.slopePitch += (targetPitch - pose.slopePitch) * corpseAlpha;
          pose.slopeRoll += (targetRoll - pose.slopeRoll) * corpseAlpha;

          if (unit.flash > pose.lastFlash + 0.01 || (unit.anim === 'attack' && unit.attackT > pose.lastAttackT + 0.05)) {
            pose.recoil = 1;
          } else {
            pose.recoil = Math.max(0, pose.recoil - dt * 6.5);
          }
          pose.lastFlash = unit.flash;
          pose.lastAttackT = unit.attackT;
        }
      }
    }
    if (this.unitPoses.size > 320) {
      for (const id of this.unitPoses.keys()) {
        if (!this.sim.unitById(id)?.alive) this.unitPoses.delete(id);
      }
    }
    let ring = 0;
    let umbraRing = 0;
    let auraCount = 0;
    let carry = 0;
    let vet = 0;
    for (const kind of UNIT_KINDS) {
      const list = buckets[kind];
      const batch = this.batches.get(kind);
      if (!batch) continue;
      const count = Math.min(list.length, MAX);
      // Smooth per-unit distance-based hybrid instancing: nearest units stay SkinnedMesh; distant units render via GPU InstancedMesh (LOD1).
      const hasSkinned = !!batch.asset.skinnedTemplate;
      const canInstance = !!batch.asset.geometry;
      const skinnedCap = this.vr ? SKINNED_CAP_VR : SKINNED_CAP_DESKTOP;
      const skinDist = this.vr ? UNIT_SKIN_DIST_VR : UNIT_SKIN_DIST_DESKTOP;
      const skinDistSq = skinDist * skinDist;
      const refX = this.vr ? this._camMapPos.x : this._focusPoint.x;
      const refZ = this.vr ? this._camMapPos.z : this._focusPoint.z;
      let skinnedCount = 0;
      if (hasSkinned) {
        if (this.lodOverride === 'lod0') {
          skinnedCount = count;
        } else if (canInstance) {
          list.sort((a, b) => (a.x - refX) ** 2 + (a.z - refZ) ** 2 - ((b.x - refX) ** 2 + (b.z - refZ) ** 2));
          const maxSkin = Math.min(count, skinnedCap);
          if (this.lodOverride === 'lod1') {
            skinnedCount = 0;
          } else {
            while (skinnedCount < maxSkin) {
              const u = list[skinnedCount];
              const d2 = lodMetricSq(u.x, this.sim.sampleHeight(u.x, u.z), u.z, this._camMapPos, this._focusPoint, this.vr);
              if (d2 > skinDistSq) break;
              skinnedCount++;
            }
          }
        } else {
          skinnedCount = Math.min(count, skinnedCap);
        }
      }
      if (skinnedCount > 0) {
        this.syncSkinned(batch, list, skinnedCount, dt, selected);
      } else if (batch.skinnedById.size > 0) {
        for (const slot of batch.skinnedById.values()) {
          slot.mixer.stopAllAction();
          slot.action = '';
          slot.activeAction = null;
          slot.root.visible = false;
          batch.skinnedPool.push(slot);
        }
        batch.skinnedById.clear();
      }
      const instancedCount = canInstance ? count - skinnedCount : 0;
      batch.mesh.count = instancedCount;
      for (let i = 0; i < count; i++) {
        const unit = list[i];
        const pose = this.unitPoses.get(unit.id);
        const renderYaw = pose ? pose.yaw : unit.yaw;
        const recoilPitch = pose ? -pose.recoil * 0.22 : 0;
        const y = this.sim.sampleHeight(unit.x, unit.z);
        const alt = this.unitAltitude(unit);
        const sink = unit.alive ? 0 : Math.min(1, unit.deathT / 1.2);
        const fallRoll = unit.alive ? 0 : Math.min(Math.PI * 0.48, sink * 1.55) * (unit.id % 2 === 0 ? 1 : -1);
        if (unit.alive) {
          this.pushShadow(unit.x, y, unit.z, unitRingScaleFor(unit.kind) * 1.18);
        }
        if (unit.alive && UNIT_STATS[unit.kind].auraRadius && auraCount < 32) {
          const ar = UNIT_STATS[unit.kind].auraRadius!;
          const pulse = 1 + Math.sin(this.time * 3.0 + unit.id) * 0.03;
          _pos.set(unit.x, y + 0.08, unit.z);
          _quat.identity();
          _scale.set(ar * pulse, 1, ar * pulse);
          _matrix.compose(_pos, _quat, _scale);
          this.airAuraRings.setMatrixAt(auraCount, _matrix);
          this.airAuraRings.setColorAt(auraCount, unit.owner === 0 ? _color.set('#63f0e4') : _color.set('#7dff9a'));
          _pos.set(unit.x, y + alt * 0.5, unit.z);
          _scale.set(Math.min(1.6, ar * 0.28), Math.max(0.2, alt), Math.min(1.6, ar * 0.28));
          _matrix.compose(_pos, _quat, _scale);
          this.airAuraCones.setMatrixAt(auraCount, _matrix);
          this.airAuraCones.setColorAt(auraCount, unit.owner === 0 ? _color.set('#63f0e4') : _color.set('#7dff9a'));
          auraCount++;
        }
        _pos.set(unit.x, y + alt - sink * 0.45, unit.z);
        _euler.set(recoilPitch, renderYaw, fallRoll);
        _quat.setFromEuler(_euler);
        const s = (unit.alive ? 1 : Math.max(0.05, 1 - sink)) * unitScaleFor(unit.kind);
        _scale.setScalar(s);
        _matrix.compose(_pos, _quat, _scale);
        const drawInstanced = canInstance && i >= skinnedCount;
        if (drawInstanced) {
          const dst = i - skinnedCount;
          batch.mesh.setMatrixAt(dst, _matrix);
          const frac = unit.hpMax > 0 ? unit.hp / unit.hpMax : 1;
          const kiln = this.sim.kilnOf(unit.owner);
          woundTint(TEAM[unit.owner], unit.alive ? frac : 1, unit.flash, _color);
          if (unit.alive && unit.flash <= 0 && unit.kind === 'dart' && kiln === 'lance') {
            _color.lerp(LANCE_GLOW, 0.24);
          }
          batch.team.setXYZ(dst, _color.r, _color.g, _color.b);
          _color.copy(HULL[unit.owner]);
          if (unit.alive && (unit.kind === 'rampart' || unit.kind === 'bastion') && kiln === 'plate') {
            _color.lerp(PLATE_TRIM, unit.owner === 0 ? 0.22 : 0.16);
          }
          batch.hull.setXYZ(dst, _color.r, _color.g, _color.b);
          const state = unit.anim === 'walk' ? 1 : unit.anim === 'attack' ? 2 : unit.anim === 'gather' || unit.anim === 'build' ? 3 : 0;
          const isSelected = selected.has(unit.id);
          const isHovered = !this.vr && this.hoverTarget?.kind === 'unit' && this.hoverTarget.id === unit.id;
          const selVal = isSelected && isHovered ? 1.5 : isSelected ? 1.0 : isHovered ? (unit.owner === 1 ? 2.5 : 0.5) : 0.0;
          batch.anim.setXYZ(dst, unit.animPhase, state, selVal);
        }
        if (selected.has(unit.id)) {
          _pos.y = y + 0.05;
          const rs = unitRingScaleFor(unit.kind);
          _scale.set(rs, 1, rs);
          _quat.identity();
          _matrix.compose(_pos, _quat, _scale);
          if (unit.owner === 0 && ring < 140) {
            this.rings.setMatrixAt(ring, _matrix);
            this.rings.setColorAt(ring, TEAM[0]);
            ring++;
          } else if (unit.owner === 1 && umbraRing < 120) {
            this.umbraRings.setMatrixAt(umbraRing, _matrix);
            this.umbraRings.setColorAt(umbraRing, TEAM[1]);
            umbraRing++;
          }
        }
        if (unit.alive && (unit.hp < unit.hpMax * 0.88 || this.hoverEntityId === unit.id)) {
          const frac = Math.max(0.05, unit.hp / Math.max(1, unit.hpMax));
          this.pushHealthBar(unit.x, y + alt + 1.02, unit.z, 0.72, frac, _color.setRGB(1 - frac, frac, 0.25));
        }
        if (unit.alive && unit.kills >= 3 && vet < 96) {
          _pos.set(unit.x, y + alt + 1.24 + Math.sin(this.time * 3.5 + unit.id) * 0.03, unit.z);
          _quat.setFromAxisAngle(_up, this.time * 2.0 + unit.id);
          _scale.set(1.15, 0.55, 1.15);
          _matrix.compose(_pos, _quat, _scale);
          this.vetBadges.setMatrixAt(vet++, _matrix);
        }
        if (unit.alive && unit.hp < unit.hpMax) {
          const frac = unit.hpMax > 0 ? unit.hp / unit.hpMax : 1;
          const height = crackHeight(frac, false);
          if (height > 0) this.pushCrack(unit.x, y + 0.05, unit.z, height);
        }
        if (
          unit.alive && unit.owner === 0 && unit.kind === 'courier'
          && !unit.order && !unit.hold && !unit.carry && this.moteCursor < 64
        ) {
          const bob = Math.sin(this.time * 3 + unit.id) * 0.05;
          _pos.set(unit.x, y + 1.05 + bob, unit.z);
          _quat.identity();
          _scale.setScalar(1);
          _matrix.compose(_pos, _quat, _scale);
          this.motes.setMatrixAt(this.moteCursor, _matrix);
          this.moteCursor++;
        }
        if (unit.alive && unit.carry && carry < 128) {
          const at = batch.asset.sidecar.attachments.carry;
          const unitScale = unitScaleFor(unit.kind);
          _pos.set(at[0] * unitScale, at[1] * unitScale, at[2] * unitScale).applyQuaternion(_quat.setFromAxisAngle(_up, unit.yaw));
          _pos.x += unit.x;
          _pos.y += y;
          _pos.z += unit.z;
          _scale.setScalar(1);
          _matrix.compose(_pos, _quat, _scale);
          this.carries.setMatrixAt(carry, _matrix);
          this.carries.setColorAt(carry, _color.set(RESOURCE_COLOR[unit.carry.kind]));
          carry++;
        }
      }
      if (instancedCount > 0) {
        batch.mesh.instanceMatrix.needsUpdate = true;
        batch.anim.needsUpdate = true;
        batch.team.needsUpdate = true;
        batch.hull.needsUpdate = true;
      }
    }
    this.rings.count = ring;
    this.umbraRings.count = umbraRing;
    this.airAuraRings.count = auraCount;
    this.airAuraCones.count = auraCount;
    this.carries.count = carry;
    this.vetBadges.count = vet;
    if (vet > 0) this.vetBadges.instanceMatrix.needsUpdate = true;
    if (auraCount > 0 || this.prevAirAuraCount > 0) {
      this.airAuraRings.instanceMatrix.needsUpdate = true;
      this.airAuraCones.instanceMatrix.needsUpdate = true;
      if (this.airAuraRings.instanceColor) this.airAuraRings.instanceColor.needsUpdate = true;
      if (this.airAuraCones.instanceColor) this.airAuraCones.instanceColor.needsUpdate = true;
    }
    this.prevAirAuraCount = auraCount;
    if (ring > 0 || this.prevRingCount > 0) {
      this.rings.instanceMatrix.needsUpdate = true;
      if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true;
    }
    if (umbraRing > 0 || this.prevUmbraRingCount > 0) {
      this.umbraRings.instanceMatrix.needsUpdate = true;
      if (this.umbraRings.instanceColor) this.umbraRings.instanceColor.needsUpdate = true;
    }
    if (carry > 0 || this.prevCarryCount > 0) {
      this.carries.instanceMatrix.needsUpdate = true;
      if (this.carries.instanceColor) this.carries.instanceColor.needsUpdate = true;
    }
    this.prevRingCount = ring;
    this.prevUmbraRingCount = umbraRing;
    this.prevCarryCount = carry;
    this.syncFactionMarks();
  }

  /** One instanced mesh per unit kind and skin. Counts stay at 0 until a unit of that skin is visible. */
  private ensureFactionMarks(): void {
    const skins: FactionSkin[] = ['redline', 'varn', 'aegis'];
    for (const kind of UNIT_KINDS) {
      for (const skin of skins) {
        const key = `${kind}:${skin}`;
        if (this.factionMarks.has(key)) continue;
        const mesh = new THREE.InstancedMesh(factionMarkGeometry(kind, skin), factionMarkMaterial(skin), MAX);
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.name = `faction-mark-${key}`;
        this.mapRoot.add(mesh);
        this.factionMarks.set(key, mesh);
      }
    }
  }

  private syncFactionMarks(): void {
    const cursors = new Map<string, number>();
    for (const [key, mesh] of this.factionMarks) {
      mesh.count = 0;
      cursors.set(key, 0);
    }
    const rival: RivalId = this.rivalSkin === 'aegis' ? 'aegis' : 'varn';
    const playerF = this.playerSkin === 'aegis' ? 'aegis' : 'redline';
    for (const kind of UNIT_KINDS) {
      for (const unit of this.unitBuckets[kind]) {
        if (!unit.alive) continue;
        const skin: FactionSkin = unit.kind === 'warden' ? 'aegis' : skinForOwner(unit.owner, rival, playerF);
        const key = `${kind}:${skin}`;
        const mesh = this.factionMarks.get(key);
        if (!mesh) continue;
        const index = cursors.get(key) ?? 0;
        if (index >= MAX) continue;
        const y = this.sim.sampleHeight(unit.x, unit.z) + this.unitAltitude(unit);
        const pose = this.unitPoses.get(unit.id);
        _pos.set(unit.x, y, unit.z);
        _euler.set(0, pose ? pose.yaw : unit.yaw, 0);
        _quat.setFromEuler(_euler);
        _scale.setScalar(unitScaleFor(unit.kind));
        _matrix.compose(_pos, _quat, _scale);
        mesh.setMatrixAt(index, _matrix);
        cursors.set(key, index + 1);
      }
    }
    for (const [key, mesh] of this.factionMarks) {
      const count = cursors.get(key) ?? 0;
      mesh.count = count;
      mesh.visible = count > 0;
      if (count > 0) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private syncSkinned(batch: UnitBatch, list: Unit[], count: number, dt: number, selected: ReadonlySet<number>): void {
    const template = batch.asset.skinnedTemplate;
    if (!template) return;
    const cap = this.vr ? SKINNED_CAP_VR : SKINNED_CAP_DESKTOP;
    const activeCount = this.lodOverride === 'lod0' ? count : Math.min(count, cap);
    const wanted = this.wantedSkinned;
    wanted.clear();
    for (let i = 0; i < activeCount; i++) wanted.add(list[i].id);
    for (const [id, slot] of batch.skinnedById) {
      if (wanted.has(id)) continue;
      slot.mixer.stopAllAction();
      slot.action = '';
      slot.activeAction = null;
      slot.root.visible = false;
      batch.skinnedById.delete(id);
      batch.skinnedPool.push(slot);
    }
    for (let i = 0; i < activeCount; i++) {
      const unit = list[i];
      let slot = batch.skinnedById.get(unit.id);
      if (!slot) {
        slot = batch.skinnedPool.pop();
        if (!slot) {
          const root = cloneSkinned(template);
          root.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh) return;
            // Only clone materials that need per-unit team/selection tinting; share static hull materials.
            if (Array.isArray(mesh.material)) {
              mesh.material = mesh.material.map((mat) => (mat.name === 'team_color' ? mat.clone() : mat));
            } else if (mesh.material.name === 'team_color') {
              mesh.material = mesh.material.clone();
            }
            mesh.frustumCulled = false;
          });
          this.applyLod(root);
          const mixer = new THREE.AnimationMixer(root);
          this.mapRoot.add(root);
          slot = {
            root,
            mixer,
            action: '',
            activeAction: null,
            lastOwner: -1,
            lastFlash: false,
            lastWound: -1,
            lastLivery: -1,
            lastKiln: null,
            kilnCrest: null,
            muzzleObj: root.getObjectByName('muzzle') ?? null,
            muzzleLObj: root.getObjectByName('muzzleL') ?? null,
            muzzleRObj: root.getObjectByName('muzzleR') ?? null,
          };
        }
        batch.skinnedById.set(unit.id, slot);
      }
      slot.root.visible = true;
      const pose = this.unitPoses.get(unit.id);
      const renderYaw = pose ? pose.yaw : unit.yaw;
      const recoilPitch = pose ? -pose.recoil * 0.22 : 0;
      const y = this.sim.sampleHeight(unit.x, unit.z);
      const alt = this.unitAltitude(unit);
      this.applyLodNear(slot.root, this.evalLodNear(unit.x, y + alt, unit.z, slot.root, this.lastFocusDist));
      const fade = unit.alive ? 0 : Math.max(0, Math.min(1, (unit.deathT - 1.38) / 0.42));
      const size = (unit.alive ? 1 : Math.max(0.15, 1 - fade * 0.85)) * unitScaleFor(unit.kind);
      const isFlying = !!UNIT_STATS[unit.kind].flying;
      const isHover = unit.kind === 'prism' || unit.kind === 'warden' || isFlying;
      const hoverPitch = unit.alive && isHover && pose ? Math.min(0.22, pose.speedSmooth * (isFlying ? 0.045 : 0.032)) : 0;
      const turnBank = unit.alive && isHover && pose ? Math.max(-0.28, Math.min(0.28, -pose.yawRate * (isFlying ? 0.09 : 0.06))) : 0;
      const slopePitch = isFlying && unit.alive ? 0 : pose ? pose.slopePitch : 0;
      const slopeRoll = isFlying && unit.alive ? 0 : pose ? pose.slopeRoll : 0;
      slot.root.position.set(unit.x, y + alt - fade * 0.35, unit.z);
      slot.root.rotation.set(recoilPitch + slopePitch + hoverPitch, renderYaw, slopeRoll + turnBank, 'YXZ');
      slot.root.scale.setScalar(size);
      if (!unit.alive && unit.deathVariant === 4 && pose && !pose.exploded) {
        const explodeAt = DEATH_EXPLODE_AT[unit.kind] ?? 0.36;
        if (unit.deathT >= explodeAt) {
          pose.exploded = true;
          this.addWave(unit.x, unit.z, 1.65, '#ff9f43', 0.48);
          this.addWave(unit.x, unit.z, 0.95, '#fff3c4', 0.28);
          this.addBurst(unit.x, unit.z, 26, '#ff6b2b', 4.0, 1.1);
          this.addBurst(unit.x, unit.z, 14, TEAM[unit.owner].getStyle(), 3.2, 0.9);
          this.addSmoke(unit.x, unit.z, 6, '#261f24', 1.25);
          this.addScar(unit.x, unit.z, 1.25, '#191418', 130);
          this.onUnitExplode?.(unit.x, unit.z, unit.kind);
        }
      }
      const flashing = unit.flash > 0;
      const frac = unit.alive && unit.hpMax > 0 ? unit.hp / unit.hpMax : 1;
      const woundStep = Math.round((1 - Math.min(1, frac)) * 8);
      const kiln = this.sim.kilnOf(unit.owner);
      const ownerChanged = slot.lastOwner !== unit.owner;
      if ((ownerChanged || slot.lastLivery !== this.liverySerial) && batch.forgeRivalMats && batch.forgeOrigMats) {
        const useRival = unit.owner === 1;
        slot.root.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          const mapFn = (m: THREE.Material) =>
            useRival
              ? (batch.forgeRivalMats!.get(m) ?? m)
              : (batch.forgeOrigMats!.get(m) ?? m);
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map(mapFn);
          } else {
            mesh.material = mapFn(mesh.material);
          }
        });
      }
      if (ownerChanged && batch.hullMats) {
        const hullMat = batch.hullMats[unit.owner];
        slot.root.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => (m.name === 'hull' ? hullMat : m));
          } else if (mesh.material.name === 'hull') {
            mesh.material = hullMat;
          }
        });
      }
      if (ownerChanged || flashing || slot.lastFlash || slot.lastWound !== woundStep || slot.lastLivery !== this.liverySerial || slot.lastKiln !== kiln) {
        woundTint(TEAM[unit.owner], frac, unit.flash, _color);
        if (unit.alive && !flashing && unit.kind === 'dart' && kiln === 'lance') {
          _color.lerp(LANCE_GLOW, 0.22);
        }
        paintTeam(slot.root, _color, false);
        slot.lastOwner = unit.owner;
        slot.lastFlash = flashing;
        slot.lastWound = woundStep;
        slot.lastLivery = this.liverySerial;
        slot.lastKiln = kiln;
      }
      const wantCrest =
        unit.alive && ((unit.kind === 'dart' && kiln === 'lance') || (unit.kind === 'rampart' && kiln === 'plate'));
      if (wantCrest && !slot.kilnCrest) {
        const crest = buildUnitKilnCrest(unit.kind === 'dart' ? 'lance' : 'plate', unit.owner);
        slot.root.add(crest);
        slot.kilnCrest = crest;
      }
      if (slot.kilnCrest) {
        slot.kilnCrest.visible = wantCrest;
        if (wantCrest) {
          slot.kilnCrest.rotation.y = unit.kind === 'dart' ? this.time * 2.4 : 0;
        }
      }
      const isHovered = !this.vr && this.hoverTarget?.kind === 'unit' && this.hoverTarget.id === unit.id;
      setSelectionHighlight(slot.root, selected.has(unit.id) || isHovered, 0.5 + 0.5 * Math.sin(this.time * 6));
      const clipName =
        unit.anim === 'death'
          ? DEATH_CLIP_NAMES[unit.deathVariant ?? 0]
          : unit.kind === 'courier' && unit.anim === 'walk' && unit.carry
            ? 'haul'
            : unit.anim;
      const strideLocal = batch.asset.walkStrideLocal ?? WALK_STRIDE_CYCLE_LOCAL[unit.kind];
      const clip =
        THREE.AnimationClip.findByName(batch.asset.clips, clipName) ||
        THREE.AnimationClip.findByName(batch.asset.clips, unit.anim) ||
        batch.asset.clips[0];
      if (slot.action !== clipName) {
        const prevAction = slot.activeAction;
        if (clip) {
          const action = slot.mixer.clipAction(clip);
          action.reset();
          action.clampWhenFinished = unit.anim === 'death';
          action.setLoop(unit.anim === 'death' ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
          if (clipName === 'walk' && strideLocal && pose) {
            action.time = pose.walkCycleNorm * clip.duration;
          }
          action.play();
          if (prevAction && prevAction !== action && unit.anim !== 'death') {
            action.crossFadeFrom(prevAction, 0.14, false);
          } else if (prevAction && prevAction !== action) {
            prevAction.stop();
          }
          slot.activeAction = action;
        } else {
          slot.mixer.stopAllAction();
          slot.activeAction = null;
        }
        slot.action = clipName;
      }
      if (unit.alive && (clipName === 'walk' || clipName === 'haul') && strideLocal && pose) {
        const strideWorld = strideLocal * unitScaleFor(unit.kind);
        const deltaCycle = pose.frameDist / strideWorld;
        const walkDt = clip && deltaCycle > 1e-5 ? Math.min(dt * 2.5, deltaCycle * clip.duration) : 0;
        slot.mixer.update(walkDt);
        if (deltaCycle > 1e-5) {
          const prevNorm = pose.walkCycleNorm;
          const nextNorm = prevNorm + deltaCycle;
          const boundaries = unit.kind === 'bastion' ? [0, 0.25, 0.5, 0.75] : [0, 0.5];
          const sinY = Math.sin(renderYaw);
          const cosY = Math.cos(renderYaw);
          for (const b of boundaries) {
            if (Math.floor(nextNorm - b) > Math.floor(prevNorm - b)) {
              const s = unitScaleFor(unit.kind);
              let lx = 0;
              let lz = 0;
              if (unit.kind === 'bastion') {
                // BL=0, FL=0.25, BR=0.5, FR=0.75
                lx = (b === 0.5 || b === 0.75 ? 0.34 : -0.34) * s;
                lz = (b === 0.25 || b === 0.75 ? 0.27 : -0.27) * s;
              } else {
                const side = b === 0 ? -1 : 1;
                lx = side * (unit.kind === 'rampart' ? 0.23 : unit.kind === 'dart' ? 0.13 : 0.1) * s;
                lz = (unit.kind === 'dart' ? 0.22 : 0.18) * s;
              }
              const fx = unit.x + lx * cosY + lz * sinY;
              const fz = unit.z - lx * sinY + lz * cosY;
              const fy = this.sim.sampleHeight(fx, fz);
              this.env.emitFootstep(fx, fy, fz, unit.kind === 'bastion' || unit.kind === 'rampart' ? 1.25 : 0.85);
            }
          }
          pose.walkCycleNorm = ((nextNorm % 1) + 1) % 1;
        }
      } else {
        slot.mixer.update(dt);
      }
    }
  }

  private applyLod(root: THREE.Object3D): void {
    const near = this.lodOverride === 'lod0' ? true : this.lodOverride === 'lod1' ? false : !this.vr;
    this.applyLodNear(root, near);
  }

  private getFarBuildingBatch(kind: string) {
    let batch = this.farBuildingBatches.get(kind);
    if (batch) return batch;
    const asset = this.assets.get(kind);
    if (!asset) return null;
    const sample = asset.structure(new THREE.Color('#ffffff'));
    sample.updateMatrixWorld(true);
    const hullGeos: THREE.BufferGeometry[] = [];
    const teamGeos: THREE.BufferGeometry[] = [];
    sample.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      let isLod1 = false;
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (cur.name.endsWith('_lod1')) { isLod1 = true; break; }
        if (cur === sample) break;
        cur = cur.parent;
      }
      if (!isLod1) return;
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      for (const k of Object.keys(g.attributes)) {
        if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      }
      g.applyMatrix4(m.matrixWorld);
      const mat = Array.isArray(m.material) ? m.material[0] : m.material;
      if (mat?.name === 'team_color') teamGeos.push(g);
      else hullGeos.push(g);
    });
    const mergeSafe = (geos: THREE.BufferGeometry[]): THREE.BufferGeometry => {
      if (geos.length === 0) return new THREE.BoxGeometry(0.01, 0.01, 0.01);
      if (geos.length === 1) return geos[0];
      const merged = mergeGeometries(geos, false);
      if (merged) {
        for (const g of geos) g.dispose();
        return merged;
      }
      return geos[0];
    };
    const hull = this.makeInstances(
      mergeSafe(hullGeos),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.56, metalness: 0.34 }),
      64,
    );
    hull.name = `far-bld-hull-${kind}`;
    hull.count = 0;
    hull.raycast = () => {};
    const team = this.makeInstances(
      mergeSafe(teamGeos),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4, metalness: 0.25 }),
      64,
    );
    team.name = `far-bld-team-${kind}`;
    team.count = 0;
    team.raycast = () => {};
    disposeObject(sample);
    batch = { hull, team, hullCount: 0, teamCount: 0, prevHull: 0, prevTeam: 0 };
    this.farBuildingBatches.set(kind, batch);
    return batch;
  }

  private syncBuildings(selected: ReadonlySet<number>, emitDamageSmoke = false): void {
    const wanted = this.wantedBuildings;
    wanted.clear();
    for (const fb of this.farBuildingBatches.values()) {
      fb.hullCount = 0;
      fb.teamCount = 0;
    }
    let ringDirty = false;
    let umbraRingDirty = false;
    const draw = (id: number, kind: string, owner: number, cx: number, cz: number, progress: number, ghost: boolean) => {
      wanted.add(id);
      let group = this.buildings.get(id);
      if (!group) {
        const asset = this.assets.get(kind);
        group = asset ? asset.structure(TEAM[owner] ?? TEAM[0]) : new THREE.Group();
        const skin = owner === 0 ? this.playerSkin : this.rivalSkin;
        const heraldry = buildStructureHeraldry(kind, owner, TEAM[owner] ?? TEAM[0], HULL[owner] ?? HULL[0], skin);
        if (heraldry) group.add(heraldry);
        const paver = buildFactionPaver(kind, owner, TEAM[owner] ?? TEAM[0], HULL[owner] ?? HULL[0], skin);
        if (paver) group.add(paver);
        this.applyLod(group);
        this.mapRoot.add(group);
        this.buildings.set(id, group);
      }
      const stat = BUILDING_STATS[kind as keyof typeof BUILDING_STATS];
      const w = stat?.w ?? 2;
      const h = stat?.h ?? 2;
      const y = this.sim.sampleHeight(cx + w / 2, cz + h / 2);
      const underBuild = progress < 0.999;
      // Rise naturally out of the foundation inside scaffolding rather than vertical squashing.
      const riseDrop = underBuild ? (1 - progress) * 1.15 : 0;
      group.position.set(cx + w / 2, y - riseDrop, cz + h / 2);
      group.scale.set(1, 1, 1);
      const paver = group.getObjectByName('faction-paver');
      if (paver) paver.position.y = riseDrop;
      let scaffold = group.getObjectByName('build-scaffold') as THREE.Group | undefined;
      if (underBuild && !ghost) {
        if (!scaffold) {
          scaffold = buildScaffoldMesh(w, h);
          group.add(scaffold);
        }
        scaffold.visible = true;
        scaffold.position.y = riseDrop;
        const brace = scaffold.getObjectByName('brace');
        if (brace) brace.position.y = 0.25 + progress * 1.45;
      } else if (scaffold) {
        scaffold.visible = false;
      }
      if (!ghost) {
        this.pushShadow(cx + w / 2, y, cz + h / 2, w * 1.24, h * 1.24);
        if (this.buildingPadCursor < 220) {
          _pos.set(cx + w / 2, y + 0.025, cz + h / 2);
          _quat.identity();
          _scale.set(w + 0.24, 1, h + 0.24);
          _matrix.compose(_pos, _quat, _scale);
          this.buildingPads.setMatrixAt(this.buildingPadCursor++, _matrix);
        }
      }
      const live = this.sim.buildingById(id);
      if (underBuild && !ghost && live && this.weldSparkT <= 0 && this.sim.countAssistants(live) > 0) {
        this.weldSparkT = 0.34;
        this.addBurst(cx + w / 2, cz + h / 2, 3, '#ffe066', 1.6, 0.55);
      }
      const maxHp = stat?.hp ?? 1;
      const frac = !ghost && live ? live.hp / maxHp : 1;
      const isLod1 = group.userData._lodNear === false;
      const useFarInstanced =
        !ghost &&
        !underBuild &&
        isLod1 &&
        frac > 0.99 &&
        !selected.has(id) &&
        this.hoverEntityId !== id &&
        (live?.boostLeft ?? 0) <= 0;
      if (useFarInstanced) {
        const fb = this.getFarBuildingBatch(kind);
        if (fb && fb.hullCount < 64 && fb.teamCount < 64) {
          group.visible = false;
          _pos.set(cx + w / 2, y, cz + h / 2);
          _quat.identity();
          _scale.set(1, 1, 1);
          _matrix.compose(_pos, _quat, _scale);
          fb.hull.setMatrixAt(fb.hullCount, _matrix);
          fb.hull.setColorAt(fb.hullCount, HULL[owner] ?? HULL[0]);
          fb.hullCount++;
          fb.team.setMatrixAt(fb.teamCount, _matrix);
          fb.team.setColorAt(fb.teamCount, TEAM[owner] ?? TEAM[0]);
          fb.teamCount++;
          return;
        }
      }
      group.visible = true;
      const woundStep = Math.round((1 - Math.min(1, Math.max(0, frac))) * 8);
      if (
        group.userData.lastOwner !== owner ||
        group.userData.lastGhost !== ghost ||
        group.userData.lastWound !== woundStep ||
        group.userData.lastLivery !== this.liverySerial
      ) {
        woundTint(TEAM[owner] ?? TEAM[0], frac, 0, _color);
        paintTeam(group, _color, ghost);
        paintHullFinish(group, HULL[owner] ?? HULL[0], owner, ghost, owner === 0 ? this.playerSkin : this.rivalSkin);
        group.userData.lastOwner = owner;
        group.userData.lastGhost = ghost;
        group.userData.lastWound = woundStep;
        group.userData.lastLivery = this.liverySerial;
      }
      // Track nearest enemy target with Spire / Auto-Turret heraldry head
      if (!ghost && live?.alive && kind === 'spire' && !underBuild && stat?.attackRange) {
        const bx = cx + w / 2;
        const bz = cz + h / 2;
        let bestDistSq = stat.attackRange * stat.attackRange;
        let targetX: number | null = null;
        let targetZ: number | null = null;
        for (const u of this.sim.units) {
          if (!u.alive || u.owner === owner) continue;
          if (owner === 0 && !this.sim.cellVisible(0, u.x, u.z)) continue;
          const dx = u.x - bx;
          const dz = u.z - bz;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestDistSq) {
            bestDistSq = d2;
            targetX = u.x;
            targetZ = u.z;
          }
        }
        const heraldry = group.getObjectByName('faction-heraldry');
        if (heraldry && targetX !== null && targetZ !== null) {
          const desired = Math.atan2(targetX - bx, targetZ - bz);
          const cur = (group.userData.spireYaw as number | undefined) ?? desired;
          let diff = desired - cur;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const nextYaw = cur + diff * 0.14;
          group.userData.spireYaw = nextYaw;
          heraldry.rotation.y = nextYaw;
        }
      }
      if (!ghost && live?.alive && live.hp < maxHp) {
        const height = crackHeight(frac, true);
        if (height > 0) this.pushCrack(cx + w / 2, y, cz + h / 2, height, true);
      }
      if (!ghost && live?.alive && (live.hp < maxHp || this.hoverEntityId === id)) {
        this.pushHealthBar(
          cx + w / 2,
          y + 1.95,
          cz + h / 2,
          Math.max(1.1, w * 0.58),
          frac,
          frac > 0.5 ? _color.set('#7ef0e4') : frac > 0.25 ? _color.set('#ffe066') : _color.set('#ff6b6b'),
          1.35,
        );
      }
      if (!ghost && live?.alive && emitDamageSmoke && frac < 0.55) {
        this.addSmoke(cx + w / 2, cz + h / 2, 1, frac < 0.3 ? '#261e22' : '#3a373d', frac < 0.3 ? 1.25 : 0.9);
        if (frac < 0.3) {
          this.addBurst(cx + w / 2, cz + h / 2, 2, '#ff7a2a', 1.8, 0.5);
        }
      }
      this.paintBoost(group, live && live.boostLeft > 0 ? live.boostMag : 0, kind);
      const kilnFire = kind === 'armory' ? this.sim.kilnOf(owner as 0 | 1) : null;
      const forgeActive = !ghost && !!live && (live.queue.length > 0 || (kind === 'armory' && live.buildLeft <= 0 && kilnFire !== null));
      this.paintForge(group, forgeActive, kind, kilnFire);
      const miniDrillActive = !ghost && !!live && live.buildLeft <= 0 && !isLod1;
      const miniDrillBoosted = !!live && (live.boostLeft > 0 || live.queue.length > 0);
      this.paintMiniDrill(group, miniDrillActive, miniDrillBoosted, kind, live?.boostScene ?? '');
      if (stat?.repairRange) {
        let aura = group.getObjectByName('repair-aura') as THREE.Mesh | undefined;
        const showAura = !ghost && owner === 0 && !!live && live.buildLeft <= 0;
        if (showAura && !aura) {
          aura = new THREE.Mesh(
            new THREE.RingGeometry(stat.repairRange - 0.14, stat.repairRange, Math.min(256, Math.round(36 * this.curveSmoothness))),
            new THREE.MeshBasicMaterial({
              color: '#7dff9b',
              transparent: true,
              opacity: 0.22,
              side: THREE.DoubleSide,
              depthWrite: false,
            }),
          );
          aura.userData.radius = stat.repairRange;
          aura.rotation.x = -Math.PI / 2;
          aura.position.y = 0.06;
          aura.name = 'repair-aura';
          group.add(aura);
        }
        if (aura) {
          aura.visible = showAura;
          if (showAura) {
            (aura.material as THREE.MeshBasicMaterial).opacity = 0.16 + 0.08 * Math.sin(this.time * 2.4);
          }
        }
      }
      setSelectionHighlight(group, !ghost && selected.has(id), 0.5 + 0.5 * Math.sin(this.time * 6));
      if (selected.has(id)) {
        _pos.set(cx + w / 2, y + 0.08, cz + h / 2);
        _quat.identity();
        _scale.set(w * 0.55, 1, h * 0.55);
        _matrix.compose(_pos, _quat, _scale);
        if (owner === 0 && this.rings.count < 160) {
          const idx = this.rings.count;
          this.rings.setMatrixAt(idx, _matrix);
          this.rings.setColorAt(idx, TEAM[0]);
          this.rings.count = idx + 1;
          ringDirty = true;
        } else if (owner === 1 && this.umbraRings.count < 128) {
          const idx = this.umbraRings.count;
          this.umbraRings.setMatrixAt(idx, _matrix);
          this.umbraRings.setColorAt(idx, TEAM[1]);
          this.umbraRings.count = idx + 1;
          umbraRingDirty = true;
        }
      }
    };
    for (const building of this.sim.buildings) {
      if (!building.alive || building.owner !== 0) continue;
      const total = Math.max(0.001, building.buildTotal);
      draw(building.id, building.kind, building.owner, building.cx, building.cz, 1 - building.buildLeft / total, false);
    }
    for (const ghost of this.sim.ghosts.values()) {
      const live = this.sim.buildingById(ghost.id);
      const stat = BUILDING_STATS[ghost.kind];
      const visible = this.sim.footprintVisible(0, ghost.cx, ghost.cz, stat.w, stat.h);
      if (live?.alive) {
        const total = Math.max(0.001, live.buildTotal);
        draw(live.id, live.kind, live.owner, live.cx, live.cz, 1 - live.buildLeft / total, !visible);
      } else if (!visible) {
        draw(ghost.id, ghost.kind, ghost.owner, ghost.cx, ghost.cz, 1, true);
      }
    }
    if (ringDirty) {
      this.rings.instanceMatrix.needsUpdate = true;
      if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true;
      this.prevRingCount = this.rings.count;
    }
    if (umbraRingDirty) {
      this.umbraRings.instanceMatrix.needsUpdate = true;
      if (this.umbraRings.instanceColor) this.umbraRings.instanceColor.needsUpdate = true;
      this.prevUmbraRingCount = this.umbraRings.count;
    }
    for (const [id, group] of this.buildings) {
      if (wanted.has(id)) continue;
      this.mapRoot.remove(group);
      disposeObject(group);
      this.buildings.delete(id);
    }
    for (const fb of this.farBuildingBatches.values()) {
      fb.hull.count = fb.hullCount;
      fb.team.count = fb.teamCount;
      if (fb.hullCount > 0 || fb.prevHull > 0) {
        fb.hull.instanceMatrix.needsUpdate = true;
        if (fb.hull.instanceColor) fb.hull.instanceColor.needsUpdate = true;
      }
      if (fb.teamCount > 0 || fb.prevTeam > 0) {
        fb.team.instanceMatrix.needsUpdate = true;
        if (fb.team.instanceColor) fb.team.instanceColor.needsUpdate = true;
      }
      fb.prevHull = fb.hullCount;
      fb.prevTeam = fb.teamCount;
    }
  }

  private syncNodes(): void {
    const wanted = this.wantedNodes;
    wanted.clear();
    let socketCursor = 0;
    const cursors: Record<'shard' | 'flux' | 'cinder', number> = { shard: 0, flux: 0, cinder: 0 };
    for (const node of this.sim.nodes) {
      const frac = node.initial > 0 ? Math.min(1, Math.max(0, node.amount / node.initial)) : 0;
      const relic = isRelicKind(node.kind);
      const visible = frac > 0.01 && (relic || this.sim.footprintExplored(0, node.cx, node.cz, 2, 2));
      const s = 0.35 + 0.65 * frac;
      const nx = node.cx + 1;
      const nz = node.cz + 1;
      const ny = this.sim.sampleHeight(nx, nz);

      if (visible && socketCursor < 96) {
        _pos.set(nx, ny + 0.04 * s, nz);
        _quat.identity();
        _scale.setScalar(s);
        _matrix.compose(_pos, _quat, _scale);
        this.nodeSockets.setMatrixAt(socketCursor++, _matrix);
      }

      if (!relic) {
        if (!visible) continue;
        const kind = node.kind as 'shard' | 'flux' | 'cinder';
        const idx = cursors[kind];
        if (idx >= 64) continue;
        cursors[kind] = idx + 1;
        const layers = this.coreNodeBatches[kind];
        for (const layer of layers) {
          const bobOffset = layer.bob ? Math.sin(this.time * 2.4 + node.id) * 0.055 * s : 0;
          _pos.set(nx, ny + bobOffset, nz);
          _quat.identity();
          _scale.setScalar(s);
          _matrix.compose(_pos, _quat, _scale);
          layer.mesh.setMatrixAt(idx, _matrix);
        }
        continue;
      }

      wanted.add(node.id);
      const mesh = this.nodeMeshes.get(node.id) ?? this.attachNode(node);
      mesh.visible = visible;
      mesh.scale.setScalar(s);
      mesh.rotation.y = this.time * 0.55;
      const beacon = mesh.getObjectByName('beacon') as THREE.Mesh | undefined;
      if (beacon && beacon.material instanceof THREE.MeshBasicMaterial) {
        beacon.material.opacity = 0.24 + 0.16 * Math.sin(this.time * 3.4);
      }
      mesh.traverse((child) => {
        if (typeof child.userData.spin === 'number') {
          child.rotation.y = this.time * child.userData.spin;
        }
        if (child.userData.bob && typeof child.userData.baseY === 'number') {
          child.position.y = child.userData.baseY + Math.sin(this.time * 2.4 + node.id) * 0.055;
        }
      });
    }
    this.nodeSockets.count = socketCursor;
    this.nodeSockets.instanceMatrix.needsUpdate = true;
    for (const kind of ['shard', 'flux', 'cinder'] as const) {
      const c = cursors[kind];
      for (const layer of this.coreNodeBatches[kind]) {
        layer.mesh.count = c;
        if (c > 0 || layer.prevCount > 0) layer.mesh.instanceMatrix.needsUpdate = true;
        layer.prevCount = c;
      }
    }
    for (const [id, obj] of this.nodeMeshes) {
      if (wanted.has(id)) continue;
      this.mapRoot.remove(obj);
      disposeObject(obj);
      this.nodeMeshes.delete(id);
    }
  }

  private pushTetherBeam(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    hex: string,
    thick = 1,
  ): void {
    if (this.tetherBeamCursor >= 48) return;
    _start.set(x0, y0, z0);
    _end.set(x1, y1, z1);
    _dir.subVectors(_end, _start);
    const len = _dir.length();
    if (len < 0.08) return;
    _pos.addVectors(_start, _end).multiplyScalar(0.5);
    _quat.setFromUnitVectors(_up, _dir.multiplyScalar(1 / len));
    const pulse = thick * (0.85 + 0.25 * Math.sin(this.time * 10 + this.tetherBeamCursor));
    _scale.set(pulse, len, pulse);
    _matrix.compose(_pos, _quat, _scale);
    this.tetherBeams.setMatrixAt(this.tetherBeamCursor, _matrix);
    this.tetherBeams.setColorAt(this.tetherBeamCursor, _color.set(hex));
    this.tetherBeamCursor++;
  }

  /** Single-batch extraction beams, welding arcs, and Waystation repair tethers (1 draw call). */
  private syncDioramaBeams(dt: number): void {
    this.tetherBeamCursor = 0;
    this.workSparkT -= dt;
    const emitSpark = this.workSparkT <= 0;
    if (emitSpark) this.workSparkT = 0.38;
    let sparked = false;

    for (const unit of this.sim.units) {
      if (!unit.alive || unit.kind !== 'courier' || !unit.order) continue;
      if (unit.anim !== 'gather' && unit.anim !== 'build') continue;
      if (unit.owner !== 0 && !this.sim.cellVisible(0, unit.x, unit.z)) continue;
      const uy = this.sim.sampleHeight(unit.x, unit.z) + 0.45;
      if (unit.order.type === 'gather') {
        const node = this.sim.nodeById(unit.order.nodeId);
        if (!node || node.amount <= 0) continue;
        const tx = node.cx + 1;
        const tz = node.cz + 1;
        if ((tx - unit.x) * (tx - unit.x) + (tz - unit.z) * (tz - unit.z) > 11.6) continue;
        const hex = RESOURCE_COLOR[node.kind];
        this.pushTetherBeam(unit.x, uy, unit.z, tx, this.sim.sampleHeight(tx, tz) + 0.48, tz, hex, 1.0);
        if (emitSpark && !sparked) {
          sparked = true;
          this.addBurst(tx, tz, 2, hex, 1.3, 0.35);
        }
      } else if (unit.order.type === 'build') {
        const b = this.sim.buildingById(unit.order.buildingId);
        if (!b || !b.alive) continue;
        const st = BUILDING_STATS[b.kind];
        const tx = b.cx + st.w / 2;
        const tz = b.cz + st.h / 2;
        if ((tx - unit.x) * (tx - unit.x) + (tz - unit.z) * (tz - unit.z) > 17.6) continue;
        this.pushTetherBeam(unit.x, uy, unit.z, tx, this.sim.sampleHeight(tx, tz) + 0.65, tz, '#ffe066', 1.1);
        if (emitSpark && !sparked) {
          sparked = true;
          this.addBurst(tx, tz, 2, '#ffe066', 1.4, 0.35);
        }
      } else if (unit.order.type === 'harvestFeature') {
        const f = this.sim.featureById(unit.order.featureId);
        if (!f || !f.active) continue;
        const tx = f.cx + 0.5;
        const tz = f.cz + 0.5;
        if ((tx - unit.x) * (tx - unit.x) + (tz - unit.z) * (tz - unit.z) > 10.2) continue;
        const hex = biomeFeatureStyle(this.sim.map.mapId, f.kind).color;
        this.pushTetherBeam(unit.x, uy, unit.z, tx, this.sim.sampleHeight(tx, tz) + 0.5, tz, hex, 0.95);
      }
    }

    for (const b of this.sim.buildings) {
      if (!b.alive || b.buildLeft > 0) continue;
      const st = BUILDING_STATS[b.kind];
      if (!st.repairRange) continue;
      const wx = b.cx + st.w / 2;
      const wz = b.cz + st.h / 2;
      if (b.owner !== 0 && !this.sim.cellVisible(0, wx, wz)) continue;
      const wy = this.sim.sampleHeight(wx, wz) + 1.05;
      const r2 = st.repairRange * st.repairRange;
      let links = 0;
      for (const u of this.sim.units) {
        if (!u.alive || u.owner !== b.owner || u.hp >= u.hpMax) continue;
        const dx = u.x - wx;
        const dz = u.z - wz;
        if (dx * dx + dz * dz > r2) continue;
        this.pushTetherBeam(wx, wy, wz, u.x, this.sim.sampleHeight(u.x, u.z) + 0.55, u.z, '#7dff9b', 0.9);
        if (++links >= 3) break;
      }
    }

    this.tetherBeams.count = this.tetherBeamCursor;
    if (this.tetherBeamCursor > 0 || this.prevTetherBeamCount > 0) {
      this.tetherBeams.instanceMatrix.needsUpdate = true;
      if (this.tetherBeams.instanceColor) this.tetherBeams.instanceColor.needsUpdate = true;
    }
    this.prevTetherBeamCount = this.tetherBeamCursor;
  }

  private syncFx(dt: number): void {
    let boltCount = 0;
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const bolt = this.bolts[i];
      bolt.life -= dt;
      if (bolt.life <= 0) {
        this.bolts.splice(i, 1);
        continue;
      }
      const u = 1 - bolt.life / Math.max(0.01, bolt.maxLife);
      const x = bolt.x + (bolt.tx - bolt.x) * u;
      const z = bolt.z + (bolt.tz - bolt.z) * u;
      const sy = bolt.sy ?? this.sim.sampleHeight(bolt.x, bolt.z) + 0.45;
      const ty = bolt.ty ?? this.sim.sampleHeight(bolt.tx, bolt.tz) + 0.45;
      const y = sy + (ty - sy) * u;
      _pos.set(x, y, z);
      _dir.set(bolt.tx - bolt.x, ty - sy, bolt.tz - bolt.z);
      if (_dir.lengthSq() < 1e-6) _quat.identity();
      else _quat.setFromUnitVectors(_up, _dir.normalize());
      const blob = bolt.skin === 'varn' && !bolt.colorOverride;
      const reach = bolt.skin === 'aegis' || bolt.kiln === 'lance' ? 1.7 : 1.15;
      const thickness = (blob ? 1.35 : 0.42) * (bolt.thickScale ?? 1);
      _scale.set(
        thickness,
        (blob ? 0.7 : Math.max(0.55, Math.hypot(bolt.tx - bolt.x, ty - sy, bolt.tz - bolt.z) * 0.28)) * reach * (bolt.focused ? 1.2 : 1),
        thickness,
      );
      _matrix.compose(_pos, _quat, _scale);
      this.boltsMesh.setMatrixAt(boltCount, _matrix);
      if (bolt.colorOverride) _color.set(bolt.colorOverride);
      else if (bolt.skin === 'varn') _color.set(bolt.focused ? '#eaff9a' : '#7dff9a');
      else if (bolt.skin === 'aegis') _color.set(bolt.focused ? '#fff1c2' : '#f0c56a');
      else _color.set(bolt.focused ? '#ffe066' : bolt.kiln === 'lance' ? '#9ef5ff' : '#ff5a3c');
      this.boltsMesh.setColorAt(boltCount, _color);
      boltCount++;
    }
    this.boltsMesh.count = boltCount;
    this.boltsMesh.instanceMatrix.needsUpdate = true;
    if (this.boltsMesh.instanceColor) this.boltsMesh.instanceColor.needsUpdate = true;

    let beamCount = 0;
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const beam = this.beams[i];
      beam.life -= dt;
      if (beam.life <= 0) {
        this.beams.splice(i, 1);
        continue;
      }
      const sy = beam.sy ?? this.sim.sampleHeight(beam.x, beam.z) + (beam.secondary ? 0.45 : 0.72);
      const ty = beam.ty ?? this.sim.sampleHeight(beam.tx, beam.tz) + 0.45;
      _start.set(beam.x, sy, beam.z);
      _end.set(beam.tx, ty, beam.tz);
      _dir.subVectors(_end, _start);
      const len = _dir.length();
      if (len < 1e-4) continue;
      _pos.addVectors(_start, _end).multiplyScalar(0.5);
      _quat.setFromUnitVectors(_up, _dir.multiplyScalar(1 / len));
      const fade = beam.life / Math.max(0.01, beam.maxLife);
      const thick = (beam.secondary ? 0.65 : 1.1) * (beam.thickScale ?? 1) * fade;
      _scale.set(thick, len, thick);
      _matrix.compose(_pos, _quat, _scale);
      this.beamsMesh.setMatrixAt(beamCount, _matrix);
      const hex = beam.colorOverride
        ? beam.colorOverride
        : beam.skin === 'varn'
          ? (beam.secondary ? '#c6ff4a' : '#7dff9a')
          : beam.skin === 'aegis'
            ? (beam.secondary ? '#ffe2a8' : '#f0c56a')
            : (beam.secondary ? '#d7fbff' : '#9ef5ff');
      this.beamsMesh.setColorAt(beamCount, _color.set(hex));
      beamCount++;
    }
    this.beamsMesh.count = beamCount;
    this.beamsMesh.instanceMatrix.needsUpdate = true;
    if (this.beamsMesh.instanceColor) this.beamsMesh.instanceColor.needsUpdate = true;

    let waveCount = 0;
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const wave = this.waves[i];
      wave.life -= dt;
      if (wave.life <= 0) {
        this.waves.splice(i, 1);
        continue;
      }
      const u = 1 - wave.life / wave.maxLife;
      const y = this.sim.sampleHeight(wave.x, wave.z) + 0.1;
      const s = wave.radius * (0.45 + 1.95 * u);
      _pos.set(wave.x, y, wave.z);
      _quat.identity();
      _scale.setScalar(s);
      _matrix.compose(_pos, _quat, _scale);
      this.wavesMesh.setMatrixAt(waveCount, _matrix);
      this.wavesMesh.setColorAt(waveCount, _color.set(wave.color));
      waveCount++;
    }
    this.wavesMesh.count = waveCount;
    this.wavesMesh.instanceMatrix.needsUpdate = true;
    if (this.wavesMesh.instanceColor) this.wavesMesh.instanceColor.needsUpdate = true;

    let pingCount = 0;
    for (let i = this.pings.length - 1; i >= 0; i--) {
      const ping = this.pings[i];
      ping.life -= dt;
      if (ping.life <= 0) {
        this.pings.splice(i, 1);
        continue;
      }
      const y = this.sim.sampleHeight(ping.x, ping.z) + 0.08;
      const s = 1 + (0.6 - ping.life);
      _pos.set(ping.x, y, ping.z);
      _quat.identity();
      _scale.setScalar(s);
      _matrix.compose(_pos, _quat, _scale);
      this.pingsMesh.setMatrixAt(pingCount, _matrix);
      pingCount++;
    }
    this.pingsMesh.count = pingCount;
    this.pingsMesh.instanceMatrix.needsUpdate = true;

    let scarCount = 0;
    const freezeScars = this.sim.winner !== null;
    for (let i = this.scars.length - 1; i >= 0; i--) {
      const scar = this.scars[i];
      if (!freezeScars) scar.life -= dt;
      if (scar.life <= 0) {
        this.scars.splice(i, 1);
        continue;
      }
      const fade = Math.min(1, scar.life / 12);
      const y = this.sim.sampleHeight(scar.x, scar.z) + 0.036;
      _pos.set(scar.x, y, scar.z);
      _quat.setFromAxisAngle(_up, scar.rot);
      _scale.setScalar(scar.radius * (0.55 + 0.45 * fade));
      _matrix.compose(_pos, _quat, _scale);
      this.scarsMesh.setMatrixAt(scarCount, _matrix);
      this.scarsMesh.setColorAt(scarCount, _color.set(scar.color));
      scarCount++;
    }
    this.scarsMesh.count = scarCount;
    if (scarCount > 0) {
      this.scarsMesh.instanceMatrix.needsUpdate = true;
      if (this.scarsMesh.instanceColor) this.scarsMesh.instanceColor.needsUpdate = true;
    }

    let shardCount = 0;
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const sh = this.shards[i];
      sh.life -= dt;
      if (sh.life <= 0) {
        this.shards.splice(i, 1);
        continue;
      }
      sh.vy -= 9.5 * dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.z += sh.vz * dt;
      const gy = this.sim.sampleHeight(Math.max(0, Math.min(this.sim.map.w, sh.x)), Math.max(0, Math.min(this.sim.map.h, sh.z))) + 0.06;
      if (sh.y < gy) {
        sh.y = gy;
        sh.vy = Math.abs(sh.vy) * 0.36;
        sh.vx *= 0.68;
        sh.vz *= 0.68;
      }
      sh.rx += sh.spin * dt;
      sh.ry += sh.spin * 0.7 * dt;
      const fade = Math.min(1, sh.life / (sh.maxLife * 0.35));
      _pos.set(sh.x, sh.y, sh.z);
      _euler.set(sh.rx, sh.ry, 0);
      _quat.setFromEuler(_euler);
      _scale.setScalar(sh.scale * Math.max(0.05, fade));
      _matrix.compose(_pos, _quat, _scale);
      this.shardsMesh.setMatrixAt(shardCount, _matrix);
      this.shardsMesh.setColorAt(shardCount, _color.set(sh.color));
      shardCount++;
    }
    this.shardsMesh.count = shardCount;
    if (shardCount > 0) {
      this.shardsMesh.instanceMatrix.needsUpdate = true;
      if (this.shardsMesh.instanceColor) this.shardsMesh.instanceColor.needsUpdate = true;
    }

    let muzzleCount = 0;
    for (let i = this.muzzleFx.length - 1; i >= 0; i--) {
      const m = this.muzzleFx[i];
      m.life -= dt;
      if (m.life <= 0) {
        this.muzzleFx.splice(i, 1);
        continue;
      }
      const u = m.life / m.maxLife;
      _pos.set(m.x, m.y, m.z);
      _quat.setFromAxisAngle(_up, (1 - u) * 3.1);
      _scale.setScalar(m.scale * (0.45 + 1.35 * u));
      _matrix.compose(_pos, _quat, _scale);
      this.muzzles.setMatrixAt(muzzleCount, _matrix);
      this.muzzles.setColorAt(muzzleCount, _color.set(m.color));
      muzzleCount++;
    }
    this.muzzles.count = muzzleCount;
    if (muzzleCount > 0) {
      this.muzzles.instanceMatrix.needsUpdate = true;
      if (this.muzzles.instanceColor) this.muzzles.instanceColor.needsUpdate = true;
    }

    let smokeCount = 0;
    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const p = this.smokePuffs[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.smokePuffs.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const age = 1 - p.life / p.maxLife;
      const size = p.scale * (0.65 + age * 1.45) * (age > 0.7 ? Math.max(0.05, (1 - age) / 0.3) : 1);
      _pos.set(p.x, p.y, p.z);
      _quat.setFromAxisAngle(_up, age * 1.2);
      _scale.setScalar(size);
      _matrix.compose(_pos, _quat, _scale);
      this.smokeMesh.setMatrixAt(smokeCount, _matrix);
      this.smokeMesh.setColorAt(smokeCount, _color.set(p.color));
      smokeCount++;
    }
    this.smokeMesh.count = smokeCount;
    if (smokeCount > 0) {
      this.smokeMesh.instanceMatrix.needsUpdate = true;
      if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
    }

    const focusId = this.sim.focusTargetId(0);
    const focusTarget = focusId !== null ? this.sim.combatantById(focusId) : undefined;
    if (focusTarget && focusTarget.alive) {
      let fx: number;
      let fz: number;
      let fr = 1;
      if ('x' in focusTarget) {
        fx = focusTarget.x;
        fz = focusTarget.z;
      } else {
        const st = BUILDING_STATS[focusTarget.kind];
        fx = focusTarget.cx + st.w / 2;
        fz = focusTarget.cz + st.h / 2;
        fr = Math.max(st.w, st.h) * 0.65;
      }
      if (this.sim.cellVisible(0, fx, fz)) {
        this.focusRing.visible = true;
        this.focusRing.position.set(fx, this.sim.sampleHeight(fx, fz) + 0.11, fz);
        this.focusRing.rotation.y = this.time * 1.4;
        this.focusRing.scale.setScalar(fr * (1 + 0.08 * Math.sin(this.time * 6)));
      } else {
        this.focusRing.visible = false;
      }
    } else {
      this.focusRing.visible = false;
    }

    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life -= dt;
      if (c.life <= 0) {
        c.sprite.visible = false;
        this.callouts.splice(i, 1);
        this.calloutPool.push(c);
        continue;
      }
      const u = 1 - c.life / c.maxLife;
      const pop = u < 0.14 ? 0.72 + (u / 0.14) * 0.28 : 1;
      c.sprite.position.set(c.x, c.baseY + u * 1.45, c.z);
      c.sprite.scale.set(2.8 * pop, 0.7 * pop, 1);
      (c.sprite.material as THREE.SpriteMaterial).opacity = u > 0.65 ? Math.max(0, (1 - u) / 0.35) : 1;
    }
  }

  private syncOrderLines(selected: ReadonlySet<number>): void {
    if (selected.size === 0) {
      this.orderLines.geometry.setDrawRange(0, 0);
      this.waypointPips.count = 0;
      this.rallyFlag.visible = false;
      return;
    }
    let vert = 0;
    let pipCount = 0;
    let flagPlaced = false;
    const pushPip = (x: number, z: number, hex: string, scale = 1) => {
      if (pipCount >= 64) return;
      const y = this.sim.sampleHeight(x, z) + 0.32 + Math.sin(this.time * 4 + pipCount) * 0.06;
      _pos.set(x, y, z);
      _quat.setFromAxisAngle(_up, this.time * 2.2 + pipCount);
      _scale.setScalar(scale);
      _matrix.compose(_pos, _quat, _scale);
      this.waypointPips.setMatrixAt(pipCount, _matrix);
      this.waypointPips.setColorAt(pipCount, _color.set(hex));
      pipCount++;
    };
    const pushSeg = (x0: number, z0: number, x1: number, z1: number, hex: string) => {
      if (vert + 2 > MAX_ORDER_VERTS) return;
      const y0 = this.sim.sampleHeight(x0, z0) + 0.14;
      const y1 = this.sim.sampleHeight(x1, z1) + 0.14;
      const p = vert * 3;
      this.orderPos[p] = x0;
      this.orderPos[p + 1] = y0;
      this.orderPos[p + 2] = z0;
      this.orderPos[p + 3] = x1;
      this.orderPos[p + 4] = y1;
      this.orderPos[p + 5] = z1;
      _color.set(hex);
      this.orderCol[p] = _color.r;
      this.orderCol[p + 1] = _color.g;
      this.orderCol[p + 2] = _color.b;
      this.orderCol[p + 3] = _color.r;
      this.orderCol[p + 4] = _color.g;
      this.orderCol[p + 5] = _color.b;
      vert += 2;
    };

    for (const id of selected) {
      const unit = this.sim.unitById(id);
      if (unit && unit.alive && unit.owner === 0 && unit.order) {
        const order = unit.order;
        if (order.type === 'move') {
          const hex = order.attackMove ? '#ff9d73' : '#8ee08a';
          pushSeg(unit.x, unit.z, order.x, order.z, hex);
          pushPip(order.x, order.z, hex, 0.9);
        } else if (order.type === 'patrol') {
          // Bidirectional patrol loop: unit -> active waypoint (cyan) + full A <-> B loop (gold)
          const tx = order.toB ? order.bx : order.ax;
          const tz = order.toB ? order.bz : order.az;
          pushSeg(unit.x, unit.z, tx, tz, '#7ef0e4');
          pushSeg(order.ax, order.az, order.bx, order.bz, '#ffe066');
          pushPip(order.ax, order.az, '#ffe066', 0.95);
          pushPip(order.bx, order.bz, '#7ef0e4', 0.95);
        } else if (order.type === 'attack') {
          const target = this.sim.combatantById(order.targetId);
          if (target && target.alive) {
            const tx = 'x' in target ? target.x : target.cx + BUILDING_STATS[target.kind].w / 2;
            const tz = 'z' in target ? target.z : target.cz + BUILDING_STATS[target.kind].h / 2;
            pushSeg(unit.x, unit.z, tx, tz, '#ff7373');
          }
        } else if (order.type === 'gather') {
          const node = this.sim.nodeById(order.nodeId);
          if (node && node.amount > 0) pushSeg(unit.x, unit.z, node.cx + 1, node.cz + 1, RESOURCE_COLOR[node.kind]);
        } else if (order.type === 'return') {
          const drop = order.buildingId !== undefined
            ? this.sim.buildingById(order.buildingId)
            : this.sim.buildings.find((b) => b.alive && b.owner === 0 && BUILDING_STATS[b.kind].dropoff);
          if (drop && drop.alive) {
            const st = BUILDING_STATS[drop.kind];
            pushSeg(unit.x, unit.z, drop.cx + st.w / 2, drop.cz + st.h / 2, '#ffe066');
          }
        } else if (order.type === 'build') {
          const b = this.sim.buildingById(order.buildingId);
          if (b && b.alive) {
            const st = BUILDING_STATS[b.kind];
            pushSeg(unit.x, unit.z, b.cx + st.w / 2, b.cz + st.h / 2, '#f0c27a');
          }
        } else if (order.type === 'harvestFeature' || order.type === 'attackFeature') {
          const f = this.sim.featureById(order.featureId);
          if (f && f.active) {
            pushSeg(unit.x, unit.z, f.cx + 0.5, f.cz + 0.5, order.type === 'harvestFeature' ? '#7dff9b' : '#ff7373');
          }
        }
        continue;
      }
      const b = this.sim.buildingById(id);
      if (b && b.alive && b.owner === 0 && (b.kind === 'foundry' || b.kind === 'armory')) {
        const st = BUILDING_STATS[b.kind];
        pushSeg(b.cx + st.w / 2, b.cz + st.h / 2, b.rallyX, b.rallyZ, b.rallyNodeId ? '#7ef0e4' : '#f0c27a');
        if (!flagPlaced) {
          flagPlaced = true;
          const fy = this.sim.sampleHeight(b.rallyX, b.rallyZ);
          this.rallyFlag.visible = true;
          this.rallyFlag.position.set(b.rallyX, fy, b.rallyZ);
          this.rallyFlag.rotation.y = Math.sin(this.time * 3.5) * 0.22;
          const pen = this.rallyFlag.getObjectByName('pennant') as THREE.Mesh | undefined;
          if (pen && pen.material instanceof THREE.MeshBasicMaterial) {
            pen.material.color.set(b.rallyNodeId ? '#7ef0e4' : '#f0c27a');
          }
        } else {
          pushPip(b.rallyX, b.rallyZ, b.rallyNodeId ? '#7ef0e4' : '#f0c27a', 1.0);
        }
      }
    }
    if (!flagPlaced) this.rallyFlag.visible = false;
    this.waypointPips.count = pipCount;
    if (pipCount > 0) {
      this.waypointPips.instanceMatrix.needsUpdate = true;
      if (this.waypointPips.instanceColor) this.waypointPips.instanceColor.needsUpdate = true;
    }

    const posAttr = this.orderLines.geometry.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.orderLines.geometry.getAttribute('color') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    this.orderLines.geometry.setDrawRange(0, vert);
  }

  private paintBoost(group: THREE.Group, magnitude: number, kind: string): void {
    let glow = group.userData.boostGlow as THREE.Mesh | undefined;
    if (magnitude <= 0) {
      if (glow) glow.visible = false;
      return;
    }
    if (!glow) {
      const color = kind === 'armory' ? '#c9c2ff' : kind === 'waystation' ? '#7ef0e4' : '#e39b3a';
      const glowR = kind === 'waystation' ? 1.15 : 1.7;
      glow = new THREE.Mesh(
        new THREE.TorusGeometry(
          glowR,
          0.07,
          Math.min(32, Math.round(8 * this.curveSmoothness)),
          Math.min(256, Math.round(28 * this.curveSmoothness)),
        ),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 1.6,
          roughness: 0.25,
          metalness: 0.2,
          transparent: true,
          opacity: 0.9,
        }),
      );
      glow.userData.radius = glowR;
      glow.name = 'boost-glow';
      glow.rotation.x = Math.PI / 2;
      glow.position.y = 0.12;
      group.add(glow);
      group.userData.boostGlow = glow;
    }
    glow.visible = true;
    glow.scale.setScalar(1 + Math.sin(this.time * 4) * 0.07);
  }

  private paintForge(group: THREE.Group, active: boolean, kind: string, kilnFire: 'lance' | 'plate' | null = null): void {
    if (kind !== 'foundry' && kind !== 'armory') return;
    let forge = group.userData.forgeGlow as THREE.Group | undefined;
    if (!active) {
      if (forge) forge.visible = false;
      return;
    }
    const color =
      kind === 'armory'
        ? kilnFire === 'lance'
          ? '#7ef0e4'
          : kilnFire === 'plate'
            ? '#b48cff'
            : '#ff9d5c'
        : '#7ef0e4';
    if (!forge) {
      forge = new THREE.Group();
      forge.name = 'forge-glow';
      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.22, 0),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.88, depthWrite: false }),
      );
      orb.name = 'orb';
      orb.position.y = 2.05;
      const halo = new THREE.Mesh(
        new THREE.RingGeometry(0.28, 0.42, 14),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false }),
      );
      halo.name = 'halo';
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 1.9;
      forge.add(orb, halo);
      group.add(forge);
      group.userData.forgeGlow = forge;
    }
    forge.visible = true;
    const orb = forge.getObjectByName('orb') as THREE.Mesh | undefined;
    const halo = forge.getObjectByName('halo') as THREE.Mesh | undefined;
    if (orb) {
      (orb.material as THREE.MeshBasicMaterial).color.set(color);
      orb.position.y = 2.0 + ((this.time * 0.9) % 0.75);
      orb.rotation.y = this.time * 2.8;
      orb.scale.setScalar(0.85 + 0.25 * Math.sin(this.time * 7));
    }
    if (halo) (halo.material as THREE.MeshBasicMaterial).color.set(color);
  }

  /** Exact 1:1 miniature replicas of each building's 2 real VR/iPhone drills. */
  private paintMiniDrill(group: THREE.Group, active: boolean, boosted: boolean, kind: string, boostScene = ''): void {
    if (kind !== 'foundry' && kind !== 'armory' && kind !== 'waystation' && kind !== 'spire') return;
    let rig = group.userData.miniDrill as THREE.Group | undefined;
    if (!active) {
      if (rig) rig.visible = false;
      return;
    }
    if (!rig) {
      rig = new THREE.Group();
      rig.name = 'mini-drill-diorama';
      rig.raycast = () => {};
      const brassMat = new THREE.MeshStandardMaterial({ color: '#d4aa5a', roughness: 0.3, metalness: 0.78 });
      const ironMat = new THREE.MeshStandardMaterial({ color: '#39414a', roughness: 0.48, metalness: 0.72 });
      const subA = new THREE.Group();
      subA.name = 'sub-a';
      const subB = new THREE.Group();
      subB.name = 'sub-b';

      if (kind === 'foundry') {
        // Sub A: Shape billets (foundry-cylinder) — spinning mold + orange gather stretching cyan onto rack
        const mold = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.032, 6, 14), brassMat);
        mold.name = 'mold';
        mold.rotation.x = Math.PI / 2;
        mold.position.set(-0.34, 1.48, 0.22);
        const gather = new THREE.Mesh(
          new THREE.SphereGeometry(0.085, 8, 8),
          new THREE.MeshBasicMaterial({ color: '#ff8c28' }),
        );
        gather.name = 'gather';
        gather.position.set(-0.34, 1.54, 0.22);
        const rack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.16), brassMat);
        rack.position.set(0.36, 1.44, 0.22);
        subA.add(mold, gather, rack);

        // Sub B: Cast & quench (foundry-quench) — cyan trough + hot ingot dipping then lifting to rail
        const trough = new THREE.Mesh(
          new THREE.BoxGeometry(0.34, 0.09, 0.22),
          new THREE.MeshBasicMaterial({ color: '#3ad8f0', transparent: true, opacity: 0.65 }),
        );
        trough.position.set(0, 1.42, 0.22);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.035, 0.06), brassMat);
        rail.position.set(0.34, 1.72, 0.22);
        const ingot = new THREE.Mesh(
          new THREE.BoxGeometry(0.16, 0.06, 0.08),
          new THREE.MeshBasicMaterial({ color: '#ff8c28' }),
        );
        ingot.name = 'ingot';
        const steam = new THREE.Mesh(
          new THREE.TorusGeometry(0.08, 0.016, 5, 12),
          new THREE.MeshBasicMaterial({ color: '#c8ffff', transparent: true, opacity: 0.6, depthWrite: false }),
        );
        steam.name = 'quench-steam';
        steam.rotation.x = Math.PI / 2;
        steam.position.set(0, 1.49, 0.22);
        subB.add(trough, rail, ingot, steam);
      } else if (kind === 'armory') {
        // Sub A: Assemble rifle (armory-assemble) — jig + shaft, collar, tip snapping together & lifting off
        const jig = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.04, 0.14), ironMat);
        jig.position.set(0, 0.96, 0.36);
        const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.055, 0.055), brassMat);
        shaft.name = 'part-shaft';
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.09, 8), new THREE.MeshBasicMaterial({ color: '#7ef0e4' }));
        collar.rotation.z = Math.PI / 2;
        collar.name = 'part-collar';
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.15, 6), new THREE.MeshBasicMaterial({ color: '#64f8ff' }));
        tip.rotation.z = -Math.PI / 2;
        tip.name = 'part-tip';
        subA.add(jig, shaft, collar, tip);

        // Sub B: Forge plates (armory-hammer) — horned anvil + LEFT/RIGHT glowing plates + swinging hammer
        const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.10, 0.22), ironMat);
        anvil.position.set(0, 0.94, 0.36);
        const plateL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.055, 0.16), new THREE.MeshBasicMaterial({ color: '#ff8c30' }));
        plateL.name = 'plate-l';
        plateL.position.set(-0.15, 1.01, 0.36);
        const plateR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.055, 0.16), new THREE.MeshBasicMaterial({ color: '#ff8c30' }));
        plateR.name = 'plate-r';
        plateR.position.set(0.15, 1.01, 0.36);
        const hammer = new THREE.Group();
        hammer.name = 'hammer-arm';
        hammer.position.set(0, 1.24, 0.36);
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.04), brassMat);
        handle.position.y = -0.10;
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.11), ironMat);
        head.position.y = -0.22;
        hammer.add(handle, head);
        subB.add(anvil, plateL, plateR, hammer);
      } else if (kind === 'waystation') {
        // Sub A: Sort cargo (waystation-sort) — center roller + LEFT cyan Crystal bin & RIGHT magenta Fuel bin
        const roller = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.18), ironMat);
        roller.position.set(0, 0.94, 0.34);
        const binL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.18), new THREE.MeshBasicMaterial({ color: '#7ef0e4', transparent: true, opacity: 0.72 }));
        binL.position.set(-0.34, 0.96, 0.34);
        const binR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.18), new THREE.MeshBasicMaterial({ color: '#ff7ad9', transparent: true, opacity: 0.72 }));
        binR.position.set(0.34, 0.96, 0.34);
        const crate = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.10, 0.12), new THREE.MeshBasicMaterial({ color: '#7ef0e4' }));
        crate.name = 'sort-crate';
        crate.position.set(0, 1.01, 0.34);
        subA.add(roller, binL, binR, crate);

        // Sub B: Prime manifold (waystation-valve) — hinged lever + rising pink glass flux column
        const housing = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 0.12), ironMat);
        housing.position.set(0.14, 1.04, 0.34);
        const lever = new THREE.Group();
        lever.name = 'pump-lever';
        lever.position.set(0.14, 1.08, 0.40);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.22), brassMat);
        arm.position.set(0, 0, 0.11);
        const knob = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.04), new THREE.MeshBasicMaterial({ color: '#ff7ad9' }));
        knob.position.set(0, 0, 0.22);
        lever.add(arm, knob);
        const shell = new THREE.Mesh(
          new THREE.CylinderGeometry(0.068, 0.068, 0.34, 10),
          new THREE.MeshBasicMaterial({ color: '#e6c8e0', transparent: true, opacity: 0.26, depthWrite: false }),
        );
        shell.position.set(-0.16, 1.11, 0.34);
        const liquid = new THREE.Mesh(
          new THREE.CylinderGeometry(0.052, 0.052, 0.30, 10),
          new THREE.MeshBasicMaterial({ color: '#ff7ad9' }),
        );
        liquid.name = 'flux-liquid';
        liquid.position.set(-0.16, 1.04, 0.34);
        subB.add(housing, lever, shell, liquid);
      } else {
        // 'spire' Sub A: Focus lenses (spire-align) — 3 mirror mounts on curved arc firing into crystal
        const crystalTarget = new THREE.Vector3(0, 1.82, 0);
        for (let i = 0; i < 3; i++) {
          const x = (i - 1) * 0.34;
          const z = 0.42 - Math.abs(i - 1) * 0.12;
          const p = new THREE.Vector3(x, 1.30, z);
          const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.04, 8), ironMat);
          mount.position.copy(p);
          const lens = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), new THREE.MeshBasicMaterial({ color: '#64f8ff' }));
          lens.name = `lens-${i}`;
          lens.position.set(x, 1.38, z);
          const start = new THREE.Vector3(x, 1.38, z);
          const dir = new THREE.Vector3().subVectors(crystalTarget, start);
          const len = dir.length();
          const beam = new THREE.Mesh(
            new THREE.CylinderGeometry(0.016, 0.016, len, 6),
            new THREE.MeshBasicMaterial({ color: '#64f8ff', transparent: true, opacity: 0.85, depthWrite: false }),
          );
          beam.name = `align-beam-${i}`;
          beam.position.copy(start).addScaledVector(dir, 0.5);
          beam.quaternion.setFromUnitVectors(_up, dir.normalize());
          subA.add(mount, lens, beam);
        }

        // 'spire' Sub B: Load condensers (spire-charge) — 3 curved conduit cradles lighting bars to core
        const barTarget = new THREE.Vector3(0, 1.30, 0);
        for (let i = 0; i < 3; i++) {
          const x = (i - 1) * 0.34;
          const z = 0.42 - Math.abs(i - 1) * 0.12;
          const p = new THREE.Vector3(x, 1.28, z);
          const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.13, 8), new THREE.MeshBasicMaterial({ color: '#ffe066' }));
          cell.name = `cell-${i}`;
          cell.position.set(x, 1.34, z);
          const dir = new THREE.Vector3().subVectors(barTarget, p);
          const len = dir.length();
          const bar = new THREE.Mesh(
            new THREE.CylinderGeometry(0.018, 0.018, len, 6),
            new THREE.MeshBasicMaterial({ color: '#264454' }),
          );
          bar.name = `conduit-${i}`;
          bar.position.copy(p).addScaledVector(dir, 0.5);
          bar.quaternion.setFromUnitVectors(_up, dir.normalize());
          subB.add(cell, bar);
        }
      }

      rig.add(subA, subB);
      rig.traverse((o) => { o.raycast = () => {}; });
      group.add(rig);
      group.userData.miniDrill = rig;
    }

    rig.visible = true;
    const subA = rig.getObjectByName('sub-a');
    const subB = rig.getObjectByName('sub-b');
    const scenesA: Record<string, string> = {
      foundry: 'foundry-cylinder',
      armory: 'armory-assemble',
      waystation: 'waystation-sort',
      spire: 'spire-align',
    };
    const scenesB: Record<string, string> = {
      foundry: 'foundry-quench',
      armory: 'armory-hammer',
      waystation: 'waystation-valve',
      spire: 'spire-charge',
    };
    const showA =
      boosted && boostScene === scenesA[kind]
        ? true
        : boosted && boostScene === scenesB[kind]
          ? false
          : Math.floor(this.time / 9) % 2 === 0;
    if (subA) subA.visible = showA;
    if (subB) subB.visible = !showA;

    const spd = boosted ? 1.75 : 1.0;
    const t = this.time * spd;
    if (kind === 'foundry') {
      if (showA && subA) {
        const mold = subA.getObjectByName('mold');
        const gather = subA.getObjectByName('gather') as THREE.Mesh | undefined;
        if (mold) mold.rotation.z = t * 2.4;
        if (gather) {
          const u = (t * 0.36) % 1;
          const stretch = u < 0.5 ? u / 0.5 : 1;
          const carry = u < 0.55 ? 0 : Math.min(1, (u - 0.55) / 0.35);
          gather.position.x = -0.34 + carry * 0.70;
          gather.position.y = 1.54 + Math.sin(carry * Math.PI) * 0.22;
          gather.scale.set(1 - stretch * 0.16, 0.72 + stretch * 1.05, 1 - stretch * 0.16);
          (gather.material as THREE.MeshBasicMaterial).color.set(stretch > 0.6 ? '#64f8ff' : '#ff8c28');
        }
      } else if (subB) {
        const ingot = subB.getObjectByName('ingot') as THREE.Mesh | undefined;
        const steam = subB.getObjectByName('quench-steam') as THREE.Mesh | undefined;
        const u = (t * 0.36) % 1;
        if (ingot) {
          if (u < 0.48) {
            const dip = Math.sin(Math.min(1, u / 0.48) * Math.PI);
            ingot.position.set(0, 1.58 - dip * 0.16, 0.22);
          } else {
            const lift = Math.min(1, (u - 0.48) / 0.38);
            ingot.position.set(lift * 0.34, 1.48 + lift * 0.30, 0.22);
          }
          (ingot.material as THREE.MeshBasicMaterial).color.set(u > 0.32 ? '#64f8ff' : '#ff8c28');
        }
        if (steam) {
          const sf = (t * 1.2) % 1;
          steam.visible = u > 0.15 && u < 0.55;
          steam.position.y = 1.46 + sf * 0.24;
          steam.scale.setScalar(0.75 + sf * 0.9);
          (steam.material as THREE.MeshBasicMaterial).opacity = (1 - sf) * 0.65;
        }
      }
    } else if (kind === 'armory') {
      if (showA && subA) {
        const u = (t * 0.34) % 1;
        const lift = u > 0.78 ? (u - 0.78) / 0.22 : 0;
        const placePart = (name: string, start: number, fx: number, tx: number) => {
          const obj = subA.getObjectByName(name);
          if (!obj) return;
          const p = Math.max(0, Math.min(1, (u - start) / 0.22));
          obj.position.set(fx + (tx - fx) * p, 1.02 + Math.sin(p * Math.PI) * 0.14 + lift * 0.42, 0.36);
        };
        placePart('part-shaft', 0.0, -0.46, -0.14);
        placePart('part-collar', 0.24, -0.02, 0.03);
        placePart('part-tip', 0.48, 0.44, 0.16);
      } else if (subB) {
        const hammer = subB.getObjectByName('hammer-arm');
        const plateL = subB.getObjectByName('plate-l') as THREE.Mesh | undefined;
        const plateR = subB.getObjectByName('plate-r') as THREE.Mesh | undefined;
        const beat = Math.sin(t * 4.4);
        const sideRight = Math.sin(t * 2.2) >= 0;
        if (hammer) {
          hammer.position.x = sideRight ? 0.15 : -0.15;
          hammer.rotation.x = -0.35 + Math.max(0, beat) * 0.68;
        }
        const hit = beat > 0.82;
        if (plateL) {
          plateL.scale.y = hit && !sideRight ? 0.6 : 1;
          (plateL.material as THREE.MeshBasicMaterial).color.set(hit && !sideRight ? '#fff6c2' : '#ff8c30');
        }
        if (plateR) {
          plateR.scale.y = hit && sideRight ? 0.6 : 1;
          (plateR.material as THREE.MeshBasicMaterial).color.set(hit && sideRight ? '#fff6c2' : '#ff8c30');
        }
      }
    } else if (kind === 'waystation') {
      if (showA && subA) {
        const crate = subA.getObjectByName('sort-crate') as THREE.Mesh | undefined;
        if (crate) {
          const cycle = (t * 0.55) % 2;
          const goRight = cycle >= 1;
          const u = cycle % 1;
          crate.position.set((goRight ? 1 : -1) * u * 0.34, 1.01 + Math.sin(u * Math.PI) * 0.10, 0.34);
          (crate.material as THREE.MeshBasicMaterial).color.set(goRight ? '#ff7ad9' : '#7ef0e4');
        }
      } else if (subB) {
        const lever = subB.getObjectByName('pump-lever');
        const liquid = subB.getObjectByName('flux-liquid');
        const s = Math.sin(t * 3.8);
        if (lever) lever.rotation.x = s * 0.52;
        if (liquid) {
          const lvl = 0.25 + (s * 0.5 + 0.5) * 0.72;
          liquid.scale.y = lvl;
          liquid.position.y = 0.94 + lvl * 0.15;
        }
      }
    } else {
      if (showA && subA) {
        const step = (t * 0.55) % 4;
        for (let i = 0; i < 3; i++) {
          const lens = subA.getObjectByName(`lens-${i}`);
          const beam = subA.getObjectByName(`align-beam-${i}`) as THREE.Mesh | undefined;
          const lit = step >= i + 0.3;
          if (lens) lens.visible = lit;
          if (beam) {
            beam.visible = lit;
            (beam.material as THREE.MeshBasicMaterial).opacity = step > 3.1 ? 0.98 : 0.72;
          }
        }
      } else if (subB) {
        const step = (t * 0.55) % 4;
        for (let i = 0; i < 3; i++) {
          const cell = subB.getObjectByName(`cell-${i}`);
          const bar = subB.getObjectByName(`conduit-${i}`) as THREE.Mesh | undefined;
          const lit = step >= i + 0.3;
          if (cell) cell.visible = lit;
          if (bar) {
            (bar.material as THREE.MeshBasicMaterial).color.set(lit ? '#7ef0e4' : '#264454');
          }
        }
      }
    }
  }

  private buildObelisk(): void {
    const group = new THREE.Group();
    group.name = 'fusion-core';
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#2b303c', roughness: 0.65, metalness: 0.35 });
    const socketMat = new THREE.MeshStandardMaterial({ color: '#46586e', roughness: 0.82, metalness: 0.16, flatShading: true });
    attachMicroDetail(socketMat, 'rock');
    this.obeliskSocketMat = socketMat;
    const socket = new THREE.Mesh(new THREE.CylinderGeometry(1.24, 1.76, 0.22, 10), socketMat);
    socket.position.y = 0.05;
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.88, 0.26, 6), stoneMat);
    plinth.position.y = 0.13;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, 1.35, 6), stoneMat);
    spire.position.y = 0.92;
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      new THREE.MeshStandardMaterial({ color: '#ffe8a3', emissive: '#ffe066', emissiveIntensity: 0.9, roughness: 0.2, metalness: 0.3 }),
    );
    crystal.position.y = 2.05;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.34, 4.5, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: '#ffe8a3', transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
    );
    beam.position.y = 2.5;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(4.25, 4.48, 36),
      new THREE.MeshBasicMaterial({ color: '#ffe8a3', transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.46, 0.035, 6, 18),
      new THREE.MeshBasicMaterial({ color: '#f0c56a', transparent: true, opacity: 0.8 }),
    );
    halo.rotation.x = Math.PI / 2.6;
    halo.position.y = 1.7;
    group.add(socket, plinth, spire, crystal, beam, ring, halo);
    this.mapRoot.add(group);
    this.obeliskGroup = group;
    this.obeliskBeam = beam;
    this.obeliskCrystal = crystal;
    this.obeliskRing = ring;
    this.obeliskHalo = halo;
  }

  private syncObelisk(): void {
    if (!this.obeliskGroup || !this.obeliskBeam || !this.obeliskCrystal || !this.obeliskRing) return;
    const ob = this.sim.obelisk;
    const y = this.sim.sampleHeight(ob.x, ob.z);
    this.obeliskGroup.position.set(ob.x, y, ob.z);
    this.obeliskCrystal.rotation.y = this.time * 1.35;
    this.obeliskCrystal.position.y = 2.05 + Math.sin(this.time * 2.4) * 0.14;

    const hex = ob.contested
      ? (Math.sin(this.time * 10) > 0 ? '#ff7a6b' : '#ffffff')
      : ob.owner === 0
        ? this.liveries[0].color
        : ob.owner === 1
          ? this.liveries[1].color
          : ob.charge > 10
            ? this.liveries[0].bolt
            : ob.charge < -10
              ? this.liveries[1].bolt
              : '#ffe8a3';
    const chargeFrac = Math.min(1, Math.abs(ob.charge) / 100);
    const beamMat = this.obeliskBeam.material as THREE.MeshBasicMaterial;
    beamMat.color.set(hex);
    beamMat.opacity = ob.owner !== null ? 0.34 + 0.12 * Math.sin(this.time * 3.2) : 0.14 + chargeFrac * 0.2;
    const beamScale = 0.45 + chargeFrac * 0.95;
    this.obeliskBeam.scale.set(1, beamScale, 1);
    this.obeliskBeam.position.y = 2.25 * beamScale + 0.4;

    const cryMat = this.obeliskCrystal.material as THREE.MeshStandardMaterial;
    cryMat.color.set(hex);
    cryMat.emissive.set(hex);
    const ringMat = this.obeliskRing.material as THREE.MeshBasicMaterial;
    ringMat.color.set(hex);
    ringMat.opacity = ob.contested ? 0.65 : ob.owner !== null ? 0.48 : 0.28 + chargeFrac * 0.2;
  }

  /** Glowing directional rim-compass ticks along the mesa edge pointing to relics, contested Obelisk, and contacts. */
  private syncCompass(): void {
    let idx = 0;
    const pushEdge = (tx: number, tz: number, hex: string, scale = 1) => {
      if (idx >= 16) return;
      const w = this.sim.map.w;
      const h = this.sim.map.h;
      const dLeft = tx;
      const dRight = w - tx;
      const dTop = tz;
      const dBot = h - tz;
      const minD = Math.min(dLeft, dRight, dTop, dBot);
      let ex = Math.max(1.2, Math.min(w - 1.2, tx));
      let ez = Math.max(1.2, Math.min(h - 1.2, tz));
      let yaw = 0;
      if (minD === dLeft) {
        ex = 0.25;
        yaw = Math.PI / 2;
      } else if (minD === dRight) {
        ex = w - 0.25;
        yaw = Math.PI / 2;
      } else if (minD === dTop) {
        ez = 0.25;
      } else {
        ez = h - 0.25;
      }
      const pulse = 1 + 0.2 * Math.sin(this.time * 6 + idx);
      _pos.set(ex, 0.34, ez);
      _quat.setFromAxisAngle(_up, yaw);
      _scale.set(scale * pulse, 1, scale);
      _matrix.compose(_pos, _quat, _scale);
      this.compassTicks.setMatrixAt(idx, _matrix);
      this.compassTicks.setColorAt(idx, _color.set(hex));
      idx++;
    };
    for (const node of this.sim.nodes) {
      if (node.amount > 0 && isRelicKind(node.kind)) {
        pushEdge(node.cx + 1, node.cz + 1, RESOURCE_COLOR[node.kind], 1.15);
      }
    }
    if (this.sim.obelisk.contested) {
      pushEdge(this.sim.obelisk.x, this.sim.obelisk.z, '#ff7a6b', 1.35);
    }
    for (const flare of this.flares) {
      pushEdge(flare.x, flare.z, '#ff5a3c', 1.3);
    }
    this.compassTicks.count = idx;
    if (idx > 0) {
      this.compassTicks.instanceMatrix.needsUpdate = true;
      if (this.compassTicks.instanceColor) this.compassTicks.instanceColor.needsUpdate = true;
    }
  }

  private makeBatch(kind: UnitKind): UnitBatch {
    const asset = this.assets.get(kind);
    const geo = asset?.geometry ?? new THREE.BoxGeometry(0.4, 0.4, 0.4);
    if (!geo.getAttribute('teamMask')) {
      const n = geo.getAttribute('position').count;
      geo.setAttribute('teamMask', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
      geo.setAttribute('partId', new THREE.BufferAttribute(new Float32Array(n), 1));
    }
    const anim = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    const team = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    const hull = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    anim.setUsage(THREE.DynamicDrawUsage);
    team.setUsage(THREE.DynamicDrawUsage);
    hull.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aAnim', anim);
    geo.setAttribute('aTeam', team);
    geo.setAttribute('aHull', hull);
    const mesh = new THREE.InstancedMesh(geo, createUnitMaterial(), MAX);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mapRoot.add(mesh);
    let hullMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] | null = null;
    let forgeRivalMats: Map<THREE.Material, THREE.Material> | null = null;
    let forgeOrigMats: Map<THREE.Material, THREE.Material> | null = null;
    if (asset?.isForgeUnit && asset.skinnedTemplate) {
      forgeRivalMats = new Map();
      forgeOrigMats = new Map();
      asset.skinnedTemplate.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (!m.isMesh) return;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (!mat.userData?.forgePrimaryArmor || forgeRivalMats!.has(mat)) continue;
          const rivalClone = mat.clone();
          rivalClone.userData = { ...mat.userData, shared: true };
          tintForgeRivalMaterial(mat, rivalClone, HULL[1], TEAM[1]);
          forgeRivalMats!.set(mat, rivalClone);
          forgeOrigMats!.set(rivalClone, mat);
        }
      });
    } else if (asset?.skinnedTemplate) {
      let baseHull: THREE.MeshStandardMaterial | null = null;
      asset.skinnedTemplate.traverse((obj) => {
        if (baseHull) return;
        const m = obj as THREE.Mesh;
        if (!m.isMesh) return;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        const found = mats.find((mat) => mat.name === 'hull' && mat instanceof THREE.MeshStandardMaterial);
        if (found) baseHull = found as THREE.MeshStandardMaterial;
      });
      if (baseHull) {
        const lumenMat = (baseHull as THREE.MeshStandardMaterial).clone();
        lumenMat.name = 'hull';
        lumenMat.color.copy(HULL[0]);
        lumenMat.roughness = 0.34;
        lumenMat.metalness = 0.44;
        lumenMat.userData.shared = true;
        const umbraMat = (baseHull as THREE.MeshStandardMaterial).clone();
        umbraMat.name = 'hull';
        umbraMat.color.copy(HULL[1]);
        umbraMat.roughness = 0.48;
        umbraMat.metalness = 0.78;
        umbraMat.userData.shared = true;
        hullMats = [lumenMat, umbraMat];
      }
    }
    return {
      kind,
      mesh,
      anim,
      team,
      hull,
      hullMats,
      forgeRivalMats,
      forgeOrigMats,
      skinnedById: new Map(),
      skinnedPool: [],
      asset: asset ?? {
        id: kind,
        source: 'procedural',
        sidecar: {
          id: kind,
          footprint: [1, 1],
          boundingRadius: 0.4,
          attachments: { muzzle: [0, 0.4, 0.3], carry: [0.2, 0.4, 0], selection_ring: [0, 0.02, 0] },
          lods: [],
          animations: [],
        },
        geometry: geo,
        skinnedTemplate: null,
        clips: [],
        structure: () => new THREE.Group(),
      },
    };
  }

  private makeInstances(geo: THREE.BufferGeometry, mat: THREE.Material, max: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, max);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mapRoot.add(mesh);
    return mesh;
  }

  private orientFlat(mesh: THREE.InstancedMesh): void {
    mesh.geometry.rotateX(-Math.PI / 2);
  }

  private buildCommandChamber(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'command-chamber';
    const stone = new THREE.MeshStandardMaterial({ color: '#495466', roughness: 0.85, metalness: 0.12 });
    const brass = new THREE.MeshStandardMaterial({ color: '#cfa156', roughness: 0.34, metalness: 0.72 });
    const glassMat = new THREE.MeshBasicMaterial({
      color: '#4b7499',
      transparent: true,
      opacity: 0.16,
      side: THREE.FrontSide,
      depthWrite: false,
    });
    this.chamberGlassMat = glassMat;

    // Real-scale octagonal chamber floor + dual brass compass rings around the tabletop pedestal
    const floor = new THREE.Mesh(new THREE.CircleGeometry(5.2, 8), stone);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.0;
    group.add(floor);
    const compassRing = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.66, 24), brass);
    compassRing.rotation.x = -Math.PI / 2;
    compassRing.position.set(0, 0.008, -0.45);
    group.add(compassRing);
    const outerCompass = new THREE.Mesh(new THREE.RingGeometry(2.8, 2.88, 32), brass);
    outerCompass.rotation.x = -Math.PI / 2;
    outerCompass.position.set(0, 0.008, -0.45);
    group.add(outerCompass);

    // 8 architectural arched basalt ribs + twilight stained-glass bays + deck-trim accent strips + diagonal braces
    const trimMat = new THREE.MeshBasicMaterial({ color: '#6fe6dc', transparent: true, opacity: 0.42 });
    this.chamberTrimMat = trimMat;
    const ribs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 3.6, 0.28), stone, 8);
    const caps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.1, 0.36), brass, 8);
    const trims = new THREE.InstancedMesh(new THREE.BoxGeometry(0.04, 2.2, 0.04), trimMat, 8);
    const braces = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 1.65, 0.14), stone, 8);
    const panes = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.4, 2.7), glassMat, 8);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const qTilt = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    const rightAxis = new THREE.Vector3(1, 0, 0);
    const r = 4.6;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const x = Math.sin(a) * r;
      const z = -Math.cos(a) * r - 0.45;
      q.setFromAxisAngle(up, -a);
      m.compose(p.set(x, 1.8, z), q, s);
      ribs.setMatrixAt(i, m);
      m.compose(p.set(x, 2.55, z), q, s);
      caps.setMatrixAt(i, m);
      m.compose(p.set(Math.sin(a) * (r - 0.14), 1.35, -Math.cos(a) * (r - 0.14) - 0.45), q, s);
      trims.setMatrixAt(i, m);
      qTilt.setFromAxisAngle(rightAxis, -0.78);
      q.setFromAxisAngle(up, -a).multiply(qTilt);
      m.compose(p.set(Math.sin(a) * 3.72, 3.05, -Math.cos(a) * 3.72 - 0.45), q, s);
      braces.setMatrixAt(i, m);

      const pa = a + Math.PI / 8;
      q.setFromAxisAngle(up, -pa);
      m.compose(p.set(Math.sin(pa) * (r + 0.05), 1.9, -Math.cos(pa) * (r + 0.05) - 0.45), q, s);
      panes.setMatrixAt(i, m);
    }
    ribs.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
    trims.instanceMatrix.needsUpdate = true;
    braces.instanceMatrix.needsUpdate = true;
    panes.instanceMatrix.needsUpdate = true;
    group.add(ribs, caps, trims, braces, panes);

    // Overhead brass oculus ring framing sky light softly
    const oculus = new THREE.Mesh(new THREE.TorusGeometry(2.9, 0.06, 8, 24), brass);
    oculus.rotation.x = Math.PI / 2;
    oculus.position.set(0, 3.55, -0.45);
    group.add(oculus);

    group.traverse((obj) => {
      obj.raycast = () => {};
    });
    return group;
  }

  private dressTable(mapW: number, mapH: number): void {
    while (this.tableDressGroup.children.length > 0) {
      const child = this.tableDressGroup.children.pop()!;
      disposeObject(child, true);
    }
    this.dressedW = mapW;
    this.dressedH = mapH;
    const ceramic = new THREE.MeshStandardMaterial({ color: '#2a2723', roughness: 0.78, metalness: 0.08 });
    const lip = new THREE.MeshStandardMaterial({ color: '#d9c7a4', roughness: 0.42, metalness: 0.18 });
    this.plinthMat = ceramic;
    this.lipMat = lip;
    // Recessed orbital containment cradle below the fractured cliff skirt (keeps Lean-Under & Trench Zoom organic)
    const rimSideW = new THREE.BoxGeometry(mapW + 2.2, 0.52, 0.52);
    const rimSideD = new THREE.BoxGeometry(0.52, 0.52, mapH + 2.2);
    const rimEdge = mapW / 2 + 0.92;
    const rimEdgeZ = mapH / 2 + 0.92;
    for (const z of [-rimEdgeZ, rimEdgeZ]) {
      const s = new THREE.Mesh(rimSideW, ceramic);
      s.position.set(0, -0.92, z);
      this.tableDressGroup.add(s);
    }
    for (const x of [-rimEdge, rimEdge]) {
      const s = new THREE.Mesh(rimSideD, ceramic);
      s.position.set(x, -0.92, 0);
      this.tableDressGroup.add(s);
    }
    const strutGeo = new THREE.BoxGeometry(0.65, 2.95, 0.65);
    for (const [sx, sz] of [
      [-rimEdge, -rimEdgeZ],
      [rimEdge, -rimEdgeZ],
      [-rimEdge, rimEdgeZ],
      [rimEdge, rimEdgeZ],
    ] as const) {
      const strut = new THREE.Mesh(strutGeo, ceramic);
      strut.position.set(sx, -1.25, sz);
      this.tableDressGroup.add(strut);
    }
    const lowerRing = new THREE.Mesh(new THREE.TorusGeometry(mapW * 0.42, 0.24, 6, 36), lip);
    lowerRing.rotation.x = Math.PI / 2;
    lowerRing.position.set(0, -2.75, 0);
    this.lowerRing = lowerRing;
    this.tableDressGroup.add(lowerRing);
    const frame = (w: number, d: number, x: number, z: number) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, d), ceramic);
      bar.position.set(x, -0.36, z);
      this.tableDressGroup.add(bar);
    };
    const ox = mapW / 2 + 0.92;
    const oz = mapH / 2 + 0.92;
    frame(mapW + 2.2, 0.26, 0, -oz);
    frame(mapW + 2.2, 0.26, 0, oz);
    frame(0.26, mapH + 1.8, -ox, 0);
    frame(0.26, mapH + 1.8, ox, 0);
    this.cornerLamps = [];
    this.cornerCrowns = [];
    for (const [x, z, color] of [
      [-ox, -oz, this.liveries[0].color],
      [ox, -oz, this.liveries[1].color],
      [-ox, oz, '#7ecfc4'],
      [ox, oz, this.liveries[0].color],
    ] as const) {
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 8, 6),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.7, roughness: 0.3 }),
      );
      lamp.position.set(x, 0.45, z);
      this.tableDressGroup.add(lamp);
      this.cornerLamps.push(lamp);
      const crown = new THREE.Mesh(
        new THREE.TorusGeometry(0.42, 0.055, 6, 14),
        new THREE.MeshStandardMaterial({ color: '#f7cf6a', emissive: '#e39b3a', emissiveIntensity: 0.55, metalness: 0.7, roughness: 0.24 }),
      );
      crown.rotation.x = Math.PI / 2;
      crown.position.set(x, 0.82, z);
      crown.visible = this.grandGlasswright;
      this.tableDressGroup.add(crown);
      this.cornerCrowns.push(crown);
    }
  }
}

function makeTerrainMaterial(sim: Simulation): THREE.MeshStandardMaterial {
  const theme = BIOME_THEMES[sim.map.mapId];
  const meso = getBiomeMesoMaps(theme.groundStyle);
  const nScale = theme.groundStyle === 'flagstone' || theme.groundStyle === 'quarry' || theme.groundStyle === 'magma' ? 1.22 : 1.02;
  const terrainMat = new THREE.MeshStandardMaterial({
    map: meso.albedo,
    normalMap: meso.normal,
    normalScale: new THREE.Vector2(nScale, nScale),
    roughnessMap: meso.roughness,
    vertexColors: true,
    roughness: theme.groundStyle === 'glacier' ? 0.55 : theme.groundStyle === 'lagoon' ? 0.62 : 0.9,
    metalness: theme.groundStyle === 'flagstone' ? 0.14 : theme.groundStyle === 'glacier' ? 0.16 : 0.04,
  });
  attachMicroDetail(terrainMat, theme.detailMode, meso.height, 0.024);
  return terrainMat;
}

function paintTerrainGeometry(geo: THREE.PlaneGeometry, sim: Simulation, x0: number, z0: number, cw: number, ch: number, tileUv: boolean): void {
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const colors = new Float32Array(pos.count * 3);
  const mapW = sim.map.w;
  const mapH = sim.map.h;
  const theme = BIOME_THEMES[sim.map.mapId];
  const low = new THREE.Color(theme.low);
  const mid = new THREE.Color(theme.mid);
  const high = new THREE.Color(theme.high);
  const roadTint = new THREE.Color('#efe7d4');
  const screeTint = new THREE.Color('#3d3a3c');
  const padTint = new THREE.Color('#7ef0e4');
  const wetSand = new THREE.Color('#5a6359');
  const foamEdge = new THREE.Color('#e2fbfb');
  const scorchRim = new THREE.Color('#381d18');
  const emberRim = new THREE.Color('#ff6e2b');
  const frostRim = new THREE.Color('#e6f9ff');
  const sf = theme.surfaceFloor;
  const cx = x0 + cw / 2;
  const cz = z0 + ch / 2;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx;
    const z = pos.getZ(i) + cz;
    const h = sim.sampleHeight(x, z);
    pos.setY(i, h);
    if (tileUv && uv) {
      uv.setXY(i, x / 40, 1 - z / 40);
    }
    const t = Math.min(1, h / 1.15);
    _color.copy(low).lerp(mid, Math.min(1, t * 1.35)).lerp(high, Math.max(0, (t - 0.55) / 0.45));
    const surf = sim.surfaceAt(x, z);
    if (surf === SURFACE_CAUSEWAY) _color.lerp(roadTint, 0.24);
    else if (surf === SURFACE_SCREE) _color.lerp(screeTint, 0.32);
    else if (surf === SURFACE_RESONANT) _color.lerp(padTint, 0.42);

    // Macro storytelling: subtle Command Rig landing pad aprons & worn diagonal haul tracks to Fusion Core
    const dryFloor = !sf || h > sf.level + 0.12;
    if (dryFloor) {
      const dBaseA = Math.hypot(x - 6.5, z - 6.5);
      const dBaseB = Math.hypot(x - (mapW - 6.5), z - (mapH - 6.5));
      const dApron = Math.min(dBaseA, dBaseB);
      if (dApron < 4.6) {
        const ringBand = Math.max(0, 1 - Math.abs(dApron - 3.3) / 0.9);
        const padFill = Math.max(0, 1 - dApron / 4.6);
        _color.lerp(screeTint, ringBand * 0.2 + padFill * 0.08);
      }
      if (mapW <= 64) {
        const diagDist = Math.abs(x - z) * Math.SQRT1_2;
        const alongDiag = x + z;
        const diagMax = mapW + mapH - 16;
        if (diagDist < 1.65 && alongDiag > 16 && alongDiag < diagMax) {
          const span = Math.max(1, diagMax - 16);
          const fade = (1 - diagDist / 1.65) * (Math.sin(((alongDiag - 16) / span) * Math.PI) * 0.65 + 0.35);
          _color.lerp(roadTint, fade * 0.14);
        }
      }
    }

    // Physical shoreline / liquid-edge transition around water, magma, or ice plane
    if (sf) {
      const dh = h - sf.level;
      if (sf.kind === 'water') {
        if (dh > -0.04 && dh < 0.16) {
          const wet = 1 - Math.max(0, Math.min(1, (dh + 0.04) / 0.2));
          _color.lerp(wetSand, wet * 0.42);
        }
        if (dh > -0.025 && dh < 0.045) {
          const foam = 1 - Math.abs(dh - 0.01) / 0.035;
          _color.lerp(foamEdge, Math.max(0, foam) * 0.52);
        }
      } else if (sf.kind === 'magma') {
        if (dh > -0.02 && dh < 0.22) {
          const scorch = 1 - Math.max(0, Math.min(1, (dh + 0.02) / 0.24));
          _color.lerp(scorchRim, scorch * 0.55);
        }
        if (dh > -0.03 && dh < 0.065) {
          const glow = 1 - Math.abs(dh - 0.015) / 0.05;
          _color.lerp(emberRim, Math.max(0, glow) * 0.58);
        }
      } else if (sf.kind === 'ice') {
        if (dh > -0.02 && dh < 0.16) {
          const frost = 1 - Math.max(0, Math.min(1, (dh + 0.02) / 0.18));
          _color.lerp(frostRim, frost * 0.48);
        }
      }
    }

    // Baked slope & crevice Ambient Occlusion (zero runtime cost)
    const hL = sim.sampleHeight(x - 0.5, z);
    const hR = sim.sampleHeight(x + 0.5, z);
    const hU = sim.sampleHeight(x, z - 0.5);
    const hD = sim.sampleHeight(x, z + 0.5);
    const curv = h - (hL + hR + hU + hD) * 0.25;
    const slope = Math.hypot(hR - hL, hD - hU);
    const ao = Math.max(0.68, Math.min(1.06, 1.0 + curv * 1.15 - slope * 0.28));
    _color.multiplyScalar(ao);

    colors[i * 3] = _color.r;
    colors[i * 3 + 1] = _color.g;
    colors[i * 3 + 2] = _color.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (tileUv) {
    // Heightfield-analytic normals guarantee 100% seamless shading across chunk borders & LOD transitions.
    const norms = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + cx;
      const wz = pos.getZ(i) + cz;
      const hL = sim.sampleHeight(wx - 0.5, wz);
      const hR = sim.sampleHeight(wx + 0.5, wz);
      const hU = sim.sampleHeight(wx, wz - 0.5);
      const hD = sim.sampleHeight(wx, wz + 0.5);
      const nx = hL - hR;
      const ny = 1.0;
      const nz = hU - hD;
      const inv = 1 / Math.hypot(nx, ny, nz);
      norms[i * 3] = nx * inv;
      norms[i * 3 + 1] = ny * inv;
      norms[i * 3 + 2] = nz * inv;
    }
    geo.setAttribute('normal', new THREE.BufferAttribute(norms, 3));
  } else {
    geo.computeVertexNormals();
  }
  geo.computeBoundingSphere();
}

function buildTerrainChunkMesh(
  sim: Simulation,
  mat: THREE.MeshStandardMaterial,
  x0: number,
  z0: number,
  cw: number,
  ch: number,
  segs: number,
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(cw, ch, segs, segs);
  paintTerrainGeometry(geo, sim, x0, z0, cw, ch, true);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x0 + cw / 2, 0, z0 + ch / 2);
  mesh.frustumCulled = true;
  return mesh;
}

function buildTerrain(sim: Simulation): { obj: THREE.Object3D; chunks: TerrainChunk[]; sharedMat: THREE.MeshStandardMaterial } {
  const w = sim.map.w;
  const h = sim.map.h;
  const mat = makeTerrainMaterial(sim);
  if (w <= 64 && h <= 64) {
    const segs = Math.min(96, Math.round(Math.max(w, h) * 1.5));
    const geo = new THREE.PlaneGeometry(w, h, segs, segs);
    paintTerrainGeometry(geo, sim, 0, 0, w, h, w !== 40 || h !== 40);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'terrain';
    mesh.position.set(w / 2, 0, h / 2);
    return { obj: mesh, chunks: [], sharedMat: mat };
  }
  const root = new THREE.Group();
  root.name = 'terrain';
  const chunks: TerrainChunk[] = [];
  const base = sim.map.sites.playerFoundry;
  const lod0Sq = TERRAIN_LOD0_DIST * TERRAIN_LOD0_DIST;
  for (let z0 = 0; z0 < h; z0 += TERRAIN_CHUNK) {
    const ch = Math.min(TERRAIN_CHUNK, h - z0);
    for (let x0 = 0; x0 < w; x0 += TERRAIN_CHUNK) {
      const cw = Math.min(TERRAIN_CHUNK, w - x0);
      const cx = x0 + cw * 0.5;
      const cz = z0 + ch * 0.5;
      const g = new THREE.Group();
      const lod1Mesh = buildTerrainChunkMesh(sim, mat, x0, z0, cw, ch, 12);
      g.add(lod1Mesh);
      let lod0Mesh: THREE.Mesh | null = null;
      const dx = cx - base.x;
      const dz = cz - base.z;
      if (dx * dx + dz * dz <= lod0Sq) {
        lod0Mesh = buildTerrainChunkMesh(sim, mat, x0, z0, cw, ch, cw);
        g.add(lod0Mesh);
        lod1Mesh.visible = false;
      }
      root.add(g);
      chunks.push({ group: g, cx, cz, x0, z0, cw, ch, lod1Mesh, lod0Mesh });
    }
  }
  return { obj: root, chunks, sharedMat: mat };
}

function mergeDecorParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((g) => {
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    return g.index ? g.toNonIndexed() : g;
  });
  const merged = mergeGeometries(nonIndexed, false);
  if (!merged) throw new Error('Failed to merge biome decor geometry');
  return merged;
}

function buildBiomeDecor(sim: Simulation): THREE.InstancedMesh[] {
  const theme = BIOME_THEMES[sim.map.mapId];
  const rocks = sim.map.sites.decor.filter((d) => d.kind === 'rock');
  const tufts = sim.map.sites.decor.filter((d) => d.kind === 'tuft');
  const bushes = sim.map.sites.decor.filter((d) => d.kind === 'bush');
  const trees = sim.map.sites.decor.filter((d) => d.kind === 'tree');
  const out: THREE.InstancedMesh[] = [];

  if (rocks.length) {
    let rockGeo: THREE.BufferGeometry;
    const makeDisplaceableRock = (radius: number, sx: number, sy: number, sz: number, ty: number) => {
      const g = new THREE.DodecahedronGeometry(radius, 1);
      // Radial normals prevent seams from cracking apart under vertex displacementMap.
      const pos = g.getAttribute('position');
      const norm = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        const inv = 1 / Math.max(1e-6, Math.hypot(px, py, pz));
        norm[i * 3] = px * inv;
        norm[i * 3 + 1] = py * inv;
        norm[i * 3 + 2] = pz * inv;
      }
      g.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
      g.scale(sx, sy, sz);
      g.translate(0, ty, 0);
      return g;
    };
    if (sim.map.mapId === 'twin-spires') {
      rockGeo = makeDisplaceableRock(0.28, 0.85, 1.35, 0.85, 0.18);
    } else if (sim.map.mapId === 'sun-basin') {
      rockGeo = makeDisplaceableRock(0.32, 1.15, 0.62, 1.05, 0.11);
    } else if (sim.map.mapId === 'frost-rift') {
      rockGeo = makeDisplaceableRock(0.28, 0.78, 1.48, 0.82, 0.22);
    } else if (sim.map.mapId === 'mirror-atoll') {
      rockGeo = makeDisplaceableRock(0.32, 1.25, 0.56, 1.05, 0.1);
    } else if (sim.map.mapId === 'stepped-quarry') {
      rockGeo = makeDisplaceableRock(0.32, 1.18, 0.66, 0.92, 0.12);
    } else {
      rockGeo = makeDisplaceableRock(0.32, 1.08, 0.62, 1.0, 0.11);
    }
    const meso = getBiomeMesoMaps(theme.groundStyle);
    const rockMat = new THREE.MeshStandardMaterial({
      color: theme.propColor,
      map: meso.albedo,
      normalMap: meso.normal,
      normalScale: new THREE.Vector2(1.12, 1.12),
      roughnessMap: meso.roughness,
      displacementMap: meso.height,
      displacementScale: 0.1,
      displacementBias: -0.05,
      roughness: theme.groundStyle === 'glacier' ? 0.45 : 0.88,
      metalness: 0.1,
    });
    attachMicroDetail(rockMat, theme.detailMode, meso.height, 0.02);
    const mesh = new THREE.InstancedMesh(
      rockGeo,
      rockMat,
      rocks.length,
    );
    mesh.name = 'biome-decor-rocks';
    mesh.frustumCulled = false;
    rocks.forEach((d, i) => {
      const y = sim.sampleHeight(d.x, d.z);
      _pos.set(d.x, y, d.z);
      _quat.setFromAxisAngle(_up, d.rot);
      _scale.setScalar(d.scale);
      _matrix.compose(_pos, _quat, _scale);
      mesh.setMatrixAt(i, _matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    out.push(mesh);
  }

  if (tufts.length) {
    let tuftGeo: THREE.BufferGeometry;
    if (sim.map.mapId === 'twin-spires') {
      // 3-shard quartz crystal needle cluster
      const parts: THREE.BufferGeometry[] = [];
      for (const [ox, oz, h, tilt] of [[0, 0, 0.44, 0.05], [0.1, 0.05, 0.3, -0.26], [-0.09, -0.04, 0.28, 0.24]] as const) {
        const c = new THREE.ConeGeometry(0.055, h, 4);
        c.rotateZ(tilt);
        c.translate(ox, h * 0.45, oz);
        parts.push(c);
      }
      tuftGeo = mergeDecorParts(parts);
    } else if (sim.map.mapId === 'sun-basin') {
      // 5-frond volcanic ember fern fan
      const parts: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const frond = new THREE.ConeGeometry(0.06, 0.34, 4);
        frond.rotateX(0.55);
        frond.rotateY(a);
        frond.translate(Math.sin(a) * 0.1, 0.14, Math.cos(a) * 0.1);
        parts.push(frond);
      }
      tuftGeo = mergeDecorParts(parts);
    } else if (sim.map.mapId === 'frost-rift') {
      // Hoarfrost glacial crystal star cluster
      const parts: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.3;
        const shard = new THREE.OctahedronGeometry(0.085, 0);
        shard.scale(0.6, 2.2, 0.6);
        shard.rotateZ(0.35);
        shard.rotateY(a);
        shard.translate(Math.sin(a) * 0.08, 0.16, Math.cos(a) * 0.08);
        parts.push(shard);
      }
      tuftGeo = mergeDecorParts(parts);
    } else if (sim.map.mapId === 'mirror-atoll') {
      // Branching sea-glass coral fan
      const parts: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 3; i++) {
        const tilt = (i - 1) * 0.42;
        const branch = new THREE.CylinderGeometry(0.022, 0.048, 0.34, 5);
        branch.rotateZ(tilt);
        branch.translate(Math.sin(tilt) * 0.08, 0.16, 0);
        parts.push(branch);
      }
      tuftGeo = mergeDecorParts(parts);
    } else if (sim.map.mapId === 'stepped-quarry') {
      // Chiseled quartz obelisk tuft
      const parts: THREE.BufferGeometry[] = [];
      const main = new THREE.BoxGeometry(0.09, 0.34, 0.09);
      main.translate(0, 0.17, 0);
      const side = new THREE.BoxGeometry(0.07, 0.22, 0.07);
      side.rotateZ(0.28);
      side.translate(0.09, 0.11, 0.04);
      parts.push(main, side);
      tuftGeo = mergeDecorParts(parts);
    } else {
      // 4-blade Glassbloom agave rosette
      const parts: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const blade = new THREE.ConeGeometry(0.075, 0.36, 4);
        blade.rotateX(0.42);
        blade.rotateY(a);
        blade.translate(Math.sin(a) * 0.09, 0.15, Math.cos(a) * 0.09);
        parts.push(blade);
      }
      const center = new THREE.ConeGeometry(0.06, 0.26, 4);
      center.translate(0, 0.13, 0);
      parts.push(center);
      tuftGeo = mergeDecorParts(parts);
    }
    const mesh = new THREE.InstancedMesh(
      tuftGeo,
      new THREE.MeshStandardMaterial({
        color: theme.propAccent,
        emissive: theme.propAccent,
        emissiveIntensity: 0.24,
        roughness: 0.52,
      }),
      tufts.length,
    );
    mesh.name = 'biome-decor-tufts';
    mesh.frustumCulled = false;
    tufts.forEach((d, i) => {
      const y = sim.sampleHeight(d.x, d.z);
      _pos.set(d.x, y, d.z);
      _quat.setFromAxisAngle(_up, d.rot);
      _scale.setScalar(d.scale);
      _matrix.compose(_pos, _quat, _scale);
      mesh.setMatrixAt(i, _matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    out.push(mesh);
  }

  // Lush biome-matched shrubs & bushes (1 instanced draw call)
  if (bushes.length) {
    const foliagePalette: Record<string, { main: string; trunk: string; canopy: string }> = {
      'shattered-mesa': { main: '#4a6b3d', trunk: '#4a3626', canopy: '#547843' },
      'sandbox-mesa': { main: '#4a6b3d', trunk: '#4a3626', canopy: '#547843' },
      'grand-frontier': { main: '#4a6b3d', trunk: '#4a3626', canopy: '#547843' },
      'mirror-atoll': { main: '#2e7256', trunk: '#4f3c2c', canopy: '#368262' },
      'stepped-quarry': { main: '#556e3e', trunk: '#4c3828', canopy: '#5d7a44' },
      'twin-spires': { main: '#2f655c', trunk: '#3b333d', canopy: '#36756a' },
      'sun-basin': { main: '#7d4124', trunk: '#322422', canopy: '#994c26' },
      'frost-rift': { main: '#355c5e', trunk: '#423932', canopy: '#3b6a68' },
    };
    const pal = foliagePalette[sim.map.mapId] ?? foliagePalette['shattered-mesa'];
    const leafPbr = getFoliageCanopyPBR();
    const parts: THREE.BufferGeometry[] = [];
    const clumps: [number, number, number, number][] = [
      [0, 0.16, 0, 0.22],
      [-0.16, 0.12, 0.08, 0.16],
      [0.16, 0.13, -0.06, 0.17],
      [0.05, 0.11, 0.16, 0.14],
      [-0.08, 0.13, -0.14, 0.15],
    ];
    for (const [ox, oy, oz, r] of clumps) {
      const g = new THREE.DodecahedronGeometry(r, 1);
      g.scale(1.12, 0.85, 1.06);
      g.translate(ox, oy, oz);
      parts.push(g);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const frond = new THREE.ConeGeometry(0.065, 0.34, 4);
      frond.rotateX(0.95);
      frond.rotateY(a);
      frond.translate(Math.sin(a) * 0.22, 0.11, Math.cos(a) * 0.22);
      parts.push(frond);
    }
    const bushGeo = mergeDecorParts(parts);
    const bushMesh = new THREE.InstancedMesh(
      bushGeo,
      new THREE.MeshStandardMaterial({
        color: pal.main,
        ...(leafPbr ? { map: leafPbr.map, normalMap: leafPbr.normalMap, normalScale: new THREE.Vector2(1.05, 1.05), roughnessMap: leafPbr.roughnessMap } : {}),
        roughness: leafPbr ? 0.92 : 0.78,
        metalness: 0.04,
      }),
      bushes.length,
    );
    bushMesh.name = 'biome-veg-bushes';
    bushMesh.frustumCulled = false;
    bushMesh.raycast = () => {};
    bushes.forEach((d, i) => {
      const y = sim.sampleHeight(d.x, d.z);
      _pos.set(d.x, y, d.z);
      _quat.setFromAxisAngle(_up, d.rot);
      _scale.setScalar(d.scale);
      _matrix.compose(_pos, _quat, _scale);
      bushMesh.setMatrixAt(i, _matrix);
    });
    bushMesh.instanceMatrix.needsUpdate = true;
    out.push(bushMesh);
  }

  // Sculpted biome trees (2 instanced draw calls: trunks + canopies)
  if (trees.length) {
    const foliagePalette: Record<string, { trunk: string; canopy: string }> = {
      'shattered-mesa': { trunk: '#4a3626', canopy: '#547843' },
      'sandbox-mesa': { trunk: '#4a3626', canopy: '#547843' },
      'grand-frontier': { trunk: '#4a3626', canopy: '#547843' },
      'mirror-atoll': { trunk: '#4f3c2c', canopy: '#368262' },
      'stepped-quarry': { trunk: '#4c3828', canopy: '#5d7a44' },
      'twin-spires': { trunk: '#3b333d', canopy: '#36756a' },
      'sun-basin': { trunk: '#322422', canopy: '#994c26' },
      'frost-rift': { trunk: '#423932', canopy: '#3b6a68' },
    };
    const pal = foliagePalette[sim.map.mapId] ?? foliagePalette['shattered-mesa'];
    const barkPbr = getWoodBarkPBR('bark');
    const leafPbr = getFoliageCanopyPBR();
    const trunkParts: THREE.BufferGeometry[] = [];
    const stem = new THREE.CylinderGeometry(0.055, 0.11, 0.85, 6);
    stem.translate(0, 0.425, 0);
    trunkParts.push(stem);
    for (let i = 0; i < 2; i++) {
      const a = i * Math.PI + 0.6;
      const bough = new THREE.CylinderGeometry(0.025, 0.048, 0.42, 5);
      bough.rotateZ(0.55);
      bough.rotateY(a);
      bough.translate(Math.cos(a) * 0.14, 0.68, -Math.sin(a) * 0.14);
      trunkParts.push(bough);
    }
    const trunkMesh = new THREE.InstancedMesh(
      mergeDecorParts(trunkParts),
      new THREE.MeshStandardMaterial({
        color: pal.trunk,
        ...(barkPbr ? { map: barkPbr.map, normalMap: barkPbr.normalMap, normalScale: new THREE.Vector2(0.95, 0.95), roughnessMap: barkPbr.roughnessMap } : {}),
        roughness: barkPbr ? 0.96 : 0.9,
        metalness: 0.04,
      }),
      trees.length,
    );
    trunkMesh.name = 'biome-veg-trunks';
    trunkMesh.frustumCulled = false;
    trunkMesh.raycast = () => {};

    const canopyParts: THREE.BufferGeometry[] = [];
    if (sim.map.mapId === 'frost-rift') {
      // Layered evergreen pine crown
      for (const [r, h, y] of [[0.42, 0.56, 0.72], [0.32, 0.48, 1.02], [0.22, 0.42, 1.28]] as const) {
        const tier = new THREE.ConeGeometry(r, h, 7);
        tier.translate(0, y, 0);
        canopyParts.push(tier);
      }
    } else if (sim.map.mapId === 'sun-basin') {
      // Umbrella caldera canopy
      const cap = new THREE.DodecahedronGeometry(0.46, 1);
      cap.scale(1.25, 0.42, 1.25);
      cap.translate(0, 0.98, 0);
      const side = new THREE.DodecahedronGeometry(0.28, 1);
      side.scale(1.15, 0.45, 1.15);
      side.translate(0.28, 0.88, 0.14);
      canopyParts.push(cap, side);
    } else {
      // Multi-puff organic leafy crown
      const puffs: [number, number, number, number][] = [
        [0, 1.0, 0, 0.36],
        [-0.22, 0.88, 0.12, 0.27],
        [0.24, 0.9, -0.1, 0.28],
        [0.04, 1.18, 0.08, 0.26],
      ];
      for (const [ox, oy, oz, r] of puffs) {
        const puff = new THREE.DodecahedronGeometry(r, 1);
        puff.scale(1.08, 0.86, 1.04);
        puff.translate(ox, oy, oz);
        canopyParts.push(puff);
      }
    }
    const canopyMesh = new THREE.InstancedMesh(
      mergeDecorParts(canopyParts),
      new THREE.MeshStandardMaterial({
        color: pal.canopy,
        ...(leafPbr ? { map: leafPbr.map, normalMap: leafPbr.normalMap, normalScale: new THREE.Vector2(1.05, 1.05), roughnessMap: leafPbr.roughnessMap } : {}),
        roughness: leafPbr ? 0.92 : 0.74,
        metalness: 0.04,
      }),
      trees.length,
    );
    canopyMesh.name = 'biome-veg-canopies';
    canopyMesh.frustumCulled = false;
    canopyMesh.raycast = () => {};

    trees.forEach((d, i) => {
      const y = sim.sampleHeight(d.x, d.z);
      _pos.set(d.x, y, d.z);
      _quat.setFromAxisAngle(_up, d.rot);
      _scale.setScalar(d.scale);
      _matrix.compose(_pos, _quat, _scale);
      trunkMesh.setMatrixAt(i, _matrix);
      canopyMesh.setMatrixAt(i, _matrix);
    });
    trunkMesh.instanceMatrix.needsUpdate = true;
    canopyMesh.instanceMatrix.needsUpdate = true;
    out.push(trunkMesh, canopyMesh);
  }
  return out;
}

function buildFog(sim: Simulation): {
  mesh: THREE.Mesh;
  colors: Float32Array | null;
  tex: THREE.DataTexture | null;
  texData: Uint8Array | null;
} {
  const w = sim.map.w;
  const h = sim.map.h;
  if (w > 64 || h > 64) {
    const texData = new Uint8Array(w * h * 4);
    const tex = new THREE.DataTexture(texData, w, h, THREE.RGBAFormat);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.flipY = false;
    tex.needsUpdate = true;
    const segs = 128;
    const geo = new THREE.PlaneGeometry(w, h, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + w / 2;
      const wz = pos.getZ(i) + h / 2;
      pos.setY(i, sim.sampleHeight(wx, wz) + 0.22);
      if (uv) uv.setXY(i, wx / w, wz / h);
    }
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    mesh.name = 'fog';
    mesh.position.set(w / 2, 0, h / 2);
    mesh.renderOrder = 2;
    mesh.frustumCulled = false;
    return { mesh, colors: null, tex, texData };
  }
  const positions: number[] = [];
  const colors = new Float32Array(w * h * 16);
  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      const y00 = sim.sampleHeight(x, z) + 0.095;
      const y10 = sim.sampleHeight(x + 1, z) + 0.095;
      const y01 = sim.sampleHeight(x, z + 1) + 0.095;
      const y11 = sim.sampleHeight(x + 1, z + 1) + 0.095;
      positions.push(x, y00, z, x + 1, y10, z, x + 1, y11, z + 1, x, y01, z + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  geo.setIndex(quadIndex(w * h));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false }),
  );
  mesh.name = 'fog';
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  return { mesh, colors, tex: null, texData: null };
}

function quadIndex(quads: number): THREE.BufferAttribute {
  const index = new Uint32Array(quads * 6);
  for (let i = 0; i < quads; i++) {
    const v = i * 4;
    index[i * 6] = v;
    index[i * 6 + 1] = v + 1;
    index[i * 6 + 2] = v + 2;
    index[i * 6 + 3] = v;
    index[i * 6 + 4] = v + 2;
    index[i * 6 + 5] = v + 3;
  }
  return new THREE.BufferAttribute(index, 1);
}

function unitScaleFor(kind: UnitKind): number {
  if (kind === 'rampart') return 1.55;
  if (kind === 'prism') return 1.65;
  if (kind === 'bastion' || kind === 'warden') return 1.72;
  if (kind === 'skydrone') return 1.08;
  return 1.7;
}

function unitRingScaleFor(kind: UnitKind): number {
  if (kind === 'bastion') return 1.25;
  if (kind === 'rampart' || kind === 'warden') return 1.15;
  if (kind === 'prism') return 1.05;
  if (kind === 'skydrone') return 0.68;
  return 0.85;
}

/** Procedural faction crown/crest silhouette added on top of structures (no hitbox impact). */
const heraldryGeoCache = new Map<string, { hull: THREE.BufferGeometry | null; team: THREE.BufferGeometry | null }>();

function mergeNormalizedParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (!parts.length) return null;
  const clean = parts.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      const count = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    }
    return g;
  });
  const merged = clean.length === 1 ? clean[0] : mergeGeometries(clean, false);
  if (clean.length > 1) {
    for (const g of clean) g.dispose();
  }
  for (const r of parts) r.dispose();
  merged?.computeBoundingSphere();
  return merged ?? null;
}

function getHeraldryGeos(kind: string, skin: FactionSkin, baseY: number): { hull: THREE.BufferGeometry | null; team: THREE.BufferGeometry | null } {
  const key = `${kind}:${skin}`;
  const cached = heraldryGeoCache.get(key);
  if (cached) return cached;
  const hullParts: THREE.BufferGeometry[] = [];
  const teamParts: THREE.BufferGeometry[] = [];
  const push = (bucket: THREE.BufferGeometry[], geo: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1),
    );
    geo.applyMatrix4(m);
    bucket.push(geo);
  };
  if (skin === 'redline') {
    if (kind === 'foundry') {
      push(hullParts, new THREE.BoxGeometry(0.08, 0.7, 0.08), -0.42, baseY - 0.2, 0.35);
      push(hullParts, new THREE.BoxGeometry(0.08, 0.7, 0.08), 0.42, baseY - 0.2, 0.35);
      push(teamParts, new THREE.BoxGeometry(0.96, 0.08, 0.1), 0, baseY + 0.12, 0.35);
    }
    if (kind === 'spire') {
      push(hullParts, new THREE.CylinderGeometry(0.07, 0.09, 0.72, 6), 0, baseY - 0.15, 0.28, Math.PI / 2);
    }
    push(teamParts, new THREE.BoxGeometry(0.46, 0.08, 0.08), 0, baseY + 0.22, 0, 0, 0, 0.5);
    push(teamParts, new THREE.BoxGeometry(0.46, 0.08, 0.08), 0, baseY + 0.22, 0, 0, 0, -0.5);
  } else if (skin === 'aegis') {
    push(teamParts, new THREE.TorusGeometry(kind === 'spire' ? 0.3 : 0.42, 0.036, 6, 16), 0, baseY + 0.22, 0, Math.PI / 2.5);
    push(teamParts, new THREE.TorusGeometry(kind === 'spire' ? 0.19 : 0.26, 0.024, 5, 14), 0, baseY + 0.28, 0, Math.PI / 3.2, 0.4, 0.45);
    push(hullParts, new THREE.CylinderGeometry(0.05, 0.095, 0.78, 5), 0, baseY - 0.14, 0);
    push(hullParts, new THREE.ConeGeometry(0.055, 0.46, 4), -0.34, baseY + 0.02, 0, 0, 0, 0.28);
    push(hullParts, new THREE.ConeGeometry(0.055, 0.46, 4), 0.34, baseY + 0.02, 0, 0, 0, -0.28);
    push(teamParts, new THREE.OctahedronGeometry(0.11, 0), 0, baseY + 0.32, 0);
  } else {
    push(hullParts, new THREE.ConeGeometry(0.095, 0.58, 5), -0.28, baseY + 0.16, 0, 0, 0, 0.56);
    push(hullParts, new THREE.ConeGeometry(0.095, 0.58, 5), 0.28, baseY + 0.16, 0, 0, 0, -0.56);
    push(hullParts, new THREE.TorusGeometry(0.32, 0.045, 5, 12, Math.PI), 0, baseY - 0.02, -0.06);
    push(teamParts, new THREE.SphereGeometry(0.16, 6, 5), 0, baseY + 0.06, 0.1);
    push(teamParts, new THREE.SphereGeometry(0.095, 5, 4), -0.2, baseY - 0.02, 0.14);
    push(teamParts, new THREE.SphereGeometry(0.095, 5, 4), 0.2, baseY - 0.02, 0.14);
  }
  const entry = { hull: mergeNormalizedParts(hullParts), team: mergeNormalizedParts(teamParts) };
  heraldryGeoCache.set(key, entry);
  return entry;
}

function buildStructureHeraldry(
  kind: string,
  owner: number,
  teamColor: THREE.Color,
  hullColor: THREE.Color,
  skin: FactionSkin = owner === 0 ? 'redline' : 'varn',
): THREE.Group | null {
  const heightByKind: Record<string, number> = {
    foundry: 2.35,
    armory: 2.05,
    waystation: 1.55,
    spire: 2.45,
  };
  const baseY = heightByKind[kind];
  if (baseY === undefined) return null;
  const geos = getHeraldryGeos(kind, skin, baseY);
  const group = new THREE.Group();
  group.name = 'faction-heraldry';
  if (geos.hull) {
    const hullMat = new THREE.MeshStandardMaterial({
      name: 'hull',
      color: hullColor.clone(),
      roughness: owner === 0 ? 0.34 : 0.48,
      metalness: owner === 0 ? 0.46 : 0.78,
    });
    const hullMesh = new THREE.Mesh(geos.hull, hullMat);
    hullMesh.userData.sharedGeometry = true;
    group.add(hullMesh);
  }
  if (geos.team) {
    const teamMat = new THREE.MeshStandardMaterial({
      name: 'team_color',
      color: teamColor.clone(),
      emissive: teamColor.clone(),
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.25,
    });
    const teamMesh = new THREE.Mesh(geos.team, teamMat);
    teamMesh.userData.sharedGeometry = true;
    group.add(teamMesh);
  }
  return group;
}

/** Faction-styled foundation courtyard/paver under structures (warm square plinth vs dark octagonal slab). */
function buildFactionPaver(
  kind: string,
  owner: number,
  teamColor: THREE.Color,
  hullColor: THREE.Color,
  skin: FactionSkin = owner === 0 ? 'redline' : 'varn',
): THREE.Group | null {
  const stat = BUILDING_STATS[kind as keyof typeof BUILDING_STATS];
  if (!stat) return null;
  const group = new THREE.Group();
  group.name = 'faction-paver';
  const padW = stat.w + 0.48;
  const padH = stat.h + 0.48;
  const hullMat = new THREE.MeshStandardMaterial({
    name: 'hull',
    color: hullColor.clone(),
    roughness: owner === 0 ? 0.58 : 0.46,
    metalness: owner === 0 ? 0.22 : 0.64,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    name: 'team_color',
    color: teamColor.clone(),
    emissive: teamColor.clone(),
    emissiveIntensity: 0.2,
    roughness: 0.4,
    metalness: 0.25,
  });
  if (skin === 'varn') {
    // Resin ground tint around hive structures.
    const r = Math.max(padW, padH) * 0.62;
    const resin = new THREE.Mesh(
      new THREE.CircleGeometry(r, 8),
      new THREE.MeshBasicMaterial({ color: '#2f8f4a', transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }),
    );
    resin.rotation.x = -Math.PI / 2;
    resin.position.y = 0.02;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.92, 0.04, 4, 10), trimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.03;
    group.add(resin, rim);
  } else if (skin === 'aegis') {
    const r = Math.max(padW, padH) * 0.56;
    const slab = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r, 0.06, 6), hullMat);
    slab.position.y = 0.03;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(r + 0.06, 0.035, 5, 16), trimMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.05;
    group.add(slab, halo);
  } else {
    const base = new THREE.BoxGeometry(padW, 0.06, padH);
    base.translate(0, 0.03, 0);
    const sA = new THREE.BoxGeometry(padW * 0.72, 0.02, 0.12);
    sA.translate(0, 0.055, 0);
    const sB = new THREE.BoxGeometry(padW * 0.72, 0.02, 0.12);
    sB.translate(0, 0.055, 0.22);
    const mergedStripes = mergeGeometries([sA, sB], false);
    sA.dispose();
    sB.dispose();
    const baseMesh = new THREE.Mesh(base, hullMat);
    const stripeMesh = new THREE.Mesh(mergedStripes ?? new THREE.BoxGeometry(padW * 0.72, 0.02, 0.34), trimMat);
    group.add(baseMesh, stripeMesh);
  }
  return group;
}

function tintForgeRivalMaterial(
  origMat: THREE.Material,
  rivalMat: THREE.Material,
  hullColor: THREE.Color,
  teamColor: THREE.Color,
): void {
  const src = origMat as THREE.MeshStandardMaterial;
  const dst = rivalMat as THREE.MeshStandardMaterial;
  if (!(src instanceof THREE.MeshStandardMaterial) || !(dst instanceof THREE.MeshStandardMaterial)) return;
  dst.color.copy(src.color);
  if (src.map) {
    dst.color.lerp(hullColor, 0.50).lerp(teamColor, 0.18);
  } else {
    dst.color.lerp(hullColor, 0.55).lerp(teamColor, 0.22);
  }
  dst.roughness = Math.min(0.95, Math.max(0.18, src.roughness * 1.05));
  dst.metalness = Math.min(0.92, Math.max(0.15, src.metalness * 1.08));
}

function styleSharedHull(mat: THREE.MeshStandardMaterial, color: THREE.Color, skin: FactionSkin): void {
  mat.color.copy(color);
  if (skin === 'redline') {
    mat.roughness = 0.38;
    mat.metalness = 0.84;
    mat.emissive.set('#000000');
    mat.emissiveIntensity = 0;
  } else if (skin === 'aegis') {
    mat.roughness = 0.22;
    mat.metalness = 0.72;
    mat.emissive.set('#6a4a22');
    mat.emissiveIntensity = 0.08;
  } else {
    mat.roughness = 0.78;
    mat.metalness = 0.1;
    mat.emissive.set('#16331c');
    mat.emissiveIntensity = 0.12;
  }
}

/** Subtle glowing crest mounted on Darts (Lance kiln) or Ramparts (Plate kiln) once tempered. */
function buildUnitKilnCrest(fire: KilnFire, owner: number): THREE.Object3D {
  const group = new THREE.Group();
  group.name = 'kiln-crest';
  if (fire === 'lance') {
    // Ionized dorsal prism-tip fin for Lance-tempered Darts
    const mat = new THREE.MeshBasicMaterial({ color: owner === 0 ? '#9ef5ff' : '#d6b4ff' });
    const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.095, 0), mat);
    tip.scale.set(0.65, 1.75, 0.65);
    tip.position.set(0, 0.86, 0.04);
    group.add(tip);
  } else {
    // Forged brass/ember shoulder rim crown for Plate-tempered Ramparts
    const color = owner === 0 ? '#ffcf6e' : '#ff8c6b';
    const mat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.42,
      roughness: 0.28,
      metalness: 0.72,
    });
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.042, 6, 12, Math.PI), mat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.96, 0.06);
    group.add(collar);
  }
  return group;
}

/** Soft radial contact-shadow disc texture for 1-draw-call tabletop grounding. */
function blobShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(6, 8, 14, 0.72)');
    grad.addColorStop(0.55, 'rgba(6, 8, 14, 0.32)');
    grad.addColorStop(1, 'rgba(6, 8, 14, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Lightweight brass-and-cyan wireframe construction scaffold framing halls while built. */
function buildScaffoldMesh(w: number, h: number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'build-scaffold';
  const timberMat = new THREE.MeshStandardMaterial({ color: '#8f6940', roughness: 0.78, metalness: 0.08 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#d4aa58', roughness: 0.34, metalness: 0.78 });
  const lampMat = new THREE.MeshBasicMaterial({ color: '#ffca64' });
  const hw = w * 0.54;
  const hh = h * 0.54;
  const postGeo = new THREE.CylinderGeometry(0.036, 0.044, 1.95, 6);
  const lampGeo = new THREE.SphereGeometry(0.065, 8, 6);
  for (const [ox, oz] of [[-hw, -hh], [hw, -hh], [-hw, hh], [hw, hh]] as const) {
    const post = new THREE.Mesh(postGeo, timberMat);
    post.position.set(ox, 0.96, oz);
    group.add(post);
    const lamp = new THREE.Mesh(lampGeo, lampMat);
    lamp.position.set(ox, 1.98, oz);
    group.add(lamp);
  }
  // Diagonal cross-braces on N/S/E/W faces for authentic timber scaffold look
  const diagLen = Math.hypot(w * 1.06, 0.95);
  const diagGeoX = new THREE.BoxGeometry(diagLen, 0.032, 0.032);
  const diagGeoZ = new THREE.BoxGeometry(0.032, 0.032, Math.hypot(h * 1.06, 0.95));
  for (const oz of [-hh, hh]) {
    const d = new THREE.Mesh(diagGeoX, timberMat);
    d.position.set(0, 0.62, oz);
    d.rotation.z = 0.34;
    group.add(d);
  }
  for (const ox of [-hw, hw]) {
    const d = new THREE.Mesh(diagGeoZ, timberMat);
    d.position.set(ox, 0.62, 0);
    d.rotation.x = -0.34;
    group.add(d);
  }
  // Rising brass deck collar that ascends smoothly with build completion
  const brace = new THREE.Group();
  brace.name = 'brace';
  const barX = new THREE.BoxGeometry(w * 1.1, 0.055, 0.085);
  const barZ = new THREE.BoxGeometry(0.085, 0.055, h * 1.1);
  const bN = new THREE.Mesh(barX, brassMat);
  bN.position.set(0, 0, -hh);
  const bS = new THREE.Mesh(barX, brassMat);
  bS.position.set(0, 0, hh);
  const bW = new THREE.Mesh(barZ, brassMat);
  bW.position.set(-hw, 0, 0);
  const bE = new THREE.Mesh(barZ, brassMat);
  bE.position.set(hw, 0, 0);
  brace.add(bN, bS, bW, bE);
  brace.position.y = 0.5;
  group.add(brace);
  return group;
}

function disposeObject(root: THREE.Object3D, disposeMaps = false): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    const line = obj as THREE.Line;
    if (!mesh.isMesh && !line.isLine) return;
    if (!obj.userData?.sharedGeometry) (mesh.geometry ?? line.geometry)?.dispose();
    const rawMat = mesh.material ?? line.material;
    const mats = Array.isArray(rawMat) ? rawMat : [rawMat];
    for (const mat of mats) {
      if (!mat || mat.userData?.shared) continue;
      if (disposeMaps) (mat as THREE.MeshStandardMaterial).map?.dispose();
      mat.dispose();
    }
  });
}
