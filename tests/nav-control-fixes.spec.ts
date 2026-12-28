import * as THREE from 'three';
import { Simulation } from '../src/sim/sim.ts';
import { integrateOne } from '../src/sim/kernels.ts';
import { createFieldScene } from '../src/training/field-scene.ts';
import type { HandSample } from '../src/training/carry.ts';

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`nav-control-fixes check failed: ${msg}`);
}

function spawnTestUnit(sim: Simulation, owner: 0 | 1, kind: 'courier' | 'dart' | 'rampart' | 'prism', x: number, z: number) {
  return (sim as unknown as { addUnit: (o: 0 | 1, k: string, ux: number, uz: number) => typeof sim.units[number] }).addUnit(owner, kind, x, z);
}

// 1. HQ attack disengagement: pure move (attackMove: false) pulls combat units off enemy HQ
{
  const sim = new Simulation(1979, 'shattered-mesa');
  const enemyHq = sim.buildings.find((b) => b.owner === 1 && b.kind === 'foundry')!;
  const hqX = enemyHq.cx + 1.5;
  const hqZ = enemyHq.cz + 1.5;
  const squad = [
    spawnTestUnit(sim, 0, 'dart', hqX - 3.2, hqZ - 2.0),
    spawnTestUnit(sim, 0, 'rampart', hqX - 3.4, hqZ - 1.2),
    spawnTestUnit(sim, 0, 'prism', hqX - 3.6, hqZ - 0.5),
  ];
  sim.command(0, squad.map((u) => u.id), { type: 'attack', targetId: enemyHq.id });
  for (let i = 0; i < 6; i++) sim.update(0.05);
  assert(squad.every((u) => u.order?.type === 'attack'), 'squad starts attacking enemy HQ');

  const retreatX = hqX - 10;
  const retreatZ = hqZ - 10;
  const beforeD = squad.map((u) => Math.hypot(u.x - hqX, u.z - hqZ));
  sim.command(0, squad.map((u) => u.id), { type: 'move', x: retreatX, z: retreatZ, attackMove: false });
  // Mid-retreat (1.0s): strictly obeying move, never re-locking onto enemy HQ
  for (let i = 0; i < 20; i++) sim.update(0.05);
  for (const u of squad) {
    assert(u.order?.type === 'move', `${u.kind} obeys pure move mid-retreat (order=${u.order?.type ?? 'null'})`);
  }
  for (let i = 0; i < 30; i++) sim.update(0.05); // total 2.5s
  for (let i = 0; i < squad.length; i++) {
    const u = squad[i]!;
    const afterD = Math.hypot(u.x - hqX, u.z - hqZ);
    assert(u.order?.targetId !== enemyHq.id, `${u.kind} did not re-lock onto enemy HQ`);
    assert(afterD >= beforeD[i]! + 2.5, `${u.kind} retreated away from HQ (${beforeD[i]!.toFixed(2)} -> ${afterD.toFixed(2)})`);
  }
}

// 2. Blocked-cell escape in integrateOne (JS twin of Wasm nav.ts)
{
  const w = 10;
  const h = 10;
  const blocked = new Uint8Array(w * h);
  blocked[5 * w + 5] = 1; // unit starts inside blocked cell (5, 5)
  let x = 5.5;
  let z = 5.5;
  for (let i = 0; i < 15; i++) {
    const res = integrateOne(blocked, w, h, x, z, 7.5, 5.5, 0, 0, 2.5, 0.05);
    x = res[0];
    z = res[1];
  }
  assert(Math.floor(x) >= 6 && blocked[Math.floor(z) * w + Math.floor(x)] === 0, `unit escaped blocked cell to (${x.toFixed(2)}, ${z.toFixed(2)})`);
}

// 3. Crowded gatherers fan out around a single Crystal Vein and deliver resources
{
  const sim = new Simulation(1001, 'sandbox-mesa');
  const vein = sim.nodes.find((n) => n.kind === 'shard')!;
  const startShard = sim.players[0].shard;
  const workers = [
    spawnTestUnit(sim, 0, 'courier', vein.cx - 1.5, vein.cz + 0.5),
    spawnTestUnit(sim, 0, 'courier', vein.cx - 1.5, vein.cz + 1.1),
    spawnTestUnit(sim, 0, 'courier', vein.cx - 1.5, vein.cz + 1.7),
    spawnTestUnit(sim, 0, 'courier', vein.cx - 2.1, vein.cz + 1.1),
  ];
  sim.command(0, workers.map((w) => w.id), { type: 'gather', nodeId: vein.id, x: vein.cx + 1, z: vein.cz + 1 });
  for (let i = 0; i < 160; i++) sim.update(0.05); // 8s
  const gatheredAny = workers.filter((w) => w.carry !== null || w.lastGatherNodeId === vein.id);
  assert(gatheredAny.length >= 4, `all 4 riggers engaged the vein (${gatheredAny.length}/4)`);
  assert(sim.players[0].shard > startShard || workers.some((w) => w.carry !== null), 'crowded riggers gather & haul without stalling');
}

