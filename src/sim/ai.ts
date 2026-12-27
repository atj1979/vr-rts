import { BUILDING_STATS, isRelicKind, MAX_BUILDINGS_PER_PLAYER, MAX_UNITS_PER_PLAYER, UNIT_STATS, type CoreResourceKind, type UnitKind } from './defs.ts';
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

/**
 * Strict UI-equivalent Actions-Per-Minute caps by difficulty.
 * Every AI simulation call (train, place, chooseKiln, command, castOvercharge) consumes 1 action token.
 */
export const AI_DIFFICULTY_APM: Record<AiDifficulty, number> = {
  casual: 2,
  standard: 4.5,
  commander: 7.5,
};

interface DifficultyTuning {
  courierDelta: number;
  armyDelta: number;
  climaxEnabled: boolean;
  buildsSpire: boolean;
  usesOvercharge: boolean;
}

const DIFFICULTY: Record<AiDifficulty, DifficultyTuning> = {
  casual: { courierDelta: -1, armyDelta: -2, climaxEnabled: false, buildsSpire: false, usesOvercharge: false },
  standard: { courierDelta: 0, armyDelta: 0, climaxEnabled: true, buildsSpire: true, usesOvercharge: false },
  commander: { courierDelta: 1, armyDelta: 2, climaxEnabled: true, buildsSpire: true, usesOvercharge: true },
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

/**
 * Skirmish opponent for Umbra Compact.
 * Strictly limited to single UI-equivalent actions per token under the difficulty's APM cap.
 */
export class Opponent {
  /** Starts with 1 ready action and is capped at 1.0 so the AI can never hoard tokens for bursts. */
  private actionTokens = 1;
  private marching = false;
  private waveCount = 0;
  private lastPushAt = -60;
  /** Total UI-equivalent actions executed by this opponent. */
  actionsTaken = 0;
  temperament: AiTemperament;
  difficulty: AiDifficulty;

  constructor(temperament: AiTemperament = 'balanced', difficulty: AiDifficulty = 'casual') {
    this.temperament = temperament;
    this.difficulty = difficulty;
  }

  get apmLimit(): number {
    return AI_DIFFICULTY_APM[this.difficulty];
  }

  setTemperament(next: AiTemperament): void {
    this.temperament = next;
  }

  setDifficulty(next: AiDifficulty): void {
    this.difficulty = next;
  }

  update(sim: Simulation, dt: number): void {
    if (sim.winner !== null || sim.sandbox) return;
    this.actionTokens = Math.min(1, this.actionTokens + (this.apmLimit / 60) * dt);
    if (this.actionTokens < 1) return;
    if (this.takeOneAction(sim)) {
      this.actionTokens -= 1;
      this.actionsTaken += 1;
    }
  }

  /**
   * Executes at most ONE UI-equivalent action along a strict priority chain.
   * Returns true only if a valid simulation action actually succeeded.
   */
  private takeOneAction(sim: Simulation): boolean {
    if (this.tryDefend(sim)) return true;
    if (this.tryChooseKiln(sim)) return true;
    if (this.tryBuildFirstArmory(sim)) return true;
    if (this.tryAssault(sim)) return true;
    if (this.difficulty !== 'casual' && this.tryPreserveElites(sim)) return true;
    if (this.tryFeatureEarly(sim)) return true;
    if (
      this.difficulty !== 'casual' &&
      (this.combatUnits(sim).length >= 2 || this.marching) &&
      this.tryClaimRelic(sim, this.alive(sim, 'courier'))
    ) {
      return true;
    }
    if (this.tryTrainArmy(sim)) return true;
    if (this.tryEconomyAndSupport(sim)) return true;
    return false;
  }

  private tryDefend(sim: Simulation): boolean {
    const foundry = sim.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'foundry');
    if (!foundry) return false;
    const cx = foundry.cx + 1.5;
    const cz = foundry.cz + 1.5;
    let threat: { id: number; d: number } | null = null;
    for (const unit of sim.units) {
      if (!unit.alive || unit.owner !== 0) continue;
      const d = Math.hypot(unit.x - cx, unit.z - cz);
      if (d < 10 && (!threat || d < threat.d)) threat = { id: unit.id, d };
    }
    if (!threat) return false;
    const guards = this.combatUnits(sim)
      .filter((u) => Math.hypot(u.x - cx, u.z - cz) < 20 && (!u.order || u.order.type === 'move'))
      .map((u) => u.id);
    if (!guards.length) return false;
    sim.command(1, guards, { type: 'attack', targetId: threat.id });
    return true;
  }

  private tryChooseKiln(sim: Simulation): boolean {
    if (!sim.hasStructure(1, 'armory', false) || sim.kilnOf(1)) return false;
    const fire =
      this.temperament === 'scout'
        ? 'lance'
        : this.temperament === 'siege'
          ? 'plate'
          : (sim.map.sites.nodes.length + this.waveCount) % 2 === 0
            ? 'lance'
            : 'plate';
    return sim.chooseKiln(1, fire).ok;
  }

  private tryBuildFirstArmory(sim: Simulation): boolean {
    const foundry = sim.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'foundry');
    if (!foundry || !this.canAffordBuilding(sim, 'armory')) return false;
    const hasArmory = sim.buildings.some((b) => b.alive && b.owner === 1 && b.kind === 'armory');
    if (hasArmory) return false;
    const spot = sim.findBuildSite(1, 'armory', foundry.cx - 5, foundry.cz - 1);
    if (!spot) return false;
    const helper = this.alive(sim, 'courier').find((u) => !u.carry && (!u.order || u.order.type === 'gather'));
    return sim.place(1, 'armory', spot.x, spot.z, helper ? [helper.id] : []).ok;
  }

  private tryAssault(sim: Simulation): boolean {
    const tune = TUNING[this.temperament];
    const diff = DIFFICULTY[this.difficulty];
    const lateClimax = diff.climaxEnabled && sim.time >= 330;
    const fighters = this.combatUnits(sim);
    const enemyFoundry = sim.buildings.find((b) => b.alive && b.owner === 0 && b.kind === 'foundry');

    if (this.marching && fighters.length < 2) {
      this.marching = false;
      const rally =
        sim.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'waystation' && b.buildLeft <= 0) ??
        sim.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'foundry');
      if (fighters.length > 0 && rally) {
        const st = BUILDING_STATS[rally.kind];
        sim.command(
          1,
          fighters.map((u) => u.id),
          {
            type: 'move',
            x: Math.max(2, rally.cx + st.w / 2 - 1.2),
            z: Math.max(2, rally.cz + st.h / 2 - 1.2),
            attackMove: false,
          },
        );
        return true;
      }
      return false;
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
        sim.events.push({
          type: 'aiPush',
          x: wx / fighters.length,
          z: wz / fighters.length,
          temperament: this.temperament,
          wave: this.waveCount,
        });
      }
      if (!enemyFoundry || fighters.length === 0) return false;
      const stat = BUILDING_STATS.foundry;
      sim.command(
        1,
        fighters.map((u) => u.id),
        {
          type: 'move',
          x: Math.max(1, Math.min(sim.map.w - 2, enemyFoundry.cx + stat.w / 2)),
          z: Math.max(1, Math.min(sim.map.h - 2, enemyFoundry.cz + stat.h / 2)),
          attackMove: true,
        },
      );
      return true;
    }

    if (!this.marching) return false;

    // Commander Overcharge (separate 1 UI action)
    if (diff.usesOvercharge && fighters.length >= 4 && sim.overchargeCooldown[1] <= 0 && sim.players[1].cinder >= 45) {
      let wx = 0;
      let wz = 0;
      for (const f of fighters) {
        wx += f.x;
        wz += f.z;
      }
      const cx = wx / fighters.length;
      const cz = wz / fighters.length;
      const enemyNear =
        sim.units.some((u) => u.alive && u.owner === 0 && fighters.some((f) => Math.hypot(u.x - f.x, u.z - f.z) < 14)) ||
        sim.buildings.some((b) => {
          if (!b.alive || b.owner !== 0) return false;
          const st = BUILDING_STATS[b.kind];
          return fighters.some((f) => Math.hypot(b.cx + st.w / 2 - f.x, b.cz + st.h / 2 - f.z) < 14);
        });
      if (enemyNear && sim.castOvercharge(1, cx, cz).ok) return true;
    }

    // Commander Focus Fire (separate 1 UI action; sim.command with >=2 fighters sets focusTargetId automatically)
    if (this.difficulty === 'commander' && fighters.length >= 3 && sim.focusTargetId(1) === null) {
      const lead = fighters[0];
      const priority = sim.units
        .filter((u) => u.alive && u.owner === 0 && u.kind !== 'courier' && sim.cellVisible(1, u.x, u.z))
        .sort((a, b) => {
          const prio = (k: UnitKind) => (k === 'prism' || k === 'warden' || k === 'bastion' ? -6 : 0);
          return (
            Math.hypot(a.x - lead.x, a.z - lead.z) + prio(a.kind) - (Math.hypot(b.x - lead.x, b.z - lead.z) + prio(b.kind))
          );
        })[0];
      if (priority && Math.hypot(priority.x - lead.x, priority.z - lead.z) < 11) {
        sim.command(
          1,
          fighters.map((u) => u.id),
          { type: 'attack', targetId: priority.id },
        );
        return true;
      }
    }

    if (!enemyFoundry) return false;
    const idle = fighters.filter((u) => !u.order || (u.order.type === 'move' && !u.order.attackMove));
    if (idle.length === 0) return false;
    const stat = BUILDING_STATS.foundry;
    sim.command(
      1,
      idle.map((u) => u.id),
      {
        type: 'move',
        x: Math.max(1, Math.min(sim.map.w - 2, enemyFoundry.cx + stat.w / 2)),
        z: Math.max(1, Math.min(sim.map.h - 2, enemyFoundry.cz + stat.h / 2)),
        attackMove: true,
      },
    );
    return true;
  }

  /** Standard/Commander AI withdraws critically wounded Tier-2/Hero units in a single group command. */
  private tryPreserveElites(sim: Simulation): boolean {
    const retreatHall =
      sim.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'waystation' && b.buildLeft <= 0) ??
      sim.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'foundry');
    if (!retreatHall) return false;
    const st = BUILDING_STATS[retreatHall.kind];
    const rx = retreatHall.cx + st.w / 2;
    const rz = retreatHall.cz + st.h / 2;
    const woundedIds: number[] = [];
    for (const unit of sim.units) {
      if (!unit.alive || unit.owner !== 1) continue;
      if (unit.kind !== 'prism' && unit.kind !== 'bastion' && unit.kind !== 'warden') continue;
      if (unit.hp >= unit.hpMax * 0.35) continue;
      if (Math.hypot(unit.x - rx, unit.z - rz) <= 4.5) continue;
      if (unit.order?.type === 'move' && !unit.order.attackMove) continue;
      woundedIds.push(unit.id);
    }
    if (!woundedIds.length) return false;
    sim.command(1, woundedIds, { type: 'move', x: rx, z: rz, attackMove: false });
    return true;
  }

  private tryFeatureEarly(sim: Simulation): boolean {
    const hasArmory = sim.buildings.some((b) => b.alive && b.owner === 1 && b.kind === 'armory');
    const armoryReady = sim.hasStructure(1, 'armory', false);
    if (!hasArmory) return false;
    if (armoryReady && !this.marching && this.combatUnits(sim).length < 2) return false;
    const couriers = this.alive(sim, 'courier');
    if (couriers.length < 4) return false;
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
          return true;
        }
      }
    }

    // Harvest nearby Luminous Blooms for free Fluxwell/Sunstone bursts.
    const bloom = sim.features.find((f) => f.active && f.kind === 'bloom' && Math.hypot(f.cx - ax, f.cz - az) < 16);
    if (bloom) {
      const already = couriers.some((u) => u.order?.type === 'harvestFeature' && u.order.featureId === bloom.id);
      if (!already) {
        const donor = couriers.find((u) => !u.carry && (!u.order || u.order.type === 'gather'));
        if (donor) {
          sim.command(1, [donor.id], { type: 'feature', featureId: bloom.id, mode: 'harvest' });
          return true;
        }
      }
    }
    return false;
  }

  private tryTrainArmy(sim: Simulation): boolean {
    if (!sim.hasStructure(1, 'armory', false)) return false;
    const tune = TUNING[this.temperament];
    const diff = DIFFICULTY[this.difficulty];
    const lateClimax = diff.climaxEnabled && sim.time >= 330; // 5:30+ climax push for an ~8-minute VR match arc
    const armyCap = Math.max(4, tune.armyCap + diff.armyDelta + (lateClimax ? 2 : 0));
    const stock = sim.players[1];
    if (this.combatUnits(sim).length >= armyCap) return false;
    if (sim.unitUsed(1) >= MAX_UNITS_PER_PLAYER) return false;
    if (sim.crewUsed(1) >= sim.crewMax(1)) return false;
    const drones = this.alive(sim, 'skydrone').length;
    if (
      drones < 2 &&
      this.combatUnits(sim).length >= 2 &&
      sim.hasStructure(1, 'waystation', false) &&
      canAfford(stock, UNIT_STATS.skydrone) &&
      sim.train(1, 'skydrone').ok
    ) {
      return true;
    }
    const kiln = sim.kilnOf(1);
    if (kiln === 'plate') {
      if (stock.geode > 0 && canAfford(stock, UNIT_STATS.bastion) && sim.train(1, 'bastion').ok) return true;
      if (canAfford(stock, UNIT_STATS.rampart) && sim.train(1, 'rampart').ok) return true;
      return false;
    }
    if (kiln === 'lance') {
      if (stock.prism > 0 && canAfford(stock, UNIT_STATS.prism) && sim.train(1, 'prism').ok) return true;
      if (canAfford(stock, UNIT_STATS.dart) && sim.train(1, 'dart').ok) return true;
      return false;
    }
    if (stock.geode > 0 && canAfford(stock, UNIT_STATS.bastion) && sim.train(1, 'bastion').ok) return true;
    if (stock.prism > 0 && canAfford(stock, UNIT_STATS.prism) && sim.train(1, 'prism').ok) return true;
    const darts = this.alive(sim, 'dart').length;
    const ramparts = this.alive(sim, 'rampart').length;
    if (ramparts < darts * tune.rampartRatio && canAfford(stock, UNIT_STATS.rampart) && sim.train(1, 'rampart').ok) {
      return true;
    }
    if (this.temperament === 'siege' && ramparts < 2 && canAfford(stock, UNIT_STATS.rampart) && sim.train(1, 'rampart').ok) {
      return true;
    }
    if (canAfford(stock, UNIT_STATS.dart) && sim.train(1, 'dart').ok) return true;
    return false;
  }

  private tryEconomyAndSupport(sim: Simulation): boolean {
    const couriers = this.alive(sim, 'courier');
    if (this.tryBalanceFlux(sim, couriers)) return true;
    if (this.tryBalanceCinder(sim, couriers)) return true;
    if (this.tryTrainCourier(sim, couriers)) return true;
    if (this.tryClaimRelic(sim, couriers)) return true;
    if (this.difficulty !== 'casual' && this.tryRepairDamaged(sim, couriers)) return true;
    if (this.trySecondaryBuildings(sim, couriers)) return true;
    if (this.tryObeliskOrBeetle(sim)) return true;
    if (this.trySendToMiddle(sim, couriers)) return true;
    return false;
  }

  private tryBalanceFlux(sim: Simulation, couriers: Unit[]): boolean {
    if (sim.players[1].flux > 80) return false;
    const onFlux = couriers.filter((u) => this.gatheringKind(sim, u) === 'flux').length;
    if (onFlux >= 2) return false;
    const flux = this.nearestNode(sim, 'flux');
    if (!flux) return false;
    const donor = couriers.find((u) => !u.carry && this.gatheringKind(sim, u) === 'shard');
    if (!donor) return false;
    sim.command(1, [donor.id], { type: 'gather', nodeId: flux.id, x: flux.cx + 1, z: flux.cz + 1 });
    return true;
  }

  private tryBalanceCinder(sim: Simulation, couriers: Unit[]): boolean {
    const plate = sim.kilnOf(1) === 'plate' || this.temperament === 'siege';
    if (sim.players[1].cinder > (plate ? 130 : 70)) return false;
    const onCinder = couriers.filter((u) => this.gatheringKind(sim, u) === 'cinder').length;
    if (onCinder >= (plate ? 2 : 1)) return false;
    const cinder = this.nearestNode(sim, 'cinder');
    if (!cinder) return false;
    const donor = couriers.find((u) => !u.carry && this.gatheringKind(sim, u) === 'shard');
    if (!donor) return false;
    sim.command(1, [donor.id], { type: 'gather', nodeId: cinder.id, x: cinder.cx + 1, z: cinder.cz + 1 });
    return true;
  }

  private tryTrainCourier(sim: Simulation, couriers: Unit[]): boolean {
    const tune = TUNING[this.temperament];
    const diff = DIFFICULTY[this.difficulty];
    const courierCap = Math.max(4, tune.courierCap + diff.courierDelta);
    if (couriers.length >= courierCap) return false;
    return sim.train(1, 'courier').ok;
  }

  private tryClaimRelic(sim: Simulation, couriers: Unit[]): boolean {
    if (couriers.length < 4) return false;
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
    if (!relic) return false;
    const claimed = couriers.some((u) => u.order?.type === 'gather' && u.order.nodeId === relic.id);
    if (claimed) return false;
    const donor = couriers.find((u) => !u.carry && u.order?.type === 'gather');
    if (!donor) return false;
    sim.command(1, [donor.id], { type: 'gather', nodeId: relic.id, x: relic.cx + 1, z: relic.cz + 1 });
    return true;
  }

  private tryRepairDamaged(sim: Simulation, couriers: Unit[]): boolean {
    const hurt = sim.buildings.find((b) => b.alive && b.owner === 1 && b.buildLeft <= 0 && b.hp < BUILDING_STATS[b.kind].hp * 0.85);
    if (!hurt) return false;
    if (couriers.some((u) => u.order?.type === 'repair' && u.order.targetId === hurt.id)) return false;
    const fixer = couriers.find((u) => !u.carry && (!u.order || u.order.type === 'gather'));
    if (!fixer) return false;
    const stat = BUILDING_STATS[hurt.kind];
    sim.command(1, [fixer.id], { type: 'repair', targetId: hurt.id, x: hurt.cx + stat.w / 2, z: hurt.cz + stat.h / 2 });
    return true;
  }

  private trySecondaryBuildings(sim: Simulation, couriers: Unit[]): boolean {
    if (sim.buildingCount(1) >= MAX_BUILDINGS_PER_PLAYER) return false;
    const tune = TUNING[this.temperament];
    const diff = DIFFICULTY[this.difficulty];
    const courierCap = Math.max(4, tune.courierCap + diff.courierDelta);
    const armyCap = Math.max(4, tune.armyCap + diff.armyDelta);
    const armoryUp = sim.hasStructure(1, 'armory', false);
    const foundry = sim.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'foundry');

    if (armoryUp && !sim.hasStructure(1, 'waystation', true) && this.canAffordBuilding(sim, 'waystation') && couriers.length >= 5) {
      const wx = foundry ? Math.max(4, foundry.cx - 9) : Math.round(sim.map.w * 0.6);
      const wz = foundry ? Math.max(4, foundry.cz - 9) : Math.round(sim.map.h * 0.6);
      const spot = sim.findBuildSite(1, 'waystation', wx, wz);
      if (spot) {
        const spare = couriers.filter((u) => !u.carry).slice(0, 2).map((u) => u.id);
        if (sim.place(1, 'waystation', spot.x, spot.z, spare).ok) return true;
      }
    }

    if (
      foundry &&
      armoryUp &&
      (diff.buildsSpire || this.temperament === 'siege') &&
      !sim.hasStructure(1, 'spire', true) &&
      canAfford(sim.players[1], BUILDING_STATS.spire)
    ) {
      const spot = sim.findBuildSite(1, 'spire', foundry.cx - 4, foundry.cz - 4);
      if (spot) {
        const helper = couriers.find((u) => !u.carry && (!u.order || u.order.type === 'gather'));
        if (sim.place(1, 'spire', spot.x, spot.z, helper ? [helper.id] : []).ok) return true;
      }
    }

    const armories = sim.buildings.filter((b) => b.alive && b.owner === 1 && b.kind === 'armory');
    if (
      foundry &&
      armories.length === 1 &&
      armories[0].buildLeft <= 0 &&
      armories[0].queue.length >= 2 &&
      couriers.length >= courierCap &&
      this.combatUnits(sim).length < armyCap &&
      this.canAffordBuilding(sim, 'armory')
    ) {
      const spot = sim.findBuildSite(1, 'armory', foundry.cx - 5, foundry.cz - 5);
      if (spot) {
        const helper = couriers.find((u) => !u.carry && (!u.order || u.order.type === 'gather'));
        if (sim.place(1, 'armory', spot.x, spot.z, helper ? [helper.id] : []).ok) return true;
      }
    }
    return false;
  }

  private tryObeliskOrBeetle(sim: Simulation): boolean {
    const foundry = sim.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'foundry');
    const ax = foundry ? foundry.cx + 1.5 : 30;
    const az = foundry ? foundry.cz + 1.5 : 30;

    // Contest the central Sun Obelisk in mid-game when staging squads are free.
    if (!this.marching && sim.time >= 80 && sim.obelisk.owner !== 1) {
      const freeSquad = this.combatUnits(sim).filter((u) => !u.order).slice(0, 3);
      if (freeSquad.length >= 2) {
        sim.command(
          1,
          freeSquad.map((u) => u.id),
          { type: 'move', x: sim.obelisk.x, z: sim.obelisk.z, attackMove: true },
        );
        return true;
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
          return true;
        }
      }
    }
    return false;
  }

  private trySendToMiddle(sim: Simulation, couriers: Unit[]): boolean {
    if (couriers.length < 6) return false;
    const middle = sim.nodes
      .filter((n) => n.amount > 0 && n.cx > 14 && n.cx < 28 && n.cz > 14 && n.cz < 28)
      .sort((a, b) => b.amount - a.amount)[0];
    if (!middle) return false;
    const already = couriers.some((u) => u.order?.type === 'gather' && u.order.nodeId === middle.id);
    if (already) return false;
    const donor = couriers.find((u) => !u.carry && u.order?.type === 'gather');
    if (!donor) return false;
    sim.command(1, [donor.id], { type: 'gather', nodeId: middle.id, x: middle.cx + 1, z: middle.cz + 1 });
    return true;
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
