import * as THREE from 'three';
import { Simulation } from '../src/sim/sim.ts';
import {
  drillForLandmark,
  FIELD_DRILL_CATALOG,
  fieldDrillMeta,
  isFieldDrillId,
} from '../src/training/field-catalog.ts';
import { createFieldScene } from '../src/training/field-scene.ts';
import { spawnProp, disposeTree } from '../src/training/props.ts';
import type { HandSample } from '../src/training/carry.ts';

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`Field drill check failed: ${msg}`);
}

// 1. Catalog integrity
assert(FIELD_DRILL_CATALOG.length === 10, 'exactly 10 field drills');
const seen = new Set<string>();
for (const d of FIELD_DRILL_CATALOG) {
  assert(!seen.has(d.id), `unique id ${d.id}`);
  seen.add(d.id);
  assert(isFieldDrillId(d.id), `isFieldDrillId ${d.id}`);
  assert(fieldDrillMeta(d.id)?.title === d.title, `lookup ${d.id}`);
  assert(d.duration > 0 && d.duration <= 20, `${d.id} duration <= 20s`);
}
assert(drillForLandmark('sun-basin') === 'field-tap-vent', 'caldera landmark -> vent');
assert(drillForLandmark('shattered-mesa') === 'field-pop-rivets', 'fracture landmark -> rivets');
assert(drillForLandmark('frost-rift') === 'field-tune-dish', 'rime landmark -> dish');

// 2. All 10 Simulation payoffs
const sim = new Simulation(1979);
const bloom = sim.features.find((f) => f.kind === 'bloom');
assert(!!bloom, 'map has bloom');
const nodesBefore = sim.nodes.length;
const cut = sim.applyFieldDrill(0, 'field-cut-bloom', 'feature', bloom!.id, bloom!.cx + 0.5, bloom!.cz + 0.5, 100);
assert(cut.ok && !bloom!.active && sim.nodes.length >= nodesBefore, 'cut-bloom clears bloom and exposes vein');

const charge = sim.applyFieldDrill(0, 'field-plant-charges', 'node', 100, 14, 14, 100);
assert(charge.ok, 'plant-charges succeeds');

const s0 = sim.players[0].shard;
const dig = sim.applyFieldDrill(0, 'field-dig-cache', 'node', 101, 12, 12, 75);
assert(dig.ok && sim.players[0].shard >= s0 + 55 && sim.fieldGatherBoostUntil[0] > sim.time, 'dig-cache grants resources and gather boost');

const f0 = sim.players[0].flux;
const vent = sim.applyFieldDrill(0, 'field-tap-vent', 'landmark', 1, 10, 10, 60);
assert(vent.ok && sim.fuelGeysers.length === 1, 'tap-vent spawns fuel geyser');
for (let i = 0; i < 40; i++) sim.update(0.05);
assert(sim.players[0].flux > f0 + 15, 'fuel geyser streams flux over time');

const cipher = sim.applyFieldDrill(0, 'field-cipher-relic', 'obelisk', 1, 20, 20, 100);
assert(cipher.ok && sim.obelisk.owner === 0 && sim.obelisk.charge >= 0.4, 'cipher-relic surges fusion core');

const wardenFeat = sim.features.find((f) => f.kind === 'warden');
assert(!!wardenFeat, 'map has dormant warden');
const wardensBefore = sim.units.filter((u) => u.owner === 0 && u.kind === 'warden').length;
const splice = sim.applyFieldDrill(0, 'field-splice-warden', 'feature', wardenFeat!.id, wardenFeat!.cx + 0.5, wardenFeat!.cz + 0.5, 100);
assert(splice.ok && sim.units.filter((u) => u.owner === 0 && u.kind === 'warden').length === wardensBefore + 1, 'splice-warden spawns live friendly warden');

sim.doctrinePowerCooldown[0] = 40;
const rivets = sim.applyFieldDrill(0, 'field-pop-rivets', 'landmark', 2, 15, 15, 80);
assert(rivets.ok && sim.doctrinePowerCooldown[0] <= 20, 'pop-rivets reduces doctrine cooldown');

const unlinked = sim.tethers.find((b) => !b.linked);
assert(!!unlinked, 'map has unlinked tether bridge');
const weld = sim.applyFieldDrill(0, 'field-weld-tether', 'tether', unlinked!.id, unlinked!.ax, unlinked!.az, 100);
assert(weld.ok && unlinked!.linked, 'weld-tether links bridge free');

