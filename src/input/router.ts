import { getAction, type ContextId } from './actions.ts';
import { inputKey, type Binding, type ControlProfile, type InputSource } from './profiles.ts';

export interface PointerSample {
  index: number;
  hand: 'left' | 'right' | 'none';
  /** True when this source is a tracked hand rather than a controller. */
  usingHand: boolean;
  rayOrigin: [number, number, number];
  rayDir: [number, number, number];
  position: [number, number, number];
  quaternion: [number, number, number, number];
  trigger: boolean;
  triggerDown: boolean;
  triggerUp: boolean;
  grip: boolean;
  gripDown: boolean;
  gripUp: boolean;
  primary: boolean;
  primaryDown: boolean;
  primaryUp: boolean;
  secondary: boolean;
  secondaryDown: boolean;
  secondaryUp: boolean;
  stickX: number;
  stickY: number;
  stickClick: boolean;
  stickClickDown: boolean;
  stickClickUp: boolean;
  pinch: boolean;
  pinchDown: boolean;
  pinchUp: boolean;
  fist: boolean;
  fistDown: boolean;
  fistUp: boolean;
  poke: boolean;
  pokeDown: boolean;
  pokeUp: boolean;
  pokeSurface: 'wrist' | 'menu' | 'minimap' | 'scene' | null;
  pokeU: number;
  pokeV: number;
  pokeTarget?: string;
  hoveringUi?: boolean;
}

export interface DeviceSnapshot {
  presenting: boolean;
  keyboard: {
    down: string[];
    pressed: string[];
    released: string[];
    shift: boolean;
    ctrl: boolean;
    alt: boolean;
    meta: boolean;
  };
  mouse: {
    x: number;
    y: number;
    ndcX: number;
    ndcY: number;
    dx: number;
    dy: number;
    wheel: number;
    left: boolean;
    right: boolean;
    middle: boolean;
    leftDown: boolean;
    rightDown: boolean;
    middleDown: boolean;
    leftUp: boolean;
    rightUp: boolean;
    middleUp: boolean;
  };
  xr: PointerSample[];
}

export interface ActionPointer {
  screenX: number;
  screenY: number;
  startScreenX?: number;
  startScreenY?: number;
  ndcX: number;
  ndcY: number;
  rect?: { x: number; y: number; w: number; h: number };
  rayOrigin?: [number, number, number];
  rayDir?: [number, number, number];
  startRayOrigin?: [number, number, number];
  startRayDir?: [number, number, number];
  surface?: 'wrist' | 'menu' | 'minimap' | 'scene' | null;
  u?: number;
  v?: number;
  target?: string;
}

export interface ActionPulse {
  action: string;
  phase: 'press' | 'hold';
  hand?: 'left' | 'right' | 'none';
  index?: number;
  dx?: number;
  dy?: number;
  /** Stick deflection 0–1, or a raw wheel delta when the magnitude is above 2. */
  value?: number;
  x?: number;
  z?: number;
  pointer?: ActionPointer;
}

export interface XrMarquee {
  startOrigin: [number, number, number];
  startDir: [number, number, number];
  origin: [number, number, number];
  dir: [number, number, number];
}

export interface ActionFrame {
  pulses: ActionPulse[];
  holding: ActionPulse[];
  /** Screen-space box while a mouse drag is in progress. */
  marquee: { x: number; y: number; w: number; h: number } | null;
  /** World rays while a trigger or pinch drag is in progress. */
  xrMarquee: XrMarquee | null;
}

interface MouseTrack {
  active: boolean;
  moved: boolean;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface RayTrack {
  active: boolean;
  moved: boolean;
  startedOnUi: boolean;
  startOrigin: [number, number, number];
  startDir: [number, number, number];
  origin: [number, number, number];
  dir: [number, number, number];
}

const DRAG_PX = 5;
const DRAG_WORLD = 0.03;
const AXIS_DEAD = 0.45;

export function emptySnapshot(): DeviceSnapshot {
  return {
    presenting: false,
    keyboard: { down: [], pressed: [], released: [], shift: false, ctrl: false, alt: false, meta: false },
    mouse: {
      x: 0, y: 0, ndcX: 0, ndcY: 0, dx: 0, dy: 0, wheel: 0,
      left: false, right: false, middle: false,
      leftDown: false, rightDown: false, middleDown: false,
      leftUp: false, rightUp: false, middleUp: false,
    },
    xr: [],
  };
}

export class InputRouter {
  /** Swap physical left and right mouse buttons for opposite-handed play. */
  swapMouseButtons = false;
  private readonly mouse: Record<'left' | 'right' | 'middle', MouseTrack> = {
    left: idleMouse(),
    right: idleMouse(),
    middle: idleMouse(),
  };
  private readonly rays = new Map<string, RayTrack>();
  private screenMarquee: ActionFrame['marquee'] = null;
  private xrMarquee: XrMarquee | null = null;

