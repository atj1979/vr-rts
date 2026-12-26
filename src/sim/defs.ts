/** Shattered Frontier rules data. Original setting — not derived from any existing RTS. */

export const MAP_W = 40;
export const MAP_H = 40;

export type MapSize = 40 | 64 | 128 | 512;
export const MAP_SIZES: readonly MapSize[] = [40, 64, 128, 512];
export const MAX_UNITS_PER_PLAYER = 120;
export const MAX_BUILDINGS_PER_PLAYER = 48;
export const MAX_CREW_PER_PLAYER = 160;

export type Owner = 0 | 1;
export type CoreResourceKind = 'shard' | 'flux' | 'cinder';
export type RelicResourceKind = 'prism' | 'geode' | 'solar';
export type ResourceKind = CoreResourceKind | RelicResourceKind;
export type UnitKind = 'courier' | 'dart' | 'rampart' | 'prism' | 'bastion' | 'warden';
/** One heat for a player's Armory, for the whole match. */
export type KilnFire = 'lance' | 'plate';
export type MapId =
  | 'shattered-mesa'
  | 'twin-spires'
  | 'sun-basin'
  | 'frost-rift'
  | 'mirror-atoll'
  | 'stepped-quarry'
  | 'sandbox-mesa'
  | 'grand-frontier';
export type MapFeatureKind = 'bloom' | 'beetle' | 'warden';
export type BoardTwist = 'classic' | 'relic-rush' | 'open-table' | 'rich-shards' | 'endless-waves';

export const BOARD_TWIST_IDS: readonly BoardTwist[] = ['classic', 'relic-rush', 'open-table', 'rich-shards', 'endless-waves'];

export const BOARD_TWIST_LABEL: Record<BoardTwist, string> = {
  classic: 'Classic',
  'relic-rush': 'Relic Rush',
  'open-table': 'Open Board',
  'rich-shards': 'Rich Shards',
  'endless-waves': 'Endless Waves',
};

export const BOARD_TWIST_HINT: Record<BoardTwist, string> = {
  classic: 'Standard fog of war & relic pacing',
  'relic-rush': 'Early & frequent mid-mesa relics (35s / 40s)',
  'open-table': 'Fog lifted from start — pure tabletop chess',
  'rich-shards': '2× vein yields & boosted starting stocks',
  'endless-waves': 'Holdout survival against escalating waves',
};

export interface MapFeatureStat {
  label: string;
  blurb: string;
  category: 'flora' | 'fauna' | 'ruin';
  hp: number;
  /** Time (seconds) a Courier needs to harvest/repair this feature. */
  harvestTime: number;
  /** Seconds after harvest/destruction before regenerating (0 = one-time discovery). */
  respawnTime: number;
  color: string;
  harvestReward: { shard?: number; flux?: number; cinder?: number; unit?: UnitKind };
  attackReward: { shard?: number; flux?: number; cinder?: number };
}

export const MAP_FEATURE_STATS: Record<MapFeatureKind, MapFeatureStat> = {
  bloom: {
    label: 'Resin Bloom',
    blurb: 'Bioluminescent shard flora. Riggers extract Fuel and Alloy; attacking crushes it for scrap. Regrows.',
    category: 'flora',
    hp: 45,
    harvestTime: 2.0,
    respawnTime: 75,
    color: '#ff7ad9',
    harvestReward: { flux: 25, cinder: 15 },
    attackReward: { flux: 15 },
  },
  beetle: {
    label: 'Carapace Pack',
    blurb: 'Wild chitin-shelled shard fauna. Hunt for Alloy and Crystal, or harvest shed plates. Respawns.',
    category: 'fauna',
    hp: 85,
    harvestTime: 2.2,
    respawnTime: 85,
    color: '#ffb84d',
    harvestReward: { flux: 25, cinder: 25 },
    attackReward: { shard: 20, cinder: 35 },
  },
  warden: {
    label: 'Dormant Aegis Warden',
    blurb: 'Ancient unpowered quarantine machine. Rigger repair wakes a unique Aegis Warden; attacking salvages scrap.',
    category: 'ruin',
    hp: 160,
    harvestTime: 2.8,
    respawnTime: 0,
    color: '#7dff9b',
    harvestReward: { unit: 'warden' },
    attackReward: { shard: 85, cinder: 45 },
  },
};

