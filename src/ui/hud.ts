import {
  biomeFeatureStyle,
  BUILDING_STATS,
  GUILD_LIVERIES,
  isRelicKind,
  MAP_FEATURE_STATS,
  MAP_H,
  MAP_W,
  MAX_BUILDINGS_PER_PLAYER,
  MAX_UNITS_PER_PLAYER,
  RESOURCE_COLOR,
  RESOURCE_LABEL,
  UNIT_STATS,
  type BuildingKind,
  type GuildLivery,
  type UnitKind,
} from '../sim/defs.ts';
import type { Building, Simulation, Unit } from '../sim/sim.ts';
import { SURFACE_CAUSEWAY, SURFACE_RESONANT, SURFACE_SCREE } from '../sim/map.ts';
import { scenesForBuilding } from '../training/catalog.ts';
import { fieldDrillMeta, type FieldDrillTarget } from '../training/field-catalog.ts';
import { boostGlyph, effectLine } from '../training/boosts.ts';
import { loadDrillRecords, medalColor } from './settings.ts';
import { wristActionHint } from './role-hints.ts';
import { factionShort, type PlayerFactionId } from '../theme/frontier.ts';

import {
  buildContextCommands,
  type ContextMenuState,
  type HoverIntent,
  type HudAction,
} from './context-commands.ts';
import { actionIconKey, hudIcon, unitIconKey } from './icons.ts';

export type { HudAction };

export interface HudContextView {
  menu: ContextMenuState;
  groups: [number, number, number];
  hoverIntent: HoverIntent | null;
}

interface ButtonBox {
  id: HudAction;
  x: number;
  y: number;
  w: number;
  h: number;
}

export class Hud {
  readonly root: HTMLElement;
  readonly vrCanvas: HTMLCanvasElement;
  onAction: (id: HudAction) => void = () => {};
  onCancelQueue: (index?: number) => void = () => {};
  onMinimap: (x: number, z: number) => void = () => {};
  onMinimapOrder: (x: number, z: number, attackMove: boolean) => void = () => {};
  onSelectFilter: (kind: UnitKind | null, exclude?: boolean) => void = () => {};
  onMainMenu: () => void = () => {};
  onTrain: (sceneId: string) => void = () => {};
  onTogglePause: () => void = () => {};
  onSceneStart: () => void = () => {};
  onSceneExit: () => void = () => {};
  onToggleExample: () => void = () => {};
  onCoachSkip: () => void = () => {};
  onCopySeedLink: () => void = () => {};
  onNextTrial: () => void = () => {};
  private nextTrialTitle: string | null = null;
  coachLive = false;
  hints: Partial<Record<HudAction, string>> = {};
  toastText = '';
  contactLive = false;
  matchPaused = false;
  private contactMark: { x: number; z: number } | null = null;
  private freezeBtn!: HTMLButtonElement;
  private trainBoxes: { id: string; x: number; y: number; w: number; h: number }[] = [];
  private trialEl!: HTMLElement;
  private lastTrialKey = '';
  private trialView: { title: string; objectives: { id: string; label: string; done: boolean }[] } | null = null;
  private trainKey = '';
  private toastEl: HTMLElement;
  private readonly toasts: { id: number; text: string; count: number; tone: 'info' | 'good' | 'warn'; expiresAt: number }[] = [];
  private nextToastId = 1;
  private lastToastSig = '';
  private alertEl: HTMLButtonElement;
  private rimEl!: HTMLElement;
  private coachEl!: HTMLElement;
  private coachSkip!: HTMLButtonElement;
  private rimTimer = 0;
  private banner: HTMLElement;
  private selectionEl: HTMLElement;
  private minimap: HTMLCanvasElement;
  private mapW = MAP_W;
  private mapH = MAP_H;

  get minimapCanvas(): HTMLCanvasElement {
    return this.minimap;
  }

  private deckFocusLabel = 'Deck';
  private doctrinePowerLabel = 'Power';
  private groupKeys: [string, string, string] = ['Z', 'X', 'C'];
  private slotKeys: [string, string, string, string, string] = ['1', '2', '3', '4', '5'];
  private deckKey = 'Tab';
  private powerKey = 'R';

  setDeckFocusLabel(label: string): void {
    this.deckFocusLabel = label;
    const btn = this.root.querySelector<HTMLButtonElement>('#level-focus');
    if (btn) btn.innerHTML = `${hudIcon('deck', 'sf-ico sm')}<span>${label}</span> <kbd>${this.deckKey}</kbd>`;
  }

  setDoctrinePowerLabel(label: string): void {
    if (this.doctrinePowerLabel === label) return;
    this.doctrinePowerLabel = label;
    const btn = this.root.querySelector<HTMLButtonElement>('#doctrine-power');
    if (btn) btn.innerHTML = `${hudIcon('power', 'sf-ico sm')}<span>${label}</span> <kbd>${this.powerKey}</kbd>`;
  }

  /** Updates every ops button, group pill, lean button, and dock slot kbd badge to match the active profile. */
  syncProfileKeys(keys: {
    trench: string;
    beacon: string;
    arc: string;
    lever: string;
    bridge: string;
    deck: string;
    power: string;
    lean: string;
    groups: [string, string, string];
    slots: [string, string, string, string, string];
  }): void {
    this.deckKey = keys.deck;
    this.powerKey = keys.power;
    this.groupKeys = keys.groups;
    this.slotKeys = keys.slots;
    const setKbd = (sel: string, val: string) => {
      const kbd = this.root.querySelector<HTMLElement>(`${sel} kbd`);
      if (kbd && kbd.textContent !== val) kbd.textContent = val;
    };
    setKbd('#trench-toggle', keys.trench);
    setKbd('#beacon-arm', keys.beacon);
    setKbd('#arc-draw', keys.arc);
    setKbd('#doctrine-lever', keys.lever);
    setKbd('#tether-bridge', keys.bridge);
    setKbd('#level-focus', keys.deck);
    setKbd('#doctrine-power', keys.power);
    setKbd('#lean-step', keys.lean);
    this.lastGroupsKey = '';
    this.lastDockKey = '';
  }

  private lastMinimapDrawn = false;
  get minimapDirty(): boolean {
    return this.lastMinimapDrawn;
  }
  private vrButtons: ButtonBox[] = [];
  private vrCtx: CanvasRenderingContext2D | null;
  private bannerShown = false;
  private bannerInspect = false;
  private lastStocksHtml = '';
  private lastStockInts: { shard: number; flux: number; cinder: number } | null = null;
  private stockFlash: { shard: number; flux: number; cinder: number } = { shard: 0, flux: 0, cinder: 0 };
  private lastMatchStatusKey = '';
  private matchStatusEl!: HTMLElement;
  private helpCollapsed = true;
  private lastSelectionHtml = '';
  private lastBackendText = '';
  private lastDockKey = '';
  private lastGroupsKey = '';
  private lastIntentKey = '';
  private lastHelpHtml = '';
  private lastWristKey = '';
  private minimapFogSerial = -1;
  private minimapBase: ImageData | null = null;
  private minimapBgCanvas: HTMLCanvasElement;
  private minimapBgCtx: CanvasRenderingContext2D | null;
  private lastMinimapAt = -1000;
  private relicAlertEl: HTMLElement;
  private activeRelicPos: { x: number; z: number } | null = null;
  private lastRelicAlertKey = '';
  private helpEl: HTMLElement;
  private dockEl: HTMLElement;
  private drillEl: HTMLElement;
  private queueEl: HTMLElement;
  private lastQueueKey = '';
  private groupsEl: HTMLElement;
  private intentEl: HTMLElement;
  private liveryColors: [string, string] = [GUILD_LIVERIES.sunburst.color, GUILD_LIVERIES.amethyst.color];

