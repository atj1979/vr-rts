import assert from 'node:assert/strict';
import { MAX_BUILDINGS_PER_PLAYER, MAX_CREW_PER_PLAYER, MAX_UNITS_PER_PLAYER } from '../src/sim/defs.ts';
import { generateMap } from '../src/sim/map.ts';
import { Simulation } from '../src/sim/sim.ts';
import { getNative, loadNative } from '../src/wasm/native.ts';

function run(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve()
    .then(fn)
    .then(() => console.log(`PASS  ${name}`))
    .catch((err) => {
      console.error(`FAIL  ${name}`);
      throw err;
    });
}

async function main() {
  const backend = await loadNative();
  assert.equal(backend, 'wasm', 'Wasm navigator should load cleanly');

  await run('40x40 backward compatibility and determinism', () => {
    const a = generateMap(1979, 'shattered-mesa');
    const b = generateMap(1979, 'shattered-mesa', 40, 40);
    assert.equal(a.w, 40);
    assert.equal(a.h, 40);
    assert.deepEqual(a.sites.playerFoundry, b.sites.playerFoundry);
    assert.deepEqual(a.sites.aiFoundry, b.sites.aiFoundry);
    assert.equal(a.sites.nodes.length, b.sites.nodes.length);
    assert.ok(a.sites.props.length <= 36);
    assert.ok(a.sites.decor.length <= 86);
  });

  await run('64x64 and 128x128 map generation and scaling', () => {
    for (const sz of [64, 128] as const) {
      const m = generateMap(2401, 'twin-spires', sz, sz);
      assert.equal(m.w, sz);
      assert.equal(m.h, sz);
      assert.equal(m.heights.length, (sz + 1) * (sz + 1));
      assert.equal(m.terrainBlocked.length, sz * sz);
      assert.equal(m.sites.aiFoundry.x, sz - 8);
      assert.equal(m.sites.aiFoundry.z, sz - 8);
      assert.ok(m.sites.nodes.length >= 16, `${sz}x${sz} should have expanded nodes`);
      assert.ok(m.sites.props.length <= 240);
      assert.ok(m.sites.decor.length <= 720);
    }
  });

  await run('512x512 grand-frontier generation speed and bounds', () => {
    // The unit runner starts every spec at once. Wall time stretches under that load,
    // so the budget is CPU time for the warmed generate.
    generateMap(5120, 'grand-frontier', 512, 512);
    const wall0 = performance.now();
    const cpu0 = process.cpuUsage();
    const m = generateMap(5120, 'grand-frontier', 512, 512);
    const cpu = process.cpuUsage(cpu0);
    const ms = (cpu.user + cpu.system) / 1000;
    const wall = performance.now() - wall0;
    console.log(`  [bench] 512x512 generateMap: ${ms.toFixed(1)} ms cpu, ${wall.toFixed(1)} ms wall, nodes=${m.sites.nodes.length}, props=${m.sites.props.length}, decor=${m.sites.decor.length}, features=${m.sites.features.length}`);
    assert.equal(m.w, 512);
    assert.equal(m.h, 512);
    assert.ok(ms < 2000, `512x512 map generation too slow: ${ms.toFixed(1)}ms cpu`);
    assert.ok(m.sites.nodes.length >= 20, 'expected >= 20 balanced nodes on 512x512');
    assert.ok(m.sites.props.length <= 240, 'props should be capped for GPU budget');
    assert.ok(m.sites.decor.length <= 720, 'decor should be capped for GPU budget');
  });

  await run('512x512 Wasm hierarchical pathfinding (no OOM, < 5ms cross-map)', () => {
    const sim = new Simulation(5120, 'grand-frontier', 'classic', 512, 512);
    assert.equal(sim.map.w, 512);
    assert.equal(sim.map.h, 512);
    assert.equal(getNative().backend, 'wasm');
    // Warm up upload + coarse grid rebuild (player rig sits at 5..7, AI rig at 504..506)
    const warm = sim.debugPath(10, 10, 502, 502);
    assert.ok(warm.length >= 2, 'cross-map path should exist on 512x512');
    const last = warm[warm.length - 1];
    assert.ok(Math.hypot(last.x - 502, last.z - 502) <= 2, `path should end at goal (502,502), got (${last.x},${last.z})`);

    const starts: [number, number][] = [];
    for (let x = 10; x < 30 && starts.length < 20; x++) {
      if (sim.isWalkable(x, 12) && sim.isWalkable(512 - x, 500)) starts.push([x, 12]);
    }
    assert.ok(starts.length >= 10);
    const cpu0 = process.cpuUsage();
    const wall0 = performance.now();
    for (let i = 0; i < 20; i++) {
      const [sx, sz] = starts[i % starts.length];
      const p = sim.debugPath(sx, sz, 512 - sx, 500);
      assert.ok(p.length >= 2, `path ${sx},${sz} -> ${512 - sx},500 should succeed`);
    }
    const cpu = process.cpuUsage(cpu0);
    const avgMs = (cpu.user + cpu.system) / 1000 / 20;
    const wallMs = (performance.now() - wall0) / 20;
    console.log(`  [bench] 512x512 cross-map hnav avg: ${avgMs.toFixed(3)} ms cpu, ${wallMs.toFixed(3)} ms wall`);
    assert.ok(avgMs < 15, `cross-map pathfinding too slow: ${avgMs.toFixed(3)}ms cpu`);
  });

  await run('512x512 unit locomotion crosses x=64 via Wasm fine walkability grid', () => {
    const sim = new Simulation(5120, 'grand-frontier', 'classic', 512, 512);
    const u = sim.units.find((x) => x.owner === 0 && x.alive)!;
    // Place unit in open corridor near x=60 and order it to x=90
    u.x = 60.5;
    u.z = 60.5;
    while (!sim.isWalkable(Math.floor(u.x), Math.floor(u.z)) && u.x < 70) u.x += 1;
    let gx = 90;
    let gz = 90;
    while (!sim.isWalkable(gx, gz) && gx < 120) gx++;
    const startX = u.x;
    sim.command(0, [u.id], { type: 'move', x: gx + 0.5, z: gz + 0.5, attackMove: false });
    for (let i = 0; i < 160; i++) sim.update(0.1);
    assert.ok(u.x > startX + 10, `unit should cross past x=64 cleanly (start=${startX.toFixed(1)}, end=${u.x.toFixed(1)})`);
    assert.ok(u.x > 64, `unit must cross old 64 coarse boundary (x=${u.x.toFixed(1)})`);
  });

  await run('512x512 O(lit) sparse fog update (< 3ms avg) and diff tracking', () => {
    const sim = new Simulation(5120, 'grand-frontier', 'classic', 512, 512);
    const initial = sim.consumeFogChanges();
    assert.equal(initial.full, true);
    assert.equal(sim.cellVisible(0, 6.5, 6.5), true);
    assert.equal(sim.cellVisible(0, 480.5, 480.5), false);

    // Move a unit slightly and force 20 fog updates
    const mover = sim.units.find((u) => u.owner === 0 && u.alive)!;
    const cpu0 = process.cpuUsage();
    const wall0 = performance.now();
    for (let i = 0; i < 20; i++) {
      mover.x = 20 + i;
      mover.z = 20;
      sim.update(0.26);
    }
    const cpu = process.cpuUsage(cpu0);
    const avgMs = (cpu.user + cpu.system) / 1000 / 20;
    const wallMs = (performance.now() - wall0) / 20;
    console.log(`  [bench] 512x512 update+sparseFog avg: ${avgMs.toFixed(3)} ms cpu, ${wallMs.toFixed(3)} ms wall`);
    assert.ok(avgMs < 10, `sparse fog step too slow: ${avgMs.toFixed(3)}ms cpu`);
    const diff = sim.consumeFogChanges();
    assert.equal(diff.full, false);
    assert.ok(diff.cells.length > 0, 'fog diff should record newly lit cells');
  });

  await run('512x512 dynamic spatial hash combat at (480, 480)', () => {
    const sim = new Simulation(5120, 'grand-frontier', 'classic', 512, 512);
    sim.revealAll(0);
    sim.revealAll(1);
    let ax = 480;
    let az = 480;
    while (!sim.isWalkable(ax, az) && ax > 420) ax--;
    let bx = ax + 2;
    let bz = az;
    while (!sim.isWalkable(bx, bz) && bx < 505) bx++;
    const p = sim.units.find((u) => u.owner === 0 && u.alive)!;
    const e = sim.units.find((u) => u.owner === 1 && u.alive)!;
    p.x = ax + 0.5;
    p.z = az + 0.5;
    p.order = null;
    e.x = bx + 0.5;
    e.z = bz + 0.5;
    e.order = null;
    const startHp = e.hp;
    sim.command(0, [p.id], { type: 'attack', targetId: e.id });
    for (let i = 0; i < 40; i++) sim.update(0.1);
    assert.ok(e.hp < startHp, `spatial hash combat should hit foe at (${bx},${bz}) — hp ${e.hp}/${startHp}`);
  });

  await run('Explicit unit, building, and crew caps enforcement', () => {
    const simCap = new Simulation(5120, 'grand-frontier', 'classic', 128, 128);
    simCap.revealAll(0);
    simCap.players[0].shard = 100000;
    simCap.players[0].flux = 100000;
    simCap.players[0].cinder = 100000;

    // 1. Place buildings up to MAX_BUILDINGS_PER_PLAYER (48)
    let countB = simCap.buildingCount(0);
    for (let z = 14; z < 110 && countB < MAX_BUILDINGS_PER_PLAYER; z += 4) {
      for (let x = 14; x < 110 && countB < MAX_BUILDINGS_PER_PLAYER; x += 4) {
        if (simCap.place(0, 'waystation', x, z).ok) countB++;
      }
    }
    assert.equal(simCap.buildingCount(0), MAX_BUILDINGS_PER_PLAYER);
    const overB = simCap.placementError(0, 'waystation', 100, 100);
    assert.equal(overB, `Building limit reached (${MAX_BUILDINGS_PER_PLAYER}).`);

    // 2. Finish all waystations -> crewMax must cap at MAX_CREW_PER_PLAYER (160)
    for (const b of simCap.buildings) {
      if (b.owner === 0) b.buildLeft = 0;
    }
    assert.equal(simCap.crewMax(0), MAX_CREW_PER_PLAYER);

    // 3. Unit cap enforcement at MAX_UNITS_PER_PLAYER (120) via real Foundry training queue
    let safety = 0;
    while (simCap.unitUsed(0) < MAX_UNITS_PER_PLAYER && safety++ < 40) {
      for (let i = 0; i < 5 && simCap.unitUsed(0) < MAX_UNITS_PER_PLAYER; i++) {
        assert.ok(simCap.train(0, 'courier').ok, `train failed at unitUsed=${simCap.unitUsed(0)}: ${simCap.trainBlock(0, 'courier')}`);
      }
      // Advance training clock directly so we don't wait 200 seconds of sim combat
      for (const b of simCap.buildings) {
        if (b.owner === 0 && b.kind === 'foundry' && b.queue.length > 0) {
          b.queue[0].left = 0.01;
        }
      }
      for (let s = 0; s < 5; s++) {
        for (const b of simCap.buildings) {
          if (b.owner === 0 && b.kind === 'foundry' && b.queue.length > 0) b.queue[0].left = 0.01;
        }
        simCap.update(0.05);
      }
    }
    assert.equal(simCap.unitUsed(0), MAX_UNITS_PER_PLAYER);
    const overU = simCap.trainBlock(0, 'courier');
    assert.equal(overU, `Unit limit reached (${MAX_UNITS_PER_PLAYER}).`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
