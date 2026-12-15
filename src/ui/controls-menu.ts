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

export interface MenuWidget {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const WIDTH = 768;
const HEIGHT = 640;

/**
 * Desktop DOM panel and a world-space panel that share one control-profile model.
 * Point-and-trigger or a poke hits the same widget ids as a mouse click.
 */
export class ControlsMenu {
  readonly mesh: THREE.Mesh;
  open = false;
  editContext: ContextId = 'battlefield';
  capturing = false;
  armed = false;
  captureAction: string | null = null;
  conflict: { action: string; input: InputSource; others: string[] } | null = null;
  message = '';
  scroll = 0;
  presenting = false;
  onChange: () => void = () => {};
  onRestart: () => void = () => {};
  onNextMap: () => void = () => {};
  onMainMenu: () => void = () => {};
  onToggleMute: () => boolean = () => false;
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
      new THREE.PlaneGeometry(0.72, 0.6),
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
    this.root.addEventListener('change', (ev) => {
      const input = ev.target;
      if (!(input instanceof HTMLInputElement) || input.type !== 'file' || !input.files?.[0]) return;
      const file = input.files[0];
      void file.text().then((text) => {
        const result = importControlsJson(text);
        this.message = result.ok ? 'Imported control profiles.' : (result.reason ?? 'Import failed.');
        this.signature = '';
        this.onChange();
        input.value = '';
      });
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

  show(): void {
    this.open = true;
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

  beginCapture(action: string): void {
    this.capturing = true;
    this.armed = false;
    this.captureAction = action;
    this.conflict = null;
    this.message = `Press a key, button, or gesture for ${labelOf(action)}. Esc cancels.`;
    this.signature = '';
  }

  cancelCapture(): void {
    this.capturing = false;
    this.armed = false;
    this.captureAction = null;
    this.message = 'Rebind cancelled.';
    this.signature = '';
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
    if (id === 'cancel-capture') {
      this.cancelCapture();
      return;
    }
    if (id === 'cancel-conflict') {
      this.conflict = null;
      this.captureAction = null;
      this.message = 'Kept the previous binding.';
      this.signature = '';
      return;
    }
    if (id === 'replace' && this.conflict) {
      replaceBinding(profile.id, this.editContext, this.conflict.action, this.conflict.input);
      this.message = `${labelOf(this.conflict.action)} now uses ${inputLabel(this.conflict.input)}.`;
      this.conflict = null;
      this.captureAction = null;
      this.signature = '';
      this.onChange();
      return;
    }
    if (id === 'profile-prev' || id === 'profile-next') {
      const ids = store.profiles.map((item) => item.id);
      const index = ids.indexOf(profile.id);
      const step = id === 'profile-next' ? 1 : ids.length - 1;
      setActiveProfile(ids[(index + step) % ids.length]);
      this.message = '';
      this.signature = '';
      this.onChange();
      return;
    }
    if (id.startsWith('tab-')) {
      this.editContext = id.slice(4) as ContextId;
      this.scroll = 0;
      this.signature = '';
      return;
    }
    if (id === 'scroll-up') {
      this.scroll = Math.max(0, this.scroll - 1);
      this.signature = '';
      return;
    }
    if (id === 'scroll-down') {
      this.scroll += 1;
      this.signature = '';
      return;
    }
    if (id === 'reset') {
      resetProfile(profile.id);
      this.message = `${profile.name} restored.`;
      this.signature = '';
      this.onChange();
      return;
    }
    if (id === 'new-profile') {
      const created = createCustomProfile(profile.id);
      this.message = `Editing ${created.name}.`;
      this.signature = '';
      this.onChange();
      return;
    }
    if (id === 'delete-profile') {
      deleteProfile(profile.id);
      this.message = 'Custom profile removed.';
      this.signature = '';
      this.onChange();
      return;
    }
    if (id === 'export') {
      download('glassreach-controls.json', exportControlsJson());
      this.message = 'Exported glassreach-controls.json.';
      this.signature = '';
      return;
    }
    if (id.startsWith('bind:')) this.beginCapture(id.slice(5));
  }

  draw(): void {
    const store = getControls();
    const profile = activeProfile(store);
    this.widgets = layout(profile, this);
    this.mesh.visible = this.open && this.root.classList.contains('vr-hidden');
    this.paint(profile);
    this.syncDom(store, profile);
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

  private paint(profile: ControlProfile): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = 'rgba(16, 18, 24, 0.94)';
    round(ctx, 8, 8, WIDTH - 16, HEIGHT - 16, 24);
    ctx.fill();
    ctx.strokeStyle = 'rgba(227, 155, 58, 0.85)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#f4efe4';
    ctx.font = '600 26px system-ui, sans-serif';
    ctx.fillText(this.inMatch ? 'MATCH PAUSED' : 'CONTROLS', 28, 44);
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillStyle = '#e39b3a';
    ctx.fillText(profile.name, 232, 43);
    for (const widget of this.widgets) this.paintWidget(widget);
    ctx.fillStyle = '#9aa3ad';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText('Relics -> Prism/Bastion  ·  Sun Obelisk -> +10% dmg & Surges  ·  20s Drills -> Boosts', 28, 502);
    ctx.fillStyle = '#f4efe4';
    ctx.font = '15px system-ui, sans-serif';
    wrap(ctx, this.message, 28, 524, 710);
  }

  private paintWidget(widget: MenuWidget): void {
    const ctx = this.ctx;
    ctx.fillStyle = widget.id.startsWith('bind:') ? '#241c14' : '#3a2c1c';
    round(ctx, widget.x, widget.y, widget.w, widget.h, 8);
    ctx.fill();
    ctx.strokeStyle = '#e39b3a';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#f4efe4';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText(widget.label, widget.x + 10, widget.y + widget.h / 2 + 5);
  }

  private syncDom(store: ControlsStore, profile: ControlProfile): void {
    const signature = JSON.stringify({
      open: this.open,
      inMatch: this.inMatch,
      muted: this.muted,
      profile: profile.id,
      profiles: store.profiles.map((item) => item.id),
      edit: this.editContext,
      scroll: this.scroll,
      capturing: this.captureAction,
      conflict: this.conflict ? inputLabel(this.conflict.input) : '',
      message: this.message,
      bindings: profile.layers[this.editContext].length,
    });
    if (signature === this.signature) return;
    this.signature = signature;
    const actions = visibleActions(this.editContext);
    const rows = actions.slice(this.scroll, this.scroll + 8).map((action) => {
      const hint = primaryHint(profile, this.editContext, action.id);
      return `<button type="button" data-menu="bind:${action.id}" data-testid="bind-${action.id}"><span>${action.label}</span><kbd>${hint}</kbd></button>`;
    }).join('');
    const conflict = this.conflict
      ? `<div class="conflict"><p>${this.message}</p><button type="button" data-menu="replace" data-testid="conflict-replace">Replace</button><button type="button" data-menu="cancel-conflict">Keep</button></div>`
      : '';
    const matchBar = this.inMatch
      ? `<div class="profile-row" style="flex-wrap:wrap;gap:6px;">
          <button type="button" data-menu="match-restart" data-testid="menu-restart">Restart</button>
          <button type="button" data-menu="match-next" data-testid="menu-next">Next Map</button>
          <button type="button" data-menu="match-mute" data-testid="menu-mute">${this.muted ? 'Unmute' : 'Mute'}</button>
          <button type="button" data-menu="match-main" data-testid="menu-main">Main Menu</button>
        </div>
        <p class="menu-message" style="color:#9aa3ad;margin:0;font-size:12px;">Relics → Prism/Bastion · Sun Obelisk → +10% dmg &amp; Surges · 20s Drills → Hall Boosts</p>`
      : '';
    this.root.innerHTML = `
      <header><h2>${this.inMatch ? 'Match Menu' : 'Controls'}</h2><button type="button" data-menu="close" data-testid="menu-close">${this.inMatch ? 'Resume' : 'Close'}</button></header>
      ${matchBar}
      <div class="profile-row">
        <button type="button" data-menu="profile-prev" data-testid="profile-prev" aria-label="Previous profile">Prev</button>
        <strong data-testid="profile-name">${profile.name}</strong>
        <button type="button" data-menu="profile-next" data-testid="profile-next" aria-label="Next profile">Next</button>
      </div>
      <div class="tabs">
        ${(['battlefield', 'placement', 'menu', 'scene'] as const).map((context) => `<button type="button" data-menu="tab-${context}" class="${context === this.editContext ? 'on' : ''}">${context}</button>`).join('')}
      </div>
      <div class="action-list" data-testid="action-list">${rows}</div>
      <p class="menu-message" data-testid="menu-message">${this.message}</p>
      ${conflict}
      <footer>
        <button type="button" data-menu="scroll-up">Up</button>
        <button type="button" data-menu="scroll-down">Down</button>
        <button type="button" data-menu="reset" data-testid="reset-profile">Reset</button>
        <button type="button" data-menu="new-profile" data-testid="new-profile">New profile</button>
        ${profile.builtin ? '' : '<button type="button" data-menu="delete-profile">Delete</button>'}
        <button type="button" data-menu="export" data-testid="export-controls">Export</button>
        <label class="import">Import<input type="file" accept="application/json" data-testid="import-controls"></label>
        ${this.capturing ? '<button type="button" data-menu="cancel-capture" data-testid="cancel-capture">Cancel rebind</button>' : ''}
      </footer>`;
  }
}

function layout(profile: ControlProfile, menu: ControlsMenu): MenuWidget[] {
  const widgets: MenuWidget[] = [
    { id: 'close', label: menu.inMatch ? 'Resume' : 'Close', x: 630, y: 18, w: 110, h: 36 },
  ];
  if (menu.inMatch) {
    widgets.push(
      { id: 'match-restart', label: 'Restart', x: 24, y: 62, w: 150, h: 34 },
      { id: 'match-next', label: 'Next Map', x: 184, y: 62, w: 150, h: 34 },
      { id: 'match-mute', label: menu.muted ? 'Unmute' : 'Mute', x: 344, y: 62, w: 150, h: 34 },
      { id: 'match-main', label: 'Main Menu', x: 504, y: 62, w: 150, h: 34 },
    );
  }
  const yOff = menu.inMatch ? 42 : 0;
  widgets.push(
    { id: 'profile-prev', label: 'Prev', x: 24, y: 64 + yOff, w: 72, h: 34 },
    { id: 'profile-next', label: 'Next', x: 360, y: 64 + yOff, w: 72, h: 34 },
    { id: 'tab-battlefield', label: 'Field', x: 24, y: 108 + yOff, w: 150, h: 32 },
    { id: 'tab-placement', label: 'Place', x: 184, y: 108 + yOff, w: 150, h: 32 },
    { id: 'tab-menu', label: 'Menu', x: 344, y: 108 + yOff, w: 150, h: 32 },
    { id: 'tab-scene', label: 'Scene', x: 504, y: 108 + yOff, w: 150, h: 32 },
  );
  const actions = visibleActions(menu.editContext);
  const rows = menu.inMatch ? 7 : 8;
  const maxScroll = Math.max(0, actions.length - rows);
  menu.scroll = Math.min(menu.scroll, maxScroll);
  actions.slice(menu.scroll, menu.scroll + rows).forEach((action, index) => {
    const hint = primaryHint(profile, menu.editContext, action.id, menu.presenting);
    widgets.push({
      id: `bind:${action.id}`,
      label: `${action.label}  ·  ${hint}`.slice(0, 48),
      x: 24,
      y: 150 + yOff + index * 40,
      w: 620,
      h: 34,
    });
  });
  widgets.push(
    { id: 'scroll-up', label: 'Up', x: 656, y: 150 + yOff, w: 84, h: 34 },
    { id: 'scroll-down', label: 'Down', x: 656, y: 190 + yOff, w: 84, h: 34 },
    { id: 'reset', label: 'Reset', x: 24, y: 540, w: 110, h: 36 },
    { id: 'new-profile', label: 'New', x: 144, y: 540, w: 110, h: 36 },
    { id: 'export', label: 'Export', x: 264, y: 540, w: 110, h: 36 },
  );
  if (!profile.builtin) widgets.push({ id: 'delete-profile', label: 'Delete', x: 384, y: 540, w: 110, h: 36 });
  if (menu.capturing) widgets.push({ id: 'cancel-capture', label: 'Cancel', x: 520, y: 540, w: 120, h: 36 });
  if (menu.conflict) {
    widgets.push(
      { id: 'replace', label: 'Replace', x: 400, y: 584, w: 140, h: 36 },
      { id: 'cancel-conflict', label: 'Keep', x: 552, y: 584, w: 140, h: 36 },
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

function round(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, width: number): void {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width) {
      ctx.fillText(line, x, yy);
      line = word;
      yy += 20;
    } else line = next;
  }
  if (line) ctx.fillText(line, x, yy);
}
