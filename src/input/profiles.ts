import type { ContextId } from './actions.ts';

export type HandId = 'left' | 'right' | 'either';
export type WristHand = 'left' | 'right';

export type InputSource =
  | { kind: 'key'; code: string; gesture: 'press' | 'hold'; ctrl?: boolean; shift?: boolean; alt?: boolean; meta?: boolean }
  | { kind: 'mouse'; button: 'left' | 'right' | 'middle'; gesture: 'click' | 'drag'; shift?: boolean; ctrl?: boolean; alt?: boolean }
  | { kind: 'wheel'; direction: 'up' | 'down' }
  | { kind: 'controller'; hand: HandId; control: 'trigger' | 'grip' | 'primary' | 'secondary'; gesture: 'click' | 'hold' | 'drag' }
  | { kind: 'axis'; hand: 'left' | 'right'; axis: 'stickX' | 'stickY'; sign: 1 | -1 }
  | { kind: 'gesture'; hand: HandId; gesture: 'pinch' | 'fist' | 'poke'; phase: 'click' | 'hold' | 'drag' };

export interface Binding {
  action: string;
  input: InputSource;
}

export interface ControlProfile {
  id: string;
  name: string;
  builtin: boolean;
  /** Which wrist wears the command panel. Right-handed play uses the left wrist. */
  wrist: WristHand;
  /** Builtin id restored by Reset. */
  resetTo: string;
  layers: Record<ContextId, Binding[]>;
}

export interface ControlsStore {
  version: 1;
  activeProfileId: string;
  profiles: ControlProfile[];
}

export const CONTEXTS: ContextId[] = ['battlefield', 'placement', 'menu', 'scene'];
const STORAGE_KEY = 'glassreach.controls.v3';

interface ExtraDefault {
  context: ContextId;
  binding: Binding;
  profiles?: string[];
}

const extraDefaults: ExtraDefault[] = [];
let store: ControlsStore | null = null;

export function addDefaultBinding(context: ContextId, binding: Binding, profiles?: string[]): void {
  extraDefaults.push({ context, binding, profiles });
  if (!store) return;
  for (const profile of store.profiles) {
    if (profiles && !profiles.includes(profile.id)) continue;
    const layer = profile.layers[context];
    const exists = layer.some((item) => item.action === binding.action && inputKey(item.input) === inputKey(binding.input));
    if (!exists) layer.push(structuredClone(binding));
  }
  saveControls(store);
}

export function inputKey(input: InputSource): string {
  switch (input.kind) {
    case 'key':
      return `key:${input.code}:${input.gesture}:${flag(input.ctrl)}${flag(input.shift)}${flag(input.alt)}${flag(input.meta)}`;
    case 'mouse':
      return `mouse:${input.button}:${input.gesture}:${flag(input.shift)}${flag(input.ctrl)}${flag(input.alt)}`;
    case 'wheel':
      return `wheel:${input.direction}`;
    case 'controller':
      return `ctrl:${input.hand}:${input.control}:${input.gesture}`;
    case 'axis':
      return `axis:${input.hand}:${input.axis}:${input.sign}`;
    case 'gesture':
      return `gesture:${input.hand}:${input.gesture}:${input.phase}`;
    default:
      return 'unknown';
  }
}

function flag(value: boolean | undefined): string {
  return value ? '1' : '0';
}

export function inputLabel(input: InputSource): string {
  switch (input.kind) {
    case 'key': {
      const mods = `${input.ctrl ? 'Ctrl+' : ''}${input.shift ? 'Shift+' : ''}${input.alt ? 'Alt+' : ''}${input.meta ? 'Meta+' : ''}`;
      return `${mods}${keyName(input.code)}${input.gesture === 'hold' ? ' (hold)' : ''}`;
    }
    case 'mouse': {
      const button = input.button === 'left' ? 'Left' : input.button === 'right' ? 'Right' : 'Middle';
      const mods = `${input.shift ? 'Shift+' : ''}${input.ctrl ? 'Ctrl+' : ''}`;
      const gesture = input.gesture === 'drag' ? 'drag' : 'click';
      return `${mods}${button} ${gesture}`;
    }
    case 'wheel':
      return input.direction === 'up' ? 'Wheel up' : 'Wheel down';
    case 'controller':
      return `${handName(input.hand)} ${controlName(input.control)} ${input.gesture}`;
    case 'axis':
      return `${handName(input.hand)} stick ${input.axis === 'stickX' ? 'X' : 'Y'}${input.sign < 0 ? '−' : '+'}`;
    case 'gesture':
      return `${handName(input.hand)} ${input.gesture} ${input.phase}`;
    default:
      return 'Unbound';
  }
}

