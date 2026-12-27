import {
  BUILDING_STATS,
  isRelicKind,
  MAP_FEATURE_STATS,
  RESOURCE_LABEL,
  UNIT_STATS,
  type BuildingKind,
  type CostFields,
  type UnitKind,
} from '../sim/defs.ts';
import type { PickHit } from '../input/pick.ts';
import type { Building, Simulation, Unit } from '../sim/sim.ts';

export type HudAction =
  | 'build.menu'
  | 'build.armory'
  | 'build.waystation'
  | 'build.spire'
  | 'build.cancel'
  | 'train.courier'
  | 'train.dart'
  | 'train.rampart'
  | 'train.prism'
  | 'train.bastion'
  | 'train.skydrone'
  | 'train.drill'
  | 'kiln.lance'
  | 'kiln.plate'
  | 'order.gather'
  | 'order.return'
  | 'order.engage'
  | 'order.focus'
  | 'order.retreat'
  | 'order.stop'
  | 'order.hold'
  | 'order.patrol'
  | 'order.assistSelected'
  | 'order.callIdle'
  | 'match.pause'
  | 'select.foundry'
  | 'select.armory'
  | 'select.idle'
  | 'select.combat'
  | 'select.couriers'
  | 'group.smart.1'
  | 'group.smart.2'
  | 'group.smart.3'
  | 'group.save.1'
  | 'group.save.2'
  | 'group.save.3'
  | 'menu.toggle'
  | 'match.restart'
  | 'match.nextMap'
  | 'alert.look'
  | 'relic.look'
  | 'power.scan'
  | 'power.overcharge'
  | 'queue.cancel'
  | 'table.tilt.step'
  | 'table.recenter'
  | 'coach.skip'
  | 'drop.beacon'
  | 'camera.trench'
  | 'order.arc'
  | 'doctrine.lever'
  | 'doctrine.power'
  | 'tether.bridge'
  | 'level.focus'
  | 'fp.spire'
  | 'fp.orbital'
  | 'fp.unit'
  | 'fp.laser'
  | 'fp.mortar';

export type SelectionContext =
  | 'placement'
  | 'buildMenu'
  | 'courier'
  | 'combat'
  | 'mixed'
  | 'foundry'
  | 'armory'
  | 'waystation'
  | 'spire'
  | 'building'
  | 'none';

export interface ContextSlot {
  id: HudAction;
  label: string;
  /** Cost, or a short description when this is not a unit. */
  sub: string;
  /** Plain block reason. Empty when the order can run. */
  why?: string;
  key: string;
  enabled: boolean;
  /** True when the button should wear the blocked color. Still clickable if enabled. */
  warn?: boolean;
  /** Optional catalyst relic icon matching the mesa relic color/shape. */
  badge?: { kind: 'prism' | 'geode'; color: string };
}

export interface ContextMenuState {
  kind: SelectionContext;
  title: string;
  help: string;
  slots: ContextSlot[];
}

export interface HoverIntent {
  label: string;
  tone: 'gather' | 'move' | 'attack' | 'build' | 'select';
}

export function selectionSnapshot(sim: Simulation, selected: ReadonlySet<number>): {
  units: Unit[];
  buildings: Building[];
} {
  const units: Unit[] = [];
  const buildings: Building[] = [];
  for (const id of selected) {
    const unit = sim.unitById(id);
    if (unit?.alive && unit.owner === 0) units.push(unit);
    const building = sim.buildingById(id);
    if (building?.alive && building.owner === 0) buildings.push(building);
  }
  return { units, buildings };
}