  update(snapshot: DeviceSnapshot, profile: ControlProfile, context: ContextId): ActionFrame {
    this.screenMarquee = null;
    this.xrMarquee = null;
    const frame: ActionFrame = { pulses: [], holding: [], marquee: null, xrMarquee: null };
    const layer = profile.layers[context];
    this.keyboard(snapshot, layer, frame);
    this.mouseLayer(snapshot, layer, frame);
    this.xrLayer(snapshot, layer, frame);
    frame.marquee = this.screenMarquee;
    frame.xrMarquee = this.xrMarquee;
    return frame;
  }

  /** Next physical control, used by the remap capture. Null when nothing new happened. */
  detectEdge(snapshot: DeviceSnapshot): InputSource | null {
    for (const code of snapshot.keyboard.pressed) {
      if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'ControlLeft' || code === 'ControlRight' || code === 'AltLeft' || code === 'AltRight' || code === 'MetaLeft' || code === 'MetaRight') {
        continue;
      }
      return {
        kind: 'key',
        code,
        gesture: 'press',
        ...(snapshot.keyboard.ctrl ? { ctrl: true } : {}),
        ...(snapshot.keyboard.shift ? { shift: true } : {}),
        ...(snapshot.keyboard.alt ? { alt: true } : {}),
        ...(snapshot.keyboard.meta ? { meta: true } : {}),
      };
    }
    for (const button of ['left', 'right', 'middle'] as const) {
      if (snapshot.mouse[`${button}Down`]) {
        return { kind: 'mouse', button, gesture: 'click', ...(snapshot.keyboard.shift ? { shift: true } : {}) };
      }
    }
    if (snapshot.mouse.wheel < -1) return { kind: 'wheel', direction: 'up' };
    if (snapshot.mouse.wheel > 1) return { kind: 'wheel', direction: 'down' };
    for (const hand of snapshot.xr) {
      if (hand.triggerDown) return { kind: 'controller', hand: realHand(hand.hand), control: 'trigger', gesture: 'click' };
      if (hand.gripDown) return { kind: 'controller', hand: realHand(hand.hand), control: 'grip', gesture: 'click' };
      if (hand.primaryDown) return { kind: 'controller', hand: realHand(hand.hand), control: 'primary', gesture: 'click' };
      if (hand.secondaryDown) return { kind: 'controller', hand: realHand(hand.hand), control: 'secondary', gesture: 'click' };
      if (hand.pinchDown) return { kind: 'gesture', hand: realHand(hand.hand), gesture: 'pinch', phase: 'click' };
      if (hand.fistDown) return { kind: 'gesture', hand: realHand(hand.hand), gesture: 'fist', phase: 'click' };
      if (hand.pokeDown) return { kind: 'gesture', hand: realHand(hand.hand), gesture: 'poke', phase: 'click' };
      if (Math.abs(hand.stickX) > 0.65) {
        return { kind: 'axis', hand: realHand(hand.hand) === 'right' ? 'right' : 'left', axis: 'stickX', sign: hand.stickX < 0 ? -1 : 1 };
      }
      if (Math.abs(hand.stickY) > 0.65) {
        return { kind: 'axis', hand: realHand(hand.hand) === 'right' ? 'right' : 'left', axis: 'stickY', sign: hand.stickY < 0 ? -1 : 1 };
      }
    }
    return null;
  }

  private keyboard(snapshot: DeviceSnapshot, layer: Binding[], frame: ActionFrame): void {
    for (const binding of layer) {
      if (binding.input.kind !== 'key') continue;
      const input = binding.input;
      if (!modsExact(input, snapshot.keyboard)) continue;
      const held = snapshot.keyboard.down.includes(input.code);
      const pressed = snapshot.keyboard.pressed.includes(input.code);
      if (input.gesture === 'hold' && held) this.hold(frame, binding.action);
      if (input.gesture === 'press' && pressed && this.instant(binding.action)) this.press(frame, binding.action);
    }
  }

