import * as THREE from 'three';
import type { XrPointer } from '../input/xr.ts';
import {
  HOVER_TIP_SIZES,
  loadDrillRecords,
  MAP_PRESETS,
  medalColor,
  serviceRecordSummary,
  type DailyMesaPreset,
  type GameSettings,
  type HoverTipSize,
  type MapPreset,
} from './settings.ts';
import {
  AI_DIFFICULTY_APM,
  AI_DIFFICULTY_LABEL,
  AI_TEMPERAMENT_LABEL,
  type AiDifficulty,
  type AiTemperament,
} from '../sim/ai.ts';
import {
  BIOME_THEMES,
  BOARD_TWIST_IDS,
  BOARD_TWIST_LABEL,
  BUILDING_STATS,
  GUILD_LIVERIES,
  LIVERY_IDS,
  MAP_SIZES,
  type BoardTwist,
  type MapSize,
} from '../sim/defs.ts';
import { CAMPAIGN_TRIALS, loadCampaignProgress, type CampaignTrial } from '../sim/campaign.ts';
import { SCENE_CATALOG } from '../training/catalog.ts';
import { FIELD_DRILL_CATALOG } from '../training/field-catalog.ts';
import { PLAYER_FACTION_IDS, PLAYER_FACTIONS, RIVAL_IDS, RIVALS, type PlayerFactionId, type RivalId } from '../theme/frontier.ts';
import { SOUNDTRACK_TRACKS, TRACK_IDS, trackById, type MusicSelection } from '../audio/soundtrack.ts';

export type FrontMenuView = 'home' | 'campaign' | 'drills' | 'records' | 'maps' | 'settings' | 'settings-audio' | 'settings-vrcam';
const DRILL_PAGE_SIZE = 4;
const TURN_MODES: readonly (0 | 30 | 45)[] = [0, 30, 45];

const AI_TEMPERAMENTS: { value: AiTemperament; label: string; hint: string }[] = [
  { value: 'scout', label: 'Scout', hint: 'Fast raids' },
  { value: 'balanced', label: 'Balanced', hint: 'Adaptive skirmish' },
  { value: 'siege', label: 'Siege', hint: 'Heavy waves' },
];

const AI_DIFFICULTIES: { value: AiDifficulty; label: string; hint: string }[] = [
  { value: 'casual', label: 'Casual', hint: `${AI_DIFFICULTY_APM.casual} APM cap` },
  { value: 'standard', label: 'Standard', hint: `${AI_DIFFICULTY_APM.standard} APM cap` },
  { value: 'commander', label: 'Commander', hint: `${AI_DIFFICULTY_APM.commander} APM cap` },
];

const CAM_SPEEDS: { value: number; label: string }[] = [
  { value: 0.65, label: 'Slow' },
  { value: 1, label: 'Normal' },
  { value: 1.45, label: 'Fast' },
];

function shortShardTag(map: MapPreset): string {
  if (map.sandbox) return 'Sandbox · No enemies';
  switch (map.id) {
    case 'shattered-mesa': return '+15% Crystal gather';
    case 'twin-spires': return '+0.5m high-ground range';
    case 'sun-basin': return '+20% training speed';
    case 'frost-rift': return '+15% ice stride';
    case 'mirror-atoll': return '+12% dry stride';
    case 'stepped-quarry': return '+15% high-ground dmg';
    case 'grand-frontier': return '512×512 Grand Theater · Vast Expanse';
    default: return 'Skirmish sector';
  }
}

function wrapIndex(index: number, delta: number, length: number): number {
  return (index + delta + length) % length;
}

/**
 * Command-Slate Main Menu (desktop/phone HTML + pokeable VR 3D tiles).
 * Strictly <= 4 levels deep, 2x2 beveled tiles, paged never scrolling, one primary CTA per screen.
 */
export class FrontMenu {
  readonly root: HTMLElement;
  readonly group = new THREE.Group();
  view: FrontMenuView = 'home';
  onQuickStart: () => void = () => {};
  onDailyMesa: (daily: DailyMesaPreset) => void = () => {};
  onSelectMap: (map: MapPreset) => void = () => {};
  onStartTrial: (trial: CampaignTrial) => void = () => {};
  onLaunchDrill: (sceneId: string) => void = () => {};
  onOpenControls: () => void = () => {};
  onOpenDev: () => void = () => {};
  onOpenCemetery: () => void = () => {};
  onSettingsChange: (settings: GameSettings) => void = () => {};

