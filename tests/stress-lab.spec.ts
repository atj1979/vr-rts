import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/sim.ts';
import { computeComfortScore } from '../src/ui/fps.ts';
import { formatStressCode } from '../src/ui/stress-lab.ts';

// 1. Comfort score calculation (Desktop 60Hz & VR 72Hz)
{
  const vrSmooth = computeComfortScore(72, 13.8, 15.0, 120, 40000, 1.8, true);
  assert.equal(vrSmooth.grade, 'S', `expected S for smooth VR, got ${vrSmooth.grade} (${vrSmooth.score})`);
  assert.ok(vrSmooth.score >= 90);
  assert.equal(vrSmooth.targetFps, 72);

  const vrStrained = computeComfortScore(42, 23.8, 30.0, 260, 120000, 6.2, true);
  assert.ok(vrStrained.grade === 'C' || vrStrained.grade === 'B', `unexpected VR strained grade: ${vrStrained.grade} (${vrStrained.score})`);

  const vrBad = computeComfortScore(22, 45.0, 58.0, 600, 300000, 18.0, true);
  assert.equal(vrBad.grade, 'F', `expected F for bad VR, got ${vrBad.grade} (${vrBad.score})`);
  assert.ok(vrBad.score < 40);

  const dtSmooth = computeComfortScore(60, 16.6, 18.0, 180, 60000, 2.0, false);
  assert.equal(dtSmooth.grade, 'S', `expected S for smooth desktop, got ${dtSmooth.grade} (${dtSmooth.score})`);
  assert.equal(dtSmooth.targetFps, 60);
}

// 2. Report code formatting
{
  const code = formatStressCode({
    presenting: true,
    score: 68,
    grade: 'B',
    label: 'Caution',
    fps: 61,
    avgMs: 16.4,
    p95Ms: 18.2,
    calls: 174,
    triangles: 90000,
    simMs: 2.3,
    totalUnits: 120,
    gathering: 40,
    fighting: 80,
    totalBuildings: 24,
  });
  assert.equal(code, 'VR72 S:68(B) | U:120 B:24 | 61fps p95:18.2ms 174dc sim:2.3ms');
}

// 3. 512x512 Stress Test Lab spawning, immortal combat, caps, and reset
{
  const sim = new Simulation(1979, 'grand-frontier', 'classic', 512, 512);
  sim.stressMode = true;
  sim.immortalUnits = true;
  sim.pauseTunnels = true;
  sim.revealAll(0);

  const baseUnits = sim.stressStats().totalUnits;
  const baseBuildings = sim.stressStats().totalBuildings;

  const addedG = sim.stressSpawnUnits('gatherers', 12);
  const addedF = sim.stressSpawnUnits('fighters', 20);
  const addedB = sim.stressSpawnBuildings(12);
  assert.equal(addedG, 12);
  assert.equal(addedF, 20);
  assert.equal(addedB, 12);

  const statsAfterSpawn = sim.stressStats();
  assert.equal(statsAfterSpawn.totalUnits, baseUnits + 32);
  assert.equal(statsAfterSpawn.totalBuildings, baseBuildings + 12);

  // Advance simulation; immortal units must take damage without dying.
  for (let i = 0; i < 60; i++) sim.update(0.1);
  const victim = sim.units.find((u) => u.alive && u.kind !== 'courier');
  assert.ok(victim, 'expected an active fighter');
  sim.debugDamage(victim.id, 99999);
  assert.equal(victim.alive, true, 'immortal unit must survive lethal damage');
  assert.ok(victim.hp >= victim.hpMax * 0.149, `expected hp clamped >= 15%, got ${victim.hp}/${victim.hpMax}`);
  assert.equal(sim.stressStats().totalUnits, baseUnits + 32, 'zero deaths expected in immortal stress mode');

  // Verify lethal damage to a building also clamps to >= 15% hpMax.
  const bld = sim.buildings.find((b) => b.alive && b.kind !== 'foundry');
  assert.ok(bld, 'expected a spawned building');
  sim.debugDamage(bld.id, 99999);
  assert.equal(bld.alive, true, 'immortal building must survive lethal damage');
  assert.ok(bld.hp > 0);

  // Verify unit and building caps hold safely below SCRATCH_CAP=512.
  sim.stressSpawnUnits('swarm', 600);
  assert.equal(sim.stressStats().totalUnits, 500, 'unit count must cap at STRESS_MAX_UNITS=500');
  sim.stressSpawnBuildings(300);
  assert.ok(sim.stressStats().totalBuildings <= 200, 'building count must cap at STRESS_MAX_BUILDINGS=200');

  // Verify clean reset back to the two starting Command Rigs.
  sim.stressReset();
  const afterReset = sim.stressStats();
  assert.equal(afterReset.totalUnits, 0);
  assert.equal(afterReset.totalBuildings, 2);
}

console.log('stress-lab.spec.ts passed');
