import { Opponent, type AiDifficulty, type AiTemperament } from '../src/sim/ai.ts';
import { BUILDING_STATS, isRelicKind, MAP_H, MAP_W, UNIT_STATS, type KilnFire, type MapId, type UnitKind } from '../src/sim/defs.ts';
import { canAfford, Simulation, type Unit } from '../src/sim/sim.ts';

interface PlaytestCase {
  mapId: MapId;
  seed: number;
  temperament: AiTemperament;
  difficulty: AiDifficulty;
  playerKiln: KilnFire;
}

interface PlaytestReport {
  label: string;
  winner: 'Lumen' | 'Umbra' | 'Draw';
  seconds: number;
  relicsClaimed: number;
  featuresClaimed: number;
  wardensAwoken: number;
  tier2Trained: number;
  aiWaves: number;
  focusMarks: number;
  deaths: number;
  nanErrors: number;
}

const CASES: readonly PlaytestCase[] = [
  { mapId: 'shattered-mesa', seed: 1979, temperament: 'scout', difficulty: 'standard', playerKiln: 'lance' },
  { mapId: 'twin-spires', seed: 2401, temperament: 'balanced', difficulty: 'standard', playerKiln: 'plate' },
  { mapId: 'sun-basin', seed: 3188, temperament: 'siege', difficulty: 'standard', playerKiln: 'lance' },
  { mapId: 'frost-rift', seed: 4815, temperament: 'balanced', difficulty: 'commander', playerKiln: 'lance' },
  { mapId: 'mirror-atoll', seed: 5624, temperament: 'scout', difficulty: 'standard', playerKiln: 'plate' },
  { mapId: 'stepped-quarry', seed: 6731, temperament: 'siege', difficulty: 'standard', playerKiln: 'lance' },
  { mapId: 'shattered-mesa', seed: 1979, temperament: 'balanced', difficulty: 'casual', playerKiln: 'lance' },
];

/** Realistic Lumen player bot used for automated full-match playtesting. */
class PlayerBot {
  private thinkIn = 0.6;
  private pushing = false;
  private kilnChosen = false;

  private readonly kiln: KilnFire;

  constructor(kiln: KilnFire) {
    this.kiln = kiln;
  }

