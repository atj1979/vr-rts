/**
 * Named actions for training scenes.
 *
 * Scenes never read gamepads, gestures, or mouse buttons. They consume
 * {@link HandActions} produced from this map. A remappable controls layer can
 * replace the chords in {@link defaultActionMap} without editing a scene.
 *
 * Defaults:
 * - scene.grab / scene.release — controller grip, hand pinch, hand fist, desktop left mouse on a piece
 * - scene.poke — controller trigger or a fingertip on the Return bar, desktop left click on it
 * - scene.start — the same poke on the Start button, or Enter
 * - scene.toggleExample — the same poke on the example toggle
 *
 * When grab and a button action share a mouse button, a click on a button is that
 * button's action and a click on a prop is grab.
 */

export const SCENE_GRAB = 'scene.grab';
export const SCENE_RELEASE = 'scene.release';
export const SCENE_POKE = 'scene.poke';
export const SCENE_START = 'scene.start';
export const SCENE_TOGGLE_EXAMPLE = 'scene.toggleExample';

export type ControlPoint = 'start' | 'toggle' | 'return' | 'none';

export interface ActionChord {
  /** Quest: 0 trigger, 1 grip. */
  xrButtons: number[];
  hands: Array<'pinch' | 'fist' | 'poke'>;
  /** 0 left, 2 right. */
  mouse: number[];
  /** KeyboardEvent.code values, for actions that are not aimed. */
  keys: string[];
}

export interface ActionMap {
  bindings: Record<string, ActionChord>;
}

export function defaultActionMap(): ActionMap {
  return {
    bindings: {
      [SCENE_GRAB]: { xrButtons: [1], hands: ['pinch', 'fist'], mouse: [0], keys: [] },
      [SCENE_RELEASE]: { xrButtons: [1], hands: ['pinch', 'fist'], mouse: [0], keys: [] },
      [SCENE_POKE]: { xrButtons: [0], hands: ['poke'], mouse: [0], keys: [] },
      [SCENE_START]: { xrButtons: [0], hands: ['poke'], mouse: [0], keys: ['Enter'] },
      [SCENE_TOGGLE_EXAMPLE]: { xrButtons: [0], hands: ['poke'], mouse: [0], keys: [] },
    },
  };
}

export interface HandProbe {
  xrButtons: boolean[];
  prevXrButtons: boolean[];
  pinch: boolean;
  prevPinch: boolean;
  fist: boolean;
  prevFist: boolean;
  poke: boolean;
  prevPoke: boolean;
  mouse: boolean[];
  prevMouse: boolean[];
  pointing: ControlPoint;
  prevPointing: ControlPoint;
}

export interface HandActions {
  grabDown: boolean;
  grabHeld: boolean;
  releaseDown: boolean;
  pokeDown: boolean;
  pokeHeld: boolean;
  startDown: boolean;
  toggleDown: boolean;
}

export function emptyProbe(): HandProbe {
  return {
    xrButtons: [],
    prevXrButtons: [],
    pinch: false,
    prevPinch: false,
    fist: false,
    prevFist: false,
    poke: false,
    prevPoke: false,
    mouse: [],
    prevMouse: [],
    pointing: 'none',
    prevPointing: 'none',
  };
}

/** True when a keyboard code is bound to scene.start. */
export function keyStartsDrill(map: ActionMap, code: string): boolean {
  return map.bindings[SCENE_START]?.keys.includes(code) ?? false;
}

export function resolveHandActions(map: ActionMap, probe: HandProbe): HandActions {
  const grabNow = chordHeld(map, SCENE_GRAB, probe, false);
  const grabPrev = chordHeld(map, SCENE_GRAB, probe, true);
  const releaseNow = chordHeld(map, SCENE_RELEASE, probe, false);
  const releasePrev = chordHeld(map, SCENE_RELEASE, probe, true);
  const pokeNow = aimed(map, SCENE_POKE, probe, false, 'return');
  const pokePrev = aimed(map, SCENE_POKE, probe, true, 'return');
  const startNow = aimed(map, SCENE_START, probe, false, 'start');
  const startPrev = aimed(map, SCENE_START, probe, true, 'start');
  const toggleNow = aimed(map, SCENE_TOGGLE_EXAMPLE, probe, false, 'toggle');
  const togglePrev = aimed(map, SCENE_TOGGLE_EXAMPLE, probe, true, 'toggle');
  return {
    grabHeld: grabNow,
    grabDown: grabNow && !grabPrev,
    releaseDown: !releaseNow && releasePrev,
    pokeHeld: pokeNow,
    pokeDown: pokeNow && !pokePrev,
    startDown: startNow && !startPrev,
    toggleDown: toggleNow && !togglePrev,
  };
}

function chordHeld(map: ActionMap, action: string, probe: HandProbe, prev: boolean): boolean {
  const chord = map.bindings[action];
  if (!chord) return false;
  const buttons = prev ? probe.prevXrButtons : probe.xrButtons;
  const pinch = prev ? probe.prevPinch : probe.pinch;
  const fist = prev ? probe.prevFist : probe.fist;
  const mouse = prev ? probe.prevMouse : probe.mouse;
  const pointing = prev ? probe.prevPointing : probe.pointing;
  if (chord.xrButtons.some((index) => index !== 0 && buttons[index])) return true;
  if (chord.hands.includes('pinch') && pinch) return true;
  if (chord.hands.includes('fist') && fist) return true;
  return mouseActive(action, chord, mouse, pointing);
}

function aimed(map: ActionMap, action: string, probe: HandProbe, prev: boolean, target: ControlPoint): boolean {
  const chord = map.bindings[action];
  if (!chord) return false;
  const pointing = prev ? probe.prevPointing : probe.pointing;
  if (pointing !== target) return false;
  const buttons = prev ? probe.prevXrButtons : probe.xrButtons;
  const poke = prev ? probe.prevPoke : probe.poke;
  const mouse = prev ? probe.prevMouse : probe.mouse;
  if (chord.xrButtons.some((index) => buttons[index])) return true;
  if (chord.hands.includes('poke') && poke) return true;
  return chord.mouse.some((index) => mouse[index]);
}

function mouseActive(action: string, chord: ActionChord, mouse: boolean[], pointing: ControlPoint): boolean {
  const down = chord.mouse.some((index) => mouse[index]);
  if (!down) return false;
  if (action === SCENE_GRAB || action === SCENE_RELEASE) return pointing === 'none';
  return false;
}
