import * as THREE from 'three';
import {
  defaultActionMap,
  emptyProbe,
  keyStartsDrill,
  resolveHandActions,
  type ActionMap,
  type ControlPoint,
  type HandProbe,
} from '../input/actions.ts';
import type { BuildingKind } from '../sim/defs.ts';
import { TRAINING_SECONDS } from './boosts.ts';
import type { HandSample, PropView } from './carry.ts';
import { ExampleDemo } from './demo.ts';
import { createScene, pickSceneId, type TrainingScene } from './scenes.ts';
import { disposeTree } from './props.ts';

export interface DrillSfx {
  grab(): void;
  place(): void;
  miss(): void;
  done(): void;
}

export interface HarnessOptions {
  enabled: boolean;
  /** Drill length in seconds. Production is always 60. */
  trainingSeconds: number;
  /** When set, the drill clock waits until the headset is on. */
  clockOnVr: boolean;
  instantBuild: boolean;
}

export interface TrainingView {
  buildingId: number;
  buildingKind: BuildingKind;
  sceneId: string;
  title: string;
  score: number;
  remaining: number;
  duration: number;
  instruction: string;
  anchor: 'desktop' | 'vr' | 'pending';
  effect: string;
  tier: string;
  phase: 'intro' | 'play' | 'results';
  started: boolean;
  showExample: boolean;
  exampleVisible: boolean;
  buttons: { id: string; label: string; x: number; y: number; z: number }[];
  props: PropView[];
}

interface Latch {
  xrButtons: boolean[];
  pinch: boolean;
  fist: boolean;
  poke: boolean;
  mouse: boolean[];
  pointing: ControlPoint;
}

const _forward = new THREE.Vector3();
const _head = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();

/**
 * First-person drill. The match decides whether the simulation keeps ticking.
 * Input is resolved through named actions (`scene.grab`, `scene.release`, `scene.poke`,
 * `scene.start`, `scene.toggleExample`). The minute starts only on scene.start.
 */
export class TrainingSession {
  /** Swap this map to remap scene actions, including scene.start and scene.toggleExample. */
  actions: ActionMap = defaultActionMap();
  phase: 'idle' | 'intro' | 'play' | 'results' = 'idle';
  onExit: () => void = () => {};
  onGrant: (buildingId: number, score: number, sceneId: string) => { effect: string; tier: string } = () => ({
    effect: '',
    tier: 'none',
  });

  private root: THREE.Group | null = null;
  private scene: TrainingScene | null = null;
  private buildingId = 0;
  private buildingKind: BuildingKind = 'foundry';
  private elapsed = 0;
  private duration = TRAINING_SECONDS;
  private resultsT = 0;
  private granted = false;
  private effect = '';
  private tier = 'none';
  private anchor: TrainingView['anchor'] = 'pending';
  private readonly latches = new Map<string, Latch>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly handsOut: HandSample[] = [];
  private pokeTargets: THREE.Object3D[] = [];
  private returnButton: THREE.Mesh | null = null;
  private startButton: THREE.Mesh | null = null;
  private toggleCanvas: HTMLCanvasElement | null = null;
  private toggleTex: THREE.CanvasTexture | null = null;
  private demo: ExampleDemo | null = null;
  private showExample = true;
  private panelCanvas: HTMLCanvasElement | null = null;
  private panelTex: THREE.CanvasTexture | null = null;
  private pointer = new THREE.Vector2();
  private mouse = [false, false, false];
  private listening = false;
  private held = 0;
  private baked: (id: string) => THREE.BufferGeometry | null = () => null;

  constructor(
    private readonly world: THREE.Scene,
    private readonly renderer: THREE.WebGLRenderer,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly canvas: HTMLCanvasElement,
    private readonly sfx: DrillSfx,
    private readonly harness: HarnessOptions,
  ) {}

  get active(): boolean {
    return this.phase !== 'idle';
  }

  setBaked(baked: (id: string) => THREE.BufferGeometry | null): void {
    this.baked = baked;
  }

