import {
  biomeFeatureStyle,
  BUILDING_STATS,
  isRelicKind,
  RESOURCE_LABEL,
  UNIT_STATS,
  type GuildLivery,
  type MapId,
} from './sim/defs.ts';
import { AI_TEMPERAMENT_LABEL, type AiTemperament } from './sim/ai.ts';
import type { Simulation } from './sim/sim.ts';
import type { Battlefield } from './render/view.ts';
import type { Hud } from './ui/hud.ts';
import type { CuePlace, Sfx } from './audio/sfx.ts';
import type { HapticReason } from './audio/haptics.ts';
import { factionName, factionShort, skinForOwner, weaponVoice, type RivalId } from './theme/frontier.ts';
import { doctrinePowerShort } from './sim/phase4.ts';
import { nextTrial, recordTrialClear, type CampaignTrial } from './sim/campaign.ts';
import { circuitProgress, recordBiomeWin, recordDailyWin, recordHoldoutWave } from './ui/settings.ts';

export interface MatchEventContext {
  sim: Simulation;
  view: Battlefield;
  hud: Hud;
  sfx: Sfx;
  liveries: [GuildLivery, GuildLivery];
  aiTemperament: AiTemperament;
  mapId: MapId;
  activeDailyDate: string | null;
  activeTrial: CampaignTrial | null;
  lastCombatTagAt: number;
  hasSelection: () => boolean;
  selectEntity: (id: number) => void;
  note: (msg: string) => void;
  feel: (reason: HapticReason, hand?: 'left' | 'right' | 'none') => void;
  cueAt: (x: number, z: number) => CuePlace;
  nearestHandToMap: (x: number, z: number) => 'left' | 'right' | 'none';
}

function tracerColor(skin: 'redline' | 'varn' | 'aegis', voice: string): string {
  if (skin === 'varn') return voice === 'melee' ? '#c6ff4a' : '#7dff9a';
  if (skin === 'aegis') return '#f0c56a';
  if (voice === 'rail') return '#9ef5ff';
  if (voice === 'siege') return '#ffb84d';
  return '#ff5a3c';
}

function rivalHornColor(rival: RivalId): string {
  return rival === 'aegis' ? '#f0c56a' : '#7dff9a';
}

