import {
  BUILDING_STATS,
  CARRY,
  CARRY_SPEED_FRACTION,
  COMBINED_ARMS_DMG_BONUS,
  COURIER_REPAIR_BUILDING_RATE,
  COURIER_REPAIR_UNIT_RATE,
  FOCUS_DURATION,
  FOG_VISIBLE,
  GATHER_RESCORE_INTERVAL,
  GATHER_TIME,
  HIGH_GROUND_DELTA,
  HIGH_GROUND_DMG_BONUS,
  HIGH_GROUND_RANGE_BONUS,
  isRelicKind,
  KILN_LANCE_RANGE_BONUS,
  KILN_LANCE_ROF_BONUS,
  KILN_PLATE_ARMOR,
  KILN_PLATE_HP_BONUS,
  MAP_FEATURE_STATS,
  MAP_W,
  MAX_BUILDINGS_PER_PLAYER,
  MAX_CREW_PER_PLAYER,
  MAX_UNITS_PER_PLAYER,
  NODE_AMOUNT,
  NODE_SATURATION,
  QUEUE_LIMIT,
  RESOURCE_LABEL,
  RELIC_FIRST_SPAWN,
  RELIC_MAX_ACTIVE,
  RELIC_RESOURCES,
  RELIC_SPAWN_INTERVAL,
  SOLAR_REWARD_CORE,
  START_CINDER,
  START_FLUX,
  START_SHARD,
  UNIT_STATS,
  type BoardTwist,
  type BuildingKind,
  type CoreResourceKind,
  type CostFields,
  type KilnFire,
  type MapFeatureKind,
  type MapId,
  type Owner,
  type RelicResourceKind,
  type ResourceKind,
  type UnitKind,
} from './defs.ts';
import type { PlayerFactionId, RivalId } from '../theme/frontier.ts';
import { DOCTRINE_LABEL, factionShort, rivalProfile } from '../theme/frontier.ts';
import { DROP_COOLDOWN, DROP_COST, DROP_DELAY, dropSquadFor, simplifyArc, type MapPoint } from './phase2.ts';
import {
  AEGIS_PYLON_DAMAGE_MUL,
  AEGIS_PYLON_RANGE,
  BARRAGE_BUILDING_DMG,
  BARRAGE_COST,
  BARRAGE_RADIUS,
  BARRAGE_UNIT_DMG,
  DOCTRINE_POWER_COOLDOWN,
  doctrinePowerCost,
  doctrinePowerFor,
  DOME_BUILDING_HEAL,
  DOME_COST,
  DOME_DAMAGE_REDUCTION,
  DOME_DURATION,
  DOME_RADIUS,
  DOME_UNIT_HEAL,
  VARN_SPEED_BONUS,
  type AegisDome,
  type DoctrinePowerKind,
} from './phase4.ts';
import {
  generateTetherBridges,
  TETHER_COST,
  TUNNEL_DURATION,
  TUNNEL_FIRST_AT,
  TUNNEL_INTERVAL,
  tunnelPointAt,
  type BroodTunnel,
  type TetherBridge,
} from './phase3.ts';
import {
  generateMap,
  sampleHeight,
  SURFACE_CAUSEWAY,
  SURFACE_RESONANT,
  SURFACE_SCREE,
  type TerrainMap,
} from './map.ts';
import { smoothPath, type PathCell } from './kernels.ts';
import { DIRECT_NAV_CELLS, HierarchicalNav } from './hnav.ts';
import { getNative, nativeGeneration } from '../wasm/native.ts';
import {
  FIELD_DRILL_COOLDOWN,
  type FieldDrillId,
  type FieldTargetKind,
} from '../training/field-catalog.ts';
import {
  dropReachFor,
  effectLine,
  gatherRateFor,
  haulSpeedFor,
  nextBoost,
  productionRate,
  temperFor,
  type ResolvedBoost,
} from '../training/boosts.ts';

export interface Unit {
  id: number;
  kind: UnitKind;
  owner: Owner;
  x: number;
  z: number;
  hp: number;
  yaw: number;
  order: Order | null;
  path: { x: number; z: number }[];
  pathI: number;
  carry: { kind: ResourceKind; amount: number } | null;
  gatherT: number;
  attackT: number;
  anim: 'idle' | 'walk' | 'attack' | 'gather' | 'build' | 'death';
  animPhase: number;
  alive: boolean;
  deathT: number;
  deathVariant: 0 | 1 | 2 | 3 | 4;
  /** Human could see this unit on the frame it died, so the sink plays. */
  deathVisible: boolean;
  stuckT: number;
  stallT: number;
  stallX: number;
  stallZ: number;
  rawPathOnce?: boolean;
  hold: boolean;
  flash: number;
  needsPath: boolean;
  pathGoalX: number;
  pathGoalZ: number;
  repathCd: number;
  sepX: number;
  sepZ: number;
  moving: boolean;
  moveX: number;
  moveZ: number;
  /** Building that trained this unit, or 0 for the starting crew. */
  sourceBuilding: number;
  /** Extra hp/damage fraction while that armory's boost is live. */
  temper: number;
  temperLive: boolean;
  hpMax: number;
  /** Countdown until this Courier re-scores its gathering node. */
  rescoreT: number;
  /** Accumulated stall time while trying to drop off cargo. */
  returnStallT: number;
  /** Last node id this Courier gathered from (for Waystation proximity bonus). */
  lastGatherNodeId: number;
  /** Kills scored by this unit (3+ grants Veteran +10% damage & gold chevron). */
  kills: number;
  /** True when explicitly tasked to a node by the player (suppresses auto-rescore until depleted). */
  manualGather?: boolean;
  /** True when stopped or moved while carrying so it stays put instead of auto-returning cargo. */
  manualWait?: boolean;
  /** Remaining Overcharge buff duration (s). */
  overchargeLeft?: number;
  /** Remaining drawn-arc waypoints after the current move order. */
  arcWaypoints?: { x: number; z: number }[];
  /** Per-tick non-stacking flying-support aura bonuses from nearby Sky Relays. */
  airSpeedBonus?: number;
  airRofBonus?: number;
  airDmgBonus?: number;
  boostedByAir?: boolean;
  /** Remaining EMP / seismic stun duration (s); disables movement & attacks. */
  stunLeft?: number;
}

export interface Building {
  id: number;
  kind: BuildingKind;
  owner: Owner;
  cx: number;
  cz: number;
  hp: number;
  buildLeft: number;
  buildTotal: number;
  queue: { kind: UnitKind; left: number }[];
  alive: boolean;
  rallyX: number;
  rallyZ: number;
  rallyNodeId?: number;
  flash: number;
  /** Sim timestamp when this hall last took damage (pauses passive Waystation aura repair briefly). */
  lastHitAt: number;
  /** 0 when the hall has no live shift bonus. */
  boostMag: number;
  boostLeft: number;
  boostStacks: number;
  /** Match-seconds until this hall can be drilled again. */
  boostCooldown: number;
  boostScene: string;
  attackT: number;
  /** Remaining EMP stun duration (s); disables defensive turret fire. */
  stunLeft?: number;
}

export interface ResourceNode {
  id: number;
  kind: ResourceKind;
  cx: number;
  cz: number;
  amount: number;
  initial: number;
}

export interface MapFeature {
  id: number;
  kind: MapFeatureKind;
  cx: number;
  cz: number;
  hp: number;
  hpMax: number;
  harvestLeft: number;
  harvestTotal: number;
  active: boolean;
  respawnLeft: number;
}

export interface BuildingGhost {
  id: number;
  kind: BuildingKind;
  owner: Owner;
  cx: number;
  cz: number;
}

export type Order =
  | { type: 'move'; x: number; z: number; attackMove: boolean }
  | { type: 'patrol'; ax: number; az: number; bx: number; bz: number; toB: boolean }
  | { type: 'attack'; targetId: number; resume: Order | null }
  | { type: 'gather'; nodeId: number }
  | { type: 'return'; buildingId?: number }
  | { type: 'build'; buildingId: number }
  | { type: 'repair'; targetId: number }
  | { type: 'harvestFeature'; featureId: number }
  | { type: 'attackFeature'; featureId: number };

export type FpActionMode = 'spire' | 'orbital' | 'unit' | 'laser' | 'mortar';
export type FpWeaponKind = 'spire' | 'orbitalShell' | 'orbitalCannon' | 'prism' | 'bastion' | 'skydrone' | 'laser' | 'mortar';

export const FP_COSTS: Record<FpActionMode, { shard?: number; flux?: number; cinder?: number }> = {
  spire: {},
  unit: {},
  orbital: { cinder: 25, flux: 20 },
  laser: { cinder: 30 },
  mortar: { flux: 20, cinder: 15 },
};

export const FP_COOLDOWNS: Record<FpActionMode, number> = {
  spire: 12,
  unit: 15,
  orbital: 45,
  laser: 30,
  mortar: 25,
};

export type SimEvent =
  | { type: 'deliver'; owner: Owner; kind: ResourceKind; amount: number; x: number; z: number }
  | {
      type: 'attack';
      owner: Owner;
      kind: UnitKind;
      unitId?: number;
      targetId?: number;
      x: number;
      z: number;
      tx: number;
      tz: number;
      ranged: boolean;
      secondary?: boolean;
      focused?: boolean;
      tag?: 'HIGH +10%' | 'HIGH +15%' | 'COMBO!' | 'SIEGE!' | 'CHAIN!';
    }
  | { type: 'death'; owner: Owner; kind: string; x: number; z: number; variant?: number }
  | { type: 'buildComplete'; owner: Owner; kind: BuildingKind; x: number; z: number }
  | { type: 'trainComplete'; owner: Owner; kind: UnitKind; buildingId: number; x: number; z: number }
  | { type: 'kilnLit'; owner: Owner; fire: KilnFire; x: number; z: number }
  | { type: 'underAttack'; owner: Owner; x: number; z: number }
  | { type: 'contact'; owner: Owner; x: number; z: number }
  | { type: 'win'; winner: Owner }
  | { type: 'gather'; owner: Owner }
  | { type: 'courierIdle'; owner: Owner; unitId: number }
  | { type: 'relicSpawn'; nodeId: number; kind: RelicResourceKind; x: number; z: number }
  | { type: 'focusMark'; owner: Owner; targetId: number; x: number; z: number }
  | { type: 'featureClaimed'; owner: Owner; kind: MapFeatureKind; mode: 'harvest' | 'attack'; x: number; z: number }
  | { type: 'featureReset'; featureId: number; kind: MapFeatureKind; x: number; z: number }
  | { type: 'aiPush'; x: number; z: number; temperament: 'scout' | 'balanced' | 'siege'; wave: number }
  | { type: 'obeliskClaimed'; owner: Owner; x: number; z: number }
  | { type: 'obeliskSurge'; owner: Owner; x: number; z: number }
  | { type: 'scanFlare'; owner: Owner; x: number; z: number }
  | { type: 'overcharge'; owner: Owner; x: number; z: number; count: number }
  | { type: 'dropBeacon'; owner: Owner; x: number; z: number }
  | { type: 'dropImpact'; owner: Owner; x: number; z: number; count: number }
  | { type: 'tetherLinked'; owner: Owner; bridgeId: number; x: number; z: number }
  | { type: 'tunnelWarning'; tunnelId: number; x: number; z: number; targetX: number; targetZ: number }
  | { type: 'tunnelBreach'; tunnelId: number; x: number; z: number; count: number }
  | { type: 'railBarrage'; owner: Owner; x: number; z: number; hits: number }
  | { type: 'aegisDome'; owner: Owner; x: number; z: number; radius: number; duration: number }
  | { type: 'fpHit'; owner: Owner; weapon: FpWeaponKind; sx: number; sz: number; tx: number; tz: number; radius: number; dmg: number; kills: number; crit?: boolean; stun?: boolean }
  | { type: 'fpPulse'; owner: Owner; x: number; z: number; radius: number; affected: number };

export interface ObeliskState {
  x: number;
  z: number;
  /** -100 (Umbra) .. 0 (Neutral) .. +100 (Lumen) */
  charge: number;
  owner: Owner | null;
  surgeIn: number;
  contested: boolean;
}

export interface PlayerStock {
  shard: number;
  flux: number;
  cinder: number;
  prism: number;
  geode: number;
}

export function canAfford(stock: PlayerStock, cost: CostFields): boolean {
  return resourceNeed(stock, cost) === null;
}

/** What the stock is short, or null when the cost can be paid. Names the resource. */
export function resourceNeed(stock: PlayerStock, cost: CostFields): string | null {
  const missing: string[] = [];
  if (stock.shard < cost.shard) missing.push(`${Math.ceil(cost.shard - stock.shard)} ${RESOURCE_LABEL.shard}`);
  if (stock.flux < cost.flux) missing.push(`${Math.ceil(cost.flux - stock.flux)} ${RESOURCE_LABEL.flux}`);
  if (stock.cinder < cost.cinder) missing.push(`${Math.ceil(cost.cinder - stock.cinder)} ${RESOURCE_LABEL.cinder}`);
  if ((cost.prism ?? 0) > stock.prism) missing.push(`a ${RESOURCE_LABEL.prism}`);
  if ((cost.geode ?? 0) > stock.geode) missing.push(`a ${RESOURCE_LABEL.geode}`);
  if (!missing.length) return null;
  if (missing.length === 1) return `Need ${missing[0]}.`;
  const last = missing[missing.length - 1];
  return `Need ${missing.slice(0, -1).join(', ')} and ${last}.`;
}

/** Which Armory heat forges this unit. Couriers and found relics have none. */
export function kilnFireFor(kind: UnitKind): KilnFire | null {
  if (kind === 'dart' || kind === 'prism') return 'lance';
  if (kind === 'rampart' || kind === 'bastion') return 'plate';
  return null;
}

function spendCost(stock: PlayerStock, cost: CostFields): void {
  stock.shard -= cost.shard;
  stock.flux -= cost.flux;
  stock.cinder -= cost.cinder;
  stock.prism -= cost.prism ?? 0;
  stock.geode -= cost.geode ?? 0;
}

function refundCost(stock: PlayerStock, cost: CostFields): void {
  stock.shard += cost.shard;
  stock.flux += cost.flux;
  stock.cinder += cost.cinder;
  stock.prism += cost.prism ?? 0;
  stock.geode += cost.geode ?? 0;
}

export type CommandIntent =
  | { type: 'move'; x: number; z: number; attackMove: boolean }
  | { type: 'patrol'; x: number; z: number }
  | { type: 'attack'; targetId: number }
  | { type: 'gather'; nodeId: number; x: number; z: number }
  | { type: 'return'; buildingId?: number }
  | { type: 'assist'; buildingId: number; x: number; z: number }
  | { type: 'repair'; targetId: number; x: number; z: number }
  | { type: 'feature'; featureId: number; mode?: 'harvest' | 'attack' };

/**
 * Authoritative skirmish state. No rendering, no DOM.
 * Coordinates are meters on the mesa; one cell is 1 m.
 */
export class Simulation {
  readonly map: TerrainMap;
  readonly boardTwist: BoardTwist;
  readonly sandbox: boolean;
  readonly units: Unit[] = [];
  readonly buildings: Building[] = [];
  readonly nodes: ResourceNode[] = [];
  readonly features: MapFeature[] = [];
  readonly players: [PlayerStock, PlayerStock] = [
    { shard: START_SHARD, flux: START_FLUX, cinder: START_CINDER, prism: 0, geode: 0 },
    { shard: START_SHARD, flux: START_FLUX, cinder: START_CINDER, prism: 0, geode: 0 },
  ];
  /** 0 unknown, 1 explored, 2 visible. Index z * this.map.w + x. */
  readonly fog: [Uint8Array, Uint8Array];
  /** Enemy structures the human has seen. Removed once the footprint is visible and empty. */
  readonly ghosts = new Map<number, BuildingGhost>();
  events: SimEvent[] = [];
  obelisk: ObeliskState;
  scanFlares: { owner: Owner; x: number; z: number; left: number }[] = [];
  scanCooldown: [number, number] = [0, 0];
  overchargeCooldown: [number, number] = [0, 0];
  dropCooldown: [number, number] = [0, 0];
  pendingDrops: { owner: Owner; x: number; z: number; left: number; fire: KilnFire }[] = [];
  doctrinePowerCooldown: [number, number] = [0, 0];
  fpCooldown: [Record<FpActionMode, number>, Record<FpActionMode, number>] = [
    { spire: 0, orbital: 0, unit: 0, laser: 0, mortar: 0 },
    { spire: 0, orbital: 0, unit: 0, laser: 0, mortar: 0 },
  ];
  aegisDomes: AegisDome[] = [];
  tethers: TetherBridge[] = [];
  tunnels: BroodTunnel[] = [];
  fieldGatherBoostUntil: [number, number] = [0, 0];
  fuelGeysers: { owner: Owner; x: number; z: number; left: number; acc: number }[] = [];
  private fieldCooldowns = new Map<string, number>();
  pauseTunnels = false;
  /** Developer Stress Test Lab flags: keep spawned armies active without dying. */
  stressMode = false;
  immortalUnits = false;
  private nextTunnelAt = TUNNEL_FIRST_AT;
  private nextTunnelId = 1;
  readonly stats = {
    unitsTrained: [0, 0] as [number, number],
    relicsClaimed: [0, 0] as [number, number],
    obeliskSurges: [0, 0] as [number, number],
    featuresClaimed: [0, 0] as [number, number],
    doctrinePowersCast: [0, 0] as [number, number],
    drillsCompleted: 0,
  };
  /** Periodic Lumen vs Umbra power samples (every 15s) for the post-match momentum sparkline. */
  readonly timeline: { t: number; lumen: number; umbra: number }[] = [];
  /** Key match milestones pinned onto the post-match momentum sparkline. */
  readonly milestones: { t: number; label: string; owner: Owner | null; color: string }[] = [];
  private nextSampleAt = 0;
  winner: Owner | null = null;
  /** Rival faced this match. Scout / Balanced / Siege stay on the AI, not here. */
  rival: RivalId = 'varn';
  /** Playable player faction. */
  playerFaction: PlayerFactionId = 'redline';
  /** Current wave number in Endless Waves holdout mode. */
  holdoutWave = 0;
  private nextHoldoutAt = 42;
  time = 0;
  fogSerial = 0;

  private nextId = 1;
  private blocked: Uint8Array;
  private lastFog = -1;
  private fogDirty = true;
  private lastAlert = -100;
  private lastIdleAlert = -100;
  private nextRelicAt = RELIC_FIRST_SPAWN;
  private relicCycle = 0;
  private solarTieBias = 0;
  private focusMarks: [{ targetId: number; until: number } | null, { targetId: number; until: number } | null] = [null, null];
  /** Player kilns. Umbra is not gated, so index 1 stays empty unless a test sets it. */
  private kilnFire: [KilnFire | null, KilnFire | null] = [null, null];
  private spawnSalt = 0;
  private gridSerial = 0;
  private uploadedSerial = -1;
  private nativeGen = -1;
  /** Fast O(1) lookups — kept in sync by addUnit / addBuilding / cullUnits / constructor. */
  private readonly unitMap = new Map<number, Unit>();
  private readonly buildingMap = new Map<number, Building>();
  private readonly nodeMap = new Map<number, ResourceNode>();
  private readonly featureMap = new Map<number, MapFeature>();
  private readonly gatherCounts = new Map<number, number>();
  /** Reusable typed buffers for separation and motion integration (zero per-frame alloc in steady state). */
  private bufCap = 0;
  private sepAlive: Unit[] = [];
  private movList: Unit[] = [];
  private bufX = new Float32Array(0);
  private bufZ = new Float32Array(0);
  private bufRad = new Float32Array(0);
  private bufTx = new Float32Array(0);
  private bufTz = new Float32Array(0);
  private bufSx = new Float32Array(0);
  private bufSz = new Float32Array(0);
  private bufSpeed = new Float32Array(0);
  private bufOwner = new Int32Array(0);
  private bufSight = new Float32Array(0);
  private readonly nearEnemyById = new Map<number, Unit | null>();
  private nearEnemyReady = false;
  /** Dynamic O(N) spatial grid rebuilt each tick for nearestFoe queries. */
  private readonly foeCellSize: number;
  private readonly foeCols: number;
  private readonly foeRows: number;
  private readonly foeBuckets: [Unit[][], Unit[][]];
  private readonly foeDirtyBuckets: [number[], number[]] = [[], []];
  /** Hierarchical pathfinder used when map cells > DIRECT_NAV_CELLS. */
  private readonly hnav: HierarchicalNav | null;
  /** O(lit) fog tracking for large maps (> DIRECT_NAV_CELLS). */
  private readonly litCells: [number[], number[]] = [[], []];
  private fogFullReset = true;
  private readonly fogChanged: number[] = [];
  private fogMark: Uint8Array | null = null;
  private rngState = 1979;

  constructor(seed = 1979, mapId: MapId = 'shattered-mesa', twist: BoardTwist = 'classic', mapW?: number, mapH?: number) {
    this.rngState = (seed ^ 0x9e3779b9) >>> 0;
    this.boardTwist = twist;
    this.sandbox = mapId === 'sandbox-mesa';
    this.nextRelicAt = twist === 'relic-rush' ? 35 : this.sandbox ? 30 : RELIC_FIRST_SPAWN;
    const defaultSize = mapId === 'grand-frontier' ? 512 : MAP_W;
    const w = mapW ?? defaultSize;
    const h = mapH ?? mapW ?? defaultSize;
    this.map = generateMap(seed, mapId, w, h);
    this.fog = [new Uint8Array(w * h), new Uint8Array(w * h)];
    this.obelisk = { x: w / 2, z: h / 2, charge: 0, owner: null, surgeIn: 25, contested: false };
    this.hnav = w * h > DIRECT_NAV_CELLS ? new HierarchicalNav(w, h) : null;
    if (this.hnav) this.fogMark = new Uint8Array(w * h);
    this.foeCellSize = w <= 40 ? 5 : 8;
    this.foeCols = Math.max(1, Math.ceil(w / this.foeCellSize));
    this.foeRows = Math.max(1, Math.ceil(h / this.foeCellSize));
    const bucketCount = this.foeCols * this.foeRows;
    this.foeBuckets = [
      Array.from({ length: bucketCount }, () => []),
      Array.from({ length: bucketCount }, () => []),
    ];
    this.blocked = this.map.terrainBlocked.slice();
    const rich = twist === 'rich-shards';
    const endless = twist === 'endless-waves';
    for (const site of this.map.sites.nodes) {
      const amt = rich ? site.amount * 2 : site.amount;
      const node: ResourceNode = {
        id: this.nextId++,
        kind: site.kind,
        cx: site.x,
        cz: site.z,
        amount: amt,
        initial: amt,
      };
      this.nodes.push(node);
      this.nodeMap.set(node.id, node);
    }
    for (const site of this.map.sites.features) {
      const stat = MAP_FEATURE_STATS[site.kind];
      const feat: MapFeature = {
        id: this.nextId++,
        kind: site.kind,
        cx: site.cx,
        cz: site.cz,
        hp: stat.hp,
        hpMax: stat.hp,
        harvestLeft: stat.harvestTime,
        harvestTotal: stat.harvestTime,
        active: true,
        respawnLeft: 0,
      };
      this.features.push(feat);
      this.featureMap.set(feat.id, feat);
    }
    this.addBuilding(0, 'foundry', this.map.sites.playerFoundry.x, this.map.sites.playerFoundry.z, 0);
    if (!this.sandbox && !endless) {
      this.addBuilding(1, 'foundry', this.map.sites.aiFoundry.x, this.map.sites.aiFoundry.z, 0);
    } else if (this.sandbox) {
      this.players[0].shard = 500;
      this.players[0].flux = 250;
      this.players[0].cinder = 250;
    }
    if (rich) {
      this.players[0].shard += 150;
      this.players[0].flux += 80;
      this.players[1].shard += 150;
      this.players[1].flux += 80;
    }
    this.tethers = generateTetherBridges(this.map.heights, this.map.terrainBlocked, this.map.mapId, this.map.sites, this.map.w, this.map.h);
    this.rebuildBlocked();
    this.spawnStartingCouriers(0);
    if (!this.sandbox && !endless) this.spawnStartingCouriers(1);
    this.updateFog(true);
    this.bootEconomy(0);
    if (!this.sandbox && !endless) this.bootEconomy(1);
    this.initObelisk();
  }

