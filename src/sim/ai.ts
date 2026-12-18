import { BUILDING_STATS, isRelicKind, MAP_H, MAP_W, UNIT_STATS, type CoreResourceKind, type UnitKind } from './defs.ts';
import { canAfford, type Simulation, type Unit } from './sim.ts';

export type AiTemperament = 'scout' | 'balanced' | 'siege';
export type AiDifficulty = 'casual' | 'standard' | 'commander';

export const AI_TEMPERAMENT_LABEL: Record<AiTemperament, string> = {
  scout: 'Scout',
  balanced: 'Balanced',
  siege: 'Siege',
};

export const AI_DIFFICULTY_LABEL: Record<AiDifficulty, string> = {
  casual: 'Casual',
  standard: 'Standard',
  commander: 'Commander',
};

interface DifficultyTuning {
  thinkBase: number;
  courierDelta: number;
  armyDelta: number;
  climaxEnabled: boolean;
  buildsSpire: boolean;
  usesOvercharge: boolean;
}

const DIFFICULTY: Record<AiDifficulty, DifficultyTuning> = {
  casual: { thinkBase: 1.5, courierDelta: -1, armyDelta: -2, climaxEnabled: false, buildsSpire: false, usesOvercharge: false },
  standard: { thinkBase: 1.0, courierDelta: 0, armyDelta: 0, climaxEnabled: true, buildsSpire: true, usesOvercharge: false },
  commander: { thinkBase: 0.72, courierDelta: 1, armyDelta: 2, climaxEnabled: true, buildsSpire: true, usesOvercharge: true },
};

interface TemperamentTuning {
  courierCap: number;
  armyCap: number;
  waveMin: number;
  earlyWaveTime: number;
  earlyWaveMin: number;
  rampartRatio: number; // desired ramparts per darts (higher = tankier)
}

const TUNING: Record<AiTemperament, TemperamentTuning> = {
  scout: { courierCap: 6, armyCap: 8, waveMin: 4, earlyWaveTime: 90, earlyWaveMin: 3, rampartRatio: 0.25 },
  balanced: { courierCap: 7, armyCap: 8, waveMin: 6, earlyWaveTime: 140, earlyWaveMin: 4, rampartRatio: 0.5 },
  siege: { courierCap: 8, armyCap: 9, waveMin: 5, earlyWaveTime: 135, earlyWaveMin: 3, rampartRatio: 1.0 },
};

/** Skirmish opponent for Umbra Compact. Gathers, claims features/relics, raises Armories, and telegraphs waves. */
export class Opponent {
  private thinkIn = 0.8;
  private thinkCount = 0;
  private marching = false;
  private waveCount = 0;
  private lastPushAt = -60;
  temperament: AiTemperament;
  difficulty: AiDifficulty;

  constructor(temperament: AiTemperament = 'balanced', difficulty: AiDifficulty = 'casual') {
    this.temperament = temperament;
    this.difficulty = difficulty;
  }

  setTemperament(next: AiTemperament): void {
    this.temperament = next;
  }

  setDifficulty(next: AiDifficulty): void {
    this.difficulty = next;
  }

  update(sim: Simulation, dt: number): void {
    if (sim.winner !== null || sim.sandbox) return;
    this.thinkIn -= dt;
    if (this.thinkIn > 0) return;
    // Deterministic jitter scaled by challenge level avoids lock-step resonance.
    const diff = DIFFICULTY[this.difficulty];
    this.thinkIn = diff.thinkBase + (this.thinkCount++ % 5) * 0.1;
    this.defend(sim);
    if (this.difficulty !== 'casual') this.preserveElites(sim);
    this.economy(sim);
    if (this.difficulty !== 'casual') this.repairDamaged(sim);
    this.claimFeatures(sim);
    this.army(sim);
    this.assault(sim);
  }

