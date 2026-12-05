import { BUILDING_STATS, isRelicKind, MAP_H, MAP_W, UNIT_STATS, type CoreResourceKind, type UnitKind } from './defs.ts';
import { canAfford, type Simulation, type Unit } from './sim.ts';

export type SkirmishPace = 'brisk' | 'measured' | 'patient';

/** How soon Umbra commits a squad. The rules do not change, only the patience. */
export function assaultPlan(pace: SkirmishPace): { need: number; late: number; lateCount: number; think: number } {
  if (pace === 'brisk') return { need: 4, late: 90, lateCount: 3, think: 0.7 };
  if (pace === 'patient') return { need: 8, late: 240, lateCount: 5, think: 1.45 };
  return { need: 6, late: 150, lateCount: 4, think: 1 };
}

/** Skirmish opponent for Umbra Compact. Gathers, raises Armories, regroups, and marches. */
export class Opponent {
  pace: SkirmishPace = 'measured';
  private thinkIn = 0.8;
  private thinkCount = 0;
  private marching = false;

  update(sim: Simulation, dt: number): void {
    if (sim.winner !== null) return;
    this.thinkIn -= dt;
    if (this.thinkIn > 0) return;
    const plan = assaultPlan(this.pace);
    // A little deterministic jitter avoids lock-step resonance with fixed sim steps.
    this.thinkIn = plan.think + (this.thinkCount++ % 5) * 0.1;
    this.defend(sim);
    this.economy(sim);
    this.army(sim);
    this.assault(sim);
  }

  private economy(sim: Simulation): void {
    const couriers = this.alive(sim, 'courier');
    if (couriers.length < 7) sim.train(1, 'courier');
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
        couriers.length >= 7 &&
        this.combatUnits(sim).length < 8;
      if (wantFirst || wantSecond) {
        const spot = sim.findBuildSite(1, 'armory', foundry.cx - 5, foundry.cz - (wantSecond ? 5 : 1));
        if (spot) sim.place(1, 'armory', spot.x, spot.z);
      }
    }
    const armoryUp = sim.hasStructure(1, 'armory', false);
    if (armoryUp && !sim.hasStructure(1, 'waystation', true) && this.canAffordBuilding(sim, 'waystation') && couriers.length >= 6) {
      const spot = sim.findBuildSite(1, 'waystation', 24, 24);
      if (spot) {
        const id = sim.place(1, 'waystation', spot.x, spot.z).id;
        if (id !== undefined) {
          const spare = couriers.filter((u) => !u.carry).slice(0, 2).map((u) => u.id);
          sim.command(1, spare, { type: 'assist', buildingId: id, x: spot.x, z: spot.z });
        }
      }
    }
    this.sendToMiddle(sim, couriers);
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
    if (sim.players[1].cinder > 70) return;
    const onCinder = couriers.filter((u) => this.gatheringKind(sim, u) === 'cinder').length;
    if (onCinder >= 1) return;
    const cinder = this.nearestNode(sim, 'cinder');
    if (!cinder) return;
    const donor = couriers.find((u) => !u.carry && this.gatheringKind(sim, u) === 'shard');
    if (!donor) return;
    sim.command(1, [donor.id], { type: 'gather', nodeId: cinder.id, x: cinder.cx + 1, z: cinder.cz + 1 });
  }

  private claimRelic(sim: Simulation, couriers: Unit[]): void {
    if (couriers.length < 5) return;
    const relic = sim.nodes.find((n) => n.amount > 0 && isRelicKind(n.kind));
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
    const stock = sim.players[1];
    if (this.combatUnits(sim).length >= 8) return;
    if (sim.crewUsed(1) >= sim.crewMax(1)) return;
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
    if (ramparts * 2 < darts && canAfford(stock, UNIT_STATS.rampart)) {
      sim.train(1, 'rampart');
      return;
    }
    if (canAfford(stock, UNIT_STATS.dart)) {
      sim.train(1, 'dart');
    }
  }

  private assault(sim: Simulation): void {
    const fighters = this.combatUnits(sim);
    if (this.marching && fighters.length < 2) {
      this.marching = false;
      const aiFoundry = sim.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'foundry');
      if (fighters.length && aiFoundry) {
        sim.command(1, fighters.map((u) => u.id), {
          type: 'move',
          x: Math.max(2, aiFoundry.cx - 2),
          z: Math.max(2, aiFoundry.cz - 2),
          attackMove: false,
        });
      }
      return;
    }
    const plan = assaultPlan(this.pace);
    if (!this.marching && (fighters.length >= plan.need || (sim.time > plan.late && fighters.length >= plan.lateCount))) this.marching = true;
    if (!this.marching) return;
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
