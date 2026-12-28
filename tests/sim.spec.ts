import * as THREE from 'three';
import { existsSync, readFileSync } from 'node:fs';
import { CAMPAIGN_TRIALS, evaluateTrial, nextTrial } from '../src/sim/campaign.ts';
import {
  biomeFeatureStyle,
  BUILDING_STATS,
  CARRY_SPEED_FRACTION,
  COMBINED_ARMS_DMG_BONUS,
  HIGH_GROUND_DELTA,
  HIGH_GROUND_DMG_BONUS,
  LIVERY_IDS,
  MAP_FEATURE_STATS,
  MAP_H,
  MAP_W,
  NODE_AMOUNT,
  NODE_SATURATION,
  RELIC_MAX_ACTIVE,
  resolveMatchLiveries,
  SOLAR_REWARD_CORE,
  UNIT_STATS,
  footprintOf,
  type MapId,
} from '../src/sim/defs.ts';
import { catalogPropIds, SCENE_CATALOG, sceneMeta, scenesForBuilding } from '../src/training/catalog.ts';
import { CarryScene } from '../src/training/carry.ts';
import { BOOST_COOLDOWN, effectLine, magnitudeForScore, nextBoost, TRAINING_SECONDS } from '../src/training/boosts.ts';
import { findPathCells, flowField, separate, updateFog } from '../src/sim/kernels.ts';
import { unitGeometry } from '../src/assets/placeholders.ts';
import { crackHeight, woundTint } from '../src/render/materials.ts';
import { AI_DIFFICULTY_APM, Opponent } from '../src/sim/ai.ts';
import { Simulation } from '../src/sim/sim.ts';
import { buildContextCommands } from '../src/ui/context-commands.ts';
import { buildingRoleCard, obeliskRoleCard, unitRoleCard, wristActionHint } from '../src/ui/role-hints.ts';
import { getNative, loadNative, useJsBackend } from '../src/wasm/native.ts';
import { pickMap } from '../src/input/pick.ts';
import { SURFACE_CAUSEWAY, SURFACE_RESONANT, SURFACE_SCREE } from '../src/sim/map.ts';
import { dailyMesaPreset, medalForDrillScore } from '../src/ui/settings.ts';

let failed = 0;

function check(cond: boolean, message: string): void {
  if (!cond) {
    failed++;
    console.error('FAIL', message);
  }
}

const sim = new Simulation(1979);
check(sim.nodes.length >= 8, 'resource nodes placed');
check(sim.units.filter((u) => u.kind === 'courier').length === 8, 'both claims start with couriers');
const route = sim.debugPath(8, 8, 30, 30);
check(route.length > 1, 'a route crosses the mesa');
check(route[route.length - 1].x === 30 && route[route.length - 1].z === 30, 'route ends on the goal');
check(sim.cellVisible(0, 6, 6), 'foundry reveals nearby ground');
check(!sim.cellVisible(0, 20, 20), 'the middle starts unexplored');

const foundry = sim.buildings.find((b) => b.owner === 0 && b.kind === 'foundry');
check(!!foundry && !sim.isWalkable(foundry.cx, foundry.cz), 'foundry footprint blocks movement');

const shardBefore = sim.players[0].shard;
const fluxBefore = sim.players[0].flux;
const cinderBefore = sim.players[0].cinder;
for (let i = 0; i < 300; i++) sim.update(0.1);
check(sim.players[0].shard > shardBefore, 'couriers return shardglass');
check(sim.players[0].flux > fluxBefore, 'couriers return fluxwell');
check(sim.players[0].cinder > cinderBefore, 'couriers return sunstone');

const spot = sim.findBuildSite(0, 'armory', 8, 10);
check(!!spot, 'player can find an armory pad');
if (spot) {
  const placed = sim.place(0, 'armory', spot.x, spot.z);
  check(placed.ok, 'armory placement spends resources and reserves the pad');
  check(sim.placementError(0, 'armory', spot.x, spot.z) !== null, 'the pad is no longer free');
}

const enemy = sim.buildings.find((b) => b.owner === 1 && b.kind === 'foundry');
if (enemy) {
  sim.debugDamage(enemy.id, 99999);
  check(sim.winner === 0, 'destroying the Umbra foundry wins');
}

const loss = new Simulation(1979);
const own = loss.buildings.find((b) => b.owner === 0 && b.kind === 'foundry');
if (own) {
  loss.debugDamage(own.id, 99999);
  check(loss.winner === 1, 'losing the Lumen foundry loses');
}

const long = new Simulation(1979);
const opponent = new Opponent();
for (let i = 0; i < 800; i++) {
  opponent.update(long, 0.1);
  long.update(0.1);
}
const aiBuildings = long.buildings.filter((b) => b.owner === 1 && b.alive && b.kind !== 'foundry').length;
const aiArmy = long.units.filter((u) => u.owner === 1 && u.alive && u.kind !== 'courier').length;
check(long.players[1].shard < 360 || aiBuildings > 0 || aiArmy > 0, 'Umbra spends, builds, or trains');

for (const [id, stat] of Object.entries(BUILDING_STATS)) {
  const fp = footprintOf(id);
  check(fp[0] === stat.w && fp[1] === stat.h, `${id} footprint matches sidecar contract`);
}
for (const id of Object.keys(UNIT_STATS)) {
  const geo = unitGeometry(id);
  check(geo.getAttribute('position').count > 0, `${id} procedural geometry builds cleanly`);
  const fp = footprintOf(id);
  check(fp[0] === 1 && fp[1] === 1, `${id} footprint is one cell`);
  const sidecar = JSON.parse(readFileSync(`public/assets/units/${id}/${id}.json`, 'utf8')) as {
    footprint: number[];
    boundingRadius: number;
    attachments: { muzzle: number[]; carry: number[]; selection_ring: number[] };
    lods: string[];
  };
  check(sidecar.footprint[0] === 1 && sidecar.footprint[1] === 1, `${id} sidecar footprint`);
  check(sidecar.lods.includes(`${id}_lod0`) && sidecar.lods.includes(`${id}_lod1`), `${id} lod suffixes`);
  check(!!sidecar.attachments.muzzle && !!sidecar.attachments.carry && !!sidecar.attachments.selection_ring, `${id} attachments`);
}

const blocked = new Uint8Array(12 * 8);
for (let z = 0; z < 8; z++) blocked[z * 12 + 5] = 1;
blocked[3 * 12 + 5] = 0;
const jsPath = findPathCells(blocked, 12, 8, 1, 1, 9, 6);
const loaded = await loadNative();
check(loaded === 'wasm', 'AssemblyScript module instantiated');
const nav = getNative();
nav.uploadBlocked(blocked, 12, 8);
const wasmPath = nav.findPath(1, 1, 9, 6);
check(jsPath.length === wasmPath.length && [...jsPath].every((value, i) => value === wasmPath[i]), 'wasm A* matches JS');
const jsFlow = flowField(blocked, 12, 8, 9, 6);
const wasmFlow = nav.flowField(9, 6);
let flowDiff = 0;
for (let i = 0; i < jsFlow.length; i++) if (jsFlow[i] !== wasmFlow[i]) flowDiff++;
check(flowDiff === 0, 'wasm flow field matches JS');
const fog = new Uint8Array(12 * 8);
fog[0] = 2;
const centersX = Int32Array.of(2);
const centersZ = Int32Array.of(2);
const radii = Float32Array.of(2.5);
const jsFog = updateFog(fog, 12, 8, centersX, centersZ, radii);
const wasmFog = nav.updateFog(fog, 12, 8, centersX, centersZ, radii);
check(jsFog.every((value, i) => value === wasmFog[i]), 'wasm fog matches JS');
const xs = Float32Array.of(0, 0.2, 4);
const zs = Float32Array.of(0, 0.15, 4);
const rad = Float32Array.of(0.5, 0.5, 0.3);
const jsSep = separate(xs, zs, rad);
const wasmSep = nav.separate(xs, zs, rad);
let sep = 0;
for (let i = 0; i < jsSep.length; i++) sep = Math.max(sep, Math.abs(jsSep[i] - wasmSep[i]));
check(sep < 1e-4, 'wasm separation matches JS within f32 error');

const dupX = Float32Array.of(5, 5);
const dupZ = Float32Array.of(5, 5);
const dupR = Float32Array.of(0.35, 0.35);
const jsDup = separate(dupX, dupZ, dupR);
const wasmDup = nav.separate(dupX, dupZ, dupR);
check(Math.hypot(jsDup[0], jsDup[1]) > 0.1 && Math.hypot(wasmDup[0], wasmDup[1]) > 0.1, 'zero-distance units still separate');
check(Math.abs(jsDup[0] - wasmDup[0]) < 1e-4 && Math.abs(jsDup[1] - wasmDup[1]) < 1e-4, 'zero-distance separation matches in wasm');
useJsBackend();

for (const kind of ['foundry', 'armory', 'waystation', 'spire'] as const) {
  check(scenesForBuilding(kind).length === 2, `${kind} has exactly two training scenes`);
}
check(SCENE_CATALOG.length === 8, 'total training catalog has 8 bespoke drills (2 per building)');
const manifest = JSON.parse(readFileSync('public/assets/manifest.json', 'utf8')) as {
  assets: { id: string; category: string; glb?: string; sidecar?: string }[];
};
const manifestIds = new Set(manifest.assets.map((asset) => asset.id));
for (const entry of manifest.assets) {
  if (entry.glb) check(existsSync(`public/${entry.glb}`), `manifest glb exists: public/${entry.glb}`);
  if (entry.sidecar) check(existsSync(`public/${entry.sidecar}`), `manifest sidecar exists: public/${entry.sidecar}`);
}
for (const id of catalogPropIds()) {
  check(manifestIds.has(id), `${id} is in the asset manifest`);
  const sidecar = JSON.parse(readFileSync(`public/assets/props/${id}/${id}.json`, 'utf8')) as { id: string; attachments: { carry: number[] } };
  check(sidecar.id === id && sidecar.attachments.carry.length === 3, `${id} sidecar carry point`);
}
check(TRAINING_SECONDS >= 15 && TRAINING_SECONDS <= 20, 'training drills cap at 20s max');
check(SCENE_CATALOG.every((s) => s.duration >= 15 && s.duration <= 20), 'every drill duration sits in 15-20s');
const drillModes = new Set(SCENE_CATALOG.map((s) => s.mode));
check(
  drillModes.has('kiln') &&
    drillModes.has('quench') &&
    drillModes.has('assemble') &&
    drillModes.has('strike') &&
    drillModes.has('sort') &&
    drillModes.has('pump') &&
    drillModes.has('align') &&
    drillModes.has('sequence'),
  'all 8 distinct tactile VR drill mechanics are represented',
);
check(magnitudeForScore(0) === 0 && magnitudeForScore(20) === 0.08 && magnitudeForScore(100) === 0.26, 'score tiers');
const stacked = nextBoost({ magnitude: 0.08, stacks: 1, remaining: 40 }, 20);
check(stacked.stacks === 2 && stacked.magnitude === 0.12 && stacked.remaining === 90, 'retraining stacks and refreshes');
const missed = nextBoost({ magnitude: 0.14, stacks: 1, remaining: 20 }, 0);
check(missed.magnitude === 0.14 && missed.remaining === 20 && missed.cooldown === BOOST_COOLDOWN, 'a light shift keeps the live boost');
check(effectLine('foundry', 0.08, 1).includes('rigger training'), 'command rig effect names training');
check(effectLine('spire', 0.14, 1).includes('turret fire rate'), 'auto-turret effect names fire rate and range');

const boosted = new Simulation(1979);
const hall = boosted.buildings.find((b) => b.owner === 0 && b.kind === 'foundry');
if (hall) {
  const grant = boosted.applyTrainingBoost(hall.id, 20, 'foundry-cylinder');
  check(grant.ok && grant.magnitude === 0.08, 'foundry drill grants a glint');
  boosted.players[0].shard = 500;
  boosted.train(0, 'courier', hall.id);
  const queued = hall.queue[0]?.left ?? 0;
  for (let i = 0; i < 20; i++) boosted.update(0.05);
  const left = hall.queue[0]?.left ?? 0;
  check(queued - left > 1.05, 'boosted foundry trains couriers faster than realtime');
}

const tempered = new Simulation(1979);
tempered.players[0].shard = 800;
tempered.players[0].flux = 400;
const temperedPad = tempered.findBuildSite(0, 'armory', 10, 10);
if (temperedPad) {
  const placed = tempered.place(0, 'armory', temperedPad.x, temperedPad.z);
  const armory = tempered.buildingById(placed.id ?? -1);
  if (armory) {
    armory.buildLeft = 0;
    tempered.applyTrainingBoost(armory.id, 80, 'armory-assemble');
    tempered.chooseKiln(0, 'lance');
    tempered.train(0, 'dart', armory.id);
  for (let i = 0; i < 200; i++) tempered.update(0.05);
    const dart = tempered.units.find((u) => u.owner === 0 && u.kind === 'dart' && u.alive);
    check(!!dart && dart.temperLive && dart.hp > UNIT_STATS.dart.hp, 'armory boost tempers the dart it trains');
  }
}