const BIOME_FEATURE_OVERRIDES: Record<MapId, Record<MapFeatureKind, { label: string; color: string }>> = {
  'shattered-mesa': {
    bloom: { label: 'Resin Bloom', color: '#ff7ad9' },
    beetle: { label: 'Carapace Pack', color: '#ffb84d' },
    warden: { label: 'Dormant Aegis Warden', color: '#e6b15a' },
  },
  'twin-spires': {
    bloom: { label: 'Void Bloom', color: '#c084fc' },
    beetle: { label: 'Quartz Pack', color: '#a5b4fc' },
    warden: { label: 'Dormant Aegis Pylon', color: '#e6b15a' },
  },
  'sun-basin': {
    bloom: { label: 'Ember Bloom', color: '#ff7849' },
    beetle: { label: 'Cinder Pack', color: '#ffcf56' },
    warden: { label: 'Dormant Aegis Forge', color: '#ffe066' },
  },
  'frost-rift': {
    bloom: { label: 'Rime Bloom', color: '#67e8f9' },
    beetle: { label: 'Ice Pack', color: '#bae6fd' },
    warden: { label: 'Dormant Aegis Glacier', color: '#7ef0e4' },
  },
  'mirror-atoll': {
    bloom: { label: 'Tide Bloom', color: '#5eead4' },
    beetle: { label: 'Reef Pack', color: '#fde047' },
    warden: { label: 'Dormant Aegis Reef', color: '#e6b15a' },
  },
  'stepped-quarry': {
    bloom: { label: 'Chisel Bloom', color: '#f9a8d4' },
    beetle: { label: 'Shale Pack', color: '#fbbf24' },
    warden: { label: 'Dormant Aegis Quarry', color: '#a3e635' },
  },
  'sandbox-mesa': {
    bloom: { label: 'Studio Bloom', color: '#ff7ad9' },
    beetle: { label: 'Carapace Pack', color: '#ffb84d' },
    warden: { label: 'Dormant Aegis Warden', color: '#e6b15a' },
  },
  'grand-frontier': {
    bloom: { label: 'Frontier Bloom', color: '#7ef0e4' },
    beetle: { label: 'Ridge Pack', color: '#ffb84d' },
    warden: { label: 'Dormant Aegis Sentinel', color: '#e6b15a' },
  },
};

/** Biome-native display name & emissive tint for neutral map features (rules stay identical). */
export function biomeFeatureStyle(mapId: MapId, kind: MapFeatureKind): { label: string; color: string } {
  return BIOME_FEATURE_OVERRIDES[mapId]?.[kind] ?? {
    label: MAP_FEATURE_STATS[kind].label,
    color: MAP_FEATURE_STATS[kind].color,
  };
}

export type BiomeSurfaceFloorKind = 'water' | 'magma' | 'ice';
export type BiomeWeatherKind = 'dust' | 'snow' | 'embers' | 'mist' | 'wisps';
export type BiomeDetailMode = 'sand' | 'rock' | 'magma' | 'ice' | 'lagoon' | 'quarry';

export interface BiomeTheme {
  id: MapId;
  low: string;
  mid: string;
  high: string;
  propKind: 'pillar' | 'spire' | 'vent';
  propColor: string;
  propAccent: string;
  modifierLabel: string;
  modifierBlurb: string;
  groundStyle: 'sandstone' | 'flagstone' | 'magma' | 'glacier' | 'lagoon' | 'quarry';
  bgHex: string;
  skyTop: string;
  skyHorizon: string;
  skyBottom: string;
  hemiSky: string;
  hemiGround: string;
  sunColor: string;
  sunIntensity: number;
  sunPos: [number, number, number];
  rimColor: string;
  rimIntensity: number;
  plinthColor: string;
  lipColor: string;
  underHullColor: string;
  underCoreColor: string;
  weather: BiomeWeatherKind;
  detailMode: BiomeDetailMode;
  waterLevel?: number;
  waterColor?: string;
  surfaceFloor?: {
    kind: BiomeSurfaceFloorKind;
    level: number;
    color: string;
    emissive?: string;
  };
}

