import * as THREE from 'three';
import type { XrPointer } from '../input/xr.ts';
import {
  CIRCUIT_MAPS,
  circuitProgress,
  dailyMesaPreset,
  loadBiomeRecords,
  loadDailyBest,
  MAP_PRESETS,
  type DailyMesaPreset,
  type GameSettings,
  type MapPreset,
} from './settings.ts';
import { AI_DIFFICULTY_APM, AI_DIFFICULTY_LABEL, AI_TEMPERAMENT_LABEL, type AiDifficulty, type AiTemperament } from '../sim/ai.ts';
import {
  BOARD_TWIST_HINT,
  BOARD_TWIST_IDS,
  BOARD_TWIST_LABEL,
  GUILD_LIVERIES,
  LIVERY_IDS,
  rivalLiveryFor,
  type BoardTwist,
  type LiveryId,
} from '../sim/defs.ts';
import { CAMPAIGN_TRIALS, loadCampaignProgress, type CampaignTrial } from '../sim/campaign.ts';
import { RIVALS, type RivalId } from '../theme/frontier.ts';

export type FrontMenuView = 'home' | 'maps' | 'campaign' | 'settings';

const AI_TEMPERAMENTS: { value: AiTemperament; label: string; hint: string }[] = [
  { value: 'scout', label: 'Scout', hint: 'Fast early pressure & raids' },
  { value: 'balanced', label: 'Balanced', hint: 'Adaptive skirmish & relics' },
  { value: 'siege', label: 'Siege', hint: 'Heavy Bulwark, turret, and Siege Mech waves' },
];

const AI_DIFFICULTIES: { value: AiDifficulty; label: string; hint: string }[] = [
  { value: 'casual', label: 'Casual', hint: `${AI_DIFFICULTY_APM.casual} APM · Relaxed pace & gentler waves` },
  { value: 'standard', label: 'Standard', hint: `${AI_DIFFICULTY_APM.standard} APM · Balanced skirmish pacing` },
  { value: 'commander', label: 'Commander', hint: `${AI_DIFFICULTY_APM.commander} APM · Sharp macro, Spires & Overcharge` },
];

const CAM_SPEEDS: { value: number; label: string }[] = [
  { value: 0.65, label: 'Slow' },
  { value: 1, label: 'Normal' },
  { value: 1.45, label: 'Fast' },
];

/**
 * Main Game Menu (desktop HTML + pokeable VR 3D buttons):
 * - Home: Quick Start (random map), Select Map, Settings
 * - Select Map: 3 prebuilt mesa options
 * - Settings: Audio volume/mute, Camera speed, Drill pause, Input Controls, and Developer Tools
 */
export class FrontMenu {
  readonly root: HTMLElement;
  readonly group = new THREE.Group();
  view: FrontMenuView = 'home';
  onQuickStart: () => void = () => {};
  onDailyMesa: (daily: DailyMesaPreset) => void = () => {};
  onSelectMap: (map: MapPreset) => void = () => {};
  onStartTrial: (trial: CampaignTrial) => void = () => {};
  onOpenControls: () => void = () => {};
  onOpenDev: () => void = () => {};
  onSettingsChange: (settings: GameSettings) => void = () => {};

