import { BOARD_TWIST_IDS, LIVERY_IDS, MAP_SIZES, type BoardTwist, type LiveryId, type MapId, type MapSize } from '../sim/defs.ts';
import { PLAYER_FACTION_IDS, RIVAL_IDS, type PlayerFactionId, type RivalId } from '../theme/frontier.ts';
import type { AiDifficulty, AiTemperament } from '../sim/ai.ts';
import { isTrackId, type MusicSelection } from '../audio/soundtrack.ts';

export interface MapPreset {
  id: MapId;
  name: string;
  seed: number;
  description: string;
  /** Peaceful build-and-practice level with no Umbra opponent (excluded from random Quick Start). */
  sandbox?: boolean;
  /** Default map edge size in tiles (40, 64, 128, or 512). Defaults to 40. */
  size?: MapSize;
}

export const MAP_PRESETS: readonly MapPreset[] = [
  {
    id: 'shattered-mesa',
    name: 'Fracture Shard',
    seed: 1979,
    description: 'Central rift of the megastructure · Twist: Crystal Veins (+15% Crystal gather).',
  },
  {
    id: 'twin-spires',
    name: 'Twin Pylon Shard',
    seed: 2401,
    description: 'Twin ancient pylons and lanes · Twist: Eagle Perches (+0.5m high-ground range).',
  },
  {
    id: 'sun-basin',
    name: 'Caldera Shard',
    seed: 3188,
    description: 'Volcanic caldera shard · Twist: Caldera Heat (+20% faster Command Rig & Armory training).',
  },
  {
    id: 'frost-rift',
    name: 'Rime Shard',
    seed: 4815,
    description: 'Glacial chasm and 3 ice bridges · Twist: Glacial Glide (+15% speed on low ice).',
  },
  {
    id: 'mirror-atoll',
    name: 'Mirror Shard',
    seed: 5624,
    description: 'Shallow lagoon and stone causeways · Twist: Atoll Causeways (+12% dry stride).',
  },
  {
    id: 'stepped-quarry',
    name: 'Terrace Shard',
    seed: 6731,
    description: '3-tier amphitheater terraces · Twist: Quarry Vantage (+15% high-ground damage).',
  },
  {
    id: 'sandbox-mesa',
    name: 'Sandbox (No Enemy)',
    seed: 1001,
    description: 'No enemies · Open map with extra veins, relics & features to build, test & inspect freely.',
    sandbox: true,
  },
  {
    id: 'grand-frontier',
    name: 'Grand Frontier (512×512)',
    seed: 5120,
    size: 512,
    description: 'Massive 512×512 frontier theater · Multi-sector basins, expansion rings, and hierarchical routing.',
  },
];

export function pickRandomMap(rng: () => number = Math.random): MapPreset {
  const skirmish = MAP_PRESETS.filter((m) => !m.sandbox && !(m.size && m.size > 64));
  const index = Math.floor(rng() * skirmish.length) % skirmish.length;
  return skirmish[index] ?? skirmish[0];
}

export type HandLayout = 'left-kb' | 'right-kb';
export type HoverTipSize = 'off' | 'compact' | 'standard' | 'large';
export const HOVER_TIP_SIZES: readonly HoverTipSize[] = ['off', 'compact', 'standard', 'large'];

