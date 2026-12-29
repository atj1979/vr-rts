import * as THREE from 'three';
import { listActions, type ContextId } from '../input/actions.ts';
import {
  activeProfile,
  addBinding,
  createCustomProfile,
  deleteProfile,
  exportControlsJson,
  findConflicts,
  getControls,
  importControlsJson,
  inputLabel,
  primaryHint,
  replaceBinding,
  resetProfile,
  setActiveProfile,
  type ControlProfile,
  type ControlsStore,
  type InputSource,
} from '../input/profiles.ts';
import { surfacePoint, type SurfacePoint } from '../input/xr.ts';
import { GUILD_LIVERIES, LIVERY_IDS } from '../sim/defs.ts';
import { SOUNDTRACK_TRACKS, TRACK_IDS, trackById, type MusicSelection } from '../audio/soundtrack.ts';
import { defaultSettings, HOVER_TIP_SIZES, type GameSettings, type HoverTipSize } from './settings.ts';

export type ControlsScreen = 'pause' | 'tech' | 'settings' | 'audio' | 'vrcam' | 'controls' | 'remap';

export interface MenuWidget {
  id: string;
  label: string;
  sub?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  primary?: boolean;
}

const WIDTH = 768;
const HEIGHT = 560;
const REMAP_PAGE_SIZE = 4;

const CAM_SPEEDS: { value: number; label: string }[] = [
  { value: 0.65, label: 'Slow' },
  { value: 1, label: 'Normal' },
  { value: 1.45, label: 'Fast' },
];

/**
 * In-match Pause Deck + Settings Hub + Level 3 Controls + Level 4 Remap Keys (4 rows/page).
 * Shares one command-slate model between desktop/phone DOM and the VR world-space panel.
 */
export class ControlsMenu {
  readonly mesh: THREE.Mesh;
  open = false;
  screen: ControlsScreen = 'pause';
  editContext: ContextId = 'battlefield';
  page = 0;
  capturing = false;
  armed = false;
  captureAction: string | null = null;
  conflict: { action: string; input: InputSource; others: string[] } | null = null;
  message = '';
  presenting = false;
  onChange: () => void = () => {};
  onRestart: () => void = () => {};
  onNextMap: () => void = () => {};
  onMainMenu: () => void = () => {};
  onToggleMute: () => boolean = () => false;
  onOpenDev: () => void = () => {};
  onCloseToFront: () => void = () => {};
  getSettings: () => GameSettings = () => defaultSettings();
  onSettingsChange: (next: GameSettings) => void = () => {};
  inMatch = false;
  muted = false;

  private readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly raycaster = new THREE.Raycaster();
  private widgets: MenuWidget[] = [];
  private signature = '';