function keyName(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Arrow')) return code.slice(5);
  if (code === 'Space') return 'Space';
  if (code === 'Escape') return 'Esc';
  if (code === 'Backspace') return 'Bksp';
  if (code === 'Backquote') return '`';
  if (code === 'Minus') return '-';
  if (code === 'Equal') return '=';
  if (code === 'BracketLeft') return '[';
  if (code === 'BracketRight') return ']';
  if (code === 'Backslash') return '\\';
  if (code === 'Semicolon') return ';';
  if (code === 'Quote') return "'";
  if (code === 'Comma') return ',';
  if (code === 'Period') return '.';
  if (code === 'Slash') return '/';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  return code;
}

function handName(hand: HandId | 'left' | 'right'): string {
  if (hand === 'either') return 'Either';
  return hand === 'left' ? 'Left' : 'Right';
}

function controlName(control: 'trigger' | 'grip' | 'primary' | 'secondary'): string {
  if (control === 'trigger') return 'trigger';
  if (control === 'grip') return 'grip';
  if (control === 'primary') return 'A/X';
  return 'B/Y';
}

export function bindingsFor(profile: ControlProfile, context: ContextId, action: string): Binding[] {
  return profile.layers[context].filter((binding) => binding.action === action);
}

export function primaryHint(profile: ControlProfile, context: ContextId, action: string, preferXr = false): string {
  const found = bindingsFor(profile, context, action);
  if (preferXr) {
    const xr = found.find((binding) => binding.input.kind === 'controller' || binding.input.kind === 'gesture' || binding.input.kind === 'axis');
    const chosen = xr ?? found[0];
    return chosen ? inputLabel(chosen.input) : '—';
  }
  const key = found.find((binding) => binding.input.kind === 'key' && binding.input.gesture === 'press');
  const chosen = key ?? found[0];
  return chosen ? inputLabel(chosen.input) : '—';
}

export function findConflicts(layer: Binding[], input: InputSource, action: string): Binding[] {
  const key = inputKey(input);
  return layer.filter((binding) => binding.action !== action && inputKey(binding.input) === key);
}

export function getControls(): ControlsStore {
  if (!store) store = loadControls();
  return store;
}

export function activeProfile(current = getControls()): ControlProfile {
  return current.profiles.find((profile) => profile.id === current.activeProfileId) ?? current.profiles[0];
}

export function setActiveProfile(id: string): void {
  const current = getControls();
  if (!current.profiles.some((profile) => profile.id === id)) return;
  current.activeProfileId = id;
  saveControls(current);
}

export function replaceBinding(profileId: string, context: ContextId, action: string, input: InputSource): void {
  const profile = getControls().profiles.find((item) => item.id === profileId);
  if (!profile) return;
  const key = inputKey(input);
  profile.layers[context] = profile.layers[context].filter((binding) => inputKey(binding.input) !== key && !(binding.action === action && inputKey(binding.input) === key));
  profile.layers[context].push({ action, input: structuredClone(input) });
  saveControls(getControls());
}

export function addBinding(profileId: string, context: ContextId, action: string, input: InputSource): void {
  const profile = getControls().profiles.find((item) => item.id === profileId);
  if (!profile) return;
  const key = inputKey(input);
  const layer = profile.layers[context];
  if (!layer.some((binding) => binding.action === action && inputKey(binding.input) === key)) {
    layer.push({ action, input: structuredClone(input) });
  }
  saveControls(getControls());
}

export function resetProfile(profileId: string): void {
  const current = getControls();
  const profile = current.profiles.find((item) => item.id === profileId);
  if (!profile) return;
  const source = builtinProfiles().find((item) => item.id === profile.resetTo) ?? builtinProfiles()[0];
  profile.layers = cloneLayers(source.layers);
  profile.wrist = source.wrist;
  applyExtras(profile);
  saveControls(current);
}

