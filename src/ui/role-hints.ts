import {
  biomeFeatureStyle,
  BUILDING_STATS,
  MAP_FEATURE_STATS,
  RESOURCE_LABEL,
  UNIT_STATS,
  type BuildingKind,
  type KilnFire,
  type MapFeatureKind,
  type MapId,
  type ResourceKind,
  type UnitKind,
} from '../sim/defs.ts';
import { DOCTRINE_LABEL, factionShort } from '../theme/frontier.ts';
import type { RivalId } from '../theme/frontier.ts';
import type { ObeliskState } from '../sim/sim.ts';
import type { HudAction } from './context-commands.ts';

export interface RoleCard {
  title: string;
  role: string;
  perk: string;
  accent: string;
}

export function unitRoleCard(kind: UnitKind, kiln: KilnFire | null): RoleCard {
  switch (kind) {
    case 'courier':
      return {
        title: UNIT_STATS.courier.label,
        role: 'Worker & Fixer',
        perk: 'Hauls crystal & relics · Builds & repairs',
        accent: '#7ef0e4',
      };
    case 'dart':
      return {
        title: UNIT_STATS.dart.label,
        role: 'Fast Assault',
        perk: kiln === 'lance' ? `${DOCTRINE_LABEL.lance}: +15% range & RoF` : 'Visored marine · 4.6m rifle',
        accent: '#ff5a4a',
      };
    case 'rampart':
      return {
        title: UNIT_STATS.rampart.label,
        role: 'Heavy Frontline',
        perk: kiln === 'plate' ? `${DOCTRINE_LABEL.plate}: +20% HP & armor` : 'Tanks turrets & crushes snipers up close',
        accent: '#e6b15a',
      };
    case 'prism':
      return {
        title: UNIT_STATS.prism.label,
        role: 'Long-Reach Railgun',
        perk: '7.5m rail · Outranges turrets · Chain arc',
        accent: '#9ef5ff',
      };
    case 'bastion':
      return {
        title: UNIT_STATS.bastion.label,
        role: 'Siege Walker',
        perk: 'Splash slam · 1.6x damage vs structures',
        accent: '#ffb84d',
      };
    case 'warden':
      return {
        title: UNIT_STATS.warden.label,
        role: 'Quarantine Machine',
        perk: '0 crew · Heavy armor · Twin 5.4m lances',
        accent: '#f0c56a',
      };
    case 'skydrone':
      return {
        title: UNIT_STATS.skydrone.label,
        role: 'Flying Support Relay',
        perk: 'Flies over terrain · +20% spd/RoF, +15% dmg & mend aura (6m)',
        accent: '#63f0e4',
      };
  }
}

export function buildingRoleCard(kind: BuildingKind): RoleCard {
  switch (kind) {
    case 'foundry':
      return {
        title: BUILDING_STATS.foundry.label,
        role: 'Claim HQ',
        perk: 'Trains Riggers · Scan Flare · +12 crew',
        accent: '#e23b3b',
      };
    case 'armory':
      return {
        title: BUILDING_STATS.armory.label,
        role: 'Doctrine Hall',
        perk: 'Breach or Bulwark · one lock per match · +8 crew',
        accent: '#c9c2ff',
      };
    case 'waystation':
      return {
        title: BUILDING_STATS.waystation.label,
        role: 'Forward Post',
        perk: 'Drop-off · Repair aura · +4 crew',
        accent: '#7dff9b',
      };
    case 'spire':
      return {
        title: BUILDING_STATS.spire.label,
        role: 'Barrelled Turret',
        perk: '6.8m fire · Guards veins · 0 crew',
        accent: '#ff5a4a',
      };
  }
}

export function nodeRoleCard(kind: ResourceKind, amount: number): RoleCard {
  const label = RESOURCE_LABEL[kind];
  if (kind === 'prism') {
    return { title: label, role: '1-Off Relic', perk: 'Unlocks Breach Railgun Marksman', accent: '#9ef5ff' };
  }
  if (kind === 'geode') {
    return { title: label, role: '1-Off Relic', perk: 'Unlocks Bulwark Siege Mech', accent: '#e6b15a' };
  }
  if (kind === 'solar') {
    return { title: label, role: '1-Off Relic', perk: 'Grants crystal, fuel, and alloy', accent: '#ffe066' };
  }
  return {
    title: `${label} Vein`,
    role: `${Math.ceil(amount)} left`,
    perk: kind === 'shard' ? 'Core building & unit stock' : kind === 'flux' ? 'Fuels rifles & tier-2 tech' : 'Fuels mechs, turrets & powers',
    accent: kind === 'shard' ? '#7ef0e4' : kind === 'flux' ? '#ff9adf' : '#ffb84d',
  };
}

