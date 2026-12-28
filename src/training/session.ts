import * as THREE from 'three';
import { SCENE_GRAB, SCENE_RELEASE } from '../input/actions.ts';
import type { ActionFrame, ActionPulse, DeviceSnapshot } from '../input/router.ts';
import type { BuildingKind, MapId } from '../sim/defs.ts';
import type { DrillMode } from './catalog.ts';
import { magnitudeForScore, tierName, TRAINING_SECONDS } from './boosts.ts';
import type { HandSample, PropView } from './carry.ts';
import { ExampleDemo } from './demo.ts';
import { createScene, pickSceneId, type TrainingScene } from './scenes.ts';
import { buildFieldArena, createFieldScene } from './field-scene.ts';
import type { FieldAudioCue, FieldDrillId, FieldDrillTarget } from './field-catalog.ts';
import { buildWorkshopRoom, type WorkshopRoom } from './rooms.ts';
import { disposeTree } from './props.ts';

type ControlPoint = 'start' | 'toggle' | 'return' | 'exit' | 'none';

export interface DrillSfx {
  grab(mode?: DrillMode): void;
  place(combo?: number, mode?: DrillMode): void;
  ready?(mode?: DrillMode): void;
  miss(mode?: DrillMode): void;
  done(mode?: DrillMode): void;
  dive?(entering: boolean): void;
  ambience?(kind: BuildingKind | null): void;
  fieldAmbience?(drillId: FieldDrillId | null): void;
  fieldAction?(cue: FieldAudioCue, combo?: number): void;
  haptic?(reason: 'select' | 'command' | 'place' | 'alarm' | 'ready' | 'hit'): void;
}

export interface EnterOptions {
  freeplay?: boolean;
  skipIntro?: boolean;
  mapId?: MapId;
}

export interface HarnessOptions {
  enabled: boolean;
  /** Drill length in seconds. Production defaults to TRAINING_SECONDS (20s). */
  trainingSeconds: number;
  /** When set, the drill clock waits until the headset is on. */
  clockOnVr: boolean;
  instantBuild: boolean;
  /** Harness-only multiplier on the drill clock. Production stays at 1. */
  timeScale: number;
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
  isFieldDrill?: boolean;
  fieldTarget?: FieldDrillTarget | null;
  buttons: { id: string; label: string; x: number; y: number; z: number }[];
  props: PropView[];
}

const _forward = new THREE.Vector3();
const _head = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _benchPoint = new THREE.Vector3();
const _benchNormal = new THREE.Vector3();

/**
 * First-person drill. The match decides whether the simulation keeps ticking.
 * Input arrives via the central ActionRouter (`scene.grab`, `scene.release`,
 * `scene.poke`, `scene.start`, `scene.toggleExample`, `scene.exit`).
 */
export class TrainingSession {
  phase: 'idle' | 'intro' | 'play' | 'results' = 'idle';
  onExit: () => void = () => {};
  onButtonsChange: (buttons: THREE.Object3D[]) => void = () => {};
  onGrant: (buildingId: number, score: number, sceneId: string) => { effect: string; tier: string } = () => ({
    effect: '',
    tier: 'none',
  });
  onGrantField: (target: FieldDrillTarget, score: number) => { effect: string; tier: string } = () => ({
    effect: '',
    tier: 'none',
  });
  private activeFieldTarget: FieldDrillTarget | null = null;

  private root: THREE.Group | null = null;
  private workshop: WorkshopRoom | null = null;
  private roomTime = 0;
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
  private readonly heldIds = new Set<string>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly handsOut: HandSample[] = [];
  private pokeTargets: THREE.Object3D[] = [];
  private panelMesh: THREE.Mesh | null = null;
  private toggleButton: THREE.Mesh | null = null;
  private exitButton: THREE.Mesh | null = null;
  private returnButton: THREE.Mesh | null = null;
  private startButton: THREE.Mesh | null = null;
  private toggleCanvas: HTMLCanvasElement | null = null;
  private toggleTex: THREE.CanvasTexture | null = null;
  private demo: ExampleDemo | null = null;
  private showExample = true;
  private panelCanvas: HTMLCanvasElement | null = null;
  private panelTex: THREE.CanvasTexture | null = null;
  private panelSignature = '';
  private readonly ndc = new THREE.Vector2();
  private readonly ray = new THREE.Ray();
  private readonly benchPlane = new THREE.Plane();
  private held = 0;
  private freeplay = false;
  private prevBest = 0;
  private newBest = false;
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