export interface GameSettings {
  /** Master SFX & ambient audio level, 0..1. */
  sfxVolume: number;
  muted: boolean;
  /** Desktop camera pan multiplier (0.6 | 1 | 1.4). */
  cameraSpeed: number;
  /** Mirrors existing glassreach.pauseMatch preference. */
  pauseTraining: boolean;
  /** Controller and phone pulses. Desktop falls back to the screen rim. */
  haptics: boolean;
  /** Skirmish opponent personality (Scout / Balanced / Siege). */
  aiTemperament: AiTemperament;
  /** Skirmish opponent challenge level (Casual / Standard / Commander). */
  aiDifficulty: AiDifficulty;
  /** Optional eye-through-hand shoulder-ray VR aiming mode (steadier on far mesa rim). */
  shoulderRay: boolean;
  /** Gentle 12-degree drafting-table tilt toward the player for neck comfort in VR. */
  draftingTilt: boolean;
  /** VR table yaw snap-turn increment in degrees (0 = smooth). */
  snapTurnDeg: 0 | 30 | 45;
  /** Selected corps livery for Redline forces. */
  playerLivery: LiveryId;
  /** Playable player faction (Redline Corps or Aegis Wardens). */
  playerFaction: PlayerFactionId;
  /** Who the player faces. Temperament stays Scout / Balanced / Siege. */
  rival: RivalId;
  /** Optional match rule preset (Classic, Relic Rush, Open Board). */
  boardTwist: BoardTwist;
  /** Radial geometry smoothness multiplier for rings, circles, and domes (1..10). */
  ringSmoothness: number;
  /** Background soundtrack selection ('auto' cycles all 12 tracks, or pin a specific TrackId). */
  musicTrack: MusicSelection;
  /** Selected skirmish map size in tiles (40, 64, 128, or 512). */
  mapSize: MapSize;
  /** Quest VR fixed foveated rendering (default ON for sharper center + faster edges). */
  foveatedRendering: boolean;
  /** Ergonomic handedness preset: left-hand keyboard + right mouse (default) or opposite. */
  handLayout: HandLayout;
  /** Swap physical left and right mouse buttons (for left-hand mouse play). */
  swapMouseButtons: boolean;
  /** Floating 3D hover status tip size ('off' | 'compact' | 'standard' | 'large'). */
  hoverTipSize: HoverTipSize;
  /** Show compact live FPS / frame-time / draw-call readout. */
  showFps: boolean;
}

const SETTINGS_KEY = 'glassreach.settings.v1';
const PAUSE_KEY = 'glassreach.pauseMatch';

export function defaultSettings(): GameSettings {
  return {
    sfxVolume: 0.75,
    muted: false,
    cameraSpeed: 1,
    pauseTraining: true,
    haptics: true,
    aiTemperament: 'balanced',
    aiDifficulty: 'casual',
    shoulderRay: false,
    draftingTilt: false,
    snapTurnDeg: 0,
    playerLivery: 'sunburst',
    playerFaction: 'redline',
    boardTwist: 'classic',
    rival: 'varn',
    ringSmoothness: 1,
    musicTrack: 'auto',
    mapSize: 40,
    foveatedRendering: true,
    handLayout: 'left-kb',
    swapMouseButtons: false,
    hoverTipSize: 'compact',
    showFps: true,
  };
}

export function loadSettings(): GameSettings {
  const fallback = defaultSettings();
  try {
    const pauseRaw = localStorage.getItem(PAUSE_KEY);
    if (pauseRaw !== null) fallback.pauseTraining = pauseRaw !== '0';
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      sfxVolume: typeof parsed.sfxVolume === 'number' && Number.isFinite(parsed.sfxVolume)
        ? Math.max(0, Math.min(1, parsed.sfxVolume))
        : fallback.sfxVolume,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : fallback.muted,
      cameraSpeed: typeof parsed.cameraSpeed === 'number' && Number.isFinite(parsed.cameraSpeed)
        ? Math.max(0.4, Math.min(2, parsed.cameraSpeed))
        : fallback.cameraSpeed,
      pauseTraining: typeof parsed.pauseTraining === 'boolean' ? parsed.pauseTraining : fallback.pauseTraining,
      haptics: typeof parsed.haptics === 'boolean' ? parsed.haptics : fallback.haptics,
      aiTemperament:
        parsed.aiTemperament === 'scout' || parsed.aiTemperament === 'balanced' || parsed.aiTemperament === 'siege'
          ? parsed.aiTemperament
          : fallback.aiTemperament,
      aiDifficulty:
        parsed.aiDifficulty === 'casual' || parsed.aiDifficulty === 'standard' || parsed.aiDifficulty === 'commander'
          ? parsed.aiDifficulty
          : fallback.aiDifficulty,
      shoulderRay: typeof parsed.shoulderRay === 'boolean' ? parsed.shoulderRay : fallback.shoulderRay,
      draftingTilt: typeof parsed.draftingTilt === 'boolean' ? parsed.draftingTilt : fallback.draftingTilt,
      snapTurnDeg: parsed.snapTurnDeg === 30 || parsed.snapTurnDeg === 45 ? parsed.snapTurnDeg : 0,
      playerLivery:
        typeof parsed.playerLivery === 'string' && LIVERY_IDS.includes(parsed.playerLivery as LiveryId)
          ? (parsed.playerLivery as LiveryId)
          : fallback.playerLivery,
      playerFaction:
        typeof parsed.playerFaction === 'string' && PLAYER_FACTION_IDS.includes(parsed.playerFaction as PlayerFactionId)
          ? (parsed.playerFaction as PlayerFactionId)
          : fallback.playerFaction,
      boardTwist:
        typeof parsed.boardTwist === 'string' && BOARD_TWIST_IDS.includes(parsed.boardTwist as BoardTwist)
          ? (parsed.boardTwist as BoardTwist)
          : fallback.boardTwist,
      rival: typeof parsed.rival === 'string' && RIVAL_IDS.includes(parsed.rival as RivalId)
        ? (parsed.rival as RivalId)
        : fallback.rival,
      ringSmoothness:
        typeof parsed.ringSmoothness === 'number' && Number.isFinite(parsed.ringSmoothness)
          ? Math.max(1, Math.min(10, Math.round(parsed.ringSmoothness)))
          : fallback.ringSmoothness,
      musicTrack:
        parsed.musicTrack === 'auto' || isTrackId(parsed.musicTrack)
          ? parsed.musicTrack
          : fallback.musicTrack,
      mapSize:
        typeof parsed.mapSize === 'number' && MAP_SIZES.includes(parsed.mapSize as MapSize)
          ? (parsed.mapSize as MapSize)
          : fallback.mapSize,
      foveatedRendering: typeof parsed.foveatedRendering === 'boolean' ? parsed.foveatedRendering : fallback.foveatedRendering,
      handLayout: parsed.handLayout === 'right-kb' ? 'right-kb' : 'left-kb',
      swapMouseButtons: typeof parsed.swapMouseButtons === 'boolean' ? parsed.swapMouseButtons : fallback.swapMouseButtons,
      hoverTipSize:
        typeof parsed.hoverTipSize === 'string' && HOVER_TIP_SIZES.includes(parsed.hoverTipSize as HoverTipSize)
          ? (parsed.hoverTipSize as HoverTipSize)
          : fallback.hoverTipSize,
      showFps: typeof parsed.showFps === 'boolean' ? parsed.showFps : fallback.showFps,
    };
  } catch {
    return fallback;
  }
}

