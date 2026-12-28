/** Shattered Frontier rules data. Original setting — not derived from any existing RTS. */

export const MAP_W = 40;
export const MAP_H = 40;

export type MapSize = 40 | 64 | 128 | 512;
export const MAP_SIZES: readonly MapSize[] = [40, 64, 128, 512];
export const MAX_UNITS_PER_PLAYER = 60;
export const MAX_BUILDINGS_PER_PLAYER = 16;
export const MAX_CREW_PER_PLAYER = 64;

export type Owner = 0 | 1;
export type CoreResourceKind = 'shard' | 'flux' | 'cinder';
export type RelicResourceKind = 'prism' | 'geode' | 'solar';
export type ResourceKind = CoreResourceKind | RelicResourceKind;
export type UnitKind = 'courier' | 'dart' | 'rampart' | 'prism' | 'bastion' | 'warden' | 'skydrone';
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
    low: '#52807a',
    mid: '#b89f78',
    high: '#d4c19e',
    propKind: 'pillar',
    propColor: '#8c775c',
    propAccent: '#63f0e4',
    modifierLabel: 'Crystal Veins',
    modifierBlurb: '+15% Crystal gather speed',
    groundStyle: 'sandstone',
    bgHex: '#6b94bd',
    skyTop: '#2f65a3',
    skyHorizon: '#e8d7bc',
    skyBottom: '#6a8298',
    hemiSky: '#eef5ff',
    hemiGround: '#a88c66',
    sunColor: '#fff2d6',
    sunIntensity: 1.92,
    sunPos: [7, 9.5, 4],
    rimColor: '#7be8f2',
    rimIntensity: 0.78,
    plinthColor: '#5c5448',
    lipColor: '#bfa984',
    underHullColor: '#7d7368',
    underCoreColor: '#63f0e4',
    weather: 'dust',
    detailMode: 'sand',
  },
  'twin-spires': {
    id: 'twin-spires',
    low: '#4b5e78',
    mid: '#8290a4',
    high: '#bec8d6',
    propKind: 'spire',
    propColor: '#4e5870',
    propAccent: '#c4a6ff',
    modifierLabel: 'Eagle Perches',
    modifierBlurb: '+0.5m extra high-ground range',
    groundStyle: 'flagstone',
    bgHex: '#5e6da8',
    skyTop: '#2e3a78',
    skyHorizon: '#c9c4f2',
    skyBottom: '#5c6696',
    hemiSky: '#e4ebff',
    hemiGround: '#73709c',
    sunColor: '#eef2ff',
    sunIntensity: 1.9,
    sunPos: [-6, 11.5, 3],
    rimColor: '#bfa0ff',
    rimIntensity: 0.92,
    plinthColor: '#4c5468',
    lipColor: '#98a4bc',
    underHullColor: '#68718c',
    underCoreColor: '#b48cff',
    weather: 'wisps',
    detailMode: 'rock',
  },
  'sun-basin': {
    id: 'sun-basin',
    low: '#5c362a',
    mid: '#9c6648',
    high: '#c89f7c',
    propKind: 'vent',
    propColor: '#5c4036',
    propAccent: '#ffaa58',
    modifierLabel: 'Caldera Heat',
    modifierBlurb: '+20% faster Command Rig & Armory training',
    groundStyle: 'magma',
    bgHex: '#945b46',
    skyTop: '#4c2c38',
    skyHorizon: '#f2a46f',
    skyBottom: '#7c4534',
    hemiSky: '#ffe8cc',
    hemiGround: '#a86442',
    sunColor: '#ffdaab',
    sunIntensity: 1.94,
    sunPos: [8, 7.2, -4],
    rimColor: '#ff8a48',
    rimIntensity: 0.95,
    plinthColor: '#5c463e',
    lipColor: '#b5845c',
    underHullColor: '#755046',
    underCoreColor: '#ff8240',
    weather: 'embers',
    detailMode: 'magma',
    surfaceFloor: {
      kind: 'magma',
      level: 0.22,
      color: '#ff6e2e',
      emissive: '#e8561c',
    },
  },
  'frost-rift': {
    id: 'frost-rift',
    low: '#3c6b8c',
    mid: '#82b5cf',
    high: '#cfe2ee',
    propKind: 'spire',
    propColor: '#5ea4c7',
    propAccent: '#b0f8ff',
    modifierLabel: 'Glacial Glide',
    modifierBlurb: '+15% move speed on low ice & bridges',
    groundStyle: 'glacier',
    bgHex: '#7fb5d6',
    skyTop: '#3574a8',
    skyHorizon: '#dff2ff',
    skyBottom: '#7ea8c4',
    hemiSky: '#f0faff',
    hemiGround: '#6d98b5',
    sunColor: '#f2fbff',
    sunIntensity: 1.9,
    sunPos: [-5, 9.5, -6],
    rimColor: '#7cf0ff',
    rimIntensity: 0.9,
    plinthColor: '#4e6c82',
    lipColor: '#aecde0',
    underHullColor: '#698fa8',
    underCoreColor: '#88f5ff',
    weather: 'snow',
    detailMode: 'ice',
    surfaceFloor: {
      kind: 'ice',
      level: 0.27,
      color: '#8ee2f8',
      emissive: '#3b8eb0',
    },
  },
  'mirror-atoll': {
    id: 'mirror-atoll',
    low: '#367d85',
    mid: '#b5ad8e',
    high: '#d4ceb8',
    propKind: 'pillar',
    propColor: '#66888c',
    propAccent: '#7af7ea',
    modifierLabel: 'Atoll Causeways',
    modifierBlurb: '+12% speed on dry islands & causeways; heavy units wade slower',
    groundStyle: 'lagoon',
    bgHex: '#66b5c8',
    skyTop: '#2a7da8',
    skyHorizon: '#d8f7f2',
    skyBottom: '#68a6b5',
    hemiSky: '#e8fcff',
    hemiGround: '#69a6ad',
    sunColor: '#fffbe6',
    sunIntensity: 1.95,
    sunPos: [5, 11.5, 5],
    rimColor: '#74f5e8',
    rimIntensity: 0.85,
    plinthColor: '#486c75',
    lipColor: '#bcb8a4',
    underHullColor: '#668f96',
    underCoreColor: '#6cf5ea',
    weather: 'mist',
    detailMode: 'lagoon',
    waterLevel: 0.34,
    waterColor: '#54d4e4',
    surfaceFloor: {
      kind: 'water',
      level: 0.34,
      color: '#54d4e4',
      emissive: '#28869a',
    },
  },
  'stepped-quarry': {
    id: 'stepped-quarry',
    low: '#6e5e4d',
    mid: '#ad9474',
    high: '#cdbda0',
    propKind: 'pillar',
    propColor: '#786858',
    propAccent: '#ffdc8a',
    modifierLabel: 'Quarry Vantage',
    modifierBlurb: '+15% high-ground damage from elevated terraces',
    groundStyle: 'quarry',
    bgHex: '#7d8a9c',
    skyTop: '#3e5c82',
    skyHorizon: '#f0dec0',
    skyBottom: '#7a7568',
    hemiSky: '#fbf2e0',
    hemiGround: '#8f775c',
    sunColor: '#fff2d2',
    sunIntensity: 1.92,
    sunPos: [9, 8.2, 2],
    rimColor: '#f2d08e',
    rimIntensity: 0.8,
    plinthColor: '#595047',
    lipColor: '#bda57c',
    underHullColor: '#7a6958',
    underCoreColor: '#ffd479',
    weather: 'dust',
    detailMode: 'quarry',
  },
  'sandbox-mesa': {
    id: 'sandbox-mesa',
    low: '#548272',
    mid: '#bba782',
    high: '#d6c8ab',
    propKind: 'pillar',
    propColor: '#88765c',
    propAccent: '#7ef0e4',
    modifierLabel: 'Peaceful Sandbox',
    modifierBlurb: 'No enemies · Extra veins & relics · Practice builds, patrols & drills',
    groundStyle: 'sandstone',
    bgHex: '#6fa0c4',
    skyTop: '#326da6',
    skyHorizon: '#e8ecd8',
    skyBottom: '#6c8a96',
    hemiSky: '#f0f8ff',
    hemiGround: '#a28e72',
    sunColor: '#fff9e6',
    sunIntensity: 1.92,
    sunPos: [6, 11, 4],
    rimColor: '#86f0e0',
    rimIntensity: 0.78,
    plinthColor: '#525e59',
    lipColor: '#c2b290',
    underHullColor: '#70807c',
    underCoreColor: '#7ef0e4',
    weather: 'dust',
    detailMode: 'sand',
  },
  'grand-frontier': {
    id: 'grand-frontier',
    low: '#4b7870',
    mid: '#b29d7a',
    high: '#d0c6ae',
    propKind: 'pillar',
    propColor: '#7e6e58',
    propAccent: '#7ef0e4',
    modifierLabel: 'Vast Expanse',
    modifierBlurb: '512×512 grand theater · +10% unit speed on causeways',
    groundStyle: 'sandstone',
    bgHex: '#638db8',
    skyTop: '#2a5f9e',
    skyHorizon: '#e6d8c0',
    skyBottom: '#667f96',
    hemiSky: '#edf4ff',
    hemiGround: '#9c8364',
    sunColor: '#fff4da',
    sunIntensity: 2.02,
    sunPos: [8, 10.5, 4],
    rimColor: '#7de8ec',
    rimIntensity: 0.8,
    plinthColor: '#545048',
    lipColor: '#dfd0ac',
    underHullColor: '#736c63',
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
  /** True when the unit flies over terrain, cliffs, water, and structures. */
  flying?: boolean;
  /** Default hover altitude (m) above terrain height. */
  flyAltitude?: number;
  /** Radius (m) of friendly support boost aura projected from this unit. */
  auraRadius?: number;
  /** Non-stacking fractional movement speed bonus granted to allies in aura. */
  auraSpeedBonus?: number;
  /** Non-stacking fractional fire-rate bonus granted to allies in aura. */
  auraRofBonus?: number;
  /** Non-stacking fractional damage bonus granted to allies in aura. */
  auraDmgBonus?: number;
  /** Passive HP/s repair granted to damaged allies inside aura. */
  auraRepairRate?: number;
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
  skydrone: {
    label: 'Sky Relay',
    blurb: 'Hovering command drone. Glides over terrain, boosts nearby allies (+20% speed & fire rate, +15% dmg, light mend), and fires a light pulse.',
    hp: 95,
    speed: 4.8,
    damage: 6,
    range: 4.8,
    cooldown: 0.95,
    sight: 11,
    crew: 1,
    shard: 65,
    flux: 35,
    cinder: 15,
    train: 9,
    radius: 0.36,
    builtAt: 'waystation',
    flying: true,
    flyAltitude: 2.15,
    auraRadius: 6.0,
    auraSpeedBonus: 0.2,
    auraRofBonus: 0.2,
    auraDmgBonus: 0.15,
    auraRepairRate: 4.5,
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
    blurb: 'Forward drop-off, lookout, repair post, and Sky Relay launch pad.',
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
export const UNIT_KINDS: readonly UnitKind[] = ['courier', 'dart', 'rampart', 'prism', 'bastion', 'warden', 'skydrone'];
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
  skydrone: {
    muzzle: [0, 0.34, 0.48],
    carry: [0, 0.22, 0],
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