/** Drain simulation events into VFX, spatial audio, haptics, HUD notes, and progression hooks. */
export function drainMatchEvents(ctx: MatchEventContext): number {
  let lastCombatTagAt = ctx.lastCombatTagAt;
  const { sim, view, hud, sfx } = ctx;
  for (const event of sim.events) {
    if (event.type === 'attack') {
      const visible =
        event.owner === 0 ||
        sim.cellVisible(0, event.x, event.z) ||
        sim.cellVisible(0, event.tx, event.tz);
      if (visible) {
        if (event.tag && !event.secondary && sim.time - lastCombatTagAt >= 1.1) {
          lastCombatTagAt = sim.time;
          const tagColor =
            event.tag === 'SIEGE!'
              ? '#b48cff'
              : event.tag === 'CHAIN!'
                ? '#7dff9b'
                : event.tag === 'COMBO!'
                  ? '#7ef0e4'
                  : '#ffe066';
          view.addCallout(event.tx, event.tz, event.tag, tagColor);
        }
        const skin = event.kind === 'warden' ? 'aegis' : skinForOwner(event.owner, sim.rival, sim.playerFaction);
        const voice = weaponVoice(event.kind, skin);
        const tracer = tracerColor(skin, voice);
        const pts = view.getAttackPoints(
          event.unitId,
          event.targetId,
          event.kind,
          event.x,
          event.z,
          event.tx,
          event.tz,
        );
        const [px, py, pz] = pts.primary;
        const [tx, ty, tz] = pts.target;

        if (event.kind === 'courier') {
          // Rigger B — rotary plasma saw-cutter: short fiery plasma cutting arc + metal spark shower
          const sawColor = event.focused ? '#ffe066' : '#ff9c38';
          view.addMuzzle(px, pz, '#ffae3b', { yOverride: py, scale: 0.95, groundRing: false });
          view.addBeam(px, pz, tx, tz, event.owner, false, skin, {
            sy: py,
            ty,
            colorOverride: sawColor,
            thickScale: 0.55,
            maxLife: 0.13,
          });
          view.addWave(tx, tz, 0.38, sawColor, 0.18);
          view.addBurst(tx, tz, 7, '#ffc254', 2.4, 0.42);
          view.addBurst(tx, tz, 4, '#fff2c4', 2.0, 0.28);
          sfx.shot(ctx.cueAt(tx, tz), 'melee');
          if (event.owner === 0) ctx.feel('hit');
        } else if (event.kind === 'dart') {
          // Rifle Trooper B — pulse rifle: crisp 3-round staggered tracer volley from barrel tip
          const kiln = sim.kilnOf(event.owner);
          const ox = tz - pz;
          const oz = -(tx - px);
          const oLen = Math.hypot(ox, oz) || 1;
          const rx = (ox / oLen) * 0.08;
          const rz = (oz / oLen) * 0.08;
          view.addMuzzle(px, pz, tracer, { yOverride: py, scale: 0.9, groundRing: false });
          view.addBolt(px, pz, tx, tz, event.owner, !!event.focused, kiln, skin, {
            sy: py,
            ty,
            maxLife: 0.18,
          });
          view.addBolt(px + rx, pz + rz, tx + rx * 0.6, tz + rz * 0.6, event.owner, !!event.focused, kiln, skin, {
            sy: py + 0.03,
            ty,
            thickScale: 0.72,
            maxLife: 0.23,
          });
          view.addBurst(tx, tz, 6, tracer, 2.4, 0.38);
          if (event.focused) view.addWave(tx, tz, 0.44, '#ffe066', 0.18);
          sfx.shot(ctx.cueAt(tx, tz), voice);
          if (event.owner === 0) ctx.feel('hit');
        } else if (event.kind === 'rampart') {
          // Bulwark B — right-arm pneumatic pile-bunker ram: fiery blast + short kinetic streak + shockwaves
          const ramColor = event.focused ? '#ffe066' : '#ff9838';
          view.addMuzzle(px, pz, ramColor, { yOverride: py, scale: 1.25, groundRing: false });
          view.addBeam(px, pz, tx, tz, event.owner, false, skin, {
            sy: py,
            ty,
            colorOverride: '#ffbe5c',
            thickScale: 0.9,
            maxLife: 0.12,
          });
          view.addWave(tx, tz, 0.95, ramColor, 0.26);
          view.addWave(tx, tz, 0.45, '#fff4dc', 0.16);
          view.addBurst(tx, tz, 9, ramColor, 2.6, 0.55);
          sfx.shot(ctx.cueAt(tx, tz), 'melee');
          if (event.owner === 0) ctx.feel('hit');
        } else if (event.kind === 'prism') {
          // Railgun B — twin-rail violet plasma lance (defensive spire turret keeps its own tracer color)
          const isRailgunUnit = event.unitId !== undefined;
          const beamColor =
            isRailgunUnit && skin !== 'varn'
              ? event.secondary
                ? '#f0dcff'
                : '#c98cff'
              : tracer;
          const muzzleColor = isRailgunUnit && skin !== 'varn' ? '#e2b8ff' : tracer;
          view.addBeam(
            event.secondary ? event.x : px,
            event.secondary ? event.z : pz,
            tx,
            tz,
            event.owner,
            !!event.secondary,
            skin,
            {
              sy: event.secondary ? undefined : py,
              ty,
              colorOverride: beamColor,
              thickScale: event.secondary ? 0.85 : 1.15,
            },
          );
          view.addWave(tx, tz, event.secondary ? 0.48 : 0.78, beamColor, 0.26);
          view.addBurst(tx, tz, event.secondary ? 5 : 10, beamColor, 2.4, 0.58);
          if (!event.secondary) {
            view.addMuzzle(px, pz, muzzleColor, { yOverride: py, scale: 1.15, groundRing: false });
            sfx.shot(ctx.cueAt(tx, tz), 'rail');
          }
        } else if (event.kind === 'warden') {
          // Aegis Warden B — twin emerald-jade crystalline forearm lances
          const left = pts.left ?? [px - 0.14, py, pz];
          const right = pts.right ?? [px + 0.14, py, pz];
          const jadePrimary = event.focused ? '#ffe89c' : '#52f5a6';
          const jadeAlt = '#b8ffe0';
          view.addMuzzle(left[0], left[2], jadePrimary, { yOverride: left[1], scale: 0.9, groundRing: false });
          view.addMuzzle(right[0], right[2], jadeAlt, { yOverride: right[1], scale: 0.9, groundRing: false });
          view.addBeam(left[0], left[2], tx, tz, event.owner, false, 'aegis', {
            sy: left[1],
            ty,
            colorOverride: jadePrimary,
            thickScale: 0.95,
          });
          view.addBeam(right[0], right[2], tx, tz, event.owner, true, 'aegis', {
            sy: right[1],
            ty,
            colorOverride: jadeAlt,
            thickScale: 0.8,
          });
          view.addWave(tx, tz, 0.8, jadePrimary, 0.28);
          view.addBurst(tx, tz, 9, '#6effb8', 2.5, 0.62);
          sfx.shot(ctx.cueAt(tx, tz), 'crystal');
          if (event.owner === 0) ctx.feel('hit');
        } else if (event.kind === 'bastion') {
          // Siege Mech B — dual underslung demolition rams/cannons + amber geode core shockwave
          const left = pts.left ?? [px - 0.16, py, pz];
          const right = pts.right ?? [px + 0.16, py, pz];
          const slamColor = event.focused ? '#ffe066' : '#ffb84d';
          view.addMuzzle(left[0], left[2], slamColor, { yOverride: left[1], scale: 1.2, groundRing: false });
          view.addMuzzle(right[0], right[2], slamColor, { yOverride: right[1], scale: 1.2, groundRing: false });
          view.addBolt(left[0], left[2], tx, tz, event.owner, !!event.focused, null, skin, {
            sy: left[1],
            ty,
            colorOverride: '#ffb84d',
            thickScale: 1.45,
            maxLife: 0.19,
          });
          view.addBolt(right[0], right[2], tx, tz, event.owner, !!event.focused, null, skin, {
            sy: right[1],
            ty,
            colorOverride: '#ffe08a',
            thickScale: 1.45,
            maxLife: 0.22,
          });
          view.addWave(tx, tz, 2.05, slamColor, 0.42);
          view.addWave(tx, tz, 0.85, '#fff6dc', 0.24);
          view.addScar(tx, tz, 1.5, '#241a18', 130);
          view.addBurst(tx, tz, 16, slamColor, 3.2, 0.95);
          view.addSmoke(tx, tz, 3, '#2b2422', 0.85);
          sfx.shot(ctx.cueAt(tx, tz), 'siege');
        } else if (event.kind === 'skydrone') {
          // Sky Relay B — airborne twin-barrel belly pulse turret diving 3D cyan bolts
          const left = pts.left ?? [px - 0.06, py, pz];
          const right = pts.right ?? [px + 0.06, py, pz];
          const pulseColor = event.focused ? '#ffe066' : '#63f0e4';
          view.addMuzzle(left[0], left[2], pulseColor, { yOverride: left[1], scale: 0.72, groundRing: false });
          view.addMuzzle(right[0], right[2], '#c8fff8', { yOverride: right[1], scale: 0.72, groundRing: false });
          view.addBolt(left[0], left[2], tx, tz, event.owner, !!event.focused, null, skin, {
            sy: left[1],
            ty,
            colorOverride: pulseColor,
            thickScale: 0.85,
            maxLife: 0.18,
          });
          view.addBolt(right[0], right[2], tx, tz, event.owner, !!event.focused, null, skin, {
            sy: right[1],
            ty,
            colorOverride: '#c8fff8',
            thickScale: 0.78,
            maxLife: 0.23,
          });
          view.addBurst(tx, tz, 6, pulseColor, 2.2, 0.42);
          if (event.focused) view.addWave(tx, tz, 0.44, '#ffe066', 0.18);
          sfx.shot(ctx.cueAt(tx, tz), 'ballistic');
          if (event.owner === 0) ctx.feel('hit');
        } else {
          const kiln = sim.kilnOf(event.owner);
          if (event.ranged) {
            view.addBolt(px, pz, tx, tz, event.owner, !!event.focused, kiln, skin, { sy: py, ty });
            view.addMuzzle(px, pz, tracer, { yOverride: py, groundRing: false });
            view.addBurst(tx, tz, 5, tracer, 2.4, 0.4);
          } else {
            view.addBurst(tx, tz, 4, tracer, 1.6, 0.35);
          }
          if (event.focused) view.addWave(tx, tz, 0.44, '#ffe066', 0.18);
          sfx.shot(ctx.cueAt(tx, tz), voice);
          if (event.owner === 0) ctx.feel('hit');
        }
      }
    } else if (event.type === 'focusMark' && event.owner === 0) {
      view.addWave(event.x, event.z, 1.35, '#ff9d73', 0.32);
      view.addCallout(event.x, event.z, 'FOCUS VOLLEY!', '#ffe066');
      sfx.ready();
      ctx.note('Focus mark locked — group volley active');
    } else if (event.type === 'featureClaimed' && event.owner === 0) {
      const fStyle = biomeFeatureStyle(sim.map.mapId, event.kind);
      view.addWave(event.x, event.z, 1.15, fStyle.color, 0.34);
      const callout =
        event.kind === 'warden'
          ? event.mode === 'harvest'
            ? 'AEGIS AWAKENED!'
            : '+60 SHARD'
          : event.kind === 'bloom'
            ? '+25 FLUX'
            : '+35 SHARD';
      view.addCallout(event.x, event.z, callout, fStyle.color);
      sfx.ready();
      const verb = event.mode === 'harvest' ? (event.kind === 'warden' ? 'restored — Aegis Warden joined!' : 'harvested') : 'salvaged';
      ctx.note(`${fStyle.label} ${verb}`);
    } else if (event.type === 'featureReset') {
      if (sim.cellVisible(0, event.x, event.z)) {
        view.addPing(event.x, event.z);
      }
    } else if (event.type === 'death') {
      if (event.owner === 0 || sim.cellVisible(0, event.x, event.z)) {
        const isHall =
          event.kind === 'foundry' ||
          event.kind === 'armory' ||
          event.kind === 'waystation' ||
          event.kind === 'spire';
        const r = isHall ? 2.1 : 0.65;
        const liv = ctx.liveries[event.owner];
        const deadSkin = skinForOwner(event.owner, sim.rival, sim.playerFaction);
        const shardHex = deadSkin === 'varn' ? '#3ddc7a' : deadSkin === 'aegis' ? '#f0c56a' : liv.color;
        const waveHex = deadSkin === 'varn' ? '#7dff9a' : deadSkin === 'aegis' ? '#ffe2a8' : liv.bolt;
        view.addWave(event.x, event.z, r, waveHex, isHall ? 0.42 : 0.32);
        view.addScar(event.x, event.z, isHall ? 2.2 : 0.65, isHall ? '#18141a' : '#262024', isHall ? 180 : 95);
        view.addBurst(event.x, event.z, isHall ? 24 : 8, shardHex, isHall ? 3.8 : 2.3, isHall ? 1.2 : 0.8);
        if (isHall) {
          view.addWave(event.x, event.z, 3.1, '#ff9f66', 0.65);
          view.addSmoke(event.x, event.z, 8, '#261f24', 1.45);
          view.addBurst(event.x, event.z, 12, event.owner === 0 ? liv.lumenHull : liv.umbraHull, 3.2, 1.1);
        }
      }
    } else if (event.type === 'gather' && event.owner === 0) sfx.gather();
    else if (event.type === 'deliver' && event.owner === 0) {
      if (isRelicKind(event.kind)) {
        const color = event.kind === 'prism' ? '#7dff9b' : event.kind === 'geode' ? '#b48cff' : '#ffe066';
        view.addCallout(event.x, event.z, `+1 ${RESOURCE_LABEL[event.kind].toUpperCase()}`, color);
        ctx.note(`Secured ${RESOURCE_LABEL[event.kind]}!`);
        sfx.ready();
      } else {
        const color = event.kind === 'shard' ? '#7ef0e4' : event.kind === 'flux' ? '#ff7ad9' : '#ffb84d';
        view.addCallout(event.x, event.z, `+${event.amount} ${RESOURCE_LABEL[event.kind].slice(0, 6).toUpperCase()}`, color);
      }
    } else if (event.type === 'relicSpawn') {
      ctx.note(`${RESOURCE_LABEL[event.kind]} appeared on the shard!`);
      sfx.relicSpawn(ctx.cueAt(event.x, event.z));
      view.addPing(event.x, event.z);
      view.addCallout(event.x, event.z, `${RESOURCE_LABEL[event.kind].toUpperCase()}!`, '#ffe066');
      view.triggerOrbitalStreak('#ffe066');
    } else if (event.type === 'courierIdle' && event.owner === 0) ctx.note('Rigger idle — assign a resource node');
    else if (event.type === 'contact' && event.owner === 0) view.addContact(event.x, event.z);
    else if (event.type === 'underAttack') {
      view.addContact(event.x, event.z);
      ctx.note(`${factionName(1, sim.rival)} is pressing the claim`);
      sfx.alarm(ctx.cueAt(event.x, event.z));
      ctx.feel('alarm');
    } else if (event.type === 'kilnLit' && event.owner === 0) {
      hud.setDoctrinePowerLabel(doctrinePowerShort(event.fire));
    } else if (event.type === 'kilnLit' && event.owner === 1) {
      const who = factionShort(1, sim.rival).toUpperCase();
      const line =
        event.fire === 'lance'
          ? `${factionName(1, sim.rival)} locked Breach — watch for rifle troops and railguns!`
          : `${factionName(1, sim.rival)} locked Bulwark — brace for the heavy line!`;
      view.addCallout(event.x, event.z, event.fire === 'lance' ? `${who}: BREACH` : `${who}: BULWARK`, '#ff9d73');
      ctx.note(line);
    } else if (event.type === 'aiPush') {
      view.addContact(event.x, event.z);
      view.addPing(event.x, event.z);
      view.addWave(event.x, event.z, 4.6, '#b48cff', 0.85);
      view.addBurst(event.x, event.z, 12, '#b48cff', 2.4, 0.9);
      const who = factionShort(1, sim.rival).toUpperCase();
      const waveTag =
        event.temperament === 'scout'
          ? `${who} RAID ${event.wave}!`
          : event.temperament === 'siege'
            ? `${who} SIEGE ${event.wave}!`
            : `${who} WAVE ${event.wave}!`;
      view.addCallout(event.x, event.z, waveTag, rivalHornColor(sim.rival));
      ctx.note(`${factionName(1, sim.rival)} (${AI_TEMPERAMENT_LABEL[event.temperament]}) launching wave ${event.wave}!`);
      sfx.rivalHorn(ctx.cueAt(event.x, event.z), skinForOwner(1, sim.rival, sim.playerFaction));
      ctx.feel('alarm');
    } else if (event.type === 'obeliskClaimed') {
      const mine = event.owner === 0;
      view.addWave(event.x, event.z, 2.2, mine ? '#ffe066' : '#b48cff', 0.45);
      view.addCallout(event.x, event.z, mine ? 'CORE CLAIMED!' : `${factionShort(1, sim.rival).toUpperCase()} CORE!`, mine ? '#ffe066' : rivalHornColor(sim.rival));
      ctx.note(mine ? 'Fusion Core claimed — +10% squad damage and periodic surges!' : `${factionName(1, sim.rival)} claimed the Fusion Core!`);
      if (mine) sfx.ready(ctx.cueAt(event.x, event.z));
      else sfx.alarm(ctx.cueAt(event.x, event.z));
    } else if (event.type === 'obeliskSurge' && event.owner === 0) {
      view.addWave(event.x, event.z, 1.8, '#ffe066', 0.4);
      view.addCallout(event.x, event.z, 'CORE SURGE +45C +25F!', '#ffe066');
      sfx.ready(ctx.cueAt(event.x, event.z));
    } else if (event.type === 'dropBeacon' && event.owner === 0) {
      view.phase2.plantBeacon(event.x, event.z);
      view.phase2.launchPod(event.x, event.z);
      view.addCallout(event.x, event.z, 'DROP BEACON', '#ffb14a');
      sfx.beaconToss();
    } else if (event.type === 'dropImpact' && event.owner === 0) {
      view.plantDropBeacon(event.x, event.z);
      view.addCallout(event.x, event.z, `REINFORCE x${event.count}`, '#ffe08a');
      ctx.note(`Drop-pod landed — ${event.count} reinforcements`);
      sfx.dropImpact(ctx.cueAt(event.x, event.z));
      ctx.feel('ready');
    } else if (event.type === 'railBarrage' && event.owner === 0) {
      view.phase4.triggerRailBarrage(event.x, event.z, sim.sampleHeight(event.x, event.z));
      view.addBurst(event.x, event.z, 16, '#ff6b4a', 4.2, 1.0);
      view.addCallout(event.x, event.z, event.hits > 0 ? `RAIL BARRAGE (${event.hits} HIT)` : 'RAIL BARRAGE', '#ff9f66');
      ctx.note(`Rail Barrage fired — ${event.hits} target${event.hits === 1 ? '' : 's'} hit`);
      sfx.railBarrage(ctx.cueAt(event.x, event.z));
      ctx.feel('command');
    } else if (event.type === 'aegisDome' && event.owner === 0) {
      view.addWave(event.x, event.z, event.radius * 0.45, '#7ef0e4', 0.8);
      view.addCallout(event.x, event.z, 'AEGIS DOME!', '#7ef0e4');
      ctx.note('Aegis Dome online — 35% damage reduction & repair (10s)');
      sfx.aegisDome(ctx.cueAt(event.x, event.z));
      ctx.feel('ready');
    } else if (event.type === 'tetherLinked' && event.owner === 0) {
      view.addWave(event.x, event.z, 2.2, '#7ef0e4', 0.65);
      view.addCallout(event.x, event.z, 'TETHER LINKED!', '#7ef0e4');
      ctx.note('Tether bridge linked — flank crossing open');
      sfx.tetherLock(ctx.cueAt(event.x, event.z));
      ctx.feel('ready');
    } else if (event.type === 'tunnelWarning') {
      view.addWave(event.targetX, event.targetZ, 2.0, '#45f086', 0.75);
      view.addCallout(event.targetX, event.targetZ, 'TUNNEL ALERT!', '#45f086');
      ctx.note('Brood tunneling detected — tilt under deck or check minimap');
      sfx.tunnelRumble(ctx.cueAt(event.x, event.z));
      ctx.feel('tunnel', ctx.nearestHandToMap(event.x, event.z));
    } else if (event.type === 'tunnelBreach') {
      view.addWave(event.x, event.z, 2.6, '#45f086', 0.8);
      view.addBurst(event.x, event.z, 12, '#45f086', 3.0, 0.9);
      view.addCallout(event.x, event.z, 'BROOD BREACH!', '#45f086');
      ctx.note(`Brood tunnel surfaced — ${event.count} Raiders!`);
      sfx.tunnelRumble(ctx.cueAt(event.x, event.z));
      ctx.feel('tunnel', ctx.nearestHandToMap(event.x, event.z));
    } else if (event.type === 'scanFlare' && event.owner === 0) {
      view.addWave(event.x, event.z, 3.2, '#ffe066', 0.55);
      view.addPing(event.x, event.z);
      view.addCallout(event.x, event.z, 'SCAN FLARE!', '#ffe066');
    } else if (event.type === 'overcharge' && event.owner === 0) {
      view.addWave(event.x, event.z, 4.2, '#ffe066', 0.5);
      view.addWave(event.x, event.z, 2.2, '#7ef0e4', 0.35);
      view.addCallout(event.x, event.z, 'OVERCHARGE!', '#ffe066');
    } else if (event.type === 'buildComplete' && event.owner === 0) {
      const label = BUILDING_STATS[event.kind].label;
      const needsKiln = event.kind === 'armory' && !sim.kilnOf(0);
      view.addCallout(
        event.x,
        event.z,
        needsKiln ? 'PICK BREACH OR BULWARK!' : `${label.toUpperCase()} READY!`,
        needsKiln ? '#ffe066' : '#7ef0e4',
      );
      if (needsKiln && !ctx.hasSelection()) {
        const armory = sim.buildings.find((b) => b.alive && b.owner === 0 && b.kind === 'armory' && b.buildLeft <= 0);
        if (armory) ctx.selectEntity(armory.id);
      }
      ctx.note(
        needsKiln
          ? 'Armory ready — select to lock Breach or Bulwark!'
          : `${label} ready!`,
      );
      sfx.ready(ctx.cueAt(event.x, event.z));
      ctx.feel('ready');
    } else if (event.type === 'trainComplete' && event.owner === 0) {
      view.addCallout(event.x, event.z, `${UNIT_STATS[event.kind].label.toUpperCase()} READY`, '#ffe066');
      view.triggerOrbitalStreak(event.kind === 'skydrone' ? '#63f0e4' : '#ff8a5b');
      sfx.ready(ctx.cueAt(event.x, event.z));
      ctx.feel('ready');
    } else if (event.type === 'fpHit') {
      const isOrb = event.weapon === 'orbitalShell' || event.weapon === 'laser';
      const isEmp = event.weapon === 'mortar';
      const isRail = event.weapon === 'prism' || event.weapon === 'laser';
      const color = isEmp ? '#7ef0e4' : isRail ? '#9ef5ff' : isOrb ? '#ff9f43' : event.weapon === 'bastion' ? '#ffb84d' : '#ffe066';
      if (isOrb) {
        view.triggerOrbitalStreak(color);
        view.addWave(event.tx, event.tz, Math.max(2.2, event.radius), color, 0.55);
        view.addBurst(event.tx, event.tz, 26, color, 4.6, 1.0);
        view.addSmoke(event.tx, event.tz, 6, '#2a2226', 1.3);
        view.addScar(event.tx, event.tz, Math.max(1.4, event.radius * 0.65), '#1d161a', 120);
      } else if (isEmp) {
        view.addWave(event.tx, event.tz, Math.max(2.4, event.radius), '#7ef0e4', 0.6);
        view.addBurst(event.tx, event.tz, 18, '#7ef0e4', 3.4, 0.9);
      } else if (event.weapon === 'bastion') {
        view.addWave(event.tx, event.tz, Math.max(2.6, event.radius), '#ffb84d', 0.52);
        view.addBurst(event.tx, event.tz, 22, '#ff8a5b', 3.8, 0.9);
      } else {
        view.addBeam(event.sx, event.sz, event.tx, event.tz, event.owner, !!event.crit, isRail ? 'aegis' : 'redline');
        if (event.radius > 0) view.addWave(event.tx, event.tz, event.radius, color, 0.38);
        view.addBurst(event.tx, event.tz, event.crit ? 14 : 8, color, 2.8, 0.7);
      }
      if (event.crit) view.addCallout(event.tx, event.tz, 'CRIT!', '#ffe066');
      else if (event.stun) view.addCallout(event.tx, event.tz, 'EMP STUN!', '#7ef0e4');
      else if (event.weapon === 'orbitalShell') view.addCallout(event.tx, event.tz, 'ORBITAL!', '#ff9f43');
      else if (event.weapon === 'laser') view.addCallout(event.tx, event.tz, 'LANCE!', '#9ef5ff');
      if (event.owner === 0) {
        sfx.shot(ctx.cueAt(event.tx, event.tz), isOrb || event.weapon === 'bastion' ? 'siege' : isRail ? 'rail' : 'ballistic');
        ctx.feel(event.crit || isOrb ? 'alarm' : 'select');
      }
    } else if (event.type === 'fpPulse') {
      view.addWave(event.x, event.z, event.radius, '#63f0e4', 0.65);
      view.addBurst(event.x, event.z, 16, '#63f0e4', 2.4, 0.8);
      view.addCallout(event.x, event.z, 'OVERBOOST!', '#63f0e4');
      if (event.owner === 0) sfx.ready(ctx.cueAt(event.x, event.z));
    } else if (event.type === 'win') {
      if (sim.boardTwist === 'endless-waves') {
        recordHoldoutWave(sim.holdoutWave);
      }
      if (event.winner === 0) {
        recordBiomeWin(ctx.mapId, sim.time, ctx.aiTemperament);
        if (ctx.activeDailyDate) {
          recordDailyWin(ctx.activeDailyDate, sim.time);
        }
        if (ctx.activeTrial) {
          recordTrialClear(ctx.activeTrial.id);
          const nxt = nextTrial(ctx.activeTrial.id);
          ctx.note(
            nxt
              ? `${ctx.activeTrial.title} cleared! Next unlocked: ${nxt.title}`
              : 'Frontier Trials complete — all 5 trials mastered!',
          );
        }
        const circuit = circuitProgress();
        view.setGrandGlasswright(circuit.mastered);
        if (circuit.mastered) {
          ctx.note('Frontier Marshal — all 6 shards mastered! Golden tabletop trim unlocked.');
        }
        sfx.win();
      } else {
        sfx.lose();
      }
    }
  }
  return lastCombatTagAt;
}
