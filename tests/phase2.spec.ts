import { Simulation } from '../src/sim/sim.ts';
import { DROP_DELAY, dropSquadFor, simplifyArc, tossArc } from '../src/sim/phase2.ts';

let failed = 0;

function check(cond: boolean, message: string): void {
  if (!cond) {
    failed++;
    console.error('FAIL', message);
  }
}

function readyArmory(sim: Simulation, fire: 'lance' | 'plate' | null): void {
  sim.players[0].shard = 2000;
  sim.players[0].flux = 2000;
  sim.players[0].cinder = 2000;
  const spot = sim.findBuildSite(0, 'armory', 8, 10);
  if (!spot) throw new Error('no armory site');
  const placed = sim.place(0, 'armory', spot.x, spot.z);
  const hall = sim.buildingById(placed.id ?? -1);
  if (!hall) throw new Error('armory missing');
  hall.buildLeft = 0;
  if (fire) sim.chooseKiln(0, fire);
}

{
  const sim = new Simulation(1979);
  check(sim.dropBlock(0) === 'Needs a finished Armory.', 'drop pods wait for a finished Armory');
  readyArmory(sim, null);
  check(sim.dropBlock(0) === 'Choose a doctrine first.', 'drop pods wait for a doctrine');
}

{
  const sim = new Simulation(1979);
  readyArmory(sim, 'lance');
  const before = sim.units.filter((u) => u.alive && u.owner === 0).length;
  const cast = sim.castDropPod(0, 14, 16);
  check(cast.ok, 'breach drop beacon plants');
  check(sim.pendingDrops.length === 1, 'drop stays inbound until the streak lands');
  check(sim.events.some((event) => event.type === 'dropBeacon'), 'beacon plant raises a dropBeacon event');
  let impact = false;
  for (let t = 0; t < DROP_DELAY + 0.1; t += 0.05) {
    sim.update(0.05);
    if (sim.events.some((event) => event.type === 'dropImpact' && event.count === 3)) impact = true;
  }
  const after = sim.units.filter((u) => u.alive && u.owner === 0);
  check(after.length === before + dropSquadFor('lance').count, 'breach drop delivers three Rifle Troopers');
  check(after.filter((u) => u.kind === 'dart').length >= 3, 'the landed squad is Rifle Troopers');
  check(impact, 'impact reports the delivered squad');
  const cooling = sim.castDropPod(0, 15, 16);
  check(!cooling.ok && (cooling.reason ?? '').includes('cooling'), 'drop pods respect the cooldown');
}

{
  const sim = new Simulation(1979);
  readyArmory(sim, 'plate');
  const before = sim.units.filter((u) => u.alive && u.owner === 0 && u.kind === 'rampart').length;
  check(sim.castDropPod(0, 12, 14).ok, 'bulwark drop beacon plants');
  for (let t = 0; t < DROP_DELAY + 0.1; t += 0.05) sim.update(0.05);
  const after = sim.units.filter((u) => u.alive && u.owner === 0 && u.kind === 'rampart').length;
  check(after === before + 2, 'bulwark drop delivers two Bulwarks');
}

{
  const sim = new Simulation(1979);
  readyArmory(sim, 'lance');
  sim.players[0].shard = 0;
  const broke = sim.castDropPod(0, 12, 12);
  check(!broke.ok && (broke.reason ?? '').includes('Crystal'), 'drop pods spend Crystal');
}

{
  const sim = new Simulation(1979);
  const squad = sim.units.filter((u) => u.alive && u.owner === 0).map((u) => u.id);
  const drawn = simplifyArc([
    { x: 8, z: 8 },
    { x: 8.1, z: 8.1 },
    { x: 11, z: 9 },
    { x: 14, z: 12 },
    { x: 16, z: 15 },
  ]);
  check(drawn.length >= 3, 'arc simplify keeps a readable curve');
  const sent = sim.commandArc(0, squad, drawn);
  check(sent.ok, 'drawn arc issues');
  const unit = sim.unitById(squad[0]!)!;
  check(unit.order?.type === 'move', 'arc starts as a move along the first waypoint');
  check((unit.arcWaypoints?.length ?? 0) >= 1, 'later arc points stay queued on the unit');
  const first = unit.order && unit.order.type === 'move' ? { x: unit.order.x, z: unit.order.z } : null;
  for (let i = 0; i < 80; i++) sim.update(0.05);
  const later = sim.unitById(squad[0]!)!;
  const advanced =
    (later.arcWaypoints?.length ?? 0) < (unit.arcWaypoints?.length ?? 0) ||
    (later.order?.type === 'move' && first !== null && (later.order.x !== first.x || later.order.z !== first.z)) ||
    Math.hypot(later.x - drawn[0]!.x, later.z - drawn[0]!.z) > 0.8;
  check(advanced, 'the squad walks the drawn arc');
}

{
  const arc = tossArc({ x: 4, z: 4 }, { x: 12, z: 10 });
  check(arc.length > 8, 'toss preview has a parabola');
  check(arc[Math.floor(arc.length / 2)]!.y > arc[0]!.y + 0.8, 'toss preview lifts off the mesa');
}

{
  const sim = new Simulation(1979);
  readyArmory(sim, 'lance');
  check(sim.chooseKiln(0, 'plate').ok === false, 'the doctrine lever still uses the permanent lock');
}

if (failed) {
  console.error(`${failed} phase 2 checks failed`);
  process.exit(1);
}
console.log('phase 2 sim checks passed');
