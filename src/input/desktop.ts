import * as THREE from 'three';
import type { DeviceSnapshot } from './router.ts';
import { TOUCH_TWO_DRIFT_PX, TOUCH_TWO_SPREAD_PX, TOUCH_TWO_TWIST, twoFingerTap } from './touch-tap.ts';

/** A tap shorter than this is a left click; held longer (without moving) it becomes a command. */
export const TOUCH_LONG_PRESS_MS = 420;
/** Finger travel in CSS px before a press counts as a drag. */
const TOUCH_SLOP_PX = 10;

interface TouchPoint {
  x: number;
  y: number;
  x0: number;
  y0: number;
  t0: number;
}

type TouchMode =
  | 'idle'
  | 'press' // one finger down, not yet a drag
  | 'pan' // one finger dragging the camera
  | 'box' // long-press then drag: box select
  | 'mouse' // finger acts as the left mouse button (training scenes)
  | 'pinch' // two fingers: zoom, pan, twist
  | 'spent'; // gesture finished, wait for every finger to lift

/** Camera motion collected from touch since the last frame. */
export interface TouchCameraDelta {
  /** Screen pixels the pan fingers moved. */
  panX: number;
  panY: number;
  /** Multiply the orbit distance by this. 1 means no pinch. */
  zoom: number;
  /** Radians to add to the orbit yaw. */
  yaw: number;
}

/**
 * Desktop pointer and keyboard sampler plus the orbit camera.
 * It records edges. It does not decide what a button means.
 *
 * Touch (iPhone Safari has no immersive WebXR, so this is the phone path):
 *   tap                 left click (select, confirm placement)
 *   hold, release       right click (command, cancel placement)
 *   two-finger tap      right click at the midpoint. A little spread, drift, or a slow lift still counts.
 *   drag                pan the camera
 *   hold, then drag     box select
 *   pinch / twist       zoom / orbit; two-finger drag pans. These start only past the tap thresholds.
 * In `touchDragMode = 'mouse'` (training scenes) one finger is the left mouse button.
 */