  constructor(scene: THREE.Scene, parent: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Controls menu canvas is unavailable');
    this.ctx = ctx;
    const tex = new THREE.CanvasTexture(this.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, 0.56),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide }),
    );
    this.mesh.name = 'controls-menu';
    this.mesh.position.set(0, 1.38, -0.62);
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.root = document.createElement('div');
    this.root.id = 'controls-menu';
    this.root.className = 'controls-menu hidden';
    this.root.dataset.testid = 'controls-menu';
    parent.appendChild(this.root);

    this.root.addEventListener('click', (ev) => {
      const target = (ev.target as HTMLElement).closest('[data-menu]');
      if (!target) return;
      ev.preventDefault();
      (target as HTMLButtonElement).blur?.();
      this.activate(target.getAttribute('data-menu') ?? '');
    });
    this.root.addEventListener('input', (ev) => {
      const input = ev.target;
      if (!(input instanceof HTMLInputElement)) return;
      if (input.dataset.menuInput === 'volume') {
        const pct = Math.max(0, Math.min(100, Math.round(Number(input.value))));
        const readout = this.root.querySelector<HTMLElement>('[data-testid="volume-readout"]');
        if (readout) readout.textContent = this.muted ? 'Off' : `${pct}%`;
        this.patchSettings({ sfxVolume: pct / 100 }, true);
      } else if (input.dataset.menuInput === 'ring-smoothness') {
        const val = Math.max(1, Math.min(10, Math.round(Number(input.value))));
        const readout = this.root.querySelector<HTMLElement>('[data-testid="ring-smoothness-readout"]');
        if (readout) readout.textContent = `${val}×`;
        this.patchSettings({ ringSmoothness: val }, true);
      }
    });
    this.root.addEventListener('change', (ev) => {
      const input = ev.target;
      if (!(input instanceof HTMLInputElement)) return;
      if (input.type === 'file' && input.files?.[0]) {
        const file = input.files[0];
        void file.text().then((text) => {
          const result = importControlsJson(text);
          this.message = result.ok ? 'Imported control profiles.' : (result.reason ?? 'Import failed.');
          this.signature = '';
          this.onChange();
          input.value = '';
        });
        return;
      }
      const key = input.dataset.menuToggle;
      if (key === 'mute') this.patchSettings({ muted: input.checked });
      else if (key === 'haptics') this.patchSettings({ haptics: input.checked });
      else if (key === 'pause-train') this.patchSettings({ pauseTraining: input.checked });
      else if (key === 'shoulder-ray') this.patchSettings({ shoulderRay: input.checked });
      else if (key === 'drafting-tilt') this.patchSettings({ draftingTilt: input.checked });
      else if (key === 'show-fps') this.patchSettings({ showFps: input.checked });
      else if (key === 'swap-mouse') this.patchSettings({ swapMouseButtons: input.checked });
    });
  }

  get texture(): THREE.CanvasTexture {
    return (this.mesh.material as THREE.MeshBasicMaterial).map as THREE.CanvasTexture;
  }

  setPresenting(presenting: boolean): void {
    this.presenting = presenting;
    this.root.classList.toggle('vr-hidden', presenting);
    this.mesh.visible = presenting && this.open;
    this.signature = '';
  }

  toggle(): void {
    if (this.open) this.close();
    else this.show();
  }

  show(initialScreen?: ControlsScreen): void {
    this.open = true;
    this.screen = initialScreen ?? (this.inMatch ? 'pause' : 'controls');
    this.page = 0;
    this.message = '';
    this.capturing = false;
    this.conflict = null;
    this.root.classList.remove('hidden');
    this.signature = '';
    this.draw();
  }

  close(): void {
    this.open = false;
    this.capturing = false;
    this.armed = false;
    this.captureAction = null;
    this.conflict = null;
    this.root.classList.add('hidden');
    this.mesh.visible = false;
  }

  handleEscape(): boolean {
    if (!this.open) return false;
    if (this.capturing) {
      this.cancelCapture();
      return true;
    }
    if (this.conflict) {
      this.conflict = null;
      this.captureAction = null;
      this.message = 'Kept the previous binding.';
      this.signature = '';
      this.draw();
      return true;
    }
    if (this.screen === 'remap') {
      this.screen = 'controls';
      this.signature = '';
      this.draw();
      return true;
    }
    if (this.screen === 'audio' || this.screen === 'vrcam' || this.screen === 'controls') {
      if (this.inMatch) {
        this.screen = 'settings';
        this.signature = '';
        this.draw();
      } else {
        this.close();
        this.onCloseToFront();
      }
      return true;
    }
    if (this.screen === 'tech') {
      this.screen = 'pause';
      this.signature = '';
      this.draw();
      return true;
    }

    if (this.screen === 'settings') {
      this.screen = 'pause';
      this.signature = '';
      this.draw();
      return true;
    }
    this.close();
    return true;
  }

  beginCapture(action: string): void {
    this.capturing = true;
    this.armed = false;
    this.captureAction = action;
    this.conflict = null;
    this.message = `Press a key, button, or gesture for ${labelOf(action)}. Esc cancels.`;
    this.signature = '';
    this.draw();
  }

  cancelCapture(): void {
    this.capturing = false;
    this.armed = false;
    this.captureAction = null;
    this.message = 'Rebind cancelled.';
    this.signature = '';
    this.draw();
  }

  offer(input: InputSource): void {
    const action = this.captureAction;
    const profile = activeProfile();
    this.capturing = false;
    this.armed = false;
    if (!action) return;
    const others = findConflicts(profile.layers[this.editContext], input, action).map((binding) => binding.action);
    if (others.length) {
      this.conflict = { action, input, others };
      this.message = `${inputLabel(input)} is already ${others.map(labelOf).join(', ')}.`;
    } else {
      addBinding(profile.id, this.editContext, action, input);
      this.message = `${labelOf(action)} bound to ${inputLabel(input)}.`;
      this.captureAction = null;
      this.onChange();
    }
    this.signature = '';
    this.draw();
  }

  activate(id: string): void {
    const store = getControls();
    const profile = activeProfile(store);
    if (id === 'close') {
      this.close();
      return;
    }
    if (id === 'match-restart') {
      this.close();
      this.onRestart();
      return;
    }
    if (id === 'match-next') {
      this.close();
      this.onNextMap();
      return;
    }
    if (id === 'match-main') {
      this.close();
      this.onMainMenu();
      return;
    }
    if (id === 'match-mute') {
      this.muted = this.onToggleMute();
      this.message = this.muted ? 'Audio muted.' : 'Audio enabled.';
      this.signature = '';
      this.draw();
      return;
    }
    if (id === 'open-dev') {
      this.close();
      this.onOpenDev();
      return;
    }
    if (id === 'nav:pause') {
      this.screen = 'pause';
      this.signature = '';
      this.draw();
      return;
    }
    if (id === 'nav:tech') {
      this.screen = 'tech';
      this.signature = '';
      this.draw();
      return;
    }
    if (id === 'nav:settings') {
      this.screen = 'settings';
      this.signature = '';
      this.draw();
      return;
    }
    if (id === 'nav:audio') {
      this.screen = 'audio';
      this.signature = '';
      this.draw();
      return;
    }
    if (id === 'nav:vrcam') {
      this.screen = 'vrcam';
      this.signature = '';
      this.draw();
      return;
    }
    if (id === 'nav:controls') {
      this.capturing = false;
      this.conflict = null;
      this.captureAction = null;
      this.screen = 'controls';
      this.signature = '';
      this.draw();
      return;
    }
    if (id === 'nav:remap') {
      this.screen = 'remap';
      this.page = 0;
      this.message = '';
      this.signature = '';
      this.draw();
      return;
    }
    if (id === 'nav:back') {
      if (this.inMatch) {
        this.screen = 'settings';
        this.signature = '';
        this.draw();
      } else {
        this.close();
        this.onCloseToFront();
      }
      return;
    }
    if (id === 'set:mute') {
      const s = this.getSettings();
      this.patchSettings({ muted: !s.muted });
      return;
    }
    if (id === 'set:haptics') {
      const s = this.getSettings();
      this.patchSettings({ haptics: !s.haptics });
      return;
    }
    if (id === 'set:pause-train') {
      const s = this.getSettings();
      this.patchSettings({ pauseTraining: !s.pauseTraining });
      return;
    }
    if (id === 'set:shoulder-ray') {
      const s = this.getSettings();
      this.patchSettings({ shoulderRay: !s.shoulderRay });
      return;
    }
    if (id === 'set:drafting-tilt') {
      const s = this.getSettings();
      this.patchSettings({ draftingTilt: !s.draftingTilt });
      return;
    }
    if (id === 'set:hand:left-kb' || id === 'set:hand:right-kb') {
      const hand = id === 'set:hand:right-kb' ? 'right-kb' : 'left-kb';
      const targetProfile = hand === 'right-kb' ? 'left-handed' : 'default';
      setActiveProfile(targetProfile);
      this.message = hand === 'right-kb' ? 'Right-hand keyboard + left-hand mouse profile active.' : 'Left-hand keyboard + right-hand mouse profile active.';
      this.patchSettings({ handLayout: hand });
      this.onChange();
      return;
    }
    if (id === 'set:swap-mouse') {
      const s = this.getSettings();
      this.patchSettings({ swapMouseButtons: !s.swapMouseButtons });
      return;
    }
    if (id === 'set:smooth') {
      const s = this.getSettings();
      const steps = [1, 2, 4, 6, 8, 10];
      const cur = Math.max(0, steps.findIndex((v) => v >= (s.ringSmoothness ?? 1)));
      this.patchSettings({ ringSmoothness: steps[(cur + 1) % steps.length] });
      return;
    }
    if (id.startsWith('set:tips:')) {
      const sz = id.slice(9);
      if (HOVER_TIP_SIZES.includes(sz as HoverTipSize)) this.patchSettings({ hoverTipSize: sz as HoverTipSize });
      return;
    }
    if (id === 'set:tips-cycle') {
      const s = this.getSettings();
      const cur = Math.max(0, HOVER_TIP_SIZES.indexOf(s.hoverTipSize ?? 'compact'));
      this.patchSettings({ hoverTipSize: HOVER_TIP_SIZES[(cur + 1) % HOVER_TIP_SIZES.length] });
      return;
    }
    if (id === 'set:turn-cycle') {
      const s = this.getSettings();
      const next = s.snapTurnDeg === 0 ? 30 : s.snapTurnDeg === 30 ? 45 : 0;
      this.patchSettings({ snapTurnDeg: next });
      return;
    }
    if (id.startsWith('set:turn:')) {
      const num = Number(id.slice(9));
      if (num === 0 || num === 30 || num === 45) this.patchSettings({ snapTurnDeg: num });
      return;
    }
    if (id === 'set:livery-prev' || id === 'set:livery-next') {
      const s = this.getSettings();
      const idx = Math.max(0, LIVERY_IDS.indexOf(s.playerLivery));
      const nextIdx = (idx + (id === 'set:livery-next' ? 1 : -1) + LIVERY_IDS.length) % LIVERY_IDS.length;
      this.patchSettings({ playerLivery: LIVERY_IDS[nextIdx] });
      return;
    }
    if (id === 'set:music-prev' || id === 'set:music-next') {
      const s = this.getSettings();
      const list: MusicSelection[] = ['auto', ...TRACK_IDS];
      const idx = Math.max(0, list.indexOf(s.musicTrack ?? 'auto'));
      const nextIdx = (idx + (id === 'set:music-next' ? 1 : -1) + list.length) % list.length;
      this.patchSettings({ musicTrack: list[nextIdx] });
      return;
    }
    if (id.startsWith('set:cam:')) {
      const num = Number(id.slice(8));
      if (Number.isFinite(num)) this.patchSettings({ cameraSpeed: num });
      return;
    }
    if (id === 'set:cam-cycle') {
      const s = this.getSettings();
      const idx = Math.max(0, CAM_SPEEDS.findIndex((c) => Math.abs(c.value - s.cameraSpeed) < 0.08));
      this.patchSettings({ cameraSpeed: CAM_SPEEDS[(idx + 1) % CAM_SPEEDS.length].value });
      return;
    }
    if (id === 'cancel-capture') {
      this.cancelCapture();
      return;
    }
    if (id === 'cancel-conflict') {
      this.conflict = null;
      this.captureAction = null;
      this.message = 'Kept the previous binding.';
      this.signature = '';
      this.draw();
      return;
    }
    if (id === 'replace' && this.conflict) {
      replaceBinding(profile.id, this.editContext, this.conflict.action, this.conflict.input);
      this.message = `${labelOf(this.conflict.action)} now uses ${inputLabel(this.conflict.input)}.`;
      this.conflict = null;
      this.captureAction = null;
      this.signature = '';
      this.onChange();
      this.draw();
      return;
    }
    if (id === 'profile-prev' || id === 'profile-next') {
      const ids = store.profiles.map((item) => item.id);
      const index = ids.indexOf(profile.id);
      const step = id === 'profile-next' ? 1 : ids.length - 1;
      const nextId = ids[(index + step) % ids.length];
      setActiveProfile(nextId);
      if (nextId === 'default' || nextId === 'left-handed') {
        this.patchSettings({ handLayout: nextId === 'left-handed' ? 'right-kb' : 'left-kb' });
      }
      this.message = '';
      this.signature = '';
      this.onChange();
      this.draw();
      return;
    }
    if (id.startsWith('tab-')) {
      this.editContext = id.slice(4) as ContextId;
      this.page = 0;
      this.signature = '';
      this.draw();
      return;
    }
    if (id === 'page-prev') {
      this.page = Math.max(0, this.page - 1);
      this.signature = '';
      this.draw();
      return;
    }
    if (id === 'page-next') {
      const maxPage = Math.max(0, Math.ceil(visibleActions(this.editContext).length / REMAP_PAGE_SIZE) - 1);
      this.page = Math.min(maxPage, this.page + 1);
      this.signature = '';
      this.draw();
      return;
    }
    if (id === 'reset') {
      resetProfile(profile.id);
      this.message = `${profile.name} restored.`;
      this.signature = '';
      this.onChange();
      this.draw();
      return;
    }
    if (id === 'new-profile') {
      const created = createCustomProfile(profile.id);
      this.message = `Editing ${created.name}.`;
      this.signature = '';
      this.onChange();
      this.draw();
      return;
    }
    if (id === 'delete-profile') {
      deleteProfile(profile.id);
      this.message = 'Custom profile removed.';
      this.signature = '';
      this.onChange();
      this.draw();
      return;
    }
    if (id === 'export') {
      download('shattered-frontier-controls.json', exportControlsJson());
      this.message = 'Exported control profiles.';
      this.signature = '';
      this.draw();
      return;
    }
    if (id.startsWith('bind:')) this.beginCapture(id.slice(5));
  }

  private patchSettings(patch: Partial<GameSettings>, preserveDom = false): void {
    const next = { ...this.getSettings(), ...patch };
    this.muted = next.muted;
    this.onSettingsChange(next);
    if (!preserveDom) this.signature = '';
    this.draw();
  }

  private syncSlidersInPlace(settings: GameSettings): void {
    const volPct = Math.round(settings.sfxVolume * 100);
    const volInput = this.root.querySelector<HTMLInputElement>('[data-testid="settings-volume"]');
    if (volInput && document.activeElement !== volInput) volInput.value = String(volPct);
    const volReadout = this.root.querySelector<HTMLElement>('[data-testid="volume-readout"]');
    if (volReadout) volReadout.textContent = settings.muted ? 'Off' : `${volPct}%`;
    const smooth = settings.ringSmoothness ?? 1;
    const smoothInput = this.root.querySelector<HTMLInputElement>('[data-testid="settings-ring-smoothness"]');
    if (smoothInput && document.activeElement !== smoothInput) smoothInput.value = String(smooth);
    const smoothReadout = this.root.querySelector<HTMLElement>('[data-testid="ring-smoothness-readout"]');
    if (smoothReadout) smoothReadout.textContent = `${smooth}×`;
  }

  draw(): void {
    const store = getControls();
    const profile = activeProfile(store);
    const settings = this.getSettings();
    const totalPages = Math.max(1, Math.ceil(visibleActions(this.editContext).length / REMAP_PAGE_SIZE));
    this.page = Math.max(0, Math.min(this.page, totalPages - 1));
    this.widgets = layout(profile, settings, this, totalPages);
    this.mesh.visible = this.open && this.root.classList.contains('vr-hidden');
    this.paint(profile, totalPages);
    this.syncDom(store, profile, settings, totalPages);
    this.texture.needsUpdate = true;
  }

  raycast(ray: THREE.Ray): string | null {
    if (!this.mesh.visible) return null;
    this.raycaster.ray.copy(ray);
    const hit = this.raycaster.intersectObject(this.mesh, false)[0];
    if (!hit?.uv) return null;
    return this.hitUv(hit.uv.x, hit.uv.y);
  }

  hitUv(u: number, v: number): string | null {
    const x = u * WIDTH;
    const y = (1 - v) * HEIGHT;
    for (const widget of this.widgets) {
      if (x >= widget.x && y >= widget.y && x <= widget.x + widget.w && y <= widget.y + widget.h) return widget.id;
    }
    return null;
  }

  centers(): SurfacePoint[] {
    if (!this.mesh.visible) return [];
    return this.widgets.map((widget) => surfacePoint(
      this.mesh,
      (widget.x + widget.w / 2) / WIDTH,
      1 - (widget.y + widget.h / 2) / HEIGHT,
      widget.id,
    ));
  }

  private paint(profile: ControlProfile, totalPages: number): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = 'rgba(13, 19, 29, 0.96)';
    chamfer(ctx, 8, 8, WIDTH - 16, HEIGHT - 16, 24);
    ctx.fill();
    ctx.strokeStyle = 'rgba(111, 230, 220, 0.65)';
    ctx.lineWidth = 3;
    ctx.stroke();

    const titles: Record<ControlsScreen, string> = {
      pause: 'MATCH PAUSED',
      tech: 'TECH & COUNTERS',
      settings: 'SETTINGS',
      audio: 'AUDIO & FEEL',
      vrcam: 'VR & CAMERA',
      controls: 'CONTROLS',
      remap: `REMAP KEYS  ·  ${this.page + 1}/${totalPages}`,
    };
    ctx.fillStyle = '#6fe6dc';
    ctx.font = '800 28px system-ui, sans-serif';
    ctx.fillText(titles[this.screen], 32, 54);
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillStyle = '#9cb2c4';
    ctx.fillText(profile.name, 32, 82);

    for (const widget of this.widgets) this.paintWidget(widget);

    if (this.message) {
      ctx.fillStyle = '#d4e6f0';
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillText(this.message.slice(0, 74), 32, HEIGHT - 28);
    }
  }

  private paintWidget(widget: MenuWidget): void {
    const ctx = this.ctx;
    const isPrimary = Boolean(widget.primary);
    ctx.fillStyle = isPrimary ? '#c7421c' : '#192436';
    chamfer(ctx, widget.x, widget.y, widget.w, widget.h, Math.min(16, widget.h * 0.2));
    ctx.fill();
    ctx.strokeStyle = isPrimary ? '#ffb38a' : '#6fe6dc';
    ctx.lineWidth = isPrimary ? 3 : 2;
    ctx.stroke();
    ctx.fillStyle = '#f2f8fa';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (widget.sub) {
      ctx.font = '700 24px system-ui, sans-serif';
      ctx.fillText(widget.label, widget.x + widget.w / 2, widget.y + widget.h * 0.42);
      ctx.fillStyle = isPrimary ? '#ffe3d2' : '#94b5c4';
      ctx.font = '500 16px system-ui, sans-serif';
      ctx.fillText(widget.sub, widget.x + widget.w / 2, widget.y + widget.h * 0.72);
    } else {
      ctx.font = `700 ${widget.h > 60 ? 24 : 18}px system-ui, sans-serif`;
      ctx.fillText(widget.label.slice(0, 44), widget.x + widget.w / 2, widget.y + widget.h / 2);
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  private syncDom(store: ControlsStore, profile: ControlProfile, settings: GameSettings, totalPages: number): void {
    const { sfxVolume: _v, ringSmoothness: _r, ...structuralSettings } = settings;
    const signature = JSON.stringify({
      open: this.open,
      screen: this.screen,
      inMatch: this.inMatch,
      profile: profile.id,
      profiles: store.profiles.map((item) => item.id),
      edit: this.editContext,
      page: this.page,
      capturing: this.captureAction,
      conflict: this.conflict ? inputLabel(this.conflict.input) : '',
      message: this.message,
      bindings: profile.layers[this.editContext].length,
      settings: structuralSettings,
    });
    if (signature === this.signature) {
      this.syncSlidersInPlace(settings);
      return;
    }
    this.signature = signature;

    if (this.screen === 'pause') {
      this.root.innerHTML = `
        <div class="slate-card">
          <div class="slate-head">
            <h2>Match Paused</h2>
            <button type="button" class="slate-btn" data-menu="nav:tech" data-testid="pause-tech">Tech Guide</button>
          </div>
          <div class="slate-grid">
            <button type="button" class="slate-tile primary" data-menu="close" data-testid="menu-close">
              <strong>Resume</strong>
              <small>Return to battle</small>
            </button>
            <button type="button" class="slate-tile" data-menu="match-restart" data-testid="menu-restart">
              <strong>Restart</strong>
              <small>Reset current shard</small>
            </button>
            <button type="button" class="slate-tile" data-menu="nav:settings" data-testid="pause-settings">
              <strong>Settings</strong>
              <small>Audio, controls &amp; VR</small>
            </button>
            <button type="button" class="slate-tile" data-menu="match-main" data-testid="menu-main">
              <strong>Exit to Title</strong>
              <small>Leave this drop</small>
            </button>
          </div>
        </div>`;
      return;
    }

    if (this.screen === 'tech') {
      this.root.innerHTML = `
        <div class="slate-card">
          <div class="slate-head">
            <h2>Tech &amp; Counters</h2>
            <button type="button" class="slate-btn" data-menu="nav:pause" data-testid="tech-back">Back</button>
          </div>
          <div class="slate-grid">
            <div class="slate-tile">
              <strong>Riggers &amp; Economy</strong>
              <small>Gather, raise halls, repair &amp; wake Dormant Wardens.</small>
            </div>
            <div class="slate-tile">
              <strong>Breach Doctrine</strong>
              <small>Rifles + Railguns pierce armor · Power: Rail Barrage.</small>
            </div>
            <div class="slate-tile">
              <strong>Bulwark Doctrine</strong>
              <small>Bulwarks tank Rifles + Siege Mechs · Power: Aegis Dome.</small>
            </div>
            <div class="slate-tile">
              <strong>Field Ops &amp; Core</strong>
              <small>Point at blooms, boulders, vents or relics [T] for buffs.</small>
            </div>
          </div>
        </div>`;
      return;
    }

    if (this.screen === 'settings') {
      this.root.innerHTML = `
        <div class="slate-card">
          <div class="slate-head">
            <h2>Settings</h2>
            <button type="button" class="slate-btn icon" data-menu="open-dev" data-testid="settings-dev" title="Developer Tools">⚙ Dev</button>
          </div>
          <div class="slate-grid">
            <button type="button" class="slate-tile primary" data-menu="nav:audio" data-testid="settings-audio">
              <strong>Audio &amp; Feel</strong>
              <small>Volume, haptics &amp; livery</small>
            </button>
            <button type="button" class="slate-tile" data-menu="nav:controls" data-testid="settings-controls">
              <strong>Controls</strong>
              <small>Profiles &amp; remap keys</small>
            </button>
            <button type="button" class="slate-tile" data-menu="nav:vrcam" data-testid="settings-vrcam">
              <strong>VR &amp; Camera</strong>
              <small>Pan speed, aim &amp; tilt</small>
            </button>
            <button type="button" class="slate-tile" data-menu="nav:pause" data-testid="settings-back">
              <strong>Back</strong>
              <small>Return to Pause Deck</small>
            </button>
          </div>
        </div>`;
      return;
    }

    if (this.screen === 'audio') {
      const volPct = Math.round(settings.sfxVolume * 100);
      const liv = GUILD_LIVERIES[settings.playerLivery] ?? GUILD_LIVERIES.sunburst;
      this.root.innerHTML = `
        <div class="slate-card">
          <div class="slate-head">
            <h2>Audio &amp; Feel</h2>
            <button type="button" class="slate-btn" data-menu="nav:settings" data-testid="audio-back">Back</button>
          </div>
          <div class="slate-rows">
            <div class="slate-row">
              <span class="slate-row-label">Sound</span>
              <div class="slate-inline">
                <label class="slate-toggle"><input type="checkbox" data-menu-toggle="mute" data-testid="settings-mute" ${settings.muted ? 'checked' : ''} /> Mute</label>
                <input type="range" min="0" max="100" step="1" value="${volPct}" data-menu-input="volume" data-testid="settings-volume" aria-label="Sound volume" />
                <b class="slate-vol-readout" data-testid="volume-readout">${settings.muted ? 'Off' : `${volPct}%`}</b>
              </div>
            </div>
            <div class="slate-row">
              <span class="slate-row-label">Music</span>
              <div class="slate-stepper">
                <button type="button" class="slate-step-btn" data-menu="set:music-prev" data-testid="music-prev" aria-label="Previous track">◄</button>
                <div class="slate-stepper-val">
                  <strong data-testid="music-value">${settings.musicTrack === 'auto' || !settings.musicTrack ? `Auto (${SOUNDTRACK_TRACKS.length} Tracks)` : `${TRACK_IDS.indexOf(settings.musicTrack) + 1}/${SOUNDTRACK_TRACKS.length} · ${trackById(settings.musicTrack).title}`}</strong>
                  <small>${settings.musicTrack === 'auto' || !settings.musicTrack ? 'Shuffled by shard' : `${trackById(settings.musicTrack).vibe} · ${trackById(settings.musicTrack).bpm} BPM`}</small>
                </div>
                <button type="button" class="slate-step-btn" data-menu="set:music-next" data-testid="music-next" aria-label="Next track">►</button>
              </div>
            </div>
            <div class="slate-row">
              <span class="slate-row-label">Feel</span>
              <div class="slate-inline">
                <label class="slate-toggle"><input type="checkbox" data-menu-toggle="haptics" data-testid="settings-haptics" ${settings.haptics ? 'checked' : ''} /> Haptics</label>
                <label class="slate-toggle"><input type="checkbox" data-menu-toggle="pause-train" data-testid="settings-pause-train" ${settings.pauseTraining ? 'checked' : ''} /> Drill pause</label>
              </div>
            </div>
            <div class="slate-row">
              <span class="slate-row-label">Livery</span>
              <div class="slate-stepper">
                <button type="button" class="slate-step-btn" data-menu="set:livery-prev" data-testid="livery-prev" aria-label="Previous livery">◄</button>
                <div class="slate-stepper-val">
                  <strong data-testid="livery-value"><span class="slate-swatch" style="background:${liv.color};"></span>${liv.name}</strong>
                </div>
                <button type="button" class="slate-step-btn" data-menu="set:livery-next" data-testid="livery-next" aria-label="Next livery">►</button>
              </div>
            </div>
          </div>
          <div class="slate-footer">
            <button type="button" class="slate-btn primary" data-menu="nav:settings" data-testid="audio-done">Done</button>
          </div>
        </div>`;
      return;
    }

    if (this.screen === 'vrcam') {
      const camBtns = CAM_SPEEDS.map((opt) => {
        const active = Math.abs(settings.cameraSpeed - opt.value) < 0.08;
        return `<button type="button" class="slate-btn${active ? ' active' : ''}" data-menu="set:cam:${opt.value}" data-testid="cam-speed-${opt.label.toLowerCase()}">${opt.label}</button>`;
      }).join('');
      this.root.innerHTML = `
        <div class="slate-card">
          <div class="slate-head">
            <h2>VR &amp; Camera</h2>
            <button type="button" class="slate-btn" data-menu="nav:settings" data-testid="vrcam-back">Back</button>
          </div>
          <div class="slate-rows">
            <div class="slate-row">
              <span class="slate-row-label">Pan Speed</span>
              <div class="slate-inline">${camBtns}</div>
            </div>
            <div class="slate-row">
              <span class="slate-row-label">VR Turn</span>
              <div class="slate-inline">${([0, 30, 45] as const).map((deg) => `<button type="button" class="slate-btn${(settings.snapTurnDeg ?? 0) === deg ? ' active' : ''}" data-menu="set:turn:${deg}" data-testid="snap-turn-${deg}">${deg === 0 ? 'Smooth' : `${deg}°`}</button>`).join('')}</div>
            </div>
            <div class="slate-row">
              <span class="slate-row-label">VR Aiming</span>
              <label class="slate-toggle"><input type="checkbox" data-menu-toggle="shoulder-ray" data-testid="settings-shoulder-ray" ${settings.shoulderRay ? 'checked' : ''} /> Shoulder ray</label>
            </div>
            <div class="slate-row">
              <span class="slate-row-label">Table &amp; HUD</span>
              <div class="slate-inline">
                <label class="slate-toggle"><input type="checkbox" data-menu-toggle="drafting-tilt" data-testid="settings-drafting-tilt" ${settings.draftingTilt ? 'checked' : ''} /> 12° drafting tilt</label>
                <label class="slate-toggle"><input type="checkbox" data-menu-toggle="show-fps" data-testid="settings-show-fps" ${settings.showFps ? 'checked' : ''} /> Show FPS</label>
              </div>
            </div>
            <div class="slate-row">
              <span class="slate-row-label">Ring Detail</span>
              <div class="slate-inline">
                <input type="range" min="1" max="10" step="1" value="${settings.ringSmoothness ?? 1}" data-menu-input="ring-smoothness" data-testid="settings-ring-smoothness" aria-label="Ring smoothness" />
                <b class="slate-vol-readout" data-testid="ring-smoothness-readout">${settings.ringSmoothness ?? 1}×</b>
              </div>
            </div>
            <div class="slate-row">
              <span class="slate-row-label">Hover Tips</span>
              <div class="slate-inline">${HOVER_TIP_SIZES.map((sz) => `<button type="button" class="slate-btn${(settings.hoverTipSize ?? 'compact') === sz ? ' active' : ''}" data-menu="set:tips:${sz}" data-testid="hover-tip-${sz}">${sz[0].toUpperCase() + sz.slice(1)}</button>`).join('')}</div>
            </div>
          </div>
          <div class="slate-footer">
            <button type="button" class="slate-btn primary" data-menu="nav:settings" data-testid="vrcam-done">Done</button>
          </div>
        </div>`;
      return;
    }

    if (this.screen === 'controls') {
      const hand = settings.handLayout ?? 'left-kb';
      this.root.innerHTML = `
        <div class="slate-card">
          <div class="slate-head">
            <h2>Controls</h2>
            <button type="button" class="slate-btn" data-menu="nav:back" data-testid="controls-back">Back</button>
          </div>
          <div class="slate-rows">
            <div class="slate-row">
              <span class="slate-row-label">Hand Setup</span>
              <div class="slate-inline">
                <button type="button" class="slate-btn${hand === 'left-kb' ? ' active' : ''}" data-menu="set:hand:left-kb" data-testid="hand-layout-left-kb">Left KB · Right Mouse</button>
                <button type="button" class="slate-btn${hand === 'right-kb' ? ' active' : ''}" data-menu="set:hand:right-kb" data-testid="hand-layout-right-kb">Right KB · Left Mouse</button>
              </div>
            </div>
            <div class="slate-row">
              <span class="slate-row-label">Mouse</span>
              <label class="slate-toggle"><input type="checkbox" data-menu-toggle="swap-mouse" data-testid="settings-swap-mouse" ${settings.swapMouseButtons ? 'checked' : ''} /> Swap L/R mouse buttons</label>
            </div>
            <div class="slate-row">
              <span class="slate-row-label">Profile</span>
              <div class="slate-stepper">
                <button type="button" class="slate-step-btn" data-menu="profile-prev" data-testid="profile-prev" aria-label="Previous profile">◄</button>
                <div class="slate-stepper-val"><strong data-testid="profile-name">${profile.name}</strong></div>
                <button type="button" class="slate-step-btn" data-menu="profile-next" data-testid="profile-next" aria-label="Next profile">►</button>
              </div>
            </div>
          </div>
          <div class="slate-ctrl-strip">
            <button type="button" class="slate-btn" data-menu="new-profile" data-testid="new-profile">New</button>
            <button type="button" class="slate-btn" data-menu="reset" data-testid="reset-profile">Reset</button>
            ${profile.builtin ? '' : '<button type="button" class="slate-btn" data-menu="delete-profile">Delete</button>'}
            <button type="button" class="slate-btn" data-menu="export" data-testid="export-controls">Export</button>
            <label class="slate-import">Import<input type="file" accept="application/json" data-testid="import-controls"></label>
          </div>
          <button type="button" class="slate-btn primary full" data-menu="nav:remap" data-testid="controls-remap">Remap Keys</button>
          <p class="slate-message" data-testid="menu-message">${this.message}</p>
        </div>`;
      return;
    }

    const actions = visibleActions(this.editContext);
    const start = this.page * REMAP_PAGE_SIZE;
    const rows = actions.slice(start, start + REMAP_PAGE_SIZE).map((action) => {
      const hint = primaryHint(profile, this.editContext, action.id);
      return `<button type="button" class="slate-bind-row" data-menu="bind:${action.id}" data-testid="bind-${action.id}"><span>${action.label}</span><kbd>${hint}</kbd></button>`;
    }).join('');
    const conflict = this.conflict
      ? `<div class="slate-conflict"><span class="slate-message" data-testid="menu-message">${this.message}</span><div class="slate-inline"><button type="button" class="slate-btn primary" data-menu="replace" data-testid="conflict-replace">Replace</button><button type="button" class="slate-btn" data-menu="cancel-conflict">Keep</button></div></div>`
      : '';
    this.root.innerHTML = `
      <div class="slate-card">
        <div class="slate-head">
          <h2>Remap Keys</h2>
          <button type="button" class="slate-btn" data-menu="nav:controls" data-testid="remap-back">Back</button>
        </div>
        <div class="slate-tabs">
          ${(['battlefield', 'placement', 'menu', 'scene'] as const).map((context) => `<button type="button" data-menu="tab-${context}" class="slate-btn${context === this.editContext ? ' active' : ''}">${context}</button>`).join('')}
        </div>
        <div class="slate-rows" data-testid="action-list">${rows}</div>
        <div class="slate-pager">
          <button type="button" class="slate-btn" data-menu="page-prev" data-testid="remap-prev"${this.page <= 0 ? ' disabled' : ''}>Prev</button>
          <span data-testid="remap-page">Page ${this.page + 1} / ${totalPages}</span>
          <button type="button" class="slate-btn" data-menu="page-next" data-testid="remap-next"${this.page >= totalPages - 1 ? ' disabled' : ''}>Next</button>
        </div>
        ${conflict || `<div class="slate-inline" style="justify-content:space-between;"><p class="slate-message" data-testid="menu-message">${this.message}</p>${this.capturing ? '<button type="button" class="slate-btn" data-menu="cancel-capture" data-testid="cancel-capture">Cancel</button>' : ''}</div>`}
      </div>`;
  }
}

function layout(profile: ControlProfile, settings: GameSettings, menu: ControlsMenu, totalPages: number): MenuWidget[] {
  if (menu.screen === 'pause') {
    return [
      { id: 'nav:tech', label: 'Tech Guide', x: 556, y: 24, w: 172, h: 48 },
      { id: 'close', label: 'Resume', sub: 'Return to battle', x: 40, y: 120, w: 330, h: 170, primary: true },
      { id: 'match-restart', label: 'Restart', sub: 'Reset current shard', x: 398, y: 120, w: 330, h: 170 },
      { id: 'nav:settings', label: 'Settings', sub: 'Audio, controls & VR', x: 40, y: 314, w: 330, h: 170 },
      { id: 'match-main', label: 'Exit to Title', sub: 'Leave this drop', x: 398, y: 314, w: 330, h: 170 },
    ];
  }
  if (menu.screen === 'tech') {
    return [
      { id: 'nav:pause', label: 'Back', x: 616, y: 24, w: 112, h: 48 },
      { id: 'nav:pause', label: 'Riggers', sub: 'Gather, build & wake Wardens', x: 40, y: 120, w: 330, h: 170 },
      { id: 'nav:pause', label: 'Breach', sub: 'Rifles + Railguns · Barrage', x: 398, y: 120, w: 330, h: 170 },
      { id: 'nav:pause', label: 'Bulwark', sub: 'Armor + Siege · Aegis Dome', x: 40, y: 314, w: 330, h: 170 },
      { id: 'nav:pause', label: 'Field Ops', sub: 'Point at sites [T] for buffs', x: 398, y: 314, w: 330, h: 170 },
    ];
  }
  if (menu.screen === 'settings') {
    return [
      { id: 'open-dev', label: 'Dev', x: 616, y: 24, w: 112, h: 48 },
      { id: 'nav:audio', label: 'Audio & Feel', sub: 'Volume & livery', x: 40, y: 120, w: 330, h: 170, primary: true },
      { id: 'nav:controls', label: 'Controls', sub: 'Profiles & remap', x: 398, y: 120, w: 330, h: 170 },
      { id: 'nav:vrcam', label: 'VR & Camera', sub: 'Speed, aim & tilt', x: 40, y: 314, w: 330, h: 170 },
      { id: 'nav:pause', label: 'Back', sub: 'Pause Deck', x: 398, y: 314, w: 330, h: 170 },
    ];
  }
  if (menu.screen === 'audio') {
    const liv = GUILD_LIVERIES[settings.playerLivery]?.name.split(' ')[0] ?? 'Sunburst';
    const musicShort = !settings.musicTrack || settings.musicTrack === 'auto' ? 'Auto' : trackById(settings.musicTrack).title.split(' ')[0];
    return [
      { id: 'nav:settings', label: 'Back', x: 616, y: 24, w: 112, h: 48 },
      { id: 'set:mute', label: settings.muted ? 'Sound: Off' : `Sound: ${Math.round(settings.sfxVolume * 100)}%`, x: 40, y: 128, w: 330, h: 110 },
      { id: 'set:music-next', label: `Music: ${musicShort}`, x: 398, y: 128, w: 330, h: 110 },
      { id: 'set:haptics', label: settings.haptics ? 'Pulses: On' : 'Pulses: Off', x: 40, y: 260, w: 330, h: 110 },
      { id: 'set:livery-next', label: `Livery: ${liv}`, x: 398, y: 260, w: 330, h: 110 },
      { id: 'nav:settings', label: 'Done', x: 200, y: 404, w: 368, h: 72, primary: true },
    ];
  }
  if (menu.screen === 'vrcam') {
    const cam = CAM_SPEEDS.find((c) => Math.abs(c.value - settings.cameraSpeed) < 0.08) ?? CAM_SPEEDS[1];
    const turnLbl = (settings.snapTurnDeg ?? 0) === 0 ? 'Smooth' : `${settings.snapTurnDeg}°`;
    const tipSz = settings.hoverTipSize ?? 'compact';
    const tipLbl = tipSz[0].toUpperCase() + tipSz.slice(1);
    return [
      { id: 'nav:settings', label: 'Back', x: 616, y: 24, w: 112, h: 48 },
      { id: 'set:cam-cycle', label: `Pan: ${cam.label}`, x: 40, y: 128, w: 330, h: 80 },
      { id: 'set:shoulder-ray', label: settings.shoulderRay ? 'Aim: Shoulder' : 'Aim: Wrist', x: 398, y: 128, w: 330, h: 80 },
      { id: 'set:turn-cycle', label: `Turn: ${turnLbl}`, x: 40, y: 222, w: 330, h: 80 },
      { id: 'set:drafting-tilt', label: settings.draftingTilt ? 'Tilt: 12°' : 'Tilt: Flat', x: 398, y: 222, w: 330, h: 80 },
      { id: 'set:smooth', label: `Rings: ${settings.ringSmoothness ?? 1}×`, x: 40, y: 316, w: 330, h: 80 },
      { id: 'set:tips-cycle', label: `Tips: ${tipLbl}`, x: 398, y: 316, w: 330, h: 80 },
      { id: 'nav:settings', label: 'Done', x: 200, y: 410, w: 368, h: 66, primary: true },
    ];
  }
  if (menu.screen === 'controls') {
    const hand = settings.handLayout ?? 'left-kb';
    const widgets: MenuWidget[] = [
      { id: 'nav:back', label: 'Back', x: 616, y: 24, w: 112, h: 48 },
      { id: 'set:hand:left-kb', label: hand === 'left-kb' ? '● Left KB · R Mouse' : 'Left KB · R Mouse', x: 40, y: 100, w: 334, h: 52, primary: hand === 'left-kb' },
      { id: 'set:hand:right-kb', label: hand === 'right-kb' ? '● Right KB · L Mouse' : 'Right KB · L Mouse', x: 394, y: 100, w: 334, h: 52, primary: hand === 'right-kb' },
      { id: 'set:swap-mouse', label: settings.swapMouseButtons ? 'Mouse: Swapped L/R' : 'Mouse: Normal L/R', x: 40, y: 164, w: 688, h: 44 },
      { id: 'profile-prev', label: '◄ Prev', x: 40, y: 222, w: 140, h: 54 },
      { id: 'profile-next', label: 'Next ►', x: 588, y: 222, w: 140, h: 54 },
      { id: 'new-profile', label: 'New', x: 40, y: 290, w: 216, h: 54 },
      { id: 'reset', label: 'Reset', x: 276, y: 290, w: 216, h: 54 },
      { id: 'export', label: 'Export', x: 512, y: 290, w: 216, h: 54 },
      { id: 'nav:remap', label: 'Remap Keys', sub: '4 rows per page', x: 140, y: 360, w: 488, h: 88, primary: true },
    ];
    if (!profile.builtin) {
      widgets.push({ id: 'delete-profile', label: 'Delete Custom', x: 276, y: 462, w: 216, h: 50 });
    }
    return widgets;
  }

  const widgets: MenuWidget[] = [
    { id: 'nav:controls', label: 'Back', x: 616, y: 24, w: 112, h: 48 },
    { id: 'tab-battlefield', label: 'Field', x: 40, y: 108, w: 164, h: 44 },
    { id: 'tab-placement', label: 'Place', x: 215, y: 108, w: 164, h: 44 },
    { id: 'tab-menu', label: 'Menu', x: 390, y: 108, w: 164, h: 44 },
    { id: 'tab-scene', label: 'Scene', x: 564, y: 108, w: 164, h: 44 },
  ];
  const actions = visibleActions(menu.editContext);
  const start = menu.page * REMAP_PAGE_SIZE;
  actions.slice(start, start + REMAP_PAGE_SIZE).forEach((action, index) => {
    const hint = primaryHint(profile, menu.editContext, action.id, menu.presenting);
    widgets.push({
      id: `bind:${action.id}`,
      label: `${action.label}  ·  ${hint}`,
      x: 40,
      y: 170 + index * 64,
      w: 688,
      h: 52,
    });
  });
  widgets.push(
    { id: 'page-prev', label: '◄ Prev', x: 40, y: 442, w: 180, h: 56 },
    { id: 'page-next', label: `Next ► (${menu.page + 1}/${totalPages})`, x: 548, y: 442, w: 180, h: 56 },
  );
  if (menu.capturing) {
    widgets.push({ id: 'cancel-capture', label: 'Cancel', x: 294, y: 442, w: 180, h: 56 });
  } else if (menu.conflict) {
    widgets.push(
      { id: 'replace', label: 'Replace', x: 244, y: 442, w: 136, h: 56, primary: true },
      { id: 'cancel-conflict', label: 'Keep', x: 392, y: 442, w: 136, h: 56 },
    );
  }
  return widgets;
}

function visibleActions(context: ContextId) {
  return listActions().filter((action) => action.contexts.includes(context) && action.id !== 'menu.point' && action.id !== 'ui.poke');
}

function labelOf(id: string): string {
  return listActions().find((action) => action.id === id)?.label ?? id;
}

function download(name: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function chamfer(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: number): void {
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.lineTo(x, y + c);
  ctx.closePath();
}
