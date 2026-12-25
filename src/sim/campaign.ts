import type { AiDifficulty, AiTemperament } from './ai.ts';
import type { MapId } from './defs.ts';
import type { RivalId } from '../theme/frontier.ts';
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
  rival: RivalId;
  blurb: string;
  startShard?: number;
  objectives: readonly TrialObjective[];
}

export const CAMPAIGN_TRIALS: readonly CampaignTrial[] = [
  {
    id: 'trial-1',
    index: 1,
    title: 'Trial I · First Landing',
    mapId: 'shattered-mesa',
    seed: 1979,
    aiDifficulty: 'casual',
    aiTemperament: 'scout',
    rival: 'varn',
    blurb: 'Land the corps, run a Command Rig workshop job, raise an Armory, and drive off a Varn Brood pack.',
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
    title: 'Trial II · Two Doctrines',
    mapId: 'twin-spires',
    seed: 2042,
    aiDifficulty: 'casual',
    aiTemperament: 'balanced',
    rival: 'varn',
    blurb: 'Choose Breach or Bulwark on the Armory lever, run a workshop job, and lean around the twin pylons.',
    objectives: [
      {
        id: 'pick-fire',
        label: 'Lock Breach or Bulwark doctrine',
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
    title: 'Trial III · Bridge the Shards',
    mapId: 'mirror-atoll',
    seed: 3107,
    aiDifficulty: 'standard',
    aiTemperament: 'balanced',
    rival: 'varn',
    blurb: 'Link a flank tether bridge and raise a Forward Outpost to hold the crossing.',
    objectives: [
      {
        id: 'link-tether',
        label: 'Link a flank tether bridge',
        check: (sim) => sim.tethers.some((t) => t.linked && t.owner === 0),
      },
      {
        id: 'forward-outpost',
        label: 'Build a Forward Outpost',
        check: (sim) => sim.hasStructure(0, 'waystation', false),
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
    title: 'Trial IV · The Quarantine Wakes',
    mapId: 'frost-rift',
    seed: 4418,
    aiDifficulty: 'standard',
    aiTemperament: 'siege',
    rival: 'aegis',
    blurb: 'Aegis Wardens lock down the rime shard. Unleash your doctrine power and field a relic frame.',
    objectives: [
      {
        id: 'claim-warden',
        label: 'Field a Marksman, Siege Mech, or Aegis Warden',
        check: (sim) =>
          sim.units.some((u) => u.owner === 0 && u.alive && (u.kind === 'prism' || u.kind === 'bastion' || u.kind === 'warden')),
      },
      {
        id: 'doctrine-power',
        label: 'Cast Rail Barrage or Aegis Dome',
        check: (sim) => sim.stats.doctrinePowersCast[0] >= 1,
      },
      {
        id: 'win',
        label: 'Defeat the Aegis Wardens',
        check: (sim) => sim.winner === 0,
      },
    ],
  },
  {
    id: 'trial-5',
    index: 5,
    title: 'Trial V · The Core Shard',
    mapId: 'sun-basin',
    seed: 5509,
    aiDifficulty: 'commander',
    aiTemperament: 'balanced',
    rival: 'aegis',
    blurb: 'Seize the Fusion Core on the caldera shard and break the Aegis quarantine commander.',
    objectives: [
      {
        id: 'claim-core',
        label: 'Claim the central Fusion Core',
        check: (sim) => sim.obelisk.owner === 0 || sim.stats.obeliskSurges[0] >= 1,
      },
      {
        id: 'doctrine-power',
        label: 'Cast Rail Barrage or Aegis Dome',
        check: (sim) => sim.stats.doctrinePowersCast[0] >= 1,
      },
      {
        id: 'win',
        label: 'Defeat the Aegis commander',
        check: (sim) => sim.winner === 0,
      },
    ],
  },
  {
    id: 'trial-6',
    index: 6,
    title: 'Trial VI · Field Engineering',
    mapId: 'stepped-quarry',
    seed: 6812,
    aiDifficulty: 'standard',
    aiTemperament: 'siege',
    rival: 'varn',
    blurb: 'Run an open-air Field Drill on the terrace shard, claim a shard feature, and break the Brood siege.',
    objectives: [
      {
        id: 'field-drill',
        label: 'Complete 1 Environmental Field Drill',
        check: (sim) => sim.stats.drillsCompleted >= 1,
      },
      {
        id: 'claim-feature',
        label: 'Claim or wake 1 shard feature',
        check: (sim) => sim.stats.featuresClaimed[0] >= 1,
      },
      {
        id: 'win',
        label: 'Defeat the Varn Brood',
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