// Boosted Prism Spire fires faster and at extended range
const spireBoostSim = new Simulation(1979);
spireBoostSim.players[0].shard = 800;
spireBoostSim.players[0].flux = 400;
spireBoostSim.players[0].cinder = 400;
const spirePad = spireBoostSim.findBuildSite(0, 'spire', 12, 12);
if (spirePad) {
  const placed = spireBoostSim.place(0, 'spire', spirePad.x, spirePad.z);
  const spire = spireBoostSim.buildingById(placed.id ?? -1);
  if (spire) {
    spire.buildLeft = 0;
    const foe = spireBoostSim.units.find((u) => u.owner === 1 && u.alive);
    if (foe) {
      const sx = spire.cx + BUILDING_STATS.spire.w / 2;
      const sz = spire.cz + BUILDING_STATS.spire.h / 2;
      // Place foe just beyond base range (6.8) but inside boosted range (6.8 * (1 + 0.26*0.5) = 7.68)
      foe.x = sx + 7.2;
      foe.z = sz;
      spire.attackT = 0;
      spireBoostSim.events.length = 0;
      spireBoostSim.update(0.05);
      const firedUnboosted = spireBoostSim.events.some((e) => e.type === 'attack' && e.owner === 0);
      check(!firedUnboosted, 'unboosted spire cannot reach foe beyond base range');
      const spGrant = spireBoostSim.applyTrainingBoost(spire.id, 100, 'spire-align');
      check(spGrant.ok && spGrant.magnitude === 0.26, 'spire drill grants beacon boost');
      foe.x = sx + 7.2;
      foe.z = sz;
      spire.attackT = 0;
      spireBoostSim.events.length = 0;
      spireBoostSim.update(0.05);
      check(
        spireBoostSim.events.some((e) => e.type === 'attack' && e.owner === 0) &&
          spire.attackT < (BUILDING_STATS.spire.attackCooldown ?? 1.25),
        'boosted spire hits farther and cools down faster',
      );
    }
  }
}

const rallySim = new Simulation(1979);
const pFoundry = rallySim.buildings.find((b) => b.owner === 0 && b.kind === 'foundry');
check(!!pFoundry, 'player foundry exists for rally check');
if (pFoundry) {
  rallySim.setRally(pFoundry.id, 30, 30);
  const countBefore = rallySim.units.length;
  const queued = rallySim.train(0, 'courier', pFoundry.id);
  check(queued.ok, 'rally courier queued');
  for (let i = 0; i < 121; i++) rallySim.update(0.05);
  check(rallySim.units.length === countBefore + 1, 'trained unit spawned');
  const newest = rallySim.units[rallySim.units.length - 1];
  check(newest.owner === 0 && Math.hypot(newest.x - (pFoundry.cx + 1.5), newest.z - (pFoundry.cz + 1.5)) < 4, 'trained unit spawns near foundry instead of teleporting to rally');
  check(newest.order?.type === 'move', 'trained unit marches toward distant rally point');
}

const farOrigin = new THREE.Vector3(54, 80, 56);
const farTarget = new THREE.Vector3(34, 0, 34);
const farRay = new THREE.Ray(farOrigin, farTarget.clone().sub(farOrigin).normalize());
const farHit = pickMap(sim, farRay);
check(farHit?.kind === 'ground' && Math.abs(farHit.x - 34) < 1.5 && Math.abs(farHit.z - 34) < 1.5, 'ground picking succeeds from distant zoomed-out camera');

const broke = new Simulation(1979);
broke.players[0].shard = 10;
broke.players[0].flux = 0;
const brokeTrain = broke.train(0, 'courier');
check(!brokeTrain.ok && brokeTrain.reason === 'Need 30 Crystal.', 'training names the missing Crystal');
const noDart = broke.train(0, 'dart');
check(noDart.reason === 'Needs a finished Armory.', 'dart training names the missing Armory');

const forge = new Simulation(1979);
const forgeSite = forge.findBuildSite(0, 'armory', 10, 10);
check(!!forgeSite, 'an armory site exists for the shortage checks');
if (forgeSite) {
  const placed = forge.place(0, 'armory', forgeSite.x, forgeSite.z);
  check(placed.ok === true, 'armory places for the shortage checks');
  const arm = forge.buildings.find((b) => b.owner === 0 && b.kind === 'armory');
  if (arm) arm.buildLeft = 0;
  forge.chooseKiln(0, 'lance');
  const rising = forge.train(0, 'dart');
  check(rising.ok === true, 'a finished armory can queue a dart');
  forge.players[0].flux = 0;
  const fluxDenied = forge.train(0, 'dart');
  check(fluxDenied.reason === 'Need 25 Fuel.', 'rifle training names the missing Fuel');
}

const card = new Simulation(1979);
const cardHall = card.buildings.find((b) => b.owner === 0 && b.kind === 'foundry');
check(!!cardHall, 'foundry card has a hall');
if (cardHall) {
  const offer = buildContextCommands(card, new Set([cardHall.id]), false, null).slots.find((s) => s.id === 'train.courier');
  check(!!offer && offer.sub.includes('Crystal') && offer.sub.includes('crew') && !offer.warn, 'the rigger button shows Crystal and crew when it can be queued');
  card.players[0].shard = 0;
  const blocked = buildContextCommands(card, new Set([cardHall.id]), false, null).slots.find((s) => s.id === 'train.courier');
  check(!!blocked?.why?.includes('Crystal') && blocked.warn === true, 'the rigger button states the Crystal shortage');
  const idle = buildContextCommands(card, new Set(), false, null);
  check(idle.slots.some((s) => s.id === 'select.foundry' && s.sub.includes('Rigger')), 'the closed dock points at the Command Rig');
  check(idle.slots.some((s) => s.id === 'select.armory' && (s.why ?? '').includes('Armory')), 'a missing Armory says to build one');
}

const padSim = new Simulation(1979);
const pad = padSim.findBuildSite(0, 'waystation', 8, 8);
check(!!pad, 'a waystation pad exists beside the foundry');
if (pad) {
  padSim.players[0].shard = 0;
  padSim.players[0].flux = 0;
  const denied = padSim.place(0, 'waystation', pad.x, pad.z);
  check(!denied.ok && denied.reason === 'Not enough resources.', 'placement with empty stocks says not enough resources');
}

const crew = new Simulation(1979);
crew.players[0].shard = 8000;
crew.players[0].flux = 8000;
crew.players[0].cinder = 8000;
const cap = crew.crewMax(0);
let guard = 0;
while (crew.crewUsed(0) + 1 <= cap && guard < 20) {
  guard += 1;
  const queued = crew.train(0, 'courier');
  check(queued.ok, 'courier trains while the crew allotment has room');
  for (let step = 0; step < 160; step++) crew.update(0.05);
}
const capped = crew.train(0, 'courier');
check(!capped.ok && (capped.reason ?? '').includes('Crew'), 'the crew cap is reported when the allotment is full');

// --- Gameplay improvements checks ---
const econ = new Simulation(1979);
const p0Couriers = econ.units.filter((u) => u.alive && u.owner === 0 && u.kind === 'courier');
const nodeCounts = new Map<number, number>();
let fluxCount = 0;
for (const c of p0Couriers) {
  if (c.order?.type === 'gather') {
    nodeCounts.set(c.order.nodeId, (nodeCounts.get(c.order.nodeId) ?? 0) + 1);
    const k = econ.nodeById(c.order.nodeId)?.kind;
    if (k === 'flux') fluxCount++;
  }
}
check(fluxCount >= 1 && fluxCount <= 2, 'starting economy assigns Couriers across flux and shard');
check(
  p0Couriers.some((c) => c.order?.type === 'gather' && econ.nodeById(c.order.nodeId)?.kind === 'cinder'),
  'starting economy assigns a Courier to Sunstone',
);
check([...nodeCounts.values()].every((n) => n <= NODE_SATURATION), 'starting economy respects node saturation cap');

const probe = p0Couriers[0];
const unladenSpeed = econ.effectiveSpeed(probe);
probe.carry = { kind: 'shard', amount: 10 };
const ladenSpeed = econ.effectiveSpeed(probe);
check(
  Math.abs(ladenSpeed - unladenSpeed * CARRY_SPEED_FRACTION) < 1e-4,
  'laden Courier moves at CARRY_SPEED_FRACTION',
);
probe.carry = null;

// Waystation near a distant shard node gives passive haul bonus and draws re-scoring
const wsSim = new Simulation(1979);
const farShard = wsSim.nodes
  .filter((n) => n.kind === 'shard')
  .sort((a, b) => Math.hypot(b.cx - 5, b.cz - 5) - Math.hypot(a.cx - 5, a.cz - 5))[0];
if (farShard) {
  wsSim.players[0].shard = 500;
  // Reveal ground around the distant node so Waystation can be placed beside it
  wsSim.fog[0].fill(2);
  const wsSpot = wsSim.findBuildSite(0, 'waystation', farShard.cx - 2, farShard.cz);
  check(!!wsSpot, 'waystation pad near distant node found');
  if (wsSpot) {
    const res = wsSim.place(0, 'waystation', wsSpot.x, wsSpot.z);
    check(res.ok && res.id !== undefined, 'waystation placed beside distant node');
    const ws = wsSim.buildingById(res.id ?? -1);
    if (ws) {
      ws.buildLeft = 0;
      const hauler = wsSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'courier')!;
      hauler.x = farShard.cx + 0.5;
      hauler.z = farShard.cz + 2.2;
      hauler.lastGatherNodeId = farShard.id;
      hauler.carry = { kind: 'shard', amount: 10 };
      const wsSpeed = wsSim.effectiveSpeed(hauler);
      check(wsSpeed > UNIT_STATS.courier.speed * CARRY_SPEED_FRACTION, 'waystation gives passive haul speed boost');
    }
  }
}

// Idle Courier emits courierIdle when unordered and not holding
const idleSim = new Simulation(1979);
for (let i = 0; i < 30; i++) idleSim.update(0.05);
const idleUnit = idleSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'courier')!;
idleSim.stop(0, [idleUnit.id]);
idleUnit.rescoreT = 0.05;
let sawIdle = false;
for (let i = 0; i < 10; i++) {
  idleSim.update(0.05);
  if (idleSim.events.some((e) => e.type === 'courierIdle' && e.unitId === idleUnit.id)) sawIdle = true;
}
check(sawIdle, 'unordered non-holding Courier emits courierIdle event');

// Node amount seeded variance stays within +/-20% and differs across nodes
const nodeAmounts = new Set(econ.nodes.filter((n) => n.kind === 'shard').map((n) => n.initial));
check(nodeAmounts.size > 1, 'shard nodes have seeded amount variance');
check(
  econ.nodes.every(
    (n) => n.initial >= Math.round(NODE_AMOUNT[n.kind] * 0.79) && n.initial <= Math.round(NODE_AMOUNT[n.kind] * 1.21),
  ),
  'node amounts stay within +/-20% bounds',
);

// Every building has exactly 2 revamped drills matching its workshop
check(scenesForBuilding('armory').some((s) => s.id === 'armory-assemble'), 'armory includes armory-assemble scene');
check(scenesForBuilding('foundry').some((s) => s.id === 'foundry-cylinder'), 'foundry includes foundry-cylinder scene');
check(scenesForBuilding('spire').some((s) => s.id === 'spire-align'), 'spire includes spire-align scene');

const revealSim = new Simulation(1979);
check(!revealSim.cellVisible(0, 20, 20), 'middle starts unrevealed before revealAll');
revealSim.revealAll(0);
check(revealSim.cellVisible(0, 20, 20) && revealSim.cellVisible(0, 38, 38), 'revealAll exposes entire mesa');

// Manual gather respects explicit target node without auto-rescoring away
const manSim = new Simulation(1979);
const manCourier = manSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'courier')!;
const farFlux = manSim.nodes.filter((n) => n.kind === 'flux').sort((a, b) => Math.hypot(b.cx - manCourier.x, b.cz - manCourier.z) - Math.hypot(a.cx - manCourier.x, a.cz - manCourier.z))[0];
if (farFlux) {
  manSim.command(0, [manCourier.id], { type: 'gather', nodeId: farFlux.id, x: farFlux.cx + 1, z: farFlux.cz + 1 });
  check(manCourier.manualGather === true, 'explicit gather marks manualGather');
  manCourier.rescoreT = 0;
  manSim.update(0.05);
  check(manCourier.order?.type === 'gather' && manCourier.order.nodeId === farFlux.id, 'manualGather prevents auto-rescore switch');
}