export function featureRoleCard(kind: MapFeatureKind, mapId: MapId = 'shattered-mesa'): RoleCard {
  const stat = MAP_FEATURE_STATS[kind];
  const style = biomeFeatureStyle(mapId, kind);
  return {
    title: style.label,
    role: stat.category === 'ruin' ? 'Ancient Ruin' : stat.category === 'flora' ? 'Mesa Flora' : 'Mesa Fauna',
    perk:
      kind === 'warden'
        ? 'Rigger repair wakes a 0-crew Aegis Warden'
        : kind === 'bloom'
          ? 'Rigger harvests Fuel + Alloy · Regrows'
          : 'Hunt for Alloy + Crystal · Respawns',
    accent: style.color,
  };
}

export function obeliskRoleCard(ob: ObeliskState, rival: RivalId = 'varn'): RoleCard {
  const pct = Math.round(Math.abs(ob.charge));
  if (ob.contested) {
    return {
      title: 'Fusion Core',
      role: 'Contested!',
      perk: 'Clear enemy squad in the 4.5m ring to claim',
      accent: '#ff7a6b',
    };
  }
  if (ob.owner === 0) {
    return {
      title: 'Fusion Core',
      role: `${factionShort(0, rival)} · +10% DMG`,
      perk: `Core Surge in ${Math.ceil(ob.surgeIn)}s · +45 Crystal +25 Fuel +20 Alloy`,
      accent: '#e23b3b',
    };
  }
  if (ob.owner === 1) {
    return {
      title: 'Fusion Core',
      role: `${factionShort(1, rival)} · +10% DMG`,
      perk: `Send combat units into the ring to break the ${factionShort(1, rival)} surge`,
      accent: '#3ddc7a',
    };
  }
  return {
    title: 'Fusion Core',
    role: pct > 0 ? `Charging ${pct}%` : 'Neutral Reactor',
    perk: 'Hold 4.5m ring: +10% squad DMG & periodic stock',
    accent: '#ffe066',
  };
}

const WRIST_HINTS: Partial<Record<HudAction, string>> = {
  'build.armory': 'Armory: Doctrine hall · Unlocks combat & +8 crew',
  'build.waystation': 'Forward Outpost: Drop-off + repair aura (+4 crew)',
  'build.spire': 'Auto-Turret: 6.8m fire · 0 crew',
  'train.courier': 'Rigger: Hauls veins & relics · Builds & repairs',
  'train.dart': 'Rifle Trooper: Fast 4.6m rifle · Kites heavy melee',
  'train.rampart': 'Bulwark: Heavy frontline · Tanks turrets & snipers',
  'train.prism': 'Railgun Marksman: 7.5m chain shot · Outranges Auto-Turrets',
  'train.bastion': 'Siege Mech: Splash slam · 1.6x damage vs structures',
  'train.skydrone': 'Sky Relay: Flying drone · +20% spd/RoF, +15% dmg & repair aura',
  'kiln.lance': 'Breach: Rifle Troopers +15% range/RoF + Railgun Marksman',
  'kiln.plate': 'Bulwark: Line +20% HP/armor + Siege Mech',
  'train.drill': '15–20s Corps workshop job · Boosts output & armor',
  'power.scan': 'Scan Flare: Reveals target area through fog (35C)',
  'power.overcharge': 'Overcharge: +30% squad speed & fire rate (45C)',
  'order.focus': 'Focus: Squad volley + combined-arms +15% bonus',
  'order.hold': 'Hold: Stand ground without chasing into traps',
  'order.patrol': 'Patrol: Loop back & forth, attacking foes along the way',
  'match.pause': 'Pause / Resume: Freeze skirmish while inspecting the board',
  'table.recenter': 'Center: Snap mesa comfortably in front of your current gaze',
  'fp.spire': 'Man Turret: First-person Auto-Turret cockpit with Active Vent & crits',
  'fp.orbital': 'Orbital Battery: Overhead cruiser shells & anti-air autocannon',
  'fp.unit': 'Pilot Unit: Direct control of Railgun, Siege Mech, or Sky Relay',
  'fp.laser': 'Laser Designator: 1.2s lock-on orbital lance strike (30 Alloy)',
  'fp.mortar': 'EMP Mortar: Parabolic splash charge + 3s stun on units & turrets',
};

export function wristActionHint(action: HudAction | null): string | null {
  if (!action) return null;
  return WRIST_HINTS[action] ?? null;
}