export const BIOME_THEMES: Record<MapId, BiomeTheme> = {
  'shattered-mesa': {
    id: 'shattered-mesa',
    low: '#5f8d86',
    mid: '#d2c09a',
    high: '#f4ecdc',
    propKind: 'pillar',
    propColor: '#8d7b62',
    propAccent: '#7ef0e4',
    modifierLabel: 'Crystal Veins',
    modifierBlurb: '+15% Crystal gather speed',
    groundStyle: 'sandstone',
    bgHex: '#121822',
    skyTop: '#0a1220',
    skyHorizon: '#3c3b46',
    skyBottom: '#13161f',
    hemiSky: '#dfebff',
    hemiGround: '#826444',
    sunColor: '#ffebc2',
    sunIntensity: 1.72,
    sunPos: [7, 9.5, 4],
    rimColor: '#66d8e4',
    rimIntensity: 0.62,
    plinthColor: '#2a2621',
    lipColor: '#d9c7a4',
    underHullColor: '#544d46',
    underCoreColor: '#63f0e4',
    weather: 'dust',
    detailMode: 'sand',
  },
  'twin-spires': {
    id: 'twin-spires',
    low: '#3f5368',
    mid: '#7f8a99',
    high: '#dce7f2',
    propKind: 'spire',
    propColor: '#2d3345',
    propAccent: '#b48cff',
    modifierLabel: 'Eagle Perches',
    modifierBlurb: '+0.5m extra high-ground range',
    groundStyle: 'flagstone',
    bgHex: '#0d1022',
    skyTop: '#070918',
    skyHorizon: '#2a2452',
    skyBottom: '#0d0e1c',
    hemiSky: '#c6d4ff',
    hemiGround: '#3e3a60',
    sunColor: '#dce6ff',
    sunIntensity: 1.48,
    sunPos: [-6, 11.5, 3],
    rimColor: '#a77dff',
    rimIntensity: 0.82,
    plinthColor: '#1e2230',
    lipColor: '#8d98b0',
    underHullColor: '#30364c',
    underCoreColor: '#b48cff',
    weather: 'wisps',
    detailMode: 'rock',
  },
  'sun-basin': {
    id: 'sun-basin',
    low: '#4c2c24',
    mid: '#9f6948',
    high: '#dec09f',
    propKind: 'vent',
    propColor: '#3d2a23',
    propAccent: '#ff9640',
    modifierLabel: 'Caldera Heat',
    modifierBlurb: '+20% faster Command Rig & Armory training',
    groundStyle: 'magma',
    bgHex: '#1b100e',
    skyTop: '#120a0d',
    skyHorizon: '#612819',
    skyBottom: '#220e09',
    hemiSky: '#ffd8b0',
    hemiGround: '#7a2f16',
    sunColor: '#ffc58a',
    sunIntensity: 1.65,
    sunPos: [8, 7.2, -4],
    rimColor: '#ff6624',
    rimIntensity: 0.9,
    plinthColor: '#291c18',
    lipColor: '#c68c5c',
    underHullColor: '#38221d',
    underCoreColor: '#ff702e',
    weather: 'embers',
    detailMode: 'magma',
    surfaceFloor: {
      kind: 'magma',
      level: 0.22,
      color: '#ff5d1f',
      emissive: '#e84110',
    },
  },
  'frost-rift': {
    id: 'frost-rift',
    low: '#1f4968',
    mid: '#8bc8e6',
    high: '#eef8ff',
    propKind: 'spire',
    propColor: '#4da3c9',
    propAccent: '#9ef5ff',
    modifierLabel: 'Glacial Glide',
    modifierBlurb: '+15% move speed on low ice & bridges',
    groundStyle: 'glacier',
    bgHex: '#0b1826',
    skyTop: '#050f1d',
    skyHorizon: '#1d4964',
    skyBottom: '#0a1824',
    hemiSky: '#dff4ff',
    hemiGround: '#325a78',
    sunColor: '#e8f7ff',
    sunIntensity: 1.62,
    sunPos: [-5, 9.5, -6],
    rimColor: '#56e8ff',
    rimIntensity: 0.85,
    plinthColor: '#1c2c3b',
    lipColor: '#c2dce9',
    underHullColor: '#385f7c',
    underCoreColor: '#76f2ff',
    weather: 'snow',
    detailMode: 'ice',
    surfaceFloor: {
      kind: 'ice',
      level: 0.27,
      color: '#7cdbf5',
      emissive: '#226f8f',
    },
  },
  'mirror-atoll': {
    id: 'mirror-atoll',
    low: '#317b84',
    mid: '#cfc8a8',
    high: '#f5f0de',
    propKind: 'pillar',
    propColor: '#5c7c7f',
    propAccent: '#6ff5e8',
    modifierLabel: 'Atoll Causeways',
    modifierBlurb: '+12% speed on dry islands & causeways; heavy units wade slower',
    groundStyle: 'lagoon',
    bgHex: '#0e1f2a',
    skyTop: '#0b2234',
    skyHorizon: '#2a6f7f',
    skyBottom: '#0d2630',
    hemiSky: '#d4f9ff',
    hemiGround: '#3d747a',
    sunColor: '#fff9e0',
    sunIntensity: 1.78,
    sunPos: [5, 11.5, 5],
    rimColor: '#58efe0',
    rimIntensity: 0.72,
    plinthColor: '#1b2c33',
    lipColor: '#d4d2be',
    underHullColor: '#3e6268',
    underCoreColor: '#58f0e4',
    weather: 'mist',
    detailMode: 'lagoon',
    waterLevel: 0.34,
    waterColor: '#42c4d6',
    surfaceFloor: {
      kind: 'water',
      level: 0.34,
      color: '#42c4d6',
      emissive: '#176273',
    },
  },
  'stepped-quarry': {
    id: 'stepped-quarry',
    low: '#6e5e4e',
    mid: '#bfa684',
    high: '#efe4cc',
    propKind: 'pillar',
    propColor: '#695c4e',
    propAccent: '#ffd479',
    modifierLabel: 'Quarry Vantage',
    modifierBlurb: '+15% high-ground damage from elevated terraces',
    groundStyle: 'quarry',
    bgHex: '#171513',
    skyTop: '#10121a',
    skyHorizon: '#4e4234',
    skyBottom: '#181410',
    hemiSky: '#f7ebd4',
    hemiGround: '#5f4b38',
    sunColor: '#ffecc4',
    sunIntensity: 1.72,
    sunPos: [9, 8.2, 2],
    rimColor: '#e9c47e',
    rimIntensity: 0.65,
    plinthColor: '#2a2520',
    lipColor: '#d4ba8b',
    underHullColor: '#56493c',
    underCoreColor: '#ffd479',
    weather: 'dust',
    detailMode: 'quarry',
  },
  'sandbox-mesa': {
    id: 'sandbox-mesa',
    low: '#5b8a78',
    mid: '#d9caa8',
    high: '#f5efe2',
    propKind: 'pillar',
    propColor: '#8d7b62',
    propAccent: '#7ef0e4',
    modifierLabel: 'Peaceful Sandbox',
    modifierBlurb: 'No enemies · Extra veins & relics · Practice builds, patrols & drills',
    groundStyle: 'sandstone',
    bgHex: '#111b24',
    skyTop: '#0b1826',
    skyHorizon: '#2f4b56',
    skyBottom: '#141c20',
    hemiSky: '#e8f4ff',
    hemiGround: '#7a6850',
    sunColor: '#fff6e0',
    sunIntensity: 1.72,
    sunPos: [6, 11, 4],
    rimColor: '#76e8d8',
    rimIntensity: 0.6,
    plinthColor: '#252b28',
    lipColor: '#dfd0ad',
    underHullColor: '#4c5856',
    underCoreColor: '#7ef0e4',
    weather: 'dust',
    detailMode: 'sand',
  },
  'grand-frontier': {
    id: 'grand-frontier',
    low: '#4d7a72',
    mid: '#c4b18e',
    high: '#eef2ea',
    propKind: 'pillar',
    propColor: '#7a6d59',
    propAccent: '#7ef0e4',
    modifierLabel: 'Vast Expanse',
    modifierBlurb: '512×512 grand theater · +10% unit speed on causeways',
    groundStyle: 'sandstone',
    bgHex: '#101822',
    skyTop: '#091220',
    skyHorizon: '#36434e',
    skyBottom: '#12161e',
    hemiSky: '#e2eeff',
    hemiGround: '#725d42',
    sunColor: '#ffefd0',
    sunIntensity: 1.74,
    sunPos: [8, 10.5, 4],
    rimColor: '#6be0e4',
    rimIntensity: 0.64,
    plinthColor: '#262420',
    lipColor: '#d4c39e',
    underHullColor: '#4b4741',
    underCoreColor: '#63f0e4',
    weather: 'dust',
    detailMode: 'sand',
  },
};
export type BuildingKind = 'foundry' | 'armory' | 'waystation' | 'spire';
export type AnimName = 'idle' | 'walk' | 'run' | 'attack' | 'death' | 'build' | 'gather' | 'work';