// Explicit return cargo order delivers carry directly and resumes previous node
const retSim = new Simulation(1979);
const retCourier = retSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'courier')!;
const foundry0 = retSim.buildings.find((b) => b.owner === 0 && b.kind === 'foundry')!;
const retShardBefore = retSim.players[0].shard;
retCourier.carry = { kind: 'shard', amount: 10 };
retCourier.x = foundry0.cx + 1.5;
retCourier.z = foundry0.cz + 3.2;
retSim.command(0, [retCourier.id], { type: 'return', buildingId: foundry0.id });
check(retCourier.order?.type === 'return', 'return order queues when courier carries cargo');
for (let step = 0; step < 30; step++) retSim.update(0.05);
check(retSim.players[0].shard >= retShardBefore + 10 && !retCourier.carry, 'return order delivers cargo to selected dropoff');

// Commanded Courier actually moves across the map after stop()/clearPath() (regression for clearPath NaN goal bug)
const moveSim = new Simulation(1979);
const mvCourier = moveSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'courier')!;
const startX = mvCourier.x;
const startZ = mvCourier.z;
moveSim.stop(0, [mvCourier.id]);
moveSim.command(0, [mvCourier.id], { type: 'move', x: 11.5, z: 11.5, attackMove: false });
for (let step = 0; step < 60; step++) moveSim.update(0.05);
check(Math.hypot(mvCourier.x - startX, mvCourier.z - startZ) > 1.5, 'commanded Courier actually paths and moves after stop/clearPath');

// Commanded Courier ordered to move while carrying stays put on arrival rather than immediately running back
const waitSim = new Simulation(1979);
const wtCourier = waitSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'courier')!;
wtCourier.carry = { kind: 'shard', amount: 10 };
waitSim.command(0, [wtCourier.id], { type: 'move', x: 10.5, z: 10.5, attackMove: false });
for (let step = 0; step < 80; step++) waitSim.update(0.05);
check(Math.hypot(wtCourier.x - 10.5, wtCourier.z - 10.5) < 1.0 && !!wtCourier.carry, 'carrying Courier commanded to move waits at destination');

// Commanded Courier ordered to gather a node actually walks to that node and gathers it
if (farFlux) {
  manCourier.carry = null;
  const gStart = { x: manCourier.x, z: manCourier.z };
  manSim.command(0, [manCourier.id], { type: 'gather', nodeId: farFlux.id, x: farFlux.cx + 1, z: farFlux.cz + 1 });
  for (let step = 0; step < 50; step++) manSim.update(0.05);
  check(Math.hypot(manCourier.x - gStart.x, manCourier.z - gStart.z) > 1.0, 'commanded Courier walks toward target node');
}

// --- 3-resource + semi-unique catalyst economy & Tier-2 units ---
const relicSim = new Simulation(1979);
let relicSpawnEvents = 0;
for (let i = 0; i < 4000; i++) {
  relicSim.update(0.05);
  for (const ev of relicSim.events) {
    if (ev.type === 'relicSpawn') relicSpawnEvents++;
  }
}
check(relicSpawnEvents >= 3, 'periodic semi-unique relics spawn over match duration');
const activeRelics = relicSim.nodes.filter((n) => n.kind === 'prism' || n.kind === 'geode' || n.kind === 'solar');
check(activeRelics.length >= 1 && activeRelics.length <= RELIC_MAX_ACTIVE, 'active semi-unique relics respect cap');

const tierSim = new Simulation(1979);
const armSpot = tierSim.findBuildSite(0, 'armory', 8, 10)!;
tierSim.players[0].shard = 2000;
tierSim.players[0].flux = 2000;
tierSim.players[0].cinder = 2000;
const armPlaced = tierSim.place(0, 'armory', armSpot.x, armSpot.z);
const armoryB = tierSim.buildingById(armPlaced.id ?? -1)!;
armoryB.buildLeft = 0;
const unlit = tierSim.train(0, 'prism', armoryB.id);
check(!unlit.ok && (unlit.reason ?? '').includes('doctrine'), 'an unlit Armory asks for a doctrine before a Railgun Marksman');
check(tierSim.chooseKiln(0, 'lance').ok === true, 'lance fire lights once');
check(tierSim.chooseKiln(0, 'plate').ok === false, 'the kiln does not take a second fire');
const noHeart = tierSim.train(0, 'prism', armoryB.id);
check(!noHeart.ok && (noHeart.reason ?? '').includes('Rail Core'), 'railgun requires a Rail Core');
const closedPlate = tierSim.train(0, 'bastion', armoryB.id);
check(!closedPlate.ok && (closedPlate.reason ?? '').includes('Breach'), 'breach doctrine closes the Siege Mech');

// Harvest & deliver a 1-off Prism Heart relic, then train and command a Prism unit
const prismRelic = tierSim.spawnRelicNow('prism', 12, 12)!;
check(!!prismRelic && prismRelic.kind === 'prism', 'prism relic spawns on open pad');
const cHarvester = tierSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'courier')!;
cHarvester.carry = null;
cHarvester.x = Math.max(1, prismRelic.cx - 0.5);
cHarvester.z = Math.max(1, prismRelic.cz + 0.5);
tierSim.command(0, [cHarvester.id], { type: 'gather', nodeId: prismRelic.id, x: prismRelic.cx + 1, z: prismRelic.cz + 1 });
for (let i = 0; i < 400; i++) tierSim.update(0.05);
check(!tierSim.nodeById(prismRelic.id), 'depleted 1-off relic node is cleared from mesa');
check(tierSim.players[0].prism === 1, 'delivering Prism Heart grants 1 catalyst');
check(tierSim.train(0, 'prism', armoryB.id).ok && tierSim.players[0].prism === 0, 'prism catalyst unlocks and consumes on training');

// Deliver Void Geode & train Bastion + verify Sun Core grants core stocks and catalyst
const geodeRelic = tierSim.spawnRelicNow('geode', 13, 13)!;
cHarvester.carry = null;
cHarvester.x = Math.max(1, geodeRelic.cx - 0.5);
cHarvester.z = Math.max(1, geodeRelic.cz + 0.5);
tierSim.command(0, [cHarvester.id], { type: 'gather', nodeId: geodeRelic.id, x: geodeRelic.cx + 1, z: geodeRelic.cz + 1 });
for (let i = 0; i < 400; i++) tierSim.update(0.05);
check(tierSim.players[0].geode === 1, 'delivering Void Geode grants 1 catalyst');
const stillClosed = tierSim.train(0, 'bastion', armoryB.id);
check(!stillClosed.ok && tierSim.players[0].geode === 1, 'a geode does not open Bastion under lance fire');

const solarBeforeShard = tierSim.players[0].shard;
const solarBeforeCat = tierSim.players[0].prism + tierSim.players[0].geode;
const foundryMain = tierSim.buildings.find((b) => b.owner === 0 && b.kind === 'foundry')!;
cHarvester.carry = { kind: 'solar', amount: 1 };
cHarvester.x = foundryMain.cx + 1.5;
cHarvester.z = foundryMain.cz + 3.2;
tierSim.command(0, [cHarvester.id], { type: 'return', buildingId: foundryMain.id });
for (let i = 0; i < 40; i++) tierSim.update(0.05);
check(
  tierSim.players[0].shard >= solarBeforeShard + SOLAR_REWARD_CORE.shard &&
    tierSim.players[0].prism + tierSim.players[0].geode === solarBeforeCat + 1,
  'Sun Core delivers core stock burst plus a Tier-2 catalyst',
);

// Finish queued Prism & Bastion training and verify attack order hits enemy unit
for (let i = 0; i < 700; i++) tierSim.update(0.05);
const trainedPrism = tierSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'prism');
check(!!trainedPrism && !tierSim.units.some((u) => u.owner === 0 && u.kind === 'bastion'), 'lance kiln produces a Prism and not a Bastion');
if (trainedPrism) {
  const aiEnemies = tierSim.units.filter((u) => u.alive && u.owner === 1);
  const primaryFoe = aiEnemies[0];
  const arcFoe = aiEnemies[1];
  primaryFoe.x = trainedPrism.x + 3;
  primaryFoe.z = trainedPrism.z;
  primaryFoe.order = null;
  if (arcFoe) {
    arcFoe.x = primaryFoe.x + 1.2;
    arcFoe.z = primaryFoe.z;
    arcFoe.order = null;
  }
  const hpBefore = primaryFoe.hp;
  const arcHpBefore = arcFoe ? arcFoe.hp : 0;
  trainedPrism.attackT = 0;
  tierSim.command(0, [trainedPrism.id], { type: 'attack', targetId: primaryFoe.id });
  let sawPrimary = false;
  let sawSecondary = false;
  for (let i = 0; i < 60; i++) {
    tierSim.update(0.05);
    for (const ev of tierSim.events) {
      if (ev.type === 'attack' && ev.kind === 'prism') {
        if (ev.secondary) sawSecondary = true;
        else sawPrimary = true;
      }
    }
  }
  check(primaryFoe.hp < hpBefore && sawPrimary, 'trained Tier-2 Prism executes primary beam attack');
  if (arcFoe) {
    check(arcFoe.hp < arcHpBefore && sawSecondary, 'Prism beam chains to a nearby secondary enemy');
  }
}

const plate = new Simulation(1979);
plate.players[0].shard = 2000;
plate.players[0].flux = 2000;
plate.players[0].cinder = 2000;
const plateSpot = plate.findBuildSite(0, 'armory', 8, 10)!;
const plateHall = plate.buildingById(plate.place(0, 'armory', plateSpot.x, plateSpot.z).id ?? -1)!;
plateHall.buildLeft = 0;
check(plate.chooseKiln(0, 'plate').ok === true, 'plate fire lights');
check(!plate.train(0, 'dart').ok, 'plate fire closes Darts');
plate.players[0].geode = 1;
check(plate.train(0, 'bastion').ok === true && plate.players[0].geode === 0, 'plate fire forges a Bastion and spends the geode');
for (let i = 0; i < 400; i++) plate.update(0.05);
const trainedBastion = plate.units.find((u) => u.alive && u.owner === 0 && u.kind === 'bastion');
check(!!trainedBastion, 'plate kiln finishes a Bastion');
const umbra = new Simulation(1979);
umbra.players[1].shard = 2000;
umbra.players[1].flux = 2000;
umbra.players[1].cinder = 2000;
const umbraFoundry = umbra.buildings.find((b) => b.owner === 1 && b.kind === 'foundry')!;
const umbraSpot = umbra.findBuildSite(1, 'armory', umbraFoundry.cx - 4, umbraFoundry.cz - 1)!;
const umbraHall = umbra.buildingById(umbra.place(1, 'armory', umbraSpot.x, umbraSpot.z).id ?? -1)!;
umbraHall.buildLeft = 0;
check(umbra.kilnOf(1) === null && umbra.train(1, 'dart').ok === true, 'Umbra still forges Darts without a player kiln');
check(UNIT_STATS.prism.damage * 2 >= UNIT_STATS.dart.hp, 'two Prism beams drop a Dart');
check(UNIT_STATS.bastion.hp > UNIT_STATS.rampart.hp && UNIT_STATS.bastion.hp < 320, 'a Bastion outlasts a Rampart without becoming a hall');

if (trainedBastion) {
  const aiFoundry = plate.buildings.find((b) => b.alive && b.owner === 1 && b.kind === 'foundry')!;
  const splashTarget = plate.units.find((u) => u.alive && u.owner === 1 && u.hp > 20)!;
  trainedBastion.x = aiFoundry.cx - 0.8;
  trainedBastion.z = aiFoundry.cz + 1.5;
  trainedBastion.attackT = 0;
  if (splashTarget) {
    splashTarget.x = aiFoundry.cx + 1.5;
    splashTarget.z = aiFoundry.cz + 1.5;
    splashTarget.order = null;
  }
  const foundryHpBefore = aiFoundry.hp;
  const splashHpBefore = splashTarget ? splashTarget.hp : 0;
  plate.command(0, [trainedBastion.id], { type: 'attack', targetId: aiFoundry.id });
  plate.update(0.05);
  const expectedSiege = UNIT_STATS.bastion.damage * (UNIT_STATS.bastion.siegeBonus ?? 1);
  check(
    Math.abs(foundryHpBefore - aiFoundry.hp - expectedSiege) < 0.5,
    'Bastion applies siege bonus damage against buildings',
  );
  if (splashTarget) {
    check(splashTarget.hp < splashHpBefore, 'Bastion siege slam deals splash damage to nearby enemies');
  }
}

