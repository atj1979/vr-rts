/**
 * Shattered Frontier — Phase 1 presentation layer.
 *
 * Sim ids (`foundry`, `lance`, `courier`, …) stay stable so balance, pathing,
 * and the drill catalog do not move. Player-facing names, faction skins, and
 * weapon voices live here so later phases (beacons, stacked shards, doctrine
 * powers, the campaign rewrite) can extend one module.
 */

export const GAME_TITLE = 'Shattered Frontier';

/** Who a mesh, tracer, and cue belongs to. Owner 0 is always Redline. */
export type FactionSkin = 'redline' | 'varn' | 'aegis';

/** The rival the player faces. Temperament (scout / balanced / siege) is separate. */
export type RivalId = 'varn' | 'aegis';

export const RIVAL_IDS: readonly RivalId[] = ['varn', 'aegis'];

export interface RivalProfile {
  id: RivalId;
  skin: FactionSkin;
  name: string;
  short: string;
  /** Callout / horn color */
  color: string;
  blurb: string;
}

export const RIVALS: Record<RivalId, RivalProfile> = {
  varn: {
    id: 'varn',
    skin: 'varn',
    name: 'Varn Brood',
    short: 'Varn',
    color: '#3ddc7a',
    blurb: 'Burrowing hive. Resin creeps around their structures.',
  },
  aegis: {
    id: 'aegis',
    skin: 'aegis',
    name: 'Aegis Wardens',
    short: 'Aegis',
    color: '#e6b15a',
    blurb: 'Quarantine machines. Shields and pylons treat every breach alike.',
  },
};

export const PLAYER_FACTION = {
  id: 'redline',
  skin: 'redline' as const,
  name: 'Redline Corps',
  short: 'Redline',
  color: '#e23b3b',
};

export function rivalProfile(id: RivalId | null | undefined): RivalProfile {
  return id === 'aegis' ? RIVALS.aegis : RIVALS.varn;
}

export function skinForOwner(owner: number, rival: RivalId = 'varn'): FactionSkin {
  return owner === 0 ? 'redline' : rivalProfile(rival).skin;
}

export function factionName(owner: number, rival: RivalId = 'varn'): string {
  return owner === 0 ? PLAYER_FACTION.name : rivalProfile(rival).name;
}

export function factionShort(owner: number, rival: RivalId = 'varn'): string {
  return owner === 0 ? PLAYER_FACTION.short : rivalProfile(rival).short;
}

/** Internal kiln id stays `lance` / `plate`. These are the Armory doctrines. */
export const DOCTRINE_LABEL = {
  lance: 'Breach Doctrine',
  plate: 'Bulwark Doctrine',
} as const;

export const DOCTRINE_SHORT = {
  lance: 'Breach',
  plate: 'Bulwark',
} as const;

export type WeaponVoice = 'ballistic' | 'rail' | 'bio' | 'crystal' | 'siege' | 'melee';

/** How a shot reads, from the attacker’s skin and the unit that fired. */
export function weaponVoice(kind: string, skin: FactionSkin): WeaponVoice {
  if (kind === 'warden') return 'crystal';
  if (skin === 'varn') return kind === 'bastion' || kind === 'rampart' ? 'melee' : 'bio';
  if (skin === 'aegis') return kind === 'bastion' ? 'siege' : 'crystal';
  if (kind === 'prism') return 'rail';
  if (kind === 'bastion') return 'siege';
  if (kind === 'rampart') return 'melee';
  return 'ballistic';
}
