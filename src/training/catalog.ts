import type { BuildingKind } from '../sim/defs.ts';

/**
 * Scene list for the training registry. No three.js here so the sim tests can
 * check that every building has scenes and every prop id is in the manifest.
 */
export type DrillMode = 'sequence' | 'sort' | 'strike' | 'quench';

export interface SceneMeta {
  id: string;
  building: BuildingKind;
  title: string;
  /** Physical VR interaction style for this drill. */
  mode: DrillMode;
  /** Production drill duration in seconds (always <= 20s). */
  duration: number;
  /** One line, shown before any optional second beat. */
  instruction: string;
  escalation: string;
  /** Carried prop. Opening action is: move this onto `socketId`. */
  propId: string;
  socketId: string;
  /** Optional second prop/socket revealed for sorting or multi-station drills. */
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
    mode: 'sequence',
    duration: 16,
    instruction: 'Pour the hot ingot into the lit mold cradle.',
    escalation: 'Third cradle lit — follow the glowing ring!',
    propId: 'glass-ingot',
    socketId: 'mold-cradle',
  },
  {
    id: 'foundry-charge',
    building: 'foundry',
    title: 'Charge furnace',
    mode: 'sequence',
    duration: 16,
    instruction: 'Feed the shard billet into the lit furnace mouth.',
    escalation: 'Furnace flaring — hit each glowing mouth in turn!',
    propId: 'shard-billet',
    socketId: 'furnace-mouth',
  },
  {
    id: 'foundry-quench',
    building: 'foundry',
    title: 'Quench blanks',
    mode: 'quench',
    duration: 18,
    instruction: 'Hold the blank in the trough until cyan, then lift.',
    escalation: 'Second trough ready — dip & hold the glowing bath!',
    propId: 'glow-blank',
    socketId: 'quench-trough',
  },
  {
    id: 'armory-lance',
    building: 'armory',
    title: 'Fit lances',
    mode: 'sequence',
    duration: 16,
    instruction: 'Seat each glass lance in the lit rack socket.',
    escalation: 'Upper rack open — follow the lit socket!',
    propId: 'glass-lance',
    socketId: 'lance-socket',
  },
  {
    id: 'armory-hammer',
    building: 'armory',
    title: 'Strike plates',
    mode: 'strike',
    duration: 15,
    instruction: 'Hold the hammer and strike each lit anvil plate!',
    escalation: 'Double heat — swing left-right between glowing plates!',
    propId: 'plate-hammer',
    socketId: 'anvil-plate',
  },
  {
    id: 'armory-rack',
    building: 'armory',
    title: 'Rack shields',
    mode: 'sequence',
    duration: 16,
    instruction: 'Hang each shield on the glowing wall peg.',
    escalation: 'High peg lit — keep the streak going!',
    propId: 'glass-shield',
    socketId: 'shield-peg',
  },
  {
    id: 'armory-temper',
    building: 'armory',
    title: 'Temper blades',
    mode: 'quench',
    duration: 18,
    instruction: 'Hold the blade in the oil bath until cyan, then lift.',
    escalation: 'Second bath cooled — dip & hold the active bath!',
    propId: 'temper-blade',
    socketId: 'oil-bath',
  },
  {
    id: 'waystation-crates',
    building: 'waystation',
    title: 'Shelve crates',
    mode: 'sequence',
    duration: 16,
    instruction: 'Load each courier crate onto the glowing shelf bay.',
    escalation: 'Top shelf lit — route crates to the active bay!',
    propId: 'courier-crate',
    socketId: 'shelf-slot',
  },
  {
    id: 'waystation-sort',
    building: 'waystation',
    title: 'Sort bins',
    mode: 'sort',
    duration: 18,
    instruction: 'Sort each crate to its matching bin (Cyan / Pink).',
    escalation: 'Rush delivery — sort fast for streak points!',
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
    mode: 'strike',
    duration: 15,
    instruction: 'Hold the lever and pump down-and-up between stops!',
    escalation: 'Pressure rising — keep pumping without letting go!',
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