  update(sim: Simulation, dt: number): void {
    if (sim.winner !== null) return;
    this.thinkIn -= dt;
    if (this.thinkIn > 0) return;
    this.thinkIn = 1.1;

    const couriers = sim.units.filter((u) => u.alive && u.owner === 0 && u.kind === 'courier');
    const fighters = sim.units.filter((u) => u.alive && u.owner === 0 && u.kind !== 'courier');
    const foundry = sim.buildings.find((b) => b.alive && b.owner === 0 && b.kind === 'foundry');
    if (!foundry) return;

    // 1. Economy: train up to 7 couriers & balance resources
    if (couriers.length < 7) sim.train(0, 'courier', foundry.id);
    this.assignResource(sim, couriers, 'flux', 2, 110);
    this.assignResource(sim, couriers, 'cinder', 1, 90);

    // 2. Claim active relics & nearby features (Dormant Warden / Bloom)
    const relic = sim.nodes.find((n) => n.amount > 0 && isRelicKind(n.kind));
    if (relic && couriers.length >= 4) {
      const busy = couriers.some((u) => u.order?.type === 'gather' && u.order.nodeId === relic.id);
      const donor = couriers.find((u) => !u.carry && (!u.order || u.order.type === 'gather'));
      if (!busy && donor) {
        sim.command(0, [donor.id], { type: 'gather', nodeId: relic.id, x: relic.cx + 1, z: relic.cz + 1 });
      }
    }
    const warden = sim.features
      .filter((f) => f.active && f.kind === 'warden')
      .sort((a, b) => Math.hypot(a.cx - foundry.cx, a.cz - foundry.cz) - Math.hypot(b.cx - foundry.cx, b.cz - foundry.cz))[0];
    if (warden && Math.hypot(warden.cx - foundry.cx, warden.cz - foundry.cz) < 22) {
      const busy = couriers.some((u) => u.order?.type === 'harvestFeature' && u.order.featureId === warden.id);
      const donor = couriers.find((u) => !u.carry && (!u.order || u.order.type === 'gather'));
      if (!busy && donor) sim.command(0, [donor.id], { type: 'feature', featureId: warden.id, mode: 'harvest' });
    }
    const bloom = sim.features.find((f) => f.active && f.kind === 'bloom' && Math.hypot(f.cx - foundry.cx, f.cz - foundry.cz) < 15);
    if (bloom) {
      const busy = couriers.some((u) => u.order?.type === 'harvestFeature' && u.order.featureId === bloom.id);
      const donor = couriers.find((u) => !u.carry && (!u.order || u.order.type === 'gather'));
      if (!busy && donor) sim.command(0, [donor.id], { type: 'feature', featureId: bloom.id, mode: 'harvest' });
    }

    // 3. Build Armory & light kiln
    const armories = sim.buildings.filter((b) => b.alive && b.owner === 0 && b.kind === 'armory');
    if (armories.length === 0 && canAfford(sim.players[0], BUILDING_STATS.armory)) {
      const spot = sim.findBuildSite(0, 'armory', foundry.cx + 5, foundry.cz + 2);
      if (spot) sim.place(0, 'armory', spot.x, spot.z);
    }
    const readyArmory = armories.find((b) => b.buildLeft <= 0);
    if (readyArmory && !this.kilnChosen) {
      this.kilnChosen = sim.chooseKiln(0, this.kiln).ok;
    }

    // 4. Train army matching chosen kiln + Tier-2 catalyst units
    if (readyArmory && fighters.length < 9 && sim.crewUsed(0) < sim.crewMax(0)) {
      const stock = sim.players[0];
      const tier2: UnitKind = this.kiln === 'lance' ? 'prism' : 'bastion';
      const core: UnitKind = this.kiln === 'lance' ? 'dart' : 'rampart';
      if (canAfford(stock, UNIT_STATS[tier2]) && !sim.trainBlock(0, tier2)) {
        sim.train(0, tier2, readyArmory.id);
      } else if (canAfford(stock, UNIT_STATS[core]) && !sim.trainBlock(0, core)) {
        sim.train(0, core, readyArmory.id);
      }
    }

    // 5. Defend base or push with Focus-Fire
    const threat = sim.units.find(
      (u) => u.alive && u.owner === 1 && Math.hypot(u.x - foundry.cx, u.z - foundry.cz) < 12,
    );
    if (threat && fighters.length > 0) {
      sim.setFocusTarget(0, threat.id);
      sim.command(0, fighters.map((u) => u.id), { type: 'attack', targetId: threat.id });
      return;
    }

    if (this.pushing && fighters.length < 2) this.pushing = false;
    if (!this.pushing && (fighters.length >= 6 || (sim.time > 210 && fighters.length >= 4))) this.pushing = true;
    if (!this.pushing) return;

    const enemyFoundry = sim.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'foundry');
    if (!enemyFoundry) return;
    const nearbyEnemy = sim.units.find(
      (u) => u.alive && u.owner === 1 && fighters.some((f) => Math.hypot(f.x - u.x, f.z - u.z) < 7),
    );
    if (nearbyEnemy && sim.focusTargetId(0) === null) {
      sim.setFocusTarget(0, nearbyEnemy.id);
      sim.command(0, fighters.map((u) => u.id), { type: 'attack', targetId: nearbyEnemy.id });
      return;
    }
    const idle = fighters.filter((u) => !u.order);
    if (idle.length) {
      sim.command(
        0,
        idle.map((u) => u.id),
        {
          type: 'move',
          x: Math.max(1, Math.min(MAP_W - 2, enemyFoundry.cx + 1.5)),
          z: Math.max(1, Math.min(MAP_H - 2, enemyFoundry.cz + 1.5)),
          attackMove: true,
        },
      );
    }
  }

  private assignResource(sim: Simulation, couriers: Unit[], kind: 'flux' | 'cinder', want: number, cap: number): void {
    if (sim.players[0][kind] > cap) return;
    const on = couriers.filter((u) => u.order?.type === 'gather' && sim.nodeById(u.order.nodeId)?.kind === kind).length;
    if (on >= want) return;
    const foundry = sim.buildings.find((b) => b.alive && b.owner === 0 && b.kind === 'foundry');
    const ax = foundry?.cx ?? 6;
    const az = foundry?.cz ?? 6;
    const node = sim.nodes
      .filter((n) => n.kind === kind && n.amount > 0)
      .sort((a, b) => Math.hypot(a.cx - ax, a.cz - az) - Math.hypot(b.cx - ax, b.cz - az))[0];
    if (!node) return;
    const donor = couriers.find((u) => !u.carry && (!u.order || (u.order.type === 'gather' && sim.nodeById(u.order.nodeId)?.kind === 'shard')));
    if (donor) sim.command(0, [donor.id], { type: 'gather', nodeId: node.id, x: node.cx + 1, z: node.cz + 1 });
  }
}

