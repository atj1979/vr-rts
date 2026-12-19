import type { AiDifficulty, AiTemperament } from './ai.ts';
import type { MapId } from './defs.ts';
import type { Simulation } from './sim.ts';

export interface TrialObjective {
  id: string;
  label: string;
  check(sim: Simulation): boolean;
}

export interface CampaignTrial {
  id: string;
  index: number;
  title: string;
  mapId: MapId;
  seed: number;
  aiDifficulty: AiDifficulty;
  aiTemperament: AiTemperament;
  blurb: string;
  startShard?: number;
  objectives: readonly TrialObjective[];
}

export const CAMPAIGN_TRIALS: readonly CampaignTrial[] = [
  {
    id: 'trial-1',
    index: 1,
    title: 'Trial I · First Kiln',
    mapId: 'shattered-mesa',
    seed: 1979,
    aiDifficulty: 'casual',
    aiTemperament: 'scout',
    blurb: 'Fire up your glassworks, boost the Foundry, raise an Armory, and break the scout camp.',
    startShard: 420,
    objectives: [
      {
        id: 'foundry-drill',
        label: 'Complete 1 Foundry drill',
        check: (sim) =>
          sim.buildings.some((b) => b.owner === 0 && b.kind === 'foundry' && (b.boostScene.startsWith('foundry-') || b.boostStacks > 0)),
      },
      {
        id: 'build-armory',
        label: 'Construct an Armory',
        check: (sim) => sim.hasStructure(0, 'armory', false),
      },
      {
        id: 'win',
        label: 'Defeat Umbra Compact',
        check: (sim) => sim.winner === 0,
      },
    ],
  },
  {
    id: 'trial-2',
    index: 2,
    title: 'Trial II · Edge of the Armory',
    mapId: 'twin-spires',
    seed: 2042,
    aiDifficulty: 'casual',
    aiTemperament: 'balanced',
    blurb: 'Choose Lance or Plate fire, hone your forge craft, and claim the twin overlooks.',
    objectives: [
      {
        id: 'pick-fire',
        label: 'Choose Lance or Plate fire',
        check: (sim) => sim.kilnOf(0) !== null,
      },
      {
        id: 'armory-drill',
        label: 'Complete 1 Armory drill',
        check: (sim) =>
          sim.buildings.some((b) => b.owner === 0 && b.kind === 'armory' && b.boostScene.startsWith('armory-')),
      },
      {
        id: 'win',
        label: 'Defeat Umbra Compact',
        check: (sim) => sim.winner === 0,
      },
    ],
  },
  {
    id: 'trial-3',
    index: 3,
    title: 'Trial III · Forward Supply',
    mapId: 'mirror-atoll',
    seed: 3107,
    aiDifficulty: 'standard',
    aiTemperament: 'balanced',
    blurb: 'Anchor the mirror atoll with a Waystation and Prism Spire, then push with tempered forces.',
    objectives: [
      {
        id: 'forward-posts',
        label: 'Build Waystation & Prism Spire',
        check: (sim) => sim.hasStructure(0, 'waystation', false) && sim.hasStructure(0, 'spire', false),
      },
      {
        id: 'relay-drill',
        label: 'Drill a Waystation or Spire',
        check: (sim) =>
          sim.buildings.some(
            (b) => b.owner === 0 && (b.kind === 'waystation' || b.kind === 'spire') && b.boostScene.length > 0,
          ),
      },
      {
        id: 'win',
        label: 'Defeat Umbra Compact',
        check: (sim) => sim.winner === 0,
      },
    ],
  },
  {
    id: 'trial-4',
    index: 4,
    title: 'Trial IV · Frost Rift Bastion',
    mapId: 'frost-rift',
    seed: 4418,
    aiDifficulty: 'standard',
    aiTemperament: 'siege',
    blurb: 'Weather Umbra siege waves across the frozen rift and unleash a Relic frame.',
    objectives: [
      {
        id: 'relic-unit',
        label: 'Field a Prism, Bastion, or Warden',
        check: (sim) =>
          sim.units.some((u) => u.owner === 0 && u.alive && (u.kind === 'prism' || u.kind === 'bastion' || u.kind === 'warden')),
      },
      {
        id: 'two-drills',
        label: 'Complete 2 hall drills',
        check: (sim) => sim.stats.drillsCompleted >= 2,
      },
      {
        id: 'win',
        label: 'Defeat Umbra Compact',
        check: (sim) => sim.winner === 0,
      },
    ],
  },
  {
    id: 'trial-5',
    index: 5,
    title: 'Trial V · Sun Basin Finale',
    mapId: 'sun-basin',
    seed: 5509,
    aiDifficulty: 'commander',
    aiTemperament: 'balanced',
    blurb: 'Out-craft and out-command the Umbra Commander across the sunlit caldera.',
    objectives: [
      {
        id: 'dual-boost',
        label: 'Drill 2 different building types',
        check: (sim) =>
          new Set(
            sim.buildings
              .filter((b) => b.owner === 0 && b.boostScene.length > 0)
              .map((b) => b.kind),
          ).size >= 2,
      },
      {
        id: 'win',
        label: 'Defeat the Umbra Commander',
        check: (sim) => sim.winner === 0,
      },
    ],
  },
];

const STORAGE_KEY = 'glassreach.campaignDone';

export function loadCampaignProgress(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string'));
  } catch {
    return new Set();
  }
}

export function recordTrialClear(trialId: string): Set<string> {
  const done = loadCampaignProgress();
  done.add(trialId);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...done]));
  } catch {
    /* private browsing */
  }
  return done;
}

export function nextTrial(trialId: string): CampaignTrial | null {
  const idx = CAMPAIGN_TRIALS.findIndex((t) => t.id === trialId);
  if (idx < 0 || idx + 1 >= CAMPAIGN_TRIALS.length) return null;
  return CAMPAIGN_TRIALS[idx + 1];
}

export function evaluateTrial(
  trial: CampaignTrial,
  sim: Simulation,
  latched: Set<string>,
): { id: string; label: string; done: boolean; newlyDone: boolean }[] {
  return trial.objectives.map((obj) => {
    const wasDone = latched.has(obj.id);
    const nowDone = wasDone || obj.check(sim);
    if (nowDone) latched.add(obj.id);
    return { id: obj.id, label: obj.label, done: nowDone, newlyDone: nowDone && !wasDone };
  });
}
