import { CAMPAIGN_TRIALS, evaluateTrial } from '../src/sim/campaign.ts';
import {
  BARRAGE_BUILDING_DMG,
  BARRAGE_UNIT_DMG,
  DOCTRINE_POWER_COOLDOWN,
  doctrinePowerFor,
  doctrinePowerLabel,
  DOME_RADIUS,
  VARN_SPEED_BONUS,
} from '../src/sim/phase4.ts';
import { Simulation } from '../src/sim/sim.ts';

let failed = 0;

function check(cond: boolean, message: string): void {
  if (!cond) {
    failed++;
    console.error('FAIL', message);
  }
}

// 1. Breach doctrine -> Rail Barrage orbital strike
{
  const sim = new Simulation(1979, 'shattered-mesa');
  sim.players[0].shard = 800;
  sim.players[0].flux = 400;
  sim.players[0].cinder = 400;
  check(sim.doctrinePowerBlock(0) === 'Needs a finished Armory.', 'doctrine power blocked without Armory');
  const spot = sim.findBuildSite(0, 'armory', 8, 8)!;
  const arm = sim.buildingById(sim.place(0, 'armory', spot.x, spot.z).id!)!;
  arm.buildLeft = 0;
  check(sim.doctrinePowerBlock(0) === 'Choose a doctrine first.', 'doctrine power blocked before doctrine lock');

  sim.chooseKiln(0, 'lance');
  check(doctrinePowerFor('lance') === 'barrage' && doctrinePowerLabel('lance') === 'Rail Barrage', 'Breach maps to Rail Barrage');

  const foeRig = sim.buildings.find((b) => b.owner === 1 && b.kind === 'foundry')!;
  const foeUnit = sim.units.find((u) => u.owner === 1 && u.alive)!;
  foeUnit.x = foeRig.cx + 1.5;
  foeUnit.z = foeRig.cz + 1.5;
  const rigHpBefore = foeRig.hp;
  const unitHpBefore = foeUnit.hp;

  const res = sim.castDoctrinePower(0, foeRig.cx + 1.5, foeRig.cz + 1.5);
  check(res.ok && res.kind === 'barrage', 'Breach casts Rail Barrage');
  check(sim.stats.doctrinePowersCast[0] === 1, 'doctrinePowersCast increments');
  check(sim.doctrinePowerCooldown[0] === DOCTRINE_POWER_COOLDOWN, 'doctrine power starts cooldown');
  check(foeRig.hp <= rigHpBefore - BARRAGE_BUILDING_DMG + 0.1, 'Rail Barrage damages enemy hall');
  check(!foeUnit.alive || foeUnit.hp <= unitHpBefore - BARRAGE_UNIT_DMG + 0.1, 'Rail Barrage damages enemy unit');
  check(sim.events.some((ev) => ev.type === 'railBarrage' && ev.hits >= 2), 'railBarrage event records hits');
  check(!sim.castDoctrinePower(0, 10, 10).ok, 'cooldown blocks immediate recast');
}

// 2. Bulwark doctrine -> Aegis Dome protection + mending
{
  const sim = new Simulation(1979, 'shattered-mesa');
  sim.players[0].shard = 800;
  sim.players[0].flux = 400;
  sim.players[0].cinder = 400;
  const spot = sim.findBuildSite(0, 'armory', 8, 8)!;
  const arm = sim.buildingById(sim.place(0, 'armory', spot.x, spot.z).id!)!;
  arm.buildLeft = 0;
  sim.chooseKiln(0, 'plate');
  check(doctrinePowerFor('plate') === 'dome' && doctrinePowerLabel('plate') === 'Aegis Dome', 'Bulwark maps to Aegis Dome');

  const rig = sim.buildings.find((b) => b.owner === 0 && b.kind === 'foundry')!;
  const res = sim.castDoctrinePower(0, rig.cx + 1.5, rig.cz + 1.5);
  check(res.ok && res.kind === 'dome' && sim.aegisDomes.length === 1, 'Bulwark deploys Aegis Dome');
  check(sim.aegisDomes[0]!.radius === DOME_RADIUS, 'Aegis Dome uses full protective radius');

  const hpBeforeHit = rig.hp;
  sim.debugDamage(rig.id, 100);
  const taken = hpBeforeHit - rig.hp;
  check(Math.abs(taken - 65) < 0.5, `Aegis Dome reduces damage by 35% (took ${taken.toFixed(1)})`);

  for (let i = 0; i < 40; i++) sim.update(0.05); // 2s healing
  check(rig.hp > hpBeforeHit - 65 + 30, 'Aegis Dome mends friendly buildings inside');
}

// 3. Three-way faction balance (Varn speed bonus vs Aegis pylon resilience)
{
  const varnSim = new Simulation(1979, 'shattered-mesa');
  varnSim.rival = 'varn';
  const aegisSim = new Simulation(1979, 'shattered-mesa');
  aegisSim.rival = 'aegis';
  const vUnit = varnSim.units.find((u) => u.owner === 1 && u.kind === 'courier')!;
  const aUnit = aegisSim.units.find((u) => u.owner === 1 && u.kind === 'courier')!;
  check(
    Math.abs(varnSim.effectiveSpeed(vUnit) / aegisSim.effectiveSpeed(aUnit) - VARN_SPEED_BONUS) < 0.01,
    'Varn Brood units move faster than Aegis Wardens',
  );
  const aRig = aegisSim.buildings.find((b) => b.owner === 1 && b.kind === 'foundry')!;
  const vRig = varnSim.buildings.find((b) => b.owner === 1 && b.kind === 'foundry')!;
  const aBefore = aRig.hp;
  const vBefore = vRig.hp;
  aegisSim.debugDamage(aRig.id, 100);
  varnSim.debugDamage(vRig.id, 100);
  check(aBefore - aRig.hp < vBefore - vRig.hp, 'Aegis structures gain pylon shield resilience');
}

// 4. Rewritten 5-trial campaign matches approved Shattered Frontier outline
{
  check(CAMPAIGN_TRIALS[0]!.title.includes('First Landing'), 'Trial I is First Landing');
  check(CAMPAIGN_TRIALS[1]!.title.includes('Two Doctrines'), 'Trial II is Two Doctrines');
  check(CAMPAIGN_TRIALS[2]!.title.includes('Bridge the Shards'), 'Trial III is Bridge the Shards');
  check(CAMPAIGN_TRIALS[3]!.title.includes('Quarantine Wakes') && CAMPAIGN_TRIALS[3]!.rival === 'aegis', 'Trial IV faces Aegis Wardens');
  check(CAMPAIGN_TRIALS[4]!.title.includes('Core Shard') && CAMPAIGN_TRIALS[4]!.rival === 'aegis', 'Trial V faces Aegis commander');

  const t3 = CAMPAIGN_TRIALS[2]!;
  const sim3 = new Simulation(t3.seed, t3.mapId);
  const latched3 = new Set<string>();
  sim3.linkTether(0, sim3.tethers[0]!.id);
  const res3 = evaluateTrial(t3, sim3, latched3);
  check(res3.find((o) => o.id === 'link-tether')?.done === true, 'Trial III tracks linking a tether bridge');
}

if (failed) {
  console.error(`${failed} phase 4 check(s) failed`);
  process.exit(1);
}
console.log('phase 4 sim checks passed');
