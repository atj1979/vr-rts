import { DECK_CYCLE, deckPointsFor, TETHER_COST, tetherAnchorHit, tunnelPointAt } from '../src/sim/phase3.ts';
import { LEAN_DETENTS, LEAN_UNDER } from '../src/input/lean.ts';
import { Simulation } from '../src/sim/sim.ts';

let failed = 0;

function check(cond: boolean, message: string): void {
  if (!cond) {
    failed++;
    console.error('FAIL', message);
  }
}

const sim = new Simulation(1979, 'shattered-mesa');
check(sim.tethers.length === 2, `map spawns 2 symmetric tether bridges (got ${sim.tethers.length})`);
const b0 = sim.tethers[0]!;
const b1 = sim.tethers[1]!;
check(b0.cells.length >= 2 && b1.cells.length >= 2, 'each tether bridge spans multiple interior cells');
check(!b0.linked && !b1.linked, 'tether bridges start unlinked');

// Unlinked interior cell must block walkability
const midCell = b0.cells[Math.floor(b0.cells.length / 2)]!;
check(!sim.isWalkable(midCell.cx, midCell.cz), 'unlinked tether interior cell blocks movement');

// Anchor hit helper finds unlinked anchor cleanly
const hit = tetherAnchorHit(sim.tethers, b0.ax + 0.3, b0.az - 0.2, 2.0);
check(hit?.bridge.id === b0.id && hit.end === 'a', 'tetherAnchorHit identifies nearest anchor');

// Insufficient resources blocks linking
const savedShard = sim.players[0].shard;
sim.players[0].shard = 10;
const denied = sim.linkTether(0, b0.id);
check(!denied.ok && !!denied.reason?.includes('Crystal'), 'linkTether rejects when short on Crystal');
sim.players[0].shard = savedShard;

// Linking deducts exact cost, emits event, and opens walkability
const shardBefore = sim.players[0].shard;
const fluxBefore = sim.players[0].flux;
const linked = sim.linkTether(0, b0.id);
check(linked.ok && b0.linked && b0.owner === 0, 'linkTether opens bridge for owner 0');
check(sim.players[0].shard === shardBefore - TETHER_COST.shard, 'linkTether deducts Crystal cost');
check(sim.players[0].flux === fluxBefore - TETHER_COST.flux, 'linkTether deducts Fuel cost');
check(sim.isWalkable(midCell.cx, midCell.cz), 'linked tether interior cell becomes walkable');
check(sim.events.some((ev) => ev.type === 'tetherLinked' && ev.bridgeId === b0.id), 'tetherLinked event emitted');
check(!sim.linkTether(0, b0.id).ok, 're-linking an already linked bridge is rejected');

// Brood subterranean tunnel progresses and breaches into Varn raiders
const aiBefore = sim.units.filter((u) => u.alive && u.owner === 1 && u.kind !== 'courier').length;
const tunnel = sim.spawnBroodTunnel(14, 16, 4);
check(sim.events.some((ev) => ev.type === 'tunnelWarning' && ev.tunnelId === tunnel.id), 'spawnBroodTunnel emits tunnelWarning');
const midPos = tunnelPointAt({ ...tunnel, progress: 0.5 });
check(Number.isFinite(midPos.x) && Number.isFinite(midPos.z), 'tunnelPointAt produces finite midpoint');
let breached = false;
for (let i = 0; i < 90; i++) {
  sim.update(0.05);
  if (sim.events.some((ev) => ev.type === 'tunnelBreach' && ev.tunnelId === tunnel.id)) breached = true;
}
check(breached, 'tunnel surfaces with tunnelBreach event');
const aiAfter = sim.units.filter((u) => u.alive && u.owner === 1 && u.kind !== 'courier').length;
check(aiAfter >= aiBefore + 2, `tunnel breach spawns 2 Varn raiders (${aiBefore} -> ${aiAfter})`);

// Deck focus & lean-under constants stay consistent
const decks = deckPointsFor(sim.map.heights);
check(decks.length === 3 && DECK_CYCLE.includes('under'), 'deckPointsFor returns upper, mid, under');
check(LEAN_UNDER < -0.8 && LEAN_DETENTS.includes(-0.86), 'LEAN_UNDER exposes underside with matching wrist detent');

if (failed) {
  console.error(`${failed} phase 3 check(s) failed`);
  process.exit(1);
}
console.log('phase 3 sim checks passed');