function runCase(spec: PlaytestCase): PlaytestReport {
  const sim = new Simulation(spec.seed, spec.mapId);
  const ai = new Opponent(spec.temperament, spec.difficulty);
  const bot = new PlayerBot(spec.playerKiln);

  let relicsClaimed = 0;
  let featuresClaimed = 0;
  let wardensAwoken = 0;
  let tier2Trained = 0;
  let aiWaves = 0;
  let focusMarks = 0;
  let deaths = 0;
  let nanErrors = 0;

  const maxSeconds = 720; // 12-minute ceiling so we catch stalled matches
  const dt = 0.05;
  for (let step = 0; step < maxSeconds / dt && sim.winner === null; step++) {
    sim.update(dt);
    bot.update(sim, dt);
    ai.update(sim, dt);
    for (const ev of sim.events) {
      if (ev.type === 'deliver' && isRelicKind(ev.kind)) relicsClaimed++;
      else if (ev.type === 'featureClaimed') {
        featuresClaimed++;
        if (ev.kind === 'warden' && ev.mode === 'harvest') wardensAwoken++;
      } else if (ev.type === 'trainComplete' && (ev.kind === 'prism' || ev.kind === 'bastion')) tier2Trained++;
      else if (ev.type === 'aiPush') aiWaves++;
      else if (ev.type === 'focusMark') focusMarks++;
      else if (ev.type === 'death') deaths++;
    }
    if (step % 50 === 0) {
      for (const u of sim.units) {
        if (!Number.isFinite(u.x) || !Number.isFinite(u.z)) nanErrors++;
      }
    }
  }

  return {
    label: `${spec.mapId} (${spec.temperament}/${spec.difficulty} vs ${spec.playerKiln})`,
    winner: sim.winner === 0 ? 'Lumen' : sim.winner === 1 ? 'Umbra' : 'Draw',
    seconds: Math.round(sim.time),
    relicsClaimed,
    featuresClaimed,
    wardensAwoken,
    tier2Trained,
    aiWaves,
    focusMarks,
    deaths,
    nanErrors,
  };
}

function fmt(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

const reports = CASES.map(runCase);
console.log('\n=== Glassreach Automated Match Playtest Scorecard ===');
for (const r of reports) {
  console.log(
    `${r.label.padEnd(42)} | ${r.winner.padEnd(5)} | ${fmt(r.seconds)} | relics:${r.relicsClaimed} feat:${r.featuresClaimed} warden:${r.wardensAwoken} T2:${r.tier2Trained} waves:${r.aiWaves} focus:${r.focusMarks} deaths:${r.deaths}`,
  );
}

const failures: string[] = [];
for (const r of reports) {
  if (r.nanErrors > 0) failures.push(`${r.label}: ${r.nanErrors} NaN coordinates`);
  if (r.aiWaves < 1) failures.push(`${r.label}: AI never telegraphed a wave`);
  if (r.relicsClaimed < 1) failures.push(`${r.label}: no relics claimed`);
  if (r.featuresClaimed < 1) failures.push(`${r.label}: no flora/fauna/warden claimed`);
  if (r.deaths < 2) failures.push(`${r.label}: almost no combat occurred (${r.deaths} deaths)`);
  if (r.winner === 'Draw') failures.push(`${r.label}: match stalled past 12:00 without a winner`);
}

if (failures.length) {
  console.error('\nPlaytest failures:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('\nAll automated full-match playtests passed.');