export function createCustomProfile(fromId?: string): ControlProfile {
  const current = getControls();
  const source = current.profiles.find((item) => item.id === (fromId ?? current.activeProfileId)) ?? current.profiles[0];
  let n = 1;
  while (current.profiles.some((item) => item.id === `custom-${n}`)) n += 1;
  const profile: ControlProfile = {
    id: `custom-${n}`,
    name: `Custom ${n}`,
    builtin: false,
    wrist: source.wrist,
    resetTo: source.resetTo,
    layers: cloneLayers(source.layers),
  };
  current.profiles.push(profile);
  current.activeProfileId = profile.id;
  saveControls(current);
  return profile;
}

export function deleteProfile(profileId: string): void {
  const current = getControls();
  const profile = current.profiles.find((item) => item.id === profileId);
  if (!profile || profile.builtin) return;
  current.profiles = current.profiles.filter((item) => item.id !== profileId);
  if (current.activeProfileId === profileId) current.activeProfileId = 'default';
  saveControls(current);
}

export function exportControlsJson(current = getControls()): string {
  return JSON.stringify(current, null, 2);
}

export function importControlsJson(raw: string): { ok: boolean; reason?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'That file is not JSON.' };
  }
  const next = sanitizeStore(parsed);
  if (!next) return { ok: false, reason: 'That file is not a Glassreach control profile.' };
  store = next;
  saveControls(next);
  return { ok: true };
}

export function saveControls(current: ControlsStore): void {
  store = current;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    /* private mode or a full disk — the session still keeps the store */
  }
}

export function loadControls(): ControlsStore {
  const builtins = builtinProfiles();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { version: 1, activeProfileId: 'default', profiles: builtins };
    const parsed = sanitizeStore(JSON.parse(raw));
    if (!parsed) return { version: 1, activeProfileId: 'default', profiles: builtins };
    return parsed;
  } catch {
    return { version: 1, activeProfileId: 'default', profiles: builtins };
  }
}

export function builtinProfiles(): ControlProfile[] {
  const layers = buildLayers(desktopPlay(), xrPlay(), 'KeyM');
  const rightKb = buildLayers(desktopPlayRightHand(), mirrorBindings(xrPlay()), 'Backspace');
  const hands = handLayers(layers);
  return [
    { id: 'default', name: 'Left KB · Right Mouse', builtin: true, wrist: 'left', resetTo: 'default', layers },
    { id: 'left-handed', name: 'Right KB · Left Mouse', builtin: true, wrist: 'right', resetTo: 'left-handed', layers: rightKb },
    { id: 'hand-tracking', name: 'Hand-tracking', builtin: true, wrist: 'left', resetTo: 'hand-tracking', layers: hands },
  ];
}

function applyExtras(profile: ControlProfile): void {
  for (const extra of extraDefaults) {
    if (extra.profiles && !extra.profiles.includes(profile.id) && !extra.profiles.includes(profile.resetTo)) continue;
    const layer = profile.layers[extra.context];
    const key = inputKey(extra.binding.input);
    if (!layer.some((binding) => binding.action === extra.binding.action && inputKey(binding.input) === key)) {
      layer.push(structuredClone(extra.binding));
    }
  }
}

function cloneLayers(layers: Record<ContextId, Binding[]>): Record<ContextId, Binding[]> {
  return {
    battlefield: structuredClone(layers.battlefield),
    placement: structuredClone(layers.placement),
    menu: structuredClone(layers.menu),
    scene: structuredClone(layers.scene ?? []),
  };
}

function mirrorBindings(bindings: Binding[]): Binding[] {
  return bindings.map((binding) => ({ action: binding.action, input: mirrorInput(binding.input) }));
}

function mirrorInput(input: InputSource): InputSource {
  if (input.kind === 'axis') return { ...input, hand: input.hand === 'left' ? 'right' : 'left' };
  if ((input.kind === 'controller' || input.kind === 'gesture') && input.hand !== 'either') {
    return { ...input, hand: input.hand === 'left' ? 'right' : 'left' };
  }
  return structuredClone(input);
}

