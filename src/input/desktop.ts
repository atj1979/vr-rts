import * as THREE from 'three';
import type { DeviceSnapshot } from './router.ts';

/**
 * Desktop pointer and keyboard sampler plus the orbit camera.
 * It records edges. It does not decide what a button means.
 */
export class DesktopControls {
  yaw = 0.72;
  pitch = 0.96;
  dist = 1.7;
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
      this.pressed = [];
      this.released = [];
      this.dx = 0;
      this.dy = 0;
      this.wheel = 0;
      this.buttonDown = { left: false, right: false, middle: false };
      this.buttonUp = { left: false, right: false, middle: false };
      return emptyDesktopSample();
    }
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
    return { keyboard, mouse };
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
    this.pitch = THREE.MathUtils.clamp(this.pitch + dpitch, 0.35, 1.25);
  }

  zoom(factor: number): void {
    this.dist = THREE.MathUtils.clamp(this.dist * factor, 0.7, 4.4);
  }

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

  private onPointerDown(ev: PointerEvent): void {
    if (!this.enabled) return;
    this.track(ev);
    const button = buttonName(ev.button);
    if (!button || this.buttons[button]) return;
    this.buttons[button] = true;
    this.buttonDown[button] = true;
  }

  private onPointerMove(ev: PointerEvent): void {
    if (!this.enabled) return;
    if (this.seenPointer) {
      this.dx += ev.clientX - this.lastX;
      this.dy += ev.clientY - this.lastY;
    }
    this.track(ev);
  }

  private onPointerUp(ev: PointerEvent): void {
    if (!this.enabled) return;
    this.track(ev);
    const button = buttonName(ev.button);
    if (!button || !this.buttons[button]) return;
    this.buttons[button] = false;
    this.buttonUp[button] = true;
  }

  private onKeyDown(ev: KeyboardEvent): void {
    if (!this.enabled || isTypingTarget(ev.target)) return;
    if (
      ev.code.startsWith('Arrow') ||
      ev.code === 'Space' ||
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