export function saveSettings(next: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    localStorage.setItem(PAUSE_KEY, next.pauseTraining ? '1' : '0');
  } catch {
    /* private mode or Node tests */
  }
}

export interface BiomeRecord {
  wins: number;
  bestSec: number | null;
  beaten: AiTemperament[];
}

const RECORDS_KEY = 'glassreach.records.v1';

export function loadBiomeRecords(): Partial<Record<MapId, BiomeRecord>> {
  try {
    const raw = localStorage.getItem(RECORDS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<Record<MapId, BiomeRecord>>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function recordBiomeWin(mapId: MapId, seconds: number, temperament: AiTemperament): BiomeRecord {
  const all = loadBiomeRecords();
  const prev = all[mapId] ?? { wins: 0, bestSec: null, beaten: [] };
  const beaten = prev.beaten.includes(temperament) ? prev.beaten : [...prev.beaten, temperament];
  const sec = Math.max(1, Math.round(seconds));
  const next: BiomeRecord = {
    wins: prev.wins + 1,
    bestSec: prev.bestSec === null ? sec : Math.min(prev.bestSec, sec),
    beaten,
  };
  all[mapId] = next;
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(all));
  } catch {
    /* private mode or Node tests */
  }
  return next;
}

export const CIRCUIT_MAPS: readonly MapId[] = [
  'shattered-mesa',
  'twin-spires',
  'sun-basin',
  'frost-rift',
  'mirror-atoll',
  'stepped-quarry',
];

export function circuitProgress(): {
  cleared: number;
  total: number;
  mastered: boolean;
  byMap: Record<string, boolean>;
} {
  const recs = loadBiomeRecords();
  const byMap: Record<string, boolean> = {};
  let cleared = 0;
  for (const id of CIRCUIT_MAPS) {
    const won = (recs[id]?.wins ?? 0) > 0;
    byMap[id] = won;
    if (won) cleared++;
  }
  return { cleared, total: CIRCUIT_MAPS.length, mastered: cleared >= CIRCUIT_MAPS.length, byMap };
}

export interface DailyMesaPreset {
  dateKey: string;
  map: MapPreset;
  seed: number;
  temperament: AiTemperament;
  twist: BoardTwist;
}

/** Deterministic daily challenge derived purely from YYYY-MM-DD (zero backend required). */
export function dailyMesaPreset(date = new Date()): DailyMesaPreset {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const dateKey = `${y}-${m}-${d}`;
  let h = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const u = h >>> 0;
  const skirmish = MAP_PRESETS.filter((p) => !p.sandbox);
  const map = skirmish[u % skirmish.length] ?? skirmish[0];
  const temps: readonly AiTemperament[] = ['scout', 'balanced', 'siege'];
  const temperament = temps[((u >>> 4) % temps.length)] ?? 'balanced';
  const twist = BOARD_TWIST_IDS[((u >>> 8) % BOARD_TWIST_IDS.length)] ?? 'classic';
  const seed = 1000 + ((u >>> 12) % 9000);
  return { dateKey, map, seed, temperament, twist };
}

const DAILY_KEY = 'glassreach.daily.v1';

export function loadDailyBest(dateKey: string): number | null {
  try {
    const raw = localStorage.getItem(DAILY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, number>;
    return typeof parsed[dateKey] === 'number' ? parsed[dateKey] : null;
  } catch {
    return null;
  }
}

export function recordDailyWin(dateKey: string, seconds: number): number {
  const sec = Math.max(1, Math.round(seconds));
  let all: Record<string, number> = {};
  try {
    const raw = localStorage.getItem(DAILY_KEY);
    if (raw) all = JSON.parse(raw) as Record<string, number>;
  } catch {
    /* ignore */
  }
  const best = typeof all[dateKey] === 'number' ? Math.min(all[dateKey], sec) : sec;
  all[dateKey] = best;
  try {
    localStorage.setItem(DAILY_KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
  return best;
}

export type DrillMedal = 'none' | 'bronze' | 'silver' | 'gold';

export function medalForDrillScore(score: number): DrillMedal {
  if (score >= 10) return 'gold';
  if (score >= 6) return 'silver';
  if (score >= 3) return 'bronze';
  return 'none';
}

export function medalColor(medal: DrillMedal): string {
  if (medal === 'gold') return '#ffe066';
  if (medal === 'silver') return '#dbe6f2';
  if (medal === 'bronze') return '#e39b5b';
  return '';
}

const DRILL_RECORDS_KEY = 'glassreach.drills.v1';

export function loadDrillRecords(): Record<string, { best: number; medal: DrillMedal }> {
  try {
    const raw = localStorage.getItem(DRILL_RECORDS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, { best: number; medal: DrillMedal }>;
  } catch {
    return {};
  }
}

export function recordDrillScore(
  sceneId: string,
  score: number,
): { best: number; medal: DrillMedal; isNewBest: boolean } {
  const all = loadDrillRecords();
  const prev = all[sceneId]?.best ?? 0;
  const best = Math.max(prev, Math.round(score));
  const medal = medalForDrillScore(best);
  all[sceneId] = { best, medal };
  try {
    localStorage.setItem(DRILL_RECORDS_KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
  return { best, medal, isNewBest: score > prev && score > 0 };
}

const HOLDOUT_BEST_KEY = 'glassreach.holdoutBest.v1';

export function loadHoldoutBest(): number {
  try {
    const raw = localStorage.getItem(HOLDOUT_BEST_KEY);
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

export function recordHoldoutWave(wave: number): number {
  const prev = loadHoldoutBest();
  const next = Math.max(prev, Math.floor(wave));
  if (next > prev) {
    try {
      localStorage.setItem(HOLDOUT_BEST_KEY, String(next));
    } catch {
      /* ignore */
    }
  }
  return next;
}

export function serviceRecordSummary(campaignDone: number, totalCampaign: number): {
  biomeWins: number;
  biomesCleared: number;
  totalBiomes: number;
  campaignDone: number;
  totalCampaign: number;
  drillsGold: number;
  drillsMedaled: number;
  totalDrills: number;
  bestHoldoutWave: number;
} {
  const recs = loadBiomeRecords();
  let biomeWins = 0;
  for (const id of CIRCUIT_MAPS) biomeWins += recs[id]?.wins ?? 0;
  const circuit = circuitProgress();
  const drills = loadDrillRecords();
  let drillsGold = 0;
  let drillsMedaled = 0;
  for (const rec of Object.values(drills)) {
    if (rec.medal !== 'none') drillsMedaled++;
    if (rec.medal === 'gold') drillsGold++;
  }
  return {
    biomeWins,
    biomesCleared: circuit.cleared,
    totalBiomes: circuit.total,
    campaignDone,
    totalCampaign,
    drillsGold,
    drillsMedaled,
    totalDrills: 18,
    bestHoldoutWave: loadHoldoutBest(),
  };
}
