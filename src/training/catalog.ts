import type { BuildingKind } from '../sim/defs.ts';

/**
 * Scene list for the training registry. No three.js here so the sim tests can
 * check that every building has 2 drills and every prop id is in the manifest.
 */
export type DrillMode =
  | 'kiln'
  | 'quench'
  | 'assemble'
  | 'strike'
  | 'sort'
  | 'pump'
  | 'align'
  | 'sequence';

export interface AssemblyPartMeta {
  prop: string;
  label: string;
  home: [number, number, number];
  slot: [number, number, number];
}

export interface SceneMeta {
  id: string;
  building: BuildingKind;
  title: string;
  /** Physical VR interaction style for this drill. */
  mode: DrillMode;
  /** Production drill duration in seconds (always <= 20s). */
  duration: number;
  /** Ergonomic desktop drag plane matching the drill's physical motion. */
  dragPlane: 'bench' | 'vertical' | 'tilted';
  /** One line shown at start of drill. */
  instruction: string;
  /** Updated instruction shown at 50% duration. */
  escalation: string;
  /** Primary carried prop (or tool/handle). */
  propId: string;
  /** Primary target socket (or mold/trough/stop). */
  socketId: string;
  /** Secondary prop for dual-item drills (e.g., sorting crates). */
  extraPropId?: string;
  /** Secondary socket / station prop (e.g., right sort bin). */
  extraSocketId?: string;
  /** When set, the extra piece only fits the extra socket (sort bins). */
  extraKind?: string;
  /** Final receiving rack/rail for multi-stage kiln or quench drills. */
  rackProp?: string;
  /** Ordered multi-part specs for `assemble` drills. */
  parts?: readonly AssemblyPartMeta[];
}

export const SCENE_CATALOG: readonly SceneMeta[] = [
  /* ─── FOUNDRY (2 glassworks drills) ──────────────────────────── */
  {
    id: 'foundry-cylinder',
    building: 'foundry',
    title: 'Shape cylinders',
    mode: 'kiln',
    duration: 20,
    dragPlane: 'bench',
    instruction: 'Hold molten gather in the mold until blown, then rack it.',
    escalation: 'Furnace roaring — form cylinders fast for streak bonus!',
    propId: 'molten-gather',
    socketId: 'cylinder-mold',
    rackProp: 'anneal-rack',
  },
  {
    id: 'foundry-quench',
    building: 'foundry',
    title: 'Cast & quench',
    mode: 'quench',
    duration: 20,
    dragPlane: 'tilted',
    instruction: 'Dip ingot into the trough until cyan, then lift to rail.',
    escalation: 'Steam rising — quench fast and rack every glowing bar!',
    propId: 'glass-ingot',
    socketId: 'quench-trough',
    rackProp: 'cooling-rail',
  },

  /* ─── ARMORY (2 weaponsmith drills) ──────────────────────────── */
  {
    id: 'armory-assemble',
    building: 'armory',
    title: 'Assemble lance',
    mode: 'assemble',
    duration: 20,
    dragPlane: 'bench',
    instruction: 'Snap shaft, collar, and crystal tip onto the lance jig.',
    escalation: 'Fresh jig ready — assemble complete lances for +15!',
    propId: 'lance-shaft',
    socketId: 'lance-jig',
    parts: [
      { prop: 'lance-shaft', label: 'Shaft', home: [-0.46, 1.24, -0.44], slot: [-0.14, 1.32, -0.52] },
      { prop: 'lance-collar', label: 'Collar', home: [-0.18, 1.24, -0.32], slot: [0.02, 1.32, -0.52] },
      { prop: 'lance-tip', label: 'Tip', home: [0.46, 1.24, -0.44], slot: [0.16, 1.32, -0.52] },
    ],
  },
  {
    id: 'armory-hammer',
    building: 'armory',
    title: 'Forge plates',
    mode: 'strike',
    duration: 20,
    dragPlane: 'bench',
    instruction: 'Grip the hammer and strike each glowing hot anvil plate!',
    escalation: 'Double heat — hammer left-right between glowing plates!',
    propId: 'plate-hammer',
    socketId: 'anvil-plate',
    rackProp: 'horned-anvil',
  },

  /* ─── WAYSTATION (2 logistics & flux drills) ─────────────────── */
  {
    id: 'waystation-sort',
    building: 'waystation',
    title: 'Sort cargo',
    mode: 'sort',
    duration: 20,
    dragPlane: 'bench',
    instruction: 'Sort cyan Shard crates left and pink Flux crates right.',
    escalation: 'Rush delivery — keep sorting streaks alive!',
    propId: 'shard-crate',
    socketId: 'sort-bin',
    extraPropId: 'flux-crate',
    extraSocketId: 'sort-bin',
    extraKind: 'flux',
  },
  {
    id: 'waystation-valve',
    building: 'waystation',
    title: 'Prime manifold',
    mode: 'pump',
    duration: 20,
    dragPlane: 'vertical',
    instruction: 'Grip the brass lever and pump high-to-low between stops!',
    escalation: 'Flux surging — keep the manifold pumping smoothly!',
    propId: 'flux-lever',
    socketId: 'valve-stop',
  },

  /* ─── PRISM SPIRE (2 observatory drills) ─────────────────────── */
  {
    id: 'spire-align',
    building: 'spire',
    title: 'Focus lenses',
    mode: 'align',
    duration: 20,
    dragPlane: 'bench',
    instruction: 'Seat mirror lenses in lit mounts to fire prism beams!',
    escalation: 'Full arc lit — lock all 3 mirrors into the crystal!',
    propId: 'prism-lens',
    socketId: 'lens-mount',
  },
  {
    id: 'spire-charge',
    building: 'spire',
    title: 'Load condensers',
    mode: 'sequence',
    duration: 20,
    dragPlane: 'bench',
    instruction: 'Slot charged condenser cells into the glowing cradles.',
    escalation: 'Peak charge — energize every conduit ring around Spire!',
    propId: 'condenser-cell',
    socketId: 'condenser-cradle',
  },
];

export function scenesForBuilding(kind: BuildingKind): SceneMeta[] {
  return SCENE_CATALOG.filter((scene) => scene.building === kind);
}

export function sceneMeta(id: string): SceneMeta | undefined {
  return SCENE_CATALOG.find((scene) => scene.id === id);
}

/** Every prop id a scene can spawn, including racks and assembly sub-parts. */
export function catalogPropIds(): string[] {
  const ids = new Set<string>();
  for (const scene of SCENE_CATALOG) {
    ids.add(scene.propId);
    ids.add(scene.socketId);
    if (scene.extraPropId) ids.add(scene.extraPropId);
    if (scene.extraSocketId) ids.add(scene.extraSocketId);
    if (scene.rackProp) ids.add(scene.rackProp);
    if (scene.parts) {
      for (const part of scene.parts) ids.add(part.prop);
    }
  }
  return [...ids];
}