const tunnel = sim.spawnBroodTunnel(14, 14, 20);
const stakes = sim.applyFieldDrill(0, 'field-seismic-stakes', 'tunnel', tunnel.id, tunnel.x, tunnel.z, 90);
assert(stakes.ok && !tunnel.active, 'seismic-stakes collapses brood tunnel');

const flaresBefore = sim.scanFlares.length;
const dish = sim.applyFieldDrill(0, 'field-tune-dish', 'landmark', 3, 18, 18, 70);
assert(dish.ok && sim.scanFlares.length === flaresBefore + 1, 'tune-dish adds wide scan flare');

// Incomplete score rejected
const fail = sim.applyFieldDrill(0, 'field-dig-cache', 'node', 999, 10, 10, 0);
assert(!fail.ok, 'score < 20 rejected');

// 3. All 10 FieldScene 3D implementations instantiate and respond to simulated HandSample
for (const d of FIELD_DRILL_CATALOG) {
  const scene = createFieldScene(d.id, 'frost-rift');
  const anchors = scene.demoAnchors();
  assert(anchors.from && anchors.to, `${d.id} demo anchors`);
  const before = scene.snapshot();
  assert(before.length >= 2, `${d.id} snapshot items`);
  // Touch the first socket with a simulated active hand to verify interaction wiring
  const sock = before.find((p) => p.role === 'socket');
  if (sock) {
    const hand: HandSample = {
      id: 'test',
      hand: 'right',
      position: new THREE.Vector3(sock.x, sock.y, sock.z),
      grabDown: true,
      grabHeld: true,
      releaseDown: false,
    };
    scene.update(0.05, [hand], 1, d.duration);
  }
  const evs = scene.drainEvents();
  for (const ev of evs) {
    if (ev.kind === 'score') {
      assert(typeof ev.fieldCue === 'string' && ev.fieldCue.length > 0, `${d.id} emits fieldCue`);
    }
  }
  scene.dispose();
}

// 4. All 7 procedural field tool demo props build cleanly (incl. field-lead for Splice Warden)
for (const tool of ['field-cutter', 'field-charge', 'field-scoop', 'field-collar', 'field-mallet', 'field-torch', 'field-lead']) {
  const g = spawnProp(tool, null);
  assert(g.children.length >= 2, `${tool} has multi-part geometry`);
  disposeTree(g);
}

// 4b. Cut Bulkhead hatch stays bolted stationary (does not spin)
{
  const sRiv = createFieldScene('field-pop-rivets', 'shattered-mesa');
  for (let i = 0; i < 10; i++) sRiv.update(0.05, [], i * 0.05, 15);
  const hatch = sRiv.root.getObjectByName('rivet-hatch');
  assert(!!hatch, 'rivet-hatch exists');
  assert(hatch!.rotation.y === 0, `rivet-hatch stays stationary (rotY=${hatch!.rotation.y})`);
  sRiv.dispose();
}

