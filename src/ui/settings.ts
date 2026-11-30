export interface MapPreset {
  id: string;
  name: string;
  seed: number;
  description: string;
}

export const MAP_PRESETS: readonly MapPreset[] = [
  {
    id: 'shattered-mesa',
    name: 'Shattered Mesa',
    seed: 1979,
    description: 'Balanced central rift with mirrored Shardglass and Fluxwell veins.',
  },
  {
    id: 'twin-spires',
    name: 'Twin Spires',
    seed: 2401,
    description: 'High-contrast mesa ridges overlooking tight canyon passes.',
  },
  {
    id: 'sun-basin',
    name: 'Sun Basin',
    seed: 3188,
    description: 'Wide basin terrain built for fast expansion and early skirmishes.',
  },
];

export function pickRandomMap(rng: () => number = Math.random): MapPreset {
  const index = Math.floor(rng() * MAP_PRESETS.length) % MAP_PRESETS.length;
  return MAP_PRESETS[index] ?? MAP_PRESETS[0];
}

export interface GameSettings {
  /** Master SFX & ambient audio level, 0..1. */
  sfxVolume: number;
  muted: boolean;
  /** Desktop camera pan multiplier (0.6 | 1 | 1.4). */
  cameraSpeed: number;
  /** Mirrors existing glassreach.pauseMatch preference. */
  pauseTraining: boolean;
}

const SETTINGS_KEY = 'glassreach.settings.v1';
const PAUSE_KEY = 'glassreach.pauseMatch';

export function defaultSettings(): GameSettings {
  return {
    sfxVolume: 0.75,
    muted: false,
    cameraSpeed: 1,
    pauseTraining: true,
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