export function buildContextCommands(
  sim: Simulation,
  selected: ReadonlySet<number>,
  buildMenuOpen: boolean,
  buildGhost: BuildingKind | null,
  targetPower: 'scan' | 'overcharge' | 'patrol' | 'drop' | 'doctrine' | null = null,
): ContextMenuState {
  if (targetPower === 'patrol') {
    return {
      kind: 'placement',
      title: 'Set Patrol Point',
      help: '<b>Patrol Route</b> · Click or trigger a point on the mesa · Units loop back & forth (combat squads attack foes along the way) · Esc / Right-click cancels',
      slots: [
        { id: 'build.cancel', label: 'Cancel Patrol', sub: 'Esc / Right-click', key: '1', enabled: true },
      ],
    };
  }
  if (targetPower) {
    const label = targetPower === 'scan' ? 'Scan Flare (7.5m)' : targetPower === 'drop' ? 'Drop-pod beacon' : targetPower === 'doctrine' ? 'Doctrine power' : 'Overcharge (6.5m)';
    return {
      kind: 'placement',
      title: `Aim ${label}`,
      help: `<b>Aiming ${label}</b> · Left click / trigger casts here · Press 5 again for quick-cast · Right click / Esc cancels`,
      slots: [
        { id: targetPower === 'scan' ? 'power.scan' : targetPower === 'drop' ? 'drop.beacon' : targetPower === 'doctrine' ? 'doctrine.power' : 'power.overcharge', label: 'Quick Cast', sub: targetPower === 'scan' ? 'Obelisk / enemy' : targetPower === 'drop' ? 'mesa landing' : targetPower === 'doctrine' ? 'target area' : 'combat squad', key: '1', enabled: true },
        { id: 'build.cancel', label: 'Cancel', sub: 'Esc / Right-click', key: '2', enabled: true },
      ],
    };
  }
  if (buildGhost) {
    const label = BUILDING_STATS[buildGhost].label;
    return {
      kind: 'placement',
      title: `Place ${label}`,
      help: '<b>Placing ' + label + '</b> · Left click places · Right click / Esc cancels · WASD pan · Q/E rotate',
      slots: [
        { id: 'build.cancel', label: 'Cancel', sub: 'Esc / Right-click', key: '1', enabled: true },
      ],
    };
  }
  if (buildMenuOpen) {
    return {
      kind: 'buildMenu',
      title: 'Build structure',
      help: '<b>Build</b> · <b>1</b> Armory · <b>2</b> Forward Outpost · <b>3</b> Auto-Turret · <b>4 / B / Esc</b> Back',
      slots: [
        { id: 'build.armory', label: BUILDING_STATS.armory.label, sub: costLabel(BUILDING_STATS.armory), key: '1', enabled: true },
        { id: 'build.waystation', label: BUILDING_STATS.waystation.label, sub: costLabel(BUILDING_STATS.waystation), key: '2', enabled: true },
        { id: 'build.spire', label: BUILDING_STATS.spire.label, sub: costLabel(BUILDING_STATS.spire), key: '3', enabled: true },
        { id: 'build.menu', label: 'Back', sub: 'close build', key: '4', enabled: true },
      ],
    };
  }

  const { units, buildings } = selectionSnapshot(sim, selected);
  const idleCouriers = sim.units.filter((u) => u.alive && u.owner === 0 && u.kind === 'courier' && !u.order && !u.hold && !u.carry).length;
  const totalCouriers = sim.units.filter((u) => u.alive && u.owner === 0 && u.kind === 'courier').length;
  const combatCount = sim.units.filter((u) => u.alive && u.owner === 0 && u.kind !== 'courier').length;
  const hasArmory = sim.hasStructure(0, 'armory', false);

  if (units.length > 0) {
    const couriers = units.filter((u) => u.kind === 'courier');
    const combat = units.filter((u) => u.kind !== 'courier');
    if (couriers.length > 0 && combat.length === 0) {
      const carrying = couriers.filter((u) => !!u.carry).length;
      return {
        kind: 'courier',
        title: couriers.length === 1 ? UNIT_STATS.courier.label : `${couriers.length} Riggers`,
        help: '<b>Rigger</b> · Right-click node to gather, ground to move · <b>1–5</b> actions · <b>B</b> build · <b>Z/X/C</b> groups · WASD/QE view',
        slots: [
          { id: 'order.gather', label: 'Gather', sub: 'nearest vein', key: '1', enabled: sim.nodes.some((n) => n.amount > 0) },
          { id: 'order.return', label: 'Return', sub: carrying > 0 ? `${carrying} hauling` : 'empty', key: '2', enabled: carrying > 0 },
          { id: 'build.menu', label: 'Build…', sub: 'Armory / Way', key: '3', enabled: true },
          { id: 'order.stop', label: 'Stop', sub: 'clear orders', key: '4', enabled: true },
          { id: 'order.hold', label: 'Hold', sub: 'stand ground', key: '5', enabled: true },
          { id: 'order.patrol', label: 'Patrol', sub: 'loop route', key: 'P', enabled: true },
        ],
      };
    }
    if (combat.length > 0 && couriers.length === 0) {
      const ocCd = Math.ceil(sim.overchargeCooldown[0]);
      const ocReady = ocCd <= 0 && sim.players[0].cinder >= 45;
      const pilot = combat.find((u) => u.kind === 'prism' || u.kind === 'bastion' || u.kind === 'skydrone');
      const unitCd = Math.ceil(sim.fpCooldown[0].unit);
      const slots: ContextSlot[] = [
        { id: 'order.engage', label: 'Engage', sub: 'seek foes', key: '1', enabled: true },
        { id: 'order.focus', label: 'Focus', sub: combat.length >= 2 ? 'volley +RoF' : 'mark foe', key: '2', enabled: true },
        { id: 'order.retreat', label: 'Retreat', sub: 'to Command Rig', key: '3', enabled: true },
        { id: 'order.hold', label: 'Hold', sub: 'stand ground', key: '4', enabled: true },
        { id: 'power.overcharge', label: 'Overcharge', sub: ocCd > 0 ? `${ocCd}s rest` : `45 ${RESOURCE_LABEL.cinder} · +30%`, key: '5', enabled: ocReady, warn: !ocReady },
        { id: 'order.patrol', label: 'Patrol', sub: 'guard & loop', key: 'P', enabled: true },
      ];
      if (pilot) {
        slots.push({
          id: 'fp.unit',
          label: 'Pilot',
          sub: unitCd > 0 ? `${unitCd}s rest` : UNIT_STATS[pilot.kind].label,
          key: '6',
          enabled: unitCd <= 0,
        });
      }
      return {
        kind: 'combat',
        title: combat.length === 1 ? UNIT_STATS[combat[0].kind].label : `${combat.length} Combat`,
        help: `<b>Squad</b> · Right-click enemy to focus · <b>1–5</b> orders · <b>F</b> Focus volley · <b>5</b> Overcharge (45 ${RESOURCE_LABEL.cinder})`,
        slots,
      };
    }
    return {
      kind: 'mixed',
      title: `${units.length} Mixed`,
      help: '<b>Mixed squad</b> · <b>1</b> Riggers · <b>2</b> Combat · <b>B</b> Build · <b>4</b> Stop · <b>5</b> Hold · WASD/QE view',
      slots: [
        { id: 'select.couriers', label: 'Riggers', sub: `${couriers.length} selected`, key: '1', enabled: true },
        { id: 'select.combat', label: 'Combat', sub: `${combat.length} selected`, key: '2', enabled: true },
        { id: 'build.menu', label: 'Build…', sub: 'Armory / Way', key: '3', enabled: true },
        { id: 'order.stop', label: 'Stop', sub: 'clear orders', key: '4', enabled: true },
        { id: 'order.hold', label: 'Hold', sub: 'stand ground', key: '5', enabled: true },
        { id: 'order.patrol', label: 'Patrol', sub: 'guard & loop', key: 'P', enabled: true },
      ],
    };
  }

  if (buildings.length >= 1 && units.length === 0) {
    const hall = buildings[0];
    if (buildings.length > 1) {
      return {
        kind: 'building',
        title: `${buildings.length} Halls`,
        help: '<b>Multiple structures</b> · Right-click ground/node sets all rally points · <b>1</b> Command Rig · <b>2</b> Armory · <b>B</b> Build',
        slots: [
          { id: 'select.foundry', label: BUILDING_STATS.foundry.label, sub: 'focus hall', key: '1', enabled: buildings.some((b) => b.kind === 'foundry') || sim.buildings.some((b) => b.alive && b.owner === 0 && b.kind === 'foundry') },
          { id: 'select.armory', label: 'Armory', sub: hasArmory ? 'focus hall' : 'not built', key: '2', enabled: hasArmory },
          { id: 'build.menu', label: 'Build…', sub: 'Armory / Way', key: '3', enabled: true },
        ],
      };
    }
    if (hall.buildLeft > 0) {
      return {
        kind: 'building',
        title: BUILDING_STATS[hall.kind].label,
        help: '<b>Under construction</b> · Right-click ground/node sets rally · <b>1</b> Send builder · <b>B</b> Build · WASD/QE view',
        slots: [
          { id: 'order.assistSelected', label: 'Builder', sub: 'send rigger', key: '1', enabled: totalCouriers > 0 },
          { id: 'build.menu', label: 'Build…', sub: 'Armory / Way', key: '2', enabled: true },
        ],
      };
    }
    const cd = Math.ceil(hall.boostCooldown);
    if (hall.kind === 'foundry') {
      const scanCd = Math.ceil(sim.scanCooldown[0]);
      const scanReady = scanCd <= 0 && sim.players[0].cinder >= 35;
      return {
        kind: 'foundry',
        title: BUILDING_STATS.foundry.label,
        help: `<b>Command Rig</b> · <b>1</b> queues a Rigger · <b>2</b> Workshop · <b>5</b> Scan Flare (35 ${RESOURCE_LABEL.cinder}) · Right-click sets rally`,
        slots: [
          trainOffer(sim, 'courier', '1'),
          { id: 'train.drill', label: 'Workshop', sub: cd > 0 ? `${cd}s rest` : 'boost gather', key: '2', enabled: cd <= 0 },
          { id: 'select.idle', label: 'Workers', sub: idleCouriers > 0 ? `${idleCouriers} idle` : `${totalCouriers} busy`, key: '3', enabled: totalCouriers > 0 },
          { id: 'build.menu', label: 'Build…', sub: 'Armory / Way / Spire', key: '4', enabled: true },
          { id: 'power.scan', label: 'Scan Flare', sub: scanCd > 0 ? `${scanCd}s rest` : `35 ${RESOURCE_LABEL.cinder} · reveal`, key: '5', enabled: scanReady, warn: !scanReady },
        ],
      };
    }
    if (hall.kind === 'armory') {
      const kiln = sim.kilnOf(0);
      if (!kiln) {
        return {
          kind: 'armory',
          title: 'Armory',
          help: '<b>Doctrine</b> · one lock for the match · <b>1</b> Breach (Rifle Trooper +15% range/RoF + Railgun Marksman) · <b>2</b> Bulwark (Bulwark +20% HP/armor + Siege Mech)',
          slots: [
            { id: 'kiln.lance', label: 'Breach', sub: 'Rifle +15% · Railgun · locks Bulwark', key: '1', enabled: true, badge: { kind: 'prism', color: '#ff5a4a' } },
            { id: 'kiln.plate', label: 'Bulwark', sub: 'Line +20% · Siege Mech · locks Breach', key: '2', enabled: true, badge: { kind: 'geode', color: '#e6b15a' } },
            { id: 'train.drill', label: 'Workshop', sub: cd > 0 ? `${cd}s rest` : 'boost armor', key: '3', enabled: cd <= 0 },
          ],
        };
      }
      return {
        kind: 'armory',
        title: kiln === 'lance' ? 'Breach Doctrine' : 'Bulwark Doctrine',
        help: kiln === 'lance'
          ? '<b>Breach Doctrine</b> · Rifle Trooper and Railgun Marksman · Bulwark stays locked'
          : '<b>Bulwark Doctrine</b> · Bulwark and Siege Mech · Breach stays locked',
        slots: [
          trainOffer(sim, 'dart', '1'),
          trainOffer(sim, 'rampart', '2'),
          trainOffer(sim, 'prism', '3'),
          trainOffer(sim, 'bastion', '4'),
          { id: 'train.drill', label: 'Workshop', sub: cd > 0 ? `${cd}s rest` : 'boost armor', key: '5', enabled: cd <= 0 },
        ],
      };
    }
    if (hall.kind === 'spire') {
      const spireCd = Math.ceil(sim.fpCooldown[0].spire);
      return {
        kind: 'spire',
        title: BUILDING_STATS.spire.label,
        help: '<b>Auto-Turret</b> · <b>1</b> Workshop boost · <b>2</b> Man Turret (first-person fire) · <b>B</b> Build',
        slots: [
          { id: 'train.drill', label: 'Workshop', sub: cd > 0 ? `${cd}s rest` : 'boost rate/range', key: '1', enabled: cd <= 0 },
          { id: 'fp.spire', label: 'Man Turret', sub: spireCd > 0 ? `${spireCd}s rest` : '18s cockpit fire', key: '2', enabled: spireCd <= 0 },
          { id: 'build.menu', label: 'Build…', sub: 'Armory / Way / Spire', key: '3', enabled: true },
        ],
      };
    }
    return {
      kind: 'waystation',
      title: BUILDING_STATS.waystation.label,
      help: '<b>Forward Outpost</b> · <b>1</b> Workshop · <b>2</b> Sky Relay (flying support drone) · <b>3</b> Call idle riggers · <b>B</b> Build',
      slots: [
        { id: 'train.drill', label: 'Workshop', sub: cd > 0 ? `${cd}s rest` : 'boost haul', key: '1', enabled: cd <= 0 },
        trainOffer(sim, 'skydrone', '2'),
        { id: 'order.callIdle', label: 'Call Idle', sub: idleCouriers > 0 ? `${idleCouriers} idle` : 'no idle', key: '3', enabled: idleCouriers > 0 },
        { id: 'build.menu', label: 'Build…', sub: 'Armory / Way', key: '4', enabled: true },
      ],
    };
  }

  return {
    kind: 'none',
    title: 'Command overview',
    help: '<b>Select the Command Rig</b> to make Riggers. An Armory takes one doctrine, Breach or Bulwark. <b>1</b> Command Rig · <b>B</b> Build · WASD pan · Q/E rotate',
    slots: [
      { id: 'select.foundry', label: 'Command Rig', sub: 'make a Rigger', key: '1', enabled: sim.buildings.some((b) => b.alive && b.owner === 0 && b.kind === 'foundry') },
      { id: 'select.idle', label: 'Riggers', sub: idleCouriers > 0 ? `${idleCouriers} idle` : `${totalCouriers} workers`, key: '2', enabled: totalCouriers > 0 },
      { id: 'select.combat', label: 'Squad', sub: combatCount > 0 ? `${combatCount} ready` : 'none trained', key: '3', enabled: combatCount > 0 },
      {
        id: 'select.armory',
        label: 'Armory',
        sub: !hasArmory ? 'Breach or Bulwark' : sim.kilnOf(0) === 'lance' ? 'Breach Doctrine' : sim.kilnOf(0) === 'plate' ? 'Bulwark Doctrine' : 'choose a doctrine',
        why: hasArmory ? '' : 'Build an Armory first',
        key: '4',
        enabled: true,
        warn: !hasArmory,
      },
      { id: 'build.menu', label: 'Build…', sub: 'Armory / Way', key: 'B', enabled: true },
    ],
  };
}

