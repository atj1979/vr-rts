import type { BuildingKind } from '../sim/defs.ts';

/**
 * Scene list for the training registry. No three.js here so the sim tests can
 * check that every building has scenes and every prop id is in the manifest.
 */
export interface SceneMeta {
  id: string;
  building: BuildingKind;
  title: string;
  /** One line, shown before any optional second beat. */
  instruction: string;
  escalation: string;
  /** Carried prop. Opening action is: move this onto `socketId`. */
  propId: string;
  socketId: string;
  /** Optional second prop/socket revealed late in the minute. */
  extraPropId?: string;
  extraSocketId?: string;
  /** When set, the extra piece only fits the extra socket (sort bins). */
  extraKind?: string;
}

export const SCENE_CATALOG: readonly SceneMeta[] = [
  {
    id: 'foundry-pour',
    building: 'foundry',
    title: 'Pour molds',
    instruction: 'Set the hot ingot in the mold.',
    escalation: 'A second mold is hot — either cradle counts.',
    propId: 'glass-ingot',
    socketId: 'mold-cradle',
  },
  {
    id: 'foundry-charge',
    building: 'foundry',
    title: 'Charge furnace',
    instruction: 'Carry the shard billet into the furnace mouth.',
    escalation: 'The furnace opened a second mouth.',
    propId: 'shard-billet',
    socketId: 'furnace-mouth',
  },
  {
    id: 'foundry-quench',
    building: 'foundry',
    title: 'Quench blanks',
    instruction: 'Lower the glowing blank into the trough.',
    escalation: 'A second trough is ready.',
    propId: 'glow-blank',
    socketId: 'quench-trough',
  },
  {
    id: 'armory-lance',
    building: 'armory',
    title: 'Fit lances',
    instruction: 'Seat the glass lance in the frame socket.',
    escalation: 'A second socket opened on the frame.',
    propId: 'glass-lance',
    socketId: 'lance-socket',
  },
  {
    id: 'armory-hammer',
    building: 'armory',
    title: 'Strike plates',
    instruction: 'Set the hammer on the glowing plate.',
    escalation: 'A second plate needs a strike.',
    propId: 'plate-hammer',
    socketId: 'anvil-plate',
  },
  {
    id: 'armory-rack',
    building: 'armory',
    title: 'Rack shields',
    instruction: 'Hang the shield on the peg.',
    escalation: 'A higher peg is free.',
    propId: 'glass-shield',
    socketId: 'shield-peg',
  },
  {
    id: 'armory-temper',
    building: 'armory',
    title: 'Temper blades',
    instruction: 'Dip the glowing blade in the oil bath — boosts Dart & Rampart damage.',
    escalation: 'A second bath cooled — either channel strengthens your squad.',
    propId: 'temper-blade',
    socketId: 'oil-bath',
  },
  {
    id: 'waystation-crates',
    building: 'waystation',
    title: 'Shelve crates',
    instruction: 'Move the courier crate onto the shelf.',
    escalation: 'A second shelf slot lit up.',
    propId: 'courier-crate',
    socketId: 'shelf-slot',
  },
  {
    id: 'waystation-sort',
    building: 'waystation',
    title: 'Sort bins',
    instruction: 'Drop the shard crate in the shard bin.',
    escalation: 'Flux crates arrived — the pink bin takes those.',
    propId: 'shard-crate',
    socketId: 'sort-bin',
    extraPropId: 'flux-crate',
    extraSocketId: 'sort-bin',
    extraKind: 'flux',
  },
  {
    id: 'waystation-valve',
    building: 'waystation',
    title: 'Pump valve',
    instruction: 'Push the flux lever down onto the stop.',
    escalation: 'A second valve needs pumping.',
    propId: 'flux-lever',
    socketId: 'valve-stop',
  },
];

export function scenesForBuilding(kind: BuildingKind): SceneMeta[] {
  return SCENE_CATALOG.filter((scene) => scene.building === kind);
}

export function sceneMeta(id: string): SceneMeta | undefined {
  return SCENE_CATALOG.find((scene) => scene.id === id);
}

/** Every prop id a scene can spawn, including the late second beat. */
export function catalogPropIds(): string[] {
  const ids = new Set<string>();
  for (const scene of SCENE_CATALOG) {
    ids.add(scene.propId);
    ids.add(scene.socketId);
    if (scene.extraPropId) ids.add(scene.extraPropId);
    if (scene.extraSocketId) ids.add(scene.extraSocketId);
  }
  return [...ids];
}