export class DesktopControls {
  yaw = 0.72;
  pitch = 0.96;
  dist = 1.7;
  maxDist = 4.4;
  panSpeed = 1;
  readonly target = new THREE.Vector3(0, 0.95, -0.45);
  readonly pointer = new THREE.Vector2(0, 0);
  private readonly down = new Set<string>();
  private pressed: string[] = [];
  private released: string[] = [];
  private shift = false;
  private ctrl = false;
  private alt = false;
  private meta = false;
  private mouseX = 0;
  private mouseY = 0;
  private lastX = 0;
  private lastY = 0;
  private dx = 0;
  private dy = 0;
  private wheel = 0;
  private buttons = { left: false, right: false, middle: false };
  private buttonDown = { left: false, right: false, middle: false };
  private buttonUp = { left: false, right: false, middle: false };
  private seenPointer = false;
  /** What a one-finger drag does. The game sets 'mouse' while a training scene needs real drags. */
  touchDragMode: 'camera' | 'mouse' = 'camera';
  /** True once a finger has touched the canvas. HUD copy switches to touch wording. */
  touchSeen = false;
  onTouchSeen: () => void = () => {};
  private readonly touches = new Map<number, TouchPoint>();
  private touchMode: TouchMode = 'idle';
  private touchLong = false;
  private touchMoved = false;
  private touchTimer = 0;
  private pinchDist = 0;
  private pinchAngle = 0;
  private pinchMidX = 0;
  private pinchMidY = 0;
  private pinchOriginDist = 0;
  private pinchOriginX = 0;
  private pinchOriginY = 0;
  private pinchStart = 0;
  private frameSeq = 0;
  private touchDownFrame = 0;
  private pinchDownFrame = 0;
  private pinchTwist = 0;
  /** Samples in a row that the twist has stayed past the tap threshold. One finger updating first is a single spike. */
  private pinchTwistHot = 0;
  /** True once the two-finger gesture is a camera move, so the lift is not also a command. */
  private pinchLive = false;
  private twistActive = false;
  private touchCam: TouchCameraDelta = { panX: 0, panY: 0, zoom: 1, yaw: 0 };
  private laggedPos: { x: number; y: number } | null = null;
  private readonly ring: HTMLElement | null;
  /** Match camera and clicks. The gallery turns this off and uses the same canvas. */
  enabled = true;
  private readonly raycaster = new THREE.Raycaster();
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly camera: THREE.PerspectiveCamera,
  ) {
    canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
    canvas.addEventListener('pointerdown', (ev) => this.onPointerDown(ev));
    window.addEventListener('pointermove', (ev) => this.onPointerMove(ev));
    window.addEventListener('pointerup', (ev) => this.onPointerUp(ev));
    // iOS Safari cancels a touch pointer when it takes the gesture for itself. Without this
    // the finger never "lifts" and the button stays held.
    window.addEventListener('pointercancel', (ev) => this.onPointerCancel(ev));
    this.ring = typeof document !== 'undefined' ? document.createElement('div') : null;
    if (this.ring) {
      this.ring.className = 'touch-ring';
      document.body.appendChild(this.ring);
    }
    window.addEventListener('keydown', (ev) => this.onKeyDown(ev));
    window.addEventListener('keyup', (ev) => this.onKeyUp(ev));
    window.addEventListener('blur', () => this.clearAll());
    canvas.addEventListener('wheel', (ev) => {
      if (!this.enabled) return;
      ev.preventDefault();
      this.wheel += ev.deltaY;
    }, { passive: false });
  }

  sample(): Pick<DeviceSnapshot, 'keyboard' | 'mouse'> {
    if (!this.enabled) {
      this.clearAll();
      this.resetTouch();
      this.pressed = [];
      this.released = [];
      this.dx = 0;
      this.dy = 0;
      this.wheel = 0;
      this.buttonDown = { left: false, right: false, middle: false };
      this.buttonUp = { left: false, right: false, middle: false };
      return emptyDesktopSample();
    }
    this.frameSeq++;
    const keyboard = {
      down: [...this.down],
      pressed: this.pressed,
      released: this.released,
      shift: this.shift,
      ctrl: this.ctrl,
      alt: this.alt,
      meta: this.meta,
    };
    const mouse = {
      x: this.mouseX,
      y: this.mouseY,
      ndcX: this.pointer.x,
      ndcY: this.pointer.y,
      dx: this.dx,
      dy: this.dy,
      wheel: this.wheel,
      left: this.buttons.left,
      right: this.buttons.right,
      middle: this.buttons.middle,
      leftDown: this.buttonDown.left,
      rightDown: this.buttonDown.right,
      middleDown: this.buttonDown.middle,
      leftUp: this.buttonUp.left,
      rightUp: this.buttonUp.right,
      middleUp: this.buttonUp.middle,
    };
    this.pressed = [];
    this.released = [];
    this.dx = 0;
    this.dy = 0;
    this.wheel = 0;
    this.buttonDown = { left: false, right: false, middle: false };
    this.buttonUp = { left: false, right: false, middle: false };
    if (this.laggedPos) {
      // A touch drag began this frame; the router has the start point, now catch up.
      this.setPosition(this.laggedPos.x, this.laggedPos.y);
      this.laggedPos = null;
    }
    return { keyboard, mouse };
  }

  /** Camera motion from touch since the last call. The game decides whether to apply it. */
  takeTouchCamera(): TouchCameraDelta {
    const out = this.touchCam;
    this.touchCam = { panX: 0, panY: 0, zoom: 1, yaw: 0 };
    return out;
  }

  /** Move the camera target by a screen-space finger drag, so the ground follows the finger. */
  panByPixels(dx: number, dy: number): void {
    const height = Math.max(1, this.canvas.clientHeight);
    const perPx = (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2) * this.dist) / height;
    const { forward, right } = this.basis();
    this.target.addScaledVector(right, -dx * perPx);
    this.target.addScaledVector(forward, (dy * perPx) / Math.max(0.35, Math.sin(this.pitch)));
  }

  /** Place the camera from the current orbit. Does not read keys. */
  updateCamera(): void {
    const cos = Math.cos(this.pitch);
    this.camera.position.set(
      this.target.x + cos * Math.sin(this.yaw) * this.dist,
      this.target.y + Math.sin(this.pitch) * this.dist,
      this.target.z + cos * Math.cos(this.yaw) * this.dist,
    );
    this.camera.lookAt(this.target);
  }

  basis(): { forward: THREE.Vector3; right: THREE.Vector3 } {
    this.forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    return { forward: this.forward, right: this.right };
  }

  pan(forwardScale: number, rightScale: number, dt: number): void {
    const { forward, right } = this.basis();
    const speed = this.dist * 0.85 * this.panSpeed * dt;
    this.target.addScaledVector(forward, forwardScale * speed);
    this.target.addScaledVector(right, rightScale * speed);
  }

  orbit(dyaw: number, dpitch: number): void {
    this.yaw += dyaw;
    const closeT = THREE.MathUtils.clamp((0.7 - this.dist) / 0.52, 0, 1);
    const minPitch = this.underView ? -0.22 : this.trench ? 0.14 : THREE.MathUtils.lerp(0.35, 0.16, closeT);
    this.pitch = THREE.MathUtils.clamp(this.pitch + dpitch, minPitch, 1.25);
  }

  zoom(factor: number): void {
    const min = this.trench ? 0.12 : 0.18;
    this.dist = THREE.MathUtils.clamp(this.dist * factor, min, this.maxDist);
  }

  /** Trench-level lets the orbit camera sit closer to the mesa. */
  trench = false;
  /** Underside view lets the orbit camera dip below the rim to inspect floating shard hulls and Brood tunnels. */
  underView = false;

  slide(dx: number, dy: number): void {
    const { forward, right } = this.basis();
    this.target.addScaledVector(right, -dx * 0.002 * this.dist);
    this.target.addScaledVector(forward, dy * 0.002 * this.dist);
  }

  ray(target: THREE.Ray): THREE.Ray {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    target.copy(this.raycaster.ray);
    return target;
  }

  heldButtons(): { left: boolean; right: boolean; middle: boolean } {
    return { left: this.buttons.left, right: this.buttons.right, middle: this.buttons.middle };
  }

  private onPointerDown(ev: PointerEvent): void {
    if (!this.enabled) return;
    if (ev.pointerType === 'touch') {
      this.touchDown(ev);
      return;
    }
    this.track(ev);
    const button = buttonName(ev.button);
    if (!button || this.buttons[button]) return;
    this.buttons[button] = true;
    this.buttonDown[button] = true;
  }

  private onPointerMove(ev: PointerEvent): void {
    if (!this.enabled) return;
    if (ev.pointerType === 'touch') {
      this.touchMove(ev);
      return;
    }
    if (this.seenPointer) {
      this.dx += ev.clientX - this.lastX;
      this.dy += ev.clientY - this.lastY;
    }
    this.track(ev);
  }

  private onPointerUp(ev: PointerEvent): void {
    if (!this.enabled) return;
    if (ev.pointerType === 'touch') {
      this.touchUp(ev, false);
      return;
    }
    this.track(ev);
    const button = buttonName(ev.button);
    if (!button || !this.buttons[button]) return;
    this.buttons[button] = false;
    this.buttonUp[button] = true;
  }

  private onPointerCancel(ev: PointerEvent): void {
    if (ev.pointerType === 'touch') {
      this.touchUp(ev, true);
      return;
    }
    // Pen or mouse cancel: release anything held so a button cannot stick down.
    for (const button of ['left', 'right', 'middle'] as const) {
      if (this.buttons[button]) {
        this.buttons[button] = false;
        this.buttonUp[button] = true;
      }
    }
  }

  // ---- touch ----

  private touchDown(ev: PointerEvent): void {
    if (!this.touchSeen) {
      this.touchSeen = true;
      this.onTouchSeen();
    }
    try {
      this.canvas.setPointerCapture(ev.pointerId);
    } catch {
      // Not every synthetic pointer can be captured; the window listeners still see it.
    }
    this.touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, t0: ev.timeStamp || performance.now() });
    this.track(ev);
    if (this.touches.size === 1) {
      this.touchLong = false;
      this.touchMoved = false;
      if (this.touchDragMode === 'mouse') {
        this.touchMode = 'mouse';
        this.pressLeft(ev.clientX, ev.clientY);
        return;
      }
      this.touchMode = 'press';
      this.touchDownFrame = this.frameSeq;
      window.clearTimeout(this.touchTimer);
      const armLong = () => {
        if (this.touchMode !== 'press' || this.touchMoved) return;
        if (this.frameSeq - this.touchDownFrame < 3) {
          this.touchTimer = window.setTimeout(armLong, 80);
          return;
        }
        this.touchLong = true;
        this.showRing(this.touchPoint());
      };
      this.touchTimer = window.setTimeout(armLong, TOUCH_LONG_PRESS_MS);
      return;
    }
    if (this.touches.size === 2) {
      window.clearTimeout(this.touchTimer);
      this.hideRing();
      if (this.touchMode === 'box' || this.touchMode === 'mouse') this.releaseLeft();
      if (this.touchMode === 'mouse') {
        this.touchMode = 'spent';
        return;
      }
      this.touchMode = 'pinch';
      this.pinchDownFrame = this.frameSeq;
      this.pinchStart = ev.timeStamp || performance.now();
      this.touchMoved = false;
      this.pinchTwist = 0;
      this.pinchTwistHot = 0;
      this.pinchLive = false;
      this.twistActive = false;
      const m = this.pinchMetrics();
      this.pinchDist = m.dist;
      this.pinchAngle = m.angle;
      this.pinchMidX = m.x;
      this.pinchMidY = m.y;
      this.pinchOriginDist = m.dist;
      this.pinchOriginX = m.x;
      this.pinchOriginY = m.y;
      return;
    }
    this.touchMode = 'spent';
  }

  private touchMove(ev: PointerEvent): void {
    const point = this.touches.get(ev.pointerId);
    if (!point) return;
    const px = point.x;
    const py = point.y;
    point.x = ev.clientX;
    point.y = ev.clientY;
    if (this.touchMode === 'press') {
      if (Math.hypot(point.x - point.x0, point.y - point.y0) <= TOUCH_SLOP_PX) return;
      this.touchMoved = true;
      window.clearTimeout(this.touchTimer);
      const held = this.touchLong && (ev.timeStamp > 0 && point.t0 > 0 ? ev.timeStamp - point.t0 >= TOUCH_LONG_PRESS_MS - 20 : true);
      if (held) {
        this.hideRing();
        this.touchMode = 'box';
        this.pressLeft(point.x0, point.y0, true);
        this.pointerLagged(point.x, point.y);
      } else {
        this.touchLong = false;
        this.hideRing();
        this.touchMode = 'pan';
        // Count from where the finger started so the first stretch of the drag is not lost.
        this.touchCam.panX += point.x - point.x0;
        this.touchCam.panY += point.y - point.y0;
      }
      return;
    }
    if (this.touchMode === 'pan') {
      this.touchCam.panX += point.x - px;
      this.touchCam.panY += point.y - py;
      this.track(ev);
      return;
    }
    if (this.touchMode === 'box' || this.touchMode === 'mouse') {
      this.dx += point.x - px;
      this.dy += point.y - py;
      if (this.buttonDown.left) this.pointerLagged(point.x, point.y);
      else this.track(ev);
      return;
    }
    if (this.touchMode === 'pinch' && this.touches.size >= 2) {
      const m = this.pinchMetrics();
      const prevDist = this.pinchDist;
      const prevX = this.pinchMidX;
      const prevY = this.pinchMidY;
      let dAngle = m.angle - this.pinchAngle;
      if (dAngle > Math.PI) dAngle -= Math.PI * 2;
      if (dAngle < -Math.PI) dAngle += Math.PI * 2;
      this.pinchTwist += dAngle;
      this.pinchDist = m.dist;
      this.pinchAngle = m.angle;
      this.pinchMidX = m.x;
      this.pinchMidY = m.y;
      const spread = Math.abs(m.dist - this.pinchOriginDist);
      const drift = Math.hypot(m.x - this.pinchOriginX, m.y - this.pinchOriginY);
      if (Math.abs(this.pinchTwist) > TOUCH_TWO_TWIST) this.pinchTwistHot++;
      else this.pinchTwistHot = 0;
      // Hold the camera until the gesture is clearly a pinch, a drag, or a twist.
      // The crossing frame is the slop itself, so it does not jump the view.
      // Twist has to hold for two samples: one finger's pointer event arrives first and spikes the angle.
      if (!this.pinchLive) {
        if (spread > TOUCH_TWO_SPREAD_PX || drift > TOUCH_TWO_DRIFT_PX || this.pinchTwistHot >= 2) {
          this.pinchLive = true;
          this.touchMoved = true;
          this.twistActive = this.pinchTwistHot >= 2;
        }
        return;
      }
      if (prevDist > 1 && m.dist > 1) this.touchCam.zoom *= prevDist / m.dist;
      if (!this.twistActive && Math.abs(this.pinchTwist) > TOUCH_TWO_TWIST) this.twistActive = true;
      if (this.twistActive) this.touchCam.yaw += dAngle;
      this.touchCam.panX += m.x - prevX;
      this.touchCam.panY += m.y - prevY;
    }
  }

  private touchUp(ev: PointerEvent, cancelled: boolean): void {
    const point = this.touches.get(ev.pointerId);
    if (!point) return;
    point.x = ev.clientX;
    point.y = ev.clientY;
    const mode = this.touchMode;
    if (mode === 'press' && !cancelled) {
      this.track(ev);
      window.clearTimeout(this.touchTimer);
      this.hideRing();
      const held = this.touchLong && (ev.timeStamp > 0 && point.t0 > 0 ? ev.timeStamp - point.t0 >= TOUCH_LONG_PRESS_MS - 20 : true);
      this.clickAt(held ? 'right' : 'left', point.x, point.y);
    } else if (mode === 'pinch' && !cancelled && !this.pinchLive) {
      const m = this.pinchMetrics();
      const rawElapsed = Math.max(0, (ev.timeStamp || performance.now()) - this.pinchStart);
      const elapsed = this.frameSeq - this.pinchDownFrame <= 4 ? Math.min(rawElapsed, 120) : rawElapsed;
      const tap = twoFingerTap({
        elapsed,
        spread: Math.abs(m.dist - this.pinchOriginDist),
        drift: Math.hypot(m.x - this.pinchOriginX, m.y - this.pinchOriginY),
        twist: this.pinchTwist,
      });
      if (tap) this.clickAt('right', m.x, m.y);
    } else if (mode === 'box' || mode === 'mouse') {
      this.track(ev);
      this.releaseLeft();
    }
    this.touches.delete(ev.pointerId);
    window.clearTimeout(this.touchTimer);
    this.hideRing();
    this.touchMode = this.touches.size === 0 ? 'idle' : 'spent';
    if (this.touches.size === 0) this.laggedPos = null;
  }

  private resetTouch(): void {
    this.touches.clear();
    this.touchMode = 'idle';
    this.touchCam = { panX: 0, panY: 0, zoom: 1, yaw: 0 };
    this.laggedPos = null;
    window.clearTimeout(this.touchTimer);
    this.hideRing();
  }

  private touchPoint(): TouchPoint | undefined {
    return this.touches.values().next().value;
  }

  private pinchMetrics(): { x: number; y: number; dist: number; angle: number } {
    const [a, b] = [...this.touches.values()];
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      dist: Math.hypot(b.x - a.x, b.y - a.y),
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    };
  }

  /** Set the sampled pointer position (client px) and its NDC for picking. */
  private setPosition(x: number, y: number): void {
    this.lastX = x;
    this.lastY = y;
    this.mouseX = x;
    this.mouseY = y;
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((x - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((y - rect.top) / rect.height) * 2 + 1;
    this.seenPointer = true;
  }

  /** Report the new position after the router has seen the drag start. */
  private pointerLagged(x: number, y: number): void {
    this.laggedPos = { x, y };
  }

  private clickAt(button: 'left' | 'right', x: number, y: number): void {
    this.setPosition(x, y);
    this.buttonDown[button] = true;
    this.buttonUp[button] = true;
  }

  private pressLeft(x: number, y: number, deferMove = false): void {
    this.setPosition(x, y);
    this.buttons.left = true;
    this.buttonDown.left = true;
    if (!deferMove) this.laggedPos = null;
  }

  private releaseLeft(): void {
    if (!this.buttons.left) return;
    this.buttons.left = false;
    this.buttonUp.left = true;
  }

  private showRing(point: TouchPoint | undefined): void {
    if (!this.ring || !point) return;
    this.ring.style.left = `${point.x}px`;
    this.ring.style.top = `${point.y}px`;
    this.ring.classList.add('on');
  }

  private hideRing(): void {
    this.ring?.classList.remove('on');
  }

  private onKeyDown(ev: KeyboardEvent): void {
    if (!this.enabled || isTypingTarget(ev.target)) return;
    if (
      ev.code.startsWith('Arrow') ||
      ev.code === 'Space' ||
      ev.code === 'Tab' ||
      /^F[1-4]$/.test(ev.code) ||
      ((ev.ctrlKey || ev.metaKey) && ev.code.startsWith('Digit'))
    ) {
      ev.preventDefault();
    }
    this.readMods(ev);
    if (this.down.has(ev.code)) return;
    this.down.add(ev.code);
    this.pressed.push(ev.code);
  }

  private onKeyUp(ev: KeyboardEvent): void {
    if (!this.enabled) return;
    this.readMods(ev);
    if (!this.down.has(ev.code)) return;
    this.down.delete(ev.code);
    this.released.push(ev.code);
  }

  private readMods(ev: KeyboardEvent): void {
    this.shift = ev.shiftKey;
    this.ctrl = ev.ctrlKey;
    this.alt = ev.altKey;
    this.meta = ev.metaKey;
  }

  private clearAll(): void {
    this.down.clear();
    this.shift = false;
    this.ctrl = false;
    this.alt = false;
    this.meta = false;
    this.buttons = { left: false, right: false, middle: false };
  }

  private track(ev: PointerEvent): void {
    this.lastX = ev.clientX;
    this.lastY = ev.clientY;
    this.mouseX = ev.clientX;
    this.mouseY = ev.clientY;
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    this.seenPointer = true;
  }
}

function emptyDesktopSample(): Pick<DeviceSnapshot, 'keyboard' | 'mouse'> {
  return {
    keyboard: { down: [], pressed: [], released: [], shift: false, ctrl: false, alt: false, meta: false },
    mouse: {
      x: 0, y: 0, ndcX: 0, ndcY: 0, dx: 0, dy: 0, wheel: 0,
      left: false, right: false, middle: false,
      leftDown: false, rightDown: false, middleDown: false,
      leftUp: false, rightUp: false, middleUp: false,
    },
  };
}

function buttonName(button: number): 'left' | 'right' | 'middle' | null {
  if (button === 0) return 'left';
  if (button === 1) return 'middle';
  if (button === 2) return 'right';
  return null;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}
