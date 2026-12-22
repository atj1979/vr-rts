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
    title: 'Trial I · First Doctrine',
    mapId: 'shattered-mesa',
    seed: 1979,
    aiDifficulty: 'casual',
    aiTemperament: 'scout',
    blurb: 'Spin up the Command Rig, run a workshop job, raise an Armory, and break the scout camp.',
    startShard: 420,
    objectives: [
      {
        id: 'foundry-drill',
        label: 'Complete 1 Command Rig workshop job',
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
        label: 'Defeat the Varn Brood',
        check: (sim) => sim.winner === 0,
      },
    ],
  },
  {
    id: 'trial-2',
    index: 2,
    title: 'Trial II · Armory Doctrine',
    mapId: 'twin-spires',
    seed: 2042,
    aiDifficulty: 'casual',
    aiTemperament: 'balanced',
    blurb: 'Lock Breach or Bulwark, run an Armory workshop job, and claim the twin pylons.',
    objectives: [
      {
        id: 'pick-fire',
        label: 'Lock Breach or Bulwark',
        check: (sim) => sim.kilnOf(0) !== null,
      },
      {
        id: 'armory-drill',
        label: 'Complete 1 Armory workshop job',
        check: (sim) =>
          sim.buildings.some((b) => b.owner === 0 && b.kind === 'armory' && b.boostScene.startsWith('armory-')),
      },
      {
        id: 'win',
        label: 'Defeat the Varn Brood',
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
    blurb: 'Anchor the mirror shard with a Forward Outpost and Auto-Turret, then push.',
    objectives: [
      {
        id: 'forward-posts',
        label: 'Build Forward Outpost & Auto-Turret',
        check: (sim) => sim.hasStructure(0, 'waystation', false) && sim.hasStructure(0, 'spire', false),
      },
      {
        id: 'relay-drill',
        label: 'Workshop an Outpost or Turret',
        check: (sim) =>
          sim.buildings.some(
            (b) => b.owner === 0 && (b.kind === 'waystation' || b.kind === 'spire') && b.boostScene.length > 0,
          ),
      },
      {
        id: 'win',
        label: 'Defeat the Varn Brood',
        check: (sim) => sim.winner === 0,
      },
    ],
  },
  {
    id: 'trial-4',
    index: 4,
    title: 'Trial IV · Rime Siege',
    mapId: 'frost-rift',
    seed: 4418,
    aiDifficulty: 'standard',
    aiTemperament: 'siege',
    blurb: 'Weather Brood siege waves across the rime shard and field a relic frame.',
    objectives: [
      {
        id: 'relic-unit',
        label: 'Field a Railgun Marksman, Siege Mech, or Aegis Warden',
        check: (sim) =>
          sim.units.some((u) => u.owner === 0 && u.alive && (u.kind === 'prism' || u.kind === 'bastion' || u.kind === 'warden')),
      },
      {
        id: 'two-drills',
        label: 'Complete 2 workshop jobs',
        check: (sim) => sim.stats.drillsCompleted >= 2,
      },
      {
        id: 'win',
        label: 'Defeat the Varn Brood',
        check: (sim) => sim.winner === 0,
      },
    ],
  },
  {
    id: 'trial-5',
    index: 5,
    title: 'Trial V · Caldera Finale',
    mapId: 'sun-basin',
    seed: 5509,
    aiDifficulty: 'commander',
    aiTemperament: 'balanced',
    blurb: 'Out-craft and out-command the Brood commander across the caldera shard.',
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
        label: 'Defeat the Brood commander',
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
