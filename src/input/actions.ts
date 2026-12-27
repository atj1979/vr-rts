import { addDefaultBinding, type InputSource } from './profiles.ts';

/** Where a binding layer applies. The active layer swaps with the mode. */
export type ContextId = 'battlefield' | 'placement' | 'menu' | 'scene';

export type ActionKind = 'instant' | 'hold';

export interface ActionDefinition {
  id: string;
  label: string;
  group: string;
  kind: ActionKind;
  /** Contexts where the action is offered in the remap list. */
  contexts: ContextId[];
}

export interface ActionDefaults {
  context: ContextId;
  input: InputSource;
  /** Builtin profile ids. Omit to add the binding on every builtin profile. */
  profiles?: string[];
}

const registry = new Map<string, ActionDefinition>();

/**
 * Register a game function. Bindings and the remap UI pick it up immediately.
 * Another mode (for example a training scene) can call this at startup and
 * `onAction` to handle the pulse. Pass `defaults` to seed builtin profiles
 * when that action is not already bound in the layer.
 */
export function registerAction(def: ActionDefinition, defaults?: ActionDefaults[]): void {
  registry.set(def.id, def);
  for (const entry of defaults ?? []) {
    addDefaultBinding(entry.context, { action: def.id, input: entry.input }, entry.profiles);
  }
}

export function getAction(id: string): ActionDefinition | undefined {
  return registry.get(id);
}

export function listActions(): ActionDefinition[] {
  return [...registry.values()];
}

function define(def: ActionDefinition): void {
  registry.set(def.id, def);
}

const play: ContextId[] = ['battlefield', 'placement'];
const all: ContextId[] = ['battlefield', 'placement', 'menu'];

define({ id: 'select', label: 'Select', group: 'Pointer', kind: 'instant', contexts: ['battlefield'] });
define({ id: 'select.add', label: 'Add to selection', group: 'Pointer', kind: 'instant', contexts: ['battlefield'] });
define({ id: 'select.box', label: 'Box-select', group: 'Pointer', kind: 'instant', contexts: ['battlefield'] });
define({ id: 'select.box.add', label: 'Box-select (add)', group: 'Pointer', kind: 'instant', contexts: ['battlefield'] });
define({ id: 'select.clear', label: 'Clear selection', group: 'Pointer', kind: 'instant', contexts: ['battlefield'] });
define({ id: 'select.modifier', label: 'Additive modifier', group: 'Pointer', kind: 'hold', contexts: ['battlefield'] });
define({ id: 'command', label: 'Command', group: 'Pointer', kind: 'instant', contexts: ['battlefield'] });
define({ id: 'pointer.use', label: 'Point (select or command)', group: 'Pointer', kind: 'instant', contexts: ['battlefield'] });
define({ id: 'ui.poke', label: 'Poke a panel', group: 'Pointer', kind: 'instant', contexts: all });

define({ id: 'order.stop', label: 'Stop', group: 'Orders', kind: 'instant', contexts: play });
define({ id: 'order.hold', label: 'Hold', group: 'Orders', kind: 'instant', contexts: play });
define({ id: 'order.patrol', label: 'Patrol route', group: 'Orders', kind: 'instant', contexts: play });
define({ id: 'match.pause', label: 'Pause / resume match', group: 'System', kind: 'instant', contexts: play });
define({ id: 'order.gather', label: 'Gather nearest', group: 'Orders', kind: 'instant', contexts: play });
define({ id: 'order.return', label: 'Return cargo', group: 'Orders', kind: 'instant', contexts: play });
define({ id: 'order.engage', label: 'Engage foe', group: 'Orders', kind: 'instant', contexts: play });
define({ id: 'order.focus', label: 'Focus target (squad volley)', group: 'Orders', kind: 'instant', contexts: play });
define({ id: 'order.retreat', label: 'Retreat to Command Rig', group: 'Orders', kind: 'instant', contexts: play });
define({ id: 'order.assistSelected', label: 'Send builder', group: 'Orders', kind: 'instant', contexts: play });
define({ id: 'order.callIdle', label: 'Call idle Riggers', group: 'Orders', kind: 'instant', contexts: play });

