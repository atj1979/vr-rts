/**
 * Integration & implement-matched attack verification for all 7 forged units
 * wired into Shattered Frontier via `src/assets/forge-bridge.ts` and `src/match-events.ts`.
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildForgeGameUnit } from '../src/assets/forge-bridge.ts';
import type { RiggedUnitKind } from '../src/assets/approved.ts';
import { DEATH_CLIP_NAMES } from '../src/assets/rigkit.ts';
import { GUILD_LIVERIES } from '../src/sim/defs.ts';
import { weaponVoice } from '../src/theme/frontier.ts';
import { drainMatchEvents } from '../src/match-events.ts';

const KINDS: RiggedUnitKind[] = ['courier', 'dart', 'rampart', 'prism', 'bastion', 'warden', 'skydrone'];
const DUAL_MUZZLE = new Set<RiggedUnitKind>(['warden', 'bastion', 'skydrone']);

// 1. Verify SkinnedMesh bake, LODs, bounds, team/armor tags, attachments, and clips
const _v = new THREE.Vector3();
for (const kind of KINDS) {
  const built = buildForgeGameUnit(kind);
  const { model, staticGeometry, walkStrideLocal } = built;

  assert.ok(model.stats.drawCalls.lod0 > 0 && model.stats.drawCalls.lod0 <= 5, `${kind} lod0 dc=${model.stats.drawCalls.lod0} should be <= 5`);
  assert.ok(model.stats.drawCalls.lod1 > 0 && model.stats.drawCalls.lod1 <= 2, `${kind} lod1 dc=${model.stats.drawCalls.lod1} should be <= 2`);
  assert.ok(model.stats.triangles.lod0 > 500 && model.stats.triangles.lod0 <= 10000, `${kind} lod0 tris=${model.stats.triangles.lod0} should be in (500, 10000]`);
  assert.ok(
    model.stats.triangles.lod1 <= model.stats.triangles.lod0 * 0.55,
    `${kind} lod1 tris=${model.stats.triangles.lod1} should cut >= 45% vs lod0=${model.stats.triangles.lod0}`,
  );
  assert.ok(staticGeometry.getAttribute('position')?.count > 0, `${kind} staticGeometry missing position`);
  assert.ok(staticGeometry.getAttribute('teamMask')?.count > 0, `${kind} staticGeometry missing teamMask`);
  assert.ok(staticGeometry.getAttribute('partId')?.count > 0, `${kind} staticGeometry missing partId`);

  const lod0 = model.root.getObjectByName(`${kind}_lod0`);
  assert.ok(lod0, `${kind} missing ${kind}_lod0`);
  assert.ok(model.root.getObjectByName(`${kind}_lod1`), `${kind} missing ${kind}_lod1`);

  model.root.updateMatrixWorld(true);
  let minY = Infinity;
  let maxY = -Infinity;
  let teamMeshes = 0;
  let armorMats = 0;
  lod0.traverse((obj) => {
    const sm = obj as THREE.SkinnedMesh;
    if (!sm.isSkinnedMesh) return;
    const mat = sm.material as THREE.Material;
    if (mat.name === 'team_color') teamMeshes++;
    if (mat.userData?.forgePrimaryArmor) armorMats++;
    const pos = sm.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i += 19) {
      sm.getVertexPosition(i, _v);
      sm.localToWorld(_v);
      assert.ok(Number.isFinite(_v.x) && Number.isFinite(_v.y) && Number.isFinite(_v.z), `${kind} NaN vertex`);
      if (_v.y < minY) minY = _v.y;
      if (_v.y > maxY) maxY = _v.y;
    }
  });
  const height = maxY - minY;
  assert.ok(height >= 0.45 && height <= 1.55, `${kind} normalized height ${height.toFixed(2)}m out of [0.45, 1.55]`);
  assert.ok(teamMeshes >= 1, `${kind} missing team_color mesh`);
  assert.ok(armorMats >= 1, `${kind} missing forgePrimaryArmor material tag`);

  for (const att of ['muzzle', 'carry', 'selection_ring']) {
    assert.ok(model.root.getObjectByName(att), `${kind} missing attachment ${att}`);
  }
  if (DUAL_MUZZLE.has(kind)) {
    assert.ok(model.root.getObjectByName('muzzleL'), `${kind} missing muzzleL`);
    assert.ok(model.root.getObjectByName('muzzleR'), `${kind} missing muzzleR`);
  }

  const reqClips = ['idle', 'walk', 'run', 'attack', 'build', 'gather', 'work', ...DEATH_CLIP_NAMES];
  if (kind === 'courier') reqClips.push('haul');
  for (const cname of reqClips) {
    const clip = THREE.AnimationClip.findByName(model.clips, cname);
    assert.ok(clip, `${kind} missing clip ${cname}`);
    assert.ok(
      clip.tracks.some((t) => t.name === 'forge_root.position'),
      `${kind}.${cname} missing forge_root.position track`,
    );
    for (const tr of clip.tracks) {
      for (let i = 0; i < tr.values.length; i++) {
        assert.ok(Number.isFinite(tr.values[i]), `${kind}.${cname}.${tr.name} has NaN`);
      }
    }
  }

  if (kind === 'skydrone') {
    assert.equal(walkStrideLocal, undefined, 'skydrone should not have ground walkStrideLocal');
  } else {
    assert.ok(walkStrideLocal && walkStrideLocal > 0.2 && walkStrideLocal < 1.0, `${kind} walkStrideLocal=${walkStrideLocal}`);
  }
}

// 2. Verify weapon voice mapping for Rigger B plasma saw
assert.equal(weaponVoice('courier', 'redline'), 'melee', 'courier should use melee/saw voice');
assert.equal(weaponVoice('dart', 'redline'), 'ballistic');
assert.equal(weaponVoice('prism', 'redline'), 'rail');
assert.equal(weaponVoice('bastion', 'redline'), 'siege');
assert.equal(weaponVoice('rampart', 'redline'), 'melee');
assert.equal(weaponVoice('warden', 'aegis'), 'crystal');

// 3. Verify drainMatchEvents dispatches distinct implement-matched 3D FX for all 7 units
interface CallLog {
  beams: { sx: number; sy?: number; sz: number; tx: number; ty?: number; tz: number; color?: string; thick?: number }[];
  bolts: { sx: number; sy?: number; sz: number; tx: number; ty?: number; tz: number; color?: string; thick?: number }[];
  muzzles: { x: number; y?: number; z: number; color: string; groundRing?: boolean }[];
  waves: { x: number; z: number; radius: number; color: string }[];
  scars: { x: number; z: number; radius: number }[];
  shots: string[];
}

function testUnitAttack(kind: RiggedUnitKind, opts?: { sy?: number; ty?: number; unitId?: number }): CallLog {
  const log: CallLog = { beams: [], bolts: [], muzzles: [], waves: [], scars: [], shots: [] };
  const sy = opts?.sy ?? 0.6;
  const ty = opts?.ty ?? 0.45;
  const mockView = {
    getAttackPoints: () => ({
      primary: [10, sy, 10] as [number, number, number],
      left: [9.8, sy, 10] as [number, number, number],
      right: [10.2, sy, 10] as [number, number, number],
      target: [14, ty, 12] as [number, number, number],
    }),
    addBeam: (x: number, z: number, tx: number, tz: number, _o: number, _s: boolean, _sk: string, o?: { sy?: number; ty?: number; colorOverride?: string; thickScale?: number }) => {
      log.beams.push({ sx: x, sy: o?.sy, sz: z, tx, ty: o?.ty, tz, color: o?.colorOverride, thick: o?.thickScale });
    },
    addBolt: (x: number, z: number, tx: number, tz: number, _o: number, _f: boolean, _k: unknown, _sk: string, o?: { sy?: number; ty?: number; colorOverride?: string; thickScale?: number }) => {
      log.bolts.push({ sx: x, sy: o?.sy, sz: z, tx, ty: o?.ty, tz, color: o?.colorOverride, thick: o?.thickScale });
    },
    addMuzzle: (x: number, z: number, color: string, o?: { yOverride?: number; groundRing?: boolean }) => {
      log.muzzles.push({ x, y: o?.yOverride, z, color, groundRing: o?.groundRing });
    },
    addWave: (x: number, z: number, radius: number, color: string) => {
      log.waves.push({ x, z, radius, color });
    },
    addScar: (x: number, z: number, radius: number) => {
      log.scars.push({ x, z, radius });
    },
    addBurst: () => {},
    addSmoke: () => {},
    addCallout: () => {},
  };
  const mockSim = {
    time: 10,
    rival: 'varn',
    playerFaction: 'redline',
    cellVisible: () => true,
    kilnOf: () => null,
    sampleHeight: () => 0,
    events: [
      {
        type: 'attack' as const,
        owner: 0 as const,
        kind,
        unitId: opts?.unitId ?? 42,
        targetId: 99,
        x: 10,
        z: 10,
        tx: 14,
        tz: 12,
        ranged: kind === 'dart' || kind === 'prism' || kind === 'warden' || kind === 'skydrone',
      },
    ],
  };
  const mockSfx = {
    shot: (_p: unknown, voice: string) => log.shots.push(voice),
  };
  drainMatchEvents({
    sim: mockSim as never,
    view: mockView as never,
    hud: {} as never,
    sfx: mockSfx as never,
    liveries: [GUILD_LIVERIES.sunburst, GUILD_LIVERIES.amethyst],
    aiTemperament: 'balanced',
    mapId: 'shattered-mesa',
    activeDailyDate: null,
    activeTrial: null,
    lastCombatTagAt: -99,
    hasSelection: () => false,
    selectEntity: () => {},
    note: () => {},
    feel: () => {},
    cueAt: () => ({ pan: 0, gain: 1 }),
    nearestHandToMap: () => 'none',
  });
  return log;
}

const riggerFx = testUnitAttack('courier');
assert.equal(riggerFx.beams.length, 1, 'courier should fire saw cutting arc');
assert.equal(riggerFx.muzzles.length, 1, 'courier should flare saw tip');
assert.deepEqual(riggerFx.shots, ['melee']);

const dartFx = testUnitAttack('dart');
assert.ok(dartFx.bolts.length >= 2, 'dart should fire multi-round rifle volley');
assert.equal(dartFx.muzzles.length, 1);
assert.equal(dartFx.muzzles[0].groundRing, false);
assert.deepEqual(dartFx.shots, ['ballistic']);

const rampartFx = testUnitAttack('rampart');
assert.equal(rampartFx.beams.length, 1, 'rampart should emit pile-bunker streak');
assert.ok(rampartFx.waves.length >= 2, 'rampart should emit heavy impact shockwaves');
assert.deepEqual(rampartFx.shots, ['melee']);

const prismFx = testUnitAttack('prism');
assert.equal(prismFx.beams.length, 1, 'prism should fire railgun beam');
assert.equal(prismFx.beams[0].color, '#c98cff', 'prism unit should fire violet rail beam');
assert.deepEqual(prismFx.shots, ['rail']);

const bastionFx = testUnitAttack('bastion');
assert.equal(bastionFx.bolts.length, 2, 'bastion should fire dual barrel blasts');
assert.equal(bastionFx.muzzles.length, 2, 'bastion should flash both barrels');
assert.equal(bastionFx.scars.length, 1, 'bastion should leave a scorch scar');
assert.deepEqual(bastionFx.shots, ['siege']);

const wardenFx = testUnitAttack('warden');
assert.equal(wardenFx.beams.length, 2, 'warden should fire twin lance beams');
assert.equal(wardenFx.beams[0].sx, 9.8, 'warden left beam originates from muzzleL');
assert.equal(wardenFx.beams[1].sx, 10.2, 'warden right beam originates from muzzleR');
assert.equal(wardenFx.beams[0].color, '#52f5a6', 'warden should fire emerald-jade beams');
assert.deepEqual(wardenFx.shots, ['crystal']);

const droneFx = testUnitAttack('skydrone', { sy: 2.55, ty: 0.45 });
assert.equal(droneFx.bolts.length, 2, 'skydrone should fire twin belly pulse bolts');
assert.ok((droneFx.bolts[0].sy ?? 0) > (droneFx.bolts[0].ty ?? 0), 'skydrone bolts should dive downward from airborne height');
assert.equal(droneFx.muzzles[0].groundRing, false, 'skydrone muzzle should not draw ground ring');
assert.deepEqual(droneFx.shots, ['ballistic']);

console.log('forge-wiring.spec.ts passed');