  private economy(sim: Simulation): void {
    const tune = TUNING[this.temperament];
    const diff = DIFFICULTY[this.difficulty];
    const courierCap = Math.max(4, tune.courierCap + diff.courierDelta);
    const armyCap = Math.max(4, tune.armyCap + diff.armyDelta);
    const couriers = this.alive(sim, 'courier');
    if (couriers.length < courierCap) sim.train(1, 'courier');
    this.balanceFlux(sim, couriers);
    this.balanceCinder(sim, couriers);
    this.claimRelic(sim, couriers);
    const armories = sim.buildings.filter((b) => b.alive && b.owner === 1 && b.kind === 'armory');
    const foundry = sim.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'foundry');
    if (foundry && this.canAffordBuilding(sim, 'armory')) {
      const wantFirst = armories.length === 0;
      const wantSecond =
        armories.length === 1 &&
        armories[0].buildLeft <= 0 &&
        armories[0].queue.length >= 2 &&
        couriers.length >= courierCap &&
        this.combatUnits(sim).length < armyCap;
      if (wantFirst || wantSecond) {
        const spot = sim.findBuildSite(1, 'armory', foundry.cx - 5, foundry.cz - (wantSecond ? 5 : 1));
        if (spot) sim.place(1, 'armory', spot.x, spot.z);
      }
    }
    const armoryUp = sim.hasStructure(1, 'armory', false);
    if (armoryUp && !sim.kilnOf(1)) {
      const fire =
        this.temperament === 'scout'
          ? 'lance'
          : this.temperament === 'siege'
            ? 'plate'
            : (sim.map.sites.nodes.length + this.waveCount) % 2 === 0
              ? 'lance'
              : 'plate';
      sim.chooseKiln(1, fire);
    }
    if (armoryUp && !sim.hasStructure(1, 'waystation', true) && this.canAffordBuilding(sim, 'waystation') && couriers.length >= 5) {
      const spot = sim.findBuildSite(1, 'waystation', 24, 24);
      if (spot) {
        const id = sim.place(1, 'waystation', spot.x, spot.z).id;
        if (id !== undefined) {
          const spare = couriers.filter((u) => !u.carry).slice(0, 2).map((u) => u.id);
          sim.command(1, spare, { type: 'assist', buildingId: id, x: spot.x, z: spot.z });
        }
      }
    }
    // Commander AI or Siege temperament raises a defensive Prism Spire near its Foundry.
    if (
      foundry &&
      armoryUp &&
      (diff.buildsSpire || this.temperament === 'siege') &&
      !sim.hasStructure(1, 'spire', true) &&
      canAfford(sim.players[1], BUILDING_STATS.spire)
    ) {
      const spot = sim.findBuildSite(1, 'spire', foundry.cx - 4, foundry.cz - 4);
      if (spot) sim.place(1, 'spire', spot.x, spot.z);
    }
    this.sendToMiddle(sim, couriers);
  }

  private claimFeatures(sim: Simulation): void {
    const couriers = this.alive(sim, 'courier');
    if (couriers.length < 4) return;
    const foundry = sim.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'foundry');
    const ax = foundry ? foundry.cx + 1.5 : 30;
    const az = foundry ? foundry.cz + 1.5 : 30;

    // Prioritize awakening a Dormant Relic Warden within reach.
    const warden = sim.features
      .filter((f) => f.active && f.kind === 'warden')
      .sort((a, b) => Math.hypot(a.cx - ax, a.cz - az) - Math.hypot(b.cx - ax, b.cz - az))[0];
    if (warden && Math.hypot(warden.cx - ax, warden.cz - az) < 22) {
      const already = couriers.some((u) => u.order?.type === 'harvestFeature' && u.order.featureId === warden.id);
      if (!already) {
        const donor = couriers.find((u) => !u.carry && (!u.order || u.order.type === 'gather'));
        if (donor) {
          sim.command(1, [donor.id], { type: 'feature', featureId: warden.id, mode: 'harvest' });
          return;
        }
      }
    }

    // Harvest nearby Luminous Blooms for free Fluxwell bursts.
    const bloom = sim.features.find((f) => f.active && f.kind === 'bloom' && Math.hypot(f.cx - ax, f.cz - az) < 16);
    if (bloom) {
      const already = couriers.some((u) => u.order?.type === 'harvestFeature' && u.order.featureId === bloom.id);
      if (!already) {
        const donor = couriers.find((u) => !u.carry && (!u.order || u.order.type === 'gather'));
        if (donor) {
          sim.command(1, [donor.id], { type: 'feature', featureId: bloom.id, mode: 'harvest' });
        }
      }
    }

    // Contest the central Sun Obelisk in mid-game when staging squads are free.
    if (!this.marching && sim.time >= 80 && sim.obelisk.owner !== 1) {
      const freeSquad = this.combatUnits(sim).filter((u) => !u.order).slice(0, 3);
      if (freeSquad.length >= 2) {
        sim.command(
          1,
          freeSquad.map((u) => u.id),
          { type: 'move', x: sim.obelisk.x, z: sim.obelisk.z, attackMove: true },
        );
      }
    }

    // Scout/Balanced squads hunt nearby Glassback Beetle packs while staging.
    if (!this.marching && this.temperament !== 'siege') {
      const beetle = sim.features.find((f) => f.active && f.kind === 'beetle' && Math.hypot(f.cx - ax, f.cz - az) < 16);
      if (beetle) {
        const idleFighters = this.combatUnits(sim).filter((u) => !u.order).slice(0, 2);
        if (idleFighters.length >= 2) {
          sim.command(
            1,
            idleFighters.map((u) => u.id),
            { type: 'feature', featureId: beetle.id, mode: 'attack' },
          );
        }
      }
    }
  }

  private balanceFlux(sim: Simulation, couriers: Unit[]): void {
    if (sim.players[1].flux > 80) return;
    const onFlux = couriers.filter((u) => this.gatheringKind(sim, u) === 'flux').length;
    if (onFlux >= 2) return;
    const flux = this.nearestNode(sim, 'flux');
    if (!flux) return;
    const donor = couriers.find((u) => !u.carry && this.gatheringKind(sim, u) === 'shard');
    if (!donor) return;
    sim.command(1, [donor.id], { type: 'gather', nodeId: flux.id, x: flux.cx + 1, z: flux.cz + 1 });
  }

  private balanceCinder(sim: Simulation, couriers: Unit[]): void {
    const plate = sim.kilnOf(1) === 'plate' || this.temperament === 'siege';
    if (sim.players[1].cinder > (plate ? 130 : 70)) return;
    const onCinder = couriers.filter((u) => this.gatheringKind(sim, u) === 'cinder').length;
    if (onCinder >= (plate ? 2 : 1)) return;
    const cinder = this.nearestNode(sim, 'cinder');
    if (!cinder) return;
    const donor = couriers.find((u) => !u.carry && this.gatheringKind(sim, u) === 'shard');
    if (!donor) return;
    sim.command(1, [donor.id], { type: 'gather', nodeId: cinder.id, x: cinder.cx + 1, z: cinder.cz + 1 });
  }

  private claimRelic(sim: Simulation, couriers: Unit[]): void {
    if (couriers.length < 5) return;
    const foundry = sim.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'foundry');
    const ax = foundry ? foundry.cx + 1.5 : 32;
    const az = foundry ? foundry.cz + 1.5 : 32;
    const enemyFoundry = sim.buildings.find((b) => b.alive && b.owner === 0 && b.kind === 'foundry');
    const ex = enemyFoundry ? enemyFoundry.cx + 1.5 : 6;
    const ez = enemyFoundry ? enemyFoundry.cz + 1.5 : 6;
    const relic = sim.nodes
      .filter((n) => {
        if (n.amount <= 0 || !isRelicKind(n.kind)) return false;
        const distEnemy = Math.hypot(n.cx + 1 - ex, n.cz + 1 - ez);
        // Avoid maphacking relics tucked right outside the player's Foundry unless scouted.
        return distEnemy > 12 || sim.footprintExplored(1, n.cx, n.cz, 2, 2);
      })
      .sort((a, b) => Math.hypot(a.cx + 1 - ax, a.cz + 1 - az) - Math.hypot(b.cx + 1 - ax, b.cz + 1 - az))[0];
    if (!relic) return;
    const claimed = couriers.some((u) => u.order?.type === 'gather' && u.order.nodeId === relic.id);
    if (claimed) return;
    const donor = couriers.find((u) => !u.carry && u.order?.type === 'gather');
    if (!donor) return;
    sim.command(1, [donor.id], { type: 'gather', nodeId: relic.id, x: relic.cx + 1, z: relic.cz + 1 });
  }

  private sendToMiddle(sim: Simulation, couriers: Unit[]): void {
    if (couriers.length < 6) return;
    const middle = sim.nodes
      .filter((n) => n.amount > 0 && n.cx > 14 && n.cx < 28 && n.cz > 14 && n.cz < 28)
      .sort((a, b) => b.amount - a.amount)[0];
    if (!middle) return;
    const already = couriers.some((u) => u.order?.type === 'gather' && u.order.nodeId === middle.id);
    if (already) return;
    const donor = couriers.find((u) => !u.carry && u.order?.type === 'gather');
    if (!donor) return;
    sim.command(1, [donor.id], { type: 'gather', nodeId: middle.id, x: middle.cx + 1, z: middle.cz + 1 });
  }

  private army(sim: Simulation): void {
    const tune = TUNING[this.temperament];
    const diff = DIFFICULTY[this.difficulty];
    const lateClimax = diff.climaxEnabled && sim.time >= 330; // 5:30+ climax push for an ~8-minute VR match arc
    const armyCap = Math.max(4, tune.armyCap + diff.armyDelta + (lateClimax ? 2 : 0));
    const stock = sim.players[1];
    if (this.combatUnits(sim).length >= armyCap) return;
    if (sim.crewUsed(1) >= sim.crewMax(1)) return;
    const kiln = sim.kilnOf(1);
    if (kiln === 'plate') {
      if (stock.geode > 0 && canAfford(stock, UNIT_STATS.bastion)) {
        sim.train(1, 'bastion');
        return;
      }
      if (canAfford(stock, UNIT_STATS.rampart)) {
        sim.train(1, 'rampart');
      }
      return;
    }
    if (kiln === 'lance') {
      if (stock.prism > 0 && canAfford(stock, UNIT_STATS.prism)) {
        sim.train(1, 'prism');
        return;
      }
      if (canAfford(stock, UNIT_STATS.dart)) {
        sim.train(1, 'dart');
      }
      return;
    }
    if (stock.geode > 0 && canAfford(stock, UNIT_STATS.bastion)) {
      sim.train(1, 'bastion');
      return;
    }
    if (stock.prism > 0 && canAfford(stock, UNIT_STATS.prism)) {
      sim.train(1, 'prism');
      return;
    }
    const darts = this.alive(sim, 'dart').length;
    const ramparts = this.alive(sim, 'rampart').length;
    if (ramparts < darts * tune.rampartRatio && canAfford(stock, UNIT_STATS.rampart)) {
      sim.train(1, 'rampart');
      return;
    }
    if (this.temperament === 'siege' && ramparts < 2 && canAfford(stock, UNIT_STATS.rampart)) {
      sim.train(1, 'rampart');
      return;
    }
    if (canAfford(stock, UNIT_STATS.dart)) {
      sim.train(1, 'dart');
    }
  }

  private assault(sim: Simulation): void {
    const tune = TUNING[this.temperament];
    const diff = DIFFICULTY[this.difficulty];
    const lateClimax = diff.climaxEnabled && sim.time >= 330;
    const fighters = this.combatUnits(sim);
    if (this.marching && fighters.length < 2) {
      this.marching = false;
      // Regroup & heal wounded survivors inside the forward Waystation repair aura when available.
      const rally =
        sim.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'waystation' && b.buildLeft <= 0) ??
        sim.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'foundry');
      if (fighters.length && rally) {
        const st = BUILDING_STATS[rally.kind];
        sim.command(1, fighters.map((u) => u.id), {
          type: 'move',
          x: Math.max(2, rally.cx + st.w / 2 - 1.2),
          z: Math.max(2, rally.cz + st.h / 2 - 1.2),
          attackMove: false,
        });
      }
      return;
    }
    const waveNeed = Math.max(3, (lateClimax ? tune.waveMin - 1 : tune.waveMin) + (this.difficulty === 'casual' ? -1 : 0));
    const earlyMin = this.difficulty === 'casual' ? Math.max(2, tune.earlyWaveMin - 1) : tune.earlyWaveMin;
    const earlyAt = this.difficulty === 'casual' ? Math.min(115, tune.earlyWaveTime) : tune.earlyWaveTime;
    if (!this.marching && (fighters.length >= waveNeed || (sim.time > earlyAt && fighters.length >= earlyMin))) {
      this.marching = true;
      if (sim.time - this.lastPushAt >= 25 && fighters.length > 0) {
        this.lastPushAt = sim.time;
        this.waveCount += 1;
        let wx = 0;
        let wz = 0;
        for (const f of fighters) {
          wx += f.x;
          wz += f.z;
        }
        const cx = wx / fighters.length;
        const cz = wz / fighters.length;
        if (diff.usesOvercharge && fighters.length >= 4) {
          sim.castOvercharge(1, cx, cz);
        }
        sim.events.push({
          type: 'aiPush',
          x: cx,
          z: cz,
          temperament: this.temperament,
          wave: this.waveCount,
        });
      }
    }
    if (!this.marching) return;
    if (this.difficulty === 'commander' && fighters.length >= 3 && sim.focusTargetId(1) === null) {
      const lead = fighters[0];
      const priority = sim.units
        .filter((u) => u.alive && u.owner === 0 && u.kind !== 'courier' && sim.cellVisible(1, u.x, u.z))
        .sort((a, b) => {
          const prio = (k: UnitKind) => (k === 'prism' || k === 'warden' || k === 'bastion' ? -6 : 0);
          return Math.hypot(a.x - lead.x, a.z - lead.z) + prio(a.kind) - (Math.hypot(b.x - lead.x, b.z - lead.z) + prio(b.kind));
        })[0];
      if (priority && Math.hypot(priority.x - lead.x, priority.z - lead.z) < 11) {
        sim.setFocusTarget(1, priority.id);
        sim.command(1, fighters.map((u) => u.id), { type: 'attack', targetId: priority.id });
        return;
      }
    }
    const foundry = sim.buildings.find((b) => b.alive && b.owner === 0 && b.kind === 'foundry');
    if (!foundry) return;
    const stat = BUILDING_STATS.foundry;
    const cx = foundry.cx + stat.w / 2;
    const cz = foundry.cz + stat.h / 2;
    const idle = fighters.filter((u) => !u.order || (u.order.type === 'move' && !u.order.attackMove));
    // Fan units in a staggered arc around the target so they don't bottleneck on a single cell.
    for (const unit of idle) {
      const angle = ((unit.id * 137.5) % 360) * (Math.PI / 180);
      const radius = 2.2 + (unit.id % 3) * 0.6;
      const x = Math.max(1, Math.min(MAP_W - 2, cx + Math.cos(angle) * radius));
      const z = Math.max(1, Math.min(MAP_H - 2, cz + Math.sin(angle) * radius));
      sim.command(1, [unit.id], { type: 'move', x, z, attackMove: true });
    }
  }

  private repairDamaged(sim: Simulation): void {
    const hurt = sim.buildings.find((b) => b.alive && b.owner === 1 && b.buildLeft <= 0 && b.hp < BUILDING_STATS[b.kind].hp * 0.85);
    if (!hurt) return;
    const couriers = this.alive(sim, 'courier');
    if (couriers.some((u) => u.order?.type === 'repair' && u.order.targetId === hurt.id)) return;
    const fixer = couriers.find((u) => !u.carry && (!u.order || u.order.type === 'gather'));
    if (!fixer) return;
    const stat = BUILDING_STATS[hurt.kind];
    sim.command(1, [fixer.id], { type: 'repair', targetId: hurt.id, x: hurt.cx + stat.w / 2, z: hurt.cz + stat.h / 2 });
  }

  /** Standard/Commander AI withdraws critically wounded Tier-2/Hero units toward Waystation repair aura. */
  private preserveElites(sim: Simulation): void {
    const retreatHall =
      sim.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'waystation' && b.buildLeft <= 0) ??
      sim.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'foundry');
    if (!retreatHall) return;
    const st = BUILDING_STATS[retreatHall.kind];
    const rx = retreatHall.cx + st.w / 2;
    const rz = retreatHall.cz + st.h / 2;
    for (const unit of sim.units) {
      if (!unit.alive || unit.owner !== 1) continue;
      if (unit.kind !== 'prism' && unit.kind !== 'bastion' && unit.kind !== 'warden') continue;
      if (unit.hp >= unit.hpMax * 0.35) continue;
      if (Math.hypot(unit.x - rx, unit.z - rz) <= 4.5) continue;
      if (unit.order?.type === 'move' && !unit.order.attackMove) continue;
      sim.command(1, [unit.id], { type: 'move', x: rx, z: rz, attackMove: false });
    }
  }

  private defend(sim: Simulation): void {
    const foundry = sim.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'foundry');
    if (!foundry) return;
    const cx = foundry.cx + 1.5;
    const cz = foundry.cz + 1.5;
    let threat: { id: number; d: number } | null = null;
    for (const unit of sim.units) {
      if (!unit.alive || unit.owner !== 0) continue;
      const d = Math.hypot(unit.x - cx, unit.z - cz);
      if (d < 10 && (!threat || d < threat.d)) threat = { id: unit.id, d };
    }
    if (!threat) return;
    const guards = this.combatUnits(sim)
      .filter((u) => Math.hypot(u.x - cx, u.z - cz) < 20 && (!u.order || u.order.type === 'move'))
      .map((u) => u.id);
    if (guards.length) sim.command(1, guards, { type: 'attack', targetId: threat.id });
  }

  private alive(sim: Simulation, kind: UnitKind): Unit[] {
    return sim.units.filter((u) => u.alive && u.owner === 1 && u.kind === kind);
  }

  private combatUnits(sim: Simulation): Unit[] {
    return sim.units.filter((u) => u.alive && u.owner === 1 && u.kind !== 'courier');
  }

  private canAffordBuilding(sim: Simulation, kind: 'armory' | 'waystation'): boolean {
    return canAfford(sim.players[1], BUILDING_STATS[kind]);
  }

  private gatheringKind(sim: Simulation, unit: Unit): CoreResourceKind | null {
    if (unit.order?.type !== 'gather') return null;
    const kind = sim.nodeById(unit.order.nodeId)?.kind;
    return kind && !isRelicKind(kind) ? kind : null;
  }

  private nearestNode(sim: Simulation, kind: CoreResourceKind) {
    const anchor = sim.buildings.find((b) => b.owner === 1 && b.kind === 'foundry');
    const ax = anchor ? anchor.cx : 30;
    const az = anchor ? anchor.cz : 30;
    let best: Simulation['nodes'][number] | null = null;
    let bestD = Infinity;
    for (const node of sim.nodes) {
      if (node.kind !== kind || node.amount <= 0) continue;
      const d = (node.cx - ax) * (node.cx - ax) + (node.cz - az) * (node.cz - az);
      if (d < bestD) {
        bestD = d;
        best = node;
      }
    }
    return best;
  }
}