function handLayers(layers: Record<ContextId, Binding[]>): Record<ContextId, Binding[]> {
  const cloned = cloneLayers(layers);
  for (const context of CONTEXTS) {
    cloned[context] = cloned[context].filter((binding) => binding.input.kind !== 'controller' && binding.input.kind !== 'axis');
    cloned[context] = cloned[context].filter((binding) => !(binding.input.kind === 'gesture' && binding.input.gesture === 'pinch' && binding.input.phase === 'click'));
  }
  const pinch = (hand: HandId, phase: 'click' | 'drag', action: string): Binding => ({
    action,
    input: { kind: 'gesture', hand, gesture: 'pinch', phase },
  });
  cloned.battlefield.push(
    pinch('right', 'click', 'pointer.use'),
    pinch('left', 'click', 'select.add'),
    pinch('either', 'drag', 'select.box'),
  );
  cloned.placement.push(pinch('either', 'click', 'build.confirm'));
  cloned.menu.push(pinch('either', 'click', 'menu.point'));
  cloned.scene.push(pinch('either', 'click', 'scene.release'));
  return cloned;
}

function buildLayers(desktop: Binding[], xr: Binding[], menuKey: string): Record<ContextId, Binding[]> {
  const battlefield = [...desktop, ...xr];
  const drop = new Set(['select', 'select.add', 'select.box', 'select.box.add', 'command', 'pointer.use', 'menu.toggle']);
  const placement = battlefield.filter((binding) => {
    if (drop.has(binding.action)) return false;
    // Free up primary/secondary face buttons and trigger/pinch in placement so confirm/cancel own them cleanly.
    if (binding.input.kind === 'controller' && (binding.input.control === 'primary' || binding.input.control === 'secondary')) {
      return false;
    }
    return true;
  });
  placement.push(
    { action: 'menu.toggle', input: { kind: 'key', code: menuKey, gesture: 'press' } },
    { action: 'build.confirm', input: { kind: 'mouse', button: 'left', gesture: 'click' } },
    { action: 'build.cancel', input: { kind: 'mouse', button: 'right', gesture: 'click' } },
    { action: 'build.cancel', input: { kind: 'key', code: 'Escape', gesture: 'press' } },
    { action: 'build.confirm', input: { kind: 'controller', hand: 'either', control: 'trigger', gesture: 'click' } },
    { action: 'build.confirm', input: { kind: 'gesture', hand: 'either', gesture: 'pinch', phase: 'click' } },
    { action: 'build.cancel', input: { kind: 'controller', hand: 'either', control: 'secondary', gesture: 'click' } },
    { action: 'build.cancel', input: { kind: 'controller', hand: 'either', control: 'primary', gesture: 'click' } },
  );
  const menu: Binding[] = [
    { action: 'menu.close', input: { kind: 'key', code: 'Escape', gesture: 'press' } },
    { action: 'menu.close', input: { kind: 'key', code: menuKey, gesture: 'press' } },
    { action: 'menu.close', input: { kind: 'controller', hand: 'either', control: 'secondary', gesture: 'click' } },
    { action: 'menu.point', input: { kind: 'controller', hand: 'either', control: 'trigger', gesture: 'click' } },
    { action: 'menu.point', input: { kind: 'gesture', hand: 'either', gesture: 'pinch', phase: 'click' } },
    { action: 'ui.poke', input: { kind: 'gesture', hand: 'either', gesture: 'poke', phase: 'click' } },
  ];
  return { battlefield, placement, menu, scene: sceneBindings() };
}

/** Defaults for training scenes. scene.release is the release edge of scene.grab. */
function sceneBindings(): Binding[] {
  return [
    { action: 'scene.grab', input: { kind: 'controller', hand: 'either', control: 'grip', gesture: 'hold' } },
    { action: 'scene.grab', input: { kind: 'gesture', hand: 'either', gesture: 'fist', phase: 'hold' } },
    { action: 'scene.grab', input: { kind: 'gesture', hand: 'either', gesture: 'pinch', phase: 'hold' } },
    { action: 'scene.grab', input: { kind: 'mouse', button: 'left', gesture: 'drag' } },
    { action: 'scene.release', input: { kind: 'controller', hand: 'either', control: 'grip', gesture: 'click' } },
    { action: 'scene.release', input: { kind: 'gesture', hand: 'either', gesture: 'pinch', phase: 'click' } },
    { action: 'scene.release', input: { kind: 'gesture', hand: 'either', gesture: 'fist', phase: 'click' } },
    { action: 'scene.release', input: { kind: 'mouse', button: 'left', gesture: 'drag' } },
    { action: 'scene.poke', input: { kind: 'controller', hand: 'either', control: 'trigger', gesture: 'click' } },
    { action: 'scene.poke', input: { kind: 'gesture', hand: 'either', gesture: 'poke', phase: 'click' } },
    { action: 'scene.poke', input: { kind: 'mouse', button: 'left', gesture: 'click' } },
    { action: 'scene.start', input: { kind: 'key', code: 'Enter', gesture: 'press' } },
    { action: 'scene.exit', input: { kind: 'key', code: 'Escape', gesture: 'press' } },
  ];
}