export function resolveHoverIntent(
  sim: Simulation,
  selected: ReadonlySet<number>,
  hit: PickHit | null,
  buildGhost: BuildingKind | null,
  targetPower: 'scan' | 'overcharge' | 'patrol' | 'drop' | 'doctrine' | null = null,
): HoverIntent | null {
  if (!hit) return null;
  if (targetPower) {
    if (targetPower === 'patrol') {
      return { label: 'Set Patrol waypoint (loop & guard)', tone: 'move' };
    }
    return {
      label: targetPower === 'scan' ? 'Drop Scan Flare (7.5m reveal)' : targetPower === 'drop' ? 'Toss drop-pod beacon' : 'Cast Overcharge (6.5m surge)',
      tone: targetPower === 'scan' ? 'build' : 'gather',
    };
  }
  if (buildGhost) {
    return { label: `Place ${BUILDING_STATS[buildGhost].label}`, tone: 'build' };
  }
  const { units, buildings } = selectionSnapshot(sim, selected);
  if (units.length > 0) {
    const hasCourier = units.some((u) => u.kind === 'courier');
    const carrying = units.some((u) => u.kind === 'courier' && !!u.carry);
    if ((hit.kind === 'unit' || hit.kind === 'building') && hit.owner !== 0) {
      const combatCount = units.filter((u) => u.kind !== 'courier').length;
      return { label: combatCount >= 2 ? 'Focus target (+volley)' : 'Attack target', tone: 'attack' };
    }
    if (hit.kind === 'node') {
      const relic = isRelicKind(hit.resource);
      if (hasCourier) return { label: relic ? `Claim ${RESOURCE_LABEL[hit.resource]} (1-off)` : `Gather ${RESOURCE_LABEL[hit.resource]}`, tone: 'gather' };
      return { label: 'Attack-move', tone: 'attack' };
    }
    if (hit.kind === 'obelisk') {
    const hasCombat = units.some((u) => u.kind !== 'courier');
    return {
      label: hasCombat ? 'Capture Fusion Core (+10% DMG)' : 'Fusion Core · Send combat units',
      tone: hasCombat ? 'attack' : 'select',
    };
  }
  if (hit.kind === 'feature') {
      const stat = MAP_FEATURE_STATS[hit.featureKind];
      if (hasCourier) {
        return {
          label: hit.featureKind === 'warden' ? `Repair ${stat.label} (claim unit)` : `Harvest ${stat.label}`,
          tone: 'gather',
        };
      }
      return {
        label: hit.featureKind === 'beetle' ? `Hunt ${stat.label}` : `Salvage ${stat.label}`,
        tone: 'attack',
      };
    }
    if (hit.kind === 'building' && hit.owner === 0) {
      const building = sim.buildingById(hit.id);
      if (building && building.buildLeft > 0 && hasCourier) {
        return { label: `Assist ${BUILDING_STATS[building.kind].label}`, tone: 'build' };
      }
      if (building && BUILDING_STATS[building.kind].dropoff && carrying) {
        return { label: `Return cargo to ${BUILDING_STATS[building.kind].label}`, tone: 'gather' };
      }
      if (building && building.hp < BUILDING_STATS[building.kind].hp && hasCourier) {
        return { label: `Repair ${BUILDING_STATS[building.kind].label}`, tone: 'build' };
      }
    }
    if (hit.kind === 'unit' && hit.owner === 0 && hasCourier) {
      const targetUnit = sim.unitById(hit.id);
      if (targetUnit && targetUnit.hp < targetUnit.hpMax && !selected.has(targetUnit.id)) {
        return { label: `Repair ${UNIT_STATS[targetUnit.kind].label}`, tone: 'build' };
      }
    }
    return { label: units.every((u) => u.kind === 'courier') ? 'Move here' : 'Attack-move', tone: 'move' };
  }
  if (buildings.length > 0) {
    if (hit.kind === 'node') return { label: `Rally & gather ${RESOURCE_LABEL[hit.resource]}`, tone: 'gather' };
    if (hit.kind === 'ground') return { label: 'Set rally point', tone: 'move' };
  }
  if (hit.kind === 'unit' || hit.kind === 'building') {
    return { label: hit.owner === 0 ? 'Left-click select' : 'Enemy target', tone: hit.owner === 0 ? 'select' : 'attack' };
  }
  if (hit.kind === 'node') {
    const relic = isRelicKind(hit.resource);
    return { label: relic ? `${RESOURCE_LABEL[hit.resource]} (1-off)` : `${RESOURCE_LABEL[hit.resource]} vein`, tone: 'gather' };
  }
  if (hit.kind === 'obelisk') {
    const hasCombat = units.some((u) => u.kind !== 'courier');
    return {
      label: hasCombat ? 'Capture Fusion Core (+10% DMG)' : 'Fusion Core · Send combat units',
      tone: hasCombat ? 'attack' : 'select',
    };
  }
  if (hit.kind === 'feature') {
    const stat = MAP_FEATURE_STATS[hit.featureKind];
    return { label: `${stat.label} · Harvest or Attack`, tone: 'gather' };
  }
  return null;
}