// --- Procedural balanced biome maps ---
for (const [mapId, seed] of [
  ['shattered-mesa', 1979],
  ['twin-spires', 2401],
  ['sun-basin', 3188],
  ['shattered-mesa', 9876],
] as [MapId, number][]) {
  const mSim = new Simulation(seed, mapId);
  const cross = mSim.debugPath(8, 8, 31, 31);
  check(cross.length > 1, `${mapId} (${seed}) has a navigable cross-mesa path`);
  check(mSim.map.sites.props.length > 0, `${mapId} (${seed}) places biome landmarks`);
  let symHeightOk = true;
  for (let z = 0; z <= MAP_H; z += 4) {
    for (let x = 0; x <= MAP_W; x += 4) {
      if (Math.abs(mSim.sampleHeight(x, z) - mSim.sampleHeight(MAP_W - x, MAP_H - z)) > 1e-4) symHeightOk = false;
    }
  }
  check(symHeightOk, `${mapId} (${seed}) heightfield is rotationally symmetric`);
  const hasMirrorPairs = mSim.nodes.every((n) =>
    mSim.nodes.some(
      (m) =>
        m.cx === MAP_W - 2 - n.cx &&
        m.cz === MAP_H - 2 - n.cz &&
        m.kind === n.kind &&
        m.initial === n.initial,
    ),
  );
  check(hasMirrorPairs && mSim.nodes.length >= 8, `${mapId} (${seed}) mirrors every resource node symmetrically across center`);
}

// --- Manual Focus-Fire, Combined Arms & High-Ground bonuses ---
const focusSim = new Simulation(1979, 'shattered-mesa');
const focusFoundry = focusSim.buildings.find((b) => b.owner === 1 && b.kind === 'foundry')!;
const fArmSpot = focusSim.findBuildSite(1, 'armory', focusFoundry.cx - 4, focusFoundry.cz - 1)!;
focusSim.players[1].shard = 2000;
focusSim.players[1].flux = 2000;
focusSim.players[1].cinder = 2000;
const fArmId = focusSim.place(1, 'armory', fArmSpot.x, fArmSpot.z).id!;
const fArm = focusSim.buildingById(fArmId)!;
fArm.buildLeft = 0;
focusSim.train(1, 'dart', fArm.id);
focusSim.train(1, 'dart', fArm.id);
focusSim.train(1, 'rampart', fArm.id);
for (let i = 0; i < 650; i++) focusSim.update(0.05);
const fDarts = focusSim.units.filter((u) => u.alive && u.owner === 1 && u.kind === 'dart');
const fRampart = focusSim.units.find((u) => u.alive && u.owner === 1 && u.kind === 'rampart')!;
const fTarget = focusSim.units.find((u) => u.alive && u.owner === 0)!;
check(fDarts.length >= 2 && !!fRampart && !!fTarget, 'prepared squad for focus-fire & combined arms check');
if (fDarts.length >= 2 && fRampart && fTarget) {
  fTarget.x = 18;
  fTarget.z = 18;
  fTarget.hp = 500;
  fTarget.hpMax = 500;
  fTarget.order = null;
  fDarts[0].x = 15;
  fDarts[0].z = 18;
  fDarts[0].attackT = 0;
  fDarts[1].x = 15;
  fDarts[1].z = 19;
  fDarts[1].attackT = 0;
  fRampart.x = 17.2;
  fRampart.z = 18;
  fRampart.attackT = 0;
  focusSim.command(1, [fDarts[0].id, fDarts[1].id, fRampart.id], { type: 'attack', targetId: fTarget.id });
  check(focusSim.focusTargetId(1) === fTarget.id, 'commanding 2+ combat units marks enemy with Focus Target');
  const hpBeforeFocus = fTarget.hp;
  focusSim.update(0.05);
  const sawFocusedEvent = focusSim.events.some((e) => e.type === 'attack' && e.focused);
  check(sawFocusedEvent, 'coordinated attack emits focused attack event');
  check(fDarts[0].attackT < UNIT_STATS.dart.cooldown * 0.9, 'Focus Volley speeds up squad attack cooldown');
  const minCombinedDartDmg = UNIT_STATS.dart.damage * (1 + COMBINED_ARMS_DMG_BONUS);
  const actualDamage = hpBeforeFocus - fTarget.hp;
  const unbuffedSum = UNIT_STATS.dart.damage * 2 + UNIT_STATS.rampart.damage;
  check(actualDamage >= unbuffedSum + (minCombinedDartDmg - UNIT_STATS.dart.damage) * 2 - 0.1, 'Combined Arms grants +15% damage bonus when mixed arms focus target');
}

// High-ground bonus: firing downhill beyond base range reaches & boosts damage
const hgSim = new Simulation(1979, 'shattered-mesa');
const hgArmSpot = hgSim.findBuildSite(0, 'armory', 8, 10)!;
hgSim.players[0].shard = 2000;
hgSim.players[0].flux = 2000;
hgSim.players[0].cinder = 2000;
const hgArm = hgSim.buildingById(hgSim.place(0, 'armory', hgArmSpot.x, hgArmSpot.z).id!)!;
hgArm.buildLeft = 0;
hgSim.chooseKiln(0, 'lance');
hgSim.train(0, 'dart', hgArm.id);
for (let i = 0; i < 200; i++) hgSim.update(0.05);
const hgDart = hgSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'dart');
const hgFoe = hgSim.units.find((u) => u.alive && u.owner === 1);
if (hgDart && hgFoe) {
  // Find two walkable spots where unit vertex height differs by >= HIGH_GROUND_DELTA
  let highPt: { x: number; z: number; h: number } | null = null;
  let lowPt: { x: number; z: number; h: number } | null = null;
  for (let z = 4; z < MAP_H - 4 && !highPt; z++) {
    for (let x = 4; x < MAP_W - 4 && !highPt; x++) {
      const h = hgSim.sampleHeight(x + 0.5, z + 0.5);
      if (h > 0.75 && hgSim.isWalkable(x, z)) highPt = { x: x + 0.5, z: z + 0.5, h };
    }
  }
  if (highPt) {
    for (let r = 5; r <= 6 && !lowPt; r++) {
      const lx = Math.max(1, Math.min(MAP_W - 2, Math.floor(highPt.x + r)));
      const lz = Math.floor(highPt.z);
      const h = hgSim.sampleHeight(lx + 0.5, lz + 0.5);
      if (highPt.h - h >= HIGH_GROUND_DELTA) lowPt = { x: lx + 0.5, z: lz + 0.5, h };
    }
  }
  if (highPt && lowPt) {
    hgDart.x = highPt.x;
    hgDart.z = highPt.z;
    hgDart.attackT = 0;
    // Place foe just beyond base dart range (4.6) but within +1m high ground bonus (5.6)
    const dir = lowPt.x >= highPt.x ? 1 : -1;
    hgFoe.x = highPt.x + dir * (UNIT_STATS.dart.range + 0.5);
    hgFoe.z = highPt.z;
    if (hgSim.sampleHeight(hgDart.x, hgDart.z) - hgSim.sampleHeight(hgFoe.x, hgFoe.z) >= HIGH_GROUND_DELTA) {
      const hp0 = hgFoe.hp;
      hgSim.command(0, [hgDart.id], { type: 'attack', targetId: hgFoe.id });
      hgSim.update(0.05);
      check(
        Math.abs(hp0 - hgFoe.hp - UNIT_STATS.dart.damage * (1 + HIGH_GROUND_DMG_BONUS)) < 0.2,
        'High-ground unit extends range and deals +10% elevation bonus damage',
      );
    }
  }
}

// --- Landscape flora/fauna/dormant features (~30% interactive, min thresholds, respawn) ---
const featSim = new Simulation(1979, 'shattered-mesa');
const totalEnvDecor = featSim.map.sites.props.length + featSim.map.sites.decor.length;
const interactiveCount = featSim.features.length;
check(interactiveCount >= 4 && interactiveCount < totalEnvDecor, 'most landscape props are pure decor while a subset is interactive');
check(!featSim.train(0, 'warden').ok, 'Relic Warden cannot be trained at Armory');

// Stop starting couriers so stock deltas measure only feature rewards cleanly
featSim.stop(0, featSim.units.filter((u) => u.owner === 0).map((u) => u.id));
for (const u of featSim.units) if (u.owner === 0) u.carry = null;

// 1. Glassbloom requires full harvest channel before granting output, then regrows after respawnTime
const bloom = featSim.features.find((f) => f.kind === 'bloom')!;
const fCourier = featSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'courier')!;
fCourier.x = Math.max(1, bloom.cx - 0.4);
fCourier.z = Math.max(1, bloom.cz + 0.5);
const fluxStart = featSim.players[0].flux;
const cinderStart = featSim.players[0].cinder;
featSim.command(0, [fCourier.id], { type: 'feature', featureId: bloom.id, mode: 'harvest' });
for (let i = 0; i < 15; i++) featSim.update(0.05); // 0.75s < 2.0s harvestTotal
check(bloom.active && bloom.harvestLeft > 0 && featSim.players[0].flux === fluxStart, 'partial harvest yields zero reward before completion');
for (let i = 0; i < 60; i++) featSim.update(0.05);
check(
  !bloom.active &&
    featSim.players[0].flux === fluxStart + (MAP_FEATURE_STATS.bloom.harvestReward.flux ?? 0) &&
    featSim.players[0].cinder === cinderStart + (MAP_FEATURE_STATS.bloom.harvestReward.cinder ?? 0),
  'completed Glassbloom harvest awards Fluxwell & Sunstone',
);
// Advance past respawnTime (75s) -> feature regenerates cleanly
for (let i = 0; i < 1600; i++) featSim.update(0.05);
check(bloom.active && bloom.hp === bloom.hpMax && bloom.harvestLeft === bloom.harvestTotal, 'depleted Glassbloom regenerates after respawn cooldown');

// 2. Attacking Glassback Pack requires full damage (hp <= 0) before payout
const beetle = featSim.features.find((f) => f.kind === 'beetle')!;
const fArmSpot2 = featSim.findBuildSite(0, 'armory', 8, 10)!;
featSim.players[0].shard = 2000;
featSim.players[0].flux = 2000;
featSim.players[0].cinder = 2000;
const fArm2 = featSim.buildingById(featSim.place(0, 'armory', fArmSpot2.x, fArmSpot2.z).id!)!;
fArm2.buildLeft = 0;
featSim.chooseKiln(0, 'lance');
featSim.train(0, 'dart', fArm2.id);
for (let i = 0; i < 200; i++) featSim.update(0.05);
const hunter = featSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'dart')!;
hunter.x = Math.max(1, beetle.cx - 2);
hunter.z = beetle.cz + 0.5;
hunter.attackT = 0;
const shardPreHunt = featSim.players[0].shard;
const cinderPreHunt = featSim.players[0].cinder;
featSim.command(0, [hunter.id], { type: 'feature', featureId: beetle.id, mode: 'attack' });
featSim.update(0.05); // 1 Dart shot = 9 dmg < 85 hp
check(beetle.active && beetle.hp < beetle.hpMax && featSim.players[0].cinder === cinderPreHunt, 'partial attack damage on fauna grants zero payout before destruction');
let beetleClaimed = false;
for (let i = 0; i < 200; i++) {
  featSim.update(0.05);
  if (featSim.events.some((e) => e.type === 'featureClaimed' && e.kind === 'beetle' && e.mode === 'attack')) {
    beetleClaimed = true;
  }
}
check(
  !beetle.active &&
    beetleClaimed &&
    featSim.players[0].shard >= shardPreHunt + (MAP_FEATURE_STATS.beetle.attackReward.shard ?? 0) &&
    featSim.players[0].cinder >= cinderPreHunt + (MAP_FEATURE_STATS.beetle.attackReward.cinder ?? 0),
  'destroying Glassback Pack awards attack bounty',
);

// 3. Dormant Relic Warden: Courier repair spawns unique Warden unit (one-time)
const wardenRuins = featSim.features.filter((f) => f.kind === 'warden');
check(wardenRuins.length >= 2, 'symmetric Dormant Relic Wardens placed on mesa');
const wardenRuin = wardenRuins[0];
fCourier.x = Math.max(1, wardenRuin.cx - 0.4);
fCourier.z = Math.max(1, wardenRuin.cz + 0.5);
featSim.command(0, [fCourier.id], { type: 'feature', featureId: wardenRuin.id, mode: 'harvest' });
for (let i = 0; i < 100; i++) featSim.update(0.05);
const foundWarden = featSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'warden');
check(!wardenRuin.active && wardenRuin.respawnLeft === 0 && !!foundWarden, 'repairing Dormant Warden spawns unique zero-crew Relic Warden once');