function desktopPlay(): Binding[] {
  const key = (code: string, action: string, gesture: 'press' | 'hold' = 'press', mods: Partial<Pick<InputSource & { kind: 'key' }, 'ctrl' | 'shift' | 'alt'>> = {}): Binding => ({
    action,
    input: { kind: 'key', code, gesture, ...mods },
  });
  const mouse = (button: 'left' | 'right' | 'middle', gesture: 'click' | 'drag', action: string, shift?: boolean): Binding => ({
    action,
    input: { kind: 'mouse', button, gesture, ...(shift ? { shift: true } : shift === false ? { shift: false } : {}) },
  });
  const bindings: Binding[] = [
    // Left-hand keyboard + right-hand mouse ergonomic default (with non-conflicting legacy aliases)
    key('Digit1', 'slot.1'),
    key('Digit2', 'slot.2'),
    key('Digit3', 'slot.3'),
    key('Digit4', 'slot.4'),
    key('Digit5', 'slot.5'),
    key('KeyB', 'build.menu'),
    key('KeyF', 'order.focus'),
    key('KeyH', 'order.patrol'),
    key('KeyP', 'order.patrol'),
    key('Space', 'match.pause', 'press', { shift: true }),
    key('Pause', 'match.pause'),
    key('KeyT', 'train.drill'),
    key('Digit6', 'drop.beacon'),
    key('KeyO', 'drop.beacon'),
    key('KeyY', 'camera.trench'),
    key('KeyN', 'order.arc'),
    key('KeyU', 'order.arc'),
    key('KeyR', 'doctrine.power'),
    key('KeyR', 'doctrine.lever', 'press', { shift: true }),
    key('KeyK', 'doctrine.lever'),
    key('KeyB', 'tether.bridge', 'press', { shift: true }),
    key('KeyJ', 'tether.bridge'),
    key('Tab', 'level.focus'),
    key('KeyZ', 'group.smart.1'),
    key('KeyX', 'group.smart.2'),
    key('KeyC', 'group.smart.3'),
    key('Digit1', 'group.save.1', 'press', { ctrl: true }),
    key('Digit2', 'group.save.2', 'press', { ctrl: true }),
    key('Digit3', 'group.save.3', 'press', { ctrl: true }),
    key('KeyW', 'camera.pan.forward', 'hold'),
    key('KeyS', 'camera.pan.back', 'hold'),
    key('KeyA', 'camera.pan.left', 'hold'),
    key('KeyD', 'camera.pan.right', 'hold'),
    key('ArrowUp', 'camera.pan.forward', 'hold'),
    key('ArrowDown', 'camera.pan.back', 'hold'),
    key('ArrowLeft', 'camera.pan.left', 'hold'),
    key('ArrowRight', 'camera.pan.right', 'hold'),
    key('KeyQ', 'camera.orbit.left', 'hold'),
    key('KeyE', 'camera.orbit.right', 'hold'),
    key('KeyQ', 'table.tilt.near', 'hold', { shift: true }),
    key('KeyE', 'table.tilt.far', 'hold', { shift: true }),
    key('BracketLeft', 'table.tilt.near', 'hold'),
    key('BracketRight', 'table.tilt.far', 'hold'),
    key('Space', 'camera.home'),
    key('Backquote', 'alert.look'),
    key('KeyL', 'alert.look'),
    key('KeyG', 'table.tilt.step'),
    key('KeyV', 'camera.reset'),
    key('Escape', 'menu.toggle'),
    key('KeyM', 'menu.toggle'),
    key('ShiftLeft', 'select.modifier', 'hold', { shift: true }),
    key('ShiftRight', 'select.modifier', 'hold', { shift: true }),
    mouse('left', 'click', 'select', false),
    mouse('left', 'click', 'select.add', true),
    mouse('left', 'drag', 'select.box', false),
    mouse('left', 'drag', 'select.box.add', true),
    mouse('right', 'click', 'command'),
    mouse('middle', 'drag', 'camera.orbit.pointer'),
    mouse('right', 'drag', 'camera.pan.pointer', true),
    { action: 'order.arc', input: { kind: 'mouse', button: 'right', gesture: 'drag', alt: true } },
    { action: 'camera.zoom.in', input: { kind: 'wheel', direction: 'up' } },
    { action: 'camera.zoom.out', input: { kind: 'wheel', direction: 'down' } },
  ];
  return bindings;
}