  get isFreeplay(): boolean {
    return this.freeplay;
  }

  /** Leave a standalone sandbox drill quietly without triggering match-return hooks. */
  exitSandbox(): void {
    this.exitQuiet();
  }

  setBaked(baked: (id: string) => THREE.BufferGeometry | null): void {
    this.baked = baked;
  }

  enter(buildingId: number, kind: BuildingKind, requested: string, opts?: EnterOptions): void {
    this.exitQuiet();
    this.activeFieldTarget = null;
    this.buildingId = buildingId;
    this.buildingKind = kind;
    this.freeplay = !!opts?.freeplay;
    this.elapsed = 0;
    this.roomTime = 0;
    this.resultsT = 0;
    this.granted = false;
    this.effect = '';
    this.tier = 'none';
    this.anchor = 'pending';
    this.held = 0;
    this.heldIds.clear();
    this.panelSignature = '';
    this.showExample = readShowExample();
    this.phase = 'intro';
    this.root = this.buildRoom(kind, undefined, opts?.mapId ?? 'shattered-mesa');
    this.scene = createScene(pickSceneId(kind, requested), { baked: this.baked });
    this.duration = this.harness.enabled
      ? this.harness.trainingSeconds
      : Math.min(TRAINING_SECONDS, this.scene.meta.duration);
    this.prevBest = readDrillBest(this.scene.id);
    this.newBest = false;
    this.root.add(this.scene.root);
    const anchors = this.scene.demoAnchors();
    const parts = this.scene.meta.parts?.map((p) => ({ prop: p.prop, baked: this.baked(p.prop) }));
    this.demo = new ExampleDemo(
      this.scene.meta.propId,
      this.baked(this.scene.meta.propId),
      this.scene.meta.mode,
      this.scene.meta.extraPropId,
      this.scene.meta.extraPropId ? this.baked(this.scene.meta.extraPropId) : null,
      parts,
    );
    this.demo.setAnchors(anchors);
    this.demo.setVisible(this.showExample);
    this.root.add(this.demo.root);
    this.world.add(this.root);
    this.onButtonsChange(this.pokeTargets);
    this.paintToggle();
    this.place();
    this.sfx.dive?.(true);
    this.sfx.ambience?.(kind);
    if (opts?.skipIntro) this.begin();
  }

  enterField(target: FieldDrillTarget, mapId: MapId, opts?: EnterOptions): void {
    this.exitQuiet();
    this.activeFieldTarget = target;
    this.buildingId = 0;
    this.buildingKind = 'foundry';
    this.freeplay = !!opts?.freeplay;
    this.elapsed = 0;
    this.roomTime = 0;
    this.resultsT = 0;
    this.granted = false;
    this.effect = '';
    this.tier = 'none';
    this.anchor = 'pending';
    this.held = 0;
    this.heldIds.clear();
    this.panelSignature = '';
    this.showExample = readShowExample();
    this.phase = 'intro';
    const arena = buildFieldArena(mapId, target.drillId);
    this.root = this.buildRoom('foundry', arena);
    const fieldScene = createFieldScene(target.drillId, mapId);
    this.scene = fieldScene;
    this.duration = this.harness.enabled ? Math.min(this.harness.trainingSeconds, fieldScene.meta.duration) : fieldScene.meta.duration;
    this.prevBest = readDrillBest(this.scene.id);
    this.newBest = false;
    this.root.add(this.scene.root);
    const demoProp =
      target.drillId === 'field-cut-bloom'
        ? 'field-cutter'
        : target.drillId === 'field-plant-charges'
          ? 'field-charge'
          : target.drillId === 'field-dig-cache'
            ? 'field-scoop'
            : target.drillId === 'field-tap-vent'
              ? 'field-collar'
              : target.drillId === 'field-seismic-stakes'
                ? 'field-mallet'
                : target.drillId === 'field-pop-rivets'
                  ? 'field-torch'
                  : target.drillId === 'field-weld-tether'
                    ? 'field-welder'
                  : target.drillId === 'field-splice-warden'
                    ? 'field-lead'
                    : target.drillId === 'field-cipher-relic'
                      ? 'field-cipher-dial'
                      : target.drillId === 'field-cipher-timing'
                        ? 'field-cipher-timing'
                        : target.drillId === 'field-tune-dish'
                          ? 'field-dish-aim'
                          : 'lance-shaft';
    this.demo = new ExampleDemo(demoProp, this.baked(demoProp), fieldScene.meta.mode);
    this.demo.setAnchors(this.scene.demoAnchors());
    this.demo.setVisible(this.showExample);
    this.root.add(this.demo.root);
    this.world.add(this.root);
    this.onButtonsChange(this.pokeTargets);
    this.paintToggle();
    this.place();
    this.sfx.dive?.(true);
    this.sfx.fieldAmbience?.(target.drillId);
    if (opts?.skipIntro) this.begin();
  }