for (const n of [1, 2, 3, 4, 5] as const) {
  define({ id: `slot.${n}`, label: `Context action ${n}`, group: 'Contextual', kind: 'instant', contexts: play });
}

define({ id: 'build.menu', label: 'Build menu', group: 'Build', kind: 'instant', contexts: play });
define({ id: 'build.armory', label: 'Place Armory', group: 'Build', kind: 'instant', contexts: play });
define({ id: 'build.waystation', label: 'Place Forward Outpost', group: 'Build', kind: 'instant', contexts: play });
define({ id: 'build.confirm', label: 'Confirm placement', group: 'Build', kind: 'instant', contexts: ['placement'] });
define({ id: 'build.cancel', label: 'Cancel placement', group: 'Build', kind: 'instant', contexts: ['placement'] });

define({ id: 'train.courier', label: 'Train Rigger', group: 'Train', kind: 'instant', contexts: play });
define({ id: 'train.dart', label: 'Train Rifle Trooper', group: 'Train', kind: 'instant', contexts: play });
define({ id: 'train.rampart', label: 'Train Bulwark', group: 'Train', kind: 'instant', contexts: play });
define({ id: 'train.prism', label: 'Train Railgun Marksman', group: 'Train', kind: 'instant', contexts: play });
define({ id: 'train.bastion', label: 'Train Siege Mech', group: 'Train', kind: 'instant', contexts: play });
define({ id: 'kiln.lance', label: 'Breach Doctrine', group: 'Train', kind: 'instant', contexts: play });
define({ id: 'kiln.plate', label: 'Bulwark Doctrine', group: 'Train', kind: 'instant', contexts: play });
export const TRAIN_DRILL = 'train.drill';
define({ id: TRAIN_DRILL, label: 'Start workshop job', group: 'Train', kind: 'instant', contexts: ['battlefield'] });

define({ id: 'select.foundry', label: 'Select Command Rig', group: 'Select', kind: 'instant', contexts: play });
define({ id: 'select.armory', label: 'Select Armory', group: 'Select', kind: 'instant', contexts: play });
define({ id: 'select.idle', label: 'Select idle Riggers', group: 'Select', kind: 'instant', contexts: play });
define({ id: 'select.combat', label: 'Select combat squad', group: 'Select', kind: 'instant', contexts: play });
define({ id: 'select.couriers', label: 'Keep Riggers selected', group: 'Select', kind: 'instant', contexts: play });

for (const n of [1, 2, 3] as const) {
  define({ id: `group.smart.${n}`, label: `Group ${n} (save / recall)`, group: 'Groups', kind: 'instant', contexts: play });
  define({ id: `group.save.${n}`, label: `Save control group ${n}`, group: 'Groups', kind: 'instant', contexts: play });
  define({ id: `group.recall.${n}`, label: `Recall control group ${n}`, group: 'Groups', kind: 'instant', contexts: play });
}