/** Mirrored right-hand keyboard + left-hand mouse layout (zero key conflicts on the right half of QWERTY). */
function desktopPlayRightHand(): Binding[] {
  const key = (code: string, action: string, gesture: 'press' | 'hold' = 'press', mods: Partial<Pick<InputSource & { kind: 'key' }, 'ctrl' | 'shift' | 'alt'>> = {}): Binding => ({
    action,
    input: { kind: 'key', code, gesture, ...mods },
  });
  const mouse = (button: 'left' | 'right' | 'middle', gesture: 'click' | 'drag', action: string, shift?: boolean): Binding => ({
    action,
    input: { kind: 'mouse', button, gesture, ...(shift ? { shift: true } : shift === false ? { shift: false } : {}) },
  });
  return [
    key('Digit7', 'slot.1'),
    key('Digit8', 'slot.2'),
    key('Digit9', 'slot.3'),
    key('Digit0', 'slot.4'),
    key('Minus', 'slot.5'),
    key('KeyN', 'build.menu'),
    key('KeyN', 'tether.bridge', 'press', { shift: true }),
    key('KeyH', 'order.focus'),
    key('Quote', 'order.patrol'),
    key('Space', 'match.pause', 'press', { shift: true }),
    key('Pause', 'match.pause'),
    key('KeyP', 'train.drill'),
    key('Digit6', 'drop.beacon'),
    key('BracketLeft', 'camera.trench'),
    key('BracketRight', 'order.arc'),
    key('KeyY', 'doctrine.power'),
    key('KeyY', 'doctrine.lever', 'press', { shift: true }),
    key('Backslash', 'level.focus'),
    key('Comma', 'group.smart.1'),
    key('Period', 'group.smart.2'),
    key('Slash', 'group.smart.3'),
    key('Digit7', 'group.save.1', 'press', { ctrl: true }),
    key('Digit8', 'group.save.2', 'press', { ctrl: true }),
    key('Digit9', 'group.save.3', 'press', { ctrl: true }),
    key('KeyI', 'camera.pan.forward', 'hold'),
    key('KeyK', 'camera.pan.back', 'hold'),
    key('KeyJ', 'camera.pan.left', 'hold'),
    key('KeyL', 'camera.pan.right', 'hold'),
    key('ArrowUp', 'camera.pan.forward', 'hold'),
    key('ArrowDown', 'camera.pan.back', 'hold'),
    key('ArrowLeft', 'camera.pan.left', 'hold'),
    key('ArrowRight', 'camera.pan.right', 'hold'),
    key('KeyU', 'camera.orbit.left', 'hold'),
    key('KeyO', 'camera.orbit.right', 'hold'),
    key('KeyU', 'table.tilt.near', 'hold', { shift: true }),
    key('KeyO', 'table.tilt.far', 'hold', { shift: true }),
    key('Space', 'camera.home'),
    key('Equal', 'alert.look'),
    key('Semicolon', 'table.tilt.step'),
    key('KeyM', 'camera.reset'),
    key('Escape', 'menu.toggle'),
    key('Backspace', 'menu.toggle'),
    key('ShiftRight', 'select.modifier', 'hold', { shift: true }),
    key('ShiftLeft', 'select.modifier', 'hold', { shift: true }),
    mouse('left', 'click', 'select', false),
    mouse('left', 'click', 'select.add', true),
    mouse('left', 'drag', 'select.box', false),
    mouse('left', 'drag', 'select.box.add', true),
    mouse('right', 'click', 'command'),
    mouse('middle', 'drag', 'camera.orbit.pointer'),
    mouse('right', 'drag', 'camera.pan.pointer', true),
    { action: 'order.arc', input: { kind: 'mouse', button: 'right', gesture: 'drag', alt: true } },
    { action: 'camera.zoom.in', input: { kind: 'wheel', direction: 'up' } },
    { action: 'camera.zoom.out', input: { kind: 'wheel', direction: 'down' } },
  ];
}