  setLiveries(lumen: GuildLivery, umbra: GuildLivery, playerFaction: PlayerFactionId = 'redline'): void {
    this.liveryColors = [lumen.color, umbra.color];
    this.root.style.setProperty('--lumen', lumen.color);
    this.root.style.setProperty('--umbra', umbra.color);
    const sub = this.root.querySelector('.subtitle');
    const factionLabel = playerFaction === 'aegis' ? 'Aegis Wardens' : 'Redline Corps';
    if (sub) sub.textContent = `${factionLabel} · ${lumen.name}`;
  }

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.id = 'hud';
    this.root.innerHTML = `
      <header class="topbar">
        <div class="crest" aria-hidden="true"></div>
        <div class="brand-copy">
          <div class="title">Shattered Frontier</div>
          <div class="subtitle">Redline Corps</div>
        </div>
        <div class="stocks" id="stocks"></div>
        <button type="button" id="coach-skip" data-testid="coach-skip" class="hidden">Skip tip</button>
        <button type="button" id="match-pause" data-testid="match-pause" title="Pause / Resume">${hudIcon('pause', 'sf-ico sm')} <span>Pause</span></button>
        <button type="button" id="open-controls" data-testid="open-controls" title="Open Menu">${hudIcon('menu', 'sf-ico sm')} <span>Menu</span></button>
        <div class="backend hidden" id="backend"></div>
        <button type="button" id="pause-match" class="pause hidden">Training pauses match</button>
      </header>
      <div id="toast" class="toast"></div>
      <div class="phase2-rail" id="phase2-rail">
        <div class="rail-cluster rail-tools">
          <button type="button" id="trench-toggle" data-testid="trench-toggle">${hudIcon('trench', 'sf-ico sm')}<span>Trench</span> <kbd>Y</kbd></button>
          <button type="button" id="ops-toggle" data-testid="ops-toggle" class="ops-toggle" aria-expanded="false">${hudIcon('tools', 'sf-ico sm')}<span>Ops ▾</span></button>
          <button type="button" id="beacon-arm" data-testid="beacon-arm" class="ops-secondary">${hudIcon('beacon', 'sf-ico sm')}<span>Beacon</span> <kbd>O</kbd></button>
          <button type="button" id="arc-draw" data-testid="arc-draw" class="ops-secondary">${hudIcon('arc', 'sf-ico sm')}<span>Arc</span> <kbd>U</kbd></button>
          <button type="button" id="doctrine-lever" data-testid="doctrine-lever" class="ops-secondary">${hudIcon('tools', 'sf-ico sm')}<span>Lever</span> <kbd>K</kbd></button>
          <button type="button" id="tether-bridge" data-testid="tether-bridge" class="ops-secondary">${hudIcon('bridge', 'sf-ico sm')}<span>Bridge</span> <kbd>J</kbd></button>
          <button type="button" id="level-focus" data-testid="level-focus" class="ops-secondary">${hudIcon('deck', 'sf-ico sm')}<span>Deck</span> <kbd>Tab</kbd></button>
        </div>
        <div class="rail-cluster rail-fp" aria-label="First-person weapons and doctrine power">
          <button type="button" id="fp-orbital" data-testid="fp-orbital" class="ops-secondary ops-fp">${hudIcon('orbital', 'sf-ico sm')}<span>Orbital</span></button>
          <button type="button" id="fp-laser" data-testid="fp-laser" class="ops-secondary ops-fp">${hudIcon('laser', 'sf-ico sm')}<span>Laser</span></button>
          <button type="button" id="fp-mortar" data-testid="fp-mortar" class="ops-secondary ops-fp">${hudIcon('mortar', 'sf-ico sm')}<span>Mortar</span></button>
          <button type="button" id="doctrine-power" data-testid="doctrine-power" class="power-locked ops-fp">${hudIcon('power', 'sf-ico sm')}<span>Power</span> <kbd>R</kbd></button>
        </div>
      </div>
      <button type="button" id="alert-look" data-testid="alert-look" class="alert-look hidden">Look — claim under fire <kbd>L</kbd></button>
      <div id="banner" class="banner hidden"></div>
      <aside class="side">
        <div id="match-status" data-testid="match-status" class="match-status"></div>
        <canvas id="minimap" width="168" height="168" title="Left-click: pan · Right-click: order"></canvas>
        <button type="button" id="lean-step" data-testid="lean-step">Lean <kbd>G</kbd></button>
        <button type="button" id="relic-alert" data-testid="relic-alert" class="relic-alert hidden"></button>
        <div id="selection" class="selection">Select the Command Rig to make a Rigger.</div>
        <div id="trainbar" class="trainbar">
          <div id="drillbar"></div>
        </div>
      </aside>
      <div class="help-wrap">
        <button type="button" id="help-toggle" data-testid="help-toggle" class="help-toggle is-collapsed" title="Toggle control hints" aria-expanded="false">${hudIcon('help', 'sf-ico sm')}</button>
        <div class="help collapsed" id="help"></div>
      </div>
      <div class="bottom-bar">
        <div id="queue-strip" class="queue-strip hidden" data-testid="queue-strip"></div>
        <div class="intent-pill hidden" id="intent-pill"></div>
        <div class="groups-row" id="groups-row"></div>
        <footer class="dock" id="dock"></footer>
      </div>
      <div id="coach" data-testid="coach" class="coach hidden"></div>
      <div id="marquee" class="marquee"></div>
      <div id="drill" class="drill hidden"></div>
      <div id="scene-chrome" class="scene-chrome hidden">
        <button type="button" id="scene-exit" data-testid="scene-exit">Exit</button>
        <button type="button" id="example-toggle">Skip example</button>
        <button type="button" id="scene-start">Start</button>
      </div>
    `;
    parent.appendChild(this.root);
    this.rimEl = document.createElement('div');
    this.rimEl.id = 'haptic-rim';
    parent.appendChild(this.rimEl);
    this.toastEl = this.root.querySelector('#toast') as HTMLElement;
    this.matchStatusEl = this.root.querySelector('#match-status') as HTMLElement;
    this.alertEl = this.root.querySelector('#alert-look') as HTMLButtonElement;
    this.coachEl = this.root.querySelector('#coach') as HTMLElement;
    this.coachSkip = this.root.querySelector('#coach-skip') as HTMLButtonElement;
    this.trialEl = document.createElement('div');
    this.trialEl.className = 'trial-panel hidden';
    this.trialEl.dataset.testid = 'trial-objectives';
    this.root.appendChild(this.trialEl);
    this.coachSkip.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.coachSkip.blur();
      this.onCoachSkip();
    });
    this.alertEl.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.alertEl.blur();
      this.onAction('alert.look');
    });
    this.banner = this.root.querySelector('#banner') as HTMLElement;
    this.selectionEl = this.root.querySelector('#selection') as HTMLElement;
    this.selectionEl.addEventListener('click', (ev) => {
      const tile = (ev.target as HTMLElement).closest<HTMLElement>('[data-select-kind]');
      if (!tile) return;
      ev.stopPropagation();
      const kind = tile.dataset.selectKind as UnitKind;
      this.onSelectFilter(kind, ev.shiftKey);
    });
    this.root.querySelector('#stocks')?.addEventListener('click', (ev) => {
      const idleBtn = (ev.target as HTMLElement).closest<HTMLElement>('[data-action="select.idle"]');
      if (!idleBtn) return;
      ev.stopPropagation();
      this.onAction('select.idle');
    });
    this.helpEl = this.root.querySelector('#help') as HTMLElement;
    const helpToggle = this.root.querySelector<HTMLButtonElement>('#help-toggle');
    helpToggle?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      helpToggle.blur();
      this.helpCollapsed = !this.helpCollapsed;
      this.helpEl.classList.toggle('collapsed', this.helpCollapsed);
      helpToggle.classList.toggle('is-collapsed', this.helpCollapsed);
      helpToggle.setAttribute('aria-expanded', this.helpCollapsed ? 'false' : 'true');
    });
    this.dockEl = this.root.querySelector('#dock') as HTMLElement;
    this.drillEl = this.root.querySelector('#drillbar') as HTMLElement;
    this.queueEl = this.root.querySelector('#queue-strip') as HTMLElement;
    this.groupsEl = this.root.querySelector('#groups-row') as HTMLElement;
    this.intentEl = this.root.querySelector('#intent-pill') as HTMLElement;
    this.relicAlertEl = this.root.querySelector('#relic-alert') as HTMLElement;
    this.minimap = this.root.querySelector('#minimap') as HTMLCanvasElement;
    this.minimap.dataset.testid = 'minimap';
    this.vrCanvas = document.createElement('canvas');
    this.vrCanvas.width = 512;
    this.vrCanvas.height = 512;
    this.vrCtx = this.vrCanvas.getContext('2d');
    this.minimapBgCanvas = document.createElement('canvas');
    this.minimapBgCanvas.width = this.minimap.width;
    this.minimapBgCanvas.height = this.minimap.height;
    this.minimapBgCtx = this.minimapBgCanvas.getContext('2d');
    this.root.querySelector('#example-toggle')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      (ev.currentTarget as HTMLButtonElement).blur();
      this.onToggleExample();
    });
    this.root.querySelector('#scene-start')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      (ev.currentTarget as HTMLButtonElement).blur();
      this.onSceneStart();
    });
    this.root.querySelector('#scene-exit')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      (ev.currentTarget as HTMLButtonElement).blur();
      this.onSceneExit();
    });
    this.root.querySelector('#pause-match')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      (ev.currentTarget as HTMLButtonElement).blur();
      this.onTogglePause();
    });
    this.root.querySelector('#lean-step')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      (ev.currentTarget as HTMLButtonElement).blur();
      this.onAction('table.tilt.step');
    });
    const phase2Rail = this.root.querySelector<HTMLElement>('#phase2-rail');
    const opsToggle = this.root.querySelector<HTMLButtonElement>('#ops-toggle');
    const setOpsOpen = (open: boolean) => {
      phase2Rail?.classList.toggle('ops-open', open);
      if (opsToggle) {
        opsToggle.innerHTML = open
          ? `${hudIcon('cancel', 'sf-ico sm')}<span>Ops ✕</span>`
          : `${hudIcon('tools', 'sf-ico sm')}<span>Ops ▾</span>`;
        opsToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      }
    };
    if (opsToggle) {
      opsToggle.addEventListener('click', (ev) => {
        ev.stopPropagation();
        opsToggle.blur();
        setOpsOpen(!phase2Rail?.classList.contains('ops-open'));
      });
    }
    const phase2 = (id: string, action: HudAction, secondary = false) => {
      this.root.querySelector(id)?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        (ev.currentTarget as HTMLButtonElement).blur();
        if (secondary) setOpsOpen(false);
        this.onAction(action);
      });
    };
    phase2('#beacon-arm', 'drop.beacon', true);
    phase2('#trench-toggle', 'camera.trench');
    phase2('#arc-draw', 'order.arc', true);
    phase2('#doctrine-lever', 'doctrine.lever', true);
    phase2('#tether-bridge', 'tether.bridge', true);
    phase2('#level-focus', 'level.focus', true);
    phase2('#doctrine-power', 'doctrine.power');
    phase2('#fp-orbital', 'fp.orbital');
    phase2('#fp-laser', 'fp.laser');
    phase2('#fp-mortar', 'fp.mortar');
    this.root.querySelector('#open-controls')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      (ev.currentTarget as HTMLButtonElement).blur();
      this.onAction('menu.toggle');
    });
    this.freezeBtn = this.root.querySelector('#match-pause') as HTMLButtonElement;
    this.freezeBtn?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.freezeBtn.blur();
      this.onAction('match.pause');
    });
    this.minimap.addEventListener('contextmenu', (ev) => ev.preventDefault());
    this.minimap.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      const rect = this.minimap.getBoundingClientRect();
      const u = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      const v = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
      if (ev.button === 2) {
        ev.preventDefault();
        this.onMinimapOrder(u * this.mapW, v * this.mapH, ev.shiftKey);
      } else {
        this.onMinimap(u * this.mapW, v * this.mapH);
      }
    });
    this.relicAlertEl.addEventListener('click', (ev) => {
      ev.stopPropagation();
      (ev.currentTarget as HTMLButtonElement).blur();
      if (this.activeRelicPos) this.onMinimap(this.activeRelicPos.x, this.activeRelicPos.z);
    });
    this.queueEl.addEventListener('click', (ev) => {
      const target = (ev.target as HTMLElement).closest<HTMLElement>('[data-action="queue.cancel"]');
      if (!target) return;
      ev.stopPropagation();
      const raw = target.dataset.queueIndex;
      const idx = raw !== undefined ? Number(raw) : undefined;
      this.onCancelQueue(idx !== undefined && Number.isFinite(idx) ? idx : undefined);
    });
  }

  setVr(active: boolean): void {
    this.root.classList.toggle('vr', active);
    this.lastWristKey = '';
  }

  setSandbox(active: boolean): void {
    this.root.classList.toggle('sandbox', active);
  }

  setMatchPaused(paused: boolean): void {
    this.matchPaused = paused;
    if (this.freezeBtn) {
      this.freezeBtn.innerHTML = paused
        ? `${hudIcon('play', 'sf-ico sm')} <span>Resume</span>`
        : `${hudIcon('pause', 'sf-ico sm')} <span>Pause</span>`;
      this.freezeBtn.classList.toggle('active', paused);
    }
  }

  setPause(pauseMatch: boolean): void {
    const button = this.root.querySelector('#pause-match');
    if (!button) return;
    button.textContent = pauseMatch ? 'Training pauses match' : 'Training: match runs';
    button.classList.toggle('running', !pauseMatch);
  }

  setSceneChrome(chrome: { phase: string; showExample: boolean } | null): void {
    this.root.classList.toggle('drilling', !!chrome);
    const root = this.root.querySelector('#scene-chrome');
    const toggle = this.root.querySelector('#example-toggle');
    const start = this.root.querySelector('#scene-start');
    if (!root || !toggle || !start) return;
    if (!chrome) {
      root.classList.add('hidden');
      return;
    }
    root.classList.remove('hidden');
    toggle.textContent = chrome.showExample ? 'Skip example' : 'Show example';
    start.classList.toggle('hidden', chrome.phase !== 'intro');
  }

  setDrill(text: string | null): void {
    const el = this.root.querySelector('#drill');
    if (!el) return;
    if (!text) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    el.textContent = text;
  }

  setContact(active: boolean, hint = 'L', mark: { x: number; z: number } | null = null): void {
    const next = active && mark ? mark : null;
    const moved = next?.x !== this.contactMark?.x || next?.z !== this.contactMark?.z;
    this.contactLive = active;
    this.contactMark = next;
    if (moved) this.lastMinimapAt = -1000;
    this.alertEl.classList.toggle('hidden', !active);
    const kbd = this.alertEl.querySelector('kbd');
    if (kbd) kbd.textContent = hint;
  }

  setNextTrial(title: string | null): void {
    this.nextTrialTitle = title;
  }

  setTrial(view: { title: string; objectives: { id: string; label: string; done: boolean }[] } | null): void {
    if (!view) {
      if (this.lastTrialKey !== '') {
        this.lastTrialKey = '';
        this.trialView = null;
        this.lastWristKey = '';
        this.trialEl.classList.add('hidden');
        this.trialEl.replaceChildren();
      }
      return;
    }
    const key = `${view.title}|${view.objectives.map((o) => `${o.id}:${o.done ? 1 : 0}`).join(',')}`;
    if (key === this.lastTrialKey) return;
    this.lastTrialKey = key;
    this.trialView = view;
    this.lastWristKey = '';
    this.trialEl.classList.remove('hidden');
    const items = view.objectives
      .map((o) => `<li class="${o.done ? 'done' : 'todo'}">${o.done ? '✓' : '○'} ${o.label}</li>`)
      .join('');
    this.trialEl.innerHTML = `<h4>${view.title}</h4><ul>${items}</ul>`;
  }

  setCoach(text: string | null): void {
    this.coachLive = !!text;
    if (!text) {
      this.coachEl.classList.add('hidden');
      this.coachSkip.classList.add('hidden');
      this.coachEl.textContent = '';
      return;
    }
    if (this.coachEl.textContent !== text) this.coachEl.textContent = text;
    this.coachEl.classList.remove('hidden');
    this.coachSkip.classList.remove('hidden');
  }

  flashRim(): void {
    this.rimEl.classList.add('on');
    window.clearTimeout(this.rimTimer);
    this.rimTimer = window.setTimeout(() => this.rimEl.classList.remove('on'), 4200);
  }

  toast(message: string): void {
    const now = performance.now();
    this.toastText = message;
    const tone: 'info' | 'good' | 'warn' =
      /cannot|blocked|need|full|insufficient|under attack|lost|breach|\bno\s|\blow\s/i.test(message)
        ? 'warn'
        : /ready|cleared|uncovered|completed|claimed|woke|linked|built|victory|surge|restored/i.test(message)
          ? 'good'
          : 'info';
    const last = this.toasts[this.toasts.length - 1];
    if (last && last.text === message && last.expiresAt > now) {
      last.count += 1;
      last.expiresAt = now + 3200;
    } else {
      this.toasts.push({ id: this.nextToastId++, text: message, count: 1, tone, expiresAt: now + 3200 });
      while (this.toasts.length > 5) this.toasts.shift();
    }
    this.syncToasts(now);
  }

  private syncToasts(now: number): void {
    while (this.toasts.length > 0 && now >= this.toasts[0].expiresAt) {
      this.toasts.shift();
    }
    if (!this.toasts.length) {
      this.toastText = '';
    } else {
      this.toastText = this.toasts[this.toasts.length - 1].text;
    }
    const sig = this.toasts.map((t) => `${t.id}:${t.count}`).join('|');
    if (sig === this.lastToastSig) return;
    this.lastToastSig = sig;
    if (!this.toasts.length) {
      this.toastEl.classList.remove('show');
      this.toastEl.replaceChildren();
      return;
    }
    this.toastEl.classList.add('show');
    this.toastEl.innerHTML = this.toasts
      .map((t) => {
        const safe = t.text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch));
        return `<div class="toast-item toast-${t.tone}" data-testid="toast-item"><span>${safe}</span>${t.count > 1 ? `<b>×${t.count}</b>` : ''}</div>`;
      })
      .join('');
  }

  setHints(hints: Partial<Record<HudAction, string>>): void {
    this.hints = hints;
    this.root.querySelectorAll<HTMLButtonElement>('.cmd').forEach((button) => {
      const id = button.dataset.action as HudAction | undefined;
      const kbd = button.querySelector('kbd');
      if (id && kbd && hints[id]) kbd.textContent = hints[id];
    });
  }

  marquee(rect: { x: number; y: number; w: number; h: number } | null): void {
    const el = this.root.querySelector('#marquee') as HTMLElement;
    if (!rect || rect.w < 2 || rect.h < 2) {
      el.style.display = 'none';
      return;
    }
    el.style.display = 'block';
    el.style.left = `${rect.x}px`;
    el.style.top = `${rect.y}px`;
    el.style.width = `${rect.w}px`;
    el.style.height = `${rect.h}px`;
  }

  update(
    sim: Simulation,
    selected: ReadonlySet<number>,
    backend: string,
    presenting = false,
    wristHover: { u: number; v: number } | null = null,
    contextView?: HudContextView,
    fieldTarget: FieldDrillTarget | null = null,
    pointedHall: Building | null = null,
    camView?: { x: number; z: number; span: number },
  ): boolean {
    this.syncToasts(performance.now());
    const ctxView = contextView ?? {
      menu: buildContextCommands(sim, selected, false, null),
      groups: [0, 0, 0] as [number, number, number],
      hoverIntent: null,
    };
    this.mapW = sim.map.w;
    this.mapH = sim.map.h;
    const stock = sim.players[0];
    const crew = `${sim.crewUsed(0)}/${sim.crewMax(0)}`;
    const capTitle = `Units ${sim.unitUsed(0)}/${MAX_UNITS_PER_PLAYER} · Buildings ${sim.buildingCount(0)}/${MAX_BUILDINGS_PER_PLAYER}`;
    let boosts = '';
    for (let i = 0; i < sim.buildings.length; i++) {
      const b = sim.buildings[i];
      if (b.owner === 0 && b.alive && b.boostLeft > 0) {
        boosts += `<span class="boost"><i class="glyph ${boostGlyph(b.kind)}"></i> ${BUILDING_STATS[b.kind].label} ${Math.round(b.boostMag * 100)}%</span>`;
      }
    }
    let idleCount = 0;
    let combatCount = 0;
    for (let i = 0; i < sim.units.length; i++) {
      const u = sim.units[i];
      if (!u.alive || u.owner !== 0) continue;
      if (u.kind === 'courier') {
        if (!u.order && !u.hold && !u.carry) idleCount++;
      } else {
        combatCount++;
      }
    }
    const waveBadge = sim.boardTwist === 'endless-waves'
      ? `<span class="idle-count" data-testid="holdout-wave">Wave ${sim.holdoutWave}</span>`
      : '';
    const idleBadge = idleCount > 0
      ? `<button type="button" class="idle-count idle-pulse" data-action="select.idle" title="Click to select idle Riggers">${idleCount} idle</button>`
      : '';
    const sShard = Math.floor(stock.shard);
    const sFlux = Math.floor(stock.flux);
    const sCinder = Math.floor(stock.cinder);
    const prismVal = Math.floor(stock.prism);
    const geodeVal = Math.floor(stock.geode);
    const nowMs = performance.now();
    if (this.lastStockInts) {
      if (sShard !== this.lastStockInts.shard) this.stockFlash.shard = sShard > this.lastStockInts.shard ? nowMs + 600 : -(nowMs + 600);
      if (sFlux !== this.lastStockInts.flux) this.stockFlash.flux = sFlux > this.lastStockInts.flux ? nowMs + 600 : -(nowMs + 600);
      if (sCinder !== this.lastStockInts.cinder) this.stockFlash.cinder = sCinder > this.lastStockInts.cinder ? nowMs + 600 : -(nowMs + 600);
    }
    this.lastStockInts = { shard: sShard, flux: sFlux, cinder: sCinder };
    const flashCls = (ts: number) => {
      if (ts > nowMs) return ' delta-up';
      if (ts < -nowMs) return ' delta-down';
      return '';
    };
    const stocksHtml = `
      <span class="stk stk-shard${flashCls(this.stockFlash.shard)}">${hudIcon('shard', 'sf-ico xs')} ${RESOURCE_LABEL.shard} <b>${sShard}</b></span>
      <span class="stk stk-flux${flashCls(this.stockFlash.flux)}">${hudIcon('flux', 'sf-ico xs')} ${RESOURCE_LABEL.flux} <b>${sFlux}</b></span>
      <span class="stk stk-cinder${flashCls(this.stockFlash.cinder)}">${hudIcon('cinder', 'sf-ico xs')} ${RESOURCE_LABEL.cinder} <b>${sCinder}</b></span>
      <span class="stk stk-prism${prismVal === 0 ? ' zero-relic' : ''}">${hudIcon('prism', 'sf-ico xs')} ${RESOURCE_LABEL.prism} <b>${prismVal}</b></span>
      <span class="stk stk-geode${geodeVal === 0 ? ' zero-relic' : ''}">${hudIcon('geode', 'sf-ico xs')} ${RESOURCE_LABEL.geode} <b>${geodeVal}</b></span>
      <span class="stk stk-crew" title="${capTitle}">${hudIcon('crew', 'sf-ico xs')} Crew <b>${crew}</b></span>${waveBadge}${idleBadge}${boosts}`;
    if (stocksHtml !== this.lastStocksHtml) {
      this.lastStocksHtml = stocksHtml;
      (this.root.querySelector('#stocks') as HTMLElement).innerHTML = stocksHtml;
    }
    // Center-top Match Timer & Sun Obelisk Control Bar
    const ob = sim.obelisk;
    const mMin = Math.floor(sim.time / 60);
    const mSec = Math.floor(sim.time % 60);
    const obCharge = Math.max(-100, Math.min(100, Math.round(ob.charge)));
    const obPct = Math.round((obCharge + 100) / 2);
    const obOwnerLabel = ob.contested ? 'Contested' : ob.owner === 0 ? 'Yours' : ob.owner === 1 ? 'Rival' : 'Neutral';
    const obColor = ob.contested ? '#ff7a6b' : ob.owner === 0 ? this.liveryColors[0] : ob.owner === 1 ? this.liveryColors[1] : '#9fb0c4';
    const statusKey = `${mMin}:${mSec}|${obOwnerLabel}|${Math.round(obPct / 2)}`;
    if (statusKey !== this.lastMatchStatusKey) {
      this.lastMatchStatusKey = statusKey;
      this.matchStatusEl.innerHTML = `<span class="ms-time">${mMin}:${String(mSec).padStart(2, '0')}</span><span class="ms-sep"></span><span class="ms-ob${ob.contested ? ' contested' : ''}" title="Sun Obelisk control">${hudIcon('obelisk', 'sf-ico xs')} <span>${obOwnerLabel}</span><i class="ms-bar"><i style="width:${obPct}%;background:${obColor}"></i></i></span>`;
    }
    let relicCount = 0;
    let latestRelic = null as (typeof sim.nodes)[number] | null;
    for (let i = 0; i < sim.nodes.length; i++) {
      const n = sim.nodes[i];
      if (n.amount > 0 && isRelicKind(n.kind)) {
        relicCount++;
        latestRelic = n;
      }
    }
    this.activeRelicPos = latestRelic ? { x: latestRelic.cx + 1, z: latestRelic.cz + 1 } : null;
    const relicAlertKey = latestRelic ? `${latestRelic.id}:${relicCount}` : '';
    if (relicAlertKey !== this.lastRelicAlertKey) {
      this.lastRelicAlertKey = relicAlertKey;
      if (latestRelic) {
        this.relicAlertEl.textContent =
          relicCount > 1
            ? `◆ ${RESOURCE_LABEL[latestRelic.kind]} (+${relicCount - 1}) · Focus`
            : `◆ ${RESOURCE_LABEL[latestRelic.kind]} on mesa · Focus`;
        this.relicAlertEl.classList.remove('hidden');
      } else {
        this.relicAlertEl.classList.add('hidden');
      }
    }
    const backendText = backend === 'wasm' ? 'navigator · wasm' : 'navigator · js';
    if (backendText !== this.lastBackendText) {
      this.lastBackendText = backendText;
      (this.root.querySelector('#backend') as HTMLElement).textContent = backendText;
    }
    const powerBtn = this.root.querySelector<HTMLButtonElement>('#doctrine-power');
    powerBtn?.classList.toggle('power-locked', sim.kilnOf(0) === null);
    this.selectionEl.classList.toggle('selection-empty', selected.size === 0);
    const selectionHtml = describeSelection(sim, selected);
    if (selectionHtml !== this.lastSelectionHtml) {
      this.lastSelectionHtml = selectionHtml;
      this.selectionEl.innerHTML = selectionHtml;
    }
    this.syncDock(ctxView.menu, stock);
    this.syncQueue(sim, selected);
    this.syncGroups(ctxView.groups, selected.size > 0, idleCount, combatCount);
    this.syncIntent(ctxView.hoverIntent);
    this.syncHelp(ctxView.menu.help);
    this.syncTrain(sim, selected, fieldTarget);
    this.lastMinimapDrawn = this.drawMinimap(sim, selected, camView);
    const wristDirty = presenting ? this.drawWrist(sim, selected, backend, wristHover, ctxView, fieldTarget, pointedHall, idleCount, combatCount) : false;
    if (sim.winner === null) {
      this.banner.classList.add('hidden');
      this.banner.classList.remove('inspecting');
      this.bannerShown = false;
      this.bannerInspect = false;
      return wristDirty;
    }
    if (this.bannerShown) return wristDirty;
    this.bannerShown = true;
    this.bannerInspect = false;
    this.banner.classList.remove('hidden', 'inspecting');
    const won = sim.winner === 0;
    const mins = Math.floor(sim.time / 60);
    const secs = Math.floor(sim.time % 60);
    const standing = sim.units.filter((u) => u.alive && u.owner === 0).length;
    const renderBanner = () => {
      if (this.bannerInspect) {
        this.banner.classList.add('inspecting');
        this.banner.innerHTML = `<div style="position:fixed;right:20px;bottom:20px;display:flex;align-items:center;gap:10px;padding:8px 12px;border-radius:10px;border:1px solid rgba(227,155,58,0.65);background:rgba(14,17,22,0.92);color:#f4efe4;font:600 12px system-ui,sans-serif;pointer-events:auto;">
          <span>${won ? 'Victory' : 'Defeat'} · ${mins}:${String(secs).padStart(2, '0')} · ${sim.stats.drillsCompleted} drills</span>
          <button type="button" class="inspect-return" data-testid="show-summary" style="padding:6px 12px;border-radius:7px;border:1px solid #e39b3a;background:#2a2218;color:#f0c27a;font:700 12px system-ui,sans-serif;cursor:pointer;">Show Match Summary</button>
        </div>`;
        this.banner.querySelector('[data-testid="show-summary"]')?.addEventListener('click', () => {
          this.bannerInspect = false;
          renderBanner();
        });
        return;
      }
      this.banner.classList.remove('inspecting');
      const battleTitle = won
        ? sim.stats.drillsCompleted >= 3
          ? 'Frontier Marshal'
          : sim.stats.relicsClaimed[0] >= 2
            ? 'Relic Commander'
            : sim.time < 240
              ? 'Swift Victory'
              : 'Mesa Claimed'
        : 'Hard-Fought Stand';
      const nextTrialBtn =
        won && this.nextTrialTitle
          ? `<button type="button" class="primary" data-testid="next-trial">Next Trial →</button>`
          : '';
      this.banner.innerHTML = `
      <div class="banner-card">
        <div class="banner-badge ${won ? 'won' : 'lost'}">${won ? 'VICTORY' : 'DEFEAT'}</div>
        <h2>${won ? 'The shard is yours' : 'Command Rig shattered'}</h2>
        <p>${battleTitle} · ${won ? 'The rival claim is broken.' : 'Redline Corps lost the Command Rig.'}</p>
        <div class="banner-stats">
          <span>Time <b>${mins}:${String(secs).padStart(2, '0')}</b></span>
          ${sim.boardTwist === 'endless-waves' ? `<span>Waves Survived <b>${sim.holdoutWave}</b></span>` : ''}
          <span>Trained <b>${sim.stats.unitsTrained[0]}</b></span>
          <span>Standing <b>${standing}</b></span>
          <span>Relics <b>${sim.stats.relicsClaimed[0]}</b></span>
          <span>Obelisk <b>${sim.stats.obeliskSurges[0]}</b></span>
          <span>Drills <b>${sim.stats.drillsCompleted}</b></span>
          <span>Features <b>${sim.stats.featuresClaimed[0]}</b></span>
        </div>
        ${buildSparklineSvg(sim.timeline, this.liveryColors[0], this.liveryColors[1], sim.milestones, factionShort(0, sim.rival, sim.playerFaction), factionShort(1, sim.rival, sim.playerFaction))}
        <div class="banner-actions">
          ${nextTrialBtn}
          <button type="button" data-testid="restart" data-action="match.restart">Rematch</button>
          <button type="button" data-testid="next-map" data-action="match.nextMap">Next Map</button>
          <button type="button" data-testid="banner-main-menu">Main Menu</button>
          <button type="button" data-testid="inspect-board">Inspect Board</button>
          <button type="button" data-testid="copy-seed-link">Copy Link</button>
        </div>
      </div>`;
      this.banner.querySelector('[data-testid="next-trial"]')?.addEventListener('click', () => this.onNextTrial(), { once: true });
      this.banner.querySelector('[data-action="match.restart"]')?.addEventListener('click', () => this.onAction('match.restart'), { once: true });
      this.banner.querySelector('[data-action="match.nextMap"]')?.addEventListener('click', () => this.onAction('match.nextMap'), { once: true });
      this.banner.querySelector('[data-testid="banner-main-menu"]')?.addEventListener('click', () => this.onMainMenu(), { once: true });
      this.banner.querySelector('[data-testid="inspect-board"]')?.addEventListener('click', () => {
        this.bannerInspect = true;
        renderBanner();
      });
      this.banner.querySelector('[data-testid="copy-seed-link"]')?.addEventListener('click', () => {
        this.onCopySeedLink();
      });
    };
    renderBanner();
    return wristDirty;
  }

  get wristButtons(): readonly ButtonBox[] {
    return this.vrButtons;
  }

  /** Hall-drill chips painted under the wrist slots. Ids are scene ids, or `any`. */
  get trainButtons(): readonly { id: string; x: number; y: number; w: number; h: number }[] {
    return this.trainBoxes;
  }

  get isInspecting(): boolean {
    return this.bannerInspect;
  }

  hitVr(u: number, v: number): HudAction | null {
    const x = u * this.vrCanvas.width;
    const y = (1 - v) * this.vrCanvas.height;
    for (const button of this.vrButtons) {
      if (x >= button.x && y >= button.y && x <= button.x + button.w && y <= button.y + button.h) return button.id;
    }
    return null;
  }

  hitTrain(u: number, v: number): string | null {
    const x = u * this.vrCanvas.width;
    const y = (1 - v) * this.vrCanvas.height;
    for (const button of this.trainBoxes) {
      if (x >= button.x && y >= button.y && x <= button.x + button.w && y <= button.y + button.h) return button.id;
    }
    return null;
  }

  private syncTrain(sim: Simulation, selected: ReadonlySet<number>, fieldTarget: FieldDrillTarget | null = null): void {
    const bar = this.drillEl;
    if (!bar) return;
    const building = soleHall(sim, selected);
    const unfinished = !building ? unfinishedHall(sim, selected) : null;
    const assisting = unfinished ? sim.countAssistants(unfinished) : 0;
    const scenes = building ? scenesForBuilding(building.kind) : [];
    const fieldKey = fieldTarget ? `field:${fieldTarget.drillId}:${fieldTarget.targetKind}:${fieldTarget.targetId}:${Math.ceil(fieldTarget.cooldown)}` : '';
    const key = building
      ? `ready:${building.id}:${Math.ceil(building.boostCooldown)}`
      : unfinished
        ? `build:${unfinished.id}:${Math.ceil(unfinished.buildLeft)}:${assisting}`
        : fieldKey;
    if (key === this.trainKey) return;
    this.trainKey = key;
    bar.replaceChildren();
    if (unfinished) {
      const note = document.createElement('p');
      note.className = 'muted';
      note.textContent = `Under construction (${Math.ceil(unfinished.buildLeft)}s${assisting > 0 ? `, ${assisting} assisting` : ''}) — drill unlocks when ready.`;
      bar.appendChild(note);
      return;
    }
    if (!building && fieldTarget) {
      const head = document.createElement('p');
      head.className = 'muted';
      head.textContent = `Field op · ${fieldTarget.label}`;
      bar.appendChild(head);
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.testid = 'field-drill-btn';
      button.className = 'field-drill-btn';
      if (fieldTarget.cooldown > 0) {
        button.disabled = true;
        button.textContent = `${fieldTarget.title} (${Math.ceil(fieldTarget.cooldown)}s)`;
      } else {
        button.textContent = `⚡ ${fieldTarget.title} [T]`;
        button.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this.onTrain(`field:${fieldTarget.drillId}`);
        });
      }
      bar.appendChild(button);
      const meta = fieldDrillMeta(fieldTarget.drillId);
      if (meta?.rewardHint) {
        const reward = document.createElement('small');
        reward.className = 'field-reward';
        reward.textContent = meta.rewardHint;
        bar.appendChild(reward);
      }
      return;
    }
    if (!building) return;
    if (building.boostCooldown > 0) {
      const note = document.createElement('p');
      note.textContent = `Crew resting ${Math.ceil(building.boostCooldown)}s`;
      bar.appendChild(note);
      return;
    }
    const drillRecs = loadDrillRecords();
    const add = (id: string, label: string) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.scene = id;
      const rec = drillRecs[id];
      const mColor = rec ? medalColor(rec.medal) : '';
      if (mColor) {
        button.innerHTML = `${label} <span style="color:${mColor};" title="Best: ${rec.best} (${rec.medal})">★</span>`;
      } else {
        button.textContent = label;
      }
      button.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.onTrain(id);
      });
      bar.appendChild(button);
    };
    const head = document.createElement('p');
    head.className = 'muted';
    head.textContent = 'Hall drill';
    bar.appendChild(head);
    add('any', 'Drill');
    for (const scene of scenes) add(scene.id, scene.title);
  }

  private syncQueue(sim: Simulation, selected: ReadonlySet<number>): void {
    const hall = soleHall(sim, selected);
    const producing = hall && (hall.kind === 'foundry' || hall.kind === 'armory') ? hall : null;
    if (!producing || producing.queue.length === 0) {
      if (this.lastQueueKey !== '') {
        this.lastQueueKey = '';
        this.queueEl.classList.add('hidden');
        this.queueEl.replaceChildren();
      }
      return;
    }
    const queueKey = `${producing.id}|${producing.queue.map((item) => `${item.kind}:${Math.ceil(item.left)}`).join(',')}`;
    if (queueKey === this.lastQueueKey) return;
    this.lastQueueKey = queueKey;
    this.queueEl.classList.remove('hidden');

    // Group consecutive identical units into compact pills (clicking cancels the exact unit type).
    const groups: { kind: UnitKind; count: number; firstIndex: number; lastIndex: number; left: number }[] = [];
    producing.queue.forEach((item, index) => {
      const prev = groups[groups.length - 1];
      if (prev && prev.kind === item.kind) {
        prev.count += 1;
        prev.lastIndex = index;
      } else {
        groups.push({ kind: item.kind, count: 1, firstIndex: index, lastIndex: index, left: item.left });
      }
    });

    const parts = groups.map((g) => {
      const stat = UNIT_STATS[g.kind];
      const isHead = g.firstIndex === 0;
      const pct = Math.max(4, Math.min(100, Math.round((1 - g.left / stat.train) * 100)));
      return `<button type="button" class="qitem${isHead ? ' active' : ''}" data-action="queue.cancel" data-queue-index="${g.lastIndex}" data-testid="queue-item-${g.kind}" title="Click to cancel &amp; refund"><span>${stat.label}</span>${isHead ? ` <b>${Math.ceil(g.left)}s</b>` : ''}${g.count > 1 ? ` <em class="qcount">×${g.count}</em>` : ''} <span class="qx" aria-hidden="true">×</span>${isHead ? `<i class="qbar"><i style="width:${pct}%"></i></i>` : ''}</button>`;
    });
    this.queueEl.innerHTML = parts.join('');
  }

  private syncDock(menu: ContextMenuState, stock: Simulation['players'][0]): void {
    const subSig = menu.slots.map((s) => formatAffordableCost(s.sub, stock)).join('\x1f');
    const key = menu.slots.map((s) => `${s.id}:${s.label}:${s.why ?? ''}:${s.key}:${s.enabled}:${s.warn ? 1 : 0}`).join('|') + '|' + subSig;
    if (key === this.lastDockKey) return;
    this.lastDockKey = key;
    this.fillCommands(this.dockEl, menu.slots, 'dock', stock);
  }

  private fillCommands(parent: HTMLElement, slots: ContextMenuState['slots'], prefix: string, stock?: Simulation['players'][0]): void {
    if (prefix === 'dock') parent.replaceChildren();
    slots.forEach((slot, idx) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = slot.warn ? 'cmd warn' : 'cmd';
      if (!slot.enabled) el.classList.add('disabled');
      el.dataset.action = slot.id;
      el.dataset.testid = `${prefix}-${slot.id}`;
      el.disabled = !slot.enabled;
      const numKey = Number(slot.key);
      const liveSlotKey = numKey >= 1 && numKey <= 5 ? this.slotKeys[numKey - 1] : this.slotKeys[idx];
      const hint = this.hints[slot.id] ?? liveSlotKey ?? slot.key;
      const why = slot.why ? `<small class="why">${slot.why}</small>` : '';
      const badge = slot.badge ? `<i class="cmd-badge ${slot.badge.kind}" aria-hidden="true"></i>` : '';
      const subHtml = stock ? formatAffordableCost(slot.sub, stock) : slot.sub;
      const iconHtml = `<span class="cmd-ico">${hudIcon(actionIconKey(slot.id), 'sf-ico md')}</span>`;
      el.innerHTML = `${iconHtml}<div class="cmd-body"><span>${badge}${slot.label}</span><small>${subHtml}</small>${why}</div><kbd>${hint}</kbd>`;
      el.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.onAction(slot.id);
      });
      parent.appendChild(el);
    });
  }

  private syncGroups(groups: [number, number, number], hasSelection: boolean, idleCount = 0, combatCount = 0): void {
    const groupKeys = this.groupKeys;
    const key = `${groups.join(',')}:${hasSelection}:${idleCount}:${combatCount}:${groupKeys.join(',')}`;
    if (key === this.lastGroupsKey) return;
    this.lastGroupsKey = key;
    this.groupsEl.replaceChildren();
    groups.forEach((count, idx) => {
      const n = (idx + 1) as 1 | 2 | 3;
      const wrap = document.createElement('div');
      wrap.className = count > 0 ? 'group-pill-wrap' : 'group-pill-wrap empty-pill';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = count > 0 ? 'group-pill saved' : 'group-pill empty-pill';
      btn.dataset.testid = `group-${n}`;
      btn.title = count > 0 ? `Click or press ${groupKeys[idx]} to select group ${n}` : `Click or press ${groupKeys[idx]} to save current selection to group ${n}`;
      btn.innerHTML = count > 0
        ? `<b>G${n}</b> · ${count} <kbd>${groupKeys[idx]}</kbd>`
        : `<b>G${n}</b> + <kbd>${groupKeys[idx]}</kbd>`;
      btn.addEventListener('pointerdown', (ev) => ev.preventDefault());
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.onAction(`group.smart.${n}` as HudAction);
      });
      wrap.appendChild(btn);
      if (count > 0 && hasSelection) {
        const setBtn = document.createElement('button');
        setBtn.type = 'button';
        setBtn.className = 'group-save';
        setBtn.dataset.testid = `group-save-${n}`;
        setBtn.title = `Overwrite group ${n} with current selection`;
        setBtn.textContent = '↻';
        setBtn.addEventListener('pointerdown', (ev) => ev.preventDefault());
        setBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this.onAction(`group.save.${n}` as HudAction);
        });
        wrap.appendChild(setBtn);
      }
      this.groupsEl.appendChild(wrap);
    });
    const idleBtn = document.createElement('button');
    idleBtn.type = 'button';
    idleBtn.className = idleCount > 0 ? 'group-pill quick-idle alert' : 'group-pill quick-idle empty-pill';
    idleBtn.dataset.testid = 'quick-idle';
    idleBtn.title = 'Select idle Riggers';
    idleBtn.innerHTML = `<b>Idle</b> · ${idleCount}`;
    idleBtn.addEventListener('pointerdown', (ev) => ev.preventDefault());
    idleBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.onAction('select.idle');
    });
    this.groupsEl.appendChild(idleBtn);

    const armyBtn = document.createElement('button');
    armyBtn.type = 'button';
    armyBtn.className = combatCount > 0 ? 'group-pill quick-army saved' : 'group-pill quick-army empty-pill';
    armyBtn.dataset.testid = 'quick-army';
    armyBtn.title = 'Select all combat units';
    armyBtn.innerHTML = `<b>Army</b> · ${combatCount}`;
    armyBtn.addEventListener('pointerdown', (ev) => ev.preventDefault());
    armyBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.onAction('select.combat');
    });
    this.groupsEl.appendChild(armyBtn);
  }

  private syncIntent(intent: HoverIntent | null): void {
    const key = intent ? `${intent.tone}:${intent.label}` : '';
    if (key === this.lastIntentKey) return;
    this.lastIntentKey = key;
    if (!intent) {
      this.intentEl.className = 'intent-pill hidden';
      this.intentEl.textContent = '';
      return;
    }
    this.intentEl.className = `intent-pill tone-${intent.tone}`;
    this.intentEl.textContent = intent.label;
  }

  private touchUi = false;
  private static readonly TOUCH_HELP =
    '<b>Tap</b> select · <b>Drag</b> pan · <b>Pinch</b> zoom · <b>Hold</b> or <b>2-finger tap</b> command · <b>Hold + drag</b> box select · tap <b>Look</b> when the mesa flares';

  /** Phone wording for the help line and dock. */
  setTouch(on: boolean): void {
    if (this.touchUi === on) return;
    this.touchUi = on;
    this.lastHelpHtml = '';
  }

  private syncHelp(source: string): void {
    const html = this.touchUi ? Hud.TOUCH_HELP : source;
    if (html === this.lastHelpHtml) return;
    this.lastHelpHtml = html;
    this.helpEl.innerHTML = html;
  }

  private drawMinimap(
    sim: Simulation,
    selected: ReadonlySet<number>,
    camView?: { x: number; z: number; span: number },
  ): boolean {
    const ctx = this.minimap.getContext('2d');
    if (!ctx) return false;
    const w = this.minimap.width;
    const fogChanged = !this.minimapBase || this.minimapFogSerial !== sim.fogSerial;
    const now = performance.now();
    if (!fogChanged && now - this.lastMinimapAt < 90) return false;
    this.lastMinimapAt = now;
    if (fogChanged) {
      this.minimapFogSerial = sim.fogSerial;
      const mw = sim.map.w;
      const mh = sim.map.h;
      const fog = sim.fog[0];
      const img = this.minimapBase ?? ctx.createImageData(w, w);
      for (let y = 0; y < w; y++) {
        for (let x = 0; x < w; x++) {
          const gx = Math.min(mw - 1, Math.floor((x / w) * mw));
          const gz = Math.min(mh - 1, Math.floor((y / w) * mh));
          const cellIdx = gz * mw + gx;
          const state = fog[cellIdx];
          const surf = sim.map.surfaces[cellIdx] ?? 0;
          const o = (y * w + x) * 4;
          if (state === 0) {
            img.data[o] = 12;
            img.data[o + 1] = 14;
            img.data[o + 2] = 20;
          } else if (state === 1) {
            const lift = surf === SURFACE_CAUSEWAY ? 16 : surf === SURFACE_SCREE ? -10 : 0;
            img.data[o] = Math.max(0, Math.min(255, 48 + lift));
            img.data[o + 1] = Math.max(0, Math.min(255, 52 + lift));
            img.data[o + 2] = Math.max(0, Math.min(255, 46 + lift));
          } else if (surf === SURFACE_RESONANT) {
            img.data[o] = 126;
            img.data[o + 1] = 232;
            img.data[o + 2] = 224;
          } else {
            const lift = surf === SURFACE_CAUSEWAY ? 22 : surf === SURFACE_SCREE ? -34 : 0;
            img.data[o] = Math.max(0, Math.min(255, 186 + lift));
            img.data[o + 1] = Math.max(0, Math.min(255, 170 + lift));
            img.data[o + 2] = Math.max(0, Math.min(255, 130 + lift));
          }
          img.data[o + 3] = 255;
        }
      }
      this.minimapBase = img;
      this.minimapBgCtx?.putImageData(img, 0, 0);
    }
    ctx.drawImage(this.minimapBgCanvas, 0, 0);
    const mw = sim.map.w;
    const mh = sim.map.h;
    const dot = (x: number, z: number, color: string, r: number) => {
      ctx.fillStyle = color;
      ctx.fillRect((x / mw) * w - r, (z / mh) * w - r, r * 2, r * 2);
    };
    for (const node of sim.nodes) {
      if (node.amount <= 0) continue;
      if (isRelicKind(node.kind)) {
        const px = ((node.cx + 1) / mw) * w;
        const pz = ((node.cz + 1) / mh) * w;
        ctx.fillStyle = RESOURCE_COLOR[node.kind];
        ctx.beginPath();
        ctx.moveTo(px, pz - 5);
        ctx.lineTo(px + 5, pz);
        ctx.lineTo(px, pz + 5);
        ctx.lineTo(px - 5, pz);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.stroke();
        continue;
      }
      if (!sim.footprintExplored(0, node.cx, node.cz, 2, 2)) continue;
      dot(node.cx + 1, node.cz + 1, RESOURCE_COLOR[node.kind], 2);
    }
    for (const feat of sim.features) {
      if (!feat.active || !sim.footprintExplored(0, feat.cx, feat.cz, 1, 1)) continue;
      const fStyle = biomeFeatureStyle(sim.map.mapId, feat.kind);
      dot(feat.cx + 0.5, feat.cz + 0.5, fStyle.color, feat.kind === 'warden' ? 2.5 : 1.75);
    }
    for (const building of sim.buildings) {
      if (!building.alive) continue;
      if (building.owner !== 0 && !sim.ghosts.has(building.id)) continue;
      const stat = BUILDING_STATS[building.kind];
      dot(building.cx + stat.w / 2, building.cz + stat.h / 2, this.liveryColors[building.owner], 3);
    }
    for (const unit of sim.units) {
      if (!unit.alive) continue;
      if (unit.owner !== 0 && !sim.cellVisible(0, unit.x, unit.z)) continue;
      const idleCourier = unit.owner === 0 && unit.kind === 'courier' && !unit.order && !unit.hold && !unit.carry;
      dot(unit.x, unit.z, idleCourier ? '#ffe066' : this.liveryColors[unit.owner], idleCourier ? 2.5 : 1.5);
    }
    // Explored landmark field-drill sites (subtle amber hollow diamonds)
    for (const site of sim.map.sites.props) {
      if (!sim.footprintExplored(0, Math.floor(site.x), Math.floor(site.z), 1, 1)) continue;
      const sx = (site.x / mw) * w;
      const sz = (site.z / mh) * w;
      ctx.strokeStyle = 'rgba(240, 194, 122, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(sx, sz - 2.6);
      ctx.lineTo(sx + 2.6, sz);
      ctx.lineTo(sx, sz + 2.6);
      ctx.lineTo(sx - 2.6, sz);
      ctx.closePath();
      ctx.stroke();
    }
    // Resonant Glass Pad scouting perches (cyan diamond outlines once explored)
    for (const pad of sim.map.sites.resonantPads) {
      if (!sim.footprintExplored(0, Math.floor(pad.x - 1), Math.floor(pad.z - 1), 2, 2)) continue;
      const px = (pad.x / mw) * w;
      const pz = (pad.z / mh) * w;
      ctx.strokeStyle = '#7ef0e4';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px, pz - 4);
      ctx.lineTo(px + 4, pz);
      ctx.lineTo(px, pz + 4);
      ctx.lineTo(px - 4, pz);
      ctx.closePath();
      ctx.stroke();
    }
    // Central Sun Obelisk marker (ring + owner tint)
    {
      const ob = sim.obelisk;
      const ox = (ob.x / mw) * w;
      const oz = (ob.z / mh) * w;
      const obColor = ob.contested ? '#ff7a6b' : ob.owner === 0 ? this.liveryColors[0] : ob.owner === 1 ? this.liveryColors[1] : '#ffe066';
      ctx.strokeStyle = obColor;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(ox, oz, 5.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = obColor;
      ctx.fillRect(ox - 2, oz - 2, 4, 4);
    }
    // Active Scan Flares (revealed radar rings)
    for (const flare of sim.scanFlares) {
      if (flare.owner !== 0) continue;
      const fx = (flare.x / mw) * w;
      const fz = (flare.z / mh) * w;
      ctx.strokeStyle = 'rgba(255, 224, 102, 0.85)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(fx, fz, Math.max(2.5, (7.5 / mw) * w), 0, Math.PI * 2);
      ctx.stroke();
    }
    // Active Brood subterranean tunnels (glowing trail + pulsing breach diamond)
    for (const tunnel of sim.tunnels) {
      if (!tunnel.active) continue;
      const sx = (tunnel.startX / mw) * w;
      const sz = (tunnel.startZ / mh) * w;
      const tx = (tunnel.targetX / mw) * w;
      const tz = (tunnel.targetZ / mh) * w;
      const px = (tunnel.x / mw) * w;
      const pz = (tunnel.z / mh) * w;
      ctx.strokeStyle = 'rgba(69, 240, 134, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(sx, sz);
      ctx.lineTo(px, pz);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#45f086';
      ctx.beginPath();
      ctx.arc(px, pz, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#45f086';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(tx, tz - 5);
      ctx.lineTo(tx + 5, tz);
      ctx.lineTo(tx, tz + 5);
      ctx.lineTo(tx - 5, tz);
      ctx.closePath();
      ctx.stroke();
    }
    // Patrol loop lines for selected player units
    if (selected.size > 0) {
      ctx.strokeStyle = 'rgba(126, 240, 228, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([2, 2]);
      for (const id of selected) {
        const u = sim.unitById(id);
        if (!u || !u.alive || u.owner !== 0 || u.order?.type !== 'patrol') continue;
        ctx.beginPath();
        ctx.moveTo((u.order.ax / mw) * w, (u.order.az / mh) * w);
        ctx.lineTo((u.order.bx / mw) * w, (u.order.bz / mh) * w);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    if (this.activeRelicPos) {
      const rx = (this.activeRelicPos.x / mw) * w;
      const rz = (this.activeRelicPos.z / mh) * w;
      const rPhase = (performance.now() % 1400) / 1400;
      ctx.strokeStyle = `rgba(255, 224, 102, ${(1 - rPhase) * 0.78})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(rx, rz, 4 + rPhase * 10, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (this.contactMark) {
      const px = (this.contactMark.x / mw) * w;
      const pz = (this.contactMark.z / mh) * w;
      const phase = (performance.now() % 1000) / 1000;
      ctx.strokeStyle = `rgba(255, 110, 74, ${(1 - phase) * 0.85})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(px, pz, 6 + phase * 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ff5a3c';
      ctx.strokeStyle = '#fff4d2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, pz - 7);
      ctx.lineTo(px + 7, pz);
      ctx.lineTo(px, pz + 7);
      ctx.lineTo(px - 7, pz);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    if (camView) {
      const cx = (camView.x / mw) * w;
      const cz = (camView.z / mh) * w;
      const halfW = Math.max(4, Math.min(w * 0.45, (camView.span / mw) * w * 0.5));
      const halfH = halfW * 0.68;
      const rx = Math.max(1, Math.min(w - halfW * 2 - 1, cx - halfW));
      const rz = Math.max(1, Math.min(w - halfH * 2 - 1, cz - halfH));
      ctx.strokeStyle = 'rgba(220, 248, 255, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(rx, rz, halfW * 2, halfH * 2);
    }
    return true;
  }

  private drawWrist(
    sim: Simulation,
    selected: ReadonlySet<number>,
    backend: string,
    hover: { u: number; v: number } | null,
    ctxView: HudContextView,
    fieldTarget: FieldDrillTarget | null = null,
    pointedHall: Building | null = null,
    idleCount = 0,
    combatCount = 0,
  ): boolean {
    const ctx = this.vrCtx;
    if (!ctx) return false;
    const w = this.vrCanvas.width;
    const h = this.vrCanvas.height;
    const hoverAction = hover ? this.hitVr(hover.u, hover.v) : null;
    const hoverTrain = hover ? this.hitTrain(hover.u, hover.v) : null;
    const selectedHall =
      ctxView.menu.kind === 'foundry' ||
      ctxView.menu.kind === 'armory' ||
      ctxView.menu.kind === 'waystation' ||
      ctxView.menu.kind === 'spire'
        ? soleHall(sim, selected)
        : null;
    const hall = selectedHall ?? pointedHall;
    const unfinished = !hall ? unfinishedHall(sim, selected) : null;
    let liveBoosts = '';
    let activeQueues = '';
    for (let i = 0; i < sim.buildings.length; i++) {
      const b = sim.buildings[i];
      if (!b.alive || b.owner !== 0) continue;
      if (b.boostLeft > 0) liveBoosts += `${b.id}:${Math.round(b.boostMag * 100)},`;
      if (b.queue.length > 0) {
        activeQueues += `${b.id}:${b.queue.map((q) => `${q.kind}${Math.ceil(q.left)}`).join(',')};`;
      }
    }
    const slotsKey = ctxView.menu.slots.map((s) => `${s.id}:${s.sub}:${s.why ?? ''}:${s.enabled}:${s.warn ? 1 : 0}`).join('|');
    const hoverKey = hover ? `${Math.round(hover.u * 128)},${Math.round(hover.v * 128)}` : '';
    const selKey = this.lastSelectionHtml;
    const stock = sim.players[0];
    let activeRelics = 0;
    for (let i = 0; i < sim.nodes.length; i++) {
      const n = sim.nodes[i];
      if (n.amount > 0 && isRelicKind(n.kind)) activeRelics++;
    }
    const clockSec = Math.floor(sim.time);
    const fieldKey = fieldTarget ? `${fieldTarget.drillId}:${fieldTarget.targetKind}:${fieldTarget.targetId}:${Math.ceil(fieldTarget.cooldown)}` : '';
    const wristKey = `${backend}|${sim.winner}|${this.matchPaused ? 1 : 0}|${clockSec}|${Math.floor(stock.shard)}:${Math.floor(stock.flux)}:${Math.floor(stock.cinder)}:${stock.prism}:${stock.geode}:${activeRelics}|${sim.crewUsed(0)}/${sim.crewMax(0)}|${idleCount}:${combatCount}|${ctxView.groups.join(',')}|${ctxView.menu.kind}:${ctxView.menu.title}|${slotsKey}|${hall ? `${hall.id}:${Math.ceil(hall.boostCooldown)}` : ''}|${fieldKey}|${unfinished ? Math.ceil(unfinished.buildLeft) : ''}|${liveBoosts}|${activeQueues}|${this.toastText}|${this.contactLive ? 1 : 0}|${this.coachLive ? 1 : 0}|${ctxView.hoverIntent?.label ?? ''}|${hoverAction ?? ''}|${hoverTrain ?? ''}|${hoverKey}|${selKey}|${this.lastTrialKey}`;
    if (wristKey === this.lastWristKey) return false;
    this.lastWristKey = wristKey;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(11, 16, 26, 0.94)';
    roundRect(ctx, 8, 8, w - 16, h - 16, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(110, 240, 226, 0.42)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Subtle Frontier amber top accent bar
    ctx.fillStyle = 'rgba(232, 168, 73, 0.82)';
    roundRect(ctx, 26, 12, w - 52, 3, 1.5);
    ctx.fill();

    ctx.fillStyle = '#f6f1e6';
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.fillText('FRONTIER', 28, 41);
    const cMin = Math.floor(clockSec / 60);
    const cSec = clockSec % 60;
    ctx.fillStyle = '#f0c27a';
    ctx.font = '700 14px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`${cMin}:${String(cSec).padStart(2, '0')}`, 128, 40);
    // Clean dedicated resource bar (y=55..68) well above phase2 buttons (y=72..96)
    ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#7ef0e4';
    ctx.fillText(`◆${Math.floor(stock.shard)}`, 28, 66);
    ctx.fillStyle = '#ff9adf';
    ctx.fillText(`●${Math.floor(stock.flux)}`, 92, 66);
    ctx.fillStyle = '#ffb84d';
    ctx.fillText(`■${Math.floor(stock.cinder)}`, 154, 66);
    ctx.fillStyle = '#7dff9b';
    ctx.fillText(`R:${stock.prism}`, 216, 66);
    ctx.fillStyle = '#b48cff';
    ctx.fillText(`S:${stock.geode}`, 262, 66);
    ctx.fillStyle = '#e6eef7';
    ctx.fillText(`Crew ${sim.crewUsed(0)}/${sim.crewMax(0)}`, 312, 66);
    if (activeRelics > 0) {
      ctx.fillStyle = '#ffe066';
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillText(`◆ ${activeRelics} relic!`, 418, 66);
    } else {
      ctx.fillStyle = '#7c8d9e';
      ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(backend === 'wasm' ? 'WASM' : 'JS', 442, 66);
    }

    this.vrButtons = [];
    this.trainBoxes = [];

    if (sim.winner !== null) {
      const won = sim.winner === 0;
      const mins = Math.floor(sim.time / 60);
      const secs = Math.floor(sim.time % 60);
      const standing = sim.units.filter((u) => u.alive && u.owner === 0).length;
      ctx.fillStyle = won ? '#e39b3a' : '#ff8f8f';
      ctx.font = '700 30px system-ui, sans-serif';
      ctx.fillText(won ? 'The shard is yours' : 'Command Rig shattered', 32, 168);
      ctx.fillStyle = '#c9d0d6';
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText(won ? 'The rival claim is broken.' : 'Redline Corps lost the Command Rig.', 32, 200);
      // Crisp 2-row VR match scorecard
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      roundRect(ctx, 28, 218, 456, 86, 10);
      ctx.fill();
      ctx.fillStyle = '#7ef0e4';
      ctx.font = '600 17px system-ui, sans-serif';
      ctx.fillText(`Time ${mins}:${String(secs).padStart(2, '0')}  ·  Trained ${sim.stats.unitsTrained[0]}  ·  Standing ${standing}`, 42, 250);
      ctx.fillStyle = '#ffe066';
      ctx.fillText(`Relics ${sim.stats.relicsClaimed[0]}  ·  Obelisk ${sim.stats.obeliskSurges[0]}  ·  Drills ${sim.stats.drillsCompleted}`, 42, 284);
      drawCanvasSparkline(ctx, sim.timeline, 28, 312, 456, 56, this.liveryColors[0], this.liveryColors[1], sim.milestones);

      this.vrButtons = [
        { id: 'match.restart', x: 28, y: 382, w: 220, h: 64 },
        { id: 'match.nextMap', x: 264, y: 382, w: 220, h: 64 },
      ];
      ctx.fillStyle = hoverAction === 'match.restart' ? '#f6ba62' : '#e39b3a';
      roundRect(ctx, 28, 382, 220, 64, 12);
      ctx.fill();
      ctx.fillStyle = '#1a1208';
      ctx.font = '700 22px system-ui, sans-serif';
      ctx.fillText('Rematch', 90, 422);

      ctx.fillStyle = hoverAction === 'match.nextMap' ? '#9bf7ec' : '#7ef0e4';
      roundRect(ctx, 264, 382, 220, 64, 12);
      ctx.fill();
      ctx.fillStyle = '#10181a';
      ctx.fillText('Next Map', 324, 422);
      ctx.fillStyle = '#9aa3ad';
      ctx.font = '14px system-ui, sans-serif';
      ctx.fillText('Grip the mesa to inspect the final diorama', 102, 476);
      if (hover) drawCursor(ctx, hover.u * w, (1 - hover.v) * h);
      return true;
    }

    // Always keep Pause, Lean & Menu reachable in top-right bar of wrist
    const pauseHot = hoverAction === 'match.pause';
    this.vrButtons.push({ id: 'match.pause', x: 186, y: 18, w: 80, h: 34 });
    ctx.fillStyle = this.matchPaused ? '#3b4a26' : pauseHot ? '#453726' : '#241c14';
    roundRect(ctx, 186, 18, 80, 34, 8);
    ctx.fill();
    ctx.lineWidth = pauseHot ? 3 : 1.5;
    ctx.strokeStyle = pauseHot ? '#ffffff' : this.matchPaused ? '#8ee08a' : '#e39b3a';
    ctx.stroke();
    ctx.fillStyle = '#f4efe4';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(this.matchPaused ? 'Play' : 'Pause', this.matchPaused ? 210 : 204, 40);

    const leanHot = hoverAction === 'table.tilt.step';
    this.vrButtons.push({ id: 'table.tilt.step', x: 274, y: 18, w: 94, h: 34 });
    ctx.fillStyle = leanHot ? '#453726' : '#241c14';
    roundRect(ctx, 274, 18, 94, 34, 8);
    ctx.fill();
    ctx.lineWidth = leanHot ? 3 : 1.5;
    ctx.strokeStyle = leanHot ? '#ffffff' : '#e39b3a';
    ctx.stroke();
    ctx.fillStyle = '#f4efe4';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText('Lean', 302, 40);

    const menuHot = hoverAction === 'menu.toggle';
    this.vrButtons.push({ id: 'menu.toggle', x: 376, y: 18, w: 108, h: 34 });
    ctx.fillStyle = menuHot ? '#453726' : '#241c14';
    roundRect(ctx, 376, 18, 108, 34, 8);
    ctx.fill();
    ctx.lineWidth = menuHot ? 3 : 1.5;
    ctx.strokeStyle = menuHot ? '#ffffff' : '#e39b3a';
    ctx.stroke();
    ctx.fillStyle = '#f4efe4';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText('Menu', 408, 40);

    const phase2: { id: HudAction; label: string; x: number }[] = [
      { id: 'drop.beacon', label: 'Beacon', x: 28 },
      { id: 'camera.trench', label: 'Trench', x: 122 },
      { id: 'order.arc', label: 'Arc', x: 216 },
      { id: 'doctrine.lever', label: 'Lever', x: 310 },
      { id: 'doctrine.power', label: this.doctrinePowerLabel, x: 404 },
    ];
    for (const button of phase2) {
      const hot = hoverAction === button.id;
      this.vrButtons.push({ id: button.id, x: button.x, y: 74, w: 88, h: 26 });
      ctx.fillStyle = hot ? '#263a4f' : '#151e2c';
      roundRect(ctx, button.x, 74, 88, 26, 6);
      ctx.fill();
      ctx.lineWidth = hot ? 2.5 : 1.4;
      ctx.strokeStyle = hot ? '#ffffff' : button.id === 'doctrine.power' ? '#ff9f66' : 'rgba(232,168,73,0.72)';
      ctx.stroke();
      ctx.fillStyle = '#f4efe4';
      ctx.font = '600 12.5px system-ui, sans-serif';
      const tw = ctx.measureText(button.label).width;
      ctx.fillText(button.label, button.x + Math.max(6, (88 - tw) / 2), 91);
    }

    if (sim.winner === null) {
      const centerHot = hoverAction === 'table.recenter';
      this.vrButtons.push({ id: 'table.recenter', x: 28, y: 446, w: 100, h: 30 });
      ctx.fillStyle = centerHot ? '#2e4a47' : '#1b2626';
      roundRect(ctx, 28, 446, 100, 30, 8);
      ctx.fill();
      ctx.lineWidth = centerHot ? 3 : 1.5;
      ctx.strokeStyle = centerHot ? '#ffffff' : '#7ef0e4';
      ctx.stroke();
      ctx.fillStyle = '#dffbf8';
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillText('Recenter', 48, 466);

      const bridgeHot = hoverAction === 'tether.bridge';
      this.vrButtons.push({ id: 'tether.bridge', x: 136, y: 446, w: 96, h: 30 });
      ctx.fillStyle = bridgeHot ? '#244542' : '#1b2d2b';
      roundRect(ctx, 136, 446, 96, 30, 8);
      ctx.fill();
      ctx.lineWidth = bridgeHot ? 3 : 1.5;
      ctx.strokeStyle = bridgeHot ? '#ffffff' : '#7ef0e4';
      ctx.stroke();
      ctx.fillStyle = '#dffbf8';
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillText('Bridge', 162, 466);

      const deckHot = hoverAction === 'level.focus';
      this.vrButtons.push({ id: 'level.focus', x: 240, y: 446, w: 100, h: 30 });
      ctx.fillStyle = deckHot ? '#453726' : '#241c14';
      roundRect(ctx, 240, 446, 100, 30, 8);
      ctx.fill();
      ctx.lineWidth = deckHot ? 3 : 1.5;
      ctx.strokeStyle = deckHot ? '#ffffff' : '#ffe066';
      ctx.stroke();
      ctx.fillStyle = '#fff1be';
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillText(this.deckFocusLabel, 268, 466);
    }

    if (this.coachLive && sim.winner === null) {
      const hot = hoverAction === 'coach.skip';
      // Positioned in bottom-right footer band so it never overlaps 5-slot menus (y<=356) or drill buttons (y<=405).
      this.vrButtons.push({ id: 'coach.skip', x: 348, y: 446, w: 136, h: 30 });
      ctx.fillStyle = hot ? '#f0c27a' : '#2a241c';
      roundRect(ctx, 348, 446, 136, 30, 8);
      ctx.fill();
      ctx.lineWidth = hot ? 3 : 1.5;
      ctx.strokeStyle = hot ? '#ffffff' : '#e39b3a';
      ctx.stroke();
      ctx.fillStyle = '#f4efe4';
      ctx.font = '14px system-ui, sans-serif';
      ctx.fillText('Skip tip', 384, 466);
    }

    // Control group + quick-select pills row (5 x 86px, x=28..482, y=104..132)
    ctxView.groups.forEach((count, idx) => {
      const action = `group.smart.${idx + 1}` as HudAction;
      const x = 28 + idx * 92;
      const y = 104;
      const hot = hoverAction === action;
      this.vrButtons.push({ id: action, x, y, w: 86, h: 28 });
      ctx.fillStyle = count > 0 ? (hot ? '#244542' : '#182b2e') : (hot ? '#283240' : '#141b26');
      roundRect(ctx, x, y, 86, 28, 6);
      ctx.fill();
      ctx.lineWidth = hot ? 2.5 : 1.3;
      ctx.strokeStyle = hot ? '#ffffff' : count > 0 ? '#7ef0e4' : '#536275';
      ctx.stroke();
      ctx.fillStyle = count > 0 ? '#dffbf8' : '#b2becb';
      ctx.font = '600 12.5px system-ui, sans-serif';
      ctx.fillText(count > 0 ? `G${idx + 1} · ${count}` : `G${idx + 1} +`, x + 12, y + 19);
    });
    const idleX = 304;
    const idleHot = hoverAction === 'select.idle';
    this.vrButtons.push({ id: 'select.idle', x: idleX, y: 104, w: 86, h: 28 });
    ctx.fillStyle = idleCount > 0 ? (idleHot ? '#4c3a18' : '#2d2413') : (idleHot ? '#283240' : '#141b26');
    roundRect(ctx, idleX, 104, 86, 28, 6);
    ctx.fill();
    ctx.lineWidth = idleHot ? 2.5 : 1.3;
    ctx.strokeStyle = idleHot ? '#ffffff' : idleCount > 0 ? '#ffe066' : '#536275';
    ctx.stroke();
    ctx.fillStyle = idleCount > 0 ? '#fff1be' : '#9aa8b8';
    ctx.font = '600 12.5px system-ui, sans-serif';
    ctx.fillText(`Idle ${idleCount}`, idleX + 12, 123);

    const armyX = 396;
    const armyHot = hoverAction === 'select.combat';
    this.vrButtons.push({ id: 'select.combat', x: armyX, y: 104, w: 86, h: 28 });
    ctx.fillStyle = combatCount > 0 ? (armyHot ? '#244542' : '#182b2e') : (armyHot ? '#283240' : '#141b26');
    roundRect(ctx, armyX, 104, 86, 28, 6);
    ctx.fill();
    ctx.lineWidth = armyHot ? 2.5 : 1.3;
    ctx.strokeStyle = armyHot ? '#ffffff' : combatCount > 0 ? '#7ef0e4' : '#536275';
    ctx.stroke();
    ctx.fillStyle = combatCount > 0 ? '#dffbf8' : '#9aa8b8';
    ctx.font = '600 12.5px system-ui, sans-serif';
    ctx.fillText(`Army ${combatCount}`, armyX + 10, 123);

    const producing = hall && (hall.kind === 'foundry' || hall.kind === 'armory');
    const hoverHint = wristActionHint(hoverAction);
    if (hoverHint) {
      ctx.fillStyle = '#7ef0e4';
      ctx.font = '600 13.5px system-ui, sans-serif';
      ctx.fillText(hoverHint.slice(0, 56), 28, 151);
    } else {
      ctx.fillStyle = '#f0c27a';
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.fillText(producing ? `${ctxView.menu.title} · Make` : hall ? `${ctxView.menu.title} · Drill` : ctxView.menu.title, 28, 151);
    }

    const slots = ctxView.menu.slots;
    const singleWide = slots.length === 1;
    const wantDrills = !!hall && hall.boostCooldown <= 0 && scenesForBuilding(hall.kind).length > 0;
    const wantField = !wantDrills && !(hall && hall.boostCooldown > 0) && !!fieldTarget && ctxView.menu.kind !== 'buildMenu' && ctxView.menu.kind !== 'placement';
    const compactSlots = (wantDrills || wantField) && slots.length >= 5;
    const slotBtnH = compactSlots ? 52 : 64;
    const slotRowH = compactSlots ? 56 : 68;
    const slotsY = 158;
    slots.forEach((slot, index) => {
      const col = singleWide ? 0 : index % 2;
      const row = singleWide ? 0 : Math.floor(index / 2);
      const x = 28 + col * 236;
      const y = slotsY + row * slotRowH;
      const btnW = singleWide ? 456 : 220;
      const hot = hoverAction === slot.id;
      const blocked = !!slot.warn || !slot.enabled;
      this.vrButtons.push({ id: slot.id, x, y, w: btnW, h: slotBtnH });
      ctx.fillStyle = blocked ? (hot ? '#3a2424' : '#241816') : hot ? '#453726' : '#2a241c';
      roundRect(ctx, x, y, btnW, slotBtnH, 10);
      ctx.fill();
      ctx.lineWidth = hot ? 4 : 2;
      ctx.strokeStyle = blocked ? '#ff8f8f' : hot ? '#ffffff' : '#e39b3a';
      ctx.stroke();
      ctx.fillStyle = '#f4efe4';
      ctx.font = compactSlots ? '15px system-ui, sans-serif' : '16px system-ui, sans-serif';
      let labelX = x + 12;
      if (slot.badge) {
        ctx.save();
        ctx.translate(x + 18, y + 13);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = slot.badge.color;
        ctx.fillRect(-4.5, -4.5, 9, 9);
        ctx.restore();
        labelX = x + 29;
      }
      ctx.fillStyle = '#f4efe4';
      ctx.fillText(slot.label, labelX, y + 17);
      ctx.font = compactSlots ? '11px system-ui, sans-serif' : '12px system-ui, sans-serif';
      const costLines = wrapCanvasText(ctx, slot.sub, btnW - 28).slice(0, slot.why || compactSlots ? 1 : 2);
      costLines.forEach((line, lineIndex) => {
        ctx.fillStyle = '#c9b89a';
        ctx.fillText(line, x + 12, y + 32 + lineIndex * 13);
      });
      if (slot.why) {
        ctx.fillStyle = '#ffb4b4';
        const whyLines = wrapCanvasText(ctx, slot.why, btnW - 28).slice(0, compactSlots ? 1 : 2);
        whyLines.forEach((line, lineIndex) => ctx.fillText(line, x + 12, y + 32 + costLines.length * 12 + lineIndex * 12));
      }
      ctx.fillStyle = '#7ecfc4';
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText(slot.key, x + btnW - 22, y + 16);
    });
    let slotsEnd = slotsY + Math.ceil(slots.length / (singleWide ? 1 : 2)) * slotRowH;

    if (wantDrills && hall && slotsEnd <= 332) {
      const scenes = scenesForBuilding(hall.kind);
      const choices = [{ id: 'any', label: 'Drill' }, ...scenes.map((scene) => ({ id: scene.id, label: scene.title }))];
      // Foundry and Waystation list Drill plus three scenes, which fit two columns.
      // Armory lists four scenes. After a fire the five slot buttons end at y=322,
      // and a two-column list would drop Temper blades under the queue bar. Five
      // chips use three columns so every drill stays on the panel.
      const columns = choices.length > 4 ? 3 : 2;
      const rowH = columns === 3 ? 26 : 27;
      const btnH = columns === 3 ? 22 : 23;
      const btnW = columns === 3 ? 146 : 220;
      const colStep = columns === 3 ? 155 : 236;
      ctx.fillStyle = '#9aa3ad';
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText('Hall drill', 28, slotsEnd + 11);
      const drillRecs = loadDrillRecords();
      choices.forEach((choice, index) => {
        const col = index % columns;
        const row = Math.floor(index / columns);
        const x = 28 + col * colStep;
        const y = slotsEnd + 16 + row * rowH;
        const hot = hoverTrain === choice.id;
        const rec = drillRecs[choice.id];
        const mColor = rec ? medalColor(rec.medal) : '';
        this.trainBoxes.push({ id: choice.id, x, y, w: btnW, h: btnH });
        ctx.fillStyle = hot ? '#1f3f3c' : '#24292b';
        roundRect(ctx, x, y, btnW, btnH, 6);
        ctx.fill();
        ctx.lineWidth = hot ? 3 : 1.5;
        ctx.strokeStyle = hot ? '#ffffff' : mColor || '#7ef0e4';
        ctx.stroke();
        ctx.fillStyle = '#f4efe4';
        ctx.font = columns === 3 ? '11px system-ui, sans-serif' : '12px system-ui, sans-serif';
        ctx.fillText(choice.label.slice(0, columns === 3 ? 16 : 22), x + 8, y + 15);
        if (mColor) {
          ctx.fillStyle = mColor;
          ctx.fillText('★', x + btnW - 16, y + 15);
        }
      });
      slotsEnd += 16 + Math.ceil(choices.length / columns) * rowH;
    } else if (hall && hall.boostCooldown > 0) {
      ctx.fillStyle = '#d5d0c6';
      ctx.font = '15px system-ui, sans-serif';
      ctx.fillText(`Crew resting ${Math.ceil(hall.boostCooldown)}s`, 28, Math.min(390, slotsEnd + 18));
    } else if (wantField && fieldTarget) {
      const id = `field:${fieldTarget.drillId}`;
      const y = Math.min(358, slotsEnd + 12);
      const hot = hoverTrain === id;
      const ready = fieldTarget.cooldown <= 0;
      if (ready) this.trainBoxes.push({ id, x: 28, y, w: 456, h: 36 });
      ctx.fillStyle = !ready ? '#24292b' : hot ? '#26504b' : '#1b2c36';
      roundRect(ctx, 28, y, 456, 36, 8);
      ctx.fill();
      ctx.lineWidth = hot ? 3 : 2;
      ctx.strokeStyle = !ready ? '#647380' : hot ? '#ffffff' : '#ffe066';
      ctx.stroke();
      ctx.fillStyle = ready ? '#fff4cf' : '#9aa3ad';
      const meta = fieldDrillMeta(fieldTarget.drillId);
      const label = ready
        ? `⚡ ${fieldTarget.title} · ${fieldTarget.label}`
        : `${fieldTarget.title} cooling (${Math.ceil(fieldTarget.cooldown)}s)`;
      if (ready && meta?.rewardHint) {
        ctx.font = '700 13px system-ui, sans-serif';
        ctx.fillText(label.slice(0, 46), 40, y + 15);
        ctx.fillStyle = '#7ef0e4';
        ctx.font = '600 10px system-ui, sans-serif';
        ctx.fillText(meta.rewardHint.slice(0, 58), 40, y + 29);
      } else {
        ctx.font = '700 14px system-ui, sans-serif';
        ctx.fillText(label.slice(0, 44), 40, y + 23);
      }
    }

    if (unfinished) {
      ctx.fillStyle = '#f0c27a';
      ctx.font = '15px system-ui, sans-serif';
      ctx.fillText(`${BUILDING_STATS[unfinished.kind].label} raising (${Math.ceil(unfinished.buildLeft)}s)`, 28, 412);
    } else {
      const queuedHalls = sim.buildings.filter((b) => b.alive && b.owner === 0 && b.queue.length > 0);
      if (queuedHalls.length) {
        const summary = queuedHalls
          .map((b) => {
            const first = b.queue[0];
            const more = b.queue.length > 1 ? ` +${b.queue.length - 1}` : '';
            return `${UNIT_STATS[first.kind].label} ${Math.ceil(first.left)}s${more}`;
          })
          .join(' · ');
        const qHot = hoverAction === 'queue.cancel';
        this.vrButtons.push({ id: 'queue.cancel', x: 28, y: 398, w: 312, h: 28 });
        ctx.fillStyle = qHot ? 'rgba(64, 34, 34, 0.95)' : 'rgba(26, 44, 42, 0.92)';
        roundRect(ctx, 28, 398, 312, 28, 6);
        ctx.fill();
        ctx.strokeStyle = qHot ? '#ff8f8f' : '#7ef0e4';
        ctx.lineWidth = qHot ? 2.5 : 1.5;
        ctx.stroke();
        ctx.fillStyle = '#dffbf8';
        ctx.font = '600 13px system-ui, sans-serif';
        ctx.fillText(`Making: ${summary}`.slice(0, 32), 38, 417);
        ctx.fillStyle = qHot ? '#ffb4b4' : '#9aa3ad';
        ctx.fillText('×', 324, 417);
      } else {
        const fpItems: { id: HudAction; label: string; x: number }[] = [
          { id: 'fp.orbital', label: 'Orbital', x: 28 },
          { id: 'fp.laser', label: 'Laser', x: 132 },
          { id: 'fp.mortar', label: 'Mortar', x: 236 },
        ];
        for (const fp of fpItems) {
          const fpHot = hoverAction === fp.id;
          this.vrButtons.push({ id: fp.id, x: fp.x, y: 400, w: 96, h: 26 });
          ctx.fillStyle = fpHot ? '#3a2b1d' : '#1b1822';
          roundRect(ctx, fp.x, 400, 96, 26, 6);
          ctx.fill();
          ctx.strokeStyle = fpHot ? '#ffffff' : 'rgba(232,168,73,0.75)';
          ctx.lineWidth = fpHot ? 2 : 1.2;
          ctx.stroke();
          ctx.fillStyle = '#ffe5ba';
          ctx.font = '600 12px system-ui, sans-serif';
          const tw = ctx.measureText(fp.label).width;
          ctx.fillText(fp.label, fp.x + (96 - tw) / 2, 417);
        }
      }
    }

    ctx.lineWidth = 2;
    const live = sim.buildings.filter((b) => b.owner === 0 && b.alive && b.boostLeft > 0);
    if (live.length && !this.contactLive) {
      ctx.fillStyle = '#f0c27a';
      ctx.font = '14px system-ui, sans-serif';
      ctx.fillText(
        live.map((b) => `${BUILDING_STATS[b.kind].label} ${Math.round(b.boostMag * 100)}%`).join(' · ').slice(0, 44),
        28,
        458,
      );
    }
    if (this.contactLive && sim.winner === null) {
      const hot = hoverAction === 'alert.look';
      const lookW = this.coachLive ? 312 : 456;
      this.vrButtons.unshift({ id: 'alert.look', x: 28, y: 434, w: lookW, h: 36 });
      ctx.fillStyle = hot ? '#ff8f6a' : '#ff5a3c';
      roundRect(ctx, 28, 434, lookW, 36, 9);
      ctx.fill();
      ctx.fillStyle = '#1a1208';
      ctx.font = '700 16px system-ui, sans-serif';
      ctx.fillText('Look — claim under fire', 44, 458);
    } else if (activeRelics > 0 && sim.winner === null) {
      const hot = hoverAction === 'relic.look';
      this.vrButtons.push({ id: 'relic.look', x: 348, y: 398, w: 136, h: 28 });
      ctx.fillStyle = hot ? '#ffe885' : '#e3b33a';
      roundRect(ctx, 348, 398, 136, 28, 7);
      ctx.fill();
      ctx.fillStyle = '#1a1208';
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.fillText('Look Relic', 380, 417);
    }
    if (this.trialView && sim.winner === null) {
      ctx.fillStyle = 'rgba(14, 18, 24, 0.92)';
      roundRect(ctx, 22, 476, 468, 36, 8);
      ctx.fill();
      ctx.font = '600 11px system-ui, sans-serif';
      this.trialView.objectives.slice(0, 3).forEach((objective, index) => {
        ctx.fillStyle = objective.done ? '#7dff9b' : '#f0c27a';
        ctx.fillText(`${objective.done ? '✓' : '○'} ${objective.label}`.slice(0, 62), 30, 487 + index * 11);
      });
    } else {
      ctx.fillStyle = this.toastText ? '#ffb4b4' : '#c9d0d6';
      ctx.font = '15px system-ui, sans-serif';
      const queueLine = hall && (hall.kind === 'foundry' || hall.kind === 'armory') ? wristQueueLine(sim, hall) : '';
      const text =
        this.toastText ||
        queueLine ||
        (ctxView.hoverIntent ? ctxView.hoverIntent.label : describeSelection(sim, selected).replace(/<[^>]+>/g, ' '));
      ctx.fillText(text.slice(0, 52), 28, 490);
    }
    if (hover) drawCursor(ctx, hover.u * w, (1 - hover.v) * h);
    return true;
  }
}

function unitOrderLabel(sim: Simulation, unit: Unit): string {
  if (unit.carry) return `Hauling ${RESOURCE_LABEL[unit.carry.kind]}`;
  if (unit.hold) return 'Holding ground';
  if (!unit.order) return unit.kind === 'courier' ? '<span class="idle-badge">Idle</span>' : 'Ready';
  if (unit.order.type === 'patrol') return 'Patrolling';
  if (unit.order.type === 'gather') {
    const node = sim.nodeById(unit.order.nodeId);
    return node ? `Gathering ${RESOURCE_LABEL[node.kind]}` : 'Gathering';
  }
  if (unit.order.type === 'build') {
    const building = sim.buildingById(unit.order.buildingId);
    return building ? `Building ${BUILDING_STATS[building.kind].label}` : 'Building';
  }
  if (unit.order.type === 'return') return 'Returning cargo';
  if (unit.order.type === 'attack') return 'Engaging foe';
  if (unit.order.type === 'harvestFeature') return 'Harvesting feature';
  if (unit.order.type === 'attackFeature') return 'Attacking feature';
  if (unit.order.type === 'repair') return 'Repairing';
  return unit.order.attackMove ? 'Attack-moving' : 'Moving';
}

function hpBarColor(frac: number): string {
  if (frac > 0.55) return '#5ef09c';
  if (frac > 0.28) return '#f5c451';
  return '#ff6454';
}

function formatAffordableCost(sub: string, stock: Simulation['players'][0]): string {
  if (!sub || !/\d/.test(sub)) return sub;
  const rules: { re: RegExp; have: number }[] = [
    { re: /\b(\d+)\s*(Alloy|Shard)\b/i, have: stock.shard },
    { re: /\b(\d+)\s*(Fuel|Flux)\b/i, have: stock.flux },
    { re: /\b(\d+)\s*(Ember|Cinder)\b/i, have: stock.cinder },
    { re: /\b(\d+)\s*(Rail Core|Prism)\b/i, have: stock.prism },
    { re: /\b(\d+)\s*(Siege Core|Geode)\b/i, have: stock.geode },
  ];
  let out = sub;
  for (const r of rules) {
    out = out.replace(new RegExp(r.re.source, 'gi'), (match, qtyRaw: string) => {
      const qty = Number(qtyRaw);
      if (Number.isFinite(qty) && r.have < qty) return `<em class="cost-short">${match}</em>`;
      return match;
    });
  }
  return out;
}

function describeSelection(sim: Simulation, selected: ReadonlySet<number>): string {
  if (!selected.size) return 'Select the Command Rig to make Riggers.';
  const units: Unit[] = [];
  const buildings: Building[] = [];
  for (const id of selected) {
    const unit = sim.unitById(id);
    if (unit?.alive) units.push(unit);
    const building = sim.buildingById(id);
    if (building?.alive) buildings.push(building);
    const feat = !unit && !building ? sim.featureById(id) : undefined;
    if (feat && selected.size === 1) {
      const stat = MAP_FEATURE_STATS[feat.kind];
      const fStyle = biomeFeatureStyle(sim.map.mapId, feat.kind);
      const frac = Math.max(0, Math.min(1, feat.hp / Math.max(1, stat.hp)));
      const status = feat.active
        ? `Harvest ${feat.harvestLeft.toFixed(1)}s`
        : feat.respawnLeft > 0
          ? `Regrowing in ${Math.ceil(feat.respawnLeft)}s`
          : 'Claimed';
      return `<div class="sel-card"><div class="sel-head">${hudIcon('obelisk', 'sf-ico sm')}<div><b>${fStyle.label}</b><small>Neutral · ${status}</small></div></div><div class="sel-hp"><i style="width:${Math.round(frac * 100)}%;background:${hpBarColor(frac)}"></i><span>${Math.ceil(feat.hp)} / ${stat.hp}</span></div><div class="sel-blurb">${stat.blurb}</div></div>`;
    }
    const node = !unit && !building && !feat ? sim.nodeById(id) : undefined;
    if (node && node.amount > 0 && selected.size === 1) {
      const workers = sim.units.filter((u) => u.alive && u.owner === 0 && u.order?.type === 'gather' && u.order.nodeId === node.id).length;
      const relic = isRelicKind(node.kind);
      return `<div class="sel-card"><div class="sel-head">${hudIcon(node.kind, 'sf-ico sm')}<div><b>${RESOURCE_LABEL[node.kind]}</b><small>${relic ? '1-Off Relic · Send Rigger' : `${Math.ceil(node.amount)} left · ${workers}/2 gathering`}</small></div></div></div>`;
    }
  }
  if (units.length === 1 && !buildings.length) {
    const unit = units[0];
    const stat = UNIT_STATS[unit.kind];
    const frac = Math.max(0, Math.min(1, unit.hp / Math.max(1, unit.hpMax)));
    const status = unitOrderLabel(sim, unit);
    const elevated = unit.kind !== 'courier' && sim.sampleHeight(unit.x, unit.z) >= 0.7 ? ' · High' : '';
    const chips = [
      stat.damage > 0 ? `<span>ATK <b>${stat.damage}</b></span>` : '',
      stat.range > 1.5 ? `<span>RNG <b>${stat.range.toFixed(0)}</b></span>` : '',
      `<span>SPD <b>${stat.speed.toFixed(1)}</b></span>`,
    ].filter(Boolean).join('');
    return `<div class="sel-card"><div class="sel-head">${hudIcon(unitIconKey(unit.kind), 'sf-ico md')}<div><b>${stat.label}</b><small>${factionShort(unit.owner, sim.rival)} · ${status}${elevated}</small></div></div><div class="sel-hp"><i style="width:${Math.round(frac * 100)}%;background:${hpBarColor(frac)}"></i><span>${Math.ceil(unit.hp)} / ${Math.ceil(unit.hpMax)}</span></div><div class="sel-chips">${chips}</div><div class="sel-blurb">${stat.blurb}</div></div>`;
  }
  if (buildings.length === 1 && !units.length) {
    const building = buildings[0];
    const stat = BUILDING_STATS[building.kind];
    const frac = Math.max(0, Math.min(1, building.hp / Math.max(1, stat.hp)));
    const queue = building.queue
      .map((item) => `${UNIT_STATS[item.kind].label} ${Math.ceil(item.left)}s`)
      .join(', ');
    const assisting = building.buildLeft > 0 ? sim.countAssistants(building) : 0;
    const progress =
      building.buildLeft > 0
        ? `<div class="sel-note">Raising… ${Math.ceil(building.buildLeft)}s${assisting > 0 ? ` · ${assisting} assisting` : ''}</div>`
        : '';
    const needsArmory =
      building.kind === 'foundry' && building.buildLeft <= 0 && !sim.hasStructure(0, 'armory', false)
        ? '<div class="sel-note warn">Build an Armory for Rifle Troopers &amp; Bulwarks.</div>'
        : '';
    const kilnLine =
      building.kind === 'armory' && building.owner === 0 && building.buildLeft <= 0
        ? sim.kilnOf(0) === 'lance'
          ? '<div class="sel-note">Breach Doctrine · Rifles &amp; Railguns.</div>'
          : sim.kilnOf(0) === 'plate'
            ? '<div class="sel-note">Bulwark Doctrine · Shields &amp; Siege Mechs.</div>'
            : '<div class="sel-note warn">Choose a doctrine (one lock per match).</div>'
        : '';
    const queueLine = queue ? `<div class="sel-note">Queue: ${queue}</div>` : '';
    const boost =
      building.boostLeft > 0
        ? `<div class="sel-note boost"><i class="glyph ${boostGlyph(building.kind)}"></i> ${effectLine(building.kind, building.boostMag, building.boostStacks)} · ${Math.ceil(building.boostLeft)}s</div>`
        : building.boostCooldown > 0
          ? `<div class="sel-note">Crew resting ${Math.ceil(building.boostCooldown)}s</div>`
          : '';
    return `<div class="sel-card"><div class="sel-head">${hudIcon(building.kind, 'sf-ico md')}<div><b>${stat.label}</b><small>${factionShort(building.owner, sim.rival)}</small></div></div><div class="sel-hp"><i style="width:${Math.round(frac * 100)}%;background:${hpBarColor(frac)}"></i><span>${Math.ceil(building.hp)} / ${stat.hp}</span></div>${queueLine}${needsArmory}${kilnLine}${progress}${boost}</div>`;
  }
  const byUnitKind = new Map<UnitKind, { count: number; hpSum: number; maxSum: number }>();
  for (const unit of units) {
    const cur = byUnitKind.get(unit.kind) ?? { count: 0, hpSum: 0, maxSum: 0 };
    cur.count++;
    cur.hpSum += Math.max(0, unit.hp);
    cur.maxSum += Math.max(1, unit.hpMax);
    byUnitKind.set(unit.kind, cur);
  }
  const bCounts = new Map<string, number>();
  for (const building of buildings) {
    const label = BUILDING_STATS[building.kind as BuildingKind].label;
    bCounts.set(label, (bCounts.get(label) ?? 0) + 1);
  }
  const focus = sim.focusSummary(0);
  const focusNote =
    focus && focus.attackers >= 2
      ? ` · Focus ×${focus.attackers}${focus.combinedArms ? ' +CA' : ''}`
      : '';
  const tiles = [...byUnitKind.entries()]
    .map(([kind, info]) => {
      const frac = Math.max(0, Math.min(1, info.hpSum / Math.max(1, info.maxSum)));
      return `<button type="button" class="sel-tile" data-select-kind="${kind}" title="${UNIT_STATS[kind].label} (Click: isolate · Shift-click: drop)">${hudIcon(unitIconKey(kind), 'sf-ico sm')}<b>×${info.count}</b><i class="sel-tile-hp"><i style="width:${Math.round(frac * 100)}%;background:${hpBarColor(frac)}"></i></i></button>`;
    })
    .join('');
  const bSummary = [...bCounts.entries()].map(([name, n]) => `${n} ${name}`).join(' · ');
  if (!tiles && !bSummary) return 'Selection empty';
  const head = `${units.length + buildings.length} selected${focusNote}`;
  return `<div class="sel-card"><div class="sel-multi-head"><b>${head}</b></div>${tiles ? `<div class="sel-tiles">${tiles}</div>` : ''}${bSummary ? `<div class="sel-note">${bSummary}</div>` : ''}</div>`;
}

function soleHall(sim: Simulation, selected: ReadonlySet<number>): Building | null {
  if (selected.size !== 1) return null;
  const id = [...selected][0];
  const building = sim.buildingById(id);
  if (!building || !building.alive || building.owner !== 0 || building.buildLeft > 0) return null;
  if (sim.unitById(id)?.alive) return null;
  return building;
}

function unfinishedHall(sim: Simulation, selected: ReadonlySet<number>): Building | null {
  if (selected.size !== 1) return null;
  const id = [...selected][0];
  const building = sim.buildingById(id);
  if (!building || !building.alive || building.owner !== 0 || building.buildLeft <= 0) return null;
  if (sim.unitById(id)?.alive) return null;
  return building;
}

function wristQueueLine(sim: Simulation, hall: Building): string {
  const queue = hall.queue.map((item) => `${UNIT_STATS[item.kind].label} ${Math.ceil(item.left)}s`).join(', ');
  if (queue) return `Queue: ${queue}`;
  if (hall.kind === 'foundry' && !sim.hasStructure(0, 'armory', false)) return 'Rifle Troopers and Bulwarks need an Armory';
  if (hall.kind === 'armory' && !sim.kilnOf(0)) return 'One doctrine for the match — Breach or Bulwark';
  return '';
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  if (!text) return [];
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxW) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function buildSparklineSvg(
  samples: readonly { t: number; lumen: number; umbra: number }[],
  lumenColor = '#e39b3a',
  umbraColor = '#7d6bff',
  milestones: readonly { t: number; label: string; color: string }[] = [],
  playerName = 'Redline',
  rivalName = 'Varn',
): string {
  if (samples.length < 2) return '';
  const w = 320;
  const h = 56;
  const max = Math.max(10, ...samples.map((s) => Math.max(s.lumen, s.umbra)));
  const maxT = Math.max(1, samples[samples.length - 1].t);
  const pts = (pick: (s: { lumen: number; umbra: number }) => number) =>
    samples
      .map((s, i) => {
        const x = (i / (samples.length - 1)) * (w - 8) + 4;
        const y = h - 6 - (pick(s) / max) * (h - 16);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  const pins = milestones
    .map((m) => {
      const px = Math.min(w - 6, Math.max(6, (m.t / maxT) * (w - 8) + 4));
      return `<line x1="${px.toFixed(1)}" y1="4" x2="${px.toFixed(1)}" y2="${h - 4}" stroke="${m.color}" stroke-opacity="0.4" stroke-dasharray="2 2" /><circle cx="${px.toFixed(1)}" cy="8" r="3" fill="${m.color}"><title>${m.label} (${Math.floor(m.t / 60)}:${String(m.t % 60).padStart(2, '0')})</title></circle>`;
    })
    .join('');
  const legendPins = milestones.length
    ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:3px;font-size:10px;color:#b8c0c8;">${milestones.slice(0, 4).map((m) => `<span style="color:${m.color}">● ${m.label} ${Math.floor(m.t / 60)}:${String(m.t % 60).padStart(2, '0')}</span>`).join('')}</div>`
    : '';
  return `<div class="sparkline" style="margin:8px 0 4px;background:rgba(255,255,255,0.04);border-radius:8px;padding:4px 8px;">
    <svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" aria-label="Match momentum">
      ${pins}
      <polyline fill="none" stroke="${umbraColor}" stroke-width="2" points="${pts((s) => s.umbra)}" />
      <polyline fill="none" stroke="${lumenColor}" stroke-width="2.5" points="${pts((s) => s.lumen)}" />
    </svg>
    <div style="display:flex;justify-content:space-between;font-size:11px;color:#9aa3ad;">
      <span style="color:${lumenColor}">■ ${playerName}</span><span>Momentum</span><span style="color:${umbraColor}">■ ${rivalName}</span>
    </div>${legendPins}
  </div>`;
}

function drawCanvasSparkline(
  ctx: CanvasRenderingContext2D,
  samples: readonly { t: number; lumen: number; umbra: number }[],
  x: number,
  y: number,
  w: number,
  h: number,
  lumenColor = '#e39b3a',
  umbraColor = '#9b72ff',
  milestones: readonly { t: number; label: string; color: string }[] = [],
): void {
  if (samples.length < 2) return;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  const max = Math.max(10, ...samples.map((s) => Math.max(s.lumen, s.umbra)));
  const maxT = Math.max(1, samples[samples.length - 1].t);
  for (const m of milestones) {
    const px = x + 10 + Math.min(1, m.t / maxT) * (w - 20);
    ctx.fillStyle = m.color;
    ctx.beginPath();
    ctx.arc(px, y + 8, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  const plot = (color: string, pick: (s: { lumen: number; umbra: number }) => number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    samples.forEach((s, i) => {
      const px = x + 10 + (i / (samples.length - 1)) * (w - 20);
      const py = y + h - 8 - (pick(s) / max) * (h - 18);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  };
  plot(umbraColor, (s) => s.umbra);
  plot(lumenColor, (s) => s.lumen);
}

function drawCursor(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, 7, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(126, 240, 228, 0.9)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#14211f';
  ctx.stroke();
  ctx.restore();
}