export interface FactionInfo {
  id: string;
  name: string;
  short: string;
  /** sRGB hex */
  color: string;
}

export const FACTIONS: readonly [FactionInfo, FactionInfo] = [
  { id: 'redline', name: 'Redline Corps', short: 'Redline', color: '#e23b3b' },
  { id: 'varn', name: 'Varn Brood', short: 'Varn', color: '#3ddc7a' },
];

export type LiveryId = 'sunburst' | 'jade' | 'cobalt' | 'crimson' | 'amethyst' | 'highcontrast';

export interface GuildLivery {
  id: LiveryId;
  name: string;
  /** Team glass, rings, and UI accent */
  color: string;
  /** Light porcelain/brass hull tint when worn by Lumen (owner 0) */
  lumenHull: string;
  /** Dark smoked-metal/obsidian hull tint when worn by Umbra (owner 1) */
  umbraHull: string;
  /** Ranged bolt tracer color */
  bolt: string;
  /** Primary prism/warden beam color */
  beam: string;
  /** Secondary chain beam color */
  beamAlt: string;
}

export const LIVERY_IDS: readonly LiveryId[] = ['sunburst', 'jade', 'cobalt', 'crimson', 'amethyst', 'highcontrast'];

export const GUILD_LIVERIES: Record<LiveryId, GuildLivery> = {
  sunburst: {
    id: 'sunburst',
    name: 'Sunburst Brass',
    color: '#e39b3a',
    lumenHull: '#ece2cf',
    umbraHull: '#4a3d34',
    bolt: '#ffd27a',
    beam: '#7dff9b',
    beamAlt: '#b5ffd0',
  },
  jade: {
    id: 'jade',
    name: 'Verdant Jade',
    color: '#34d399',
    lumenHull: '#dfece4',
    umbraHull: '#2b403c',
    bolt: '#8ef5c8',
    beam: '#7ef0e4',
    beamAlt: '#c4fff4',
  },
  cobalt: {
    id: 'cobalt',
    name: 'Cobalt Glaze',
    color: '#4ea8ff',
    lumenHull: '#dfe8f4',
    umbraHull: '#2d3b52',
    bolt: '#96d0ff',
    beam: '#7ee6ff',
    beamAlt: '#c8f4ff',
  },
  crimson: {
    id: 'crimson',
    name: 'Crimson Kiln',
    color: '#f26457',
    lumenHull: '#f0dfd8',
    umbraHull: '#472c32',
    bolt: '#ff9b8a',
    beam: '#ff8a6b',
    beamAlt: '#ffd0b8',
  },
  amethyst: {
    id: 'amethyst',
    name: 'Obsidian Violet',
    color: '#8f7bff',
    lumenHull: '#e6e0f2',
    umbraHull: '#33364a',
    bolt: '#c4b6ff',
    beam: '#ff7ad9',
    beamAlt: '#ffc2ee',
  },
  highcontrast: {
    id: 'highcontrast',
    name: 'High Contrast (Okabe-Ito)',
    color: '#0072b2',
    lumenHull: '#f4f7fb',
    umbraHull: '#2b313a',
    bolt: '#56b4e9',
    beam: '#56b4e9',
    beamAlt: '#e6f7ff',
  },
};

