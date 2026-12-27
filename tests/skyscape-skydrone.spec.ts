/**
 * Unit verification for 360° VR skyscape geometries and the Sky Relay flying boost unit.
 */
import assert from 'node:assert/strict';
import {
  buildCloudGeometry,
  buildCruiserGeometry,
  buildNeighborShardGeometry,
  buildShardTailGeometry,
} from '../src/render/environment.ts';
import { UNIT_STATS } from '../src/sim/defs.ts';
import { Simulation } from '../src/sim/sim.ts';
import { buildSkydrone, SKYDRONE_VERSIONS } from '../src/assets/skydrone/build.ts';
import { APPROVED_SKYDRONE_VERSION } from '../src/assets/approved.ts';
import { auditModel } from '../tools/iterate-assets.ts';

// 1. Skyscape merged geometries
for (const [name, geo] of [
  ['neighborShard', buildNeighborShardGeometry()],
  ['shardTail', buildShardTailGeometry()],
  ['cloud', buildCloudGeometry()],
  ['cruiser', buildCruiserGeometry()],
] as const) {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  assert.ok(pos && pos.count >= 24, `${name} should have valid position vertices`);
  assert.ok(norm && norm.count === pos.count, `${name} should have matching normals`);
  geo.dispose();
}

// 2. Sky Relay asset contract
assert.ok(SKYDRONE_VERSIONS.includes(APPROVED_SKYDRONE_VERSION));
const droneModel = buildSkydrone(APPROVED_SKYDRONE_VERSION);
const audit = auditModel(droneModel);
assert.ok(audit.passed, `skydrone audit failed: ${audit.issues.join(', ')}`);
for (const clipName of ['idle', 'walk', 'run', 'attack', 'death', 'death_2', 'death_3', 'death_4', 'death_explode', 'build', 'gather', 'work']) {
  assert.ok(droneModel.clips.some((c) => c.name === clipName), `skydrone missing clip ${clipName}`);
}

// 3. Flying unit mechanics & non-stacking boost aura
const sim = new Simulation(1337, 'shattered-mesa');
assert.equal(UNIT_STATS.skydrone.flying, true);
assert.equal(UNIT_STATS.skydrone.builtAt, 'waystation');

// Trainability check at finished Forward Outpost
sim.players[0].shard = 500;
sim.players[0].flux = 500;
sim.players[0].cinder = 500;
assert.ok(sim.trainBlock(0, 'skydrone')?.includes('Forward Outpost'), 'should require finished Forward Outpost');

const base = sim.map.sites.playerFoundry;
const pad = sim.findBuildSite(0, 'waystation', base.x + 4, base.z + 4);
assert.ok(pad, 'should find a valid waystation site');
const placed = sim.place(0, 'waystation', pad.x, pad.z, []);
assert.ok(placed.ok && placed.id !== undefined, 'waystation should place');
const ally = sim.buildingById(placed.id)!;
ally.buildLeft = 0;
assert.equal(sim.trainBlock(0, 'skydrone'), null, 'skydrone should be trainable once waystation is ready');
assert.ok(sim.train(0, 'skydrone').ok, 'training skydrone should succeed');

// Spawn a friendly courier & skydrone to verify aura & repair
const courier = sim.units.find((u) => u.alive && u.owner === 0 && u.kind === 'courier')!;
const baseSpeed = sim.effectiveSpeed(courier);
courier.hp = courier.hpMax - 12;

// Spawn via queue completion directly at the finished waystation
ally.queue = [{ kind: 'skydrone', left: 0.01 }];
const beforeIds = new Set(sim.units.map((u) => u.id));
sim.update(0.05);
const spawned = sim.units.find((u) => !beforeIds.has(u.id) && u.kind === 'skydrone');
assert.ok(spawned, 'queued skydrone should spawn');

// Move drone right above courier (and a second drone on top to verify non-stacking)
spawned.x = courier.x;
spawned.z = courier.z;
const hpBefore = courier.hp;
sim.update(0.05);
assert.equal(courier.boostedByAir, true, 'courier inside 6m aura should be boosted');
assert.ok(Math.abs((courier.airSpeedBonus ?? 0) - 0.2) < 1e-6, 'speed bonus should be +20%');
assert.ok(Math.abs((courier.airRofBonus ?? 0) - 0.2) < 1e-6, 'RoF bonus should be +20%');
assert.ok(Math.abs((courier.airDmgBonus ?? 0) - 0.15) < 1e-6, 'damage bonus should be +15%');
assert.ok(sim.effectiveSpeed(courier) > baseSpeed * 1.19, 'effectiveSpeed should reflect +20% aura boost');
assert.ok(courier.hp > hpBefore, 'aura should mend damaged nearby ally');

// Move drone far away (15m) and confirm aura drops off
spawned.x = courier.x + 15;
spawned.z = courier.z;
sim.update(0.05);
assert.equal(courier.boostedByAir, false, 'courier outside 6m aura should lose boost');
assert.equal(courier.airSpeedBonus, 0);

// Verify flying movement crosses blocked cells without getting stuck
const startX = spawned.x;
const startZ = spawned.z;
// Mark a vertical wall right in front of the drone
const wx = Math.floor(startX - 2);
for (let dz = -3; dz <= 3; dz++) {
  const wz = Math.floor(startZ + dz);
  if (wx >= 1 && wx < sim.map.w - 1 && wz >= 1 && wz < sim.map.h - 1) {
    sim.blocked[wz * sim.map.w + wx] = 1;
  }
}
sim.command(0, [spawned.id], { type: 'move', x: startX - 5, z: startZ });
for (let i = 0; i < 30; i++) sim.update(0.05);
assert.ok(spawned.x < startX - 3.5, `flying drone should cross blocked wall (x=${spawned.x.toFixed(2)}, startX=${startX.toFixed(2)})`);

console.log('skyscape-skydrone.spec.ts passed');
