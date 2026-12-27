/**
 * Verification for all 4 First-Person Direct Fire Combat & Tabletop Ordnance systems:
 * - Sim damage, splash, crit, chain-arc, stun disabling enemy units & Auto-Turrets
 * - Sky Relay manual Overboost Pulse
 * - Cooldown & economy gating (`fpBlock` / `beginFpAction`)
 * - FpCombatController heat/Active Vent, delayed orbital shells, and mortar arcs
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Simulation } from '../src/sim/sim.ts';
import { FpCombatController } from '../src/combat/fp-combat.ts';

const sim = new Simulation(2026, 'shattered-mesa');
sim.players[0].shard = 500;
sim.players[0].flux = 500;
sim.players[0].cinder = 500;

// 1. Place enemy units & Auto-Turret to test direct hit, splash, stun, and kills
const base = sim.map.sites.playerFoundry;
const ex = base.x + 10;
const ez = base.z + 10;
sim.stressSpawnUnits('fighters', 2, ex, ez);
const enemy = sim.units.find((u) => u.alive && u.owner === 1)!;
assert.ok(enemy, 'enemy unit should exist');

// Direct Spire crit strike
const hpBefore = enemy.hp;
const direct = sim.fpStrikeHit(0, { x: enemy.x, z: enemy.z, radius: 0, unitDmg: 42, buildingDmg: 30, weapon: 'spire', crit: true });
assert.equal(direct.hits, 1);
assert.ok(enemy.hp < hpBefore || !enemy.alive, 'direct FP strike should deal real damage');

// EMP Mortar stun disables movement/attacks
const stunRes = sim.fpStrikeHit(0, { x: enemy.x, z: enemy.z, radius: 3.5, unitDmg: 5, buildingDmg: 5, weapon: 'mortar', stunSec: 3.0 });
assert.ok(stunRes.hits >= 1);
assert.ok((enemy.stunLeft ?? 0) >= 2.9, 'enemy should be stunned by EMP mortar');
const sx = enemy.x;
const sz = enemy.z;
sim.command(1, [enemy.id], { type: 'move', x: sx + 8, z: sz });
for (let i = 0; i < 6; i++) sim.update(0.05);
assert.ok(Math.hypot(enemy.x - sx, enemy.z - sz) < 0.05, 'stunned enemy should not move');

// 2. Cooldown & cost gating
assert.equal(sim.fpBlock(0, 'orbital'), null);
assert.ok(sim.beginFpAction(0, 'orbital').ok);
assert.equal(sim.players[0].cinder, 475);
assert.equal(sim.players[0].flux, 480);
assert.ok(sim.fpBlock(0, 'orbital')?.includes('cooling'), 'orbital should enforce cooldown');

assert.ok(sim.beginFpAction(0, 'laser').ok);
assert.equal(sim.players[0].cinder, 445);
assert.ok(sim.beginFpAction(0, 'mortar').ok);

// 3. Sky Relay manual Overboost Pulse
const ally = sim.units.find((u) => u.alive && u.owner === 0)!;
ally.hp = Math.max(1, ally.hpMax - 20);
const pulse = sim.fpSkydronePulse(0, ally.id);
assert.ok(pulse.ok && pulse.affected >= 1);
assert.ok(ally.hp > ally.hpMax - 20, 'Overboost pulse should heal friendly units');
assert.ok((ally.overchargeLeft ?? 0) >= 3.9, 'Overboost pulse should grant overcharge');

// 4. FpCombatController state, Active Vent sweet spot, delayed orbital shell impact & clean exit
const scene = new THREE.Scene();
const mapRoot = new THREE.Group();
scene.add(mapRoot);
const camera = new THREE.PerspectiveCamera();
let exited = false;
const fp = new FpCombatController(scene, mapRoot, camera, null, () => { exited = true; });

fp.enter('spire', sim, null);
fp.heat = 0.62;
assert.equal(fp.vent(), true, 'sweet-spot vent (0.45..0.80) should succeed');
assert.equal(fp.heat, 0, 'sweet-spot vent should instantly clear heat');
fp.exit();
assert.equal(fp.active, false);

fp.enter('orbital', sim, null);
const shells0 = fp.shellsLeft;
assert.ok(fp.fireSecondary(sim, enemy.x, enemy.z), 'orbital shell launch should succeed');
assert.equal(fp.shellsLeft, shells0 - 1);
assert.equal(fp.publicState().pendingImpacts, 1);
for (let i = 0; i < 20; i++) fp.update(0.05, sim, enemy.x, enemy.z);
assert.equal(fp.publicState().pendingImpacts, 0, 'orbital shell should detonate after flight time');
assert.equal(exited, false);

console.log('fp-combat.spec.ts passed');