export function rivalLiveryFor(
  playerLivery: LiveryId,
  temperament: 'scout' | 'balanced' | 'siege',
): GuildLivery {
  const preferred: LiveryId =
    temperament === 'scout' ? 'cobalt' : temperament === 'siege' ? 'crimson' : 'amethyst';
  if (preferred !== playerLivery) return GUILD_LIVERIES[preferred];
  const fallbackOrder: readonly LiveryId[] = ['amethyst', 'crimson', 'cobalt', 'jade', 'sunburst'];
  const picked = fallbackOrder.find((id) => id !== playerLivery) ?? 'amethyst';
  return GUILD_LIVERIES[picked];
}

export function resolveMatchLiveries(
  playerLivery: LiveryId,
  temperament: 'scout' | 'balanced' | 'siege',
): [GuildLivery, GuildLivery] {
  const mine = GUILD_LIVERIES[playerLivery] ?? GUILD_LIVERIES.sunburst;
  if (mine.id === 'highcontrast') {
    const hcRival: GuildLivery = {
      id: 'sunburst',
      name: 'High Contrast Rival',
      color: '#e69f00',
      lumenHull: '#f4f7fb',
      umbraHull: '#2b2418',
      bolt: '#f0b840',
      beam: '#e69f00',
      beamAlt: '#ffe08a',
    };
    return [mine, hcRival];
  }
  return [mine, rivalLiveryFor(mine.id, temperament)];
}

export const CORE_RESOURCES: readonly CoreResourceKind[] = ['shard', 'flux', 'cinder'];
export const RELIC_RESOURCES: readonly RelicResourceKind[] = ['prism', 'geode', 'solar'];

export function isRelicKind(kind: ResourceKind): kind is RelicResourceKind {
  return kind === 'prism' || kind === 'geode' || kind === 'solar';
}