const contactSim = new Simulation(1979);
const lumenFoundry = contactSim.buildings.find((b) => b.owner === 0 && b.kind === 'foundry');
check(!!lumenFoundry && contactSim.debugEnemyHit(lumenFoundry!.id, 40), 'an Umbra blow can be forced onto the Foundry');
const alarm = contactSim.events.find((e) => e.type === 'underAttack');
check(alarm?.type === 'underAttack' && alarm.x === 6.5 && alarm.z === 6.5, 'under attack names the Foundry cell');
check(contactSim.events.filter((e) => e.type === 'contact').length === 1, 'the blow also raises a contact');
contactSim.debugEnemyHit(lumenFoundry!.id, 10);
check(contactSim.events.filter((e) => e.type === 'underAttack').length === 1, 'the alarm stays quiet for twelve seconds');
check(contactSim.events.filter((e) => e.type === 'contact').length === 2, 'later blows still mark the contact');
const beforeQuiet = contactSim.events.length;
contactSim.debugDamage(lumenFoundry!.id, 5);
check(contactSim.events.length === beforeQuiet, 'damage without an attacker does not raise a contact');

const amber = new THREE.Color('#e39b3a');
const tint = new THREE.Color();
woundTint(amber, 1, 0, tint);
check(Math.abs(tint.r - amber.r) < 1e-4 && Math.abs(tint.g - amber.g) < 1e-4, 'full health keeps the team color');
const healthySum = tint.r + tint.g + tint.b;
woundTint(amber, 0.2, 0, tint);
check(tint.r + tint.g + tint.b < healthySum - 0.25, 'a deep wound darkens the team tint');
woundTint(amber, 0.2, 0.14, tint);
check(tint.r + tint.g + tint.b > 2.2, 'a hit flash still flares toward white');
check(crackHeight(1, false) === 0, 'a healthy figurine grows no crack');
check(crackHeight(0.4, true) > crackHeight(0.4, false), 'a wounded hall grows a taller crack than a figurine');

// --- AI Temperaments, Feature Claiming & Telegraphed Wave Push ---
const scoutSim = new Simulation(1979);
const scoutAi = new Opponent('scout');
scoutSim.players[1].shard = 1800;
scoutSim.players[1].flux = 900;
scoutSim.players[1].cinder = 600;
let pushSeen = false;
let featureOrdered = false;
for (let i = 0; i < 2400; i++) {
  scoutSim.update(0.1);
  scoutAi.update(scoutSim, 0.1);
  if (scoutSim.events.some((ev) => ev.type === 'aiPush' && ev.temperament === 'scout' && ev.wave >= 1)) {
    pushSeen = true;
  }
  if (scoutSim.units.some((u) => u.owner === 1 && (u.order?.type === 'harvestFeature' || u.order?.type === 'attackFeature'))) {
    featureOrdered = true;
  }
}
check(pushSeen, 'Scout AI telegraphs an aiPush wave event when marching');
check(featureOrdered, 'AI actively sends units to claim mesa flora/fauna/wardens');

// --- Armory catalyst badges match Prism Heart / Void Geode ---
const badgeArmory = tierSim.buildings.find((b) => b.owner === 0 && b.kind === 'armory')!;
const badgeMenu = buildContextCommands(tierSim, new Set([badgeArmory.id]), false, null);
const prismSlot = badgeMenu.slots.find((s) => s.id === 'train.prism');
const bastionSlot = badgeMenu.slots.find((s) => s.id === 'train.bastion');
check(prismSlot?.badge?.kind === 'prism', 'Armory Prism slot carries Prism Heart badge');
check(bastionSlot?.badge?.kind === 'geode', 'Armory Bastion slot carries Void Geode badge');

// --- Sun Obelisk capture, contest, and Sun Surge ---
const obSim = new Simulation(1979);
const ob = obSim.obelisk;
check(ob.owner === null && ob.charge === 0, 'Sun Obelisk starts neutral');
obSim.players[0].shard = 1000;
obSim.players[0].flux = 500;
obSim.players[0].cinder = 500;
obSim.players[1].shard = 1000;
obSim.players[1].flux = 500;
obSim.players[1].cinder = 500;
const obArm0 = obSim.buildingById(obSim.place(0, 'armory', obSim.findBuildSite(0, 'armory', 8, 10)!.x, obSim.findBuildSite(0, 'armory', 8, 10)!.z).id!)!;
obArm0.buildLeft = 0;
obSim.chooseKiln(0, 'lance');
obSim.train(0, 'dart', obArm0.id);
for (let i = 0; i < 200; i++) obSim.update(0.05);
const obDart = obSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'dart')!;
obDart.x = ob.x;
obDart.z = ob.z;
obDart.order = null;
let obClaimed = false;
let obSurged = false;
const shardBeforeOb = obSim.players[0].shard;
for (let i = 0; i < 800; i++) {
  obSim.update(0.05);
  for (const ev of obSim.events) {
    if (ev.type === 'obeliskClaimed' && ev.owner === 0) obClaimed = true;
    if (ev.type === 'obeliskSurge' && ev.owner === 0) obSurged = true;
  }
}
check(obClaimed && obSim.obelisk.owner === 0, 'combat unit captures Sun Obelisk for Lumen');
check(obSurged && obSim.players[0].shard >= shardBeforeOb + 45, 'claimed Sun Obelisk pays out periodic Sun Surge');
const obArm1Spot = obSim.findBuildSite(1, 'armory', 28, 28)!;
const obArm1 = obSim.buildingById(obSim.place(1, 'armory', obArm1Spot.x, obArm1Spot.z).id!)!;
obArm1.buildLeft = 0;
obSim.train(1, 'dart', obArm1.id);
for (let i = 0; i < 200; i++) obSim.update(0.05);
const enemyContest = obSim.units.find((u) => u.alive && u.owner === 1 && u.kind === 'dart')!;
enemyContest.x = ob.x + 1;
enemyContest.z = ob.z;
obDart.x = ob.x;
obDart.z = ob.z;
obDart.hp = 9999;
enemyContest.hp = 9999;
obSim.update(0.05);
check(obSim.obelisk.contested === true, 'enemy combat unit in ring contests the Sun Obelisk');
check(obSim.stats.unitsTrained[0] >= 1 && obSim.stats.obeliskSurges[0] >= 1, 'match scorecard tracks trained units and Obelisk surges');

// --- 4th Biome: Frost Rift generates symmetrically with playable center ---
const frostSim = new Simulation(4815, 'frost-rift');
check(frostSim.map.mapId === 'frost-rift' && frostSim.nodes.length >= 12 && frostSim.features.length >= 6, 'Frost Rift generates balanced nodes and features');

// --- Biome Gameplay Twists ---
const sunTrainSim = new Simulation(3188, 'sun-basin');
const mesaTrainSim = new Simulation(1979, 'shattered-mesa');
sunTrainSim.players[0].shard = 500;
mesaTrainSim.players[0].shard = 500;
sunTrainSim.train(0, 'courier');
mesaTrainSim.train(0, 'courier');
for (let i = 0; i < 40; i++) {
  sunTrainSim.update(0.05);
  mesaTrainSim.update(0.05);
}
const sunLeft = sunTrainSim.buildings.find((b) => b.owner === 0 && b.kind === 'foundry')!.queue[0]!.left;
const mesaLeft = mesaTrainSim.buildings.find((b) => b.owner === 0 && b.kind === 'foundry')!.queue[0]!.left;
check(sunLeft < mesaLeft - 0.25, 'Sun Basin Caldera Heat trains units faster than Shattered Mesa');

const frostCourier = frostSim.units.find((u) => u.owner === 0 && u.kind === 'courier')!;
frostCourier.x = frostSim.obelisk.x;
frostCourier.z = frostSim.obelisk.z;
frostCourier.carry = null;
const baseCourierSpeed = UNIT_STATS.courier.speed;
check(
  frostSim.sampleHeight(frostCourier.x, frostCourier.z) >= 0.45 || frostSim.effectiveSpeed(frostCourier) > baseCourierSpeed * 1.1,
  'Frost Rift Glacial Glide boosts movement speed on low ice',
);

// --- Prism Spire defensive tower + Tactical Sunstone Powers (Scan Flare & Overcharge) ---
const spireSim = new Simulation(1979);
spireSim.players[0].shard = 600;
spireSim.players[0].flux = 200;
spireSim.players[0].cinder = 300;
const spireSpot = spireSim.findBuildSite(0, 'spire', 10, 10)!;
const spirePlaced = spireSim.place(0, 'spire', spireSpot.x, spireSpot.z);
const spireB = spireSim.buildingById(spirePlaced.id ?? -1)!;
check(spirePlaced.ok && !!spireB, 'Prism Spire places cleanly');
spireB.buildLeft = 0;
const spireEnemy = spireSim.units.find((u) => u.alive && u.owner === 1)!;
spireEnemy.x = spireB.cx + 3;
spireEnemy.z = spireB.cz + 1;
const enemyHpBeforeSpire = spireEnemy.hp;
spireSim.update(0.05);
check(spireEnemy.hp < enemyHpBeforeSpire, 'finished Prism Spire automatically fires at nearby enemy');

const scanX = MAP_W - 8;
const scanZ = MAP_H - 8;
check(!spireSim.cellVisible(0, scanX, scanZ), 'far corner starts in fog before Scan Flare');
check(spireSim.castScan(0, scanX, scanZ).ok, 'Scan Flare casts using Sunstone');
check(spireSim.cellVisible(0, scanX, scanZ), 'Scan Flare reveals target cells through fog');

const ocUnit = spireSim.units.find((u) => u.alive && u.owner === 0)!;
const speedBeforeOc = spireSim.effectiveSpeed(ocUnit);
check(spireSim.castOvercharge(0, ocUnit.x, ocUnit.z).ok, 'Overcharge casts on friendly units');
check(spireSim.effectiveSpeed(ocUnit) > speedBeforeOc * 1.2, 'Overcharge boosts unit movement speed');

// --- AI Challenge Levels (Casual vs Commander) ---
const casualSim = new Simulation(1979);
const cmdSim = new Simulation(1979);
const casualAi = new Opponent('balanced', 'casual');
const cmdAi = new Opponent('balanced', 'commander');
casualSim.players[1].shard = 1200;
casualSim.players[1].flux = 600;
casualSim.players[1].cinder = 400;
cmdSim.players[1].shard = 1200;
cmdSim.players[1].flux = 600;
cmdSim.players[1].cinder = 400;
for (let i = 0; i < 600; i++) {
  casualSim.update(0.1);
  casualAi.update(casualSim, 0.1);
  cmdSim.update(0.1);
  cmdAi.update(cmdSim, 0.1);
}
const casualArmy = casualSim.units.filter((u) => u.alive && u.owner === 1).length;
const cmdArmy = cmdSim.units.filter((u) => u.alive && u.owner === 1).length;
check(cmdArmy >= casualArmy, 'Commander AI fields at least as large a force as Casual AI');

// --- 8 bespoke <=20s VR drill mechanics across all 4 buildings ---
const stubMake = () => new THREE.Group();

// 1. kiln (foundry-cylinder): gather -> hold in mold -> rack flips primary -> seat on rack
const kilnScene = new CarryScene(sceneMeta('foundry-cylinder')!, stubMake);
const kAnchors = kilnScene.demoAnchors();
check(!!kAnchors.mid, 'kiln drill exposes mold midpoint anchor');
kilnScene.update(0.05, [{ id: 'h1', hand: 'right', position: kAnchors.from.clone(), grabDown: true, grabHeld: true, releaseDown: false }], 0.1, 20);
for (let i = 0; i < 14; i++) {
  kilnScene.update(0.05, [{ id: 'h1', hand: 'right', position: kAnchors.mid!.clone(), grabDown: false, grabHeld: true, releaseDown: false }], 0.2 + i * 0.05, 20);
}
check(kilnScene.drainEvents().filter((e) => e.kind === 'quenchReady').length === 1, 'kiln drill signals when cylinder is formed');
const rackSock = kilnScene.snapshot().find((p) => p.role === 'socket' && p.primary);
check(rackSock?.id === 'anneal-rack', 'kiln drill flips primary socket to anneal-rack once blown');
kilnScene.update(0.05, [{ id: 'h1', hand: 'right', position: kAnchors.to.clone(), grabDown: false, grabHeld: true, releaseDown: false }], 1.2, 20);
check(kilnScene.drainEvents().some((e) => e.kind === 'score' && e.mode === 'kiln') && kilnScene.score >= 15, 'kiln drill scores on racking formed cylinder');
kilnScene.dispose();