  private mouseLayer(snapshot: DeviceSnapshot, layer: Binding[], frame: ActionFrame): void {
    for (const button of ['left', 'right', 'middle'] as const) {
      const physical =
        this.swapMouseButtons && button === 'left'
          ? 'right'
          : this.swapMouseButtons && button === 'right'
            ? 'left'
            : button;
      const track = this.mouse[button];
      const down = snapshot.mouse[`${physical}Down`];
      const up = snapshot.mouse[`${physical}Up`];
      const held = snapshot.mouse[physical];
      if (down) {
        track.active = true;
        track.moved = false;
        track.x0 = snapshot.mouse.x;
        track.y0 = snapshot.mouse.y;
        track.x1 = snapshot.mouse.x;
        track.y1 = snapshot.mouse.y;
      }
      if (track.active && held) {
        track.x1 = snapshot.mouse.x;
        track.y1 = snapshot.mouse.y;
        if (Math.hypot(track.x1 - track.x0, track.y1 - track.y0) > DRAG_PX) track.moved = true;
      }
      const pointer = mousePointer(snapshot, track);
      const hasDrag = layer.some(
        (b) => b.input.kind === 'mouse' && b.input.button === button && b.input.gesture === 'drag' && mouseMods(b.input, snapshot.keyboard),
      );
      const dragged = track.moved && hasDrag;
      for (const binding of layer) {
        if (binding.input.kind !== 'mouse' || binding.input.button !== button) continue;
        if (!mouseMods(binding.input, snapshot.keyboard)) continue;
        const drag = binding.input.gesture === 'drag';
        if (drag && track.active && track.moved && held && !this.instant(binding.action)) {
          this.hold(frame, binding.action, { dx: snapshot.mouse.dx, dy: snapshot.mouse.dy, pointer });
        }
        if ((binding.action === 'select.box' || binding.action === 'select.box.add') && drag && track.active && track.moved) {
          this.screenMarquee = pointer.rect ?? null;
        }
        if (up && track.active && drag && dragged && this.instant(binding.action)) {
          this.press(frame, binding.action, { pointer });
        }
        if (up && track.active && !drag && !dragged && this.instant(binding.action)) {
          this.press(frame, binding.action, { pointer });
        }
      }
      if (up) track.active = false;
    }
    if (Math.abs(snapshot.mouse.wheel) > 0.5) {
      const direction = snapshot.mouse.wheel < 0 ? 'up' : 'down';
      for (const binding of layer) {
        if (binding.input.kind === 'wheel' && binding.input.direction === direction) {
          this.hold(frame, binding.action, { value: Math.abs(snapshot.mouse.wheel) });
        }
      }
    }
  }

  private xrLayer(snapshot: DeviceSnapshot, layer: Binding[], frame: ActionFrame): void {
    const seen = new Set<string>();
    for (const hand of snapshot.xr) {
      this.xrHand(hand, layer, frame, 'trigger', seen);
      this.xrHand(hand, layer, frame, 'pinch', seen);
      this.stick(hand, layer, frame);
      for (const binding of layer) {
        if (binding.input.kind === 'controller' && (binding.input.control === 'grip' || binding.input.control === 'primary' || binding.input.control === 'secondary')) {
          this.simpleControl(hand, binding, frame);
        }
        if (binding.input.kind === 'gesture' && (binding.input.gesture === 'fist' || binding.input.gesture === 'poke')) {
          this.simpleGesture(hand, binding, frame);
        }
      }
    }
    for (const key of [...this.rays.keys()]) {
      if (!seen.has(key)) this.rays.delete(key);
    }
  }