export const RESOURCE_LABEL: Record<ResourceKind, string> = {
  shard: 'Crystal',
  flux: 'Fuel',
  cinder: 'Alloy',
  prism: 'Rail Core',
  geode: 'Siege Core',
  solar: 'Ember Core',
};

export const RESOURCE_ASSET_ID: Record<ResourceKind, string> = {
  shard: 'shardglass',
  flux: 'fluxwell',
  cinder: 'sunstone',
  prism: 'prismheart',
  geode: 'voidgeode',
  solar: 'suncore',
};

export const RESOURCE_COLOR: Record<ResourceKind, string> = {
  shard: '#7ef0e4',
  flux: '#ff7ad9',
  cinder: '#ffb84d',
  prism: '#7dff9b',
  geode: '#b48cff',
  solar: '#ffe066',
};

export interface CostFields {
  shard: number;
  flux: number;
  cinder: number;
  prism?: number;
  geode?: number;
}

export interface UnitStat extends CostFields {
  label: string;
  blurb: string;
  hp: number;
  speed: number;
  damage: number;
  range: number;
  cooldown: number;
  sight: number;
  crew: number;
  train: number;
  radius: number;
  /** Splash radius (m) for area impact attacks (e.g. Bastion siege slam). */
  splashRadius?: number;
  /** Multiplier vs structures on primary hits (e.g. Bastion siege bonus). */
  siegeBonus?: number;
  /** Max arc bounce range (m) to a second nearby foe (e.g. Prism refractive beam). */
  chainRange?: number;
  /** Fraction of the primary hit carried by the arc. */
  chainFraction?: number;
  /** Discovered on the mesa rather than trained at a production building. */
  foundOnly?: boolean;
  /** Trained from this building. */
  builtAt: BuildingKind;
}

export interface BuildingStat extends CostFields {
  label: string;
  blurb: string;
  hp: number;
  sight: number;
  w: number;
  h: number;
  build: number;
  crew: number;
  dropoff: boolean;
  placeable: boolean;
  /** Optional defensive turret stats (Prism Spire). */
  attackDamage?: number;
  attackRange?: number;
  attackCooldown?: number;
  /** Optional forward repair aura stats (Waystation). */
  repairRange?: number;
  repairUnitRate?: number;
  repairBuildingRate?: number;
}

export const UNIT_STATS: Record<UnitKind, UnitStat> = {
  courier: {
    label: 'Rigger',
    blurb: 'Industrial hauler. Mines crystal, raises structures, and repairs damaged friendlies.',
    hp: 48,
    speed: 3.35,
    damage: 4,
    range: 1.2,
    cooldown: 1.05,
    sight: 7,
    crew: 1,
    shard: 40,
    flux: 0,
    cinder: 0,
    train: 6,
    radius: 0.34,
    builtAt: 'foundry',
  },
  dart: {
    label: 'Rifle Trooper',
    blurb: 'Breach Doctrine marine. Visored, fast, and long-reaching with a ballistic rifle.',
    hp: 72,
    speed: 4.5,
    damage: 9,
    range: 4.6,
    cooldown: 0.72,
    sight: 8,
    crew: 1,
    shard: 55,
    flux: 25,
    cinder: 0,
    train: 8,
    radius: 0.32,
    builtAt: 'armory',
  },
  rampart: {
    label: 'Bulwark',
    blurb: 'Bulwark Doctrine line trooper. Slow, thick-plated, brutal up close.',
    hp: 220,
    speed: 2.05,
    damage: 20,
    range: 1.45,
    cooldown: 1.2,
    sight: 6,
    crew: 2,
    shard: 100,
    flux: 45,
    cinder: 30,
    train: 12,
    radius: 0.48,
    builtAt: 'armory',
  },
  prism: {
    label: 'Railgun Marksman',
    blurb: 'Breach Doctrine railgun. Outranges Auto-Turrets and arcs to a second foe. Forged with a Rail Core.',
    hp: 140,
    speed: 2.9,
    damage: 40,
    range: 7.5,
    cooldown: 1.6,
    sight: 10,
    crew: 2,
    shard: 80,
    flux: 40,
    cinder: 20,
    prism: 1,
    train: 14,
    radius: 0.42,
    chainRange: 3.2,
    chainFraction: 0.5,
    builtAt: 'armory',
  },
  bastion: {
    label: 'Siege Mech',
    blurb: 'Bulwark Doctrine walker. A short slam and a heavier hit on structures. Forged with a Siege Core.',
    hp: 260,
    speed: 1.75,
    damage: 28,
    range: 2.0,
    cooldown: 1.45,
    sight: 7,
    crew: 3,
    shard: 120,
    flux: 40,
    cinder: 70,
    geode: 1,
    train: 16,
    radius: 0.56,
    splashRadius: 1.35,
    siegeBonus: 1.6,
    builtAt: 'armory',
  },
  warden: {
    label: 'Aegis Warden',
    blurb: 'Awakened quarantine machine. Twin crystalline lances, heavy armor, and zero crew cost.',
    hp: 260,
    speed: 2.6,
    damage: 24,
    range: 5.4,
    cooldown: 1.1,
    sight: 9,
    crew: 0,
    shard: 0,
    flux: 0,
    cinder: 0,
    train: 1,
    radius: 0.45,
    foundOnly: true,
    builtAt: 'armory',
  },
};