// 2. quench (foundry-quench): dip ingot -> cool -> lift to rail
const quenchScene = new CarryScene(sceneMeta('foundry-quench')!, stubMake);
const qAnchors = quenchScene.demoAnchors();
check(!!qAnchors.mid, 'quench drill exposes trough midpoint anchor');
quenchScene.update(0.05, [{ id: 'h1', hand: 'right', position: qAnchors.from.clone(), grabDown: true, grabHeld: true, releaseDown: false }], 0.1, 20);
for (let i = 0; i < 12; i++) {
  quenchScene.update(0.05, [{ id: 'h1', hand: 'right', position: qAnchors.mid!.clone(), grabDown: false, grabHeld: true, releaseDown: false }], 0.2 + i * 0.05, 20);
}
check(quenchScene.drainEvents().filter((e) => e.kind === 'quenchReady').length === 1, 'quench drill emits quenchReady once when cooled');
quenchScene.update(0.05, [{ id: 'h1', hand: 'right', position: qAnchors.to.clone(), grabDown: false, grabHeld: true, releaseDown: false }], 1.0, 20);
check(quenchScene.drainEvents().some((e) => e.kind === 'score' && e.mode === 'quench'), 'quench drill scores when placed onto cooling rail after cooling');
quenchScene.dispose();

// 3. assemble (armory-assemble): snap shaft -> collar -> tip (+25 completion bonus)
const asmScene = new CarryScene(sceneMeta('armory-assemble')!, stubMake);
const aAnchors = asmScene.demoAnchors();
check((aAnchors.parts?.length ?? 0) === 3, 'assemble drill exposes all 3 ordered part paths');
for (let step = 0; step < 3; step++) {
  const part = aAnchors.parts![step];
  asmScene.update(0.05, [{ id: 'h1', hand: 'right', position: part.from.clone(), grabDown: true, grabHeld: true, releaseDown: false }], 0.1 + step * 0.5, 20);
  asmScene.update(0.05, [{ id: 'h1', hand: 'right', position: part.to.clone(), grabDown: false, grabHeld: false, releaseDown: true }], 0.2 + step * 0.5, 20);
}
check(asmScene.score >= 45, `assemble drill scores every part plus completion bonus (got ${asmScene.score})`);
asmScene.dispose();

// 4. strike (armory-hammer): grip once & strike alternating hot plates
const strikeScene = new CarryScene(sceneMeta('armory-hammer')!, stubMake);
const strikeAnchors = strikeScene.demoAnchors();
check(!!strikeAnchors.toAlt, 'strike drill exposes secondary demo anchor for swing ghost');
strikeScene.update(0.05, [{ id: 'h1', hand: 'right', position: strikeAnchors.from.clone(), grabDown: true, grabHeld: true, releaseDown: false }], 0.1, 20);
strikeScene.update(0.05, [{ id: 'h1', hand: 'right', position: strikeAnchors.to.clone(), grabDown: false, grabHeld: true, releaseDown: false }], 0.2, 20);
check(strikeScene.drainEvents().some((e) => e.kind === 'score' && e.mode === 'strike') && strikeScene.score > 0, 'strike drill scores on touch without releasing');
strikeScene.dispose();

// 5. sort (waystation-sort): wrong bin misses, matching bin scores
const sortScene = new CarryScene(sceneMeta('waystation-sort')!, stubMake);
const sAnchors = sortScene.demoAnchors();
check(!!sAnchors.toAlt, 'sort drill exposes both bin anchors');
sortScene.update(0.05, [{ id: 'h1', hand: 'right', position: sAnchors.from.clone(), grabDown: true, grabHeld: true, releaseDown: false }], 0.1, 20);
sortScene.update(0.05, [{ id: 'h1', hand: 'right', position: sAnchors.toAlt!.clone(), grabDown: false, grabHeld: false, releaseDown: true }], 0.2, 20);
check(sortScene.drainEvents().some((e) => e.kind === 'miss') && sortScene.score === 0, 'sort drill emits miss event on wrong bin');
sortScene.update(0.05, [{ id: 'h1', hand: 'right', position: sAnchors.from.clone(), grabDown: true, grabHeld: true, releaseDown: false }], 0.4, 20);
sortScene.update(0.05, [{ id: 'h1', hand: 'right', position: sAnchors.to.clone(), grabDown: false, grabHeld: false, releaseDown: true }], 0.5, 20);
check(sortScene.score >= 15, 'sort drill scores on matching cyan shard bin');
sortScene.dispose();

// 6. pump (waystation-valve): vertical high/low pump strokes score
const pumpScene = new CarryScene(sceneMeta('waystation-valve')!, stubMake);
const pAnchors = pumpScene.demoAnchors();
pumpScene.update(0.05, [{ id: 'h1', hand: 'right', position: pAnchors.from.clone(), grabDown: true, grabHeld: true, releaseDown: false }], 0.1, 20);
pumpScene.update(0.05, [{ id: 'h1', hand: 'right', position: pAnchors.toAlt!.clone(), grabDown: false, grabHeld: true, releaseDown: false }], 0.2, 20);
for (let i = 0; i < 6; i++) {
  pumpScene.update(0.05, [{ id: 'h1', hand: 'right', position: pAnchors.to.clone(), grabDown: false, grabHeld: true, releaseDown: false }], 0.25 + i * 0.05, 20);
}
check(pumpScene.score >= 20, `pump drill scores on low-to-high strokes (got ${pumpScene.score})`);
pumpScene.dispose();

// 7. align (spire-align): seat prism lens into lit mount to lock laser beam
const alignScene = new CarryScene(sceneMeta('spire-align')!, stubMake);
const alPiece = alignScene.snapshot().find((p) => p.role === 'grabbable' && p.primary)!;
const alSock = alignScene.snapshot().find((p) => p.role === 'socket' && p.primary)!;
alignScene.update(0.05, [{ id: 'h1', hand: 'right', position: new THREE.Vector3(alPiece.x, alPiece.y, alPiece.z), grabDown: true, grabHeld: true, releaseDown: false }], 0.1, 20);
alignScene.update(0.05, [{ id: 'h1', hand: 'right', position: new THREE.Vector3(alSock.x, alSock.y, alSock.z), grabDown: false, grabHeld: false, releaseDown: true }], 0.2, 20);
check(alignScene.drainEvents().some((e) => e.kind === 'score' && e.mode === 'align'), 'align drill scores on seating prism lens');
alignScene.dispose();

// 8. sequence (spire-charge): load condenser cell into lit cradle
const seqScene = new CarryScene(sceneMeta('spire-charge')!, stubMake);
const sqPiece = seqScene.snapshot().find((p) => p.role === 'grabbable' && p.primary)!;
const sqSock = seqScene.snapshot().find((p) => p.role === 'socket' && p.primary)!;
seqScene.update(0.05, [{ id: 'h1', hand: 'right', position: new THREE.Vector3(sqPiece.x, sqPiece.y, sqPiece.z), grabDown: true, grabHeld: true, releaseDown: false }], 0.1, 20);
seqScene.update(0.05, [{ id: 'h1', hand: 'right', position: new THREE.Vector3(sqSock.x, sqSock.y, sqSock.z), grabDown: false, grabHeld: false, releaseDown: true }], 0.2, 20);
check(seqScene.drainEvents().some((e) => e.kind === 'score' && e.mode === 'sequence'), 'sequence drill scores on loading condenser cell');
seqScene.dispose();

// --- Roster Cohesion: Waystation Repair Aura, Courier Repair, and Immediate Kiln Passives ---
const repairSim = new Simulation(1979);
repairSim.players[0].shard = 800;
repairSim.players[0].flux = 400;
repairSim.players[0].cinder = 400;
const waySpot = repairSim.findBuildSite(0, 'waystation', 10, 10)!;
const wayRes = repairSim.place(0, 'waystation', waySpot.x, waySpot.z);
const wayB = repairSim.buildingById(wayRes.id ?? -1)!;
wayB.buildLeft = 0;
const woundedCourier = repairSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'courier')!;
woundedCourier.x = wayB.cx + 2.5;
woundedCourier.z = wayB.cz + 1;
woundedCourier.hp = 20;
repairSim.stop(0, [woundedCourier.id]);
for (let i = 0; i < 60; i++) repairSim.update(0.05);
check(woundedCourier.hp > 32, 'Waystation forward repair aura heals nearby friendly units');

const repairFoundry = repairSim.buildings.find((b) => b.owner === 0 && b.kind === 'foundry')!;
repairFoundry.hp = BUILDING_STATS.foundry.hp - 200;
const fixer = repairSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'courier' && u.id !== woundedCourier.id)!;
fixer.x = repairFoundry.cx + 3.2;
fixer.z = repairFoundry.cz + 1.5;
repairSim.command(0, [fixer.id], { type: 'repair', targetId: repairFoundry.id, x: repairFoundry.cx + 1.5, z: repairFoundry.cz + 1.5 });
const fHpBefore = repairFoundry.hp;
for (let i = 0; i < 60; i++) repairSim.update(0.05);
check(repairFoundry.hp > fHpBefore + 40, 'Courier repair order mends damaged friendly buildings');

const plateSim = new Simulation(1979);
plateSim.players[0].shard = 800;
plateSim.players[0].flux = 400;
plateSim.players[0].cinder = 400;
const pArmSpot = plateSim.findBuildSite(0, 'armory', 9, 10)!;
const pArmB = plateSim.buildingById(plateSim.place(0, 'armory', pArmSpot.x, pArmSpot.z).id!)!;
pArmB.buildLeft = 0;
check(plateSim.chooseKiln(0, 'plate').ok, 'Plate fire activates on finished Armory');
check(plateSim.train(0, 'rampart', pArmB.id).ok, 'Rampart trains under Plate fire');
for (let i = 0; i < 300; i++) plateSim.update(0.05);
const plateRampart = plateSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'rampart')!;
check(plateRampart && plateRampart.hpMax >= UNIT_STATS.rampart.hp * 1.19, 'Plate fire grants Ramparts +20% max HP immediately');

const lanceSim = new Simulation(1979);
lanceSim.players[0].shard = 800;
lanceSim.players[0].flux = 400;
lanceSim.players[0].cinder = 400;
const lArmSpot = lanceSim.findBuildSite(0, 'armory', 9, 10)!;
const lArmB = lanceSim.buildingById(lanceSim.place(0, 'armory', lArmSpot.x, lArmSpot.z).id!)!;
lArmB.buildLeft = 0;
check(lanceSim.chooseKiln(0, 'lance').ok, 'Lance fire activates on finished Armory');
check(lanceSim.train(0, 'dart', lArmB.id).ok, 'Dart trains under Lance fire');
for (let i = 0; i < 220; i++) lanceSim.update(0.05);
const lanceDart = lanceSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'dart')!;
const enemyDummy = lanceSim.units.find((u) => u.alive && u.owner === 1)!;
lanceSim.stop(1, [enemyDummy.id]);
lanceDart.x = 15;
lanceDart.z = 15;
enemyDummy.x = 20.0; // 5.0m away (> base 4.6m range, within Lance 5.29m range)
enemyDummy.z = 15;
const dummyHpBefore = enemyDummy.hp;
lanceSim.command(0, [lanceDart.id], { type: 'attack', targetId: enemyDummy.id });
lanceSim.update(0.05);
check(enemyDummy.hp < dummyHpBefore, 'Lance fire lets Darts fire from extended +15% range immediately');

// --- Zero-pause VR communication: role cards & wrist hover hints ---
for (const uKind of ['courier', 'dart', 'rampart', 'prism', 'bastion', 'warden'] as const) {
  const card = unitRoleCard(uKind, 'lance');
  check(card.title.length > 0 && card.role.length > 0 && card.perk.length > 0, `role card present for ${uKind}`);
}
for (const bKind of ['foundry', 'armory', 'waystation', 'spire'] as const) {
  const card = buildingRoleCard(bKind);
  check(card.title.length > 0 && card.role.length > 0 && card.perk.length > 0, `role card present for ${bKind}`);
}
check((wristActionHint('build.spire') ?? '').includes('6.8m'), 'wrist hover hint explains Prism Spire range');
check((wristActionHint('train.prism') ?? '').includes('Outranges'), 'wrist hover hint explains Prism counter role');