  private xrHand(hand: PointerSample, layer: Binding[], frame: ActionFrame, which: 'trigger' | 'pinch', seen: Set<string>): void {
    const key = `${hand.index}:${which}`;
    seen.add(key);
    const down = which === 'trigger' ? hand.triggerDown : hand.pinchDown;
    const up = which === 'trigger' ? hand.triggerUp : hand.pinchUp;
    const held = which === 'trigger' ? hand.trigger : hand.pinch;
    const hasDrag = layer.some((binding) =>
      which === 'trigger'
        ? binding.input.kind === 'controller' && binding.input.control === 'trigger' && binding.input.gesture === 'drag' && handOk(binding.input.hand, hand.hand)
        : binding.input.kind === 'gesture' && binding.input.gesture === 'pinch' && binding.input.phase === 'drag' && handOk(binding.input.hand, hand.hand),
    );
    let track = this.rays.get(key);
    if (down) {
      track = {
        active: true,
        moved: false,
        startedOnUi: !!hand.hoveringUi,
        startOrigin: [...hand.rayOrigin],
        startDir: [...hand.rayDir],
        origin: [...hand.rayOrigin],
        dir: [...hand.rayDir],
      };
      this.rays.set(key, track);
    }
    if (track?.active && held) {
      track.origin = [...hand.rayOrigin];
      track.dir = [...hand.rayDir];
      if (!track.startedOnUi && !hand.hoveringUi) {
        const a = planeHit(track.startOrigin, track.startDir);
        const b = planeHit(track.origin, track.dir);
        if (a && b && Math.hypot(a[0] - b[0], a[2] - b[2]) > DRAG_WORLD) track.moved = true;
        if (hasDrag && track.moved) {
          this.xrMarquee = { startOrigin: track.startOrigin, startDir: track.startDir, origin: track.origin, dir: track.dir };
        }
      }
    }
    for (const binding of layer) {
      const matches = which === 'trigger'
        ? binding.input.kind === 'controller' && binding.input.control === 'trigger' && handOk(binding.input.hand, hand.hand)
        : binding.input.kind === 'gesture' && binding.input.gesture === 'pinch' && handOk(binding.input.hand, hand.hand);
      if (!matches) continue;
      const gesture = binding.input.kind === 'controller' ? binding.input.gesture : binding.input.kind === 'gesture' ? binding.input.phase : 'click';
      const pointer = rayPointer(hand, track);
      if (gesture === 'hold') {
        if (held) this.hold(frame, binding.action, { hand: hand.hand, index: hand.index, pointer });
        continue;
      }
      if (!track) continue;
      const drag = gesture === 'drag';
      if (up && track.active && drag && track.moved && this.instant(binding.action)) this.press(frame, binding.action, { hand: hand.hand, index: hand.index, pointer });
      if (up && track.active && !drag && (!hasDrag || !track.moved) && this.instant(binding.action)) {
        this.press(frame, binding.action, { hand: hand.hand, index: hand.index, pointer });
      }
    }
    if (up && track) track.active = false;
  }

  private simpleControl(hand: PointerSample, binding: Binding, frame: ActionFrame): void {
    if (binding.input.kind !== 'controller') return;
    if (!handOk(binding.input.hand, hand.hand)) return;
    const control = binding.input.control;
    const held = control === 'grip' ? hand.grip : control === 'primary' ? hand.primary : hand.secondary;
    const down = control === 'grip' ? hand.gripDown : control === 'primary' ? hand.primaryDown : hand.secondaryDown;
    const edge = control === 'grip' ? hand.gripUp : down;
    if (binding.input.gesture === 'hold' && held) this.hold(frame, binding.action, { hand: hand.hand, index: hand.index, pointer: rayPointer(hand) });
    if (binding.input.gesture === 'click' && edge && this.instant(binding.action)) {
      this.press(frame, binding.action, { hand: hand.hand, index: hand.index, pointer: rayPointer(hand) });
    }
  }

  private simpleGesture(hand: PointerSample, binding: Binding, frame: ActionFrame): void {
    if (binding.input.kind !== 'gesture') return;
    if (!handOk(binding.input.hand, hand.hand)) return;
    if (binding.input.gesture === 'fist') {
      if (binding.input.phase === 'hold' && hand.fist) this.hold(frame, binding.action, { hand: hand.hand, index: hand.index, pointer: rayPointer(hand) });
      if (binding.input.phase === 'click' && hand.fistUp && this.instant(binding.action)) {
        this.press(frame, binding.action, { hand: hand.hand, index: hand.index, pointer: rayPointer(hand) });
      }
    }
    if (binding.input.gesture === 'poke' && binding.input.phase === 'click' && hand.pokeDown) {
      this.press(frame, binding.action, {
        hand: hand.hand,
        index: hand.index,
        pointer: {
          screenX: 0,
          screenY: 0,
          ndcX: 0,
          ndcY: 0,
          surface: hand.pokeSurface,
          u: hand.pokeU,
          v: hand.pokeV,
          target: hand.pokeTarget,
          rayOrigin: hand.rayOrigin,
          rayDir: hand.rayDir,
        },
      });
    }
  }