define({ id: 'camera.pan.forward', label: 'Pan forward', group: 'Camera', kind: 'hold', contexts: play });
define({ id: 'camera.pan.back', label: 'Pan back', group: 'Camera', kind: 'hold', contexts: play });
define({ id: 'camera.pan.left', label: 'Pan left', group: 'Camera', kind: 'hold', contexts: play });
define({ id: 'camera.pan.right', label: 'Pan right', group: 'Camera', kind: 'hold', contexts: play });
define({ id: 'camera.pan.pointer', label: 'Drag-pan', group: 'Camera', kind: 'hold', contexts: play });
define({ id: 'camera.orbit.left', label: 'Orbit left', group: 'Camera', kind: 'hold', contexts: play });
define({ id: 'camera.orbit.right', label: 'Orbit right', group: 'Camera', kind: 'hold', contexts: play });
define({ id: 'camera.orbit.pointer', label: 'Drag-orbit', group: 'Camera', kind: 'hold', contexts: play });
define({ id: 'camera.zoom.in', label: 'Zoom in', group: 'Camera', kind: 'hold', contexts: play });
define({ id: 'camera.zoom.out', label: 'Zoom out', group: 'Camera', kind: 'hold', contexts: play });
define({ id: 'camera.home', label: 'Look at Foundry', group: 'Camera', kind: 'instant', contexts: play });
define({ id: 'alert.look', label: 'Look at contact', group: 'Camera', kind: 'instant', contexts: play });
define({ id: 'camera.reset', label: 'Reset view', group: 'Camera', kind: 'instant', contexts: play });
define({ id: 'camera.focus', label: 'Focus minimap point', group: 'Camera', kind: 'instant', contexts: play });
define({ id: 'camera.trench', label: 'Trench-level zoom', group: 'Camera', kind: 'instant', contexts: play });
define({ id: 'drop.beacon', label: 'Drop-pod beacon', group: 'Orders', kind: 'instant', contexts: play });
define({ id: 'order.arc', label: 'Draw attack arc', group: 'Orders', kind: 'instant', contexts: play });
define({ id: 'doctrine.lever', label: 'Doctrine lever', group: 'Train', kind: 'instant', contexts: play });
define({ id: 'doctrine.power', label: 'Doctrine signature power', group: 'Orders', kind: 'instant', contexts: play });
define({ id: 'tether.bridge', label: 'Link tether bridge', group: 'Orders', kind: 'instant', contexts: play });
define({ id: 'level.focus', label: 'Cycle deck focus', group: 'Camera', kind: 'instant', contexts: play });
define({ id: 'fp.spire', label: 'Man Auto-Turret', group: 'Orders', kind: 'instant', contexts: play });
define({ id: 'fp.orbital', label: 'Orbital Battery', group: 'Orders', kind: 'instant', contexts: play });
define({ id: 'fp.unit', label: 'Pilot Unit', group: 'Orders', kind: 'instant', contexts: play });
define({ id: 'fp.laser', label: 'Laser Designator', group: 'Orders', kind: 'instant', contexts: play });
define({ id: 'fp.mortar', label: 'EMP Mortar', group: 'Orders', kind: 'instant', contexts: play });

define({ id: 'table.tilt.near', label: 'Tip table toward you', group: 'Table', kind: 'hold', contexts: play });
define({ id: 'table.tilt.far', label: 'Tip table back', group: 'Table', kind: 'hold', contexts: play });
define({ id: 'table.tilt.step', label: 'Cycle table lean', group: 'Table', kind: 'instant', contexts: play });
define({ id: 'table.recenter', label: 'Recenter VR table', group: 'Table', kind: 'instant', contexts: play });
define({ id: 'table.grab', label: 'Grab table', group: 'Table', kind: 'hold', contexts: play });
define({ id: 'table.scale', label: 'Scale table', group: 'Table', kind: 'hold', contexts: play });

define({ id: 'menu.toggle', label: 'Open menu', group: 'Menu', kind: 'instant', contexts: ['battlefield', 'placement'] });
define({ id: 'menu.close', label: 'Close menu', group: 'Menu', kind: 'instant', contexts: ['menu'] });
define({ id: 'menu.point', label: 'Point at menu', group: 'Menu', kind: 'instant', contexts: ['menu'] });
define({ id: 'match.restart', label: 'New skirmish', group: 'Menu', kind: 'instant', contexts: ['menu'] });

export const SCENE_GRAB = 'scene.grab';
export const SCENE_RELEASE = 'scene.release';
export const SCENE_POKE = 'scene.poke';
export const SCENE_START = 'scene.start';
export const SCENE_TOGGLE_EXAMPLE = 'scene.toggleExample';
export const SCENE_EXIT = 'scene.exit';

define({ id: SCENE_GRAB, label: 'Scene grab', group: 'Scene', kind: 'hold', contexts: ['scene'] });
define({ id: SCENE_RELEASE, label: 'Scene release', group: 'Scene', kind: 'instant', contexts: ['scene'] });
define({ id: SCENE_POKE, label: 'Scene poke', group: 'Scene', kind: 'instant', contexts: ['scene'] });
define({ id: SCENE_START, label: 'Start scene', group: 'Scene', kind: 'instant', contexts: ['scene'] });
define({ id: SCENE_TOGGLE_EXAMPLE, label: 'Toggle example', group: 'Scene', kind: 'instant', contexts: ['scene'] });
define({ id: SCENE_EXIT, label: 'Exit scene', group: 'Scene', kind: 'instant', contexts: ['scene'] });