// --- Sprint 1: Idle melee retaliation, enemy Spire contact flare, Spire drill guard ---
const retalSim = new Simulation(1979);
retalSim.players[0].shard = 1200;
retalSim.players[0].flux = 600;
retalSim.players[0].cinder = 600;
retalSim.players[1].shard = 1200;
retalSim.players[1].flux = 600;
retalSim.players[1].cinder = 600;
const rArm0 = retalSim.buildingById(retalSim.place(0, 'armory', retalSim.findBuildSite(0, 'armory', 8, 10)!.x, retalSim.findBuildSite(0, 'armory', 8, 10)!.z).id!)!;
rArm0.buildLeft = 0;
retalSim.chooseKiln(0, 'plate');
retalSim.train(0, 'rampart', rArm0.id);
const rArm1Spot = retalSim.findBuildSite(1, 'armory', 28, 28)!;
const rArm1 = retalSim.buildingById(retalSim.place(1, 'armory', rArm1Spot.x, rArm1Spot.z).id!)!;
rArm1.buildLeft = 0;
retalSim.train(1, 'dart', rArm1.id);
for (let i = 0; i < 300; i++) retalSim.update(0.05);
const idleRampart = retalSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'rampart')!;
const enemyDart = retalSim.units.find((u) => u.alive && u.owner === 1 && u.kind === 'dart')!;
retalSim.stop(0, [idleRampart.id]);
retalSim.stop(1, [enemyDart.id]);
idleRampart.x = 18;
idleRampart.z = 18;
enemyDart.x = 22.1; // 4.1m away: beyond Rampart 1.45m range, within Dart 4.6m range
enemyDart.z = 18;
enemyDart.attackT = 0;
retalSim.command(1, [enemyDart.id], { type: 'attack', targetId: idleRampart.id });
retalSim.update(0.05);
check(idleRampart.order?.type === 'attack' && idleRampart.order.targetId === enemyDart.id, 'idle Rampart retaliates when shot from range');

const eSpireSpot = retalSim.findBuildSite(1, 'spire', 26, 26)!;
const eSpire = retalSim.buildingById(retalSim.place(1, 'spire', eSpireSpot.x, eSpireSpot.z).id!)!;
eSpire.buildLeft = 0;
const probeCourier = retalSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'courier')!;
probeCourier.x = eSpire.cx + 3;
probeCourier.z = eSpire.cz + 1;
retalSim.stop(0, [probeCourier.id]);
eSpire.attackT = 0;
retalSim.update(0.05);
check(retalSim.events.some((e) => e.type === 'contact' && e.owner === 0), 'enemy Prism Spire hit raises contact flare');
check(scenesForBuilding('spire').length === 2 && effectLine('spire', 0.14, 1).includes('turret fire rate'), 'Auto-Turret exposes 2 workshop jobs and boosts fire rate and range');

// --- Sprint 2: Queue cancel refund, pickable Obelisk + decay, direct visible enemy building pick ---
const qSim = new Simulation(1979);
const qShard0 = qSim.players[0].shard;
check(qSim.train(0, 'courier').ok, 'queue courier for cancel check');
check(qSim.players[0].shard === qShard0 - UNIT_STATS.courier.shard, 'queue spends courier cost');
const qCancel = qSim.cancelQueue(0);
check(qCancel.ok && qCancel.kind === 'courier' && qSim.players[0].shard === qShard0, 'cancelQueue refunds full courier cost');

const obOrigin = new THREE.Vector3(qSim.obelisk.x, 8, qSim.obelisk.z);
const obRay = new THREE.Ray(obOrigin, new THREE.Vector3(0, -1, 0));
const obHit = pickMap(qSim, obRay);
check(obHit?.kind === 'obelisk', 'Sun Obelisk is pickable via pickMap');
const obCard = obeliskRoleCard(qSim.obelisk);
check(obCard.title === 'Fusion Core' && obCard.perk.includes('+10%'), 'obeliskRoleCard explains damage and surge bonus');
qSim.obelisk.owner = 0;
qSim.obelisk.charge = 100;
for (let i = 0; i < 60; i++) qSim.update(0.05);
check(qSim.obelisk.charge < 99, 'unguarded Sun Obelisk gently decays toward neutral');
check(qSim.timeline.length >= 1 && qSim.timeline[0].lumen > 0 && qSim.timeline[0].umbra > 0, 'match timeline samples Lumen and Umbra momentum');

// --- Sprint 4: AI commits to a readable kiln fire (Scout -> Lance, Siege -> Plate) ---
const aiKilnSim = new Simulation(1979);
const siegeAi = new Opponent('siege', 'standard');
aiKilnSim.players[1].shard = 1000;
aiKilnSim.players[1].flux = 500;
aiKilnSim.players[1].cinder = 500;
for (let i = 0; i < 400; i++) {
  aiKilnSim.update(0.1);
  siegeAi.update(aiKilnSim, 0.1);
}
check(aiKilnSim.kilnOf(1) === 'plate', 'Siege Umbra commits its Armory to Plate fire');

// --- Variety Sprint 1: Guild liveries & contrasting Lumen/Umbra hull finishes ---
for (const livId of LIVERY_IDS) {
  for (const temp of ['scout', 'balanced', 'siege'] as const) {
    const [lumen, umbra] = resolveMatchLiveries(livId, temp);
    check(lumen.id === livId, `player livery preserves ${livId}`);
    check(lumen.id !== umbra.id && lumen.color !== umbra.color, `rival livery contrasts against ${livId} for ${temp}`);
    check(lumen.lumenHull !== umbra.umbraHull, `lumen and umbra hull finishes differ for ${livId}/${temp}`);
  }
}

// --- Variety Sprint 2: Mirror Atoll & Stepped Quarry terrain generation & biome twists ---
for (const mapId of ['mirror-atoll', 'stepped-quarry'] as const) {
  const mSim = new Simulation(5624, mapId);
  check(mSim.map.mapId === mapId, `Simulation builds ${mapId}`);
  check(mSim.nodes.length >= 12, `${mapId} spawns symmetric resource veins`);
  check(mSim.features.length >= 6, `${mapId} spawns symmetric landscape features`);
  // Verify exact 180-degree rotational elevation symmetry
  const h1 = mSim.sampleHeight(10, 12);
  const h2 = mSim.sampleHeight(MAP_W - 10, MAP_H - 12);
  check(Math.abs(h1 - h2) < 1e-4, `${mapId} terrain elevation is 180-degree rotationally symmetric`);
}
{
  const atoll = new Simulation(5624, 'mirror-atoll');
  const rampart = atoll.units.find((u) => u.alive && u.owner === 0 && u.kind === 'courier')!;
  const drySpeed = (() => {
    rampart.x = 6.5;
    rampart.z = 6.5;
    return atoll.effectiveSpeed(rampart);
  })();
  // Sample a shallow lagoon coordinate (height < 0.34)
  let shallowX = 20;
  let shallowZ = 10;
  for (let z = 8; z < 32; z++) {
    for (let x = 8; x < 32; x++) {
      if (atoll.sampleHeight(x, z) < 0.32) {
        shallowX = x;
        shallowZ = z;
        break;
      }
    }
  }
  rampart.x = shallowX;
  rampart.z = shallowZ;
  const wetSpeed = atoll.effectiveSpeed(rampart);
  check(drySpeed > wetSpeed, 'Mirror Atoll dry causeways/islands move faster than shallow lagoon');
}

// --- Variety Sprint 3: Terrain Surface Tiles (Causeways, Scree & Resonant Glass Pads) ---
{
  const sSim = new Simulation(1979, 'shattered-mesa');
  let causewayCell: { x: number; z: number } | null = null;
  let screeCell: { x: number; z: number } | null = null;
  let normalCell: { x: number; z: number } | null = null;
  for (let z = 4; z < MAP_H - 4; z++) {
    for (let x = 4; x < MAP_W - 4; x++) {
      const s = sSim.surfaceAt(x + 0.5, z + 0.5);
      if (s === SURFACE_CAUSEWAY && !causewayCell) causewayCell = { x: x + 0.5, z: z + 0.5 };
      else if (s === SURFACE_SCREE && !screeCell) screeCell = { x: x + 0.5, z: z + 0.5 };
      else if (s === 0 && !normalCell && !sSim.map.terrainBlocked[z * MAP_W + x]) normalCell = { x: x + 0.5, z: z + 0.5 };
    }
  }
  check(!!causewayCell && !!screeCell && sSim.map.sites.resonantPads.length === 2, 'shattered-mesa places causeway, scree, and 2 symmetric resonant pads');
  if (causewayCell && screeCell && normalCell) {
    const u = sSim.units.find((x) => x.alive && x.owner === 0 && x.kind === 'courier')!;
    u.carry = null;
    u.x = normalCell.x;
    u.z = normalCell.z;
    const baseSpd = sSim.effectiveSpeed(u);
    u.x = causewayCell.x;
    u.z = causewayCell.z;
    const roadSpd = sSim.effectiveSpeed(u);
    u.x = screeCell.x;
    u.z = screeCell.z;
    const screeSpd = sSim.effectiveSpeed(u);
    check(roadSpd > baseSpd * 1.08, 'Ancient Causeway grants +10% move speed');
    check(screeSpd < baseSpd * 0.88, 'Basalt Scree slows movement by 15%');
  }
  const pad = sSim.map.sites.resonantPads[0];
  check(sSim.surfaceAt(pad.x - 0.2, pad.z - 0.2) === SURFACE_RESONANT, 'Resonant Glass Pad cells carry SURFACE_RESONANT');
}

// --- Variety Sprint 4: Biome-adapted features & optional Board Twists (Relic Rush / Open Board) ---
{
  check(biomeFeatureStyle('frost-rift', 'bloom').label === 'Rime Bloom', 'Rime Shard adapts bloom feature name');
  check(biomeFeatureStyle('sun-basin', 'beetle').label === 'Cinder Pack', 'Caldera Shard adapts fauna feature name');
  check(biomeFeatureStyle('mirror-atoll', 'bloom').label === 'Tide Bloom', 'Mirror Shard adapts bloom feature name');

  const openSim = new Simulation(1979, 'shattered-mesa', 'open-table');
  check(openSim.cellVisible(0, 20, 20) && openSim.cellVisible(0, 35, 35), 'Open Board twist reveals full tabletop at start');
  for (let i = 0; i < 10; i++) openSim.update(0.05);
  check(openSim.cellVisible(0, 35, 35), 'Open Board twist keeps fog lifted across updates');

  const rushSim = new Simulation(1979, 'shattered-mesa', 'relic-rush');
  let rushRelics = 0;
  for (let i = 0; i < 820; i++) {
    rushSim.update(0.05);
    for (const ev of rushSim.events) if (ev.type === 'relicSpawn') rushRelics++;
  }
  check(rushRelics >= 1, 'Relic Rush twist spawns its first relic by ~35s');
}

// --- Mega Sprint 1: Patrol loop & combat engagement, Peaceful Sandbox (no enemies), Frontline Formations & AI elite retreat ---
{
  // 1. Peaceful Sandbox has zero enemies and never auto-wins
  const sbSim = new Simulation(1001, 'sandbox-mesa');
  check(sbSim.sandbox === true, 'sandbox-mesa marks sim.sandbox true');
  check(sbSim.units.every((u) => u.owner === 0), 'sandbox-mesa spawns zero Umbra units');
  check(sbSim.buildings.every((b) => b.owner === 0), 'sandbox-mesa spawns zero Umbra buildings');
  for (let i = 0; i < 60; i++) sbSim.update(0.05);
  check(sbSim.winner === null, 'sandbox-mesa suppresses victory despite zero enemy Foundries');

  // 2. Patrol loops back and forth AND combat units attack enemies along the route then resume patrolling
  const pSim = new Simulation(1979);
  pSim.players[0].shard = 500;
  pSim.players[0].flux = 500;
  pSim.players[0].cinder = 500;
  const pArm = pSim.findBuildSite(0, 'armory', 8, 10)!;
  const pArmId = pSim.place(0, 'armory', pArm.x, pArm.z).id!;
  pSim.buildingById(pArmId)!.buildLeft = 0;
  pSim.chooseKiln(0, 'lance');
  check(pSim.train(0, 'dart', pArmId).ok, 'train Dart for patrol test');
  for (let i = 0; i < 200; i++) pSim.update(0.05);
  const patroller = pSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'dart')!;
  patroller.x = 12;
  patroller.z = 12;
  pSim.command(0, [patroller.id], { type: 'patrol', x: 16.5, z: 12 });
  check(patroller.order?.type === 'patrol' && patroller.order.toB === true, 'patrol command initializes A->B loop');
  let reachedB = false;
  let returnedNearA = false;
  for (let i = 0; i < 180; i++) {
    pSim.update(0.05);
    if (patroller.order?.type === 'patrol' && !patroller.order.toB) reachedB = true;
    if (reachedB && Math.hypot(patroller.x - 12, patroller.z - 12) < 1.3) {
      returnedNearA = true;
      break;
    }
  }
  check(reachedB && returnedNearA, 'patrolling unit travels to endpoint B and returns back toward origin A');

  // Enemy encountered along patrol triggers attack with patrol saved in resume, then resumes patrol after kill
  const foeCourier = pSim.units.find((u) => u.alive && u.owner === 1 && u.kind === 'courier')!;
  foeCourier.x = 14.5;
  foeCourier.z = 12.2;
  foeCourier.hp = 10;
  pSim.stop(1, [foeCourier.id]);
  let engaged = false;
  for (let i = 0; i < 100; i++) {
    pSim.update(0.05);
    if (patroller.order?.type === 'attack' && patroller.order.resume?.type === 'patrol') engaged = true;
  }
  check(engaged, 'patrolling combat unit attacks enemy along route while keeping patrol in resume');
  check(!foeCourier.alive && patroller.order?.type === 'patrol', 'patrolling combat unit resumes patrol after defeating enemy');

  // 3. Frontline-first formation places combat unit ahead of support Courier (and Rampart ahead of Dart for Umbra)
  const fCourier = pSim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'courier')!;
  fCourier.x = 10;
  fCourier.z = 10;
  patroller.x = 10;
  patroller.z = 11;
  pSim.command(0, [fCourier.id, patroller.id], { type: 'move', x: 20, z: 10, attackMove: false });
  check(
    patroller.order?.type === 'move' && fCourier.order?.type === 'move' && patroller.order.x > fCourier.order.x + 0.5,
    'multi-unit move formation places combat Dart ahead of support Courier',
  );
  pSim.players[1].shard = 600;
  pSim.players[1].flux = 600;
  pSim.players[1].cinder = 600;
  const eArmSpot = pSim.findBuildSite(1, 'armory', 28, 28)!;
  const eArmId = pSim.place(1, 'armory', eArmSpot.x, eArmSpot.z).id!;
  pSim.buildingById(eArmId)!.buildLeft = 0;
  pSim.train(1, 'rampart', eArmId);
  pSim.train(1, 'dart', eArmId);
  for (let i = 0; i < 420; i++) pSim.update(0.05);
  const eRampart = pSim.units.find((u) => u.alive && u.owner === 1 && u.kind === 'rampart')!;
  const eDart = pSim.units.find((u) => u.alive && u.owner === 1 && u.kind === 'dart')!;
  eRampart.x = 30;
  eRampart.z = 20;
  eDart.x = 30;
  eDart.z = 21;
  pSim.command(1, [eRampart.id, eDart.id], { type: 'move', x: 20, z: 20, attackMove: false });
  check(
    eRampart.order?.type === 'move' && eDart.order?.type === 'move' && eRampart.order.x < eDart.order.x - 0.5,
    'multi-unit combat formation places frontline Rampart ahead of ranged Dart along travel direction',
  );
}