  private settings: GameSettings;
  private selectedMapIndex = 0;
  private seedOverride: number | null = null;
  private drillTab: 'hall' | 'field' = 'hall';
  private drillPage = 0;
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
      if (ev.target instanceof HTMLInputElement) return;
      const target = (ev.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!target) return;
      ev.stopPropagation();
      this.activate(target.dataset.action ?? '', target.dataset.value);
    });
    this.root.addEventListener('input', (ev) => {
      const input = ev.target;
      if (!(input instanceof HTMLInputElement)) return;
      if (input.dataset.action === 'volume') {
        const pct = Math.max(0, Math.min(100, Math.round(Number(input.value))));
        this.settings = { ...this.settings, sfxVolume: pct / 100 };
        const readout = this.root.querySelector<HTMLElement>('[data-testid="volume-readout"]');
        if (readout) readout.textContent = this.settings.muted ? 'Off' : `${pct}%`;
        this.onSettingsChange({ ...this.settings });
      } else if (input.dataset.action === 'ring-smoothness') {
        const val = Math.max(1, Math.min(10, Math.round(Number(input.value))));
        this.settings = { ...this.settings, ringSmoothness: val };
        const readout = this.root.querySelector<HTMLElement>('[data-testid="ring-smoothness-readout"]');
        if (readout) readout.textContent = `${val}×`;
        this.onSettingsChange({ ...this.settings });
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
      } else if (input.dataset.action === 'foveated-rendering') {
        this.updateSettings({ foveatedRendering: input.checked });
      } else if (input.dataset.action === 'show-fps') {
        this.updateSettings({ showFps: input.checked });
      }
    });

    this.render();
  }

  setVisible(on: boolean): void {
    this.root.classList.toggle('hidden', !on);
    this.group.visible = on;
    if (!on) {
      this.unloadVr();
      return;
    }
    this.render();
  }

  /** Dispose and remove all 3D VR button meshes/textures when the menu is closed. */
  unloadVr(): void {
    for (const btn of this.buttons) {
      this.group.remove(btn);
      const mesh = btn as THREE.Mesh;
      mesh.geometry?.dispose();
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.map?.dispose();
      mat.dispose();
    }
    this.buttons.length = 0;
    this.pokedButtons.clear();
  }

  setView(next: FrontMenuView): void {
    if (this.view === next) return;
    this.view = next;
    this.render();
  }

  setSettings(next: GameSettings): void {
    const sliderOnly = this.nonSliderSettingsEqual(this.settings, next);
    this.settings = { ...next };
    if (sliderOnly && this.root.childElementCount > 0) {
      this.syncSlidersInPlace();
      this.renderVr();
      return;
    }
    this.render();
  }

  private nonSliderSettingsEqual(a: GameSettings, b: GameSettings): boolean {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof GameSettings>;
    for (const k of keys) {
      if (k === 'sfxVolume' || k === 'ringSmoothness') continue;
      if (a[k] !== b[k]) return false;
    }
    return true;
  }

  private syncSlidersInPlace(): void {
    const volPct = Math.round(this.settings.sfxVolume * 100);
    const volInput = this.root.querySelector<HTMLInputElement>('[data-testid="settings-volume"]');
    if (volInput && document.activeElement !== volInput) volInput.value = String(volPct);
    const volReadout = this.root.querySelector<HTMLElement>('[data-testid="volume-readout"]');
    if (volReadout) volReadout.textContent = this.settings.muted ? 'Off' : `${volPct}%`;
    const smooth = this.settings.ringSmoothness ?? 1;
    const smoothInput = this.root.querySelector<HTMLInputElement>('[data-testid="settings-ring-smoothness"]');
    if (smoothInput && document.activeElement !== smoothInput) smoothInput.value = String(smooth);
    const smoothReadout = this.root.querySelector<HTMLElement>('[data-testid="ring-smoothness-readout"]');
    if (smoothReadout) smoothReadout.textContent = `${smooth}×`;
  }

  handleEscape(): boolean {
    if (this.view === 'settings-audio' || this.view === 'settings-vrcam') {
      this.setView('settings');
      return true;
    }
    if (this.view === 'home') return false;
    this.setView('home');
    return true;
  }

  vrButtons(): { id: string; position: number[]; normal: number[] }[] {
    if (!this.group.visible) return [];
    this.group.updateWorldMatrix(true, true);
    const out: { id: string; position: number[]; normal: number[] }[] = [];
    for (const btn of this.buttons) {
      if (!btn.visible || typeof btn.userData.poke !== 'string') continue;
      const worldPos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      btn.getWorldPosition(worldPos);
      btn.getWorldQuaternion(quat);
      const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(quat).normalize();
      worldPos.addScaledVector(normal, 0.016);
      out.push({
        id: btn.userData.poke,
        position: [worldPos.x, worldPos.y, worldPos.z],
        normal: [normal.x, normal.y, normal.z],
      });
    }
    return out;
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
      const base = mesh.userData.primary ? 0.24 : 0.1;
      mat.emissiveIntensity = isHot ? 0.56 : base;
      mesh.scale.setScalar(isHot ? 1.04 : 1);
    }
  }

  click(ray: THREE.Ray): void {
    if (!this.group.visible) return;
    const id = this.hit(ray);
    if (id) this.activateXr(id);
  }

  private get selectedMap(): MapPreset {
    return MAP_PRESETS[this.selectedMapIndex] ?? MAP_PRESETS[0];
  }

  private updateSettings(patch: Partial<GameSettings>): void {
    this.settings = { ...this.settings, ...patch };
    this.onSettingsChange({ ...this.settings });
    this.render();
  }

  private stepShard(delta: number): void {
    this.selectedMapIndex = wrapIndex(this.selectedMapIndex, delta, MAP_PRESETS.length);
    this.seedOverride = null;
    const nextSize: MapSize = this.selectedMap.size ?? 40;
    this.updateSettings({ mapSize: nextSize });
  }

  private stepMapSize(delta: number): void {
    const cur = Math.max(0, MAP_SIZES.indexOf(this.settings.mapSize ?? (this.selectedMap.size ?? 40)));
    this.updateSettings({ mapSize: MAP_SIZES[wrapIndex(cur, delta, MAP_SIZES.length)] });
  }

  private stepDiff(delta: number): void {
    const idx = Math.max(0, AI_DIFFICULTIES.findIndex((d) => d.value === this.settings.aiDifficulty));
    this.updateSettings({ aiDifficulty: AI_DIFFICULTIES[wrapIndex(idx, delta, AI_DIFFICULTIES.length)].value });
  }

  private stepAi(delta: number): void {
    const idx = Math.max(0, AI_TEMPERAMENTS.findIndex((t) => t.value === this.settings.aiTemperament));
    this.updateSettings({ aiTemperament: AI_TEMPERAMENTS[wrapIndex(idx, delta, AI_TEMPERAMENTS.length)].value });
  }

  private stepRival(delta: number): void {
    const current = (this.settings.rival ?? 'varn') as RivalId;
    const idx = Math.max(0, RIVAL_IDS.indexOf(current));
    this.updateSettings({ rival: RIVAL_IDS[wrapIndex(idx, delta, RIVAL_IDS.length)] });
  }

  private musicLabel(): { title: string; sub: string } {
    const sel: MusicSelection = this.settings.musicTrack ?? 'auto';
    if (sel === 'auto') return { title: `Auto (${SOUNDTRACK_TRACKS.length} Tracks)`, sub: 'Shuffled by shard' };
    const idx = Math.max(0, TRACK_IDS.indexOf(sel));
    const t = trackById(sel);
    return { title: `${idx + 1}/${SOUNDTRACK_TRACKS.length} · ${t.title}`, sub: `${t.vibe} · ${t.bpm} BPM` };
  }

  private stepMusic(delta: number): void {
    const list: MusicSelection[] = ['auto', ...TRACK_IDS];
    const cur = Math.max(0, list.indexOf(this.settings.musicTrack ?? 'auto'));
    this.updateSettings({ musicTrack: list[wrapIndex(cur, delta, list.length)] });
  }

  private stepLivery(delta: number): void {
    const idx = Math.max(0, LIVERY_IDS.indexOf(this.settings.playerLivery));
    this.updateSettings({ playerLivery: LIVERY_IDS[wrapIndex(idx, delta, LIVERY_IDS.length)] });
  }

  private stepCorps(delta: number): void {
    const cur = (this.settings.playerFaction ?? 'redline') as PlayerFactionId;
    const idx = Math.max(0, PLAYER_FACTION_IDS.indexOf(cur));
    this.updateSettings({ playerFaction: PLAYER_FACTION_IDS[wrapIndex(idx, delta, PLAYER_FACTION_IDS.length)] });
  }

  private stepTwist(delta: number): void {
    const cur = (this.settings.boardTwist ?? 'classic') as BoardTwist;
    const idx = Math.max(0, BOARD_TWIST_IDS.indexOf(cur));
    this.updateSettings({ boardTwist: BOARD_TWIST_IDS[wrapIndex(idx, delta, BOARD_TWIST_IDS.length)] });
  }

  private drillList(): { id: string; title: string; sub: string }[] {
    if (this.drillTab === 'hall') {
      return SCENE_CATALOG.map((s) => ({
        id: s.id,
        title: s.title,
        sub: BUILDING_STATS[s.building]?.label ?? s.building,
      }));
    }
    return FIELD_DRILL_CATALOG.map((d) => ({
      id: d.id,
      title: d.title,
      sub: `Field · ${d.mechanic}`,
    }));
  }

  private launchSelectedSkirmish(): void {
    const map = this.selectedMap;
    this.onSelectMap({ ...map, seed: this.seedOverride ?? map.seed, size: this.settings.mapSize ?? map.size ?? 40 });
  }

  private launchSandbox(): void {
    const preset = MAP_PRESETS.find((m) => m.id === 'sandbox-mesa');
    if (!preset) return;
    this.onSelectMap({ ...preset, seed: preset.seed, size: 40 });
  }

  private activate(action: string, value?: string): void {
    if (action === 'quickstart') this.onQuickStart();
    else if (action === 'sandbox') this.launchSandbox();
    else if (action === 'campaign') this.setView('campaign');
    else if (action === 'records') this.setView('records');
    else if (action === 'cemetery') this.onOpenCemetery();
    else if (action === 'drills') {
      this.drillPage = 0;
      this.setView('drills');
    } else if (action === 'drill-tab' && (value === 'hall' || value === 'field')) {
      this.drillTab = value;
      this.drillPage = 0;
      this.render();
    } else if (action === 'drill-prev') {
      this.drillPage = Math.max(0, this.drillPage - 1);
      this.render();
    } else if (action === 'drill-next') {
      const maxP = Math.max(0, Math.ceil(this.drillList().length / DRILL_PAGE_SIZE) - 1);
      this.drillPage = Math.min(maxP, this.drillPage + 1);
      this.render();
    } else if (action === 'launch-drill' && value) {
      this.onLaunchDrill(value);
    } else if (action === 'start-trial' && value) {
      const trial = CAMPAIGN_TRIALS.find((t) => t.id === value);
      if (trial) this.onStartTrial(trial);
    } else if (action === 'maps') this.setView('maps');
    else if (action === 'settings') this.setView('settings');
    else if (action === 'settings-audio') this.setView('settings-audio');
    else if (action === 'settings-vrcam') this.setView('settings-vrcam');
    else if (action === 'back') this.setView('home');
    else if (action === 'back-settings') this.setView('settings');
    else if (action === 'launch-skirmish') this.launchSelectedSkirmish();
    else if (action === 'shard-prev') this.stepShard(-1);
    else if (action === 'shard-next') this.stepShard(1);
    else if (action === 'diff-prev') this.stepDiff(-1);
    else if (action === 'diff-next') this.stepDiff(1);
    else if (action === 'ai-prev') this.stepAi(-1);
    else if (action === 'ai-next') this.stepAi(1);
    else if (action === 'rival-prev') this.stepRival(-1);
    else if (action === 'rival-next') this.stepRival(1);
    else if (action === 'livery-prev') this.stepLivery(-1);
    else if (action === 'livery-next') this.stepLivery(1);
    else if (action === 'music-prev') this.stepMusic(-1);
    else if (action === 'music-next') this.stepMusic(1);
    else if (action === 'corps-next') this.stepCorps(1);
    else if (action === 'twist-next') this.stepTwist(1);
    else if (action === 'size-next') this.stepMapSize(1);
    else if (action === 'new-seed') {
      this.seedOverride = Math.floor(1000 + Math.random() * 8999);
      this.render();
    } else if (action === 'cam-speed' && value) {
      const num = Number(value);
      if (Number.isFinite(num)) this.updateSettings({ cameraSpeed: num });
    } else if (action === 'snap-turn' && value) {
      const num = Number(value);
      if (num === 0 || num === 30 || num === 45) this.updateSettings({ snapTurnDeg: num });
    } else if (action === 'hover-tip-size' && value) {
      if (HOVER_TIP_SIZES.includes(value as HoverTipSize)) {
        this.updateSettings({ hoverTipSize: value as HoverTipSize });
      }
    } else if (action === 'controls') this.onOpenControls();
    else if (action === 'dev') this.onOpenDev();
  }

  private activateXr(id: string): void {
    if (id === 'home:quickstart') this.onQuickStart();
    else if (id === 'home:sandbox') this.launchSandbox();
    else if (id === 'home:campaign') this.setView('campaign');
    else if (id === 'nav:records') this.setView('records');
    else if (id === 'nav:drills') {
      this.drillPage = 0;
      this.setView('drills');
    } else if (id === 'drills:tab:hall' || id === 'drills:tab:field') {
      this.drillTab = id.endsWith('field') ? 'field' : 'hall';
      this.drillPage = 0;
      this.render();
    } else if (id === 'drills:prev') {
      this.drillPage = Math.max(0, this.drillPage - 1);
      this.render();
    } else if (id === 'drills:next') {
      const maxP = Math.max(0, Math.ceil(this.drillList().length / DRILL_PAGE_SIZE) - 1);
      this.drillPage = Math.min(maxP, this.drillPage + 1);
      this.render();
    } else if (id.startsWith('drills:play:')) {
      this.onLaunchDrill(id.slice(12));
    }
    else if (id === 'home:maps') this.setView('maps');
    else if (id === 'home:settings') this.setView('settings');
    else if (id === 'nav:home') this.setView('home');
    else if (id === 'nav:settings') this.setView('settings');
    else if (id.startsWith('trial:')) {
      const trial = CAMPAIGN_TRIALS.find((t) => t.id === id.slice(6));
      if (trial) this.onStartTrial(trial);
    } else if (id === 'skirmish:shard') this.stepShard(1);
    else if (id === 'skirmish:diff') this.stepDiff(1);
    else if (id === 'skirmish:ai') this.stepAi(1);
    else if (id === 'skirmish:rival') this.stepRival(1);
    else if (id === 'skirmish:twist') this.stepTwist(1);
    else if (id === 'skirmish:size') this.stepMapSize(1);
    else if (id === 'skirmish:seed') {
      this.seedOverride = Math.floor(1000 + Math.random() * 8999);
      this.render();
    } else if (id === 'skirmish:launch') this.launchSelectedSkirmish();
    else if (id === 'set:audio') this.setView('settings-audio');
    else if (id === 'set:vrcam') this.setView('settings-vrcam');
    else if (id === 'set:controls') this.onOpenControls();
    else if (id === 'set:dev') this.onOpenDev();
    else if (id === 'open-cemetery') this.onOpenCemetery();
    else if (id === 'set:mute') this.updateSettings({ muted: !this.settings.muted });
    else if (id === 'set:haptics') this.updateSettings({ haptics: !this.settings.haptics });
    else if (id === 'set:pause') this.updateSettings({ pauseTraining: !this.settings.pauseTraining });
    else if (id === 'set:livery') this.stepLivery(1);
    else if (id === 'set:music') this.stepMusic(1);
    else if (id === 'set:corps') this.stepCorps(1);
    else if (id === 'set:cam') {
      const idx = CAM_SPEEDS.findIndex((s) => Math.abs(s.value - this.settings.cameraSpeed) < 0.08);
      this.updateSettings({ cameraSpeed: CAM_SPEEDS[wrapIndex(Math.max(0, idx), 1, CAM_SPEEDS.length)].value });
    } else if (id === 'set:aim') this.updateSettings({ shoulderRay: !this.settings.shoulderRay });
    else if (id === 'set:tilt') this.updateSettings({ draftingTilt: !this.settings.draftingTilt });
    else if (id === 'set:foveation') this.updateSettings({ foveatedRendering: !this.settings.foveatedRendering });
    else if (id === 'set:turn') {
      const cur = TURN_MODES.indexOf(this.settings.snapTurnDeg ?? 0);
      this.updateSettings({ snapTurnDeg: TURN_MODES[wrapIndex(Math.max(0, cur), 1, TURN_MODES.length)] });
    } else if (id === 'set:smooth') {
      const steps = [1, 2, 4, 6, 8, 10];
      const cur = steps.findIndex((v) => v >= (this.settings.ringSmoothness ?? 1));
      this.updateSettings({ ringSmoothness: steps[wrapIndex(Math.max(0, cur), 1, steps.length)] });
    } else if (id === 'set:tips') {
      const cur = HOVER_TIP_SIZES.indexOf(this.settings.hoverTipSize ?? 'compact');
      this.updateSettings({ hoverTipSize: HOVER_TIP_SIZES[wrapIndex(Math.max(0, cur), 1, HOVER_TIP_SIZES.length)] });
    }
  }

  private render(): void {
    this.renderDom();
    this.renderVr();
  }

  private renderDom(): void {
    if (this.view === 'home') {
      const done = loadCampaignProgress().size;
      this.root.innerHTML = `
        <div class="slate-card">
          <div class="slate-head">
            <div class="slate-brand">
              <div class="crest" aria-hidden="true"></div>
              <h1>Shattered Frontier</h1>
            </div>
            <span class="slate-badge">Redline Command</span>
          </div>
          <p class="slate-tagline">Command orbital shards, bridge the rift, break the Brood and Wardens.</p>
          <div class="slate-grid">
            <button type="button" class="slate-tile primary" data-action="quickstart" data-testid="menu-quickstart">
              <strong>Quick Drop</strong>
              <small>Instant skirmish launch</small>
            </button>
            <button type="button" class="slate-tile" data-action="campaign" data-testid="menu-campaign">
              <strong>Campaign</strong>
              <small>${done}/${CAMPAIGN_TRIALS.length} trials cleared</small>
            </button>
            <button type="button" class="slate-tile" data-action="maps" data-testid="menu-maps">
              <strong>Skirmish</strong>
              <small>Shard, difficulty &amp; rival</small>
            </button>
            <button type="button" class="slate-tile" data-action="settings" data-testid="menu-settings">
              <strong>Settings</strong>
              <small>Audio, controls &amp; VR</small>
            </button>
            <button type="button" class="slate-tile" data-action="sandbox" data-testid="menu-sandbox" style="grid-column: 1 / -1;">
              <strong>Sandbox (No Enemy)</strong>
              <small>Open map · Extra veins &amp; relics · Build, test &amp; zoom freely</small>
            </button>
          </div>
        </div>`;
      return;
    }

    if (this.view === 'campaign') {
      const done = loadCampaignProgress();
      const firstOpen = CAMPAIGN_TRIALS.find((t) => !done.has(t.id))?.id ?? CAMPAIGN_TRIALS[0]?.id;
      const cards = CAMPAIGN_TRIALS.map((t) => {
        const cleared = done.has(t.id);
        const primary = t.id === firstOpen;
        const mapLabel = MAP_PRESETS.find((m) => m.id === t.mapId)?.name ?? t.mapId;
        return `<button type="button" class="slate-trial${cleared ? ' cleared' : ''}${primary ? ' primary' : ''}" data-action="start-trial" data-value="${t.id}" data-testid="campaign-${t.id}">
          <strong>${cleared ? '✓ ' : ''}${t.title}</strong>
          <small>${mapLabel} · ${AI_DIFFICULTY_LABEL[t.aiDifficulty]}</small>
        </button>`;
      }).join('');
      this.root.innerHTML = `
        <div class="slate-card slate-wide">
          <div class="slate-head">
            <h2>Frontier Trials (${done.size}/${CAMPAIGN_TRIALS.length})</h2>
            <div class="slate-inline">
              <button type="button" class="slate-btn" data-action="drills" data-testid="menu-drills">Drills</button>
              <button type="button" class="slate-btn" data-action="records" data-testid="menu-records">Records</button>
              <button type="button" class="slate-btn" data-action="cemetery" data-testid="menu-cemetery-campaign">Cemetery</button>
              <button type="button" class="slate-btn" data-action="back" data-testid="menu-back">Back</button>
            </div>
          </div>
          <div class="slate-campaign-grid">${cards}</div>
        </div>`;
      return;
    }

    if (this.view === 'records') {
      const rec = serviceRecordSummary(loadCampaignProgress().size, CAMPAIGN_TRIALS.length);
      this.root.innerHTML = `
        <div class="slate-card">
          <div class="slate-head">
            <h2>Service Record</h2>
            <div class="slate-inline">
              <button type="button" class="slate-btn" data-action="cemetery" data-testid="menu-cemetery">Fallen Units Cemetery</button>
              <button type="button" class="slate-btn" data-action="campaign" data-testid="records-back">Back</button>
            </div>
          </div>
          <div class="slate-grid">
            <div class="slate-tile">
              <strong>Campaign Trials</strong>
              <small>${rec.campaignDone}/${rec.totalCampaign} cleared</small>
            </div>
            <div class="slate-tile">
              <strong>Shard Mastery</strong>
              <small>${rec.biomesCleared}/${rec.totalBiomes} shards · ${rec.biomeWins} wins</small>
            </div>
            <div class="slate-tile">
              <strong>Drills Medals</strong>
              <small>${rec.drillsMedaled}/${rec.totalDrills} medaled · ${rec.drillsGold} ★ Gold</small>
            </div>
            <div class="slate-tile">
              <strong>Endless Holdout</strong>
              <small>Best Wave ${rec.bestHoldoutWave}</small>
            </div>
          </div>
        </div>`;
      return;
    }

    if (this.view === 'drills') {
      const items = this.drillList();
      const totalPages = Math.max(1, Math.ceil(items.length / DRILL_PAGE_SIZE));
      this.drillPage = Math.max(0, Math.min(this.drillPage, totalPages - 1));
      const slice = items.slice(this.drillPage * DRILL_PAGE_SIZE, (this.drillPage + 1) * DRILL_PAGE_SIZE);
      const recs = loadDrillRecords();
      const tiles = slice.map((d) => {
        const rec = recs[d.id];
        const mColor = rec ? medalColor(rec.medal) : '';
        const star = mColor ? ` <span style="color:${mColor};">★</span>` : '';
        const best = rec ? ` · Best ${rec.best}` : '';
        return `<button type="button" class="slate-trial" data-action="launch-drill" data-value="${d.id}" data-testid="drill-tile-${d.id}">
          <strong>${d.title}${star}</strong>
          <small>${d.sub}${best}</small>
        </button>`;
      }).join('');
      this.root.innerHTML = `
        <div class="slate-card slate-wide">
          <div class="slate-head">
            <h2>Drills Hub</h2>
            <div class="slate-inline">
              <button type="button" class="slate-btn${this.drillTab === 'hall' ? ' active' : ''}" data-action="drill-tab" data-value="hall" data-testid="drills-tab-hall">Hall (8)</button>
              <button type="button" class="slate-btn${this.drillTab === 'field' ? ' active' : ''}" data-action="drill-tab" data-value="field" data-testid="drills-tab-field">Field (${FIELD_DRILL_CATALOG.length})</button>
              <button type="button" class="slate-btn" data-action="campaign" data-testid="drills-back">Back</button>
            </div>
          </div>
          <div class="slate-campaign-grid slate-drills-grid">${tiles}</div>
          <div class="slate-pager">
            <button type="button" class="slate-btn" data-action="drill-prev" data-testid="drills-prev"${this.drillPage <= 0 ? ' disabled' : ''}>Prev</button>
            <span>Page ${this.drillPage + 1} / ${totalPages}</span>
            <button type="button" class="slate-btn" data-action="drill-next" data-testid="drills-next"${this.drillPage >= totalPages - 1 ? ' disabled' : ''}>Next</button>
          </div>
        </div>`;
      return;
    }

    if (this.view === 'maps') {
      const map = this.selectedMap;
      const diffOpt = AI_DIFFICULTIES.find((d) => d.value === this.settings.aiDifficulty) ?? AI_DIFFICULTIES[0];
      const aiOpt = AI_TEMPERAMENTS.find((t) => t.value === this.settings.aiTemperament) ?? AI_TEMPERAMENTS[1];
      const rival = RIVALS[(this.settings.rival ?? 'varn') as RivalId] ?? RIVALS.varn;
      const seedLabel = `#${this.seedOverride ?? map.seed}`;
      const theme = BIOME_THEMES[map.id];
      const biomeStyle = `border-left: 3px solid ${theme.propAccent}; background: linear-gradient(90deg, ${theme.skyHorizon}22 0%, rgba(16,24,38,0.85) 55%);`;
      this.root.innerHTML = `
        <div class="slate-card">
          <div class="slate-head">
            <h2>Skirmish Setup</h2>
            <button type="button" class="slate-btn" data-action="back" data-testid="maps-back">Back</button>
          </div>
          <div class="slate-steppers">
            <div class="slate-row" style="${biomeStyle}">
              <span class="slate-row-label">Shard</span>
              <div class="slate-stepper">
                <button type="button" class="slate-step-btn" data-action="shard-prev" data-testid="skirmish-shard-prev" aria-label="Previous shard">◄</button>
                <div class="slate-stepper-val">
                  <strong data-testid="skirmish-shard-value"><span class="slate-swatch" style="background:${theme.propAccent};"></span>${map.name}</strong>
                  <small>${shortShardTag(map)}</small>
                </div>
                <button type="button" class="slate-step-btn" data-action="shard-next" data-testid="skirmish-shard-next" aria-label="Next shard">►</button>
              </div>
            </div>
            <div class="slate-row">
              <span class="slate-row-label">Difficulty</span>
              <div class="slate-stepper">
                <button type="button" class="slate-step-btn" data-action="diff-prev" data-testid="skirmish-diff-prev" aria-label="Previous difficulty">◄</button>
                <div class="slate-stepper-val">
                  <strong data-testid="skirmish-diff-value">${diffOpt.label}</strong>
                  <small>${diffOpt.hint}</small>
                </div>
                <button type="button" class="slate-step-btn" data-action="diff-next" data-testid="skirmish-diff-next" aria-label="Next difficulty">►</button>
              </div>
            </div>
            <div class="slate-row">
              <span class="slate-row-label">AI Style</span>
              <div class="slate-stepper">
                <button type="button" class="slate-step-btn" data-action="ai-prev" data-testid="skirmish-ai-prev" aria-label="Previous AI style">◄</button>
                <div class="slate-stepper-val">
                  <strong data-testid="skirmish-ai-value">${aiOpt.label}</strong>
                  <small>${aiOpt.hint}</small>
                </div>
                <button type="button" class="slate-step-btn" data-action="ai-next" data-testid="skirmish-ai-next" aria-label="Next AI style">►</button>
              </div>
            </div>
            <div class="slate-row">
              <span class="slate-row-label">Rival</span>
              <div class="slate-stepper">
                <button type="button" class="slate-step-btn" data-action="rival-prev" data-testid="skirmish-rival-prev" aria-label="Previous rival">◄</button>
                <div class="slate-stepper-val">
                  <strong data-testid="skirmish-rival-value"><span class="slate-swatch" style="background:${rival.color};"></span>${rival.name}</strong>
                  <small>${map.sandbox ? 'Disabled on sandbox shard' : rival.short + ' faction'}</small>
                </div>
                <button type="button" class="slate-step-btn" data-action="rival-next" data-testid="skirmish-rival-next" aria-label="Next rival">►</button>
              </div>
            </div>
          </div>
          <div class="slate-footer">
            <button type="button" class="slate-btn icon" data-action="twist-next" data-testid="skirmish-twist" title="Cycle match rule">Mode: ${BOARD_TWIST_LABEL[this.settings.boardTwist] ?? 'Classic'}</button>
            <button type="button" class="slate-btn icon" data-action="size-next" data-testid="skirmish-size" title="Cycle map dimensions">${this.settings.mapSize ?? map.size ?? 40}×${this.settings.mapSize ?? map.size ?? 40}</button>
            <button type="button" class="slate-btn icon" data-action="new-seed" data-testid="maps-new-seed" title="Randomize shard seed">Seed ${seedLabel}</button>
            <button type="button" class="slate-btn primary" data-action="launch-skirmish" data-testid="skirmish-launch">Launch Drop</button>
          </div>
        </div>`;
      return;
    }

    if (this.view === 'settings') {
      this.root.innerHTML = `
        <div class="slate-card">
          <div class="slate-head">
            <h2>Settings</h2>
            <button type="button" class="slate-btn icon" data-action="dev" data-testid="settings-dev" title="Developer Tools">⚙ Dev</button>
          </div>
          <div class="slate-grid">
            <button type="button" class="slate-tile primary" data-action="settings-audio" data-testid="settings-audio">
              <strong>Audio &amp; Feel</strong>
              <small>Volume, haptics &amp; livery</small>
            </button>
            <button type="button" class="slate-tile" data-action="controls" data-testid="settings-controls">
              <strong>Controls</strong>
              <small>Profiles &amp; remap keys</small>
            </button>
            <button type="button" class="slate-tile" data-action="settings-vrcam" data-testid="settings-vrcam">
              <strong>VR &amp; Camera</strong>
              <small>Pan speed, aim &amp; tilt</small>
            </button>
            <button type="button" class="slate-tile" data-action="back" data-testid="settings-back">
              <strong>Back</strong>
              <small>Return to Title Deck</small>
            </button>
          </div>
        </div>`;
      return;
    }

    if (this.view === 'settings-audio') {
      const volPct = Math.round(this.settings.sfxVolume * 100);
      const liv = GUILD_LIVERIES[this.settings.playerLivery] ?? GUILD_LIVERIES.sunburst;
      this.root.innerHTML = `
        <div class="slate-card">
          <div class="slate-head">
            <h2>Audio &amp; Feel</h2>
            <button type="button" class="slate-btn" data-action="back-settings" data-testid="audio-back">Back</button>
          </div>
          <div class="slate-rows">
            <div class="slate-row">
              <span class="slate-row-label">Sound</span>
              <div class="slate-inline">
                <label class="slate-toggle"><input type="checkbox" data-action="mute" data-testid="settings-mute" ${this.settings.muted ? 'checked' : ''} /> Mute</label>
                <input type="range" min="0" max="100" step="1" value="${volPct}" data-action="volume" data-testid="settings-volume" aria-label="Sound volume" />
                <b class="slate-vol-readout" data-testid="volume-readout">${this.settings.muted ? 'Off' : `${volPct}%`}</b>
              </div>
            </div>
            <div class="slate-row">
              <span class="slate-row-label">Music</span>
              <div class="slate-stepper">
                <button type="button" class="slate-step-btn" data-action="music-prev" data-testid="music-prev" aria-label="Previous track">◄</button>
                <div class="slate-stepper-val">
                  <strong data-testid="music-value">${this.musicLabel().title}</strong>
                  <small>${this.musicLabel().sub}</small>
                </div>
                <button type="button" class="slate-step-btn" data-action="music-next" data-testid="music-next" aria-label="Next track">►</button>
              </div>
            </div>
            <div class="slate-row">
              <span class="slate-row-label">Feel</span>
              <div class="slate-inline">
                <label class="slate-toggle"><input type="checkbox" data-action="haptics" data-testid="settings-haptics" ${this.settings.haptics ? 'checked' : ''} /> Haptics</label>
                <label class="slate-toggle"><input type="checkbox" data-action="pause-train" data-testid="settings-pause-train" ${this.settings.pauseTraining ? 'checked' : ''} /> Drill pause</label>
              </div>
            </div>
            <div class="slate-row">
              <span class="slate-row-label">Corps</span>
              <button type="button" class="slate-btn" data-action="corps-next" data-testid="corps-toggle">${PLAYER_FACTIONS[this.settings.playerFaction ?? 'redline'].name}</button>
            </div>
            <div class="slate-row">
              <span class="slate-row-label">Livery</span>
              <div class="slate-stepper">
                <button type="button" class="slate-step-btn" data-action="livery-prev" data-testid="livery-prev" aria-label="Previous livery">◄</button>
                <div class="slate-stepper-val">
                  <strong data-testid="livery-value"><span class="slate-swatch" style="background:${liv.color};"></span>${liv.name}</strong>
                </div>
                <button type="button" class="slate-step-btn" data-action="livery-next" data-testid="livery-next" aria-label="Next livery">►</button>
              </div>
            </div>
          </div>
          <div class="slate-footer">
            <button type="button" class="slate-btn primary" data-action="back-settings" data-testid="audio-done">Done</button>
          </div>
        </div>`;
      return;
    }

    const camBtns = CAM_SPEEDS.map((opt) => {
      const active = Math.abs(this.settings.cameraSpeed - opt.value) < 0.08;
      return `<button type="button" class="slate-btn${active ? ' active' : ''}" data-action="cam-speed" data-value="${opt.value}" data-testid="cam-speed-${opt.label.toLowerCase()}">${opt.label}</button>`;
    }).join('');
    const turnBtns = TURN_MODES.map((deg) => {
      const active = (this.settings.snapTurnDeg ?? 0) === deg;
      const lbl = deg === 0 ? 'Smooth' : `${deg}°`;
      return `<button type="button" class="slate-btn${active ? ' active' : ''}" data-action="snap-turn" data-value="${deg}" data-testid="snap-turn-${deg}">${lbl}</button>`;
    }).join('');
    const tipSize = this.settings.hoverTipSize ?? 'compact';
    const tipBtns = HOVER_TIP_SIZES.map((sz) => {
      const active = tipSize === sz;
      const lbl = sz[0].toUpperCase() + sz.slice(1);
      return `<button type="button" class="slate-btn${active ? ' active' : ''}" data-action="hover-tip-size" data-value="${sz}" data-testid="hover-tip-${sz}">${lbl}</button>`;
    }).join('');
    this.root.innerHTML = `
      <div class="slate-card">
        <div class="slate-head">
          <h2>VR &amp; Camera</h2>
          <button type="button" class="slate-btn" data-action="back-settings" data-testid="vrcam-back">Back</button>
        </div>
        <div class="slate-rows">
          <div class="slate-row">
            <span class="slate-row-label">Pan Speed</span>
            <div class="slate-inline">${camBtns}</div>
          </div>
          <div class="slate-row">
            <span class="slate-row-label">VR Turn</span>
            <div class="slate-inline">${turnBtns}</div>
          </div>
          <div class="slate-row">
            <span class="slate-row-label">VR Aiming</span>
            <label class="slate-toggle"><input type="checkbox" data-action="shoulder-ray" data-testid="settings-shoulder-ray" ${this.settings.shoulderRay ? 'checked' : ''} /> Shoulder ray</label>
          </div>
          <div class="slate-row">
            <span class="slate-row-label">Comfort &amp; VR</span>
            <div class="slate-inline">
              <label class="slate-toggle"><input type="checkbox" data-action="drafting-tilt" data-testid="settings-drafting-tilt" ${this.settings.draftingTilt ? 'checked' : ''} /> 12° tilt</label>
              <label class="slate-toggle"><input type="checkbox" data-action="foveated-rendering" data-testid="settings-foveated-rendering" ${this.settings.foveatedRendering ? 'checked' : ''} /> Foveated VR</label>
              <label class="slate-toggle"><input type="checkbox" data-action="show-fps" data-testid="settings-show-fps" ${this.settings.showFps ? 'checked' : ''} /> Show FPS</label>
            </div>
          </div>
          <div class="slate-row">
            <span class="slate-row-label">Ring Detail</span>
            <div class="slate-inline">
              <input type="range" min="1" max="10" step="1" value="${this.settings.ringSmoothness ?? 1}" data-action="ring-smoothness" data-testid="settings-ring-smoothness" aria-label="Ring smoothness" />
              <b class="slate-vol-readout" data-testid="ring-smoothness-readout">${this.settings.ringSmoothness ?? 1}×</b>
            </div>
          </div>
          <div class="slate-row">
            <span class="slate-row-label">Hover Tips</span>
            <div class="slate-inline">${tipBtns}</div>
          </div>
        </div>
        <div class="slate-footer">
          <button type="button" class="slate-btn primary" data-action="back-settings" data-testid="vrcam-done">Done</button>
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
      const done = loadCampaignProgress().size;
      this.makeButton('home:quickstart', 'Quick Drop', 'Instant skirmish', -0.27, 1.44, -1.25, true, 0.48, 0.22);
      this.makeButton('home:campaign', 'Campaign', `${done}/${CAMPAIGN_TRIALS.length} cleared`, 0.27, 1.44, -1.25, false, 0.48, 0.22);
      this.makeButton('home:maps', 'Skirmish', 'Shard & rival', -0.27, 1.18, -1.25, false, 0.48, 0.22);
      this.makeButton('home:settings', 'Settings', 'Audio, controls, VR', 0.27, 1.18, -1.25, false, 0.48, 0.22);
      this.makeButton('home:sandbox', 'Sandbox (No Enemy)', 'Open map · Build, test & zoom freely', 0, 0.94, -1.25, false, 1.02, 0.16);
      return;
    }

    if (this.view === 'campaign') {
      const done = loadCampaignProgress();
      const firstOpen = CAMPAIGN_TRIALS.find((t) => !done.has(t.id))?.id ?? CAMPAIGN_TRIALS[0]?.id;
      CAMPAIGN_TRIALS.forEach((t, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const mark = done.has(t.id) ? '✓ ' : '';
        this.makeButton(
          `trial:${t.id}`,
          `${mark}${t.title}`,
          AI_DIFFICULTY_LABEL[t.aiDifficulty],
          col === 0 ? -0.29 : 0.29,
          1.6 - row * 0.19,
          -1.25,
          t.id === firstOpen,
          0.54,
          0.15,
        );
      });
      this.makeButton('nav:drills', 'Drills', '18 practice ops', -0.34, 1.02, -1.25, false, 0.3, 0.14);
      this.makeButton('nav:records', 'Records', 'Service log', 0, 1.02, -1.25, false, 0.3, 0.14);
      this.makeButton('nav:home', 'Back', '', 0.34, 1.02, -1.25, false, 0.3, 0.14);
      return;
    }

    if (this.view === 'records') {
      const rec = serviceRecordSummary(loadCampaignProgress().size, CAMPAIGN_TRIALS.length);
      this.makeButton('nav:campaign', 'Campaign', `${rec.campaignDone}/${rec.totalCampaign} cleared`, -0.27, 1.44, -1.25, false, 0.48, 0.22);
      this.makeButton('nav:campaign', 'Shards', `${rec.biomesCleared}/${rec.totalBiomes} · ${rec.biomeWins} wins`, 0.27, 1.44, -1.25, false, 0.48, 0.22);
      this.makeButton('nav:drills', 'Drills Medals', `${rec.drillsMedaled}/${rec.totalDrills} · ${rec.drillsGold} Gold`, -0.27, 1.18, -1.25, false, 0.48, 0.22);
      this.makeButton('nav:campaign', 'Holdout Best', `Wave ${rec.bestHoldoutWave}`, 0.27, 1.18, -1.25, false, 0.48, 0.22);
      return;
    }

    if (this.view === 'drills') {
      const items = this.drillList();
      const totalPages = Math.max(1, Math.ceil(items.length / DRILL_PAGE_SIZE));
      this.drillPage = Math.max(0, Math.min(this.drillPage, totalPages - 1));
      const slice = items.slice(this.drillPage * DRILL_PAGE_SIZE, (this.drillPage + 1) * DRILL_PAGE_SIZE);
      const recs = loadDrillRecords();
      this.makeButton('drills:tab:hall', 'Hall (8)', '', -0.29, 1.62, -1.25, this.drillTab === 'hall', 0.42, 0.11);
      this.makeButton('drills:tab:field', `Field (${FIELD_DRILL_CATALOG.length})`, '', 0.29, 1.62, -1.25, this.drillTab === 'field', 0.42, 0.11);
      slice.forEach((d, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const rec = recs[d.id];
        const sub = rec ? `${d.sub} · Best ${rec.best}` : d.sub;
        this.makeButton(`drills:play:${d.id}`, d.title, sub, col === 0 ? -0.27 : 0.27, 1.42 - row * 0.21, -1.25, false, 0.5, 0.17);
      });
      this.makeButton('drills:prev', 'Prev', '', -0.34, 1.02, -1.25, false, 0.28, 0.12);
      this.makeButton('nav:home', 'Back', `${this.drillPage + 1}/${totalPages}`, 0, 1.02, -1.25, false, 0.28, 0.12);
      this.makeButton('drills:next', 'Next', '', 0.34, 1.02, -1.25, false, 0.28, 0.12);
      return;
    }

    if (this.view === 'maps') {
      const map = this.selectedMap;
      const rival = RIVALS[(this.settings.rival ?? 'varn') as RivalId] ?? RIVALS.varn;
      const mapSize = this.settings.mapSize ?? map.size ?? 40;
      this.makeButton('skirmish:shard', `Shard: ${map.name}`, shortShardTag(map), -0.14, 1.6, -1.25, false, 0.68, 0.14);
      this.makeButton('skirmish:size', `Size: ${mapSize}×${mapSize}`, 'Tap to cycle', 0.35, 1.6, -1.25, false, 0.26, 0.14);
      this.makeButton('skirmish:diff', `Difficulty: ${AI_DIFFICULTY_LABEL[this.settings.aiDifficulty]}`, `${AI_DIFFICULTY_APM[this.settings.aiDifficulty]} APM cap`, -0.25, 1.42, -1.25, false, 0.46, 0.15);
      this.makeButton('skirmish:ai', `Style: ${AI_TEMPERAMENT_LABEL[this.settings.aiTemperament]}`, 'Tap to cycle', 0.25, 1.42, -1.25, false, 0.46, 0.15);
      this.makeButton('skirmish:rival', `Rival: ${rival.short}`, map.sandbox ? 'Sandbox' : rival.name, -0.33, 1.24, -1.25, false, 0.3, 0.15);
      this.makeButton('skirmish:twist', `Mode: ${BOARD_TWIST_LABEL[this.settings.boardTwist] ?? 'Classic'}`, 'Cycle rule', 0, 1.24, -1.25, false, 0.32, 0.15);
      this.makeButton('skirmish:seed', `Seed #${this.seedOverride ?? map.seed}`, 'Reroll', 0.33, 1.24, -1.25, false, 0.3, 0.15);
      this.makeButton('nav:home', 'Back', '', -0.25, 1.04, -1.25, false, 0.46, 0.16);
      this.makeButton('skirmish:launch', 'Launch Drop', 'Deploy shard', 0.25, 1.04, -1.25, true, 0.46, 0.16);
      return;
    }

    if (this.view === 'settings') {
      this.makeButton('set:dev', 'Dev', 'Tools', 0.39, 1.64, -1.25, false, 0.22, 0.1);
      this.makeButton('set:audio', 'Audio & Feel', 'Volume & livery', -0.27, 1.42, -1.25, true, 0.48, 0.22);
      this.makeButton('set:controls', 'Controls', 'Profiles & remap', 0.27, 1.42, -1.25, false, 0.48, 0.22);
      this.makeButton('set:vrcam', 'VR & Camera', 'Speed, aim & tilt', -0.27, 1.16, -1.25, false, 0.48, 0.22);
      this.makeButton('nav:home', 'Back', 'Title Deck', 0.27, 1.16, -1.25, false, 0.48, 0.22);
      return;
    }

    if (this.view === 'settings-audio') {
      const liv = GUILD_LIVERIES[this.settings.playerLivery]?.name.split(' ')[0] ?? 'Sunburst';
      const musicShort = this.settings.musicTrack === 'auto' ? 'Auto' : trackById(this.settings.musicTrack).title.split(' ')[0];
      this.makeButton('set:mute', this.settings.muted ? 'Sound: Off' : `Sound: ${Math.round(this.settings.sfxVolume * 100)}%`, 'Tap to mute', -0.25, 1.48, -1.25, false, 0.46, 0.17);
      this.makeButton('set:music', `Music: ${musicShort}`, '12 tracks', 0.25, 1.48, -1.25, false, 0.46, 0.17);
      this.makeButton('set:haptics', this.settings.haptics ? 'Pulses: On' : 'Pulses: Off', 'Order feedback', -0.25, 1.28, -1.25, false, 0.46, 0.17);
      this.makeButton('set:livery', `Livery: ${liv}`, 'Tap to cycle', 0.25, 1.28, -1.25, false, 0.46, 0.17);
      this.makeButton('set:corps', `Corps: ${PLAYER_FACTIONS[this.settings.playerFaction ?? 'redline'].short}`, 'Tap to switch', -0.25, 1.06, -1.25, false, 0.46, 0.16);
      this.makeButton('nav:settings', 'Done', '', 0.25, 1.06, -1.25, true, 0.46, 0.16);
      return;
    }

    const camOpt = CAM_SPEEDS.find((s) => Math.abs(s.value - this.settings.cameraSpeed) < 0.08) ?? CAM_SPEEDS[1];
    const turnLbl = (this.settings.snapTurnDeg ?? 0) === 0 ? 'Smooth' : `${this.settings.snapTurnDeg}°`;
    const smooth = this.settings.ringSmoothness ?? 1;
    const tipSz = this.settings.hoverTipSize ?? 'compact';
    const tipLbl = tipSz[0].toUpperCase() + tipSz.slice(1);
    this.makeButton('set:cam', `Cam: ${camOpt.label}`, 'Tap to cycle', -0.25, 1.54, -1.25, false, 0.46, 0.15);
    this.makeButton('set:aim', this.settings.shoulderRay ? 'Aim: Shoulder' : 'Aim: Wrist', 'VR ray anchor', 0.25, 1.54, -1.25, false, 0.46, 0.15);
    this.makeButton('set:turn', `Turn: ${turnLbl}`, 'VR snap-turn', -0.25, 1.37, -1.25, false, 0.46, 0.15);
    this.makeButton('set:tilt', this.settings.draftingTilt ? 'Tilt: 12°' : 'Tilt: Flat', 'Table comfort', 0.25, 1.37, -1.25, false, 0.46, 0.15);
    this.makeButton('set:smooth', `Rings: ${smooth}×`, 'Curve detail', -0.25, 1.2, -1.25, false, 0.46, 0.15);
    this.makeButton('set:foveation', this.settings.foveatedRendering ? 'Foveation: On' : 'Foveation: Off', 'Quest perf', 0.25, 1.2, -1.25, false, 0.46, 0.15);
    this.makeButton('set:tips', `Tips: ${tipLbl}`, 'Hover size', -0.25, 1.03, -1.25, false, 0.46, 0.15);
    this.makeButton('nav:settings', 'Done', '', 0.25, 1.03, -1.25, true, 0.46, 0.15);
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

  private makeButton(
    id: string,
    title: string,
    subtitle: string,
    x: number,
    y: number,
    z: number,
    primary = false,
    w = 0.48,
    h = 0.2,
  ): THREE.Mesh {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = Math.round(512 * (h / w));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const ch = canvas.height;
      const cut = Math.min(26, Math.round(ch * 0.18));
      ctx.fillStyle = primary ? '#c7421c' : '#151f2e';
      ctx.beginPath();
      ctx.moveTo(cut, 0);
      ctx.lineTo(512 - cut, 0);
      ctx.lineTo(512, cut);
      ctx.lineTo(512, ch - cut);
      ctx.lineTo(512 - cut, ch);
      ctx.lineTo(cut, ch);
      ctx.lineTo(0, ch - cut);
      ctx.lineTo(0, cut);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = primary ? '#ffb38a' : '#6fe6dc';
      ctx.lineWidth = primary ? 10 : 6;
      ctx.stroke();

      ctx.fillStyle = '#f4f9fb';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.min(46, Math.round(ch * 0.28))}px system-ui, sans-serif`;
      if (subtitle) {
        ctx.fillText(title, 256, ch * 0.42);
        ctx.fillStyle = primary ? '#ffe3d2' : '#94b5c4';
        ctx.font = `500 ${Math.min(28, Math.round(ch * 0.17))}px system-ui, sans-serif`;
        ctx.fillText(subtitle, 256, ch * 0.72);
      } else {
        ctx.fillText(title, 256, ch * 0.5);
      }
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, 0.03),
      new THREE.MeshStandardMaterial({
        map,
        roughness: 0.48,
        metalness: 0.2,
        emissive: primary ? '#e85d2a' : '#3a8c92',
        emissiveIntensity: primary ? 0.24 : 0.1,
      }),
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