export const BUILDING_STATS: Record<BuildingKind, BuildingStat> = {
  foundry: {
    label: 'Command Rig',
    blurb: 'Redline drop-bay. Trains Riggers and takes deliveries. Lose it and the shard is lost.',
    hp: 2400,
    sight: 12,
    w: 3,
    h: 3,
    shard: 0,
    flux: 0,
    cinder: 0,
    build: 0,
    crew: 12,
    dropoff: true,
    placeable: false,
  },
  armory: {
    label: 'Armory',
    blurb: 'Doctrine hall. One permanent Breach or Bulwark lock for the match. Expands crew.',
    hp: 1100,
    sight: 8,
    w: 3,
    h: 3,
    shard: 140,
    flux: 40,
    cinder: 40,
    build: 12,
    crew: 8,
    dropoff: false,
    placeable: true,
  },
  waystation: {
    label: 'Forward Outpost',
    blurb: 'Forward drop-off, lookout, and repair post. Gently mends nearby friendly units and structures.',
    hp: 540,
    sight: 10,
    w: 2,
    h: 2,
    shard: 90,
    flux: 0,
    cinder: 30,
    build: 9,
    crew: 4,
    dropoff: true,
    placeable: true,
    repairRange: 4.8,
    repairUnitRate: 8,
    repairBuildingRate: 12,
  },
  spire: {
    label: 'Auto-Turret',
    blurb: 'Barrelled defensive turret. Automatically fires at nearby foes.',
    hp: 950,
    sight: 9,
    w: 2,
    h: 2,
    shard: 110,
    flux: 20,
    cinder: 45,
    build: 10,
    crew: 0,
    dropoff: false,
    placeable: true,
    attackDamage: 24,
    attackRange: 6.8,
    attackCooldown: 1.25,
  },
};

export const START_SHARD = 360;
export const START_FLUX = 180;
export const START_CINDER = 120;
export const COURIER_REPAIR_UNIT_RATE = 16;
export const COURIER_REPAIR_BUILDING_RATE = 35;
export const KILN_LANCE_RANGE_BONUS = 0.15;
export const KILN_LANCE_ROF_BONUS = 0.15;
export const KILN_PLATE_HP_BONUS = 0.2;
export const KILN_PLATE_ARMOR = 0.15;
export const CARRY: Record<ResourceKind, number> = {
  shard: 10,
  flux: 8,
  cinder: 8,
  prism: 1,
  geode: 1,
  solar: 1,
};
export const GATHER_TIME = 1.35;
/** Base amounts per node — seeded variance of ±20% applied in map.ts (1 for 1-off relics). */
export const NODE_AMOUNT: Record<ResourceKind, number> = {
  shard: 4200,
  flux: 2800,
  cinder: 2400,
  prism: 1,
  geode: 1,
  solar: 1,
};
export const QUEUE_LIMIT = 5;
/** Speed multiplier applied to a Courier that is carrying a load (no boost). */
export const CARRY_SPEED_FRACTION = 0.72;
/** Maximum Couriers that should gather from one node simultaneously. */
export const NODE_SATURATION = 2;
/** Interval (sim seconds) between re-scoring a Courier's gathering node. */
export const GATHER_RESCORE_INTERVAL = 10;
/** Timing & cap for periodic semi-unique mesa resource spawns (sim seconds). */
export const RELIC_FIRST_SPAWN = 45;
export const RELIC_SPAWN_INTERVAL = 65;
export const RELIC_MAX_ACTIVE = 3;
export const SOLAR_REWARD_CORE = { shard: 75, flux: 50, cinder: 50 } as const;
/** Tactical combat multipliers (focus volley, combined arms, and high ground). */
export const FOCUS_DURATION = 12;
export const HIGH_GROUND_DELTA = 0.35;
export const HIGH_GROUND_RANGE_BONUS = 1.0;
export const HIGH_GROUND_DMG_BONUS = 0.1;
export const COMBINED_ARMS_DMG_BONUS = 0.15;
export const FOG_VISIBLE = 2;
export const FOG_EXPLORED = 1;
export const FOG_UNKNOWN = 0;