  private initObelisk(): void {
    const w = this.map.w;
    const h = this.map.h;
    const cx = Math.floor(w / 2);
    const cz = Math.floor(h / 2);
    let ox = cx + 0.5;
    let oz = cz + 0.5;
    if (this.blocked[cz * w + cx] !== 0) {
      outer: for (let r = 1; r <= 6; r++) {
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            const tx = cx + dx;
            const tz = cz + dz;
            if (tx > 2 && tz > 2 && tx < w - 2 && tz < h - 2 && this.blocked[tz * w + tx] === 0) {
              ox = tx + 0.5;
              oz = tz + 0.5;
              break outer;
            }
          }
        }
      }
    }
    this.obelisk = { x: ox, z: oz, charge: 0, owner: null, surgeIn: 25, contested: false };
  }

  private updatePowers(dt: number): void {
    for (const owner of [0, 1] as const) {
      if (this.scanCooldown[owner] > 0) this.scanCooldown[owner] = Math.max(0, this.scanCooldown[owner] - dt);
      if (this.overchargeCooldown[owner] > 0) this.overchargeCooldown[owner] = Math.max(0, this.overchargeCooldown[owner] - dt);
      if (this.dropCooldown[owner] > 0) this.dropCooldown[owner] = Math.max(0, this.dropCooldown[owner] - dt);
      if (this.doctrinePowerCooldown[owner] > 0) this.doctrinePowerCooldown[owner] = Math.max(0, this.doctrinePowerCooldown[owner] - dt);
      const fpc = this.fpCooldown[owner];
      for (const k of ['spire', 'orbital', 'unit', 'laser', 'mortar'] as const) {
        if (fpc[k] > 0) fpc[k] = Math.max(0, fpc[k] - dt);
      }
    }
    for (let i = this.aegisDomes.length - 1; i >= 0; i--) {
      const dome = this.aegisDomes[i]!;
      dome.left -= dt;
      if (dome.left <= 0) {
        this.aegisDomes.splice(i, 1);
        continue;
      }
      const r2 = dome.radius * dome.radius;
      for (const u of this.units) {
        if (!u.alive || u.owner !== dome.owner || u.hp >= u.hpMax) continue;
        const dx = u.x - dome.x;
        const dz = u.z - dome.z;
        if (dx * dx + dz * dz <= r2) u.hp = Math.min(u.hpMax, u.hp + DOME_UNIT_HEAL * dt);
      }
      for (const b of this.buildings) {
        if (!b.alive || b.owner !== dome.owner || b.buildLeft > 0) continue;
        const st = BUILDING_STATS[b.kind];
        if (b.hp >= st.hp) continue;
        const dx = b.cx + st.w / 2 - dome.x;
        const dz = b.cz + st.h / 2 - dome.z;
        if (dx * dx + dz * dz <= r2) b.hp = Math.min(st.hp, b.hp + DOME_BUILDING_HEAL * dt);
      }
    }
    for (let i = this.pendingDrops.length - 1; i >= 0; i--) {
      const drop = this.pendingDrops[i]!;
      drop.left -= dt;
      if (drop.left > 0) continue;
      this.pendingDrops.splice(i, 1);
      this.landDrop(drop.owner, drop.x, drop.z, drop.fire);
    }
    for (let i = this.scanFlares.length - 1; i >= 0; i--) {
      this.scanFlares[i].left -= dt;
      if (this.scanFlares[i].left <= 0) {
        this.scanFlares.splice(i, 1);
        this.fogDirty = true;
      }
    }
    for (const u of this.units) {
      if (u.stunLeft && u.stunLeft > 0) u.stunLeft = Math.max(0, u.stunLeft - dt);
      if (u.overchargeLeft && u.overchargeLeft > 0) {
        u.overchargeLeft = Math.max(0, u.overchargeLeft - dt);
        if (u.attackT > 0) u.attackT = Math.max(0, u.attackT - dt * 0.3);
      }
    }
    for (const b of this.buildings) {
      if (b.stunLeft && b.stunLeft > 0) b.stunLeft = Math.max(0, b.stunLeft - dt);
    }
  }

  fpBlock(owner: Owner, mode: FpActionMode): string | null {
    const cd = this.fpCooldown[owner][mode];
    if (cd > 0) return `${mode} cooling (${Math.ceil(cd)}s).`;
    const cost = FP_COSTS[mode];
    const stock = this.players[owner];
    if (cost.shard && stock.shard < cost.shard) return `Need ${cost.shard} ${RESOURCE_LABEL.shard}.`;
    if (cost.flux && stock.flux < cost.flux) return `Need ${cost.flux} ${RESOURCE_LABEL.flux}.`;
    if (cost.cinder && stock.cinder < cost.cinder) return `Need ${cost.cinder} ${RESOURCE_LABEL.cinder}.`;
    return null;
  }

  beginFpAction(owner: Owner, mode: FpActionMode): { ok: boolean; reason?: string } {
    const blocked = this.fpBlock(owner, mode);
    if (blocked) return { ok: false, reason: blocked };
    const cost = FP_COSTS[mode];
    const stock = this.players[owner];
    if (cost.shard) stock.shard -= cost.shard;
    if (cost.flux) stock.flux -= cost.flux;
    if (cost.cinder) stock.cinder -= cost.cinder;
    this.fpCooldown[owner][mode] = FP_COOLDOWNS[mode];
    return { ok: true };
  }

  fpStrikeHit(
    owner: Owner,
    opts: {
      x: number;
      z: number;
      radius: number;
      unitDmg: number;
      buildingDmg: number;
      weapon: FpWeaponKind;
      sx?: number;
      sz?: number;
      crit?: boolean;
      stunSec?: number;
      chainRange?: number;
      chainFrac?: number;
    },
  ): { hits: number; kills: number; totalDmg: number } {
    const tx = Math.max(0.5, Math.min(this.map.w - 0.5, opts.x));
    const tz = Math.max(0.5, Math.min(this.map.h - 0.5, opts.z));
    const sx = opts.sx ?? tx;
    const sz = opts.sz ?? tz;
    let hits = 0;
    let kills = 0;
    let totalDmg = 0;
    const hitUnits: Unit[] = [];

    if (opts.radius <= 0) {
      let bestU: Unit | null = null;
      let bestD = 1.4;
      for (const u of this.units) {
        if (!u.alive || u.owner === owner) continue;
        const d = Math.hypot(u.x - tx, u.z - tz);
        if (d < bestD) {
          bestD = d;
          bestU = u;
        }
      }
      if (bestU) {
        const dmg = opts.unitDmg * (opts.weapon === 'orbitalCannon' && UNIT_STATS[bestU.kind].flying ? 1.5 : 1);
        const before = bestU.alive;
        this.damage(bestU, dmg, null, owner);
        if (opts.stunSec && bestU.alive) bestU.stunLeft = Math.max(bestU.stunLeft ?? 0, opts.stunSec);
        if (before && !bestU.alive) kills++;
        hits++;
        totalDmg += dmg;
        hitUnits.push(bestU);
      } else {
        for (const b of this.buildings) {
          if (!b.alive || b.owner === owner) continue;
          const st = BUILDING_STATS[b.kind];
          if (tx >= b.cx - 0.5 && tx <= b.cx + st.w + 0.5 && tz >= b.cz - 0.5 && tz <= b.cz + st.h + 0.5) {
            const before = b.alive;
            this.damage(b, opts.buildingDmg, null, owner);
            if (opts.stunSec && b.alive) b.stunLeft = Math.max(b.stunLeft ?? 0, opts.stunSec);
            if (before && !b.alive) kills++;
            hits++;
            totalDmg += opts.buildingDmg;
            break;
          }
        }
      }
    } else {
      const r2 = opts.radius * opts.radius;
      for (const u of this.units) {
        if (!u.alive || u.owner === owner) continue;
        const dx = u.x - tx;
        const dz = u.z - tz;
        if (dx * dx + dz * dz > r2) continue;
        const dmg = opts.unitDmg * (opts.weapon === 'orbitalCannon' && UNIT_STATS[u.kind].flying ? 1.5 : 1);
        const before = u.alive;
        this.damage(u, dmg, null, owner);
        if (opts.stunSec && u.alive) u.stunLeft = Math.max(u.stunLeft ?? 0, opts.stunSec);
        if (before && !u.alive) kills++;
        hits++;
        totalDmg += dmg;
        hitUnits.push(u);
      }
      for (const b of this.buildings) {
        if (!b.alive || b.owner === owner) continue;
        const st = BUILDING_STATS[b.kind];
        const bx = b.cx + st.w / 2;
        const bz = b.cz + st.h / 2;
        const pad = Math.max(st.w, st.h) * 0.5;
        if (Math.hypot(bx - tx, bz - tz) <= opts.radius + pad) {
          const before = b.alive;
          this.damage(b, opts.buildingDmg, null, owner);
          if (opts.stunSec && b.alive) b.stunLeft = Math.max(b.stunLeft ?? 0, opts.stunSec);
          if (before && !b.alive) kills++;
          hits++;
          totalDmg += opts.buildingDmg;
        }
      }
    }

    if (opts.chainRange && hitUnits.length > 0) {
      const src = hitUnits[0]!;
      const arcDmg = opts.unitDmg * (opts.chainFrac ?? 0.55);
      let bounced = 0;
      for (const other of this.units) {
        if (bounced >= 2) break;
        if (!other.alive || other.owner === owner || hitUnits.includes(other)) continue;
        if (Math.hypot(other.x - src.x, other.z - src.z) <= opts.chainRange) {
          const before = other.alive;
          this.damage(other, arcDmg, null, owner);
          if (before && !other.alive) kills++;
          hits++;
          totalDmg += arcDmg;
          bounced++;
          this.events.push({
            type: 'fpHit',
            owner,
            weapon: opts.weapon,
            sx: src.x,
            sz: src.z,
            tx: other.x,
            tz: other.z,
            radius: 0,
            dmg: arcDmg,
            kills: before && !other.alive ? 1 : 0,
          });
        }
      }
    }

    this.events.push({
      type: 'fpHit',
      owner,
      weapon: opts.weapon,
      sx,
      sz,
      tx,
      tz,
      radius: opts.radius,
      dmg: totalDmg,
      kills,
      crit: opts.crit,
      stun: !!(opts.stunSec && opts.stunSec > 0 && hits > 0),
    });
    return { hits, kills, totalDmg };
  }

  fpSkydronePulse(owner: Owner, unitId: number): { ok: boolean; affected: number } {
    const src = this.unitById(unitId);
    if (!src || !src.alive || src.owner !== owner) return { ok: false, affected: 0 };
    const radius = 7.5;
    const r2 = radius * radius;
    let affected = 0;
    for (const u of this.units) {
      if (!u.alive || u.owner !== owner) continue;
      const dx = u.x - src.x;
      const dz = u.z - src.z;
      if (dx * dx + dz * dz <= r2) {
        u.hp = Math.min(u.hpMax, u.hp + 18);
        u.overchargeLeft = Math.max(u.overchargeLeft ?? 0, 4.0);
        affected++;
      }
    }
    this.events.push({ type: 'fpPulse', owner, x: src.x, z: src.z, radius, affected });
    return { ok: true, affected };
  }

  movePilotedUnit(unitId: number, dx: number, dz: number, yaw: number, dt: number): void {
    const unit = this.unitById(unitId);
    if (!unit || !unit.alive) return;
    unit.yaw = yaw;
    if (Math.abs(dx) < 1e-4 && Math.abs(dz) < 1e-4) return;
    const speed = this.effectiveSpeed(unit) * 1.15;
    const len = Math.hypot(dx, dz) || 1;
    const nx = Math.max(1.2, Math.min(this.map.w - 1.2, unit.x + (dx / len) * speed * dt));
    const nz = Math.max(1.2, Math.min(this.map.h - 1.2, unit.z + (dz / len) * speed * dt));
    if (UNIT_STATS[unit.kind].flying || this.isWalkable(Math.floor(nx), Math.floor(nz))) {
      unit.x = nx;
      unit.z = nz;
      unit.order = null;
      unit.path = [];
      unit.anim = 'walk';
      this.fogDirty = true;
    }
  }

  /** Tactical Sunstone power: reveal fog over a 7.5m radius for 12 seconds. */
  castScan(owner: Owner, x: number, z: number): { ok: boolean; reason?: string } {
    if (this.scanCooldown[owner] > 0) return { ok: false, reason: `Scan cooling (${Math.ceil(this.scanCooldown[owner])}s).` };
    const cost = 35;
    if (this.players[owner].cinder < cost) return { ok: false, reason: `Need ${cost} ${RESOURCE_LABEL.cinder}.` };
    this.players[owner].cinder -= cost;
    this.scanCooldown[owner] = 30;
    const tx = Math.max(2, Math.min(this.map.w - 2, x));
    const tz = Math.max(2, Math.min(this.map.h - 2, z));
    this.scanFlares.push({ owner, x: tx, z: tz, left: 12 });
    this.fogDirty = true;
    this.updateFog(true);
    this.events.push({ type: 'scanFlare', owner, x: tx, z: tz });
    return { ok: true };
  }

  /** Tactical Sunstone power: boost move (+25%) & fire rate (+30%) for friendly units in 6.5m for 8s. */
  castOvercharge(owner: Owner, x: number, z: number): { ok: boolean; reason?: string } {
    if (this.overchargeCooldown[owner] > 0) {
      return { ok: false, reason: `Overcharge cooling (${Math.ceil(this.overchargeCooldown[owner])}s).` };
    }
    const cost = 45;
    if (this.players[owner].cinder < cost) return { ok: false, reason: `Need ${cost} ${RESOURCE_LABEL.cinder}.` };
    let count = 0;
    for (const u of this.units) {
      if (!u.alive || u.owner !== owner) continue;
      if (Math.hypot(u.x - x, u.z - z) <= 6.5) {
        u.overchargeLeft = 8;
        count++;
      }
    }
    if (count === 0) return { ok: false, reason: 'No friendly units in range.' };
    this.players[owner].cinder -= cost;
    this.overchargeCooldown[owner] = 35;
    this.events.push({ type: 'overcharge', owner, x, z, count });
    return { ok: true };
  }

  dropBlock(owner: Owner): string | null {
    if (this.dropCooldown[owner] > 0) return `Drop-pod cooling (${Math.ceil(this.dropCooldown[owner])}s).`;
    if (!this.buildings.some((b) => b.alive && b.owner === owner && b.kind === 'armory' && b.buildLeft <= 0)) {
      return 'Needs a finished Armory.';
    }
    const fire = this.kilnFire[owner];
    if (!fire) return 'Choose a doctrine first.';
    const squad = dropSquadFor(fire);
    if (this.unitUsed(owner) + squad.count > MAX_UNITS_PER_PLAYER) {
      return `Unit limit reached (${MAX_UNITS_PER_PLAYER}).`;
    }
    if (this.crewUsed(owner) + squad.crew > this.crewMax(owner)) {
      return 'Crew limit — an Armory or Forward Outpost raises it.';
    }
    const stock = this.players[owner];
    if (stock.shard < DROP_COST.shard) return `Need ${DROP_COST.shard} ${RESOURCE_LABEL.shard}.`;
    if (stock.flux < DROP_COST.flux) return `Need ${DROP_COST.flux} ${RESOURCE_LABEL.flux}.`;
    return null;
  }

  /** Plant a drop-pod beacon. Reinforcements land after the orbital streak. */
  castDropPod(owner: Owner, x: number, z: number): { ok: boolean; reason?: string } {
    const blocked = this.dropBlock(owner);
    if (blocked) return { ok: false, reason: blocked };
    const fire = this.kilnFire[owner]!;
    this.players[owner].shard -= DROP_COST.shard;
    this.players[owner].flux -= DROP_COST.flux;
    this.dropCooldown[owner] = DROP_COOLDOWN;
    const tx = Math.max(1.2, Math.min(this.map.w - 1.2, x));
    const tz = Math.max(1.2, Math.min(this.map.h - 1.2, z));
    this.pendingDrops.push({ owner, x: tx, z: tz, left: DROP_DELAY, fire });
    this.events.push({ type: 'dropBeacon', owner, x: tx, z: tz });
    return { ok: true };
  }

  private landDrop(owner: Owner, x: number, z: number, fire: KilnFire): void {
    const squad = dropSquadFor(fire);
    let spawned = 0;
    for (let i = 0; i < squad.count; i++) {
      if (this.unitCount(owner) >= MAX_UNITS_PER_PLAYER) break;
      if (this.crewUsed(owner) + UNIT_STATS[squad.kind].crew > this.crewMax(owner)) break;
      const ang = (i / squad.count) * Math.PI * 2;
      const spot = this.openDropSpot(x + Math.cos(ang) * 0.7, z + Math.sin(ang) * 0.7);
      const unit = this.addUnit(owner, squad.kind, spot.x, spot.z);
      unit.order = { type: 'move', x: spot.x, z: spot.z, attackMove: squad.kind !== 'courier' };
      spawned++;
    }
    this.events.push({ type: 'dropImpact', owner, x, z, count: spawned });
  }

  private openDropSpot(x: number, z: number): { x: number; z: number } {
    const tryAt = (sx: number, sz: number) => {
      const cx = Math.max(0.6, Math.min(this.map.w - 0.6, sx));
      const cz = Math.max(0.6, Math.min(this.map.h - 0.6, sz));
      const gx = Math.floor(cx);
      const gz = Math.floor(cz);
      if (this.blocked[gz * this.map.w + gx] === 0) return { x: cx, z: cz };
      return null;
    };
    return tryAt(x, z) ?? tryAt(x + 1, z) ?? tryAt(x - 1, z) ?? tryAt(x, z + 1) ?? { x, z };
  }

  /** Check why this player's locked doctrine signature power cannot be cast yet. */
  doctrinePowerBlock(owner: Owner): string | null {
    if (this.doctrinePowerCooldown[owner] > 0) {
      return `Doctrine power cooling (${Math.ceil(this.doctrinePowerCooldown[owner])}s).`;
    }
    if (!this.buildings.some((b) => b.alive && b.owner === owner && b.kind === 'armory' && b.buildLeft <= 0)) {
      return 'Needs a finished Armory.';
    }
    const fire = this.kilnFire[owner];
    if (!fire) return 'Choose a doctrine first.';
    const cost = doctrinePowerCost(fire);
    const stock = this.players[owner];
    if (stock.shard < cost.shard) return `Need ${cost.shard} ${RESOURCE_LABEL.shard}.`;
    if (stock.flux < cost.flux) return `Need ${cost.flux} ${RESOURCE_LABEL.flux}.`;
    if (stock.cinder < cost.cinder) return `Need ${cost.cinder} ${RESOURCE_LABEL.cinder}.`;
    return null;
  }

  /**
   * Cast the locked Armory doctrine's signature power (mutually exclusive):
   * - Breach (`lance`): **Rail Barrage** (precision orbital strike)
   * - Bulwark (`plate`): **Aegis Dome** (protective healing dome)
   */
  castDoctrinePower(owner: Owner, x: number, z: number): { ok: boolean; kind?: DoctrinePowerKind; reason?: string } {
    const blocked = this.doctrinePowerBlock(owner);
    if (blocked) return { ok: false, reason: blocked };
    const fire = this.kilnFire[owner]!;
    const kind = doctrinePowerFor(fire);
    const cost = fire === 'plate' ? DOME_COST : BARRAGE_COST;
    const stock = this.players[owner];
    stock.shard -= cost.shard;
    stock.flux -= cost.flux;
    stock.cinder -= cost.cinder;
    this.doctrinePowerCooldown[owner] = DOCTRINE_POWER_COOLDOWN;
    this.stats.doctrinePowersCast[owner] += 1;

    const tx = Math.max(1.5, Math.min(this.map.w - 1.5, x));
    const tz = Math.max(1.5, Math.min(this.map.h - 1.5, z));

    if (kind === 'barrage') {
      let hits = 0;
      const r2 = BARRAGE_RADIUS * BARRAGE_RADIUS;
      for (const u of this.units) {
        if (!u.alive || u.owner === owner) continue;
        const dx = u.x - tx;
        const dz = u.z - tz;
        if (dx * dx + dz * dz <= r2) {
          this.damage(u, BARRAGE_UNIT_DMG, null, owner);
          hits++;
        }
      }
      for (const b of this.buildings) {
        if (!b.alive || b.owner === owner) continue;
        const st = BUILDING_STATS[b.kind];
        if (distToRect(tx, tz, b.cx, b.cz, st.w, st.h) <= BARRAGE_RADIUS) {
          this.damage(b, BARRAGE_BUILDING_DMG, null, owner);
          hits++;
        }
      }
      this.events.push({ type: 'railBarrage', owner, x: tx, z: tz, hits });
      return { ok: true, kind };
    }

    this.aegisDomes = this.aegisDomes.filter((d) => d.owner !== owner);
    this.aegisDomes.push({ owner, x: tx, z: tz, left: DOME_DURATION, radius: DOME_RADIUS });
    this.events.push({ type: 'aegisDome', owner, x: tx, z: tz, radius: DOME_RADIUS, duration: DOME_DURATION });
    return { ok: true, kind };
  }

  /** Check whether a tether bridge can be linked right now. */
  tetherBlock(owner: Owner, bridgeId: number): string | null {
    const bridge = this.tethers.find((b) => b.id === bridgeId);
    if (!bridge) return 'Missing tether anchor.';
    if (bridge.linked) return 'Tether bridge already linked.';
    const stock = this.players[owner];
    if (stock.shard < TETHER_COST.shard) return `Need ${TETHER_COST.shard} ${RESOURCE_LABEL.shard}.`;
    if (stock.flux < TETHER_COST.flux) return `Need ${TETHER_COST.flux} ${RESOURCE_LABEL.flux}.`;
    return null;
  }

  fieldTargetCooldown(kind: FieldTargetKind, id: number): number {
    return this.fieldCooldowns.get(`${kind}:${id}`) ?? 0;
  }

  private updateFieldEffects(dt: number): void {
    for (const [key, left] of this.fieldCooldowns) {
      if (left <= dt) this.fieldCooldowns.delete(key);
      else this.fieldCooldowns.set(key, left - dt);
    }
    for (let i = this.fuelGeysers.length - 1; i >= 0; i--) {
      const g = this.fuelGeysers[i]!;
      g.left -= dt;
      g.acc += dt * 4;
      if (g.acc >= 1) {
        const gain = Math.floor(g.acc);
        g.acc -= gain;
        this.players[g.owner].flux += gain;
      }
      if (g.left <= 0) this.fuelGeysers.splice(i, 1);
    }
  }

  private spawnBonusNode(kind: ResourceKind, x: number, z: number, amount: number): ResourceNode | null {
    const cx0 = Math.max(1, Math.min(this.map.w - 3, Math.floor(x - 0.5)));
    const cz0 = Math.max(1, Math.min(this.map.h - 3, Math.floor(z - 0.5)));
    for (let r = 0; r <= 4; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const cx = cx0 + dx;
          const cz = cz0 + dz;
          if (cx < 1 || cz < 1 || cx > this.map.w - 3 || cz > this.map.h - 3) continue;
          const overlaps =
            this.nodes.some((n) => n.amount > 0 && Math.abs(n.cx - cx) < 2 && Math.abs(n.cz - cz) < 2) ||
            this.buildings.some((b) => {
              if (!b.alive) return false;
              const st = BUILDING_STATS[b.kind];
              return cx < b.cx + st.w && cx + 2 > b.cx && cz < b.cz + st.h && cz + 2 > b.cz;
            });
          if (overlaps) continue;
          const node: ResourceNode = {
            id: this.nextId++,
            kind,
            cx,
            cz,
            amount,
            initial: amount,
          };
          this.nodes.push(node);
          this.nodeMap.set(node.id, node);
          this.rebuildBlocked();
          return node;
        }
      }
    }
    return null;
  }

  /** Apply real battlefield payoff from completing one of the 10 Environmental Field Drills. */
  applyFieldDrill(
    owner: Owner,
    drillId: FieldDrillId,
    targetKind: FieldTargetKind,
    targetId: number,
    x: number,
    z: number,
    score: number,
  ): { ok: boolean; effect: string; tier: string; spawnedNodeId?: number } {
    if (score < 20) {
      return { ok: false, effect: 'Field op incomplete — finish the action to claim the reward.', tier: 'none' };
    }
    const tier = score >= 100 ? 'beacon' : score >= 75 ? 'flare' : score >= 50 ? 'glow' : 'glint';
    this.fieldCooldowns.set(`${targetKind}:${targetId}`, FIELD_DRILL_COOLDOWN);
    const player = this.players[owner];
    let spawnedNodeId: number | undefined;
    let effect = '';

    switch (drillId) {
      case 'field-cut-bloom': {
        const feat = targetKind === 'feature' ? this.featureById(targetId) : undefined;
        if (feat && feat.active) {
          feat.active = false;
          feat.respawnLeft = 90;
        }
        const kinds: readonly CoreResourceKind[] = ['shard', 'flux', 'cinder'];
        const hash = Math.imul((this.rngState ^ targetId ^ Math.floor(this.time * 10) ^ score) >>> 0, 2654435761) >>> 0;
        this.rngState = (this.rngState + 0x6d2b79f5) >>> 0;
        const discovered = kinds[hash % kinds.length] ?? 'shard';
        const label = RESOURCE_LABEL[discovered];
        const node = this.spawnBonusNode(discovered, x, z, 280);
        spawnedNodeId = node?.id;
        player[discovered] += 25;
        if (!node) player[discovered] += 60;
        if (tier === 'beacon') player.shard += 15;
        effect = node
          ? `Brush cleared — hidden ${label} vein uncovered (+25 ${label})`
          : `Brush cleared — +85 ${label} salvaged`;
        break;
      }
      case 'field-plant-charges': {
        const kind: ResourceKind = Math.abs(targetId) % 2 === 0 ? 'shard' : 'cinder';
        const node = this.spawnBonusNode(kind, x, z, 320);
        spawnedNodeId = node?.id;
        player.shard += 40;
        player.cinder += 20;
        effect = node
          ? `Seam breached — bonus ${kind === 'shard' ? 'Crystal' : 'Alloy'} vein +40 Crystal / +20 Alloy`
          : '+90 Crystal / +20 Alloy blasted free';
        if (!node) player.shard += 50;
        break;
      }
      case 'field-dig-cache': {
        player.shard += 55;
        player.flux += 25;
        this.fieldGatherBoostUntil[owner] = Math.max(this.fieldGatherBoostUntil[owner], this.time) + 60;
        effect = 'Cache excavated — +55 Crystal / +25 Fuel & +35% gather (60s)';
        break;
      }
      case 'field-tap-vent': {
        this.fuelGeysers.push({ owner, x, z, left: 45, acc: 0 });
        player.flux += 15;
        effect = 'Vent capped — Fuel geyser active (+4 Fuel/s for 45s)';
        break;
      }
      case 'field-cipher-relic':
      case 'field-cipher-timing': {
        const node = targetKind === 'node' ? this.nodeById(targetId) : undefined;
        if (node && isRelicKind(node.kind) && node.amount > 0) {
          node.amount = 0;
          if (node.kind === 'prism') player.prism += 1;
          else player.geode += 1;
          player.shard += 60;
          effect = `Cipher cracked — +1 ${node.kind === 'prism' ? 'Prism' : 'Geode'} catalyst & +60 Crystal`;
        } else {
          if (this.obelisk.owner === owner) this.obelisk.charge = Math.min(1, this.obelisk.charge + 0.45);
          else if (this.obelisk.owner === null) {
            this.obelisk.owner = owner;
            this.obelisk.charge = 0.45;
          } else {
            this.obelisk.charge = Math.max(0, this.obelisk.charge - 0.45);
          }
          player.shard += 60;
          effect = 'Fusion cipher unlocked — +45% Core surge & +60 Crystal';
        }
        break;
      }
      case 'field-splice-warden': {
        const feat = targetKind === 'feature' ? this.featureById(targetId) : undefined;
        if (feat && feat.active) {
          feat.active = false;
          feat.respawnLeft = 120;
        }
        if (this.unitCount(owner) < MAX_UNITS_PER_PLAYER) {
          this.addUnit(owner, 'warden', Math.max(1.5, Math.min(this.map.w - 1.5, x)), Math.max(1.5, Math.min(this.map.h - 1.5, z)));
        }
        effect = 'Warden chassis spliced — friendly Aegis Warden online!';
        break;
      }
      case 'field-pop-rivets': {
        player.cinder += 35;
        player.flux += 30;
        this.doctrinePowerCooldown[owner] = Math.max(0, this.doctrinePowerCooldown[owner] - 20);
        effect = 'Bulkhead cut — +35 Alloy / +30 Fuel & -20s Doctrine cooldown';
        break;
      }
      case 'field-weld-tether': {
        const bridge = this.tethers.find((b) => b.id === targetId && !b.linked) ?? this.tethers.find((b) => !b.linked);
        if (bridge) {
          bridge.linked = true;
          bridge.owner = owner;
          this.rebuildBlocked();
          const mx = (bridge.ax + bridge.bx) * 0.5;
          const mz = (bridge.az + bridge.bz) * 0.5;
          this.events.push({ type: 'tetherLinked', owner, bridgeId: bridge.id, x: mx, z: mz });
          player.shard += 15;
          effect = 'Anchor welded — Tether Bridge linked free (+15 Crystal)';
        } else {
          player.shard += 45;
          effect = 'Anchor reinforced — +45 Crystal salvage';
        }
        break;
      }
      case 'field-seismic-stakes': {
        const tunnel = targetKind === 'tunnel' ? this.tunnels.find((t) => t.id === targetId && t.active) : undefined;
        if (tunnel) {
          tunnel.active = false;
          tunnel.progress = 0;
          player.shard += 45;
          effect = 'Breach collapsed — Brood tunnel sealed (+45 Crystal)';
        } else {
          const feat = targetKind === 'feature' ? this.featureById(targetId) : undefined;
          if (feat && feat.active) {
            feat.active = false;
            feat.respawnLeft = 90;
          }
          player.shard += 45;
          player.cinder += 15;
          effect = 'Seismic charge fired — nest cleared (+45 Crystal / +15 Alloy)';
        }
        break;
      }
      case 'field-tune-dish': {
        this.scanFlares.push({ owner, x, z, left: 45 });
        this.updateFog(true);
        player.shard += 35;
        player.flux += 20;
        effect = 'Survey locked — 45s wide sector scan (+35 Crystal / +20 Fuel)';
        break;
      }
    }
    return { ok: true, effect, tier, spawnedNodeId };
  }

  /** Spend Crystal + Fuel to physically lock a tether bridge and open the flank span to pathing. */
  linkTether(owner: Owner, bridgeId: number): { ok: boolean; reason?: string } {
    const blocked = this.tetherBlock(owner, bridgeId);
    if (blocked) return { ok: false, reason: blocked };
    const bridge = this.tethers.find((b) => b.id === bridgeId)!;
    this.players[owner].shard -= TETHER_COST.shard;
    this.players[owner].flux -= TETHER_COST.flux;
    bridge.linked = true;
    bridge.owner = owner;
    this.rebuildBlocked();
    const mx = (bridge.ax + bridge.bx) * 0.5;
    const mz = (bridge.az + bridge.bz) * 0.5;
    this.events.push({ type: 'tetherLinked', owner, bridgeId: bridge.id, x: mx, z: mz });
    return { ok: true };
  }

  /** Launch a subterranean Varn Brood tunnel heading toward `(targetX, targetZ)`. */
  spawnBroodTunnel(targetX?: number, targetZ?: number, duration = TUNNEL_DURATION): BroodTunnel {
    const aiRig = this.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'foundry');
    const playerRig = this.buildings.find((b) => b.alive && b.owner === 0 && b.kind === 'foundry');
    const startX = aiRig ? aiRig.cx + 1.5 : this.map.w - 6.5;
    const startZ = aiRig ? aiRig.cz + 1.5 : this.map.h - 6.5;
    const rawTx = targetX ?? (playerRig ? playerRig.cx + 6.5 : 13);
    const rawTz = targetZ ?? (playerRig ? playerRig.cz + 6.5 : 13);
    const tx = Math.max(3, Math.min(this.map.w - 3, rawTx));
    const tz = Math.max(3, Math.min(this.map.h - 3, rawTz));
    const tunnel: BroodTunnel = {
      id: this.nextTunnelId++,
      startX,
      startZ,
      targetX: tx,
      targetZ: tz,
      x: startX,
      z: startZ,
      progress: 0,
      duration: Math.max(2, duration),
      active: true,
      surfaced: false,
    };
    this.tunnels.push(tunnel);
    this.events.push({ type: 'tunnelWarning', tunnelId: tunnel.id, x: tunnel.x, z: tunnel.z, targetX: tx, targetZ: tz });
    return tunnel;
  }

  private updateTunnels(dt: number): void {
    if (!this.sandbox && !this.pauseTunnels && this.rival === 'varn' && this.time >= this.nextTunnelAt) {
      const liveCount = this.tunnels.filter((t) => t.active).length;
      if (liveCount < 1 && this.buildings.some((b) => b.alive && b.owner === 1 && b.kind === 'foundry')) {
        this.spawnBroodTunnel();
      }
      this.nextTunnelAt = this.time + TUNNEL_INTERVAL;
    }
    for (let i = this.tunnels.length - 1; i >= 0; i--) {
      const tunnel = this.tunnels[i]!;
      if (!tunnel.active) {
        this.tunnels.splice(i, 1);
        continue;
      }
      tunnel.progress = Math.min(1, tunnel.progress + dt / tunnel.duration);
      const pos = tunnelPointAt(tunnel);
      tunnel.x = pos.x;
      tunnel.z = pos.z;
      if (tunnel.progress < 1) continue;
      tunnel.active = false;
      tunnel.surfaced = true;
      let count = 0;
      for (let k = 0; k < 2; k++) {
        if (this.unitCount(1) >= MAX_UNITS_PER_PLAYER) break;
        if (this.crewUsed(1) + UNIT_STATS.dart.crew > this.crewMax(1)) break;
        const spot = this.openDropSpot(tunnel.targetX + (k === 0 ? -0.6 : 0.6), tunnel.targetZ + (k === 0 ? -0.4 : 0.4));
        const unit = this.addUnit(1, 'dart', spot.x, spot.z);
        unit.order = { type: 'move', x: tunnel.targetX, z: tunnel.targetZ, attackMove: true };
        count++;
      }
      this.events.push({ type: 'tunnelBreach', tunnelId: tunnel.id, x: tunnel.targetX, z: tunnel.targetZ, count });
      this.tunnels.splice(i, 1);
    }
  }

  /** Attack-move the selection along a drawn flank curve. */
  commandArc(owner: Owner, unitIds: number[], points: readonly MapPoint[]): { ok: boolean; reason?: string } {
    const path = simplifyArc(points);
    if (path.length < 2) return { ok: false, reason: 'Draw a longer arc.' };
    const valid: Unit[] = [];
    for (const id of unitIds) {
      const unit = this.unitById(id);
      if (unit && unit.alive && unit.owner === owner) valid.push(unit);
    }
    if (!valid.length) return { ok: false, reason: 'Select a squad first.' };
    for (const unit of valid) {
      unit.hold = false;
      unit.manualGather = false;
      unit.manualWait = false;
      const [first, ...rest] = path;
      unit.arcWaypoints = rest;
      unit.order = {
        type: 'move',
        x: first!.x,
        z: first!.z,
        attackMove: unit.kind !== 'courier',
      };
      this.clearPath(unit);
    }
    return { ok: true };
  }

  private updateObelisk(dt: number): void {
    const ob = this.obelisk;
    let c0 = 0;
    let c1 = 0;
    for (const u of this.units) {
      if (!u.alive || u.kind === 'courier') continue;
      if (Math.hypot(u.x - ob.x, u.z - ob.z) <= 4.5) {
        if (u.owner === 0) c0++;
        else c1++;
      }
    }
    ob.contested = c0 > 0 && c1 > 0;
    if (!ob.contested) {
      if (c0 > 0) {
        ob.charge = Math.min(100, ob.charge + dt * (10 + c0 * 2));
        if (ob.charge >= 100 && ob.owner !== 0) {
          ob.owner = 0;
          ob.surgeIn = 25;
          this.pushMilestone('Obelisk', 0, '#ffe066');
          this.events.push({ type: 'obeliskClaimed', owner: 0, x: ob.x, z: ob.z });
        }
      } else if (c1 > 0) {
        ob.charge = Math.max(-100, ob.charge - dt * (10 + c1 * 2));
        if (ob.charge <= -100 && ob.owner !== 1) {
          ob.owner = 1;
          ob.surgeIn = 25;
          this.pushMilestone(`${factionShort(1, this.rival)} Core`, 1, rivalProfile(this.rival).color);
          this.events.push({ type: 'obeliskClaimed', owner: 1, x: ob.x, z: ob.z });
        }
      } else if (ob.owner !== null) {
        // Slowly decay toward neutral (~55s unguarded) so the central Obelisk stays an active tug-of-war.
        const decay = dt * 1.8;
        if (ob.charge > 0) ob.charge = Math.max(0, ob.charge - decay);
        else if (ob.charge < 0) ob.charge = Math.min(0, ob.charge + decay);
        if (Math.abs(ob.charge) < 0.01) {
          ob.charge = 0;
          ob.owner = null;
        }
      }
    }
    if (ob.owner !== null) {
      ob.surgeIn -= dt;
      if (ob.surgeIn <= 0) {
        ob.surgeIn = 25;
        const stock = this.players[ob.owner];
        stock.shard += 45;
        stock.flux += 25;
        stock.cinder += 20;
        this.stats.obeliskSurges[ob.owner] += 1;
        this.events.push({ type: 'obeliskSurge', owner: ob.owner, x: ob.x, z: ob.z });
      }
    }
  }

  update(dt: number): void {
    this.events = [];
    if (this.winner !== null) return;
    const step = Math.min(Math.max(dt, 0), 0.05);
    this.time += step;
    this.rebuildFoeGrid();
    this.computeSeparation();
    this.updateSupportAuras(step);
    this.updateRelics();
    this.updateFeatures(step);
    this.updateObelisk(step);
    this.updatePowers(step);
    this.updateFieldEffects(step);
    this.updateTunnels(step);
    this.updateBuildings(step);
    for (const unit of this.units) {
      unit.moving = false;
      if (!unit.alive) {
        unit.deathT += step;
        unit.anim = 'death';
        continue;
      }
      this.stepUnit(unit, step);
    }
    this.syncGrid();
    this.flushPaths(Math.max(8, Math.ceil(this.units.length * 0.4)));
    this.applyMotion(step);
    this.updateFog(false);
    if (this.time >= this.nextSampleAt) {
      this.nextSampleAt = this.time + 15;
      this.sampleTimeline();
    }
    if (!this.sandbox && this.boardTwist === 'endless-waves' && this.winner === null && this.time >= this.nextHoldoutAt) {
      this.spawnHoldoutWave();
    }
    this.checkWin();
    this.cullUnits();
  }

  private spawnHoldoutWave(): void {
    const rig = this.buildings.find((b) => b.alive && b.owner === 0 && b.kind === 'foundry');
    if (!rig) return;
    this.holdoutWave += 1;
    this.nextHoldoutAt = this.time + Math.max(30, 50 - this.holdoutWave * 2);
    const sx = this.map.sites.aiFoundry.x + 1.5;
    const sz = this.map.sites.aiFoundry.z + 1.5;
    const tx = rig.cx + 1.5;
    const tz = rig.cz + 1.5;
    const total = Math.min(18, 3 + this.holdoutWave * 2);
    for (let i = 0; i < total; i++) {
      let kind: UnitKind = 'dart';
      if (this.holdoutWave >= 3 && i === 0) kind = 'bastion';
      else if (this.holdoutWave >= 2 && i % 4 === 1) kind = 'prism';
      else if (i % 3 === 2) kind = 'rampart';
      const ang = (i / Math.max(1, total)) * Math.PI * 2;
      const rad = 0.8 + (i % 3) * 0.55;
      if (this.unitCount(1) >= MAX_UNITS_PER_PLAYER) break;
      const px = Math.max(1.5, Math.min(this.map.w - 1.5, sx + Math.cos(ang) * rad));
      const pz = Math.max(1.5, Math.min(this.map.h - 1.5, sz + Math.sin(ang) * rad));
      const unit = this.addUnit(1, kind, px, pz);
      unit.order = { type: 'move', x: tx, z: tz, attackMove: true };
    }
    this.events.push({
      type: 'aiPush',
      x: sx,
      z: sz,
      temperament: this.holdoutWave >= 4 ? 'siege' : this.holdoutWave >= 2 ? 'balanced' : 'scout',
      wave: this.holdoutWave,
    });
  }

  private pushMilestone(label: string, owner: Owner | null, color: string): void {
    if (this.milestones.length >= 6) return;
    if (this.milestones.some((m) => m.label === label && Math.abs(m.t - this.time) < 20)) return;
    this.milestones.push({ t: Math.round(this.time), label, owner, color });
  }

  private sampleTimeline(): void {
    const score = (owner: Owner) => {
      let val = Math.round((this.players[owner].shard + this.players[owner].flux * 1.4 + this.players[owner].cinder * 1.4) * 0.08);
      for (const u of this.units) {
        if (!u.alive || u.owner !== owner) continue;
        val += u.kind === 'courier' ? 12 : u.kind === 'prism' || u.kind === 'bastion' || u.kind === 'warden' ? 45 : 24;
      }
      for (const b of this.buildings) {
        if (!b.alive || b.owner !== owner || b.kind === 'foundry') continue;
        val += b.buildLeft <= 0 ? 35 : 12;
      }
      if (this.obelisk.owner === owner) val += 30;
      return val;
    };
    this.timeline.push({ t: Math.round(this.time), lumen: score(0), umbra: score(1) });
    if (this.timeline.length > 48) this.timeline.shift();
  }

  crewUsed(owner: Owner): number {
    let n = 0;
    for (const unit of this.units) {
      if (unit.alive && unit.owner === owner) n += UNIT_STATS[unit.kind].crew;
    }
    for (const building of this.buildings) {
      if (!building.alive || building.owner !== owner) continue;
      for (const item of building.queue) n += UNIT_STATS[item.kind].crew;
    }
    return n;
  }

  unitCount(owner: Owner): number {
    let n = 0;
    for (const unit of this.units) {
      if (unit.alive && unit.owner === owner) n++;
    }
    return n;
  }

  unitUsed(owner: Owner): number {
    let n = 0;
    for (const unit of this.units) {
      if (unit.alive && unit.owner === owner) n++;
    }
    for (const building of this.buildings) {
      if (!building.alive || building.owner !== owner) continue;
      n += building.queue.length;
    }
    return n;
  }

  buildingCount(owner: Owner): number {
    let n = 0;
    for (const building of this.buildings) {
      if (building.alive && building.owner === owner) n++;
    }
    return n;
  }

  crewMax(owner: Owner): number {
    let n = 0;
    for (const building of this.buildings) {
      if (building.alive && building.owner === owner && building.buildLeft <= 0) {
        n += BUILDING_STATS[building.kind].crew;
      }
    }
    return Math.min(MAX_CREW_PER_PLAYER, n);
  }

  sampleHeight(x: number, z: number): number {
    return sampleHeight(this.map.heights, x, z, this.map.w, this.map.h);
  }

  surfaceAt(x: number, z: number): number {
    const gx = Math.max(0, Math.min(this.map.w - 1, Math.floor(x)));
    const gz = Math.max(0, Math.min(this.map.h - 1, Math.floor(z)));
    return this.map.surfaces[gz * this.map.w + gx] ?? 0;
  }

  isWalkable(x: number, z: number): boolean {
    if (x < 0 || z < 0 || x >= this.map.w || z >= this.map.h) return false;
    return this.blocked[z * this.map.w + x] === 0;
  }

  fogAt(owner: Owner, x: number, z: number): number {
    const cx = Math.floor(x);
    const cz = Math.floor(z);
    if (cx < 0 || cz < 0 || cx >= this.map.w || cz >= this.map.h) return 0;
    return this.fog[owner][cz * this.map.w + cx];
  }

  cellVisible(owner: Owner, x: number, z: number): boolean {
    return this.fogAt(owner, x, z) === FOG_VISIBLE;
  }

  /** Reveal the entire mesa for `owner` (developer/sandbox helper). */
  revealAll(owner: Owner): void {
    this.fog[owner].fill(FOG_VISIBLE);
    this.litCells[owner].length = 0;
    if (owner === 0) {
      this.fogFullReset = true;
      this.fogChanged.length = 0;
    }
    this.fogDirty = false;
    this.fogSerial++;
    this.refreshGhosts();
  }

  /** Returns fog-of-war cell diffs for owner 0 since the previous call (used by GPU DataTexture fog). */
  consumeFogChanges(): { full: boolean; cells: number[] } {
    if (this.fogFullReset) {
      this.fogFullReset = false;
      this.fogChanged.length = 0;
      return { full: true, cells: [] };
    }
    const cells = this.fogChanged.slice();
    this.fogChanged.length = 0;
    return { full: false, cells };
  }

  footprintVisible(owner: Owner, cx: number, cz: number, w: number, h: number): boolean {
    for (let z = cz; z < cz + h; z++) {
      for (let x = cx; x < cx + w; x++) {
        if (this.fogAt(owner, x, z) === FOG_VISIBLE) return true;
      }
    }
    return false;
  }

  footprintExplored(owner: Owner, cx: number, cz: number, w: number, h: number): boolean {
    for (let z = cz; z < cz + h; z++) {
      for (let x = cx; x < cx + w; x++) {
        if (this.fogAt(owner, x, z) === 0) return false;
      }
    }
    return true;
  }

  placementError(owner: Owner, kind: BuildingKind, cx: number, cz: number): string | null {
    const stat = BUILDING_STATS[kind];
    if (!stat.placeable) return 'That structure is not built by hand.';
    if (this.buildingCount(owner) >= MAX_BUILDINGS_PER_PLAYER) {
      return `Building limit reached (${MAX_BUILDINGS_PER_PLAYER}).`;
    }
    if (cx < 0 || cz < 0 || cx + stat.w > this.map.w || cz + stat.h > this.map.h) return 'Off the mesa.';
    for (let z = cz; z < cz + stat.h; z++) {
      for (let x = cx; x < cx + stat.w; x++) {
        if (this.map.terrainBlocked[z * this.map.w + x]) return 'Ground is too steep.';
        if (this.structureAt(x, z)) return 'Blocked.';
      }
    }
    if (!this.footprintExplored(owner, cx, cz, stat.w, stat.h)) return 'Unexplored ground.';
    for (const unit of this.units) {
      if (!unit.alive) continue;
      const ux = Math.floor(unit.x);
      const uz = Math.floor(unit.z);
      if (ux >= cx && ux < cx + stat.w && uz >= cz && uz < cz + stat.h) return 'A unit is standing there.';
    }
    const stock = this.players[owner];
    if (!canAfford(stock, stat)) return 'Not enough resources.';
    return null;
  }

  place(owner: Owner, kind: BuildingKind, cx: number, cz: number, assistants: number[] = []): { ok: boolean; reason?: string; id?: number } {
    const reason = this.placementError(owner, kind, cx, cz);
    if (reason) return { ok: false, reason };
    const stat = BUILDING_STATS[kind];
    spendCost(this.players[owner], stat);
    const building = this.addBuilding(owner, kind, cx, cz, stat.build);
    this.rebuildBlocked();
    this.fogDirty = true;
    for (const id of assistants) {
      const unit = this.unitById(id);
      if (!unit || !unit.alive || unit.owner !== owner || unit.kind !== 'courier') continue;
      unit.order = { type: 'build', buildingId: building.id };
      unit.hold = false;
      this.clearPath(unit);
    }
    return { ok: true, id: building.id };
  }

  /**
   * Why this unit cannot be queued, or null when `train` would succeed.
   * The same sentence is shown on the Make button and in the toast.
   */
  trainBlock(owner: Owner, kind: UnitKind): string | null {
    const stat = UNIT_STATS[kind];
    if (stat.foundOnly) return 'Found only on the mesa.';
    const label = BUILDING_STATS[stat.builtAt].label;
    const halls = this.buildings.filter((b) => b.alive && b.owner === owner && b.kind === stat.builtAt);
    const ready = halls.filter((b) => b.buildLeft <= 0);
    if (!ready.length) return halls.length ? `${label} is still rising.` : `Needs a finished ${label}.`;
    if (owner === 0) {
      const fire = kilnFireFor(kind);
      if (fire) {
        const chosen = this.kilnFire[0];
        if (!chosen) return 'Choose a doctrine first.';
        if (chosen !== fire) {
          return chosen === 'lance'
            ? `${DOCTRINE_LABEL.lance} — rifle troops only. Bulwark units stay locked.`
            : `${DOCTRINE_LABEL.plate} — the fortified line only. Breach units stay locked.`;
        }
      }
    }
    if (!ready.some((b) => b.queue.length < QUEUE_LIMIT)) return 'Queue is full.';
    if (this.unitUsed(owner) >= MAX_UNITS_PER_PLAYER) {
      return `Unit limit reached (${MAX_UNITS_PER_PLAYER}).`;
    }
    if (this.crewUsed(owner) + stat.crew > this.crewMax(owner)) {
      return `Crew limit — an Armory or ${BUILDING_STATS.waystation.label} raises it.`;
    }
    return resourceNeed(this.players[owner], stat);
  }

  train(owner: Owner, kind: UnitKind, preferredBuildingId?: number): { ok: boolean; reason?: string } {
    const reason = this.trainBlock(owner, kind);
    if (reason) return { ok: false, reason };
    const stat = UNIT_STATS[kind];
    const building = this.pickProduction(owner, stat.builtAt, preferredBuildingId);
    if (!building) return { ok: false, reason: `Needs a finished ${BUILDING_STATS[stat.builtAt].label}.` };
    spendCost(this.players[owner], stat);
    building.queue.push({ kind, left: stat.train });
    return { ok: true };
  }

  /** Cancel and fully refund a queued unit (defaults to the last item on the chosen/first queued hall). */
  cancelQueue(owner: Owner, preferredBuildingId?: number, index?: number): { ok: boolean; kind?: UnitKind; reason?: string } {
    let building = preferredBuildingId !== undefined ? this.buildingById(preferredBuildingId) : undefined;
    if (!building || !building.alive || building.owner !== owner || building.queue.length === 0) {
      building = this.buildings.find((b) => b.alive && b.owner === owner && b.queue.length > 0);
    }
    if (!building) return { ok: false, reason: 'Nothing queued to cancel.' };
    const idx = index !== undefined && index >= 0 && index < building.queue.length ? index : building.queue.length - 1;
    const [removed] = building.queue.splice(idx, 1);
    if (!removed) return { ok: false, reason: 'Nothing queued to cancel.' };
    refundCost(this.players[owner], UNIT_STATS[removed.kind]);
    return { ok: true, kind: removed.kind };
  }

  kilnOf(owner: Owner): KilnFire | null {
    return this.kilnFire[owner];
  }

  /** Permanent for the match. A second call does not change the heat. */
  chooseKiln(owner: Owner, fire: KilnFire): { ok: boolean; reason?: string } {
    if (this.kilnFire[owner]) return { ok: false, reason: 'The doctrine is already locked.' };
    const ready = this.buildings.some((b) => b.alive && b.owner === owner && b.kind === 'armory' && b.buildLeft <= 0);
    if (!ready) return { ok: false, reason: 'Needs a finished Armory.' };
    this.kilnFire[owner] = fire;
    const armory = this.buildings.find((b) => b.alive && b.owner === owner && b.kind === 'armory');
    this.events.push({
      type: 'kilnLit',
      owner,
      fire,
      x: armory ? armory.cx + 1.5 : owner === 0 ? 6.5 : this.map.w - 6.5,
      z: armory ? armory.cz + 1.5 : owner === 0 ? 6.5 : this.map.h - 6.5,
    });
    if (owner === 0) this.pushMilestone(DOCTRINE_LABEL[fire], 0, fire === 'lance' ? '#ff5a4a' : '#e6b15a');
    // Plate fire immediately reinforces living Ramparts (+20% max HP).
    if (fire === 'plate') {
      for (const u of this.units) {
        if (!u.alive || u.owner !== owner || u.kind !== 'rampart') continue;
        const nextMax = UNIT_STATS.rampart.hp * (1 + KILN_PLATE_HP_BONUS) * (1 + (u.temperLive ? u.temper : 0));
        const gain = Math.max(0, nextMax - u.hpMax);
        u.hpMax = nextMax;
        u.hp = Math.min(u.hpMax, u.hp + gain);
      }
    }
    return { ok: true };
  }

  command(owner: Owner, unitIds: number[], intent: CommandIntent): void {
    const validUnits: Unit[] = [];
    for (const id of unitIds) {
      const u = this.unitById(id);
      if (u && u.alive && u.owner === owner) validUnits.push(u);
    }
    if (intent.type === 'attack') {
      const combatCount = validUnits.filter((u) => u.kind !== 'courier').length;
      if (combatCount >= 2) this.setFocusTarget(owner, intent.targetId);
    }
    const formationTargets =
      (intent.type === 'move' || intent.type === 'patrol') && validUnits.length >= 2
        ? this.computeFormationTargets(validUnits, intent.x, intent.z)
        : null;
    for (const unit of validUnits) {
      unit.hold = false;
      unit.manualGather = false;
      unit.manualWait = false;
      unit.arcWaypoints = undefined;
      if (intent.type === 'attack') {
        unit.order = { type: 'attack', targetId: intent.targetId, resume: null };
      } else if (intent.type === 'gather') {
        if (unit.kind === 'courier') {
          unit.order = { type: 'gather', nodeId: intent.nodeId };
          unit.manualGather = true;
        } else {
          unit.order = { type: 'move', x: intent.x, z: intent.z, attackMove: true };
        }
        unit.rescoreT = GATHER_RESCORE_INTERVAL;
      } else if (intent.type === 'return') {
        if (unit.kind === 'courier' && unit.carry) {
          unit.order = { type: 'return', buildingId: intent.buildingId };
        } else if (intent.buildingId !== undefined) {
          const b = this.buildingById(intent.buildingId);
          if (b) unit.order = { type: 'move', x: b.cx + BUILDING_STATS[b.kind].w / 2, z: b.cz + BUILDING_STATS[b.kind].h / 2, attackMove: unit.kind !== 'courier' };
        }
      } else if (intent.type === 'assist') {
        unit.order =
          unit.kind === 'courier'
            ? { type: 'build', buildingId: intent.buildingId }
            : { type: 'move', x: intent.x, z: intent.z, attackMove: true };
      } else if (intent.type === 'repair') {
        unit.order =
          unit.kind === 'courier'
            ? { type: 'repair', targetId: intent.targetId }
            : { type: 'move', x: intent.x, z: intent.z, attackMove: true };
      } else if (intent.type === 'feature') {
        const wantAttack = intent.mode === 'attack' || (intent.mode === undefined && unit.kind !== 'courier');
        unit.order = wantAttack
          ? { type: 'attackFeature', featureId: intent.featureId }
          : { type: 'harvestFeature', featureId: intent.featureId };
      } else if (intent.type === 'patrol') {
        const dest = formationTargets?.get(unit.id) ?? { x: intent.x, z: intent.z };
        const bx = Math.max(0.5, Math.min(this.map.w - 0.5, dest.x));
        const bz = Math.max(0.5, Math.min(this.map.h - 0.5, dest.z));
        unit.order = { type: 'patrol', ax: unit.x, az: unit.z, bx, bz, toB: true };
        if (unit.kind === 'courier' && unit.carry) unit.manualWait = true;
      } else {
        const dest = formationTargets?.get(unit.id) ?? { x: intent.x, z: intent.z };
        unit.order = {
          type: 'move',
          x: Math.max(0.5, Math.min(this.map.w - 0.5, dest.x)),
          z: Math.max(0.5, Math.min(this.map.h - 0.5, dest.z)),
          attackMove: unit.kind !== 'courier' && intent.attackMove,
        };
        if (unit.kind === 'courier' && unit.carry) unit.manualWait = true;
      }
      this.clearPath(unit);
    }
  }

  /** Frontline-first 2-row arrival offsets oriented along the squad's travel vector. */
  private computeFormationTargets(units: Unit[], tx: number, tz: number): Map<number, { x: number; z: number }> {
    const out = new Map<number, { x: number; z: number }>();
    let cx = 0;
    let cz = 0;
    for (const u of units) {
      cx += u.x;
      cz += u.z;
    }
    cx /= units.length;
    cz /= units.length;
    let fx = tx - cx;
    let fz = tz - cz;
    const len = Math.hypot(fx, fz);
    if (len < 0.01) {
      fx = 1;
      fz = 0;
    } else {
      fx /= len;
      fz /= len;
    }
    const rx = -fz;
    const rz = fx;
    const front = units.filter((u) => u.kind === 'rampart' || u.kind === 'bastion');
    const ranged = units.filter((u) => u.kind === 'dart' || u.kind === 'prism' || u.kind === 'warden');
    const support = units.filter((u) => u.kind === 'courier');
    const assignRow = (row: Unit[], forwardOff: number, spacing: number) => {
      const half = (row.length - 1) * 0.5;
      row.forEach((u, i) => {
        const side = (i - half) * spacing;
        let gx = Math.max(1, Math.min(this.map.w - 2, tx + fx * forwardOff + rx * side));
        let gz = Math.max(1, Math.min(this.map.h - 2, tz + fz * forwardOff + rz * side));
        if (this.blocked[Math.floor(gz) * this.map.w + Math.floor(gx)]) {
          const txClamped = Math.max(1, Math.min(this.map.w - 2, tx));
          const tzClamped = Math.max(1, Math.min(this.map.h - 2, tz));
          if (!this.blocked[Math.floor(tzClamped) * this.map.w + Math.floor(txClamped)]) {
            gx = txClamped;
            gz = tzClamped;
          } else {
            const nw = this.nearestWalkable(Math.floor(gx), Math.floor(gz));
            if (nw) {
              gx = nw.x + 0.5;
              gz = nw.z + 0.5;
            } else {
              gx = txClamped;
              gz = tzClamped;
            }
          }
        }
        out.set(u.id, { x: gx, z: gz });
      });
    };
    if (front.length && ranged.length) {
      assignRow(front, 0.55, 1.05);
      assignRow(ranged, -0.65, 0.95);
      if (support.length) assignRow(support, -1.55, 0.9);
    } else if (front.length) {
      assignRow(front, 0, 1.05);
      if (support.length) assignRow(support, -1.0, 0.9);
    } else if (ranged.length) {
      assignRow(ranged, 0, 0.95);
      if (support.length) assignRow(support, -1.0, 0.9);
    } else {
      assignRow(support, 0, 0.85);
    }
    return out;
  }

  stop(owner: Owner, unitIds: number[]): void {
    for (const id of unitIds) {
      const unit = this.unitById(id);
      if (!unit || unit.owner !== owner || !unit.alive) continue;
      unit.order = null;
      unit.hold = false;
      unit.manualGather = false;
      unit.manualWait = unit.kind === 'courier' && !!unit.carry;
      unit.rescoreT = GATHER_RESCORE_INTERVAL;
      this.clearPath(unit);
    }
  }

  hold(owner: Owner, unitIds: number[]): void {
    for (const id of unitIds) {
      const unit = this.unitById(id);
      if (!unit || unit.owner !== owner || !unit.alive) continue;
      unit.order = null;
      unit.hold = true;
      unit.manualGather = false;
      this.clearPath(unit);
    }
  }

  /**
   * Apply a drill score to a finished building. A light score still starts the cooldown.
   * Stacks while a previous boost is still counting down, up to a cap.
   */
  applyTrainingBoost(buildingId: number, score: number, sceneId: string): ResolvedBoost & { ok: boolean; reason?: string; effect: string } {
    const building = this.buildingById(buildingId);
    if (!building || !building.alive || building.buildLeft > 0) {
      return {
        ok: false,
        reason: 'That hall is not ready.',
        magnitude: 0,
        stacks: 0,
        remaining: 0,
        cooldown: 0,
        tier: 'none',
        effect: 'No boost',
      };
    }
    const next = nextBoost(
      { magnitude: building.boostMag, stacks: building.boostStacks, remaining: building.boostLeft },
      score,
    );
    if (building.owner === 0) this.stats.drillsCompleted += 1;
    building.boostMag = next.magnitude;
    building.boostStacks = next.stacks;
    building.boostLeft = next.remaining;
    building.boostCooldown = next.cooldown;
    building.boostScene = sceneId;
    if (next.magnitude <= 0) this.expireTemper(building.id);
    return { ok: true, ...next, effect: effectLine(building.kind, next.magnitude, next.stacks) };
  }

  setRally(buildingId: number, x: number, z: number, nodeId?: number): void {
    const building = this.buildingById(buildingId);
    if (!building || !building.alive) return;
    building.rallyX = Math.max(0.5, Math.min(this.map.w - 0.5, x));
    building.rallyZ = Math.max(0.5, Math.min(this.map.h - 0.5, z));
    building.rallyNodeId = nodeId;
  }

  findBuildSite(owner: Owner, kind: BuildingKind, preferX: number, preferZ: number): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let bestD = Infinity;
    for (let radius = 2; radius <= 16; radius++) {
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
          const x = Math.round(preferX + dx);
          const z = Math.round(preferZ + dz);
          if (this.placementError(owner, kind, x, z)) continue;
          const d = dx * dx + dz * dz;
          if (d < bestD) {
            bestD = d;
            best = { x, z };
          }
        }
      }
      if (best && radius >= 4) break;
    }
    return best;
  }

  hasStructure(owner: Owner, kind: BuildingKind, includeConstruction: boolean): boolean {
    return this.buildings.some(
      (b) => b.alive && b.owner === owner && b.kind === kind && (includeConstruction || b.buildLeft <= 0),
    );
  }

  unitById(id: number): Unit | undefined {
    return this.unitMap.get(id);
  }

  buildingById(id: number): Building | undefined {
    return this.buildingMap.get(id);
  }

  nodeById(id: number): ResourceNode | undefined {
    return this.nodeMap.get(id);
  }

  featureById(id: number): MapFeature | undefined {
    return this.featureMap.get(id);
  }

  combatantById(id: number): Unit | Building | undefined {
    return this.unitById(id) ?? this.buildingById(id);
  }

  /** Developer Stress Test Lab: spawn active gatherers/fighters/mixed units (capped safely below Wasm SCRATCH_CAP=512). */
  stressSpawnUnits(mode: 'gatherers' | 'fighters' | 'swarm', count: number, focusX?: number, focusZ?: number): number {
    const STRESS_MAX_UNITS = 500;
    const aliveNow = this.units.reduce((n, u) => n + (u.alive ? 1 : 0), 0);
    const budget = Math.min(Math.max(0, Math.floor(count)), Math.max(0, STRESS_MAX_UNITS - aliveNow));
    if (budget <= 0) return 0;

    const pf = this.map.sites.playerFoundry;
    const cx = focusX ?? pf.x + 12;
    const cz = focusZ ?? pf.z + 12;
    const fighterKinds: UnitKind[] = ['dart', 'prism', 'rampart', 'bastion', 'skydrone'];
    let spawned = 0;

    const pickSpot = (baseX: number, baseZ: number, idx: number, spread: number): { x: number; z: number } => {
      for (let attempt = 0; attempt < 24; attempt++) {
        const ang = (idx * 2.39996 + attempt * 0.77) % (Math.PI * 2);
        const rad = 1.5 + ((idx * 0.43 + attempt * 1.1) % spread);
        const gx = Math.max(2, Math.min(this.map.w - 3, Math.floor(baseX + Math.cos(ang) * rad)));
        const gz = Math.max(2, Math.min(this.map.h - 3, Math.floor(baseZ + Math.sin(ang) * rad)));
        if (this.isWalkable(gx, gz)) return { x: gx + 0.5, z: gz + 0.5 };
      }
      const fb = this.nearestWalkable(Math.floor(baseX), Math.floor(baseZ));
      return fb ? { x: fb.x + 0.5, z: fb.z + 0.5 } : { x: pf.x + 4.5, z: pf.z + 4.5 };
    };

    for (let i = 0; i < budget; i++) {
      const role: 'gather' | 'fight' =
        mode === 'gatherers' ? 'gather' : mode === 'fighters' ? 'fight' : i % 3 === 0 ? 'gather' : 'fight';
      if (role === 'gather') {
        const owner: Owner = mode === 'swarm' ? ((i % 2) as Owner) : 0;
        const base = owner === 0 ? this.map.sites.playerFoundry : this.map.sites.aiFoundry;
        const spot = pickSpot(focusX ?? base.x + 5, focusZ ?? base.z + 5, i + this.nextId, 9);
        const unit = this.addUnit(owner, 'courier', spot.x, spot.z);
        const node = this.nearestNode(unit.x, unit.z) ?? this.nodes.find((n) => n.amount > 0) ?? null;
        if (node) {
          node.amount = Math.max(node.amount, 50000);
          unit.order = { type: 'gather', nodeId: node.id };
          unit.needsPath = true;
          unit.pathGoalX = node.cx + 1;
          unit.pathGoalZ = node.cz + 1;
        }
        spawned++;
      } else {
        const owner: Owner = (i % 2) as Owner;
        const offsetX = owner === 0 ? -7 : 7;
        const offsetZ = owner === 0 ? -4 : 4;
        const spot = pickSpot(cx + offsetX, cz + offsetZ, i + this.nextId, 8);
        const kind = fighterKinds[(i + this.nextId) % fighterKinds.length];
        const unit = this.addUnit(owner, kind, spot.x, spot.z);
        unit.order = { type: 'move', x: cx - offsetX * 0.4, z: cz - offsetZ * 0.4, attackMove: true };
        unit.needsPath = true;
        unit.pathGoalX = cx - offsetX * 0.4;
        unit.pathGoalZ = cz - offsetZ * 0.4;
        spawned++;
      }
    }
    this.fogDirty = true;
    return spawned;
  }

  /** Developer Stress Test Lab: spawn finished active buildings (turrets fire, outposts heal, armories animate). */
  stressSpawnBuildings(count: number, focusX?: number, focusZ?: number): number {
    const STRESS_MAX_BUILDINGS = 200;
    const aliveNow = this.buildings.reduce((n, b) => n + (b.alive ? 1 : 0), 0);
    const budget = Math.min(Math.max(0, Math.floor(count)), Math.max(0, STRESS_MAX_BUILDINGS - aliveNow));
    if (budget <= 0) return 0;

    const pf = this.map.sites.playerFoundry;
    const cx = Math.floor(focusX ?? pf.x + 12);
    const cz = Math.floor(focusZ ?? pf.z + 12);
    const kinds: BuildingKind[] = ['spire', 'waystation', 'armory'];
    let spawned = 0;

    for (let i = 0; i < budget; i++) {
      const owner: Owner = (i % 2) as Owner;
      const kind = kinds[(aliveNow + i) % kinds.length];
      const stat = BUILDING_STATS[kind];
      let placed = false;
      for (let r = 2; r <= 34 && !placed; r += 2) {
        const steps = Math.max(8, r * 4);
        for (let s = 0; s < steps; s++) {
          const ang = (s / steps) * Math.PI * 2 + (i * 0.61);
          const bx = Math.floor(cx + Math.cos(ang) * r);
          const bz = Math.floor(cz + Math.sin(ang) * r);
          if (bx < 2 || bz < 2 || bx + stat.w >= this.map.w - 2 || bz + stat.h >= this.map.h - 2) continue;
          let free = true;
          for (let z = bz; z < bz + stat.h && free; z++) {
            for (let x = bx; x < bx + stat.w; x++) {
              if (this.map.terrainBlocked[z * this.map.w + x] || this.structureAt(x, z)) {
                free = false;
                break;
              }
            }
          }
          if (!free) continue;
          this.addBuilding(owner, kind, bx, bz, 0);
          spawned++;
          placed = true;
          break;
        }
      }
    }
    if (spawned > 0) {
      this.rebuildBlocked();
      this.fogDirty = true;
    }
    return spawned;
  }

  /** Developer Stress Test Lab: clear spawned entities back to the two starting Command Rigs. */
  stressReset(): void {
    this.unitMap.clear();
    for (const u of this.units) u.alive = false;
    this.units.length = 0;

    const keepBuildings: Building[] = [];
    this.buildingMap.clear();
    for (const b of this.buildings) {
      if (b.alive && b.kind === 'foundry') {
        b.hp = BUILDING_STATS.foundry.hp;
        b.queue.length = 0;
        b.flash = 0;
        keepBuildings.push(b);
        this.buildingMap.set(b.id, b);
      } else {
        b.alive = false;
      }
    }
    this.buildings.length = 0;
    this.buildings.push(...keepBuildings);
    this.aegisDomes.length = 0;
    this.fuelGeysers.length = 0;
    this.events.length = 0;
    this.winner = null;
    this.rebuildBlocked();
    this.fogDirty = true;
  }

  stressStats(): { totalUnits: number; gathering: number; fighting: number; totalBuildings: number } {
    let totalUnits = 0;
    let gathering = 0;
    let fighting = 0;
    for (const u of this.units) {
      if (!u.alive) continue;
      totalUnits++;
      if (u.kind === 'courier' || u.order?.type === 'gather' || u.order?.type === 'return') gathering++;
      else fighting++;
    }
    let totalBuildings = 0;
    for (const b of this.buildings) {
      if (b.alive) totalBuildings++;
    }
    return { totalUnits, gathering, fighting, totalBuildings };
  }

  /** Test hook. */
  debugDamage(id: number, amount: number): void {
    const unit = this.unitById(id);
    if (unit) {
      this.damage(unit, amount, null);
      return;
    }
    const building = this.buildingById(id);
    if (building) this.damage(building, amount, null);
  }

  /** Test hook. Damage as if an Umbra unit landed the blow, so contact flares fire. */
  debugEnemyHit(id: number, amount: number): boolean {
    const target = this.unitById(id) ?? this.buildingById(id);
    const foe = this.units.find((unit) => unit.alive && unit.owner === 1);
    if (!target || !foe) return false;
    this.damage(target, amount, foe);
    return true;
  }

  /** Test hook. */
  debugPath(sx: number, sz: number, gx: number, gz: number): PathCell[] {
    this.syncGrid();
    const packed = this.computePath(sx, sz, gx, gz);
    const cells: PathCell[] = [];
    for (let i = 0; i < packed.length; i += 2) cells.push({ x: packed[i], z: packed[i + 1] });
    return smoothPath(cells, (x, z) => !this.isWalkable(x, z));
  }

  private computePath(sx: number, sz: number, gx: number, gz: number, coarseDirs?: Uint8Array | null): Int32Array {
    if (this.hnav) {
      return this.hnav.findPath(this.blocked, sx, sz, gx, gz, (csx, csz, cgx, cgz) =>
        coarseDirs ? getNative().traceFlow(coarseDirs, csx, csz) : getNative().findPath(csx, csz, cgx, cgz),
      );
    }
    return getNative().findPath(sx, sz, gx, gz);
  }

  private spawnStartingCouriers(owner: Owner): void {
    const foundry = this.buildings.find((b) => b.owner === owner && b.kind === 'foundry');
    if (!foundry) return;
    const spots = this.adjacentCells(foundry.cx, foundry.cz, 3, 3);
    for (let i = 0; i < 4; i++) {
      const spot = spots[i % Math.max(1, spots.length)] ?? { x: foundry.cx, z: foundry.cz + 3 };
      const unit = this.addUnit(owner, 'courier', spot.x + 0.5, spot.z + 0.5);
      const awayX = owner === 0 ? 1 : -1;
      const awayZ = owner === 0 ? 1 : -1;
      unit.yaw = Math.atan2(awayX, awayZ);
    }
  }

  private bootEconomy(owner: Owner): void {
    const couriers = this.units.filter((u) => u.alive && u.owner === owner && u.kind === 'courier');
    const anchor = couriers[0] ?? { x: 8, z: 8 };
    const sortedOf = (kind: ResourceKind) =>
      this.nodes
        .filter((n) => n.kind === kind)
        .sort((a, b) => this.nodeDist(anchor.x, anchor.z, a) - this.nodeDist(anchor.x, anchor.z, b));
    const shards = sortedOf('shard');
    const fluxNodes = sortedOf('flux');
    const cinderNodes = sortedOf('cinder');

    // Assign starting Couriers across the 3 core veins (1 flux, 1 cinder, rest shard) under NODE_SATURATION.
    const nodeAssignCount = new Map<number, number>();
    const pickUnsaturated = (list: ResourceNode[]) =>
      list.find((n) => (nodeAssignCount.get(n.id) ?? 0) < NODE_SATURATION) ?? list[0];
    const assign = (courier: Unit, node: ResourceNode) => {
      courier.order = { type: 'gather', nodeId: node.id };
      nodeAssignCount.set(node.id, (nodeAssignCount.get(node.id) ?? 0) + 1);
    };

    // Match each core resource target to the closest available Courier so opening lanes don't cross.
    const remaining = [...couriers];
    const takeClosest = (node: ResourceNode): Unit | undefined => {
      let bestIdx = 0;
      let bestD = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const d = this.nodeDist(remaining[i].x, remaining[i].z, node);
        if (d < bestD) {
          bestD = d;
          bestIdx = i;
        }
      }
      return remaining.splice(bestIdx, 1)[0];
    };

    const plan: ResourceNode[] = [];
    if (fluxNodes.length) plan.push(pickUnsaturated(fluxNodes));
    if (cinderNodes.length) plan.push(pickUnsaturated(cinderNodes));

    for (const target of plan) {
      const c = takeClosest(target);
      if (c) assign(c, target);
    }
    for (const c of remaining) {
      const shard = shards.length ? pickUnsaturated(shards) : undefined;
      if (shard) assign(c, shard);
    }
  }

  private updateBuildings(dt: number): void {
    for (const building of this.buildings) {
      if (!building.alive) continue;
      building.flash = Math.max(0, building.flash - dt);
      if (building.boostCooldown > 0) building.boostCooldown = Math.max(0, building.boostCooldown - dt);
      if (building.boostLeft > 0) {
        building.boostLeft = Math.max(0, building.boostLeft - dt);
        if (building.boostLeft <= 0) {
          building.boostMag = 0;
          building.boostStacks = 0;
          this.expireTemper(building.id);
        }
      }
      if (building.buildLeft > 0) {
        const assistants = this.countAssistants(building);
        building.buildLeft -= dt * (1 + Math.min(3, assistants));
        if (building.buildLeft <= 0) {
          building.buildLeft = 0;
          const stat = BUILDING_STATS[building.kind];
          this.events.push({
            type: 'buildComplete',
            owner: building.owner,
            kind: building.kind,
            x: building.cx + stat.w / 2,
            z: building.cz + stat.h / 2,
          });
          this.fogDirty = true;
          for (const unit of this.units) {
            if (unit.order?.type === 'build' && unit.order.buildingId === building.id) {
              const node = this.nearestNodeForCourier(unit);
              unit.order = node ? { type: 'gather', nodeId: node.id } : null;
              this.clearPath(unit);
            }
          }
        }
        continue;
      }
      // Defensive Prism Spire auto-fire
      const bStat = BUILDING_STATS[building.kind];
      if (bStat.attackDamage && bStat.attackRange && bStat.attackCooldown && !(building.stunLeft && building.stunLeft > 0)) {
        if (building.attackT > 0) building.attackT -= dt;
        if (building.attackT <= 0) {
          const sx = building.cx + bStat.w / 2;
          const sz = building.cz + bStat.h / 2;
          const boost = building.boostLeft > 0 ? building.boostMag : 0;
          const range = bStat.attackRange * (1 + boost * 0.5);
          let target: Unit | null = null;
          let bestD = range;
          this.forEachEnemyUnitNear(building.owner, sx, sz, range, (foe, d) => {
            if (d < bestD) {
              bestD = d;
              target = foe;
            }
          });
          if (target) {
            const hitUnit = target as Unit;
            building.attackT = bStat.attackCooldown / (1 + boost);
            this.damage(hitUnit, bStat.attackDamage, null, building.owner);
            this.events.push({
              type: 'attack',
              owner: building.owner,
              kind: 'prism',
              x: sx,
              z: sz,
              tx: hitUnit.x,
              tz: hitUnit.z,
              ranged: true,
            });
          }
        }
      }
      // Forward Waystation repair aura (gently mends nearby friendly units & buildings)
      if (bStat.repairRange && bStat.repairUnitRate && bStat.repairBuildingRate) {
        const wx = building.cx + bStat.w / 2;
        const wz = building.cz + bStat.h / 2;
        const r2 = bStat.repairRange * bStat.repairRange;
        for (const u of this.units) {
          if (!u.alive || u.owner !== building.owner || u.hp >= u.hpMax) continue;
          const dx = u.x - wx;
          const dz = u.z - wz;
          if (dx * dx + dz * dz <= r2) {
            u.hp = Math.min(u.hpMax, u.hp + bStat.repairUnitRate * dt);
          }
        }
        for (const other of this.buildings) {
          const os = BUILDING_STATS[other.kind];
          if (!other.alive || other.owner !== building.owner || other.buildLeft > 0 || other.hp >= os.hp) continue;
          if (this.time - other.lastHitAt < 4) continue;
          const dx = other.cx + os.w / 2 - wx;
          const dz = other.cz + os.h / 2 - wz;
          if (dx * dx + dz * dz <= r2) {
            other.hp = Math.min(os.hp, other.hp + bStat.repairBuildingRate * dt);
          }
        }
      }
      if (!building.queue.length) continue;
      const item = building.queue[0];
      const rate = productionRate(building.kind, building.boostLeft > 0 ? building.boostMag : 0);
      const biomeTrain = this.map.mapId === 'sun-basin' ? 1.2 : 1;
      item.left -= dt * rate * biomeTrain;
      if (item.left <= 0) {
        building.queue.shift();
        this.spawnTrained(building, item.kind);
        this.stats.unitsTrained[building.owner] += 1;
        const bSt = BUILDING_STATS[building.kind];
        this.events.push({
          type: 'trainComplete',
          owner: building.owner,
          kind: item.kind,
          buildingId: building.id,
          x: building.cx + bSt.w / 2,
          z: building.cz + bSt.h / 2,
        });
      }
    }
  }

  countAssistants(building: Building): number {
    const stat = BUILDING_STATS[building.kind];
    const center = this.centerOf(building.cx, building.cz, stat.w, stat.h);
    let n = 0;
    for (const unit of this.units) {
      if (!unit.alive || unit.order?.type !== 'build' || unit.order.buildingId !== building.id) continue;
      if (Math.hypot(unit.x - center.x, unit.z - center.z) < Math.max(stat.w, stat.h) + 1.5) n++;
    }
    return n;
  }

  private stepUnit(unit: Unit, dt: number): void {
    const stats = UNIT_STATS[unit.kind];
    unit.attackT = Math.max(0, unit.attackT - dt);
    unit.flash = Math.max(0, unit.flash - dt);
    unit.animPhase += dt;
    unit.repathCd = Math.max(0, unit.repathCd - dt);
    if (unit.stunLeft && unit.stunLeft > 0) {
      unit.moving = false;
      unit.path = [];
      unit.anim = 'idle';
      return;
    }
    if (unit.kind === 'courier') unit.rescoreT = Math.max(0, unit.rescoreT - dt);
    unit.anim = 'idle';

    for (let pass = 0; pass < 2; pass++) {
      const order = unit.order;
      if (!order) {
        if (unit.carry && !unit.hold && !unit.manualWait) {
          this.returnCargo(unit, dt);
          return;
        }
        unit.returnStallT = 0;
        if (!unit.hold && unit.kind !== 'courier') {
          const guardRadius = Math.max(stats.range + 0.4, Math.min(stats.sight, 5.0));
          const foe = this.nearestFoe(unit, guardRadius);
          if (foe) unit.order = { type: 'attack', targetId: foe.id, resume: null };
        }
        // Emit idle event for unordered, non-holding Couriers (throttled team-wide to avoid alert spam).
        if (unit.kind === 'courier' && !unit.hold && unit.rescoreT <= 0) {
          unit.rescoreT = GATHER_RESCORE_INTERVAL;
          if (unit.owner === 0 && this.time > 1 && this.time - this.lastIdleAlert > 18) {
            this.lastIdleAlert = this.time;
            this.events.push({ type: 'courierIdle', owner: unit.owner, unitId: unit.id });
          }
        }
        return;
      }

      if (order.type === 'patrol') {
        if (!unit.hold && unit.kind !== 'courier') {
          const foe = this.nearestFoe(unit, stats.sight);
          if (foe) {
            unit.order = { type: 'attack', targetId: foe.id, resume: order };
            this.clearPath(unit);
            continue;
          }
        }
        const tx = order.toB ? order.bx : order.ax;
        const tz = order.toB ? order.bz : order.az;
        if (Math.hypot(tx - unit.x, tz - unit.z) < 0.85) {
          order.toB = !order.toB;
          this.clearPath(unit);
          continue;
        }
        this.seek(unit, tx, tz);
        continue;
      }

      if (order.type === 'move') {
        if (order.attackMove && !unit.hold && unit.kind !== 'courier') {
          const foe = this.nearestFoe(unit, stats.sight);
          if (foe) {
            unit.order = { type: 'attack', targetId: foe.id, resume: order };
            continue;
          }
        }
        this.seek(unit, order.x, order.z);
        const goalDist = Math.hypot(order.x - unit.x, order.z - unit.z);
        if (goalDist < 0.35) {
          const next = unit.arcWaypoints?.shift();
          if (next) {
            unit.order = { type: 'move', x: next.x, z: next.z, attackMove: order.attackMove };
            this.clearPath(unit);
            return;
          }
          unit.arcWaypoints = undefined;
          unit.order = null;
          unit.path = [];
          unit.stallT = 0;
          unit.anim = 'idle';
        } else if (!unit.moving && (goalDist <= 1.8 || (goalDist <= 2.4 && !this.isWalkable(Math.floor(order.x), Math.floor(order.z))))) {
          if (Math.hypot(unit.x - unit.stallX, unit.z - unit.stallZ) >= 0.45) {
            unit.stallT = 0;
            unit.stallX = unit.x;
            unit.stallZ = unit.z;
          } else {
            unit.stallT += dt;
            if (unit.stallT > 0.75) {
              unit.arcWaypoints = undefined;
              unit.order = null;
              unit.path = [];
              unit.stallT = 0;
              unit.anim = 'idle';
            }
          }
        }
        return;
      }

      if (order.type === 'attack') {
        const target = this.combatantById(order.targetId);
        if (!target || !target.alive) {
          unit.order = order.resume;
          this.clearPath(unit);
          continue;
        }
        const point = this.aimPoint(target);
        const dist = this.distanceTo(unit, target);
        const tactical = this.combatTactics(unit, target, point);
        if (dist > stats.range + tactical.rangeBonus) {
          this.seek(unit, point.x, point.z);
        } else {
          unit.path = [];
          unit.yaw = Math.atan2(point.x - unit.x, point.z - unit.z);
          unit.anim = 'attack';
          if (unit.attackT <= 0) {
            unit.attackT = stats.cooldown * tactical.cooldownMul;
            const baseDmg = this.outgoingDamage(unit) * tactical.dmgMul;
            const isSiege = !!(stats.siegeBonus && !this.isUnit(target));
            const primaryDmg = isSiege ? baseDmg * stats.siegeBonus! : baseDmg;
            this.damage(target, primaryDmg, unit);
            const tag: 'HIGH +10%' | 'HIGH +15%' | 'COMBO!' | 'SIEGE!' | 'CHAIN!' | undefined = isSiege
              ? 'SIEGE!'
              : stats.chainRange
                ? 'CHAIN!'
                : tactical.combinedArms
                  ? 'COMBO!'
                  : tactical.highGround
                    ? this.map.mapId === 'stepped-quarry'
                      ? 'HIGH +15%'
                      : 'HIGH +10%'
                    : undefined;
            this.events.push({
              type: 'attack',
              owner: unit.owner,
              kind: unit.kind,
              unitId: unit.id,
              targetId: target.id,
              x: unit.x,
              z: unit.z,
              tx: point.x,
              tz: point.z,
              ranged: stats.range > 2,
              focused: tactical.focused,
              tag,
            });
            if (stats.splashRadius) {
              this.applySplash(unit, target.id, point.x, point.z, stats.splashRadius, baseDmg * 0.5);
            }
            if (stats.chainRange) {
              this.applyChainArc(unit, target.id, point.x, point.z, stats.chainRange, baseDmg * (stats.chainFraction ?? 0.4), tactical.focused);
            }
          }
        }
        return;
      }

      if (order.type === 'gather') {
        this.stepGather(unit, order.nodeId, dt);
        return;
      }

      if (order.type === 'return') {
        if (!unit.carry) {
          const prev = unit.lastGatherNodeId ? this.nodeById(unit.lastGatherNodeId) : undefined;
          if (prev && prev.amount > 0) {
            unit.order = { type: 'gather', nodeId: prev.id };
          } else {
            unit.order = null;
          }
          this.clearPath(unit);
          return;
        }
        this.returnCargo(unit, dt, order.buildingId);
        return;
      }

      if (order.type === 'harvestFeature') {
        this.stepHarvestFeature(unit, order.featureId, dt);
        return;
      }

      if (order.type === 'attackFeature') {
        this.stepAttackFeature(unit, order.featureId, dt);
        return;
      }

      if (order.type === 'repair') {
        this.stepRepair(unit, order.targetId, dt);
        return;
      }

      const building = this.buildingById(order.buildingId);
      if (!building || !building.alive || building.buildLeft <= 0) {
        const node = unit.kind === 'courier' ? this.nearestNodeForCourier(unit) : null;
        unit.order = node ? { type: 'gather', nodeId: node.id } : null;
        this.clearPath(unit);
        continue;
      }
      const stat = BUILDING_STATS[building.kind];
      const stand = this.approachPoint(building.cx, building.cz, stat.w, stat.h, unit.x, unit.z, unit.id);
      if (Math.hypot(stand.x - unit.x, stand.z - unit.z) > 1.05 && distToRect(unit.x, unit.z, building.cx, building.cz, stat.w, stat.h) > 1.15) {
        this.seek(unit, stand.x, stand.z);
      } else {
        unit.path = [];
        unit.anim = 'build';
        const center = this.centerOf(building.cx, building.cz, stat.w, stat.h);
        unit.yaw = Math.atan2(center.x - unit.x, center.z - unit.z);
      }
      return;
    }
  }

  private stepGather(unit: Unit, nodeId: number, dt: number): void {
    if (unit.carry) {
      this.returnCargo(unit, dt);
      return;
    }
    unit.returnStallT = 0;
    let node = this.nodeById(nodeId);
    if (!node || node.amount <= 0) {
      unit.manualGather = false;
      const alt = this.nearestNodeForCourier(unit, node?.kind);
      if (!alt) {
        unit.order = null;
        return;
      }
      unit.order = { type: 'gather', nodeId: alt.id };
      this.clearPath(unit);
      node = alt;
    }

    // Periodically re-score: switch to an unsaturated node if one is meaningfully better (unless manually assigned).
    if (unit.rescoreT <= 0) {
      unit.rescoreT = GATHER_RESCORE_INTERVAL;
      if (!unit.manualGather) {
        const best = this.bestGatherNode(unit, node.kind);
        if (best && best.id !== node.id) {
          unit.order = { type: 'gather', nodeId: best.id };
          this.clearPath(unit);
          node = best;
        }
      }
    }

    unit.lastGatherNodeId = node.id;
    const stand = this.approachPoint(node.cx, node.cz, 2, 2, unit.x, unit.z, unit.id);
    if (Math.hypot(stand.x - unit.x, stand.z - unit.z) > 0.85 && this.nodeDist(unit.x, unit.z, node) > 0.95) {
      unit.gatherT = GATHER_TIME;
      this.seek(unit, stand.x, stand.z);
      return;
    }
    unit.path = [];
    unit.anim = 'gather';
    unit.yaw = Math.atan2(node.cx + 1 - unit.x, node.cz + 1 - unit.z);
    const drop = this.nearestDropoff(unit.owner, unit.x, unit.z);
    const gather = drop ? gatherRateFor(drop.kind, drop.boostLeft > 0 ? drop.boostMag : 0) : 1;
    const fieldGather = this.time < this.fieldGatherBoostUntil[unit.owner] ? 1.35 : 1;
    const biomeGather = this.map.mapId === 'shattered-mesa' && node.kind === 'shard' ? 1.15 : 1;
    unit.gatherT -= dt * gather * fieldGather * biomeGather;
    if (unit.gatherT > 0) return;
    const take = Math.min(CARRY[node.kind], node.amount);
    if (take <= 0) return;
    node.amount -= take;
    unit.carry = { kind: node.kind, amount: take };
    unit.gatherT = GATHER_TIME;
    if (isRelicKind(node.kind) && node.amount <= 0) this.removeNode(node.id);
    this.events.push({ type: 'gather', owner: unit.owner });
  }

  private returnCargo(unit: Unit, dt: number, preferredBuildingId?: number): void {
    if (!unit.carry) return;
    const preferred = preferredBuildingId !== undefined ? this.buildingById(preferredBuildingId) : undefined;
    const drop =
      preferred && preferred.alive && preferred.owner === unit.owner && preferred.buildLeft <= 0 && BUILDING_STATS[preferred.kind].dropoff
        ? preferred
        : this.nearestDropoff(unit.owner, unit.x, unit.z);
    if (!drop) {
      unit.anim = 'idle';
      return;
    }
    const stat = BUILDING_STATS[drop.kind];
    const stand = this.approachPoint(drop.cx, drop.cz, stat.w, stat.h, unit.x, unit.z, unit.id);
    const reach = dropReachFor(drop.kind, drop.boostLeft > 0 ? drop.boostMag : 0);
    const dist = Math.hypot(stand.x - unit.x, stand.z - unit.z);
    if (dist > reach) {
      this.seek(unit, stand.x, stand.z);
      // Ghost-carry safeguard: track dedicated stall timer (unit.stuckT resets at 0.55s in applyMotion).
      unit.returnStallT += dt;
      if (unit.returnStallT <= 1.2 || dist > reach * 2.5) return;
    }
    const stock = this.players[unit.owner];
    const carry = unit.carry;
    if (carry.kind === 'solar') {
      stock.shard += SOLAR_REWARD_CORE.shard;
      stock.flux += SOLAR_REWARD_CORE.flux;
      stock.cinder += SOLAR_REWARD_CORE.cinder;
      if (stock.prism < stock.geode || (stock.prism === stock.geode && this.solarTieBias++ % 2 === 0)) {
        stock.prism += 1;
      } else {
        stock.geode += 1;
      }
    } else {
      stock[carry.kind] += carry.amount;
    }
    if (isRelicKind(carry.kind)) this.stats.relicsClaimed[unit.owner] += 1;
    this.events.push({
      type: 'deliver',
      owner: unit.owner,
      kind: carry.kind,
      amount: carry.amount,
      x: unit.x,
      z: unit.z,
    });
    unit.carry = null;
    unit.path = [];
    unit.stuckT = 0;
    unit.returnStallT = 0;
  }

  private seek(unit: Unit, x: number, z: number): void {
    if (UNIT_STATS[unit.kind].flying) {
      unit.pathGoalX = x;
      unit.pathGoalZ = z;
      unit.needsPath = false;
      unit.path = [{ x, z }];
      unit.pathI = 0;
      this.follow(unit);
      return;
    }
    const changed =
      !Number.isFinite(unit.pathGoalX) ||
      !Number.isFinite(unit.pathGoalZ) ||
      Math.hypot(unit.pathGoalX - x, unit.pathGoalZ - z) > 0.75;
    if (changed) {
      unit.pathGoalX = x;
      unit.pathGoalZ = z;
      unit.needsPath = true;
      unit.path = [];
      unit.pathI = 0;
    }
    if (!unit.path.length && !unit.needsPath && unit.repathCd <= 0) unit.needsPath = true;
    if (unit.path.length) this.follow(unit);
    else unit.anim = 'idle';
  }

  private follow(unit: Unit): void {
    let guard = 0;
    while (unit.pathI < unit.path.length && guard++ < 6) {
      const wp = unit.path[unit.pathI];
      const isLast = unit.pathI >= unit.path.length - 1;
      const d = Math.hypot(wp.x - unit.x, wp.z - unit.z);
      if (d < (isLast ? 0.24 : 0.42)) {
        unit.pathI++;
        continue;
      }
      if (!isLast && d < 0.85) {
        const nextWp = unit.path[unit.pathI + 1];
        if (Math.hypot(nextWp.x - unit.x, nextWp.z - unit.z) < d) {
          unit.pathI++;
          continue;
        }
      }
      break;
    }
    if (unit.pathI >= unit.path.length) {
      unit.path = [];
      return;
    }
    const wp = unit.path[unit.pathI];
    // On large maps, smoothly re-refine coarse legs before reaching distant waypoints.
    if (this.hnav && unit.repathCd <= 0 && unit.pathI < unit.path.length - 1 && Math.hypot(wp.x - unit.x, wp.z - unit.z) > 22) {
      unit.needsPath = true;
      unit.repathCd = 0.5;
    }
    unit.moving = true;
    unit.moveX = wp.x;
    unit.moveZ = wp.z;
    unit.anim = 'walk';
  }

  private flushPaths(budget: number): void {
    const pending: Unit[] = [];
    for (const unit of this.units) {
      if (unit.alive && unit.needsPath) pending.push(unit);
    }
    const groups = new Map<string, Unit[]>();
    for (const unit of pending) {
      const goal = this.nearestWalkable(Math.floor(unit.pathGoalX), Math.floor(unit.pathGoalZ));
      const key = goal ? `${goal.x},${goal.z}` : 'none';
      const list = groups.get(key);
      if (list) list.push(unit);
      else groups.set(key, [unit]);
    }
    let used = 0;
    for (const [key, group] of groups) {
      if (key === 'none') {
        for (const unit of group) {
          unit.needsPath = false;
          unit.path = [];
          unit.repathCd = 0.6;
        }
        continue;
      }
      if (used >= budget) break;
      const comma = key.indexOf(',');
      const gx = Number(key.slice(0, comma));
      const gz = Number(key.slice(1 + comma));
      let dirs: Uint8Array | null = null;
      if (group.length >= 3) {
        if (this.hnav) {
          const cg = this.hnav.nearestWalkableCoarse(this.hnav.toCoarseX(gx), this.hnav.toCoarseZ(gz));
          if (cg) dirs = getNative().flowField(cg.x, cg.z);
        } else {
          dirs = getNative().flowField(gx, gz);
        }
      }
      for (const unit of group) {
        if (used >= budget) break;
        used++;
        unit.needsPath = false;
        const start = this.nearestWalkable(Math.floor(unit.x), Math.floor(unit.z));
        if (!start) {
          unit.path = [];
          unit.repathCd = 0.6;
          continue;
        }
        const packed = this.hnav
          ? this.computePath(start.x, start.z, gx, gz, dirs)
          : dirs
            ? getNative().traceFlow(dirs, start.x, start.z)
            : getNative().findPath(start.x, start.z, gx, gz);
        this.applyPackedPath(unit, packed, gx, gz);
        if (unit.path.length) this.follow(unit);
        else unit.repathCd = Math.max(unit.repathCd, 0.5);
      }
    }
  }

  private applyPackedPath(unit: Unit, packed: Int32Array, gx: number, gz: number): void {
    const count = packed.length >> 1;
    if (count === 0) {
      unit.path = [];
      unit.repathCd = 0.6;
      return;
    }
    const endX = packed[(count - 1) * 2];
    const endZ = packed[(count - 1) * 2 + 1];
    if (endX !== gx || endZ !== gz) {
      unit.path = [];
      unit.repathCd = 0.6;
      return;
    }
    const raw: PathCell[] = [];
    for (let i = 0; i < count; i++) raw.push({ x: packed[i * 2], z: packed[i * 2 + 1] });
    const skipSmooth = !!unit.rawPathOnce;
    unit.rawPathOnce = false;
    const cells = skipSmooth ? raw : smoothPath(raw, (x, z) => !this.isWalkable(x, z));
    unit.path = cells.map((cell, index) => {
      const last = index === cells.length - 1;
      if (last && cell.x === Math.floor(unit.pathGoalX) && cell.z === Math.floor(unit.pathGoalZ)) {
        return { x: unit.pathGoalX, z: unit.pathGoalZ };
      }
      return { x: cell.x + 0.5, z: cell.z + 0.5 };
    });
    unit.pathI = 0;
    if (unit.path.length && Math.hypot(unit.path[0].x - unit.x, unit.path[0].z - unit.z) < 0.2) unit.pathI = 1;
  }

  private ensureBuffers(needed: number): void {
    if (needed <= this.bufCap) return;
    this.bufCap = Math.max(needed, Math.max(32, this.bufCap * 2));
    this.bufX = new Float32Array(this.bufCap);
    this.bufZ = new Float32Array(this.bufCap);
    this.bufRad = new Float32Array(this.bufCap);
    this.bufTx = new Float32Array(this.bufCap);
    this.bufTz = new Float32Array(this.bufCap);
    this.bufSx = new Float32Array(this.bufCap);
    this.bufSz = new Float32Array(this.bufCap);
    this.bufSpeed = new Float32Array(this.bufCap);
    this.bufOwner = new Int32Array(this.bufCap);
    this.bufSight = new Float32Array(this.bufCap);
  }

  private rebuildFoeGrid(): void {
    for (const owner of [0, 1] as const) {
      const dirty = this.foeDirtyBuckets[owner];
      const buckets = this.foeBuckets[owner];
      for (let i = 0; i < dirty.length; i++) buckets[dirty[i]].length = 0;
      dirty.length = 0;
    }
    const cs = this.foeCellSize;
    const maxC = this.foeCols - 1;
    const maxR = this.foeRows - 1;
    const cols = this.foeCols;
    for (const unit of this.units) {
      if (!unit.alive) continue;
      const gx = Math.max(0, Math.min(maxC, Math.floor(unit.x / cs)));
      const gz = Math.max(0, Math.min(maxR, Math.floor(unit.z / cs)));
      const idx = gz * cols + gx;
      const b = this.foeBuckets[unit.owner][idx];
      if (b.length === 0) this.foeDirtyBuckets[unit.owner].push(idx);
      b.push(unit);
    }
  }

  private updateSupportAuras(dt: number): void {
    const boosters: Unit[] = [];
    for (const unit of this.units) {
      unit.airSpeedBonus = 0;
      unit.airRofBonus = 0;
      unit.airDmgBonus = 0;
      unit.boostedByAir = false;
      if (unit.alive && UNIT_STATS[unit.kind].auraRadius) boosters.push(unit);
    }
    if (!boosters.length) return;
    for (const src of boosters) {
      const stat = UNIT_STATS[src.kind];
      const r = stat.auraRadius ?? 0;
      if (r <= 0) continue;
      const r2 = r * r;
      const spd = stat.auraSpeedBonus ?? 0;
      const rof = stat.auraRofBonus ?? 0;
      const dmg = stat.auraDmgBonus ?? 0;
      const heal = stat.auraRepairRate ?? 0;
      for (const ally of this.units) {
        if (!ally.alive || ally.owner !== src.owner) continue;
        const dx = ally.x - src.x;
        const dz = ally.z - src.z;
        if (dx * dx + dz * dz > r2) continue;
        if (ally.id !== src.id) {
          if (spd > (ally.airSpeedBonus ?? 0)) ally.airSpeedBonus = spd;
          if (rof > (ally.airRofBonus ?? 0)) ally.airRofBonus = rof;
          if (dmg > (ally.airDmgBonus ?? 0)) ally.airDmgBonus = dmg;
          ally.boostedByAir = true;
          if (heal > 0 && ally.hp < ally.hpMax) {
            ally.hp = Math.min(ally.hpMax, ally.hp + heal * dt);
          }
        }
      }
    }
  }

  private computeSeparation(): void {
    const alive = this.sepAlive;
    alive.length = 0;
    const ground: Unit[] = [];
    const flyers: Unit[] = [];
    for (const unit of this.units) {
      unit.sepX = 0;
      unit.sepZ = 0;
      if (!unit.alive) continue;
      alive.push(unit);
      if (UNIT_STATS[unit.kind].flying) flyers.push(unit);
      else ground.push(unit);
    }
    const n = alive.length;
    if (!n) return;
    this.ensureBuffers(n);
    // Ground-only separation so hovering flyers never shove ground troops beneath them.
    if (ground.length > 0) {
      const gn = ground.length;
      const gxs = this.bufX.subarray(0, gn);
      const gzs = this.bufZ.subarray(0, gn);
      const gradii = this.bufRad.subarray(0, gn);
      for (let i = 0; i < gn; i++) {
        gxs[i] = ground[i].x;
        gzs[i] = ground[i].z;
        gradii[i] = UNIT_STATS[ground[i].kind].radius + 0.06;
      }
      const out = getNative().separate(gxs, gzs, gradii);
      for (let i = 0; i < gn; i++) {
        ground[i].sepX = out[i * 2];
        ground[i].sepZ = out[i * 2 + 1];
      }
    }
    // Lightweight air-vs-air separation for hovering drones.
    for (let i = 0; i < flyers.length; i++) {
      const a = flyers[i];
      const ra = UNIT_STATS[a.kind].radius + 0.35;
      for (let j = i + 1; j < flyers.length; j++) {
        const b = flyers[j];
        const minD = ra + UNIT_STATS[b.kind].radius + 0.35;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= minD * minD) continue;
        const d = Math.sqrt(d2) || 0.01;
        const push = (minD - d) * 1.4;
        const nx = dx / d;
        const nz = dz / d;
        a.sepX -= nx * push;
        a.sepZ -= nz * push;
        b.sepX += nx * push;
        b.sepZ += nz * push;
      }
    }
    this.nearEnemyById.clear();
    const native = getNative();
    if (native.nearestEnemies && n <= 512) {
      const xs = this.bufX.subarray(0, n);
      const zs = this.bufZ.subarray(0, n);
      const owners = this.bufOwner.subarray(0, n);
      const sights = this.bufSight.subarray(0, n);
      for (let i = 0; i < n; i++) {
        xs[i] = alive[i].x;
        zs[i] = alive[i].z;
        owners[i] = alive[i].owner;
        sights[i] = UNIT_STATS[alive[i].kind].sight + 2.0;
      }
      const nearIdx = native.nearestEnemies(xs, zs, owners, sights, this.map.w, this.map.h);
      for (let i = 0; i < n; i++) {
        const j = nearIdx[i];
        this.nearEnemyById.set(alive[i].id, j >= 0 && j < n ? alive[j] : null);
      }
      this.nearEnemyReady = true;
    } else {
      this.nearEnemyReady = false;
    }
  }

  private applyMotion(dt: number): void {
    const movers = this.movList;
    movers.length = 0;
    const flyers: Unit[] = [];
    for (const unit of this.units) {
      if (!unit.alive || !unit.moving) continue;
      if (UNIT_STATS[unit.kind].flying) flyers.push(unit);
      else movers.push(unit);
    }
    if (flyers.length > 0) {
      const maxX = this.map.w - 1.2;
      const maxZ = this.map.h - 1.2;
      for (const unit of flyers) {
        const dx = unit.moveX - unit.x;
        const dz = unit.moveZ - unit.z;
        const dist = Math.hypot(dx, dz);
        const speed = this.effectiveSpeed(unit);
        const stepLen = Math.min(dist, speed * dt);
        let vx = dist > 1e-4 ? (dx / dist) * (stepLen / Math.max(dt, 1e-4)) : 0;
        let vz = dist > 1e-4 ? (dz / dist) * (stepLen / Math.max(dt, 1e-4)) : 0;
        vx += unit.sepX * 0.7;
        vz += unit.sepZ * 0.7;
        const vLen = Math.hypot(vx, vz);
        if (vLen > speed * 1.15) {
          const clamp = (speed * 1.15) / vLen;
          vx *= clamp;
          vz *= clamp;
        }
        const nx = Math.max(1.2, Math.min(maxX, unit.x + vx * dt));
        const nz = Math.max(1.2, Math.min(maxZ, unit.z + vz * dt));
        if (Math.hypot(nx - unit.x, nz - unit.z) > 1e-5) {
          unit.yaw = Math.atan2(nx - unit.x, nz - unit.z);
        }
        unit.x = nx;
        unit.z = nz;
        unit.stuckT = 0;
        unit.anim = 'walk';
        unit.moving = false;
      }
    }
    if (!movers.length) return;
    const n = movers.length;
    this.ensureBuffers(n);
    const xs = this.bufX.subarray(0, n);
    const zs = this.bufZ.subarray(0, n);
    const txs = this.bufTx.subarray(0, n);
    const tzs = this.bufTz.subarray(0, n);
    const sx = this.bufSx.subarray(0, n);
    const sz = this.bufSz.subarray(0, n);
    const speeds = this.bufSpeed.subarray(0, n);
    for (let i = 0; i < n; i++) {
      const unit = movers[i];
      xs[i] = unit.x;
      zs[i] = unit.z;
      txs[i] = unit.moveX;
      tzs[i] = unit.moveZ;
      sx[i] = unit.sepX;
      sz[i] = unit.sepZ;
      speeds[i] = this.effectiveSpeed(unit);
    }
    const out = getNative().integrate(xs, zs, txs, tzs, sx, sz, speeds, dt);
    for (let i = 0; i < n; i++) {
      const unit = movers[i];
      const nx = out[i * 4];
      const nz = out[i * 4 + 1];
      const yaw = out[i * 4 + 2];
      const stuck = out[i * 4 + 3] > 0.5;
      const unmoved = Math.abs(nx - unit.x) < 1e-4 && Math.abs(nz - unit.z) < 1e-4;
      if (stuck && unmoved) {
        unit.stuckT += dt;
        const ux = Math.floor(unit.x);
        const uz = Math.floor(unit.z);
        if (!this.isWalkable(ux, uz)) {
          const esc = this.nearestWalkable(ux, uz);
          if (esc) {
            const ex = esc.x + 0.5 - unit.x;
            const ez = esc.z + 0.5 - unit.z;
            const el = Math.hypot(ex, ez) || 1;
            const step = Math.min(el, speeds[i] * dt);
            unit.x += (ex / el) * step;
            unit.z += (ez / el) * step;
            unit.yaw = Math.atan2(ex, ez);
          }
        }
        if (unit.stuckT > 0.45 && unit.repathCd <= 0) {
          unit.needsPath = true;
          unit.repathCd = 0.45;
          unit.stuckT = 0;
        }
      } else {
        if (stuck) {
          unit.stuckT += dt;
          if (unit.stuckT > 0.55 && unit.repathCd <= 0) {
            unit.needsPath = true;
            unit.path = [];
            unit.repathCd = 0.5;
            unit.stuckT = 0;
          }
        } else unit.stuckT = 0;
        const movedDist = Math.hypot(nx - unit.x, nz - unit.z);
        unit.x = nx;
        unit.z = nz;
        if (movedDist > 1e-5) unit.yaw = yaw;
        unit.anim = 'walk';
      }
      // Progress-based stall detection & unstick recovery
      if (Math.hypot(unit.x - unit.stallX, unit.z - unit.stallZ) >= 0.45) {
        unit.stallT = 0;
        unit.stallX = unit.x;
        unit.stallZ = unit.z;
      } else {
        unit.stallT += dt;
        const goalDist = unit.order?.type === 'move' ? Math.hypot(unit.order.x - unit.x, unit.order.z - unit.z) : Infinity;
        if (unit.order?.type === 'move' && unit.stallT > 0.95 && goalDist <= 1.8) {
          unit.order = null;
          unit.path = [];
          unit.stallT = 0;
          unit.anim = 'idle';
        } else if (unit.stallT > 1.0 && goalDist > 1.8) {
          unit.rawPathOnce = true;
          unit.needsPath = true;
          unit.repathCd = 0;
          unit.stallT = 0;
        }
      }
      unit.moving = false;
    }
  }

  private syncGrid(): void {
    const gen = nativeGeneration();
    if (this.uploadedSerial === this.gridSerial && this.nativeGen === gen) return;
    if (this.hnav) {
      this.hnav.rebuild(this.blocked);
      getNative().uploadBlocked(this.hnav.coarseBlocked, this.hnav.coarseW, this.hnav.coarseH);
      getNative().uploadFineBlocked(this.blocked, this.map.w, this.map.h);
    } else {
      getNative().uploadBlocked(this.blocked, this.map.w, this.map.h);
    }
    this.uploadedSerial = this.gridSerial;
    this.nativeGen = gen;
  }

  effectiveSpeed(unit: Unit): number {
    let terrainMul = 1;
    if (!UNIT_STATS[unit.kind].flying) {
      const h = this.sampleHeight(unit.x, unit.z);
      const surf = this.surfaceAt(unit.x, unit.z);
      if (this.map.mapId === 'frost-rift' && h < 0.45) {
        terrainMul = 1.15;
      } else if (this.map.mapId === 'mirror-atoll') {
        if (h >= 0.42) terrainMul = 1.12;
        else if (h < 0.34 && (unit.kind === 'rampart' || unit.kind === 'bastion')) terrainMul = 0.88;
      }
      if (surf === SURFACE_CAUSEWAY) {
        terrainMul = Math.max(terrainMul, 1.1);
      } else if (surf === SURFACE_SCREE) {
        terrainMul *= 0.85;
      }
    }
    const surge = unit.overchargeLeft && unit.overchargeLeft > 0 ? 1.25 : 1;
    const airMul = 1 + (unit.airSpeedBonus ?? 0);
    const factionMul = unit.owner === 1 && this.rival === 'varn' ? VARN_SPEED_BONUS : 1;
    return UNIT_STATS[unit.kind].speed * this.haulMultiplier(unit) * terrainMul * surge * airMul * factionMul;
  }

  private haulMultiplier(unit: Unit): number {
    if (!unit.carry || unit.kind !== 'courier') return 1;
    const drop = this.nearestDropoff(unit.owner, unit.x, unit.z);
    if (!drop) return CARRY_SPEED_FRACTION;
    const boost = haulSpeedFor(drop.kind, drop.boostLeft > 0 ? drop.boostMag : 0);
    // Passive +12% haul speed when hauling to a Waystation near the node (max 10m away).
    let passive = 1;
    if (drop.kind === 'waystation') {
      const node = unit.lastGatherNodeId ? this.nodeById(unit.lastGatherNodeId) : undefined;
      const dropStat = BUILDING_STATS[drop.kind];
      const near = node
        ? distToRect(node.cx + 1, node.cz + 1, drop.cx, drop.cz, dropStat.w, dropStat.h) <= 10
        : distToRect(unit.x, unit.z, drop.cx, drop.cz, dropStat.w, dropStat.h) <= 10;
      if (near) passive = 1.12;
    }
    return CARRY_SPEED_FRACTION * boost * passive;
  }

  private outgoingDamage(unit: Unit): number {
    const base = UNIT_STATS[unit.kind].damage;
    const temperMul = unit.temperLive && unit.temper > 0 ? 1 + unit.temper : 1;
    const obeliskMul = this.obelisk.owner === unit.owner ? 1.1 : 1;
    const airMul = 1 + (unit.airDmgBonus ?? 0);
    return base * temperMul * obeliskMul * airMul;
  }

  private expireTemper(buildingId: number): void {
    for (const unit of this.units) {
      if (!unit.alive || unit.sourceBuilding !== buildingId || !unit.temperLive) continue;
      const ratio = unit.hpMax > 0 ? unit.hp / unit.hpMax : 1;
      const plateMul = unit.kind === 'rampart' && this.kilnFire[unit.owner] === 'plate' ? 1 + KILN_PLATE_HP_BONUS : 1;
      unit.hpMax = UNIT_STATS[unit.kind].hp * plateMul;
      unit.hp = Math.max(1, Math.min(unit.hpMax, ratio * unit.hpMax));
      unit.temperLive = false;
      unit.temper = 0;
    }
  }

  private damage(target: Unit | Building, amount: number, attacker: Unit | null, attackerOwner?: Owner): void {
    if (!target.alive || this.winner !== null) return;
    let finalAmount = amount;
    if (attacker && attacker.kills >= 3) {
      finalAmount *= 1.1;
    }
    if (this.isUnit(target) && target.kind === 'rampart' && this.kilnFire[target.owner] === 'plate') {
      finalAmount *= 1 - KILN_PLATE_ARMOR;
    }
    const pt = this.aimPoint(target);
    if (this.aegisDomes.some((d) => d.owner === target.owner && d.left > 0 && Math.hypot(pt.x - d.x, pt.z - d.z) <= d.radius)) {
      finalAmount *= 1 - DOME_DAMAGE_REDUCTION;
    }
    // Three-way balance: Aegis Wardens gain modest shield resilience near their finished structures.
    if (target.owner === 1 && this.rival === 'aegis') {
      const nearPylon = this.buildings.some((b) => {
        if (!b.alive || b.owner !== 1 || b.buildLeft > 0) return false;
        const st = BUILDING_STATS[b.kind];
        return Math.hypot(pt.x - (b.cx + st.w / 2), pt.z - (b.cz + st.h / 2)) <= AEGIS_PYLON_RANGE;
      });
      if (nearPylon) finalAmount *= AEGIS_PYLON_DAMAGE_MUL;
    }
    if (this.immortalUnits) {
      const hpMax = this.isUnit(target) ? target.hpMax : BUILDING_STATS[target.kind].hp;
      target.hp = Math.max(hpMax * 0.15, target.hp - finalAmount);
    } else {
      target.hp -= finalAmount;
    }
    target.flash = 0.14;
    if (!this.isUnit(target)) target.lastHitAt = this.time;
    const hitByOwner = attacker?.owner ?? attackerOwner;
    if (target.owner === 0 && hitByOwner === 1) {
      const hit = this.aimPoint(target);
      this.events.push({ type: 'contact', owner: 0, x: hit.x, z: hit.z });
      if (this.time - this.lastAlert > 12) {
        this.lastAlert = this.time;
        this.events.push({ type: 'underAttack', owner: 0, x: hit.x, z: hit.z });
      }
    }
    // Wake idle non-holding combat units to retaliate against visible attackers instead of standing frozen.
    if (
      target.hp > 0 &&
      this.isUnit(target) &&
      target.kind !== 'courier' &&
      !target.hold &&
      !target.order &&
      attacker &&
      attacker.alive &&
      attacker.owner !== target.owner &&
      Math.hypot(attacker.x - target.x, attacker.z - target.z) <= UNIT_STATS[target.kind].sight + 2
    ) {
      target.order = { type: 'attack', targetId: attacker.id, resume: null };
      this.clearPath(target);
    }
    if (target.hp > 0) return;
    target.hp = 0;
    target.alive = false;
    if (attacker && attacker.alive && attacker.owner !== target.owner) {
      attacker.kills += 1;
    }
    const point = this.aimPoint(target);
    let deathVariant: number | undefined;
    if (this.isUnit(target)) {
      target.deathT = 0;
      target.deathVisible = target.owner === 0 || this.cellVisible(0, target.x, target.z);
      target.deathVariant = ((((target.id * 2654435761) ^ Math.floor(this.time * 97)) >>> 0) % 5) as 0 | 1 | 2 | 3 | 4;
      deathVariant = target.deathVariant;
      target.anim = 'death';
      target.order = null;
    } else {
      this.expireTemper(target.id);
      target.boostMag = 0;
      target.boostLeft = 0;
      const refund = target.queue;
      for (const item of refund) {
        refundCost(this.players[target.owner], UNIT_STATS[item.kind]);
      }
      target.queue = [];
      this.rebuildBlocked();
      this.fogDirty = true;
      if (target.kind === 'foundry' || target.kind === 'armory') {
        this.pushMilestone(
          target.owner === 1 ? 'Hall Shattered' : 'Hall Lost',
          target.owner === 1 ? 0 : 1,
          target.owner === 1 ? '#ffe066' : '#ff7a6b',
        );
      }
    }
    this.events.push({ type: 'death', owner: target.owner, kind: target.kind, x: point.x, z: point.z, variant: deathVariant });
    if (!this.isUnit(target) && target.kind === 'foundry') this.checkWin();
  }

  private checkWin(): void {
    if (this.winner !== null) return;
    if (this.sandbox) return;
    const lumen = this.buildings.some((b) => b.alive && b.owner === 0 && b.kind === 'foundry');
    if (this.boardTwist === 'endless-waves') {
      if (!lumen) {
        this.winner = 1;
        this.events.push({ type: 'win', winner: 1 });
      }
      return;
    }
    const umbra = this.buildings.some((b) => b.alive && b.owner === 1 && b.kind === 'foundry');
    if (lumen && !umbra) {
      this.winner = 0;
      this.events.push({ type: 'win', winner: 0 });
    } else if (umbra && !lumen) {
      this.winner = 1;
      this.events.push({ type: 'win', winner: 1 });
    }
  }

  private updateFog(force: boolean): void {
    if (!force && !this.fogDirty && this.time - this.lastFog < 0.25) return;
    this.lastFog = this.time;
    this.fogDirty = false;
    this.fogSerial++;
    if (this.boardTwist === 'open-table' || this.sandbox) {
      this.fog[0].fill(2);
      this.fog[1].fill(2);
      this.fogFullReset = true;
      this.fogChanged.length = 0;
      this.refreshGhosts();
      return;
    }
    const w = this.map.w;
    const h = this.map.h;
    if (w * h > DIRECT_NAV_CELLS) {
      this.updateFogSparse(w, h);
      this.refreshGhosts();
      return;
    }
    for (const owner of [0, 1] as const) {
      const xs: number[] = [];
      const zs: number[] = [];
      const rs: number[] = [];
      for (const unit of this.units) {
        if (!unit.alive || unit.owner !== owner) continue;
        xs.push(Math.floor(unit.x));
        zs.push(Math.floor(unit.z));
        const padBonus = this.surfaceAt(unit.x, unit.z) === SURFACE_RESONANT ? 2 : 0;
        rs.push(UNIT_STATS[unit.kind].sight + padBonus);
      }
      for (const building of this.buildings) {
        if (!building.alive || building.owner !== owner) continue;
        const stat = BUILDING_STATS[building.kind];
        const center = this.centerOf(building.cx, building.cz, stat.w, stat.h);
        xs.push(Math.floor(center.x));
        zs.push(Math.floor(center.z));
        rs.push(stat.sight);
      }
      for (const flare of this.scanFlares) {
        if (flare.owner !== owner) continue;
        xs.push(Math.floor(flare.x));
        zs.push(Math.floor(flare.z));
        rs.push(7.5);
      }
      const next = getNative().updateFog(
        this.fog[owner],
        w,
        h,
        Int32Array.from(xs),
        Int32Array.from(zs),
        Float32Array.from(rs),
      );
      this.fog[owner].set(next);
    }
    this.refreshGhosts();
  }

  /** O(lit) fog update for large maps — only decays previously visible discs and stamps current vision. */
  private updateFogSparse(w: number, h: number): void {
    const mark = this.fogMark;
    for (const owner of [0, 1] as const) {
      const fog = this.fog[owner];
      const lit = this.litCells[owner];
      const track = owner === 0 && !this.fogFullReset && mark !== null;
      const prevLit = track ? lit.slice() : null;
      for (let i = 0; i < lit.length; i++) {
        const idx = lit[i];
        if (fog[idx] === 2) {
          fog[idx] = 1;
          if (track) mark[idx] = 1;
        }
      }
      lit.length = 0;
      const stampDisc = (cx: number, cz: number, r: number) => {
        const r2 = r * r;
        const ri = Math.ceil(r);
        const z0 = Math.max(0, cz - ri);
        const z1 = Math.min(h - 1, cz + ri);
        const x0 = Math.max(0, cx - ri);
        const x1 = Math.min(w - 1, cx + ri);
        for (let z = z0; z <= z1; z++) {
          const dz = z - cz;
          const dz2 = dz * dz;
          const row = z * w;
          for (let x = x0; x <= x1; x++) {
            const dx = x - cx;
            if (dx * dx + dz2 > r2) continue;
            const idx = row + x;
            if (fog[idx] !== 2) {
              if (track) {
                if (mark[idx] === 1) mark[idx] = 0;
                else this.fogChanged.push(idx);
              }
              fog[idx] = 2;
              lit.push(idx);
            }
          }
        }
      };
      for (const unit of this.units) {
        if (!unit.alive || unit.owner !== owner) continue;
        const padBonus = this.surfaceAt(unit.x, unit.z) === SURFACE_RESONANT ? 2 : 0;
        stampDisc(Math.floor(unit.x), Math.floor(unit.z), UNIT_STATS[unit.kind].sight + padBonus);
      }
      for (const building of this.buildings) {
        if (!building.alive || building.owner !== owner) continue;
        const stat = BUILDING_STATS[building.kind];
        const center = this.centerOf(building.cx, building.cz, stat.w, stat.h);
        stampDisc(Math.floor(center.x), Math.floor(center.z), stat.sight);
      }
      for (const flare of this.scanFlares) {
        if (flare.owner !== owner) continue;
        stampDisc(Math.floor(flare.x), Math.floor(flare.z), 7.5);
      }
      if (track && prevLit) {
        for (let i = 0; i < prevLit.length; i++) {
          const idx = prevLit[i];
          if (mark[idx] === 1) {
            mark[idx] = 0;
            this.fogChanged.push(idx);
          }
        }
      }
    }
  }

  private refreshGhosts(): void {
    const seen = new Set<number>();
    for (const building of this.buildings) {
      if (!building.alive || building.owner === 0) continue;
      const stat = BUILDING_STATS[building.kind];
      if (!this.footprintVisible(0, building.cx, building.cz, stat.w, stat.h)) continue;
      this.ghosts.set(building.id, {
        id: building.id,
        kind: building.kind,
        owner: building.owner,
        cx: building.cx,
        cz: building.cz,
      });
      seen.add(building.id);
    }
    for (const [id, ghost] of this.ghosts) {
      const stat = BUILDING_STATS[ghost.kind];
      const looking = this.footprintVisible(0, ghost.cx, ghost.cz, stat.w, stat.h);
      if (looking && !seen.has(id)) this.ghosts.delete(id);
    }
  }

  private cullUnits(): void {
    for (let i = this.units.length - 1; i >= 0; i--) {
      const unit = this.units[i];
      if (!unit.alive && unit.deathT > 1.8) {
        this.units.splice(i, 1);
        this.unitMap.delete(unit.id);
      }
    }
  }

  private addBuilding(owner: Owner, kind: BuildingKind, cx: number, cz: number, buildTime: number): Building {
    const stat = BUILDING_STATS[kind];
    const center = this.centerOf(cx, cz, stat.w, stat.h);
    const rallyZ = owner === 0 ? cz + stat.h + 0.6 : cz - 0.6;
    const building: Building = {
      id: this.nextId++,
      kind,
      owner,
      cx,
      cz,
      hp: stat.hp,
      buildLeft: buildTime,
      buildTotal: Math.max(buildTime, 0.001),
      queue: [],
      alive: true,
      rallyX: center.x,
      rallyZ,
      flash: 0,
      lastHitAt: -99,
      boostMag: 0,
      boostLeft: 0,
      boostStacks: 0,
      boostCooldown: 0,
      boostScene: '',
      attackT: 0,
    };
    this.buildings.push(building);
    this.buildingMap.set(building.id, building);
    return building;
  }

  private addUnit(owner: Owner, kind: UnitKind, x: number, z: number): Unit {
    const baseHp = UNIT_STATS[kind].hp * (kind === 'rampart' && this.kilnFire[owner] === 'plate' ? 1 + KILN_PLATE_HP_BONUS : 1);
    const unit: Unit = {
      id: this.nextId++,
      kind,
      owner,
      x,
      z,
      hp: baseHp,
      yaw: 0,
      order: null,
      path: [],
      pathI: 0,
      carry: null,
      gatherT: GATHER_TIME,
      attackT: 0,
      anim: 'idle',
      animPhase: this.nextId * 0.37,
      alive: true,
      deathT: 0,
      deathVariant: 0,
      deathVisible: true,
      stuckT: 0,
      stallT: 0,
      stallX: x,
      stallZ: z,
      hold: false,
      flash: 0,
      needsPath: false,
      pathGoalX: x,
      pathGoalZ: z,
      repathCd: 0,
      sepX: 0,
      sepZ: 0,
      moving: false,
      moveX: x,
      moveZ: z,
      sourceBuilding: 0,
      temper: 0,
      temperLive: false,
      hpMax: baseHp,
      rescoreT: (this.nextId % 10) * (GATHER_RESCORE_INTERVAL / 10),
      returnStallT: 0,
      lastGatherNodeId: 0,
      kills: 0,
      airSpeedBonus: 0,
      airRofBonus: 0,
      airDmgBonus: 0,
      boostedByAir: false,
    };
    this.units.push(unit);
    this.unitMap.set(unit.id, unit);
    return unit;
  }

  private spawnTrained(building: Building, kind: UnitKind): void {
    const stat = BUILDING_STATS[building.kind];
    const ring = this.adjacentCells(building.cx, building.cz, stat.w, stat.h);
    ring.sort(
      (a, b) =>
        (a.x + 0.5 - building.rallyX) ** 2 +
        (a.z + 0.5 - building.rallyZ) ** 2 -
        ((b.x + 0.5 - building.rallyX) ** 2 + (b.z + 0.5 - building.rallyZ) ** 2),
    );
    const spot = ring[0] ?? { x: building.cx, z: building.cz };
    const salt = (this.spawnSalt++ % 7) * 0.04;
    const unit = this.addUnit(building.owner, kind, spot.x + 0.35 + salt, spot.z + 0.35);
    const center = this.centerOf(building.cx, building.cz, stat.w, stat.h);
    unit.yaw = Math.atan2(unit.x - center.x, unit.z - center.z);
    unit.sourceBuilding = building.id;
    const temper = temperFor(building.kind, building.boostLeft > 0 ? building.boostMag : 0);
    if (temper > 0) {
      unit.temper = temper;
      unit.temperLive = true;
      unit.hpMax = unit.hpMax * (1 + temper);
      unit.hp = unit.hpMax;
    }
    if (kind === 'courier' && building.rallyNodeId) {
      const targetNode = this.nodeById(building.rallyNodeId);
      if (targetNode && targetNode.amount > 0) {
        this.command(building.owner, [unit.id], {
          type: 'gather',
          nodeId: targetNode.id,
          x: targetNode.cx + 1,
          z: targetNode.cz + 1,
        });
        return;
      }
    }
    if (Math.hypot(building.rallyX - unit.x, building.rallyZ - unit.z) > 1.8) {
      this.command(building.owner, [unit.id], {
        type: 'move',
        x: building.rallyX,
        z: building.rallyZ,
        attackMove: kind !== 'courier',
      });
    } else if (kind === 'courier') {
      const node = this.nearestNodeForCourier(unit);
      if (node) unit.order = { type: 'gather', nodeId: node.id };
    }
  }

  private pickProduction(owner: Owner, kind: BuildingKind, preferred?: number): Building | undefined {
    if (preferred !== undefined) {
      const chosen = this.buildingById(preferred);
      if (
        chosen &&
        chosen.alive &&
        chosen.owner === owner &&
        chosen.kind === kind &&
        chosen.buildLeft <= 0 &&
        chosen.queue.length < QUEUE_LIMIT
      ) {
        return chosen;
      }
    }
    let best: Building | undefined;
    let bestQueue = Infinity;
    for (const building of this.buildings) {
      if (!building.alive || building.owner !== owner || building.kind !== kind || building.buildLeft > 0) continue;
      if (building.queue.length >= QUEUE_LIMIT) continue;
      if (building.queue.length < bestQueue) {
        best = building;
        bestQueue = building.queue.length;
      }
    }
    return best;
  }

  private forEachEnemyUnitNear(attackerOwner: Owner, x: number, z: number, radius: number, fn: (foe: Unit, d: number) => void): void {
    const enemyOwner: Owner = attackerOwner === 0 ? 1 : 0;
    const buckets = this.foeBuckets[enemyOwner];
    const cs = this.foeCellSize;
    const maxC = this.foeCols - 1;
    const maxR = this.foeRows - 1;
    const cols = this.foeCols;
    const minGx = Math.max(0, Math.floor((x - radius) / cs));
    const maxGx = Math.min(maxC, Math.floor((x + radius) / cs));
    const minGz = Math.max(0, Math.floor((z - radius) / cs));
    const maxGz = Math.min(maxR, Math.floor((z + radius) / cs));
    for (let gz = minGz; gz <= maxGz; gz++) {
      const row = gz * cols;
      for (let gx = minGx; gx <= maxGx; gx++) {
        for (const other of buckets[row + gx]) {
          if (!other.alive) continue;
          const d = Math.hypot(other.x - x, other.z - z);
          if (d <= radius) fn(other, d);
        }
      }
    }
  }

  private applySplash(attacker: Unit, excludeId: number, x: number, z: number, radius: number, splashDmg: number): void {
    this.forEachEnemyUnitNear(attacker.owner, x, z, radius, (foe) => {
      if (foe.id !== excludeId) this.damage(foe, splashDmg, attacker);
    });
    for (const building of this.buildings) {
      if (!building.alive || building.owner === attacker.owner || building.id === excludeId) continue;
      const stat = BUILDING_STATS[building.kind];
      if (distToRect(x, z, building.cx, building.cz, stat.w, stat.h) <= radius) {
        this.damage(building, splashDmg, attacker);
      }
    }
  }

  private applyChainArc(attacker: Unit, excludeId: number, x: number, z: number, range: number, arcDmg: number, focused = false): void {
    let closest: Unit | null = null;
    let bestD = range;
    this.forEachEnemyUnitNear(attacker.owner, x, z, range, (foe, d) => {
      if (foe.id !== excludeId && d < bestD) {
        bestD = d;
        closest = foe;
      }
    });
    if (!closest) return;
    const secondary: Unit = closest;
    this.damage(secondary, arcDmg, attacker);
    this.events.push({
      type: 'attack',
      owner: attacker.owner,
      kind: attacker.kind,
      unitId: attacker.id,
      targetId: secondary.id,
      x,
      z,
      tx: secondary.x,
      tz: secondary.z,
      ranged: true,
      secondary: true,
      focused,
    });
  }

  /** Marks an enemy unit/building for coordinated focus fire for FOCUS_DURATION seconds. */
  setFocusTarget(owner: Owner, targetId: number): boolean {
    const target = this.combatantById(targetId);
    if (!target || !target.alive || target.owner === owner) return false;
    const prev = this.focusMarks[owner];
    this.focusMarks[owner] = { targetId, until: this.time + FOCUS_DURATION };
    if (!prev || prev.targetId !== targetId) {
      const point = this.aimPoint(target);
      this.events.push({ type: 'focusMark', owner, targetId, x: point.x, z: point.z });
    }
    return true;
  }

  focusTargetId(owner: Owner): number | null {
    const mark = this.focusMarks[owner];
    if (!mark || this.time > mark.until) {
      this.focusMarks[owner] = null;
      return null;
    }
    const target = this.combatantById(mark.targetId);
    if (!target || !target.alive) {
      this.focusMarks[owner] = null;
      return null;
    }
    return mark.targetId;
  }

  focusSummary(owner: Owner): { targetId: number; attackers: number; combinedArms: boolean } | null {
    const targetId = this.focusTargetId(owner);
    if (targetId === null) return null;
    let attackers = 0;
    let hasFrontline = false;
    let hasRanged = false;
    for (const u of this.units) {
      if (!u.alive || u.owner !== owner || u.kind === 'courier') continue;
      if (u.order?.type === 'attack' && u.order.targetId === targetId) {
        attackers++;
        if (u.kind === 'rampart' || u.kind === 'bastion') hasFrontline = true;
        else hasRanged = true;
      }
    }
    return { targetId, attackers, combinedArms: hasFrontline && hasRanged };
  }

  private combatTactics(
    unit: Unit,
    target: Unit | Building,
    point: { x: number; z: number },
  ): { rangeBonus: number; dmgMul: number; cooldownMul: number; focused: boolean; highGround: boolean; combinedArms: boolean } {
    const stats = UNIT_STATS[unit.kind];
    const highGround = this.sampleHeight(unit.x, unit.z) - this.sampleHeight(point.x, point.z) >= HIGH_GROUND_DELTA;
    const lancePassive = unit.kind === 'dart' && this.kilnFire[unit.owner] === 'lance';
    const rangeBonus =
      (highGround && stats.range > 2
        ? HIGH_GROUND_RANGE_BONUS + (this.map.mapId === 'twin-spires' ? 0.5 : 0)
        : 0) + (lancePassive ? stats.range * KILN_LANCE_RANGE_BONUS : 0);
    const hgBonus = this.map.mapId === 'stepped-quarry' ? HIGH_GROUND_DMG_BONUS + 0.05 : HIGH_GROUND_DMG_BONUS;
    let dmgMul = highGround ? 1 + hgBonus : 1;
    let cooldownMul = (lancePassive ? 1 / (1 + KILN_LANCE_ROF_BONUS) : 1) * (unit.airRofBonus ? 1 / (1 + unit.airRofBonus) : 1);
    let focused = false;
    let combinedArms = false;

    const focus = this.focusSummary(unit.owner);
    if (focus && focus.targetId === target.id && focus.attackers >= 2) {
      focused = true;
      cooldownMul *= 1 / (1 + Math.min(0.3, 0.08 + focus.attackers * 0.055));
      if (focus.combinedArms) {
        dmgMul += COMBINED_ARMS_DMG_BONUS;
        combinedArms = true;
      }
    }
    return { rangeBonus, dmgMul, cooldownMul, focused, highGround, combinedArms };
  }

  private stepRepair(unit: Unit, targetId: number, dt: number): void {
    const targetUnit = this.unitById(targetId);
    if (targetUnit && targetUnit.alive && targetUnit.owner === unit.owner && targetUnit.id !== unit.id) {
      if (targetUnit.hp >= targetUnit.hpMax) {
        const node = this.nearestNodeForCourier(unit);
        unit.order = node ? { type: 'gather', nodeId: node.id } : null;
        this.clearPath(unit);
        return;
      }
      const dist = Math.hypot(targetUnit.x - unit.x, targetUnit.z - unit.z);
      if (dist > 1.45) {
        this.seek(unit, targetUnit.x, targetUnit.z);
      } else {
        unit.path = [];
        unit.anim = 'build';
        unit.yaw = Math.atan2(targetUnit.x - unit.x, targetUnit.z - unit.z);
        targetUnit.hp = Math.min(targetUnit.hpMax, targetUnit.hp + COURIER_REPAIR_UNIT_RATE * dt);
      }
      return;
    }
    const targetBuilding = this.buildingById(targetId);
    if (targetBuilding && targetBuilding.alive && targetBuilding.owner === unit.owner && targetBuilding.buildLeft <= 0) {
      const bStat = BUILDING_STATS[targetBuilding.kind];
      if (targetBuilding.hp >= bStat.hp) {
        const node = this.nearestNodeForCourier(unit);
        unit.order = node ? { type: 'gather', nodeId: node.id } : null;
        this.clearPath(unit);
        return;
      }
      const stand = this.approachPoint(targetBuilding.cx, targetBuilding.cz, bStat.w, bStat.h, unit.x, unit.z, unit.id);
      if (Math.hypot(stand.x - unit.x, stand.z - unit.z) > 1.05 && distToRect(unit.x, unit.z, targetBuilding.cx, targetBuilding.cz, bStat.w, bStat.h) > 1.15) {
        this.seek(unit, stand.x, stand.z);
      } else {
        unit.path = [];
        unit.anim = 'build';
        const center = this.centerOf(targetBuilding.cx, targetBuilding.cz, bStat.w, bStat.h);
        unit.yaw = Math.atan2(center.x - unit.x, center.z - unit.z);
        targetBuilding.hp = Math.min(bStat.hp, targetBuilding.hp + COURIER_REPAIR_BUILDING_RATE * dt);
      }
      return;
    }
    unit.order = null;
    this.clearPath(unit);
  }

  private nearestFoe(unit: Unit, radius: number): Unit | Building | null {
    let best: Unit | Building | null = null;
    let bestD = radius;
    const maxCached = UNIT_STATS[unit.kind].sight + 2.0;
    if (this.nearEnemyReady && radius <= maxCached && this.nearEnemyById.has(unit.id)) {
      const cached = this.nearEnemyById.get(unit.id);
      if (cached === null) {
        best = null;
      } else if (cached && cached.alive && cached.owner !== unit.owner) {
        const d = Math.hypot(cached.x - unit.x, cached.z - unit.z);
        if (d < bestD) {
          bestD = d;
          best = cached;
        }
      } else {
        this.forEachEnemyUnitNear(unit.owner, unit.x, unit.z, radius, (other, d) => {
          if (d < bestD) {
            bestD = d;
            best = other;
          }
        });
      }
    } else {
      this.forEachEnemyUnitNear(unit.owner, unit.x, unit.z, radius, (other, d) => {
        if (d < bestD) {
          bestD = d;
          best = other;
        }
      });
    }
    for (const building of this.buildings) {
      if (!building.alive || building.owner === unit.owner) continue;
      const d = this.distanceTo(unit, building);
      if (d < bestD) {
        bestD = d;
        best = building;
      }
    }
    return best;
  }

  private fillGatherCounts(owner: Owner, excludeId: number): Map<number, number> {
    const counts = this.gatherCounts;
    counts.clear();
    for (const unit of this.units) {
      if (!unit.alive || unit.owner !== owner || unit.id === excludeId) continue;
      if (unit.order?.type === 'gather') {
        counts.set(unit.order.nodeId, (counts.get(unit.order.nodeId) ?? 0) + 1);
      }
    }
    return counts;
  }

  private gatherRoundTrip(unit: Unit, node: ResourceNode): number {
    const drop = this.nearestDropoff(unit.owner, node.cx + 1, node.cz + 1);
    const dropStat = drop ? BUILDING_STATS[drop.kind] : null;
    const dropDist = drop && dropStat ? distToRect(node.cx + 1, node.cz + 1, drop.cx, drop.cz, dropStat.w, dropStat.h) : 12;
    return Math.max(1, this.nodeDist(unit.x, unit.z, node) * 0.35 + dropDist);
  }

  /** Spawn a 1-off semi-unique relic deposit immediately on an open walkable 2x2 mesa site. */
  spawnRelicNow(kind?: RelicResourceKind, preferX?: number, preferZ?: number): ResourceNode | null {
    const relicKind = kind ?? RELIC_RESOURCES[this.relicCycle % RELIC_RESOURCES.length];
    const anchors = this.map.sites.relicAnchors;
    const start = this.relicCycle % Math.max(1, anchors.length);
    const ordered: { x: number; z: number }[] = [];
    if (preferX !== undefined && preferZ !== undefined) ordered.push({ x: preferX, z: preferZ });
    for (let i = 0; i < anchors.length; i++) ordered.push(anchors[(start + i) % anchors.length]);

    for (const anchor of ordered) {
      const spot = this.findRelicPad(anchor.x, anchor.z);
      if (!spot) continue;
      const amount = NODE_AMOUNT[relicKind];
      const node: ResourceNode = {
        id: this.nextId++,
        kind: relicKind,
        cx: spot.x,
        cz: spot.z,
        amount,
        initial: amount,
      };
      this.nodes.push(node);
      this.nodeMap.set(node.id, node);
      this.rebuildBlocked();
      this.relicCycle++;
      this.events.push({ type: 'relicSpawn', nodeId: node.id, kind: relicKind, x: node.cx + 1, z: node.cz + 1 });
      return node;
    }
    return null;
  }

  private updateFeatures(dt: number): void {
    for (const feat of this.features) {
      if (feat.active || feat.respawnLeft <= 0) continue;
      feat.respawnLeft = Math.max(0, feat.respawnLeft - dt);
      if (feat.respawnLeft <= 0) {
        const stat = MAP_FEATURE_STATS[feat.kind];
        feat.active = true;
        feat.hp = stat.hp;
        feat.hpMax = stat.hp;
        feat.harvestLeft = stat.harvestTime;
        feat.harvestTotal = stat.harvestTime;
        this.events.push({ type: 'featureReset', featureId: feat.id, kind: feat.kind, x: feat.cx + 0.5, z: feat.cz + 0.5 });
      }
    }
  }

  private stepHarvestFeature(unit: Unit, featureId: number, dt: number): void {
    const feat = this.featureById(featureId);
    if (!feat || !feat.active) {
      const node = unit.kind === 'courier' ? this.nearestNodeForCourier(unit) : null;
      unit.order = node ? { type: 'gather', nodeId: node.id } : null;
      this.clearPath(unit);
      return;
    }
    const stand = this.approachPoint(feat.cx, feat.cz, 1, 1, unit.x, unit.z, unit.id);
    if (Math.hypot(stand.x - unit.x, stand.z - unit.z) > 0.82 && distToRect(unit.x, unit.z, feat.cx, feat.cz, 1, 1) > 0.95) {
      this.seek(unit, stand.x, stand.z);
      return;
    }
    unit.path = [];
    unit.anim = feat.kind === 'warden' ? 'build' : 'gather';
    unit.yaw = Math.atan2(feat.cx + 0.5 - unit.x, feat.cz + 0.5 - unit.z);
    // Requires completing the full harvest/repair channel before granting output.
    feat.harvestLeft -= dt;
    if (feat.harvestLeft > 0) return;
    this.completeFeature(feat, unit.owner, 'harvest');
    const node = unit.kind === 'courier' ? this.nearestNodeForCourier(unit) : null;
    unit.order = node ? { type: 'gather', nodeId: node.id } : null;
    this.clearPath(unit);
  }

  private stepAttackFeature(unit: Unit, featureId: number, dt: number): void {
    void dt;
    const feat = this.featureById(featureId);
    if (!feat || !feat.active) {
      unit.order = null;
      this.clearPath(unit);
      return;
    }
    const stats = UNIT_STATS[unit.kind];
    const tx = feat.cx + 0.5;
    const tz = feat.cz + 0.5;
    const dist = distToRect(unit.x, unit.z, feat.cx, feat.cz, 1, 1);
    if (dist > stats.range) {
      this.seek(unit, tx, tz);
      return;
    }
    unit.path = [];
    unit.yaw = Math.atan2(tx - unit.x, tz - unit.z);
    unit.anim = 'attack';
    if (unit.attackT > 0) return;
    unit.attackT = stats.cooldown;
    const dmg = this.outgoingDamage(unit);
    feat.hp -= dmg;
    this.events.push({
      type: 'attack',
      owner: unit.owner,
      kind: unit.kind,
      unitId: unit.id,
      x: unit.x,
      z: unit.z,
      tx,
      tz,
      ranged: stats.range > 2,
    });
    // Must reach minimum damage threshold (hp <= 0) before awarding output.
    if (feat.hp > 0) return;
    this.completeFeature(feat, unit.owner, 'attack');
    unit.order = null;
    this.clearPath(unit);
  }

  private completeFeature(feat: MapFeature, owner: Owner, mode: 'harvest' | 'attack'): void {
    if (!feat.active) return;
    const stat = MAP_FEATURE_STATS[feat.kind];
    const reward = mode === 'harvest' ? stat.harvestReward : stat.attackReward;
    const stock = this.players[owner];
    if (reward.shard) stock.shard += reward.shard;
    if (reward.flux) stock.flux += reward.flux;
    if (reward.cinder) stock.cinder += reward.cinder;
    if (mode === 'harvest' && stat.harvestReward.unit) {
      const cells = this.adjacentCells(feat.cx, feat.cz, 1, 1);
      const spot = cells[0] ?? { x: feat.cx, z: feat.cz };
      const claimed = this.addUnit(owner, stat.harvestReward.unit, spot.x + 0.5, spot.z + 0.5);
      claimed.yaw = Math.atan2(this.map.w / 2 - claimed.x, this.map.h / 2 - claimed.z);
    }
    feat.active = false;
    this.stats.featuresClaimed[owner] += 1;
    feat.hp = 0;
    feat.harvestLeft = 0;
    feat.respawnLeft = stat.respawnTime;
    this.events.push({
      type: 'featureClaimed',
      owner,
      kind: feat.kind,
      mode,
      x: feat.cx + 0.5,
      z: feat.cz + 0.5,
    });
  }

  private updateRelics(): void {
    if (this.time < this.nextRelicAt) return;
    const active = this.nodes.filter((n) => n.amount > 0 && isRelicKind(n.kind)).length;
    if (active < RELIC_MAX_ACTIVE) this.spawnRelicNow();
    const interval = this.boardTwist === 'relic-rush' ? 40 : RELIC_SPAWN_INTERVAL;
    this.nextRelicAt = this.time + interval;
  }

  private removeNode(nodeId: number): void {
    const idx = this.nodes.findIndex((n) => n.id === nodeId);
    if (idx !== -1) this.nodes.splice(idx, 1);
    this.nodeMap.delete(nodeId);
    this.rebuildBlocked();
  }

  private findRelicPad(ax: number, az: number): { x: number; z: number } | null {
    for (let r = 0; r <= 6; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const cx = ax + dx;
          const cz = az + dz;
          if (this.canPlaceNodePad(cx, cz)) return { x: cx, z: cz };
        }
      }
    }
    return null;
  }

  private canPlaceNodePad(cx: number, cz: number): boolean {
    const w = this.map.w;
    const h = this.map.h;
    if (cx < 2 || cz < 2 || cx + 2 > w - 2 || cz + 2 > h - 2) return false;
    for (let z = cz; z < cz + 2; z++) {
      for (let x = cx; x < cx + 2; x++) {
        if (this.map.terrainBlocked[z * w + x] || this.structureAt(x, z)) return false;
      }
    }
    for (const unit of this.units) {
      if (!unit.alive) continue;
      if (unit.x >= cx - 0.5 && unit.x < cx + 2.5 && unit.z >= cz - 0.5 && unit.z < cz + 2.5) return false;
    }
    let approach = 0;
    for (let z = cz - 1; z <= cz + 2; z++) {
      for (let x = cx - 1; x <= cx + 2; x++) {
        if (x >= cx && x < cx + 2 && z >= cz && z < cz + 2) continue;
        if (!this.map.terrainBlocked[z * w + x] && !this.structureAt(x, z)) approach++;
      }
    }
    return approach >= 2;
  }

  /**
   * Score unsaturated nodes by amount / round-trip distance and return the best
   * switch for this Courier, or null if the current node is already optimal within 25%.
   */
  private bestGatherNode(unit: Unit, kind: ResourceKind): ResourceNode | null {
    if (isRelicKind(kind)) return null;
    const counts = this.fillGatherCounts(unit.owner, unit.id);
    let best: ResourceNode | null = null;
    let bestScore = -Infinity;
    for (const node of this.nodes) {
      if (node.kind !== kind || node.amount <= 0) continue;
      if ((counts.get(node.id) ?? 0) >= NODE_SATURATION) continue;
      const score = node.amount / this.gatherRoundTrip(unit, node);
      if (score > bestScore) {
        bestScore = score;
        best = node;
      }
    }
    if (!best) return null;
    const current = unit.order?.type === 'gather' ? this.nodeById(unit.order.nodeId) : null;
    if (!current) return best;
    if (best.id === current.id) return null;
    const currentScore = current.amount / this.gatherRoundTrip(unit, current);
    return bestScore > currentScore * 1.25 ? best : null;
  }

  /** Prefer unsaturated non-empty nodes nearest to the Courier; fall back to any non-empty core node. */
  private nearestNodeForCourier(unit: Unit, prefer?: ResourceKind): ResourceNode | null {
    const corePrefer = prefer && isRelicKind(prefer) ? undefined : prefer;
    const counts = this.fillGatherCounts(unit.owner, unit.id);
    let best: ResourceNode | null = null;
    let bestD = Infinity;
    for (const node of this.nodes) {
      if (node.amount <= 0) continue;
      if (!corePrefer && isRelicKind(node.kind)) continue;
      if (corePrefer && node.kind !== corePrefer) continue;
      if ((counts.get(node.id) ?? 0) >= NODE_SATURATION) continue;
      const d = this.nodeDist(unit.x, unit.z, node);
      if (d < bestD) {
        bestD = d;
        best = node;
      }
    }
    if (best) return best;
    return this.nearestNode(unit.x, unit.z, corePrefer);
  }

  nearestNode(x: number, z: number, prefer?: ResourceKind): ResourceNode | null {
    let best: ResourceNode | null = null;
    let bestD = Infinity;
    for (const node of this.nodes) {
      if (node.amount <= 0) continue;
      if (!prefer && isRelicKind(node.kind)) continue;
      if (prefer && node.kind !== prefer) continue;
      const d = this.nodeDist(x, z, node);
      if (d < bestD) {
        bestD = d;
        best = node;
      }
    }
    if (best || !prefer) return best;
    return this.nearestNode(x, z);
  }

  private nearestDropoff(owner: Owner, x: number, z: number): Building | null {
    let best: Building | null = null;
    let bestD = Infinity;
    for (const building of this.buildings) {
      if (!building.alive || building.owner !== owner || building.buildLeft > 0) continue;
      if (!BUILDING_STATS[building.kind].dropoff) continue;
      const stat = BUILDING_STATS[building.kind];
      const d = distToRect(x, z, building.cx, building.cz, stat.w, stat.h);
      if (d < bestD) {
        bestD = d;
        best = building;
      }
    }
    return best;
  }

  private distanceTo(unit: Unit, target: Unit | Building): number {
    if (this.isUnit(target)) return Math.hypot(target.x - unit.x, target.z - unit.z);
    const stat = BUILDING_STATS[target.kind];
    return distToRect(unit.x, unit.z, target.cx, target.cz, stat.w, stat.h);
  }

  private aimPoint(target: Unit | Building): { x: number; z: number } {
    if (this.isUnit(target)) return { x: target.x, z: target.z };
    const stat = BUILDING_STATS[target.kind];
    return this.centerOf(target.cx, target.cz, stat.w, stat.h);
  }

  private approachPoint(cx: number, cz: number, w: number, h: number, fromX: number, fromZ: number, unitId?: number): { x: number; z: number } {
    let best: { x: number; z: number } | null = null;
    let bestScore = Infinity;
    for (let z = cz - 1; z <= cz + h; z++) {
      for (let x = cx - 1; x <= cx + w; x++) {
        const inside = x >= cx && x < cx + w && z >= cz && z < cz + h;
        if (inside || !this.isWalkable(x, z)) continue;
        const wx = x + 0.5;
        const wz = z + 0.5;
        const d2 = (wx - fromX) * (wx - fromX) + (wz - fromZ) * (wz - fromZ);
        let occupants = 0;
        if (unitId !== undefined) {
          for (const other of this.units) {
            if (!other.alive || other.id === unitId || UNIT_STATS[other.kind].flying) continue;
            const ox = other.x - wx;
            const oz = other.z - wz;
            if (ox * ox + oz * oz < 0.58 * 0.58) occupants++;
          }
        }
        const score = d2 + occupants * 2.4;
        if (score < bestScore) {
          bestScore = score;
          best = { x: wx, z: wz };
        }
      }
    }
    return best ?? { x: fromX, z: fromZ };
  }

  private adjacentCells(cx: number, cz: number, w: number, h: number): { x: number; z: number }[] {
    const cells: { x: number; z: number; d: number }[] = [];
    const center = this.centerOf(cx, cz, w, h);
    for (let z = cz - 1; z <= cz + h; z++) {
      for (let x = cx - 1; x <= cx + w; x++) {
        const inside = x >= cx && x < cx + w && z >= cz && z < cz + h;
        if (inside || !this.isWalkable(x, z)) continue;
        const toward = (x + 0.5 - center.x) * (this.map.w / 2 - center.x) + (z + 0.5 - center.z) * (this.map.h / 2 - center.z);
        cells.push({ x, z, d: -toward });
      }
    }
    cells.sort((a, b) => a.d - b.d);
    return cells;
  }

  private nearestWalkable(x: number, z: number): { x: number; z: number } | null {
    if (this.isWalkable(x, z)) return { x, z };
    for (let r = 1; r <= 6; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const nx = x + dx;
          const nz = z + dz;
          if (this.isWalkable(nx, nz)) return { x: nx, z: nz };
        }
      }
    }
    return null;
  }

  private structureAt(x: number, z: number): boolean {
    for (const node of this.nodes) {
      if (x >= node.cx && x < node.cx + 2 && z >= node.cz && z < node.cz + 2) return true;
    }
    for (const feat of this.features) {
      if (x === feat.cx && z === feat.cz) return true;
    }
    for (const building of this.buildings) {
      if (!building.alive) continue;
      const stat = BUILDING_STATS[building.kind];
      if (x >= building.cx && x < building.cx + stat.w && z >= building.cz && z < building.cz + stat.h) return true;
    }
    return false;
  }

  private rebuildBlocked(): void {
    const w = this.map.w;
    const h = this.map.h;
    this.blocked.set(this.map.terrainBlocked);
    for (const node of this.nodes) {
      for (let z = 0; z < 2; z++) {
        for (let x = 0; x < 2; x++) this.blocked[(node.cz + z) * w + node.cx + x] = 1;
      }
    }
    for (const feat of this.features) {
      this.blocked[feat.cz * w + feat.cx] = 1;
    }
    for (const building of this.buildings) {
      if (!building.alive) continue;
      const stat = BUILDING_STATS[building.kind];
      for (let z = 0; z < stat.h; z++) {
        for (let x = 0; x < stat.w; x++) this.blocked[(building.cz + z) * w + building.cx + x] = 1;
      }
    }
    for (const bridge of this.tethers) {
      for (const cell of bridge.cells) {
        if (cell.cx < 0 || cell.cz < 0 || cell.cx >= w || cell.cz >= h) continue;
        const idx = cell.cz * w + cell.cx;
        if (bridge.linked) {
          this.map.surfaces[idx] = SURFACE_CAUSEWAY;
          if (!this.structureAt(cell.cx, cell.cz) && !this.map.terrainBlocked[idx]) {
            this.blocked[idx] = 0;
          }
        } else {
          this.blocked[idx] = 1;
        }
      }
    }
    // Gently eject any alive ground unit trapped on a newly blocked tile (e.g. retracted tether bridge).
    for (const unit of this.units) {
      if (!unit.alive || UNIT_STATS[unit.kind].flying) continue;
      const ux = Math.floor(unit.x);
      const uz = Math.floor(unit.z);
      if (this.isWalkable(ux, uz)) continue;
      const open = this.nearestWalkable(ux, uz);
      if (open) {
        unit.x = open.x + 0.5;
        unit.z = open.z + 0.5;
        unit.stallX = unit.x;
        unit.stallZ = unit.z;
        unit.stallT = 0;
      }
    }
    this.gridSerial++;
  }

  private clearPath(unit: Unit): void {
    unit.path = [];
    unit.pathI = 0;
    unit.needsPath = false;
    unit.pathGoalX = Number.NaN;
    unit.pathGoalZ = Number.NaN;
    unit.repathCd = 0;
    unit.stuckT = 0;
    unit.stallT = 0;
    unit.stallX = unit.x;
    unit.stallZ = unit.z;
    unit.rawPathOnce = false;
  }

  private nodeDist(x: number, z: number, node: ResourceNode): number {
    return distToRect(x, z, node.cx, node.cz, 2, 2);
  }

  private centerOf(cx: number, cz: number, w: number, h: number): { x: number; z: number } {
    return { x: cx + w / 2, z: cz + h / 2 };
  }

  private isUnit(target: Unit | Building): target is Unit {
    return target.kind in UNIT_STATS;
  }
}

function distToRect(px: number, pz: number, x: number, z: number, w: number, h: number): number {
  const dx = Math.max(x - px, 0, px - (x + w));
  const dz = Math.max(z - pz, 0, pz - (z + h));
  return Math.hypot(dx, dz);
}