function xrPlay(): Binding[] {
  const ctrl = (hand: HandId, control: 'trigger' | 'grip' | 'primary' | 'secondary', gesture: 'click' | 'hold' | 'drag', action: string): Binding => ({
    action,
    input: { kind: 'controller', hand, control, gesture },
  });
  const gesture = (name: 'pinch' | 'fist' | 'poke', phase: 'click' | 'hold' | 'drag', action: string): Binding => ({
    action,
    input: { kind: 'gesture', hand: 'either', gesture: name, phase },
  });
  const axis = (hand: 'left' | 'right', stick: 'stickX' | 'stickY', sign: 1 | -1, action: string): Binding => ({
    action,
    input: { kind: 'axis', hand, axis: stick, sign },
  });
  return [
    ctrl('either', 'trigger', 'click', 'pointer.use'),
    ctrl('either', 'trigger', 'drag', 'select.box'),
    ctrl('left', 'primary', 'click', 'select.add'),
    ctrl('left', 'primary', 'hold', 'select.modifier'),
    ctrl('right', 'primary', 'click', 'slot.1'),
    ctrl('either', 'secondary', 'click', 'build.menu'),
    ctrl('either', 'grip', 'hold', 'table.grab'),
    ctrl('either', 'grip', 'hold', 'table.scale'),
    gesture('pinch', 'click', 'pointer.use'),
    gesture('pinch', 'drag', 'select.box'),
    gesture('fist', 'hold', 'table.grab'),
    gesture('fist', 'hold', 'table.scale'),
    gesture('poke', 'click', 'ui.poke'),
    axis('left', 'stickY', -1, 'camera.pan.forward'),
    axis('left', 'stickY', 1, 'camera.pan.back'),
    axis('left', 'stickX', -1, 'camera.pan.left'),
    axis('left', 'stickX', 1, 'camera.pan.right'),
    axis('right', 'stickX', -1, 'camera.orbit.left'),
    axis('right', 'stickX', 1, 'camera.orbit.right'),
    axis('right', 'stickY', -1, 'camera.zoom.in'),
    axis('right', 'stickY', 1, 'camera.zoom.out'),
  ];
}

function sanitizeStore(value: unknown): ControlsStore | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Partial<ControlsStore>;
  if (record.version !== 1 || !Array.isArray(record.profiles)) return null;
  const profiles = record.profiles.map(sanitizeProfile).filter((profile): profile is ControlProfile => !!profile);
  if (!profiles.length) return null;
  const ids = new Set(profiles.map((profile) => profile.id));
  for (const builtin of builtinProfiles()) {
    if (!ids.has(builtin.id)) profiles.unshift(builtin);
  }
  const active = typeof record.activeProfileId === 'string' && profiles.some((profile) => profile.id === record.activeProfileId)
    ? record.activeProfileId
    : 'default';
  return { version: 1, activeProfileId: active, profiles };
}

function sanitizeProfile(value: unknown): ControlProfile | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Partial<ControlProfile>;
  if (typeof record.id !== 'string' || typeof record.name !== 'string' || !record.layers) return null;
  const wrist: WristHand = record.wrist === 'right' ? 'right' : 'left';
  const layers = {
    battlefield: sanitizeLayer(record.layers.battlefield),
    placement: sanitizeLayer(record.layers.placement),
    menu: sanitizeLayer(record.layers.menu),
    scene: record.layers.scene ? sanitizeLayer(record.layers.scene) : sceneBindings(),
  };
  return {
    id: record.id,
    name: record.name.slice(0, 40),
    builtin: !!record.builtin,
    wrist,
    resetTo: typeof record.resetTo === 'string' ? record.resetTo : 'default',
    layers,
  };
}

function sanitizeLayer(value: unknown): Binding[] {
  if (!Array.isArray(value)) return [];
  const bindings: Binding[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const binding = entry as Partial<Binding>;
    if (typeof binding.action !== 'string' || !binding.input || typeof binding.input !== 'object') continue;
    if (!('kind' in binding.input) || typeof binding.input.kind !== 'string') continue;
    bindings.push({ action: binding.action, input: structuredClone(binding.input) as InputSource });
  }
  return bindings;
}
