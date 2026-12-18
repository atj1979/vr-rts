import { BOARD_TWIST_IDS, LIVERY_IDS, type BoardTwist, type LiveryId, type MapId } from '../sim/defs.ts';
import type { AiDifficulty, AiTemperament } from '../sim/ai.ts';

export interface MapPreset {
  id: MapId;
  name: string;
  seed: number;
  description: string;
  /** Peaceful build-and-practice level with no Umbra opponent (excluded from random Quick Start). */
  sandbox?: boolean;
}

export const MAP_PRESETS: readonly MapPreset[] = [
  {
    id: 'shattered-mesa',
    name: 'Shattered Mesa',
    seed: 1979,
    description: 'Central sandstone rift · Twist: Crystal Veins (+15% Shardglass gather).',
  },
  {
    id: 'twin-spires',
    name: 'Twin Spires',
    seed: 2401,
    description: 'Obsidian massif & twin lanes · Twist: Eagle Perches (+0.5m high-ground range).',
  },
  {
    id: 'sun-basin',
    name: 'Sun Basin',
    seed: 3188,
    description: 'Volcanic caldera · Twist: Caldera Heat (+20% faster Foundry & Armory training).',
  },
  {
    id: 'frost-rift',
    name: 'Frost Rift',
    seed: 4815,
    description: 'Glacial chasm & 3 ice bridges · Twist: Glacial Glide (+15% speed on low ice).',
  },
  {
    id: 'mirror-atoll',
    name: 'Mirror Atoll',
    seed: 5624,
    description: 'Shallow glass lagoon & stone causeways · Twist: Atoll Causeways (+12% dry stride).',
  },
  {
    id: 'stepped-quarry',
    name: 'Stepped Quarry',
    seed: 6731,
    description: '3-tier amphitheater terraces · Twist: Quarry Vantage (+15% high-ground damage).',
  },
  {
    id: 'sandbox-mesa',
    name: 'Peaceful Sandbox',
    seed: 1001,
    description: 'No enemies · Extra crystal veins, relics & features to practice builds, patrols & drills.',
    sandbox: true,
  },
];

export function pickRandomMap(rng: () => number = Math.random): MapPreset {
  const skirmish = MAP_PRESETS.filter((m) => !m.sandbox);
  const index = Math.floor(rng() * skirmish.length) % skirmish.length;
  return skirmish[index] ?? skirmish[0];
}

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
  /** Selected Glassworks guild livery palette for the player's Lumen forces. */
  playerLivery: LiveryId;
  /** Optional match rule preset (Classic, Relic Rush, Open Board). */
  boardTwist: BoardTwist;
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
    playerLivery: 'sunburst',
    boardTwist: 'classic',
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
      playerLivery:
        typeof parsed.playerLivery === 'string' && LIVERY_IDS.includes(parsed.playerLivery as LiveryId)
          ? (parsed.playerLivery as LiveryId)
          : fallback.playerLivery,
      boardTwist:
        typeof parsed.boardTwist === 'string' && BOARD_TWIST_IDS.includes(parsed.boardTwist as BoardTwist)
          ? (parsed.boardTwist as BoardTwist)
          : fallback.boardTwist,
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
