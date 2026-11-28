/**
 * Named actions for training scenes.
 *
 * Scenes never read gamepads, gestures, or mouse buttons. They consume
 * {@link HandActions} produced from this map. A remappable controls layer can
 * replace the chords in {@link defaultActionMap} without editing a scene.
 *
 * Defaults:
 * - scene.grab / scene.release — controller grip, hand pinch, hand fist, desktop left mouse
 * - scene.poke — controller trigger, a hand poke against a button, desktop left mouse on a button
 *
 * When grab and poke share a mouse button, a click on a button is poke and a click on a prop is grab.
 */

export const SCENE_GRAB = 'scene.grab';
export const SCENE_RELEASE = 'scene.release';
export const SCENE_POKE = 'scene.poke';

export interface ActionChord {
  /** Quest: 0 trigger, 1 grip. */
  xrButtons: number[];
  hands: Array<'pinch' | 'fist' | 'poke'>;
  /** 0 left, 2 right. */
  mouse: number[];
}

export interface ActionMap {
  bindings: Record<string, ActionChord>;
}

export function defaultActionMap(): ActionMap {
  return {
    bindings: {
      [SCENE_GRAB]: { xrButtons: [1], hands: ['pinch', 'fist'], mouse: [0] },
      [SCENE_RELEASE]: { xrButtons: [1], hands: ['pinch', 'fist'], mouse: [0] },
      [SCENE_POKE]: { xrButtons: [0], hands: ['poke'], mouse: [0] },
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
  pointingAtButton: boolean;
  prevPointingAtButton: boolean;
}

export interface HandActions {
  grabDown: boolean;
  grabHeld: boolean;
  releaseDown: boolean;
  pokeDown: boolean;
  pokeHeld: boolean;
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
    pointingAtButton: false,
    prevPointingAtButton: false,
  };
}

export function resolveHandActions(map: ActionMap, probe: HandProbe): HandActions {
  const grabNow = chordHeld(map, SCENE_GRAB, probe, false);
  const grabPrev = chordHeld(map, SCENE_GRAB, probe, true);
  const releaseNow = chordHeld(map, SCENE_RELEASE, probe, false);
  const releasePrev = chordHeld(map, SCENE_RELEASE, probe, true);
  const pokeNow = chordHeld(map, SCENE_POKE, probe, false);
  const pokePrev = chordHeld(map, SCENE_POKE, probe, true);
  return {
    grabHeld: grabNow,
    grabDown: grabNow && !grabPrev,
    releaseDown: !releaseNow && releasePrev,
    pokeHeld: pokeNow,
    pokeDown: pokeNow && !pokePrev,
  };
}

function chordHeld(map: ActionMap, action: string, probe: HandProbe, prev: boolean): boolean {
  const chord = map.bindings[action];
  if (!chord) return false;
  const buttons = prev ? probe.prevXrButtons : probe.xrButtons;
  const pinch = prev ? probe.prevPinch : probe.pinch;
  const fist = prev ? probe.prevFist : probe.fist;
  const poke = prev ? probe.prevPoke : probe.poke;
  const mouse = prev ? probe.prevMouse : probe.mouse;
  const pointing = prev ? probe.prevPointingAtButton : probe.pointingAtButton;
  if (chord.xrButtons.some((index) => buttons[index])) return true;
  if (chord.hands.includes('pinch') && pinch) return true;
  if (chord.hands.includes('fist') && fist) return true;
  if (chord.hands.includes('poke') && poke) return true;
  return mouseActive(map, action, chord, mouse, pointing);
}

function mouseActive(map: ActionMap, action: string, chord: ActionChord, mouse: boolean[], pointing: boolean): boolean {
  const down = chord.mouse.some((index) => mouse[index]);
  if (!down) return false;
  const otherName = action === SCENE_POKE ? SCENE_GRAB : SCENE_POKE;
  const other = map.bindings[otherName];
  const shared = !!other && chord.mouse.some((index) => other.mouse.includes(index));
  if (!shared) return true;
  if (action === SCENE_POKE) return pointing;
  return !pointing;
}