// 4. Crowded squad move arrival clears cleanly without vibrating forever
{
  const sim = new Simulation(1001, 'sandbox-mesa');
  const pf = sim.map.sites.playerFoundry;
  const sx = Math.min(34, pf.x + 8);
  const sz = Math.min(34, pf.z + 8);
  const squad = [
    spawnTestUnit(sim, 0, 'dart', sx, sz),
    spawnTestUnit(sim, 0, 'dart', sx + 0.6, sz),
    spawnTestUnit(sim, 0, 'rampart', sx, sz + 0.6),
    spawnTestUnit(sim, 0, 'rampart', sx + 0.6, sz + 0.6),
    spawnTestUnit(sim, 0, 'prism', sx - 0.6, sz),
    spawnTestUnit(sim, 0, 'prism', sx - 0.6, sz + 0.6),
  ];
  const gx = Math.min(36, sx + 5);
  const gz = Math.min(36, sz + 3);
  sim.command(0, squad.map((u) => u.id), { type: 'move', x: gx, z: gz, attackMove: false });
  for (let i = 0; i < 140; i++) sim.update(0.05); // 7s
  for (const u of squad) {
    const d = Math.hypot(u.x - gx, u.z - gz);
    assert(d < 2.2, `squad unit ${u.kind}#${u.id} reached near target (d=${d.toFixed(2)})`);
    assert(u.order === null, `squad unit ${u.kind}#${u.id} finished move order cleanly (order=${u.order?.type ?? 'null'})`);
  }
}

// 5. Enemy-free Sandbox (no enemies, no holdout waves even with endless-waves twist, full visibility, >= 500 shard)
{
  const sb = new Simulation(1001, 'sandbox-mesa', 'endless-waves');
  assert(sb.sandbox === true, 'sandbox-mesa sets sim.sandbox = true');
  assert(sb.players[0].shard >= 500, `sandbox starts with >= 500 shard (got ${sb.players[0].shard})`);
  assert(sb.buildings.filter((b) => b.owner === 1).length === 0, 'sandbox starts with 0 enemy buildings');
  assert(sb.units.filter((u) => u.owner === 1).length === 0, 'sandbox starts with 0 enemy units');
  assert(sb.fogAt(0, 35, 35) === 2, 'sandbox reveals entire map without fog');
  for (let i = 0; i < 180; i++) sb.update(0.5); // 90s
  assert(sb.buildings.filter((b) => b.owner === 1).length === 0, 'sandbox stays 0 enemy buildings after 90s');
  assert(sb.units.filter((u) => u.owner === 1).length === 0, 'sandbox stays 0 enemy units after 90s (no holdout waves)');
  assert(sb.winner === null, 'sandbox has no premature win/loss');
}

// 6. Excavate Cache (field-dig-cache): clear sweeping demo anchors, no orange kiln mode, scoop clears all 3 mounds
{
  const dig = createFieldScene('field-dig-cache', 'shattered-mesa');
  assert(dig.meta.mode !== 'kiln', `dig mode must not be kiln (got ${dig.meta.mode})`);
  const anc = dig.demoAnchors();
  assert(!!anc.toAlt, 'dig demoAnchors includes toAlt sweep endpoint');
  assert(anc.to.x <= -0.2 && anc.toAlt!.x >= 0.2, `dig sweep spans mounds (${anc.to.x.toFixed(2)} -> ${anc.toAlt!.x.toFixed(2)})`);
  const scoop = dig.snapshot().find((p) => p.id === 'scoop')!;
  dig.update(0.05, [{ id: 'p', hand: 'right', position: new THREE.Vector3(scoop.x, scoop.y, scoop.z), grabDown: true, grabHeld: true, releaseDown: false }], 0.5, 15);
  for (const mx of [-0.22, 0, 0.22]) {
    for (let k = 0; k < 2; k++) {
      const h: HandSample = { id: 'p', hand: 'right', position: new THREE.Vector3(mx, 1.24, -0.54), grabDown: false, grabHeld: true, releaseDown: false };
      for (let s = 0; s < 6; s++) dig.update(0.05, [h], 1 + k * 0.5 + s * 0.05, 15);
    }
  }
  assert(dig.score >= 75, `sweeping scoop clears all 3 mounds (score=${dig.score})`);
  dig.dispose();
}

console.log('nav-control-fixes.spec.ts passed');