/** Asset ids match folders under public/assets. */
export const UNIT_KINDS: readonly UnitKind[] = ['courier', 'dart', 'rampart', 'prism', 'bastion', 'warden'];
export const BUILDING_KINDS: readonly BuildingKind[] = ['foundry', 'armory', 'waystation', 'spire'];

export interface AttachmentMap {
  muzzle: [number, number, number];
  carry: [number, number, number];
  selection_ring: [number, number, number];
}

/** Model-space offsets for procedural placeholders. Real glTFs override these via sidecar. */
export const ATTACHMENTS: Record<string, AttachmentMap> = {
  courier: {
    muzzle: [0, 0.62, 0.28],
    carry: [0.24, 0.5, 0.02],
    selection_ring: [0, 0.03, 0],
  },
  dart: {
    muzzle: [0, 0.42, 0.72],
    carry: [0, 0.4, 0],
    selection_ring: [0, 0.03, 0],
  },
  rampart: {
    muzzle: [0, 0.55, 0.62],
    carry: [0, 0.45, 0],
    selection_ring: [0, 0.03, 0],
  },
  prism: {
    muzzle: [0, 0.86, 0.56],
    carry: [0, 0.48, 0],
    selection_ring: [0, 0.03, 0],
  },
  bastion: {
    muzzle: [0, 0.78, 0.74],
    carry: [0, 0.55, 0],
    selection_ring: [0, 0.03, 0],
  },
  warden: {
    muzzle: [0, 0.88, 0.52],
    carry: [0, 0.5, 0],
    selection_ring: [0, 0.03, 0],
  },
  foundry: {
    muzzle: [0, 1.6, 0],
    carry: [0, 0.4, 1.2],
    selection_ring: [0, 0.04, 0],
  },
  armory: {
    muzzle: [0, 0.9, 1.3],
    carry: [0, 0.4, 0],
    selection_ring: [0, 0.04, 0],
  },
  waystation: {
    muzzle: [0, 1.35, 0],
    carry: [0, 0.35, 0.7],
    selection_ring: [0, 0.04, 0],
  },
  spire: {
    muzzle: [0, 1.75, 0],
    carry: [0, 0.4, 0],
    selection_ring: [0, 0.04, 0],
  },
  shardglass: {
    muzzle: [0, 0.8, 0],
    carry: [0, 0.55, 0.35],
    selection_ring: [0, 0.03, 0],
  },
  fluxwell: {
    muzzle: [0, 0.9, 0],
    carry: [0, 0.4, 0.4],
    selection_ring: [0, 0.03, 0],
  },
  sunstone: {
    muzzle: [0, 0.85, 0],
    carry: [0, 0.5, 0.38],
    selection_ring: [0, 0.03, 0],
  },
  prismheart: {
    muzzle: [0, 1.1, 0],
    carry: [0, 0.55, 0.32],
    selection_ring: [0, 0.03, 0],
  },
  voidgeode: {
    muzzle: [0, 1.05, 0],
    carry: [0, 0.55, 0.32],
    selection_ring: [0, 0.03, 0],
  },
  suncore: {
    muzzle: [0, 1.15, 0],
    carry: [0, 0.55, 0.32],
    selection_ring: [0, 0.03, 0],
  },
};

const RESOURCE_ASSET_SET = new Set<string>(Object.values(RESOURCE_ASSET_ID));

export function assetCategory(id: string): 'units' | 'buildings' | 'resources' {
  if (id in UNIT_STATS) return 'units';
  if (RESOURCE_ASSET_SET.has(id)) return 'resources';
  return 'buildings';
}

export function footprintOf(id: string): [number, number] {
  if (id in BUILDING_STATS) {
    const b = BUILDING_STATS[id as BuildingKind];
    return [b.w, b.h];
  }
  if (RESOURCE_ASSET_SET.has(id)) return [2, 2];
  return [1, 1];
}

export function boundingRadiusOf(id: string): number {
  if (id in UNIT_STATS) return UNIT_STATS[id as UnitKind].radius;
  if (id in BUILDING_STATS) {
    const b = BUILDING_STATS[id as BuildingKind];
    return Math.hypot(b.w, b.h) * 0.5;
  }
  return 0.9;
}
