import {
  biomeFeatureStyle,
  MAP_FEATURE_STATS,
  RESOURCE_LABEL,
  type BuildingKind,
  type KilnFire,
  type MapFeatureKind,
  type MapId,
  type ResourceKind,
  type UnitKind,
} from '../sim/defs.ts';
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
        title: 'Courier',
        role: 'Worker & Fixer',
        perk: 'Hauls veins & relics · Builds & repairs',
        accent: '#7ef0e4',
      };
    case 'dart':
      return {
        title: 'Dart',
        role: 'Fast Skirmisher',
        perk: kiln === 'lance' ? 'Lance Fire active: +15% range & RoF' : 'Kites melee · Fast 4.6m glass lance',
        accent: '#f0c27a',
      };
    case 'rampart':
      return {
        title: 'Rampart',
        role: 'Heavy Frontline',
        perk: kiln === 'plate' ? 'Plate Fire active: +20% HP & armor' : 'Tanks turrets & crushes snipers up close',
        accent: '#f0c27a',
      };
    case 'prism':
      return {
        title: 'Prism',
        role: 'Anti-Turret Sniper',
        perk: '7.5m beam · Outranges Spires · Chain arc',
        accent: '#7dff9b',
      };
    case 'bastion':
      return {
        title: 'Bastion',
        role: 'Siege Breaker',
        perk: 'Splash slam · 1.6x damage vs buildings',
        accent: '#b48cff',
      };
    case 'warden':
      return {
        title: 'Relic Warden',
        role: 'Ancient Hero',
        perk: '0 crew · Heavy armor · Twin 5.4m arcs',
        accent: '#7dff9b',
      };
  }
}

export function buildingRoleCard(kind: BuildingKind): RoleCard {
  switch (kind) {
    case 'foundry':
      return {
        title: 'Foundry',
        role: 'Claim HQ',
        perk: 'Trains Couriers · Scan Flare · +12 crew',
        accent: '#e39b3a',
      };
    case 'armory':
      return {
        title: 'Armory',
        role: 'Military Kiln',
        perk: 'Lance or Plate fire · Forges squads · +8 crew',
        accent: '#c9c2ff',
      };
    case 'waystation':
      return {
        title: 'Waystation',
        role: 'Forward Post',
        perk: 'Drop-off · Repair aura · +4 crew',
        accent: '#7dff9b',
      };
    case 'spire':
      return {
        title: 'Prism Spire',
        role: 'Auto-Turret',
        perk: '6.8m crystal beam · Guards veins · 0 crew',
        accent: '#7ef0e4',
      };
  }
}

export function nodeRoleCard(kind: ResourceKind, amount: number): RoleCard {
  const label = RESOURCE_LABEL[kind];
  if (kind === 'prism') {
    return { title: label, role: '1-Off Relic', perk: 'Unlocks Lance-kiln Prism sniper', accent: '#7dff9b' };
  }
  if (kind === 'geode') {
    return { title: label, role: '1-Off Relic', perk: 'Unlocks Plate-kiln Bastion siege frame', accent: '#b48cff' };
  }
  if (kind === 'solar') {
    return { title: label, role: '1-Off Relic', perk: 'Grants core stock + catalyst bonus', accent: '#ffe066' };
  }
  return {
    title: `${label} Vein`,
    role: `${Math.ceil(amount)} left`,
    perk: kind === 'shard' ? 'Core building & unit stock' : kind === 'flux' ? 'Fuels Darts & Tier-2 tech' : 'Fuels Ramparts, Spires & powers',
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
        ? 'Courier repair claims 0-crew Relic Warden'
        : kind === 'bloom'
          ? 'Courier harvests Flux + Sunstone · Regrows'
          : 'Hunt for Sunstone + Shardglass · Respawns',
    accent: style.color,
  };
}

export function obeliskRoleCard(ob: ObeliskState): RoleCard {
  const pct = Math.round(Math.abs(ob.charge));
  if (ob.contested) {
    return {
      title: 'Sun Obelisk',
      role: 'Contested!',
      perk: 'Clear enemy squad in the 4.5m ring to claim',
      accent: '#ff7a6b',
    };
  }
  if (ob.owner === 0) {
    return {
      title: 'Sun Obelisk',
      role: `Lumen · +10% DMG`,
      perk: `Sun Surge in ${Math.ceil(ob.surgeIn)}s · +45S +25F +20C`,
      accent: '#e39b3a',
    };
  }
  if (ob.owner === 1) {
    return {
      title: 'Sun Obelisk',
      role: 'Umbra · +10% DMG',
      perk: 'Send combat units into ring to break Umbra surge',
      accent: '#b48cff',
    };
  }
  return {
    title: 'Sun Obelisk',
    role: pct > 0 ? `Charging ${pct}%` : 'Neutral Monument',
    perk: 'Hold 4.5m ring: +10% squad DMG & periodic stock',
    accent: '#ffe066',
  };
}

const WRIST_HINTS: Partial<Record<HudAction, string>> = {
  'build.armory': 'Armory: Military kiln · Unlocks combat & +8 crew',
  'build.waystation': 'Waystation: Forward drop-off + repair aura (+4 crew)',
  'build.spire': 'Prism Spire: Auto-turret · 6.8m beam · 0 crew',
  'train.courier': 'Courier: Hauls veins & relics · Builds & repairs',
  'train.dart': 'Dart: Fast 4.6m skirmisher · Kites heavy melee',
  'train.rampart': 'Rampart: Heavy frontline · Tanks turrets & snipers',
  'train.prism': 'Prism: 7.5m chain-beam · Outranges Prism Spires',
  'train.bastion': 'Bastion: Siege splash · 1.6x damage vs buildings',
  'kiln.lance': 'Lance: Darts +15% range/RoF + unlocks Prism sniper',
  'kiln.plate': 'Plate: Ramparts +20% HP/armor + unlocks Bastion',
  'train.drill': '15–18s VR bench drill · Boosts hall output & armor',
  'power.scan': 'Scan Flare: Reveals target area through fog (35C)',
  'power.overcharge': 'Overcharge: +30% squad speed & fire rate (45C)',
  'order.focus': 'Focus: Squad volley + combined-arms +15% bonus',
  'order.hold': 'Hold: Stand ground without chasing into traps',
  'order.patrol': 'Patrol: Loop back & forth, attacking foes along the way',
  'match.pause': 'Pause / Resume: Freeze skirmish while inspecting the board',
  'table.recenter': 'Center: Snap mesa comfortably in front of your current gaze',
};

export function wristActionHint(action: HudAction | null): string | null {
  if (!action) return null;
  return WRIST_HINTS[action] ?? null;
}
