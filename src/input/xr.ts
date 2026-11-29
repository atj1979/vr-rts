import * as THREE from 'three';
import type { PointerSample } from './router.ts';
import type { WristHand } from './profiles.ts';

/** Snapshot the gallery and the front menu still read. Filled from the action sampler. */
export interface XrPointer {
  id: number;
  ray: THREE.Ray;
  down: boolean;
  up: boolean;
  pressed: boolean;
  additive: boolean;
  grip: boolean;
  gripDown: boolean;
  gripUp: boolean;
  hand: boolean;
}

interface HandJoints {
  [name: string]: THREE.Object3D | undefined;
}

interface ButtonEdge {
  held: boolean;
  down: boolean;
  up: boolean;
}

const PINCH_DISTANCE = 0.03;
const FIST_DISTANCE = 0.105;
const POKE_DEPTH = 0.018;

/**
 * Samples controller buttons, hand joints, and panel contact.
 * Table motion is applied only for hands the binding layer marks as grabbing.
 */
export class XrRig {
  readonly pointers: XrPointer[] = [];
  readonly panel: THREE.Mesh;
  /** Match mode moves the table. The gallery reads grip without moving it. */
  grabEnabled = true;
  /** Training scenes hide the battlefield wrist panel so it never blocks pokes. */
  panelEnabled = true;
  private readonly controllers: THREE.Group[] = [];
  private readonly grips: THREE.Group[] = [];
  private readonly hands: THREE.Group[] = [];
  private readonly rays: THREE.Line[] = [];
  private readonly prev = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly curr = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly prevYaw = [0, 0];
  private readonly currYaw = [0, 0];
  private readonly wasGrab = [false, false];
  private readonly wasScale = [false, false];
  private readonly triggerWas = [false, false];
  private readonly gripWas = [false, false];
  private readonly primaryWas = [false, false];
  private readonly secondaryWas = [false, false];
  private readonly pinchWas = [false, false];
  private readonly fistWas = [false, false];
  private readonly pokeWas = [false, false];
  private readonly tmp = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpC = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly forward = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly grabPos = new THREE.Vector3();
  private readonly buttonBox = new THREE.Box3();
  private uiMeshes: { id: 'wrist' | 'menu'; mesh: THREE.Mesh }[] = [];
  private sceneButtons: THREE.Object3D[] = [];
  private wrist: WristHand = 'left';

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    private readonly table: THREE.Object3D,
    canvas: HTMLCanvasElement,
  ) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.panel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.26, 0.34),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, side: THREE.DoubleSide }),
    );
    this.panel.name = 'wrist-panel';
    this.panel.renderOrder = 10;
    this.panel.visible = false;
    scene.add(this.panel);
    this.uiMeshes.push({ id: 'wrist', mesh: this.panel });
    const gripMat = new THREE.MeshStandardMaterial({ color: '#d9c7a4', roughness: 0.45, metalness: 0.35 });
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
    for (let i = 0; i < 2; i++) {
      const controller = renderer.xr.getController(i);
      const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: i === 0 ? 0xf0c27a : 0x9ad7ff }));
      line.scale.z = 2.2;
      line.name = 'aim';
      controller.add(line);
      scene.add(controller);
      const grip = renderer.xr.getControllerGrip(i);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.08), gripMat);
      box.position.z = -0.02;
      grip.add(box);
      scene.add(grip);
      const hand = renderer.xr.getHand(i);
      scene.add(hand);
      this.controllers.push(controller);
      this.grips.push(grip);
      this.hands.push(hand);
      this.rays.push(line);
      this.pointers.push({
        id: i,
        ray: new THREE.Ray(),
        down: false,
        up: false,
        pressed: false,
        additive: false,
        grip: false,
        gripDown: false,
        gripUp: false,
        hand: false,
      });
    }
  }

  get texture(): THREE.CanvasTexture {
    return (this.panel.material as THREE.MeshBasicMaterial).map as THREE.CanvasTexture;
  }

  setMenuMesh(mesh: THREE.Mesh): void {
    this.uiMeshes = this.uiMeshes.filter((entry) => entry.id !== 'menu');
    this.uiMeshes.push({ id: 'menu', mesh });
  }

  setSceneButtons(buttons: THREE.Object3D[]): void {
    this.sceneButtons = buttons;
  }

  setWrist(hand: WristHand): void {
    this.wrist = hand;
  }

  sample(): PointerSample[] {
    const presenting = this.renderer.xr.isPresenting;
    for (const line of this.rays) line.visible = presenting;
    for (const grip of this.grips) grip.visible = presenting;
    this.panel.visible = presenting && this.panelEnabled;
    if (!presenting) return [];
    this.placePanel();
    const session = this.renderer.xr.getSession();
    const samples: PointerSample[] = [];
    for (let i = 0; i < 2; i++) {
      const source = session?.inputSources[i];
      if (!source) continue;
      const sample = this.sampleSource(i, source);
      samples.push(sample);
      this.publishPointer(sample);
    }
    this.texture.needsUpdate = true;
    return samples;
  }

  private publishPointer(sample: PointerSample): void {
    const pointer = this.pointers[sample.index];
    if (!pointer) return;
    pointer.ray.origin.set(sample.rayOrigin[0], sample.rayOrigin[1], sample.rayOrigin[2]);
    pointer.ray.direction.set(sample.rayDir[0], sample.rayDir[1], sample.rayDir[2]);
    pointer.down = sample.triggerDown || sample.pinchDown;
    pointer.up = sample.triggerUp || sample.pinchUp;
    pointer.pressed = sample.trigger || sample.pinch;
    pointer.additive = sample.primary || sample.secondary;
    pointer.grip = sample.grip || sample.fist;
    pointer.gripDown = sample.gripDown || sample.fistDown;
    pointer.gripUp = sample.gripUp || sample.fistUp;
    pointer.hand = sample.usingHand;
  }

  /**
   * Slide, yaw, and two-hand scale. `grab` and `scale` are input-source indexes
   * whose hold actions are active this frame.
   */
  applyGrab(grab: number[], scale: number[]): void {
    if (!this.grabEnabled) {
      for (let i = 0; i < 2; i++) {
        this.wasGrab[i] = false;
        this.wasScale[i] = false;
        this.prev[i].copy(this.curr[i]);
        this.prevYaw[i] = this.currYaw[i];
      }
      return;
    }
    const grabbing = new Set(grab);
    const scaling = new Set(scale);
    const ids = [...grabbing];
    if (ids.length === 1) {
      const i = ids[0];
      if (this.wasGrab[i]) {
        this.table.position.add(this.curr[i].clone().sub(this.prev[i]));
        this.rotateAround(this.curr[i], yawDelta(this.currYaw[i], this.prevYaw[i]));
      }
    } else if (ids.length === 2) {
      const a = ids[0];
      const b = ids[1];
      if (this.wasGrab[a] && this.wasGrab[b]) {
        const mid = this.curr[a].clone().add(this.curr[b]).multiplyScalar(0.5);
        const prevMid = this.prev[a].clone().add(this.prev[b]).multiplyScalar(0.5);
        this.table.position.add(mid.clone().sub(prevMid));
        const ang = Math.atan2(this.curr[b].z - this.curr[a].z, this.curr[b].x - this.curr[a].x);
        const prevAng = Math.atan2(this.prev[b].z - this.prev[a].z, this.prev[b].x - this.prev[a].x);
        this.rotateAround(mid, yawDelta(ang, prevAng));
        if (scaling.has(a) && scaling.has(b)) {
          const dist = this.curr[a].distanceTo(this.curr[b]);
          const prevDist = this.prev[a].distanceTo(this.prev[b]);
          if (prevDist > 0.08) {
            const ratio = THREE.MathUtils.clamp(dist / prevDist, 0.8, 1.2);
            const next = THREE.MathUtils.clamp(this.table.scale.x * ratio, 0.012, 0.09);
            this.scaleAround(mid, next / this.table.scale.x);
          }
        }
      }
    }
    for (let i = 0; i < 2; i++) {
      this.wasGrab[i] = grabbing.has(i);
      this.wasScale[i] = scaling.has(i);
      this.prev[i].copy(this.curr[i]);
      this.prevYaw[i] = this.currYaw[i];
    }
  }

  raycastWrist(ray: THREE.Ray): { u: number; v: number } | null {
    return this.raycastMesh(this.panel, ray);
  }

  wristCenters(buttons: { id: string; x: number; y: number; w: number; h: number }[], canvasW: number, canvasH: number): SurfacePoint[] {
    return buttons.map((button) => surfacePoint(this.panel, (button.x + button.w / 2) / canvasW, 1 - (button.y + button.h / 2) / canvasH, button.id));
  }

  private sampleSource(i: number, source: XRInputSource): PointerSample {
    const controller = this.controllers[i];
    controller.updateWorldMatrix(true, false);
    const origin = new THREE.Vector3().setFromMatrixPosition(controller.matrixWorld);
    const dir = new THREE.Vector3(0, 0, -1).transformDirection(controller.matrixWorld);
    const usingHand = !!source.hand;
    const pad = source.gamepad;
    let pinch = false;
    let fist = false;
    let tip: THREE.Vector3 | null = null;
    this.grabPos.copy(origin);
    if (usingHand) {
      const joints = this.jointMap(i);
      const pinchDist = this.pinchDistance(joints);
      const buttonPinch = !!pad?.buttons[0]?.pressed;
      const jointPinch = pinchDist !== null && pinchDist < PINCH_DISTANCE;
      const jointFist = this.fistClosed(joints);
      // A platform pinch (button 0 or thumb-to-index) wins over a curled point pose.
      pinch = buttonPinch || (jointPinch && !jointFist);
      fist = jointFist && !pinch;
      const index = joints?.['index-finger-tip'];
      if (index?.visible) tip = index.getWorldPosition(new THREE.Vector3());
      const thumb = joints?.['thumb-tip'];
      const wrist = joints?.['wrist'];
      if (pinch && tip && thumb?.visible) {
        thumb.getWorldPosition(this.tmpB);
        this.grabPos.copy(tip).add(this.tmpB).multiplyScalar(0.5);
      } else if (fist && wrist?.visible) {
        wrist.getWorldPosition(this.grabPos);
      } else if (tip) {
        this.grabPos.copy(tip);
      }
    } else {
      this.grips[i].updateWorldMatrix(true, false);
      this.tmpB.setFromMatrixPosition(this.grips[i].matrixWorld);
      if (this.tmpB.lengthSq() > 1e-6) this.grabPos.copy(this.tmpB);
    }
    const trigger = !usingHand && !!pad?.buttons[0]?.pressed;
    const grip = !usingHand && !!pad?.buttons[1]?.pressed;
    const primary = !usingHand && !!pad?.buttons[4]?.pressed;
    const secondary = !usingHand && !!pad?.buttons[5]?.pressed;
    const stick = readStick(pad);
    const poke = usingHand && !fist && !pinch ? this.pokeContact(tip) : null;
    const triggerEdge = edge(trigger, this.triggerWas, i);
    const gripEdge = edge(grip, this.gripWas, i);
    const primaryEdge = edge(primary, this.primaryWas, i);
    const secondaryEdge = edge(secondary, this.secondaryWas, i);
    const pinchEdge = edge(pinch, this.pinchWas, i);
    const fistEdge = edge(fist, this.fistWas, i);
    const pokeEdge = edge(!!poke, this.pokeWas, i);
    this.curr[i].copy(origin);
    this.forward.set(0, 0, -1).applyQuaternion(controller.quaternion);
    this.currYaw[i] = Math.atan2(this.forward.x, this.forward.z);
    const handed: PointerSample['hand'] = source.handedness === 'left' || source.handedness === 'right' ? source.handedness : 'none';
    return {
      index: i,
      hand: handed,
      usingHand,
      rayOrigin: [origin.x, origin.y, origin.z],
      rayDir: [dir.x, dir.y, dir.z],
      position: [this.grabPos.x, this.grabPos.y, this.grabPos.z],
      quaternion: [controller.quaternion.x, controller.quaternion.y, controller.quaternion.z, controller.quaternion.w],
      trigger,
      triggerDown: triggerEdge.down,
      triggerUp: triggerEdge.up,
      grip,
      gripDown: gripEdge.down,
      gripUp: gripEdge.up,
      primary,
      primaryDown: primaryEdge.down,
      primaryUp: primaryEdge.up,
      secondary,
      secondaryDown: secondaryEdge.down,
      secondaryUp: secondaryEdge.up,
      stickX: stick.x,
      stickY: stick.y,
      pinch,
      pinchDown: pinchEdge.down,
      pinchUp: pinchEdge.up,
      fist,
      fistDown: fistEdge.down,
      fistUp: fistEdge.up,
      poke: !!poke,
      pokeDown: pokeEdge.down,
      pokeUp: pokeEdge.up,
      pokeSurface: poke?.surface ?? null,
      pokeU: poke?.u ?? 0,
      pokeV: poke?.v ?? 0,
      pokeTarget: poke?.target,
    };
  }

  private jointMap(i: number): HandJoints | undefined {
    return (this.hands[i] as THREE.Group & { joints?: HandJoints }).joints;
  }

  private pinchDistance(joints: HandJoints | undefined): number | null {
    const thumb = joints?.['thumb-tip'];
    const index = joints?.['index-finger-tip'];
    if (!thumb?.visible || !index?.visible) return null;
    thumb.getWorldPosition(this.tmp);
    index.getWorldPosition(this.tmpB);
    return this.tmp.distanceTo(this.tmpB);
  }

  private fistClosed(joints: HandJoints | undefined): boolean {
    const wrist = joints?.['wrist'];
    if (!wrist?.visible) return false;
    wrist.getWorldPosition(this.tmp);
    // Index has to be curled too. A point keeps it out while the other fingers close.
    for (const name of ['index-finger-tip', 'middle-finger-tip', 'ring-finger-tip', 'pinky-finger-tip']) {
      const tip = joints?.[name];
      if (!tip?.visible) return false;
      tip.getWorldPosition(this.tmpB);
      if (this.tmp.distanceTo(this.tmpB) > FIST_DISTANCE) return false;
    }
    return true;
  }

  private pokeContact(tip: THREE.Vector3 | null): { surface: 'wrist' | 'menu' | 'scene'; u: number; v: number; target?: string } | null {
    if (!tip) return null;
    let best: { surface: 'wrist' | 'menu' | 'scene'; u: number; v: number; depth: number; target?: string } | null = null;
    for (const entry of this.uiMeshes) {
      if (!entry.mesh.visible) continue;
      const hit = this.pointOnMesh(entry.mesh, tip);
      if (!hit) continue;
      if (!best || hit.depth < best.depth) best = { surface: entry.id, u: hit.u, v: hit.v, depth: hit.depth };
    }
    for (const button of this.sceneButtons) {
      if (!button.visible) continue;
      button.updateWorldMatrix(true, true);
      this.buttonBox.setFromObject(button);
      if (this.buttonBox.isEmpty()) continue;
      const depth = this.buttonBox.distanceToPoint(tip);
      if (depth > 0.025) continue;
      if (!best || depth < best.depth) best = { surface: 'scene', u: 0.5, v: 0.5, depth, target: String(button.userData.control ?? button.name) };
    }
    return best;
  }

  private pointOnMesh(mesh: THREE.Mesh, point: THREE.Vector3): { u: number; v: number; depth: number } | null {
    mesh.updateWorldMatrix(true, false);
    const inv = _inv.copy(mesh.matrixWorld).invert();
    this.tmpC.copy(point).applyMatrix4(inv);
    const params = (mesh.geometry as THREE.PlaneGeometry).parameters;
    const width = params.width ?? 1;
    const height = params.height ?? 1;
    if (Math.abs(this.tmpC.z) > POKE_DEPTH) return null;
    if (Math.abs(this.tmpC.x) > width / 2 || Math.abs(this.tmpC.y) > height / 2) return null;
    return {
      u: this.tmpC.x / width + 0.5,
      v: this.tmpC.y / height + 0.5,
      depth: Math.abs(this.tmpC.z),
    };
  }

  private raycastMesh(mesh: THREE.Mesh, ray: THREE.Ray): { u: number; v: number } | null {
    if (!mesh.visible) return null;
    this.raycaster.ray.copy(ray);
    const hit = this.raycaster.intersectObject(mesh, false)[0];
    if (!hit?.uv) return null;
    return { u: hit.uv.x, v: hit.uv.y };
  }

  private placePanel(): void {
    const session = this.renderer.xr.getSession();
    let index = -1;
    session?.inputSources.forEach((source, i) => {
      if (source.handedness === this.wrist) index = i;
    });
    if (index < 0) index = this.wrist === 'left' ? 0 : 1;
    const anchor = this.controllers[index] ?? this.controllers[0];
    if (!anchor) return;
    if (this.panel.parent !== anchor) anchor.add(this.panel);
    const sign = this.wrist === 'left' ? 1 : -1;
    this.panel.position.set(0.05 * sign, 0.04, 0.07);
    this.panel.rotation.set(-1.05, 0.45 * sign, 0.2 * sign);
    this.panel.updateWorldMatrix(true, true);
  }

  private rotateAround(point: THREE.Vector3, yaw: number): void {
    if (Math.abs(yaw) < 1e-5) return;
    this.quat.setFromAxisAngle(_up, yaw);
    const offset = this.table.position.clone().sub(point).applyQuaternion(this.quat);
    this.table.position.copy(point).add(offset);
    this.table.quaternion.premultiply(this.quat);
  }

  private scaleAround(point: THREE.Vector3, scalar: number): void {
    if (!Number.isFinite(scalar) || Math.abs(scalar - 1) < 1e-5) return;
    const offset = this.table.position.clone().sub(point).multiplyScalar(scalar);
    this.table.position.copy(point).add(offset);
    this.table.scale.multiplyScalar(scalar);
  }
}