function trainOffer(sim: Simulation, kind: UnitKind, key: string): ContextSlot {
  const stat = UNIT_STATS[kind];
  const why = sim.trainBlock(0, kind);
  const badge = stat.prism
    ? { kind: 'prism' as const, color: '#7dff9b' }
    : stat.geode
      ? { kind: 'geode' as const, color: '#b48cff' }
      : undefined;
  return {
    id: `train.${kind}` as HudAction,
    label: stat.label,
    sub: unitCostLine(stat),
    why: why ? why.replace(/\.$/, '') : '',
    key,
    enabled: true,
    warn: !!why,
    badge,
  };
}

function unitCostLine(cost: CostFields & { crew?: number }): string {
  const parts: string[] = [];
  if (cost.shard) parts.push(`${cost.shard} ${RESOURCE_LABEL.shard}`);
  if (cost.flux) parts.push(`${cost.flux} ${RESOURCE_LABEL.flux}`);
  if (cost.cinder) parts.push(`${cost.cinder} ${RESOURCE_LABEL.cinder}`);
  if (cost.prism) parts.push(`1 ${RESOURCE_LABEL.prism}`);
  if (cost.geode) parts.push(`1 ${RESOURCE_LABEL.geode}`);
  if (cost.crew) parts.push(`${cost.crew} crew`);
  return parts.join(' · ');
}

function costLabel(cost: CostFields): string {
  const parts = [String(cost.shard), String(cost.flux)];
  if (cost.cinder > 0) parts.push(String(cost.cinder));
  return parts.join(' / ');
}