  update(dt: number, frame: ActionFrame, snapshot: DeviceSnapshot): void {
    if (!this.active || !this.scene || !this.root) return;
    this.place();
    this.roomTime += Math.min(0.05, Math.max(0, dt));
    this.workshop?.update(this.roomTime);
    const hands = this.sampleHands(frame, snapshot);
    this.handsOut.splice(0, this.handsOut.length, ...hands);
    if (this.phase === 'intro') this.demo?.update(dt);
    if (this.phase === 'play') {
      const hold = this.harness.clockOnVr && this.anchor !== 'vr';
      if (!hold) {
        const step = Math.min(0.05, Math.max(0, dt));
        const scale = this.harness.enabled ? this.harness.timeScale : 1;
        this.elapsed += step * scale;
      }
      const before = this.scene.score;
      const heldBefore = this.held;
      this.scene.update(dt, hands, this.elapsed, this.duration);
      const events = this.scene.drainEvents();
      const views = this.scene.snapshot();
      this.held = views.filter((view) => view.held).length;
      let handledEvent = false;
      const mode = this.scene.meta.mode;
      for (const ev of events) {
        handledEvent = true;
        if (ev.kind === 'score') {
          const combo = Math.max(1, Math.round(this.scene.score / 10));
          if (ev.fieldCue && this.sfx.fieldAction) {
            this.sfx.fieldAction(ev.fieldCue, combo);
            const feel =
              ev.fieldCue === 'detonate' || ev.fieldCue === 'stake'
                ? 'hit'
                : ev.fieldCue === 'cipher' || ev.fieldCue === 'dish' || ev.fieldCue === 'splice'
                  ? 'ready'
                  : 'place';
            this.sfx.haptic?.(ev.streak ? 'command' : feel);
          } else {
            this.sfx.place(combo, mode);
            this.sfx.haptic?.(ev.streak ? 'command' : ev.mode === 'strike' ? 'hit' : 'place');
          }
        } else if (ev.kind === 'quenchReady') {
          if (this.sfx.ready) this.sfx.ready(mode);
          else this.sfx.grab(mode);
          this.sfx.haptic?.('ready');
        } else if (ev.kind === 'miss') {
          this.sfx.miss(mode);
          this.sfx.haptic?.('alarm');
        }
      }
      if (!handledEvent) {
        if (this.scene.score > before) {
          this.sfx.place(Math.max(1, Math.round(this.scene.score / 10)), mode);
          this.sfx.haptic?.('place');
        } else if (this.held < heldBefore) {
          this.sfx.miss(mode);
          this.sfx.haptic?.('hit');
        } else if (this.held > heldBefore) {
          this.sfx.grab(mode);
          this.sfx.haptic?.('select');
        }
      }
      if (this.scene.score > this.prevBest) this.newBest = true;
      if (!this.freeplay && this.elapsed >= this.duration) this.finish();
    } else if (this.phase === 'results') {
      this.resultsT += dt;
      if (this.resultsT > 8) this.exit();
    }
    this.drawPanel();
  }

  requestEnd(): void {
    if (this.phase === 'intro') this.exit();
    else if (this.phase === 'play') this.finish();
    else if (this.phase === 'results') this.exit();
  }

  requestReturn(): void {
    if (this.phase === 'results') this.exit();
  }

