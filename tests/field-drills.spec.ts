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

// 4. All 6 new procedural field tool demo props build cleanly
for (const tool of ['field-cutter', 'field-charge', 'field-scoop', 'field-collar', 'field-mallet', 'field-torch']) {
  const g = spawnProp(tool, null);
  assert(g.children.length >= 2, `${tool} has multi-part geometry`);
  disposeTree(g);
}

console.log('field drill checks passed');