  private settings: GameSettings;
  private seedOverride: number | null = null;
  private readonly buttons: THREE.Object3D[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly pokeBox = new THREE.Box3();
  private readonly pokedButtons = new Set<string>();

  constructor(parent: HTMLElement, initialSettings: GameSettings) {
    this.settings = { ...initialSettings };
    this.root = document.createElement('div');
    this.root.className = 'menu';
    this.root.dataset.testid = 'front-menu';
    parent.appendChild(this.root);
    this.group.name = 'front-menu';

    this.root.addEventListener('click', (ev) => {
      const target = (ev.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!target) return;
      ev.stopPropagation();
      this.activate(target.dataset.action ?? '', target.dataset.value);
    });
    this.root.addEventListener('input', (ev) => {
      const input = ev.target;
      if (!(input instanceof HTMLInputElement)) return;
      if (input.dataset.action === 'volume') {
        this.updateSettings({ sfxVolume: Math.max(0, Math.min(1, Number(input.value) / 100)) });
      }
    });
    this.root.addEventListener('change', (ev) => {
      const input = ev.target;
      if (!(input instanceof HTMLInputElement)) return;
      if (input.dataset.action === 'mute') {
        this.updateSettings({ muted: input.checked });
      } else if (input.dataset.action === 'pause-train') {
        this.updateSettings({ pauseTraining: input.checked });
      } else if (input.dataset.action === 'haptics') {
        this.updateSettings({ haptics: input.checked });
      } else if (input.dataset.action === 'shoulder-ray') {
        this.updateSettings({ shoulderRay: input.checked });
      } else if (input.dataset.action === 'drafting-tilt') {
        this.updateSettings({ draftingTilt: input.checked });
      }
    });

    this.render();
  }

  setVisible(on: boolean): void {
    this.root.classList.toggle('hidden', !on);
    this.group.visible = on;
    if (!on) return;
    this.render();
  }

  setView(next: FrontMenuView): void {
    if (this.view === next) return;
    this.view = next;
    this.render();
  }

  setSettings(next: GameSettings): void {
    this.settings = { ...next };
    this.render();
  }

  handleEscape(): boolean {
    if (this.view === 'home') return false;
    this.setView('home');
    return true;
  }

  poke(pointers: readonly XrPointer[], tips: readonly THREE.Vector3[] = []): void {
    if (!this.group.visible) return;
    let hovered: string | null = null;
    for (const pointer of pointers) {
      const id = this.hit(pointer.ray);
      if (id) {
        hovered = id;
        if (pointer.down) this.activateXr(id);
      }
    }
    const touchedNow = new Set<string>();
    for (const tip of tips) {
      for (const btn of this.buttons) {
        if (!btn.visible) continue;
        btn.updateWorldMatrix(true, false);
        this.pokeBox.setFromObject(btn);
        if (this.pokeBox.distanceToPoint(tip) <= 0.025) {
          const id = typeof btn.userData.poke === 'string' ? btn.userData.poke : '';
          if (id) {
            hovered = id;
            touchedNow.add(id);
            if (!this.pokedButtons.has(id)) this.activateXr(id);
          }
        }
      }
    }
    this.pokedButtons.clear();
    for (const id of touchedNow) this.pokedButtons.add(id);
    for (const btn of this.buttons) {
      const mesh = btn as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      const id = typeof mesh.userData.poke === 'string' ? mesh.userData.poke : '';
      const isHot = id === hovered;
      const base = mesh.userData.primary ? 0.28 : 0.16;
      mat.emissiveIntensity = isHot ? 0.72 : base;
      mesh.scale.setScalar(isHot ? 1.04 : 1);
    }
  }

  click(ray: THREE.Ray): void {
    if (!this.group.visible) return;
    const id = this.hit(ray);
    if (id) this.activateXr(id);
  }

  private updateSettings(patch: Partial<GameSettings>): void {
    this.settings = { ...this.settings, ...patch };
    this.onSettingsChange({ ...this.settings });
    this.render();
  }

  private activate(action: string, value?: string): void {
    if (action === 'quickstart') this.onQuickStart();
    else if (action === 'daily') this.onDailyMesa(dailyMesaPreset());
    else if (action === 'campaign') this.setView('campaign');
    else if (action === 'start-trial' && value) {
      const trial = CAMPAIGN_TRIALS.find((t) => t.id === value);
      if (trial) this.onStartTrial(trial);
    }
    else if (action === 'maps') this.setView('maps');
    else if (action === 'settings') this.setView('settings');
    else if (action === 'back') this.setView('home');
    else if (action === 'pick-map' && value) {
      const map = MAP_PRESETS.find((m) => m.id === value);
      if (map) {
        const seed = this.seedOverride ?? map.seed;
        this.onSelectMap({ ...map, seed });
      }
    } else if (action === 'new-seed') {
      this.seedOverride = Math.floor(1000 + Math.random() * 8999);
      this.render();
    } else if (action === 'cam-speed' && value) {
      const num = Number(value);
      if (Number.isFinite(num)) this.updateSettings({ cameraSpeed: num });
    } else if (action === 'ai-temp' && (value === 'scout' || value === 'balanced' || value === 'siege')) {
      this.updateSettings({ aiTemperament: value });
    } else if (action === 'rival' && (value === 'varn' || value === 'aegis')) {
      this.updateSettings({ rival: value as RivalId });
    } else if (action === 'ai-diff' && (value === 'casual' || value === 'standard' || value === 'commander')) {
      this.updateSettings({ aiDifficulty: value });
    } else if (action === 'livery' && value && LIVERY_IDS.includes(value as LiveryId)) {
      this.updateSettings({ playerLivery: value as LiveryId });
    } else if (action === 'board-twist' && value && BOARD_TWIST_IDS.includes(value as BoardTwist)) {
      this.updateSettings({ boardTwist: value as BoardTwist });
    } else if (action === 'controls') this.onOpenControls();
    else if (action === 'dev') this.onOpenDev();
  }

  private activateXr(id: string): void {
    if (id === 'home:quickstart') this.onQuickStart();
    else if (id === 'home:daily') this.onDailyMesa(dailyMesaPreset());
    else if (id === 'home:campaign') this.setView('campaign');
    else if (id.startsWith('trial:')) {
      const trial = CAMPAIGN_TRIALS.find((t) => t.id === id.slice(6));
      if (trial) this.onStartTrial(trial);
    }
    else if (id === 'home:maps') this.setView('maps');
    else if (id === 'home:settings') this.setView('settings');
    else if (id === 'nav:home') this.setView('home');
    else if (id.startsWith('map:')) {
      const map = MAP_PRESETS.find((m) => m.id === id.slice(4));
      if (map) this.onSelectMap({ ...map, seed: this.seedOverride ?? map.seed });
    } else if (id === 'set:seed') {
      this.seedOverride = Math.floor(1000 + Math.random() * 8999);
      this.render();
    } else if (id === 'set:mute') {
      this.updateSettings({ muted: !this.settings.muted });
    } else if (id === 'set:vol-') {
      this.updateSettings({ sfxVolume: Math.max(0, Math.round((this.settings.sfxVolume - 0.15) * 20) / 20) });
    } else if (id === 'set:vol+') {
      this.updateSettings({ sfxVolume: Math.min(1, Math.round((this.settings.sfxVolume + 0.15) * 20) / 20) });
    } else if (id === 'set:cam') {
      const idx = CAM_SPEEDS.findIndex((s) => Math.abs(s.value - this.settings.cameraSpeed) < 0.08);
      const next = CAM_SPEEDS[(idx + 1) % CAM_SPEEDS.length] ?? CAM_SPEEDS[1];
      this.updateSettings({ cameraSpeed: next.value });
    } else if (id === 'set:pause') {
      this.updateSettings({ pauseTraining: !this.settings.pauseTraining });
    } else if (id === 'set:haptics') {
      this.updateSettings({ haptics: !this.settings.haptics });
    } else if (id === 'set:aim') {
      this.updateSettings({ shoulderRay: !this.settings.shoulderRay });
    } else if (id === 'set:tilt') {
      this.updateSettings({ draftingTilt: !this.settings.draftingTilt });
    } else if (id === 'set:livery') {
      const idx = LIVERY_IDS.indexOf(this.settings.playerLivery);
      const next = LIVERY_IDS[(idx + 1) % LIVERY_IDS.length] ?? 'sunburst';
      this.updateSettings({ playerLivery: next });
    } else if (id === 'set:ai') {
      const idx = AI_TEMPERAMENTS.findIndex((t) => t.value === this.settings.aiTemperament);
      const next = AI_TEMPERAMENTS[(idx + 1) % AI_TEMPERAMENTS.length] ?? AI_TEMPERAMENTS[1];
      this.updateSettings({ aiTemperament: next.value });
    } else if (id === 'set:diff') {
      const idx = AI_DIFFICULTIES.findIndex((d) => d.value === this.settings.aiDifficulty);
      const next = AI_DIFFICULTIES[(idx + 1) % AI_DIFFICULTIES.length] ?? AI_DIFFICULTIES[1];
      this.updateSettings({ aiDifficulty: next.value });
    } else if (id === 'set:twist') {
      const idx = BOARD_TWIST_IDS.indexOf(this.settings.boardTwist);
      const next = BOARD_TWIST_IDS[(idx + 1) % BOARD_TWIST_IDS.length] ?? 'classic';
      this.updateSettings({ boardTwist: next });
    } else if (id === 'set:controls') this.onOpenControls();
    else if (id === 'set:dev') this.onOpenDev();
  }

  private render(): void {
    this.renderDom();
    this.renderVr();
  }

  private renderDom(): void {
    if (this.view === 'home') {
      const daily = dailyMesaPreset();
      const dailyBest = loadDailyBest(daily.dateKey);
      const dailyNote = dailyBest
        ? `★ Cleared ${Math.floor(dailyBest / 60)}:${String(dailyBest % 60).padStart(2, '0')}`
        : `${daily.map.name} · ${AI_TEMPERAMENT_LABEL[daily.temperament]} · #${daily.seed}`;
      const campaignDone = loadCampaignProgress().size;
      this.root.innerHTML = `
        <div class="menu-card">
          <div class="crest" aria-hidden="true"></div>
          <h1>Shattered Frontier</h1>
          <p>The Redline Corps mines fusion crystal from a shattered orbital megastructure. The Varn Brood is waking. The Aegis Wardens treat both as breaches.</p>
          <div class="menu-stack">
            <button type="button" class="primary" data-action="quickstart" data-testid="menu-quickstart">Quick Start</button>
            <button type="button" data-action="campaign" data-testid="menu-campaign">Campaign · Frontier Trials <small style="display:block;font-size:11px;opacity:0.85;">${campaignDone}/${CAMPAIGN_TRIALS.length} trials cleared</small></button>
            <button type="button" data-action="daily" data-testid="menu-daily">Today's Mesa <small style="display:block;font-size:11px;opacity:0.85;">${dailyNote}</small></button>
            <button type="button" data-action="maps" data-testid="menu-maps">Select Map</button>
            <button type="button" data-action="settings" data-testid="menu-settings">Settings</button>
          </div>
        </div>`;
      return;
    }

    if (this.view === 'campaign') {
      const done = loadCampaignProgress();
      const cards = CAMPAIGN_TRIALS.map((t) => {
        const cleared = done.has(t.id);
        const mapLabel = MAP_PRESETS.find((m) => m.id === t.mapId)?.name ?? t.mapId;
        const objLine = t.objectives.map((o) => o.label).join(' · ');
        return `<div class="campaign-card${cleared ? ' cleared' : ''}">
          <div>
            <h4>${cleared ? '✓ ' : ''}${t.title}</h4>
            <p>${t.blurb}</p>
            <div class="campaign-meta">${mapLabel} · ${AI_DIFFICULTY_LABEL[t.aiDifficulty]} · ${objLine}</div>
          </div>
          <button type="button" class="primary" data-action="start-trial" data-value="${t.id}" data-testid="campaign-${t.id}">${cleared ? 'Replay' : 'Play'}</button>
        </div>`;
      }).join('');
      this.root.innerHTML = `
        <div class="menu-card wide">
          <div class="menu-head">
            <h2>Frontier Trials (${done.size}/${CAMPAIGN_TRIALS.length})</h2>
            <button type="button" data-action="back" data-testid="menu-back">Back</button>
          </div>
          <div class="campaign-list">${cards}</div>
        </div>`;
      return;
    }

    if (this.view === 'maps') {
      const aiButtons = AI_TEMPERAMENTS.map((opt) => {
        const active = this.settings.aiTemperament === opt.value;
        const rival = rivalLiveryFor(this.settings.playerLivery, opt.value);
        return `<button type="button" class="seg-btn${active ? ' active' : ''}" data-action="ai-temp" data-value="${opt.value}" data-testid="ai-temp-${opt.value}" title="${opt.hint} (${rival.name})"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${rival.color};margin-right:5px;vertical-align:middle;"></span>${opt.label}</button>`;
      }).join('');
      const diffButtons = AI_DIFFICULTIES.map((opt) => {
        const active = this.settings.aiDifficulty === opt.value;
        return `<button type="button" class="seg-btn${active ? ' active' : ''}" data-action="ai-diff" data-value="${opt.value}" data-testid="ai-diff-${opt.value}" title="${opt.hint}">${opt.label}</button>`;
      }).join('');
      const twistButtons = BOARD_TWIST_IDS.map((id) => {
        const active = this.settings.boardTwist === id;
        return `<button type="button" class="seg-btn${active ? ' active' : ''}" data-action="board-twist" data-value="${id}" data-testid="board-twist-${id}" title="${BOARD_TWIST_HINT[id]}">${BOARD_TWIST_LABEL[id]}</button>`;
      }).join('');
      const records = loadBiomeRecords();
      const circuit = circuitProgress();
      const circuitNodes = CIRCUIT_MAPS.map((id) => {
        const preset = MAP_PRESETS.find((m) => m.id === id);
        const won = circuit.byMap[id];
        return `<span title="${preset?.name ?? id}${won ? ' (Cleared)' : ''}" style="display:inline-flex;align-items:center;gap:4px;font-size:11px;padding:2px 6px;border-radius:10px;border:1px solid ${won ? '#ffe066' : 'rgba(255,255,255,0.16)'};color:${won ? '#ffe066' : '#9aa3ad'};background:${won ? 'rgba(255,224,102,0.12)' : 'transparent'};">${won ? '◆' : '◇'} ${(preset?.name ?? id).split(' ')[0]}</span>`;
      }).join('');
      const circuitBanner = `<div class="setting-row" style="flex-direction:column;align-items:flex-start;gap:6px;">
        <span>Shard Circuit · <b>${circuit.cleared}/${circuit.total}</b>${circuit.mastered ? ' · <span style="color:#ffe066;">★ Frontier Marshal gilded trim unlocked</span>' : ''}</span>
        <div style="display:flex;flex-wrap:wrap;gap:5px;">${circuitNodes}</div>
      </div>`;
      const cards = MAP_PRESETS.map(
        (m, idx) => {
          const rec = records[m.id];
          const badge = rec && rec.wins > 0
            ? `<small style="color:#ffe066;display:block;margin-top:4px;">★ ${rec.wins}W${rec.bestSec ? ` · Best ${Math.floor(rec.bestSec / 60)}:${String(rec.bestSec % 60).padStart(2, '0')}` : ''} · ${rec.beaten.map((t) => AI_TEMPERAMENT_LABEL[t]).join('/')}</small>`
            : '';
          return `
          <button type="button" class="map-option${idx === 0 ? ' primary-outline' : ''}" data-action="pick-map" data-value="${m.id}" data-testid="map-${m.id}">
            <strong>${m.name}</strong>
            <span>${m.description}</span>${badge}
          </button>`;
        },
      ).join('');
      this.root.innerHTML = `
        <div class="menu-card menu-wide">
          <div class="menu-subhead">
            <h2>Select Map</h2>
            <button type="button" class="back-btn" data-action="back" data-testid="maps-back">Back</button>
          </div>
          ${circuitBanner}
          <div class="setting-row">
            <span>Challenge Level</span>
            <div class="setting-ctrl seg-group">${diffButtons}</div>
          </div>
          <div class="setting-row">
            <span>Rival temperament</span>
            <div class="setting-ctrl seg-group">${aiButtons}</div>
          </div>
          <div class="setting-row">
            <span>Rival faction</span>
            <div class="setting-ctrl seg-group">${(['varn', 'aegis'] as const).map((id) => {
              const profile = RIVALS[id];
              const active = (this.settings.rival ?? 'varn') === id;
              return `<button type="button" class="seg-btn${active ? ' active' : ''}" data-action="rival" data-value="${id}" data-testid="rival-${id}" title="${profile.blurb}"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${profile.color};margin-right:5px;vertical-align:middle;"></span>${profile.short}</button>`;
            }).join('')}</div>
          </div>
          <div class="setting-row">
            <span>Board Rules</span>
            <div class="setting-ctrl seg-group">${twistButtons}</div>
          </div>
          <div class="setting-row">
            <span>Mesa Seed</span>
            <div class="setting-ctrl">
              <b>${this.seedOverride ? `#${this.seedOverride}` : 'Preset'}</b>
              <button type="button" class="seg-btn" data-action="new-seed" data-testid="maps-new-seed">New Seed</button>
            </div>
          </div>
          <p>Choose a prebuilt mesa sector to launch skirmish mode.</p>
          <div class="map-grid">${cards}</div>
        </div>`;
      return;
    }

    const volPct = Math.round(this.settings.sfxVolume * 100);
    const camButtons = CAM_SPEEDS.map((opt) => {
      const active = Math.abs(this.settings.cameraSpeed - opt.value) < 0.08;
      return `<button type="button" class="seg-btn${active ? ' active' : ''}" data-action="cam-speed" data-value="${opt.value}" data-testid="cam-speed-${opt.label.toLowerCase()}">${opt.label}</button>`;
    }).join('');
    const liveryButtons = LIVERY_IDS.map((id) => {
      const liv = GUILD_LIVERIES[id];
      const active = this.settings.playerLivery === id;
      return `<button type="button" class="seg-btn${active ? ' active' : ''}" data-action="livery" data-value="${id}" data-testid="livery-${id}" title="${liv.name}"><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${liv.color};margin-right:5px;vertical-align:middle;"></span>${liv.name.split(' ')[0]}</button>`;
    }).join('');
    this.root.innerHTML = `
      <div class="menu-card menu-wide">
        <div class="menu-subhead">
          <h2>Settings</h2>
          <button type="button" class="back-btn" data-action="back" data-testid="settings-back">Back</button>
        </div>
        <div class="settings-list">
          <div class="setting-row">
            <span>Sound Effects</span>
            <div class="setting-ctrl">
              <label class="toggle-inline"><input type="checkbox" data-action="mute" data-testid="settings-mute" ${this.settings.muted ? 'checked' : ''} /> Mute</label>
              <input type="range" min="0" max="100" step="5" value="${volPct}" data-action="volume" data-testid="settings-volume" aria-label="Sound volume" />
              <b class="vol-readout">${this.settings.muted ? 'Muted' : `${volPct}%`}</b>
            </div>
          </div>
          <div class="setting-row">
            <span>Camera Speed</span>
            <div class="setting-ctrl seg-group">${camButtons}</div>
          </div>
          <div class="setting-row">
            <span>Corps Livery</span>
            <div class="setting-ctrl seg-group">${liveryButtons}</div>
          </div>
          <div class="setting-row">
            <span>Training Drills</span>
            <label class="toggle-inline"><input type="checkbox" data-action="pause-train" data-testid="settings-pause-train" ${this.settings.pauseTraining ? 'checked' : ''} /> Pause match during drill</label>
          </div>
          <div class="setting-row">
            <span>Pulses</span>
            <label class="toggle-inline"><input type="checkbox" data-action="haptics" data-testid="settings-haptics" ${this.settings.haptics ? 'checked' : ''} /> Pulse on orders</label>
          </div>
          <div class="setting-row">
            <span>VR Aiming</span>
            <label class="toggle-inline"><input type="checkbox" data-action="shoulder-ray" data-testid="settings-shoulder-ray" ${this.settings.shoulderRay ? 'checked' : ''} /> Shoulder ray (steady far aim)</label>
          </div>
          <div class="setting-row">
            <span>Table Ergonomics</span>
            <label class="toggle-inline"><input type="checkbox" data-action="drafting-tilt" data-testid="settings-drafting-tilt" ${this.settings.draftingTilt ? 'checked' : ''} /> 12° drafting-table tilt</label>
          </div>
          <div class="setting-row">
            <span>Input Bindings</span>
            <button type="button" data-action="controls" data-testid="settings-controls">Open Controls</button>
          </div>
        </div>
        <div class="settings-footer">
          <button type="button" class="dev-entry" data-action="dev" data-testid="settings-dev">Developer Tools</button>
        </div>
      </div>`;
  }

  private renderVr(): void {
    for (const btn of this.buttons) {
      this.group.remove(btn);
      const mesh = btn as THREE.Mesh;
      mesh.geometry?.dispose();
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.map?.dispose();
      mat.dispose();
    }
    this.buttons.length = 0;

    if (this.view === 'home') {
      const daily = dailyMesaPreset();
      const done = loadCampaignProgress().size;
      this.makeButton('home:quickstart', 'Quick Start', -0.25, 1.48, -1.25, true);
      this.makeButton('home:campaign', `Campaign (${done}/${CAMPAIGN_TRIALS.length})`, 0.25, 1.48, -1.25);
      this.makeButton('home:daily', `Daily: ${daily.map.name.split(' ')[0]}`, -0.25, 1.28, -1.25);
      this.makeButton('home:maps', 'Select Map', 0.25, 1.28, -1.25);
      this.makeButton('home:settings', 'Settings', 0, 1.08, -1.25);
      return;
    }
    if (this.view === 'campaign') {
      const done = loadCampaignProgress();
      CAMPAIGN_TRIALS.forEach((t, i) => {
        const mark = done.has(t.id) ? '✓ ' : '';
        this.makeButton(`trial:${t.id}`, `${mark}${t.title}`, 0, 1.62 - i * 0.17, -1.25, i === 0);
      });
      this.makeButton('nav:home', 'Back', 0, 0.72, -1.25);
      return;
    }
    if (this.view === 'maps') {
      const records = loadBiomeRecords();
      const skirmish = MAP_PRESETS.filter((m) => !m.sandbox);
      const sandbox = MAP_PRESETS.find((m) => m.sandbox);
      const cols = skirmish.length > 4 ? 3 : 2;
      const dx = cols === 3 ? 0.46 : 0.5;
      skirmish.forEach((m, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const rec = records[m.id];
        const label = rec && rec.wins > 0 ? `★ ${m.name} (${rec.wins}W)` : m.name;
        this.makeButton(`map:${m.id}`, label, (col - (cols - 1) * 0.5) * dx, 1.5 - row * 0.19, -1.25, i === 0);
      });
      if (sandbox) {
        this.makeButton(`map:${sandbox.id}`, 'Sandbox (No Enemies)', -0.46, 1.11, -1.25);
        this.makeButton('set:diff', `Challenge: ${AI_DIFFICULTY_LABEL[this.settings.aiDifficulty]} (${AI_DIFFICULTY_APM[this.settings.aiDifficulty]} APM)`, 0, 1.11, -1.25);
        this.makeButton('set:ai', `Style: ${AI_TEMPERAMENT_LABEL[this.settings.aiTemperament]}`, 0.46, 1.11, -1.25);
        this.makeButton('set:twist', `Rules: ${BOARD_TWIST_LABEL[this.settings.boardTwist]}`, -0.46, 0.91, -1.25);
        this.makeButton('set:seed', this.seedOverride ? `Seed #${this.seedOverride}` : 'New Seed', 0, 0.91, -1.25);
        this.makeButton('nav:home', 'Back', 0.46, 0.91, -1.25);
      } else {
        this.makeButton('set:diff', `Challenge: ${AI_DIFFICULTY_LABEL[this.settings.aiDifficulty]} (${AI_DIFFICULTY_APM[this.settings.aiDifficulty]} APM)`, -0.46, 1.02, -1.25);
        this.makeButton('set:ai', `Style: ${AI_TEMPERAMENT_LABEL[this.settings.aiTemperament]}`, 0, 1.02, -1.25);
        this.makeButton('set:twist', `Rules: ${BOARD_TWIST_LABEL[this.settings.boardTwist]}`, 0.46, 1.02, -1.25);
        this.makeButton('set:seed', this.seedOverride ? `Seed #${this.seedOverride}` : 'New Seed', -0.26, 0.82, -1.25);
        this.makeButton('nav:home', 'Back', 0.26, 0.82, -1.25);
      }
      return;
    }
    const camOpt = CAM_SPEEDS.find((s) => Math.abs(s.value - this.settings.cameraSpeed) < 0.08) ?? CAM_SPEEDS[1];
    const liveryName = GUILD_LIVERIES[this.settings.playerLivery]?.name.split(' ')[0] ?? 'Sunburst';
    this.makeButton('set:mute', this.settings.muted ? 'Sound: Muted' : `Sound: ${Math.round(this.settings.sfxVolume * 100)}%`, -0.44, 1.44, -1.25);
    this.makeButton('set:cam', `Cam: ${camOpt.label}`, 0, 1.44, -1.25);
    this.makeButton('set:livery', `Livery: ${liveryName}`, 0.44, 1.44, -1.25);
    this.makeButton('set:pause', this.settings.pauseTraining ? 'Drill Pause: On' : 'Drill Pause: Off', -0.44, 1.24, -1.25);
    this.makeButton('set:tilt', this.settings.draftingTilt ? 'Table: 12° Tilt' : 'Table: Flat', 0, 1.24, -1.25);
    this.makeButton('set:controls', 'Controls', 0.44, 1.24, -1.25);
    this.makeButton('set:dev', 'Developer Tools', -0.44, 1.04, -1.25);
    this.makeButton('set:haptics', this.settings.haptics ? 'Haptics: On' : 'Haptics: Off', 0, 1.04, -1.25);
    this.makeButton('set:aim', this.settings.shoulderRay ? 'Aim: Shoulder' : 'Aim: Wrist', 0.44, 1.04, -1.25);
    this.makeButton('nav:home', 'Back', 0, 0.84, -1.25);
  }

  private hit(ray: THREE.Ray): string | null {
    this.raycaster.ray.copy(ray);
    const hit = this.raycaster.intersectObjects(this.buttons, true)[0];
    let obj: THREE.Object3D | null = hit?.object ?? null;
    while (obj) {
      if (typeof obj.userData.poke === 'string') return obj.userData.poke;
      obj = obj.parent;
    }
    return null;
  }

  private makeButton(id: string, label: string, x: number, y: number, z: number, primary = false): THREE.Mesh {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = primary ? '#3a2914' : '#241c14';
      ctx.fillRect(0, 0, 512, 160);
      ctx.strokeStyle = primary ? '#f6c36c' : '#e39b3a';
      ctx.lineWidth = primary ? 12 : 8;
      ctx.strokeRect(8, 8, 496, 144);
      ctx.fillStyle = '#f4efe4';
      ctx.font = '44px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 256, 80);
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.15, 0.03),
      new THREE.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0.15, emissive: '#e39b3a', emissiveIntensity: primary ? 0.28 : 0.16 }),
    );
    mesh.position.set(x, y, z);
    mesh.name = id;
    mesh.userData.poke = id;
    mesh.userData.primary = primary;
    this.group.add(mesh);
    this.buttons.push(mesh);
    return mesh;
  }
}