function edge(held: boolean, was: boolean[], index: number): ButtonEdge {
  const down = held && !was[index];
  const up = !held && was[index];
  was[index] = held;
  return { held, down, up };
}

function readStick(pad: Gamepad | null | undefined): { x: number; y: number } {
  if (!pad) return { x: 0, y: 0 };
  const axes = pad.axes;
  const x = numberAt(axes, axes.length >= 4 ? 2 : 0);
  const y = numberAt(axes, axes.length >= 4 ? 3 : 1);
  return { x, y };
}

function numberAt(axes: ArrayLike<number>, index: number): number {
  const value = axes[index];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export interface SurfacePoint {
  id: string;
  position: [number, number, number];
  normal: [number, number, number];
}

/** UV on a plane mesh to a world point and the front-face normal. */
export function surfacePoint(mesh: THREE.Mesh, u: number, v: number, id: string): SurfacePoint {
  mesh.updateWorldMatrix(true, false);
  const params = (mesh.geometry as THREE.PlaneGeometry).parameters;
  const width = params.width ?? 1;
  const height = params.height ?? 1;
  const local = new THREE.Vector3((u - 0.5) * width, (v - 0.5) * height, 0);
  local.applyMatrix4(mesh.matrixWorld);
  const normal = new THREE.Vector3(0, 0, 1).transformDirection(mesh.matrixWorld);
  return { id, position: [local.x, local.y, local.z], normal: [normal.x, normal.y, normal.z] };
}

function yawDelta(next: number, prev: number): number {
  let delta = next - prev;
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

const _inv = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);
