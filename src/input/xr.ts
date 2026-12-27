import * as THREE from 'three';
import { LEAN_DETENTS } from './lean.ts';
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
const POKE_DEPTH = 0.028;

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
  /** Optional Brass-Tactics-style eye/shoulder-through-hand ray aiming for far tabletop precision. */
  shoulderRay = false;
  /** Minimum table scale (lowered dynamically on large maps so full overview zoom works in VR). */
  minScale = 0.012;
  /** Fires a short tactile detent pulse when grabbing the table or crossing a lean stop. */
  onDetent?: (hand?: 'left' | 'right') => void;
  private readonly controllers: THREE.Group[] = [];
  private readonly grips: THREE.Group[] = [];
  private readonly hands: THREE.Group[] = [];
  private readonly rays: THREE.Line[] = [];
  private readonly hitDots: THREE.Mesh[] = [];
  private readonly handDots: { wrist: THREE.Mesh; thumb: THREE.Mesh; index: THREE.Mesh }[] = [];
  private readonly prev = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly curr = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly prevYaw = [0, 0];
  private readonly currYaw = [0, 0];
  private readonly prevPitch = [0, 0];
  private readonly currPitch = [0, 0];
  private readonly grabStartYaw = [0, 0];
  private readonly grabStartPitch = [0, 0];
  private readonly yawUnlocked = [false, false];
  private readonly pitchUnlocked = [false, false];
  private readonly euler = new THREE.Euler();
  private readonly wasGrab = [false, false];
  private readonly wasScale = [false, false];
  private readonly triggerWas = [false, false];
  private readonly gripWas = [false, false];
  private readonly primaryWas = [false, false];
  private readonly secondaryWas = [false, false];
  private readonly pinchWas = [false, false];
  private readonly fistWas = [false, false];
  private readonly pokeWas = [false, false];
  private readonly stickClickWas = [false, false];
  private lastWristPokeAt = -1000;
  private wristGuardUntil = -1000;
  private readonly smoothOrigin = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly smoothDir = [new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 0, -1)];
  private readonly smoothInit = [false, false];
  private flashTimer = 0;
  private readonly tmp = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpC = new THREE.Vector3();
  private readonly rawOrigin = new THREE.Vector3();
  private readonly rawDir = new THREE.Vector3();
  private readonly tipPos = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly tipVisible = [false, false];
  private readonly grabDelta = new THREE.Vector3();
  private readonly grabMid = new THREE.Vector3();
  private readonly grabPrevMid = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly forward = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly grabPos = new THREE.Vector3();
  private readonly buttonBox = new THREE.Box3();
  private readonly headPos = new THREE.Vector3();
  private readonly headQuat = new THREE.Quaternion();
  private readonly shoulderAnchor = new THREE.Vector3();
  private readonly lastHanded: ('left' | 'right' | 'none')[] = ['none', 'none'];
  private uiMeshes: { id: 'wrist' | 'menu' | 'minimap'; mesh: THREE.Mesh }[] = [];
  private minimapMesh: THREE.Mesh | null = null;
  private sceneButtons: THREE.Object3D[] = [];
  private wrist: WristHand = 'left';
  hoverWrist: { u: number; v: number } | null = null;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    private readonly table: THREE.Object3D,
    canvas: HTMLCanvasElement,
  ) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.panel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.22, 0.24),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.05,
        depthTest: true,
        depthWrite: true,
        side: THREE.DoubleSide,
      }),
    );
    this.panel.name = 'wrist-panel';
    this.panel.renderOrder = 1;
    this.panel.visible = false;
    scene.add(this.panel);
    this.uiMeshes.push({ id: 'wrist', mesh: this.panel });
    const gripMat = new THREE.MeshStandardMaterial({ color: '#d9c7a4', roughness: 0.45, metalness: 0.35 });
    const handMat = new THREE.MeshStandardMaterial({ color: '#e8d8ba', roughness: 0.4, metalness: 0.2, emissive: '#e39b3a', emissiveIntensity: 0.2 });
    const tipMat = new THREE.MeshBasicMaterial({ color: '#7ef0e4' });
    const dotMat = new THREE.MeshBasicMaterial({ color: '#f0c27a' });
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
    const jointGeo = new THREE.SphereGeometry(0.01, 10, 8);
    const wristGeo = new THREE.SphereGeometry(0.02, 10, 8);
    const dotGeo = new THREE.SphereGeometry(0.008, 10, 8);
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
      const wristDot = new THREE.Mesh(wristGeo, handMat);
      const thumbDot = new THREE.Mesh(jointGeo, handMat);
      const indexDot = new THREE.Mesh(jointGeo, tipMat);
      const hitDot = new THREE.Mesh(dotGeo, dotMat);
      wristDot.visible = false;
      thumbDot.visible = false;
      indexDot.visible = false;
      hitDot.visible = false;
      scene.add(wristDot, thumbDot, indexDot, hitDot);
      this.controllers.push(controller);
      this.grips.push(grip);
      this.hands.push(hand);
      this.rays.push(line);
      this.hitDots.push(hitDot);
      this.handDots.push({ wrist: wristDot, thumb: thumbDot, index: indexDot });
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

  setMinimapMesh(mesh: THREE.Mesh): void {
    this.minimapMesh = mesh;
    this.uiMeshes = this.uiMeshes.filter((entry) => entry.id !== 'minimap');
    this.uiMeshes.push({ id: 'minimap', mesh });
  }

  raycastMinimap(ray: THREE.Ray): { u: number; v: number } | null {
    return this.minimapMesh ? this.raycastMesh(this.minimapMesh, ray) : null;
  }

  setSceneButtons(buttons: THREE.Object3D[]): void {
    this.sceneButtons = buttons;
  }

  setWrist(hand: WristHand): void {
    this.wrist = hand;
  }

  /** Brief brightening of the aim lines, the visible half of a haptic pulse in the headset. */
  flash(): void {
    this.rays.forEach((line) => {
      (line.material as THREE.LineBasicMaterial).color.set('#fff4d2');
    });
    window.clearTimeout(this.flashTimer);
    this.flashTimer = window.setTimeout(() => {
      this.rays.forEach((line, index) => {
        (line.material as THREE.LineBasicMaterial).color.set(index === 0 ? 0xf0c27a : 0x9ad7ff);
      });
    }, 420);
  }

  sample(): PointerSample[] {
    const presenting = this.renderer.xr.isPresenting;
    this.hoverWrist = null;
    for (const line of this.rays) line.visible = presenting;
    for (const grip of this.grips) grip.visible = presenting;
    if (!presenting) {
      for (const dot of this.hitDots) dot.visible = false;
      for (const h of this.handDots) {
        h.wrist.visible = false;
        h.thumb.visible = false;
        h.index.visible = false;
      }
    }
    this.panel.visible = presenting && this.panelEnabled;
    if (!presenting) return [];
    this.placePanel();
    const session = this.renderer.xr.getSession();
    const samples: PointerSample[] = [];
    for (let i = 0; i < 2; i++) {
      const source = session?.inputSources[i];
      if (!source) {
        this.grips[i].visible = false;
        this.rays[i].visible = false;
        this.hitDots[i].visible = false;
        this.handDots[i].wrist.visible = false;
        this.handDots[i].thumb.visible = false;
        this.handDots[i].index.visible = false;
        continue;
      }
      const sample = this.sampleSource(i, source);
      samples.push(sample);
      this.publishPointer(sample);
    }
    return samples;
  }

  /** World-space positions of visible hand-tracking index tips for physical 3D menu pokes. */
  indexTips(): readonly THREE.Vector3[] {
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < 2; i++) {
      if (this.tipVisible[i]) out.push(this.tipPos[i]);
    }
    return out;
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
        this.prevPitch[i] = this.currPitch[i];
      }
      return;
    }
    const grabbing = new Set(grab);
    const scaling = new Set(scale);
    const ids = [...grabbing];
    if (ids.length === 1) {
      const i = ids[0];
      if (this.wasGrab[i]) {
        this.grabDelta.subVectors(this.curr[i], this.prev[i]);
        const panGain = THREE.MathUtils.clamp(0.055 / Math.max(0.004, this.table.scale.x), 1.25, 2.6);
        this.table.position.x += this.grabDelta.x * panGain;
        this.table.position.z += this.grabDelta.z * panGain;
        this.table.position.y = THREE.MathUtils.clamp(this.table.position.y + this.grabDelta.y * 0.35, 0.55, 1.32);
        const totalYaw = Math.abs(yawDelta(this.currYaw[i], this.grabStartYaw[i]));
        if (!this.yawUnlocked[i] && totalYaw >= 0.16) this.yawUnlocked[i] = true;
        if (this.yawUnlocked[i]) {
          this.rotateAround(this.curr[i], yawDelta(this.currYaw[i], this.prevYaw[i]));
        }
        const totalPitch = Math.abs(yawDelta(this.currPitch[i], this.grabStartPitch[i]));
        if (!this.pitchUnlocked[i] && totalPitch >= 0.16) this.pitchUnlocked[i] = true;
        if (this.pitchUnlocked[i]) {
          const dp = yawDelta(this.currPitch[i], this.prevPitch[i]);
          const step = THREE.MathUtils.clamp(dp, -0.12, 0.12);
          if (Math.abs(step) > 1e-4) this.tiltBy(step);
        }
      }
    } else if (ids.length === 2) {
      const a = ids[0];
      const b = ids[1];
      if (this.wasGrab[a] && this.wasGrab[b]) {
        this.grabMid.addVectors(this.curr[a], this.curr[b]).multiplyScalar(0.5);
        this.grabPrevMid.addVectors(this.prev[a], this.prev[b]).multiplyScalar(0.5);
        this.grabDelta.subVectors(this.grabMid, this.grabPrevMid);
        const panGain = THREE.MathUtils.clamp(0.055 / Math.max(0.004, this.table.scale.x), 1.0, 2.0);
        this.table.position.x += this.grabDelta.x * panGain;
        this.table.position.z += this.grabDelta.z * panGain;
        this.table.position.y = THREE.MathUtils.clamp(this.table.position.y + this.grabDelta.y * 0.45, 0.55, 1.32);
        const ang = Math.atan2(this.curr[b].z - this.curr[a].z, this.curr[b].x - this.curr[a].x);
        const prevAng = Math.atan2(this.prev[b].z - this.prev[a].z, this.prev[b].x - this.prev[a].x);
        this.rotateAround(this.grabMid, yawDelta(ang, prevAng));
        if (scaling.has(a) && scaling.has(b)) {
          const dist = this.curr[a].distanceTo(this.curr[b]);
          const prevDist = this.prev[a].distanceTo(this.prev[b]);
          if (prevDist > 0.08) {
            const ratio = THREE.MathUtils.clamp(dist / prevDist, 0.8, 1.2);
            const next = THREE.MathUtils.clamp(this.table.scale.x * ratio, this.minScale, 0.09);
            this.scaleAround(this.grabMid, next / this.table.scale.x);
          }
        }
      }
    }
    for (let i = 0; i < 2; i++) {
      const nowGrab = grabbing.has(i);
      if (nowGrab && !this.wasGrab[i]) {
        const h = this.lastHanded[i];
        this.grabStartYaw[i] = this.currYaw[i];
        this.grabStartPitch[i] = this.currPitch[i];
        this.yawUnlocked[i] = false;
        this.pitchUnlocked[i] = false;
        this.onDetent?.(h === 'left' || h === 'right' ? h : undefined);
      } else if (!nowGrab) {
        this.yawUnlocked[i] = false;
        this.pitchUnlocked[i] = false;
      }
      this.wasGrab[i] = nowGrab;
      this.wasScale[i] = scaling.has(i);
      this.prev[i].copy(this.curr[i]);
      this.prevYaw[i] = this.currYaw[i];
      this.prevPitch[i] = this.currPitch[i];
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
    const handed: PointerSample['hand'] = source.handedness === 'left' || source.handedness === 'right' ? source.handedness : 'none';
    this.lastHanded[i] = handed;
    controller.updateWorldMatrix(true, false);
    this.rawOrigin.setFromMatrixPosition(controller.matrixWorld);
    this.rawDir.set(0, 0, -1).transformDirection(controller.matrixWorld).normalize();
    if (this.shoulderRay && this.renderer.xr.isPresenting) {
      const xrCam = this.renderer.xr.getCamera();
      xrCam.getWorldPosition(this.headPos);
      xrCam.getWorldQuaternion(this.headQuat);
      if (this.headPos.y > 0.2) {
        const side = handed === 'left' ? -0.14 : 0.14;
        this.shoulderAnchor.set(side, -0.15, 0).applyQuaternion(this.headQuat).add(this.headPos);
        this.tmp.subVectors(this.rawOrigin, this.shoulderAnchor);
        if (this.tmp.lengthSq() > 0.01) this.rawDir.copy(this.tmp).normalize();
      }
    }
    // Adaptive low-pass ray smoothing: damps Quest wrist jitter while snapping immediately on deliberate flicks.
    if (!this.smoothInit[i]) {
      this.smoothOrigin[i].copy(this.rawOrigin);
      this.smoothDir[i].copy(this.rawDir);
      this.smoothInit[i] = true;
    } else {
      const posDelta = this.smoothOrigin[i].distanceTo(this.rawOrigin);
      const angDelta = this.smoothDir[i].angleTo(this.rawDir);
      const alpha = posDelta > 0.035 || angDelta > 0.055 ? 1 : 0.28;
      this.smoothOrigin[i].lerp(this.rawOrigin, alpha);
      this.smoothDir[i].lerp(this.rawDir, alpha).normalize();
    }
    const origin = this.smoothOrigin[i];
    const dir = this.smoothDir[i];
    const usingHand = !!source.hand;
    const pad = source.gamepad;
    const dots = this.handDots[i];
    this.grips[i].visible = !usingHand;
    this.tipVisible[i] = false;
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
      if (index?.visible) {
        index.getWorldPosition(this.tipPos[i]);
        this.tipVisible[i] = true;
        tip = this.tipPos[i];
      }
      const thumb = joints?.['thumb-tip'];
      const wrist = joints?.['wrist'];
      if (wrist?.visible) {
        wrist.getWorldPosition(dots.wrist.position);
        dots.wrist.visible = true;
      } else dots.wrist.visible = false;
      if (thumb?.visible) {
        thumb.getWorldPosition(dots.thumb.position);
        dots.thumb.visible = true;
      } else dots.thumb.visible = false;
      if (tip) {
        dots.index.position.copy(tip);
        dots.index.visible = true;
      } else dots.index.visible = false;
      if (pinch && tip && thumb?.visible) {
        thumb.getWorldPosition(this.tmpB);
        this.grabPos.copy(tip).add(this.tmpB).multiplyScalar(0.5);
      } else if (fist && wrist?.visible) {
        wrist.getWorldPosition(this.grabPos);
      } else if (tip) {
        this.grabPos.copy(tip);
      }
    } else {
      dots.wrist.visible = false;
      dots.thumb.visible = false;
      dots.index.visible = false;
      this.grips[i].updateWorldMatrix(true, false);
      this.tmpB.setFromMatrixPosition(this.grips[i].matrixWorld);
      if (this.tmpB.lengthSq() > 1e-6) this.grabPos.copy(this.tmpB);
    }
    const trigger = !usingHand && !!pad?.buttons[0]?.pressed;
    const grip = !usingHand && !!pad?.buttons[1]?.pressed;
    const primary = !usingHand && !!pad?.buttons[4]?.pressed;
    const secondary = !usingHand && !!pad?.buttons[5]?.pressed;
    const stick = readStick(pad);
    const stickClick = !usingHand && !!pad?.buttons[3]?.pressed;
    const poke = usingHand && !fist && !pinch ? this.pokeContact(tip) : null;
    if (poke?.surface === 'wrist' && handed !== this.wrist) {
      this.hoverWrist = { u: poke.u, v: poke.v };
    }
    const uiRay = this.raycastUi(origin, dir, handed !== this.wrist);
    this.rays[i].scale.z = uiRay ? uiRay.distance : 2.2;
    if (uiRay) {
      this.hitDots[i].position.copy(uiRay.point);
      this.hitDots[i].visible = true;
      if (uiRay.surface === 'wrist' && !this.hoverWrist) this.hoverWrist = { u: uiRay.u, v: uiRay.v };
    } else {
      this.hitDots[i].visible = false;
    }
    const triggerEdge = edge(trigger, this.triggerWas, i);
    const gripEdge = edge(grip, this.gripWas, i);
    const primaryEdge = edge(primary, this.primaryWas, i);
    const secondaryEdge = edge(secondary, this.secondaryWas, i);
    const pinchEdge = edge(pinch, this.pinchWas, i);
    const fistEdge = edge(fist, this.fistWas, i);
    const pokeEdge = edge(!!poke, this.pokeWas, i);
    const stickClickEdge = edge(stickClick, this.stickClickWas, i);
    const nowMs = performance.now();
    let safePokeDown = pokeEdge.down;
    if (poke?.surface === 'wrist' && safePokeDown) {
      if (nowMs - this.lastWristPokeAt < 180) {
        safePokeDown = false;
      } else {
        this.lastWristPokeAt = nowMs;
        this.wristGuardUntil = nowMs + 140;
      }
    }
    const guardingTable = nowMs < this.wristGuardUntil && !uiRay && poke?.surface !== 'wrist';
    this.curr[i].copy(origin);
    this.forward.set(0, 0, -1).applyQuaternion(controller.quaternion);
    this.currYaw[i] = Math.atan2(this.forward.x, this.forward.z);
    this.euler.setFromQuaternion(controller.quaternion, 'YXZ');
    this.currPitch[i] = this.euler.x;
    return {
      index: i,
      hand: handed,
      usingHand,
      rayOrigin: [origin.x, origin.y, origin.z],
      rayDir: [dir.x, dir.y, dir.z],
      hoveringUi: !!uiRay || guardingTable,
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
      stickClick,
      stickClickDown: stickClickEdge.down,
      stickClickUp: stickClickEdge.up,
      pinch,
      pinchDown: pinchEdge.down,
      pinchUp: pinchEdge.up,
      fist,
      fistDown: fistEdge.down,
      fistUp: fistEdge.up,
      poke: !!poke,
      pokeDown: safePokeDown,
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

  private pokeContact(tip: THREE.Vector3 | null): { surface: 'wrist' | 'menu' | 'minimap' | 'scene'; u: number; v: number; target?: string } | null {
    if (!tip) return null;
    let best: { surface: 'wrist' | 'menu' | 'minimap' | 'scene'; u: number; v: number; depth: number; target?: string } | null = null;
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

  private raycastUi(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    allowWrist: boolean,
  ): { surface: 'wrist' | 'menu' | 'minimap' | 'scene'; distance: number; point: THREE.Vector3; u: number; v: number } | null {
    this.raycaster.ray.set(origin, dir);
    let best: { surface: 'wrist' | 'menu' | 'minimap' | 'scene'; distance: number; point: THREE.Vector3; u: number; v: number } | null = null;
    for (const entry of this.uiMeshes) {
      if (!entry.mesh.visible) continue;
      if (entry.id === 'wrist' && !allowWrist) continue;
      entry.mesh.updateWorldMatrix(true, false);
      const hit = this.raycaster.intersectObject(entry.mesh, false)[0];
      if (!hit?.uv || hit.distance > 2.2) continue;
      if (!best || hit.distance < best.distance) {
        best = { surface: entry.id, distance: hit.distance, point: hit.point.clone(), u: hit.uv.x, v: hit.uv.y };
      }
    }
    const buttons = this.sceneButtons.filter((button) => button.visible);
    if (buttons.length) {
      for (const button of buttons) button.updateWorldMatrix(true, true);
      const hit = this.raycaster.intersectObjects(buttons, true)[0];
      if (hit && hit.distance <= 2.2 && (!best || hit.distance < best.distance)) {
        best = { surface: 'scene', distance: hit.distance, point: hit.point.clone(), u: 0.5, v: 0.5 };
      }
    }
    return best;
  }

  private raycastMesh(mesh: THREE.Mesh, ray: THREE.Ray): { u: number; v: number } | null {
    if (!mesh.visible) return null;
    mesh.updateWorldMatrix(true, false);
    this.raycaster.ray.copy(ray);
    const hit = this.raycaster.intersectObject(mesh, false)[0];
    if (!hit?.uv) return null;
    return { u: hit.uv.x, v: hit.uv.y };
  }

  private placePanel(): void {
    const session = this.renderer.xr.getSession();
    let index = -1;
    let usingHand = false;
    session?.inputSources.forEach((source, i) => {
      if (source.handedness === this.wrist) {
        index = i;
        usingHand = !!source.hand;
      }
    });
    if (index < 0) index = this.wrist === 'left' ? 0 : 1;
    const wristJoint = usingHand ? this.jointMap(index)?.['wrist'] : undefined;
    if (wristJoint) wristJoint.updateWorldMatrix(true, false);
    const gripAnchor = this.grips[index];
    let hasGrip = false;
    if (!usingHand && gripAnchor) {
      gripAnchor.updateWorldMatrix(true, false);
      this.tmp.setFromMatrixPosition(gripAnchor.matrixWorld);
      hasGrip = this.tmp.lengthSq() > 1e-6;
    }
    const anchor =
      (wristJoint?.visible ? wristJoint : null) ??
      (hasGrip ? gripAnchor : null) ??
      this.controllers[index] ??
      this.controllers[0];
    if (!anchor) return;
    anchor.updateWorldMatrix(true, false);
    if (this.panel.parent !== anchor) anchor.add(this.panel);
    const sign = this.wrist === 'left' ? 1 : -1;
    this.panel.position.set(0.06 * sign, 0.055, usingHand ? 0.02 : 0.03);
    this.panel.rotation.set(-1.05, 0.42 * sign, 0.18 * sign);
    this.panel.updateWorldMatrix(true, true);
  }

  private tiltBy(delta: number): void {
    const pivot = this.table.getObjectByName('table-lean');
    if (!pivot) return;
    const prev = pivot.rotation.x;
    const next = THREE.MathUtils.clamp(prev + delta, -0.62, 0.16);
    pivot.rotation.x = next;
    for (const stop of LEAN_DETENTS) {
      if ((prev - stop) * (next - stop) <= 0 && Math.abs(next - prev) > 1e-4) {
        this.onDetent?.();
        break;
      }
    }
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