  enter(buildingId: number, kind: BuildingKind, requested: string): void {
    this.exitQuiet();
    this.buildingId = buildingId;
    this.buildingKind = kind;
    this.duration = this.harness.enabled ? this.harness.trainingSeconds : TRAINING_SECONDS;
    this.elapsed = 0;
    this.resultsT = 0;
    this.granted = false;
    this.effect = '';
    this.tier = 'none';
    this.anchor = 'pending';
    this.held = 0;
    this.latches.clear();
    this.showExample = readShowExample();
    this.phase = 'intro';
    this.root = this.buildRoom();
    this.scene = createScene(pickSceneId(kind, requested), { baked: this.baked });
    this.root.add(this.scene.root);
    const anchors = this.scene.demoAnchors();
    this.demo = new ExampleDemo(this.scene.meta.propId, this.baked(this.scene.meta.propId));
    this.demo.setPath(anchors.from, anchors.to);
    this.demo.setVisible(this.showExample);
    this.root.add(this.demo.root);
    this.world.add(this.root);
    this.listen(true);
    this.paintToggle();
    this.place();
  }

  update(dt: number): void {
    if (!this.active || !this.scene || !this.root) return;
    this.place();
    const hands = this.sampleHands();
    this.handsOut.splice(0, this.handsOut.length, ...hands);
    if (hands.some((hand) => hand.startDown)) this.begin();
    if (hands.some((hand) => hand.toggleDown)) this.toggleExample();
    if (this.phase === 'intro') this.demo?.update(dt);
    if (this.phase === 'play') {
      const hold = this.harness.clockOnVr && this.anchor !== 'vr';
      if (!hold) this.elapsed += Math.min(0.05, Math.max(0, dt));
      const before = this.scene.score;
      const heldBefore = this.held;
      this.scene.update(dt, hands, this.elapsed, this.duration);
      const views = this.scene.snapshot();
      this.held = views.filter((view) => view.held).length;
      if (this.scene.score > before) this.sfx.place();
      else if (this.held < heldBefore) this.sfx.miss();
      else if (this.held > heldBefore) this.sfx.grab();
      if (this.elapsed >= this.duration) this.finish();
    } else if (this.phase === 'results') {
      this.resultsT += dt;
      for (const hand of hands) {
        if (hand.pokeDown) this.exit();
      }
      if (this.resultsT > 8) this.exit();
    }
    this.drawPanel();
    if (this.panelTex) this.panelTex.needsUpdate = true;
  }

  requestEnd(): void {
    if (this.phase === 'intro') this.exit();
    else if (this.phase === 'play') this.finish();
    else if (this.phase === 'results') this.exit();
  }

  requestReturn(): void {
    if (this.phase === 'results') this.exit();
  }

  /** Keyboard bindings from the action map. Enter starts the minute. */
  pressKey(code: string): void {
    if (this.phase === 'intro' && keyStartsDrill(this.actions, code)) this.begin();
    else if (this.phase === 'results' && code === 'Enter') this.exit();
  }

  /** Desktop buttons call the named action, so a remap that removes it does nothing. */
  invoke(action: string): void {
    if (!this.actions.bindings[action]) return;
    if (action === 'scene.start') this.begin();
    else if (action === 'scene.toggleExample') this.toggleExample();
  }

  begin(): void {
    if (this.phase !== 'intro') return;
    this.phase = 'play';
    this.demo?.setVisible(false);
    if (this.startButton) this.startButton.visible = false;
  }

  toggleExample(): void {
    this.showExample = !this.showExample;
    writeShowExample(this.showExample);
    this.paintToggle();
    if (this.phase === 'intro') this.demo?.setVisible(this.showExample);
  }

  view(): TrainingView | null {
    if (!this.scene || this.phase === 'idle') return null;
    return {
      buildingId: this.buildingId,
      buildingKind: this.buildingKind,
      sceneId: this.scene.id,
      title: this.scene.meta.title,
      score: this.scene.score,
      remaining: Math.max(0, this.duration - this.elapsed),
      duration: this.duration,
      instruction: this.phase === 'results' ? this.effect : this.scene.instruction,
      anchor: this.anchor,
      effect: this.effect,
      tier: this.tier,
      phase: this.phase,
      started: this.phase === 'play' || this.phase === 'results',
      showExample: this.showExample,
      exampleVisible: this.phase === 'intro' && this.showExample,
      buttons: this.buttonViews(),
      props: this.scene.snapshot(),
    };
  }

  hands(): { hand: string; x: number; y: number; z: number; grab: boolean }[] {
    return this.handsOut.map((hand) => ({
      hand: hand.hand,
      x: hand.position.x,
      y: hand.position.y,
      z: hand.position.z,
      grab: hand.grabHeld,
    }));
  }