  /** Harness helper: fast-forward remaining drill countdown after scoring is proven. */
  advanceClock(seconds: number): void {
    if (!this.harness.enabled || !this.active || this.phase !== 'play') return;
    this.elapsed += Math.max(0, seconds);
    if (!this.freeplay && this.elapsed >= this.duration) this.finish();
  }

  /** Start on scene.start while introducing, or dismiss the results card when finished. */
  confirm(): void {
    if (this.phase === 'intro') this.begin();
    else if (this.phase === 'results') this.exit();
  }

  /** Dispatch a routed scene.poke against visible 3D controls (ray, fingertip, or click) or interactive field targets. */
  poke(pulse: ActionPulse): void {
    if (!this.active || !this.root) return;
    const control = this.resolveControl(pulse);
    if (control === 'start') {
      this.begin();
      return;
    }
    if (control === 'toggle') {
      this.toggleExample();
      return;
    }
    if (control === 'return') {
      this.requestReturn();
      return;
    }
    if (control === 'exit') {
      this.requestEnd();
      return;
    }
    if (this.phase !== 'play' || !this.scene?.poke || !pulse.pointer) return;
    const ptr = pulse.pointer;
    if (ptr.rayOrigin && ptr.rayDir) {
      _rayOrigin.set(ptr.rayOrigin[0], ptr.rayOrigin[1], ptr.rayOrigin[2]);
      _rayDir.set(ptr.rayDir[0], ptr.rayDir[1], ptr.rayDir[2]);
      this.raycaster.ray.set(_rayOrigin, _rayDir);
    } else {
      this.camera.updateMatrixWorld();
      this.ndc.set(ptr.ndcX, ptr.ndcY);
      this.raycaster.setFromCamera(this.ndc, this.camera);
    }
    this.updateBenchPlane();
    const hitPoint = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.benchPlane, hitPoint)) hitPoint.copy(_benchPoint);
    this.root.worldToLocal(hitPoint);
    hitPoint.x = THREE.MathUtils.clamp(hitPoint.x, -0.85, 0.85);
    hitPoint.y = THREE.MathUtils.clamp(hitPoint.y, 1.12, 1.78);
    hitPoint.z = THREE.MathUtils.clamp(hitPoint.z, -0.8, -0.28);
    this.root.localToWorld(hitPoint);
    this.scene.poke(hitPoint);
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
      isFieldDrill: this.activeFieldTarget !== null,
      fieldTarget: this.activeFieldTarget,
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
      if (this.scene.score > this.prevBest) {
        this.newBest = true;
        this.prevBest = this.scene.score;
        writeDrillBest(this.scene.id, this.scene.score);
      }
      const grant = this.activeFieldTarget
        ? this.onGrantField(this.activeFieldTarget, this.scene.score)
        : this.onGrant(this.buildingId, this.scene.score, this.scene.id);
      this.effect = grant.effect;
      this.tier = grant.tier;
      this.sfx.done(this.scene.meta.mode);
      this.sfx.haptic?.('ready');
    }
    if (this.returnButton) this.returnButton.visible = true;
  }

  private exit(): void {
    const was = this.active;
    this.exitQuiet();
    if (was) {
      this.sfx.dive?.(false);
      this.onExit();
    }
  }

  private exitQuiet(): void {
    this.sfx.ambience?.(null);
    this.sfx.fieldAmbience?.(null);
    this.heldIds.clear();
    this.panelSignature = '';
    this.onButtonsChange([]);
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
    if (this.workshop) {
      this.root?.remove(this.workshop.group);
      this.workshop.dispose();
      this.workshop = null;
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
    this.panelMesh = null;
    this.toggleButton = null;
    this.exitButton = null;
    this.returnButton = null;
    this.startButton = null;
    this.toggleCanvas = null;
    this.pokeTargets = [];
    this.handsOut.length = 0;
    this.phase = 'idle';
    this.anchor = 'pending';
  }

  private buildRoom(kind: BuildingKind, customRoom?: WorkshopRoom, mapId: MapId = 'shattered-mesa'): THREE.Group {
    const root = new THREE.Group();
    root.name = customRoom ? 'field-drill-room' : 'training-room';
    const workshop = customRoom ?? buildWorkshopRoom(kind, mapId);
    this.workshop = workshop;
    root.add(workshop.group);

    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 256;
    this.panelCanvas = canvas;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.panelTex = tex;
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.96, 0.24),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true }),
    );
    panel.position.set(0, 1.94, -1.12);
    panel.name = 'drill-panel';
    panel.visible = false;
    root.add(panel);
    this.panelMesh = panel;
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
    button.position.set(0, 1.74, -0.96);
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
      new THREE.BoxGeometry(0.38, 0.12, 0.02),
      new THREE.MeshBasicMaterial({ map: startTex }),
    );
    start.position.set(0, 1.13, -0.28);
    start.rotation.x = -0.35;
    start.name = 'drill-start';
    start.userData.control = 'start';
    start.visible = false;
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
      new THREE.BoxGeometry(0.34, 0.085, 0.016),
      new THREE.MeshBasicMaterial({ map: toggleTex }),
    );
    toggle.position.set(-0.62, 1.76, -0.96);
    toggle.name = 'drill-example';
    toggle.userData.control = 'toggle';
    toggle.visible = false;
    root.add(toggle);
    this.toggleButton = toggle;
    const exitCanvas = document.createElement('canvas');
    exitCanvas.width = 512;
    exitCanvas.height = 128;
    const exitCtx = exitCanvas.getContext('2d');
    if (exitCtx) {
      exitCtx.fillStyle = '#1c1612';
      exitCtx.fillRect(0, 0, 512, 128);
      exitCtx.strokeStyle = '#e39b3a';
      exitCtx.lineWidth = 10;
      exitCtx.strokeRect(8, 8, 496, 112);
      exitCtx.fillStyle = '#f4efe4';
      exitCtx.font = '700 64px system-ui, sans-serif';
      exitCtx.textAlign = 'center';
      exitCtx.fillText('EXIT', 256, 84);
    }
    const exitTex = new THREE.CanvasTexture(exitCanvas);
    exitTex.colorSpace = THREE.SRGBColorSpace;
    const exit = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.11, 0.02),
      new THREE.MeshBasicMaterial({ map: exitTex }),
    );
    exit.position.set(0.58, 1.76, -0.96);
    exit.name = 'drill-exit';
    exit.userData.control = 'exit';
    exit.visible = false;
    root.add(exit);
    this.exitButton = exit;
    this.pokeTargets = [button, start, toggle, exit];
    this.paintToggle();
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
      if (this.panelMesh) this.panelMesh.visible = true;
      if (this.toggleButton) this.toggleButton.visible = true;
      if (this.exitButton) this.exitButton.visible = true;
      if (this.startButton && this.phase === 'intro') this.startButton.visible = true;
      return;
    }
    if (this.anchor !== 'desktop') {
      this.root.position.set(0, 0, 0);
      this.root.rotation.set(0, 0, 0);
      this.root.updateMatrixWorld(true);
      // Hide duplicate 3D signage on desktop (crisp DOM HUD handles desktop cleanly)
      if (this.panelMesh) this.panelMesh.visible = false;
      if (this.toggleButton) this.toggleButton.visible = false;
      if (this.exitButton) this.exitButton.visible = false;
      if (this.startButton) this.startButton.visible = false;
      this.anchor = 'desktop';
    }
    this.camera.position.set(0, 1.62, 0.28);
    this.camera.lookAt(0, 1.40, -0.58);
    this.camera.updateMatrixWorld();
  }

  private sampleHands(frame: ActionFrame, snapshot: DeviceSnapshot): HandSample[] {
    if (snapshot.presenting) return this.sampleXr(frame, snapshot);
    return this.sampleDesktop(frame, snapshot);
  }

  private sampleXr(frame: ActionFrame, snapshot: DeviceSnapshot): HandSample[] {
    this.heldIds.delete('desktop');
    const activeIds = new Set<string>();
    const out: HandSample[] = [];
    for (const sample of snapshot.xr) {
      const id = `xr:${sample.index}`;
      activeIds.add(id);
      const grabHeld = frame.holding.some((pulse) => pulse.action === SCENE_GRAB && pulse.index === sample.index);
      const releaseDown = frame.pulses.some((pulse) => pulse.action === SCENE_RELEASE && pulse.index === sample.index);
      const grabDown = grabHeld && !this.heldIds.has(id);
      if (grabHeld) this.heldIds.add(id);
      else this.heldIds.delete(id);
      out.push({
        id,
        hand: sample.hand,
        position: new THREE.Vector3(sample.position[0], sample.position[1], sample.position[2]),
        grabDown,
        grabHeld,
        releaseDown,
      });
    }
    for (const prev of [...this.heldIds]) {
      if (prev.startsWith('xr:') && !activeIds.has(prev)) this.heldIds.delete(prev);
    }
    return out;
  }

  private sampleDesktop(frame: ActionFrame, snapshot: DeviceSnapshot): HandSample[] {
    for (const prev of [...this.heldIds]) {
      if (prev.startsWith('xr:')) this.heldIds.delete(prev);
    }
    const id = 'desktop';
    const grabPulse = frame.holding.find((pulse) => pulse.action === SCENE_GRAB && pulse.index === undefined);
    const releasePulse = frame.pulses.find((pulse) => pulse.action === SCENE_RELEASE && pulse.index === undefined);
    const grabHeld = !!grabPulse;
    const releaseDown = !!releasePulse;
    const grabDown = grabHeld && !this.heldIds.has(id);
    if (grabHeld) this.heldIds.add(id);
    else this.heldIds.delete(id);
    const ptr = releasePulse?.pointer ?? grabPulse?.pointer;
    let ndcX = ptr?.ndcX ?? snapshot.mouse.ndcX;
    let ndcY = ptr?.ndcY ?? snapshot.mouse.ndcY;
    if (grabDown && ptr?.startScreenX !== undefined && ptr.startScreenY !== undefined) {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        ndcX = ((ptr.startScreenX - rect.left) / rect.width) * 2 - 1;
        ndcY = -((ptr.startScreenY - rect.top) / rect.height) * 2 + 1;
      }
    }
    this.camera.updateMatrixWorld();
    this.ndc.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    this.updateBenchPlane();
    const position = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.benchPlane, position)) position.copy(_benchPoint);
    if (this.root) {
      this.root.worldToLocal(position);
      position.x = THREE.MathUtils.clamp(position.x, -0.85, 0.85);
      position.y = THREE.MathUtils.clamp(position.y, 1.12, 1.78);
      position.z = THREE.MathUtils.clamp(position.z, -0.8, -0.28);
      this.root.localToWorld(position);
    }
    return [{ id, hand: 'right', position, grabDown, grabHeld, releaseDown }];
  }

  private updateBenchPlane(): void {
    const planeMode = this.scene?.meta.dragPlane ?? 'bench';
    if (planeMode === 'vertical') {
      _benchPoint.set(0, 1.38, -0.46);
      _benchNormal.set(0, 0, 1);
    } else if (planeMode === 'tilted') {
      _benchPoint.set(0, 1.34, -0.50);
      _benchNormal.set(0, 0.65, 0.76).normalize();
    } else {
      _benchPoint.set(0, 1.28, -0.50);
      _benchNormal.set(0, 1, 0);
    }
    this.root?.localToWorld(_benchPoint);
    if (this.root) _benchNormal.transformDirection(this.root.matrixWorld);
    _benchNormal.normalize();
    this.benchPlane.setFromNormalAndCoplanarPoint(_benchNormal, _benchPoint);
  }

  private resolveControl(pulse: ActionPulse): ControlPoint {
    const pointer = pulse.pointer;
    if (!pointer) return 'none';
    if (pointer.surface === 'scene') {
      return pointer.target === 'start' || pointer.target === 'toggle' || pointer.target === 'return' || pointer.target === 'exit'
        ? pointer.target
        : 'none';
    }
    if (pointer.rayOrigin && pointer.rayDir) {
      _rayOrigin.set(pointer.rayOrigin[0], pointer.rayOrigin[1], pointer.rayOrigin[2]);
      _rayDir.set(pointer.rayDir[0], pointer.rayDir[1], pointer.rayDir[2]);
      this.ray.set(_rayOrigin, _rayDir);
      return this.aimedControl(this.ray);
    }
    this.ndc.set(pointer.ndcX, pointer.ndcY);
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.ndc, this.camera);
    return this.aimedControl(this.raycaster.ray);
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
        label: id === 'toggle' ? (this.showExample ? 'Skip example' : 'Show example') : id === 'start' ? 'Start' : id === 'exit' ? 'Exit' : 'Return',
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
    const seconds = Math.ceil(view.remaining);
    const timerText = this.freeplay ? '∞' : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    const line = this.phase === 'results' ? `${view.tier === 'none' ? 'Shift complete' : view.tier} · ${view.effect}` : view.instruction;
    const signature = `${this.phase}|${timerText}|${view.score}|${line}`;
    if (signature === this.panelSignature) return;
    this.panelSignature = signature;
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
    ctx.fillText(timerText, 36, 86);
    ctx.textAlign = 'right';
    ctx.fillText(String(view.score), canvas.width - 36, 86);
    ctx.textAlign = 'left';

    // Live 3D boost-tier progress bar (Glint 20 -> Glow 40 -> Flare 70 -> Beacon 100)
    const barX = 36;
    const barY = 104;
    const barW = canvas.width - 72;
    const barH = 22;
    const fillFrac = Math.min(1, view.score / 100);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(barX, barY, barW, barH);
    const tierColor =
      view.score >= 100 ? '#7dff9b' : view.score >= 70 ? '#ffe066' : view.score >= 40 ? '#7ef0e4' : '#e39b3a';
    ctx.fillStyle = tierColor;
    ctx.fillRect(barX, barY, Math.round(barW * fillFrac), barH);
    ctx.strokeStyle = 'rgba(244, 239, 228, 0.45)';
    ctx.lineWidth = 2;
    for (const mark of [0.2, 0.4, 0.7]) {
      const mx = barX + Math.round(barW * mark);
      ctx.beginPath();
      ctx.moveTo(mx, barY);
      ctx.lineTo(mx, barY + barH);
      ctx.stroke();
    }
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.fillStyle = '#9aa3ad';
    const modeTag = this.scene ? `${this.scene.meta.mode.toUpperCase()} · ${Math.round(this.duration)}s` : '';
    ctx.fillText(modeTag, 36, 150);
    ctx.textAlign = 'center';
    const bestScore = Math.max(this.prevBest, view.score);
    ctx.fillStyle = this.newBest && view.score > 0 ? '#7dff9b' : '#b7c2cd';
    ctx.fillText(
      this.newBest && view.score > 0 ? `NEW BEST: ${bestScore}` : bestScore > 0 ? `Best: ${bestScore}` : 'First run',
      canvas.width / 2,
      150,
    );
    ctx.fillStyle = tierColor;
    ctx.textAlign = 'right';
    const liveTier = this.phase === 'results' ? view.tier : tierName(magnitudeForScore(view.score));
    const nextGoal =
      view.score >= 100
        ? 'BEACON +26% MAX'
        : view.score >= 70
          ? 'FLARE +20% · Next: 100'
          : view.score >= 40
            ? 'GLOW +14% · Next: 70'
            : view.score >= 20
              ? 'GLINT +8% · Next: 40'
              : 'Next: Glint (20)';
    ctx.fillText(this.phase === 'results' ? (liveTier === 'none' ? 'LIGHT SHIFT' : liveTier.toUpperCase()) : nextGoal, canvas.width - 36, 150);
    ctx.textAlign = 'left';

    ctx.font = '32px system-ui, sans-serif';
    ctx.fillStyle = '#f0c27a';
    ctx.fillText(line.slice(0, 62), 36, 196);
    if (this.phase === 'results') {
      ctx.font = '26px system-ui, sans-serif';
      ctx.fillStyle = '#d5d0c6';
      ctx.fillText('Poke Return or Exit, or press Enter', 36, 234);
    }
    if (this.panelTex) this.panelTex.needsUpdate = true;
  }
}

const EXAMPLE_KEY = 'glassreach.showExample';
const BEST_KEY_PREFIX = 'glassreach.drillBest.';

function readDrillBest(sceneId: string): number {
  try {
    const raw = localStorage.getItem(`${BEST_KEY_PREFIX}${sceneId}`);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeDrillBest(sceneId: string, score: number): void {
  try {
    localStorage.setItem(`${BEST_KEY_PREFIX}${sceneId}`, String(Math.max(0, Math.round(score))));
  } catch {
    /* private mode */
  }
}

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
  if (id === 'start' || id === 'toggle' || id === 'return' || id === 'exit') return id;
  return 'none';
}