// 5. Plant Charges regression checks: tilted dragPlane, return-to-home, lost VR hand, full cycle, world-to-local
{
  assert(fieldDrillMeta('field-plant-charges')?.dragPlane === 'tilted', 'plant-charges uses tilted dragPlane');

  // 5a. Dropping charge-0 far off-target clears holder and glides it back home
  const sDrop = createFieldScene('field-plant-charges', 'shattered-mesa');
  const ch0Home = sDrop.snapshot().find((p) => p.id === 'charge-0')!;
  const homeVec = new THREE.Vector3(ch0Home.x, ch0Home.y, ch0Home.z);
  const grab: HandSample = { id: 'h1', hand: 'right', position: homeVec.clone(), grabDown: true, grabHeld: true, releaseDown: false };
  sDrop.update(0.05, [grab], 1, 15);
  assert(sDrop.snapshot().find((p) => p.id === 'charge-0')!.held, 'charge-0 grabbed');
  const far: HandSample = { id: 'h1', hand: 'right', position: new THREE.Vector3(-0.78, 1.55, -0.78), grabDown: false, grabHeld: true, releaseDown: false };
  for (let i = 0; i < 6; i++) sDrop.update(0.05, [far], 1.1 + i * 0.05, 15);
  const dragged = sDrop.snapshot().find((p) => p.id === 'charge-0')!;
  assert(dragged.z >= -0.641, `charge kept in front of boulder face (z=${dragged.z})`);
  const rel: HandSample = { id: 'h1', hand: 'right', position: new THREE.Vector3(-0.78, 1.55, -0.78), grabDown: false, grabHeld: false, releaseDown: true };
  sDrop.update(0.05, [rel], 1.5, 15);
  assert(!sDrop.snapshot().find((p) => p.id === 'charge-0')!.held, 'charge-0 released');
  for (let i = 0; i < 16; i++) sDrop.update(0.05, [], 1.6 + i * 0.05, 15);
  const returned = sDrop.snapshot().find((p) => p.id === 'charge-0')!;
  assert(homeVec.distanceTo(new THREE.Vector3(returned.x, returned.y, returned.z)) < 0.02, 'charge-0 returned home after drop');
  sDrop.dispose();

  // 5b. Lost VR hand clears holder and returns charge-0 home
  const sLost = createFieldScene('field-plant-charges', 'shattered-mesa');
  const chLostHome = sLost.snapshot().find((p) => p.id === 'charge-0')!;
  const lostHomeVec = new THREE.Vector3(chLostHome.x, chLostHome.y, chLostHome.z);
  sLost.update(0.05, [{ id: 'vr:0', hand: 'left', position: lostHomeVec.clone(), grabDown: true, grabHeld: true, releaseDown: false }], 1, 15);
  sLost.update(0.05, [{ id: 'vr:0', hand: 'left', position: new THREE.Vector3(0.45, 1.5, -0.4), grabDown: false, grabHeld: true, releaseDown: false }], 1.05, 15);
  assert(sLost.snapshot().find((p) => p.id === 'charge-0')!.held, 'vr hand holds charge-0');
  for (let i = 0; i < 16; i++) sLost.update(0.05, [], 1.1 + i * 0.05, 15);
  const afterLost = sLost.snapshot().find((p) => p.id === 'charge-0')!;
  assert(!afterLost.held, 'lost VR hand clears holder');
  assert(lostHomeVec.distanceTo(new THREE.Vector3(afterLost.x, afterLost.y, afterLost.z)) < 0.02, 'charge-0 returns home after lost VR hand');
  sLost.dispose();

  // 5c. Full 3-charge + detonator cycle scores 100 and resets wave cleanly
  const sFull = createFieldScene('field-plant-charges', 'shattered-mesa');
  for (let i = 0; i < 3; i++) {
    const ch = sFull.snapshot().find((p) => p.id === `charge-${i}`)!;
    const seam = sFull.snapshot().find((p) => p.id === `seam-${i}`)!;
    sFull.update(0.05, [{ id: 'p', hand: 'right', position: new THREE.Vector3(ch.x, ch.y, ch.z), grabDown: true, grabHeld: true, releaseDown: false }], 1 + i, 15);
    const seamPos = new THREE.Vector3(seam.x, seam.y, seam.z);
    for (let k = 0; k < 5; k++) {
      sFull.update(0.05, [{ id: 'p', hand: 'right', position: seamPos.clone(), grabDown: false, grabHeld: true, releaseDown: false }], 1.1 + i + k * 0.05, 15);
    }
    sFull.update(0.05, [{ id: 'p', hand: 'right', position: seamPos.clone(), grabDown: false, grabHeld: false, releaseDown: true }], 1.5 + i, 15);
  }
  assert(sFull.score === 60, `3 charges planted score=60 (got ${sFull.score})`);
  const det = sFull.snapshot().find((p) => p.id === 'detonator')!;
  sFull.update(0.05, [{ id: 'p', hand: 'right', position: new THREE.Vector3(det.x, det.y, det.z), grabDown: true, grabHeld: true, releaseDown: false }], 5, 15);
  assert(sFull.score === 100, `detonator completes cycle score=100 (got ${sFull.score})`);
  const resetCharges = sFull.snapshot().filter((p) => p.id.startsWith('charge-'));
  assert(resetCharges.length === 3 && resetCharges.every((c) => !c.filled), 'all 3 charges reset cleanly for wave 2');
  sFull.dispose();

  // 5d. World-space VR room offset still grabs and plants a charge
  const sVr = createFieldScene('field-plant-charges', 'shattered-mesa');
  const offset = new THREE.Vector3(4, 0, -3);
  sVr.root.position.copy(offset);
  sVr.root.updateMatrixWorld(true);
  const chVr = sVr.snapshot().find((p) => p.id === 'charge-0')!;
  const seamVr = sVr.snapshot().find((p) => p.id === 'seam-0')!;
  sVr.update(0.05, [{ id: 'vr:1', hand: 'right', position: new THREE.Vector3(chVr.x, chVr.y, chVr.z).add(offset), grabDown: true, grabHeld: true, releaseDown: false }], 1, 15);
  const seamWorld = new THREE.Vector3(seamVr.x, seamVr.y, seamVr.z).add(offset);
  for (let k = 0; k < 5; k++) {
    sVr.update(0.05, [{ id: 'vr:1', hand: 'right', position: seamWorld.clone(), grabDown: false, grabHeld: true, releaseDown: false }], 1.1 + k * 0.05, 15);
  }
  assert(sVr.score >= 20, `world-space offset plants charge (score=${sVr.score})`);
  sVr.dispose();
}