  private stick(hand: PointerSample, layer: Binding[], frame: ActionFrame): void {
    if (hand.hand !== 'left' && hand.hand !== 'right') return;
    for (const binding of layer) {
      if (binding.input.kind !== 'axis' || binding.input.hand !== hand.hand) continue;
      const raw = binding.input.axis === 'stickX' ? hand.stickX : hand.stickY;
      const value = raw * binding.input.sign;
      if (value > AXIS_DEAD) this.hold(frame, binding.action, { hand: hand.hand, index: hand.index, value });
    }
  }

  private instant(action: string): boolean {
    return getAction(action)?.kind !== 'hold';
  }

  private press(frame: ActionFrame, action: string, extra: Partial<ActionPulse> = {}): void {
    frame.pulses.push({ action, phase: 'press', ...extra });
  }

  private hold(frame: ActionFrame, action: string, extra: Partial<ActionPulse> = {}): void {
    frame.holding.push({ action, phase: 'hold', ...extra });
  }
}

function idleMouse(): MouseTrack {
  return { active: false, moved: false, x0: 0, y0: 0, x1: 0, y1: 0 };
}

function modsExact(input: Extract<InputSource, { kind: 'key' }>, keyboard: DeviceSnapshot['keyboard']): boolean {
  return !!input.ctrl === keyboard.ctrl && !!input.shift === keyboard.shift && !!input.alt === keyboard.alt && !!input.meta === keyboard.meta;
}

function mouseMods(input: Extract<InputSource, { kind: 'mouse' }>, keyboard: DeviceSnapshot['keyboard']): boolean {
  if (input.shift !== undefined && input.shift !== keyboard.shift) return false;
  if (input.ctrl !== undefined && input.ctrl !== keyboard.ctrl) return false;
  if (input.alt !== undefined && input.alt !== keyboard.alt) return false;
  return true;
}

function handOk(want: 'left' | 'right' | 'either', got: 'left' | 'right' | 'none'): boolean {
  if (want === 'either') return got === 'left' || got === 'right';
  return want === got;
}

function realHand(hand: 'left' | 'right' | 'none'): 'left' | 'right' | 'either' {
  if (hand === 'right') return 'right';
  if (hand === 'left') return 'left';
  return 'either';
}

function mousePointer(snapshot: DeviceSnapshot, track: MouseTrack): ActionPointer {
  const rect = {
    x: Math.min(track.x0, track.x1),
    y: Math.min(track.y0, track.y1),
    w: Math.abs(track.x1 - track.x0),
    h: Math.abs(track.y1 - track.y0),
  };
  return {
    screenX: snapshot.mouse.x,
    screenY: snapshot.mouse.y,
    startScreenX: track.x0,
    startScreenY: track.y0,
    ndcX: snapshot.mouse.ndcX,
    ndcY: snapshot.mouse.ndcY,
    rect,
  };
}

function rayPointer(hand: PointerSample, track?: RayTrack): ActionPointer {
  return {
    screenX: 0,
    screenY: 0,
    ndcX: 0,
    ndcY: 0,
    rayOrigin: [...hand.rayOrigin],
    rayDir: [...hand.rayDir],
    startRayOrigin: track ? [...track.startOrigin] : [...hand.rayOrigin],
    startRayDir: track ? [...track.startDir] : [...hand.rayDir],
  };
}

function planeHit(origin: [number, number, number], dir: [number, number, number], y = 1): [number, number, number] | null {
  if (Math.abs(dir[1]) < 1e-4) return null;
  const t = (y - origin[1]) / dir[1];
  if (t < 0 || t > 18) return null;
  return [origin[0] + dir[0] * t, y, origin[2] + dir[2] * t];
}

/** Stable id so tests and the UI can compare two physical controls. */
export function bindingSignature(binding: Binding): string {
  return `${binding.action}|${inputKey(binding.input)}`;
}

type ActionHandler = (pulse: ActionPulse) => void;
const handlers = new Map<string, ActionHandler>();

/** Handle one action. The latest handler for an id wins. Returns an unsubscribe. */
export function onAction(id: string, handler: ActionHandler): () => void {
  handlers.set(id, handler);
  return () => {
    if (handlers.get(id) === handler) handlers.delete(id);
  };
}

export function emitAction(action: string, extra: Partial<ActionPulse> = {}): void {
  handlers.get(action)?.({ action, phase: 'press', ...extra });
}

export function dispatchPulses(pulses: ActionPulse[]): void {
  for (const pulse of pulses) handlers.get(pulse.action)?.(pulse);
}