// --- Mega Sprint 5: Daily Mesa determinism, Drill Medals & Sim Milestones ---
{
  const d1 = dailyMesaPreset(new Date('2026-12-18T12:00:00Z'));
  const d2 = dailyMesaPreset(new Date('2026-12-18T23:00:00Z'));
  const d3 = dailyMesaPreset(new Date('2026-12-19T12:00:00Z'));
  check(d1.seed === d2.seed && d1.map.id === d2.map.id && !d1.map.sandbox, 'dailyMesaPreset is deterministic per calendar date and excludes sandbox');
  check(d1.seed !== d3.seed || d1.map.id !== d3.map.id, 'dailyMesaPreset rotates across days');
  check(
    medalForDrillScore(2) === 'none' &&
      medalForDrillScore(3) === 'bronze' &&
      medalForDrillScore(6) === 'silver' &&
      medalForDrillScore(10) === 'gold',
    'drill score medal tiers classify Bronze / Silver / Gold cleanly',
  );
  const msSim = new Simulation(1979);
  msSim.players[0].shard = 500;
  const spot = msSim.findBuildSite(0, 'armory', 8, 10)!;
  const armId = msSim.place(0, 'armory', spot.x, spot.z).id!;
  msSim.buildingById(armId)!.buildLeft = 0;
  msSim.chooseKiln(0, 'lance');
  check(msSim.milestones.some((m) => m.label === 'Breach Doctrine'), 'locking Breach Doctrine pins a timeline milestone');
}

// --- Pillar 3: 6-Mission Shattered Frontier Trial Campaign ---
{
  check(CAMPAIGN_TRIALS.length === 6, 'campaign has exactly 6 handcrafted trials');
  check(new Set(CAMPAIGN_TRIALS.map((t) => t.id)).size === 6, 'campaign trial ids are unique');
  check(nextTrial('trial-1')?.id === 'trial-2' && nextTrial('trial-6') === null, 'nextTrial chains sequentially and ends cleanly');

  const t1 = CAMPAIGN_TRIALS[0];
  const tSim = new Simulation(t1.seed, t1.mapId);
  const latched = new Set<string>();
  let eval1 = evaluateTrial(t1, tSim, latched);
  check(eval1.every((o) => !o.done), 'Trial I objectives start incomplete');

  const foundry = tSim.buildings.find((b) => b.owner === 0 && b.kind === 'foundry')!;
  tSim.applyTrainingBoost(foundry.id, 40, 'foundry-cylinder');
  eval1 = evaluateTrial(t1, tSim, latched);
  check(
    eval1.find((o) => o.id === 'foundry-drill')?.done === true &&
      eval1.find((o) => o.id === 'foundry-drill')?.newlyDone === true,
    'Trial I ticks off Foundry drill objective on boost',
  );

  // Second evaluation latches done=true without re-firing newlyDone
  eval1 = evaluateTrial(t1, tSim, latched);
  check(eval1.find((o) => o.id === 'foundry-drill')?.newlyDone === false, 'campaign objective latches without duplicate newlyDone');

  tSim.players[0].shard = 800;
  tSim.players[0].flux = 400;
  tSim.players[0].cinder = 400;
  const spot = tSim.findBuildSite(0, 'armory', foundry.cx + 2, foundry.cz + 2)!;
  const armId = tSim.place(0, 'armory', spot.x, spot.z).id!;
  tSim.buildingById(armId)!.buildLeft = 0;
  eval1 = evaluateTrial(t1, tSim, latched);
  check(tSim.findBuildSite(0, 'armory', foundry.cx + 2, foundry.cz + 2) !== null, 'armory placement pad exists for Trial I');
  check(eval1.find((o) => o.id === 'build-armory')?.done === true, 'Trial I ticks off Construct Armory objective');

  // Pillar 4: Two-handed VR assembly allows off-hand pre-grab + alternating-hand rhythm bonus
  const twoHand = new CarryScene(sceneMeta('armory-assemble')!, () => new THREE.Group());
  const parts = twoHand.demoAnchors().parts!;
  // Right grabs shaft (part 0) while left simultaneously pre-grabs collar (part 1)
  twoHand.update(0.05, [
    { id: 'r', hand: 'right', position: parts[0].from.clone(), grabDown: true, grabHeld: true, releaseDown: false },
    { id: 'l', hand: 'left', position: parts[1].from.clone(), grabDown: true, grabHeld: true, releaseDown: false },
  ], 0.1, 20);
  // Right releases shaft onto slot 0 while left keeps holding collar
  twoHand.update(0.05, [
    { id: 'r', hand: 'right', position: parts[0].to.clone(), grabDown: false, grabHeld: false, releaseDown: true },
    { id: 'l', hand: 'left', position: parts[1].from.clone(), grabDown: false, grabHeld: true, releaseDown: false },
  ], 0.25, 20);
  const afterShaft = twoHand.score;
  check(afterShaft === 10, `two-hand shaft seats for 10 pts (got ${afterShaft})`);
  // Left immediately seats pre-held collar onto slot 1 -> earns streak (+5) AND two-hand rhythm (+5) = +20!
  twoHand.update(0.05, [
    { id: 'l', hand: 'left', position: parts[1].to.clone(), grabDown: false, grabHeld: false, releaseDown: true },
  ], 0.4, 20);
  check(twoHand.score === 30, `alternating left hand earns two-hand rhythm + streak bonus (got ${twoHand.score})`);
  twoHand.dispose();
}

// --- Strict UI-equivalent APM caps (2 / 4.5 / 7.5 APM) ---
{
  check(
    AI_DIFFICULTY_APM.casual === 2 && AI_DIFFICULTY_APM.standard === 4.5 && AI_DIFFICULTY_APM.commander === 7.5,
    'AI_DIFFICULTY_APM is halved across all difficulty levels',
  );
  const runApmTrial = (difficulty: 'casual' | 'standard' | 'commander') => {
    const apmSim = new Simulation(1979);
    const ai = new Opponent('balanced', difficulty);
    apmSim.players[1].shard = 4000;
    apmSim.players[1].flux = 2000;
    apmSim.players[1].cinder = 1500;
    const mins = 8;
    let pushed = false;
    for (let i = 0; i < mins * 600; i++) {
      apmSim.update(0.1);
      ai.update(apmSim, 0.1);
      if (apmSim.events.some((ev) => ev.type === 'aiPush')) pushed = true;
    }
    const maxActions = 1 + AI_DIFFICULTY_APM[difficulty] * mins;
    check(ai.actionsTaken <= maxActions, `${difficulty} AI obeys ${AI_DIFFICULTY_APM[difficulty]} APM cap (${ai.actionsTaken} <= ${maxActions})`);
    check(ai.actionsTaken >= 10, `${difficulty} AI stays active over ${mins}m (${ai.actionsTaken} actions)`);
    check(apmSim.hasStructure(1, 'armory', true), `${difficulty} AI builds an Armory`);
    check(apmSim.kilnOf(1) !== null, `${difficulty} AI lights a Kiln fire`);
    check(apmSim.units.some((u) => u.owner === 1 && u.kind !== 'courier'), `${difficulty} AI trains combat units`);
    check(pushed, `${difficulty} AI launches at least one aiPush wave`);
    return ai.actionsTaken;
  };
  const casualActions = runApmTrial('casual');
  const standardActions = runApmTrial('standard');
  const commanderActions = runApmTrial('commander');
  check(
    casualActions < standardActions && standardActions < commanderActions,
    `APM action counts scale monotonically (${casualActions} < ${standardActions} < ${commanderActions})`,
  );
}

// --- Waystation passive building repair pauses under fire & Foundry falls to sustained attack ---
{
  const siegeSim = new Simulation(1979);
  siegeSim.players[0].shard = 800;
  siegeSim.players[0].flux = 400;
  siegeSim.players[0].cinder = 400;
  const f = siegeSim.buildings.find((b) => b.owner === 0 && b.kind === 'foundry')!;
  const wsSpot = siegeSim.findBuildSite(0, 'waystation', f.cx + 3, f.cz)!;
  const ws = siegeSim.buildingById(siegeSim.place(0, 'waystation', wsSpot.x, wsSpot.z).id!)!;
  ws.buildLeft = 0;

  // Hit the Foundry so it enters the 4s combat window; passive Waystation aura must pause.
  siegeSim.debugDamage(f.id, 300);
  const hpAfterHit = f.hp;
  for (let i = 0; i < 40; i++) siegeSim.update(0.05); // 2.0s elapsed
  check(Math.abs(f.hp - hpAfterHit) < 0.01, `Waystation building aura pauses while Foundry is under fire (${f.hp} vs ${hpAfterHit})`);
  // Advance past the 4s window and verify passive healing resumes.
  for (let i = 0; i < 80; i++) siegeSim.update(0.05); // +4.0s elapsed (6.0s total)
  check(f.hp > hpAfterHit + 10, `Waystation building aura resumes out of combat (${f.hp} > ${hpAfterHit})`);

  // Place 4 Umbra Darts right beside the undefended Foundry and verify it falls cleanly.
  const attackerSim = new Simulation(1979);
  const targetFoundry = attackerSim.buildings.find((b) => b.owner === 0 && b.kind === 'foundry')!;
  attackerSim.players[1].shard = 500;
  attackerSim.players[1].flux = 500;
  attackerSim.players[1].cinder = 500;
  const armSpot = attackerSim.findBuildSite(1, 'armory', 30, 30)!;
  const uArm = attackerSim.buildingById(attackerSim.place(1, 'armory', armSpot.x, armSpot.z).id!)!;
  uArm.buildLeft = 0;
  const attackers: number[] = [];
  for (let k = 0; k < 4; k++) {
    attackerSim.train(1, 'dart', uArm.id);
    uArm.queue[0].left = 0.01;
    attackerSim.update(0.05);
    const newest = attackerSim.units.filter((u) => u.owner === 1 && u.kind === 'dart').pop()!;
    newest.x = targetFoundry.cx + 3.5 + (k % 2) * 0.9;
    newest.z = targetFoundry.cz + 1.0 + Math.floor(k / 2) * 0.9;
    attackers.push(newest.id);
  }
  attackerSim.command(1, attackers, { type: 'attack', targetId: targetFoundry.id });
  for (let i = 0; i < 1200 && attackerSim.winner === null; i++) {
    attackerSim.update(0.05);
  }
  check(attackerSim.winner === 1, `4 Darts destroy an undefended 2400 HP Foundry within 60s (winner=${attackerSim.winner}, hp=${Math.ceil(targetFoundry.hp)})`);
}

if (failed) {
  console.error(`${failed} check(s) failed`);
  process.exit(1);
}
console.log('sim checks passed');