// 6. Cap & Tap Vent regression checks: handle stays locked to valve hinge arc and scores cleanly
{
  const sValve = createFieldScene('field-tap-vent', 'sun-basin');
  const hinge = new THREE.Vector3(0.28, 1.34, -0.55);
  const leverStart = sValve.snapshot().find((p) => p.id === 'valve-lever')!;
  sValve.update(0.05, [{ id: 'h', hand: 'right', position: new THREE.Vector3(leverStart.x, leverStart.y, leverStart.z), grabDown: true, grabHeld: true, releaseDown: false }], 1, 15);
  for (let k = 0; k < 8; k++) {
    sValve.update(0.05, [{ id: 'h', hand: 'right', position: new THREE.Vector3(-0.6, 1.24, -0.2), grabDown: false, grabHeld: true, releaseDown: false }], 1.1 + k * 0.05, 15);
    const cur = sValve.snapshot().find((p) => p.id === 'valve-lever')!;
    assert(Math.abs(cur.x - 0.28) < 0.005, `valve lever stays pinned to x=0.28 (got ${cur.x})`);
    assert(cur.y >= 1.22 - 0.001 && cur.y <= 1.46 + 0.001, `valve lever y clamped (got ${cur.y})`);
    const armDist = hinge.distanceTo(new THREE.Vector3(cur.x, cur.y, cur.z));
    assert(Math.abs(armDist - 0.13) < 0.005, `valve lever stays on hinge arc r=0.13 (got ${armDist})`);
  }
  sValve.update(0.05, [{ id: 'h', hand: 'right', position: new THREE.Vector3(0.28, 1.24, -0.46), grabDown: false, grabHeld: false, releaseDown: true }], 1.6, 15);

  // Cap vent with collar (+30), then pump lever down (+25)
  const collar = sValve.snapshot().find((p) => p.id === 'collar')!;
  const seat = sValve.snapshot().find((p) => p.id === 'vent-seat')!;
  sValve.update(0.05, [{ id: 'h', hand: 'right', position: new THREE.Vector3(collar.x, collar.y, collar.z), grabDown: true, grabHeld: true, releaseDown: false }], 2, 15);
  const seatPos = new THREE.Vector3(seat.x, seat.y, seat.z);
  for (let k = 0; k < 5; k++) {
    sValve.update(0.05, [{ id: 'h', hand: 'right', position: seatPos.clone(), grabDown: false, grabHeld: true, releaseDown: false }], 2.1 + k * 0.05, 15);
  }
  assert(sValve.score === 30, `collar caps vent score=30 (got ${sValve.score})`);
  for (let i = 0; i < 16; i++) sValve.update(0.05, [], 2.5 + i * 0.05, 15);
  const leverTop = sValve.snapshot().find((p) => p.id === 'valve-lever')!;
  sValve.update(0.05, [{ id: 'h', hand: 'right', position: new THREE.Vector3(leverTop.x, leverTop.y, leverTop.z), grabDown: true, grabHeld: true, releaseDown: false }], 4, 15);
  for (let k = 0; k < 8; k++) {
    sValve.update(0.05, [{ id: 'h', hand: 'right', position: new THREE.Vector3(0.28, 1.22, -0.46), grabDown: false, grabHeld: true, releaseDown: false }], 4.1 + k * 0.05, 15);
  }
  assert(sValve.score >= 55, `pumping capped valve scores >=55 (got ${sValve.score})`);
  sValve.dispose();
}

console.log('field drill checks passed');