  private finish(): void {
    if (this.phase !== 'play' || !this.scene) return;
    this.phase = 'results';
    if (!this.granted) {
      this.granted = true;
      const grant = this.onGrant(this.buildingId, this.scene.score, this.scene.id);
      this.effect = grant.effect;
      this.tier = grant.tier;
      this.sfx.done();
    }
    if (this.returnButton) this.returnButton.visible = true;
  }

  private exit(): void {
    const was = this.active;
    this.exitQuiet();
    if (was) this.onExit();
  }

  private exitQuiet(): void {
    this.listen(false);
    if (this.demo) {
      this.root?.remove(this.demo.root);
      this.demo.dispose();
      this.demo = null;
    }
    if (this.scene) {
      this.root?.remove(this.scene.root);
      this.scene.dispose();
      this.scene = null;
    }
    if (this.root) {
      this.root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          const map = (mat as THREE.MeshBasicMaterial).map;
          if (map && map !== this.panelTex) map.dispose();
        }
      });
      this.world.remove(this.root);
      disposeTree(this.root);
      this.root = null;
    }
    this.panelTex?.dispose();
    this.panelTex = null;
    this.toggleTex?.dispose();
    this.toggleTex = null;
    this.panelCanvas = null;
    this.returnButton = null;
    this.startButton = null;
    this.toggleCanvas = null;
    this.pokeTargets = [];
    this.handsOut.length = 0;
    this.phase = 'idle';
    this.anchor = 'pending';
  }

  private buildRoom(): THREE.Group {
    const root = new THREE.Group();
    root.name = 'training-room';
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(2.4, 32),
      new THREE.MeshStandardMaterial({ color: '#171b22', roughness: 0.95, metalness: 0 }),
    );
    floor.rotation.x = -Math.PI / 2;
    root.add(floor);
    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(1.35, 0.08, 0.62),
      new THREE.MeshStandardMaterial({ color: '#2a241c', roughness: 0.55, metalness: 0.25 }),
    );
    bench.position.set(0, 1.2, -0.56);
    root.add(bench);
    const lip = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 0.02, 0.02),
      new THREE.MeshStandardMaterial({ color: '#e39b3a', emissive: '#e39b3a', emissiveIntensity: 0.4, roughness: 0.3, metalness: 0.4 }),
    );
    lip.position.set(0, 1.25, -0.26);
    root.add(lip);
    for (let i = 0; i < 5; i++) {
      const brick = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.42, 0.06),
        new THREE.MeshStandardMaterial({
          color: i % 2 ? '#7ef0e4' : '#e39b3a',
          emissive: i % 2 ? '#1c4a46' : '#5a3a16',
          emissiveIntensity: 0.35,
          roughness: 0.22,
          metalness: 0.15,
          transparent: true,
          opacity: 0.55,
        }),
      );
      brick.position.set(-0.7 + i * 0.35, 1.45, -1.2);
      root.add(brick);
    }
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 256;
    this.panelCanvas = canvas;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.panelTex = tex;
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.86, 0.215),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true }),
    );
    panel.position.set(0, 1.55, -0.95);
    panel.name = 'drill-panel';
    root.add(panel);
    const label = document.createElement('canvas');
    label.width = 512;
    label.height = 96;
    const labelCtx = label.getContext('2d');
    if (labelCtx) {
      labelCtx.fillStyle = '#e39b3a';
      labelCtx.fillRect(0, 0, 512, 96);
      labelCtx.fillStyle = '#1a1208';
      labelCtx.font = '700 42px system-ui, sans-serif';
      labelCtx.textAlign = 'center';
      labelCtx.fillText('Return', 256, 62);
    }
    const labelTex = new THREE.CanvasTexture(label);
    labelTex.colorSpace = THREE.SRGBColorSpace;
    const button = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.09, 0.012),
      new THREE.MeshBasicMaterial({ map: labelTex }),
    );
    button.position.set(0, 1.28, -0.62);
    button.name = 'drill-return';
    button.userData.control = 'return';
    button.visible = false;
    root.add(button);
    this.returnButton = button;
    const startCanvas = document.createElement('canvas');
    startCanvas.width = 512;
    startCanvas.height = 160;
    const startCtx = startCanvas.getContext('2d');
    if (startCtx) {
      startCtx.fillStyle = '#e39b3a';
      startCtx.fillRect(0, 0, 512, 160);
      startCtx.fillStyle = '#1a1208';
      startCtx.font = '700 84px system-ui, sans-serif';
      startCtx.textAlign = 'center';
      startCtx.fillText('START', 256, 108);
    }
    const startTex = new THREE.CanvasTexture(startCanvas);
    startTex.colorSpace = THREE.SRGBColorSpace;
    const start = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.2, 0.02),
      new THREE.MeshBasicMaterial({ map: startTex }),
    );
    start.position.set(0, 1.18, -0.42);
    start.name = 'drill-start';
    start.userData.control = 'start';
    root.add(start);
    this.startButton = start;
    const toggleCanvas = document.createElement('canvas');
    toggleCanvas.width = 512;
    toggleCanvas.height = 128;
    this.toggleCanvas = toggleCanvas;
    const toggleTex = new THREE.CanvasTexture(toggleCanvas);
    toggleTex.colorSpace = THREE.SRGBColorSpace;
    this.toggleTex = toggleTex;
    const toggle = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.1, 0.016),
      new THREE.MeshBasicMaterial({ map: toggleTex }),
    );
    toggle.position.set(-0.46, 1.52, -0.72);
    toggle.name = 'drill-example';
    toggle.userData.control = 'toggle';
    root.add(toggle);
    this.pokeTargets = [button, start, toggle];
    this.paintToggle();
    const fill = new THREE.HemisphereLight('#ffe6c2', '#1a1e28', 0.85);
    root.add(fill);
    return root;
  }

  private place(): void {
    if (!this.root) return;
    if (this.renderer.xr.isPresenting) {
      if (this.anchor === 'vr') return;
      const cam = this.renderer.xr.getCamera();
      cam.getWorldPosition(_head);
      cam.getWorldQuaternion(_quat);
      if (_head.y < 0.2) return;
      _forward.set(0, 0, -1).applyQuaternion(_quat);
      _forward.y = 0;
      if (_forward.lengthSq() < 1e-6) _forward.set(0, 0, -1);
      _forward.normalize();
      this.root.position.set(_head.x, _head.y - 1.6, _head.z);
      this.root.up.set(0, 1, 0);
      this.root.lookAt(_head.x - _forward.x, _head.y - 1.6, _head.z - _forward.z);
      this.root.updateMatrixWorld(true);
      this.anchor = 'vr';
      return;
    }
    if (this.anchor === 'desktop') return;
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.root.updateMatrixWorld(true);
    this.camera.position.set(0, 1.6, 0.1);
    this.camera.lookAt(0, 1.42, -0.6);
    this.anchor = 'desktop';
  }

  private sampleHands(): HandSample[] {
    if (this.renderer.xr.isPresenting) return this.sampleXr();
    return this.sampleDesktop();
  }

  private sampleXr(): HandSample[] {
    const session = this.renderer.xr.getSession();
    if (!session) return [];
    const out: HandSample[] = [];
    for (let i = 0; i < session.inputSources.length; i++) {
      const source = session.inputSources[i];
      if (!source || source.targetRayMode === 'gaze') continue;
      const key = `${source.handedness ?? 'none'}-${i}`;
      const position = new THREE.Vector3();
      const ray = new THREE.Ray();
      let pinch = false;
      let fist = false;
      let poke = false;
      const xrButtons = source.hand || !source.gamepad ? [] : [...source.gamepad.buttons].map((button) => !!button.pressed);
      if (source.hand) {
        const joints = this.handJoints(i);
        const wrist = joints?.['wrist'];
        const indexTip = joints?.['index-finger-tip'];
        const thumb = joints?.['thumb-tip'];
        const tip = new THREE.Vector3();
        const thumbPos = new THREE.Vector3();
        if (wrist) wrist.getWorldPosition(position);
        if (indexTip && thumb) {
          indexTip.getWorldPosition(tip);
          thumb.getWorldPosition(thumbPos);
          pinch = tip.distanceTo(thumbPos) < 0.035;
          position.copy(tip).add(thumbPos).multiplyScalar(0.5);
          ray.origin.copy(tip);
          const mid = joints?.['index-finger-phalanx-proximal'] ?? joints?.['index-finger-phalanx-intermediate'];
          if (mid) {
            mid.getWorldPosition(_pos);
            ray.direction.copy(tip).sub(_pos).normalize();
          } else ray.direction.set(0, 0, -1);
          if (wrist) {
            wrist.getWorldPosition(_pos);
            poke = tip.distanceTo(_pos) > 0.08 && this.nearButton(tip);
          }
        } else if (indexTip) {
          indexTip.getWorldPosition(position);
          ray.origin.copy(position);
          ray.direction.set(0, 0, -1);
        }
        fist = this.fistClosed(joints);
        if (fist && wrist) wrist.getWorldPosition(position);
      } else {
        const grip = this.renderer.xr.getControllerGrip(i);
        const aim = this.renderer.xr.getController(i);
        grip.getWorldPosition(position);
        aim.getWorldPosition(ray.origin);
        ray.direction.set(0, 0, -1).transformDirection(aim.matrixWorld);
      }
      const pointing = poke ? this.controlNear(ray.origin) : this.aimedControl(ray);
      const probe = this.latch(key, { xrButtons, pinch, fist, poke, mouse: [], pointing });
      const actions = resolveHandActions(this.actions, probe);
      out.push({
        hand: source.handedness === 'left' || source.handedness === 'right' ? source.handedness : 'none',
        position,
        ray,
        grabDown: actions.grabDown,
        grabHeld: actions.grabHeld,
        releaseDown: actions.releaseDown,
        pokeDown: actions.pokeDown,
        startDown: actions.startDown,
        toggleDown: actions.toggleDown,
      });
    }
    return out;
  }

  private sampleDesktop(): HandSample[] {
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const ray = this.raycaster.ray.clone();
    const pointing = this.aimedControl(ray);
    const position = new THREE.Vector3();
    const planePoint = new THREE.Vector3(0, 1.36, -0.5);
    this.root?.localToWorld(planePoint);
    const normal = new THREE.Vector3(0, 1, 0);
    if (this.root) normal.transformDirection(this.root.matrixWorld);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, planePoint);
    if (!ray.intersectPlane(plane, position)) position.copy(planePoint);
    const probe = this.latch('desktop', {
      xrButtons: [],
      pinch: false,
      fist: false,
      poke: false,
      mouse: [...this.mouse],
      pointing,
    });
    const actions = resolveHandActions(this.actions, probe);
    return [
      {
        hand: 'right',
        position,
        ray,
        grabDown: actions.grabDown,
        grabHeld: actions.grabHeld,
        releaseDown: actions.releaseDown,
        pokeDown: actions.pokeDown,
        startDown: actions.startDown,
        toggleDown: actions.toggleDown,
      },
    ];
  }

  private latch(key: string, now: Latch): HandProbe {
    const prev = this.latches.get(key);
    this.latches.set(key, {
      xrButtons: [...now.xrButtons],
      pinch: now.pinch,
      fist: now.fist,
      poke: now.poke,
      mouse: [...now.mouse],
      pointing: now.pointing,
    });
    const probe = emptyProbe();
    probe.xrButtons = now.xrButtons;
    probe.prevXrButtons = prev?.xrButtons ?? [];
    probe.pinch = now.pinch;
    probe.prevPinch = prev?.pinch ?? false;
    probe.fist = now.fist;
    probe.prevFist = prev?.fist ?? false;
    probe.poke = now.poke;
    probe.prevPoke = prev?.poke ?? false;
    probe.mouse = now.mouse;
    probe.prevMouse = prev?.mouse ?? [];
    probe.pointing = now.pointing;
    probe.prevPointing = prev?.pointing ?? 'none';
    return probe;
  }

  private handJoints(index: number): Record<string, THREE.Object3D | undefined> | undefined {
    const hand = this.renderer.xr.getHand(index) as THREE.Group & { joints?: Record<string, THREE.Object3D | undefined> };
    return hand.joints;
  }

  private fistClosed(joints: Record<string, THREE.Object3D | undefined> | undefined): boolean {
    const wrist = joints?.['wrist'];
    if (!wrist) return false;
    wrist.getWorldPosition(_pos);
    let total = 0;
    let n = 0;
    for (const name of ['middle-finger-tip', 'ring-finger-tip', 'pinky-finger-tip']) {
      const tip = joints?.[name];
      if (!tip) return false;
      const at = new THREE.Vector3();
      tip.getWorldPosition(at);
      total += _pos.distanceTo(at);
      n++;
    }
    return n === 3 && total / 3 < 0.11;
  }

  private nearButton(point: THREE.Vector3): boolean {
    return this.controlNear(point) !== 'none';
  }

  private controlNear(point: THREE.Vector3): ControlPoint {
    let best: ControlPoint = 'none';
    let bestD = 0.08;
    for (const obj of this.pokeTargets) {
      if (!obj.visible) continue;
      obj.getWorldPosition(_pos);
      const dist = _pos.distanceTo(point);
      if (dist < bestD) {
        bestD = dist;
        best = controlId(obj);
      }
    }
    return best;
  }

  private aimedControl(ray: THREE.Ray): ControlPoint {
    const targets = this.pokeTargets.filter((obj) => obj.visible);
    if (!targets.length) return 'none';
    this.raycaster.ray.copy(ray);
    const hit = this.raycaster.intersectObjects(targets, false)[0];
    return hit ? controlId(hit.object) : 'none';
  }

  private buttonViews(): { id: string; label: string; x: number; y: number; z: number }[] {
    const views = [];
    for (const obj of this.pokeTargets) {
      if (!obj.visible) continue;
      obj.getWorldPosition(_pos);
      const id = controlId(obj);
      views.push({
        id,
        label: id === 'toggle' ? (this.showExample ? 'Skip example' : 'Show example') : id === 'start' ? 'Start' : 'Return',
        x: _pos.x,
        y: _pos.y,
        z: _pos.z,
      });
    }
    return views;
  }

  private paintToggle(): void {
    const canvas = this.toggleCanvas;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = this.showExample ? '#1d3330' : '#241c14';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#7ef0e4';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
    ctx.fillStyle = '#f4efe4';
    ctx.font = '700 42px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(this.showExample ? 'Skip example' : 'Show example', canvas.width / 2, 78);
    if (this.toggleTex) this.toggleTex.needsUpdate = true;
  }

  private drawPanel(): void {
    const canvas = this.panelCanvas;
    const view = this.view();
    if (!canvas || !view) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(16, 18, 24, 0.92)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#e39b3a';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
    ctx.fillStyle = '#f4efe4';
    ctx.font = '700 64px system-ui, sans-serif';
    const seconds = Math.ceil(view.remaining);
    ctx.fillText(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`, 36, 96);
    ctx.textAlign = 'right';
    ctx.fillText(String(view.score), canvas.width - 36, 96);
    ctx.textAlign = 'left';
    ctx.font = '36px system-ui, sans-serif';
    ctx.fillStyle = '#f0c27a';
    const line = this.phase === 'results' ? `${view.tier === 'none' ? 'Shift complete' : view.tier} · ${view.effect}` : view.instruction;
    ctx.fillText(line.slice(0, 64), 36, 180);
    if (this.phase === 'results') {
      ctx.font = '28px system-ui, sans-serif';
      ctx.fillStyle = '#d5d0c6';
      ctx.fillText('Poke the amber bar or press Enter', 36, 228);
    }
  }

  private readonly onDown = (ev: PointerEvent): void => {
    this.track(ev);
    if (ev.button >= 0 && ev.button < this.mouse.length) this.mouse[ev.button] = true;
  };

  private readonly onUp = (ev: PointerEvent): void => {
    this.track(ev);
    if (ev.button >= 0 && ev.button < this.mouse.length) this.mouse[ev.button] = false;
  };

  private readonly onMove = (ev: PointerEvent): void => {
    this.track(ev);
  };

  private listen(on: boolean): void {
    if (on === this.listening) return;
    this.listening = on;
    if (on) {
      this.canvas.addEventListener('pointerdown', this.onDown);
      window.addEventListener('pointerup', this.onUp);
      window.addEventListener('pointermove', this.onMove);
    } else {
      this.canvas.removeEventListener('pointerdown', this.onDown);
      window.removeEventListener('pointerup', this.onUp);
      window.removeEventListener('pointermove', this.onMove);
      this.mouse = [false, false, false];
    }
  }

  private track(ev: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  }
}

const EXAMPLE_KEY = 'glassreach.showExample';

function readShowExample(): boolean {
  try {
    return localStorage.getItem(EXAMPLE_KEY) !== '0';
  } catch {
    return true;
  }
}

function writeShowExample(on: boolean): void {
  try {
    localStorage.setItem(EXAMPLE_KEY, on ? '1' : '0');
  } catch {
    /* private mode */
  }
}

function controlId(obj: THREE.Object3D): ControlPoint {
  const id = obj.userData.control;
  if (id === 'start' || id === 'toggle' || id === 'return') return id;
  return 'none';
}
