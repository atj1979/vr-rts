import * as THREE from 'three';
import type { XrPointer } from '../input/xr.ts';
import type { ComfortScore } from './fps.ts';

export interface StressStats {
  totalUnits: number;
  gathering: number;
  fighting: number;
  totalBuildings: number;
}

export interface StressSnapshot {
  code: string;
  presenting: boolean;
  score: number;
  grade: ComfortScore['grade'];
  label: string;
  fps: number;
  avgMs: number;
  p95Ms: number;
  calls: number;
  triangles: number;
  simMs: number;
  totalUnits: number;
  gathering: number;
  fighting: number;
  totalBuildings: number;
}

export function formatStressCode(snap: Omit<StressSnapshot, 'code'>): string {
  const mode = snap.presenting ? 'VR72' : 'DT60';
  return `${mode} S:${snap.score}(${snap.grade}) | U:${snap.totalUnits} B:${snap.totalBuildings} | ${snap.fps}fps p95:${snap.p95Ms.toFixed(1)}ms ${snap.calls}dc sim:${snap.simMs.toFixed(1)}ms`;
}

interface VrBtnEntry {
  id: string;
  label: string;
  color: string;
  mesh: THREE.Mesh;
}

/**
 * Dual-platform Stress Test Lab overlay:
 * - Desktop / iPhone touch: collapsible left-side panel with live VR/DT Comfort Score,
 *   spawn controls, auto-ramp, immortal toggle, and copyable "Feels Bad" report codes.
 * - Quest VR (presenting): floating 3D scoreboard + pokeable/ray-clickable buttons
 *   within arm's reach on the front-left of the table.
 */
export class StressLabOverlay {
  readonly el: HTMLDivElement;
  readonly group = new THREE.Group();
  active = false;
  autoRamp = false;
  immortal = true;
  collapsed = false;
  snapshots: StressSnapshot[] = [];

  onSpawnUnits: (mode: 'gatherers' | 'fighters' | 'swarm', count: number) => void = () => {};
  onSpawnBuildings: (count: number) => void = () => {};
  onToggleImmortal: (on: boolean) => void = () => {};
  onReset: () => void = () => {};
  onExit: () => void = () => {};

  private readonly vrCanvas: HTMLCanvasElement;
  private readonly vrCtx: CanvasRenderingContext2D | null;
  private readonly vrTex: THREE.CanvasTexture;
  private readonly vrBoard: THREE.Mesh;
  private readonly vrButtons: VrBtnEntry[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly tmpVec = new THREE.Vector3();
  private readonly lastDown = new Map<string, boolean>();
  private readonly headPos = new THREE.Vector3();
  private readonly headQuat = new THREE.Quaternion();
  private readonly vrOffset = new THREE.Vector3(-0.56, -0.05, -0.82);

  private paintAccum = 0;
  private rampAccum = 0;
  private vrPositioned = false;
  private lastComfort: ComfortScore | null = null;
  private lastStats: StressStats = { totalUnits: 0, gathering: 0, fighting: 0, totalBuildings: 0 };

  private bodyEl!: HTMLDivElement;
  private gradeEl!: HTMLSpanElement;
  private scoreValEl!: HTMLSpanElement;
  private scoreLabelEl!: HTMLSpanElement;
  private scoreBarEl!: HTMLDivElement;
  private fpsEl!: HTMLSpanElement;
  private p95El!: HTMLSpanElement;
  private dcEl!: HTMLSpanElement;
  private simEl!: HTMLSpanElement;
  private countsEl!: HTMLDivElement;
  private rampBtn!: HTMLButtonElement;
  private immortalBtn!: HTMLButtonElement;
  private markBtn!: HTMLButtonElement;
  private logEl!: HTMLDivElement;
  private collapseBtn!: HTMLButtonElement;

  constructor(mount: HTMLElement, world: THREE.Scene) {
    this.el = document.createElement('div');
    this.el.className = 'stress-panel hidden';
    this.el.dataset.testid = 'stress-panel';
    this.el.innerHTML = `
      <div class="stress-head">
        <div>
          <strong>STRESS TEST LAB</strong>
          <small>512×512 Grand Frontier</small>
        </div>
        <button type="button" class="stress-collapse" data-testid="stress-collapse" title="Toggle panel">−</button>
      </div>
      <div class="stress-body">
        <div class="stress-score-row">
          <span class="stress-grade" data-testid="stress-grade">--</span>
          <div class="stress-score-meta">
            <div><span class="stress-score-val" data-testid="stress-score">--</span>/100 <span class="stress-score-label">Warming…</span></div>
            <div class="stress-bar-track"><div class="stress-bar-fill"></div></div>
          </div>
        </div>
        <div class="stress-metrics">
          <div><small>FPS</small><span data-m="fps">--</span></div>
          <div><small>p95</small><span data-m="p95">--</span></div>
          <div><small>Calls</small><span data-m="dc">--</span></div>
          <div><small>Sim</small><span data-m="sim">--</span></div>
        </div>
        <div class="stress-counts" data-testid="stress-counts">Units: 0 (0g / 0f) · Bld: 0</div>
        <div class="stress-actions">
          <button type="button" data-act="gather" data-testid="stress-add-gatherers">+10 Riggers</button>
          <button type="button" data-act="fight" data-testid="stress-add-fighters">+10 Fighters</button>
          <button type="button" data-act="swarm" data-testid="stress-add-swarm">+40 Mixed</button>
          <button type="button" data-act="bld" data-testid="stress-add-buildings">+10 Buildings</button>
          <button type="button" data-act="ramp" data-testid="stress-auto-ramp">Auto-Ramp: OFF</button>
          <button type="button" data-act="immortal" data-testid="stress-immortal" class="on">Immortal: ON</button>
        </div>
        <button type="button" class="stress-mark" data-act="mark" data-testid="stress-mark-bad">★ Mark "Feels Bad"</button>
        <div class="stress-foot">
          <button type="button" data-act="reset" data-testid="stress-reset">Reset Entities</button>
          <button type="button" data-act="exit" data-testid="stress-exit">Exit Lab</button>
        </div>
        <div class="stress-log" data-testid="stress-log"></div>
      </div>`;
    mount.appendChild(this.el);

    this.bodyEl = this.el.querySelector('.stress-body') as HTMLDivElement;
    this.gradeEl = this.el.querySelector('.stress-grade') as HTMLSpanElement;
    this.scoreValEl = this.el.querySelector('.stress-score-val') as HTMLSpanElement;
    this.scoreLabelEl = this.el.querySelector('.stress-score-label') as HTMLSpanElement;
    this.scoreBarEl = this.el.querySelector('.stress-bar-fill') as HTMLDivElement;
    this.fpsEl = this.el.querySelector('[data-m="fps"]') as HTMLSpanElement;
    this.p95El = this.el.querySelector('[data-m="p95"]') as HTMLSpanElement;
    this.dcEl = this.el.querySelector('[data-m="dc"]') as HTMLSpanElement;
    this.simEl = this.el.querySelector('[data-m="sim"]') as HTMLSpanElement;
    this.countsEl = this.el.querySelector('.stress-counts') as HTMLDivElement;
    this.rampBtn = this.el.querySelector('[data-act="ramp"]') as HTMLButtonElement;
    this.immortalBtn = this.el.querySelector('[data-act="immortal"]') as HTMLButtonElement;
    this.markBtn = this.el.querySelector('[data-act="mark"]') as HTMLButtonElement;
    this.logEl = this.el.querySelector('.stress-log') as HTMLDivElement;
    this.collapseBtn = this.el.querySelector('.stress-collapse') as HTMLButtonElement;

    this.el.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    this.collapseBtn.addEventListener('click', () => {
      this.collapsed = !this.collapsed;
      this.bodyEl.classList.toggle('hidden', this.collapsed);
      this.collapseBtn.textContent = this.collapsed ? '+' : '−';
    });
    this.el.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-act]');
      if (!btn) return;
      this.trigger(btn.dataset.act ?? '');
    });

    this.group.name = 'stress-lab-vr';
    this.group.visible = false;
    this.vrCanvas = document.createElement('canvas');
    this.vrCanvas.width = 512;
    this.vrCanvas.height = 256;
    this.vrCtx = this.vrCanvas.getContext('2d');
    this.vrTex = new THREE.CanvasTexture(this.vrCanvas);
    this.vrTex.colorSpace = THREE.SRGBColorSpace;
    this.vrBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.23),
      new THREE.MeshBasicMaterial({ map: this.vrTex, transparent: true }),
    );
    this.vrBoard.position.set(0, 0.14, 0);
    this.group.add(this.vrBoard);

    const vrDefs: { id: string; label: string; color: string; x: number; y: number }[] = [
      { id: 'gather', label: '+10 Riggers', color: '#7ef0e4', x: -0.17, y: -0.02 },
      { id: 'fight', label: '+10 Fighters', color: '#ff8a65', x: -0.06, y: -0.02 },
      { id: 'swarm', label: '+40 Mixed', color: '#ffb84d', x: 0.06, y: -0.02 },
      { id: 'bld', label: '+10 Buildings', color: '#a8d8ff', x: 0.17, y: -0.02 },
      { id: 'ramp', label: 'Ramp: OFF', color: '#ffe066', x: -0.17, y: -0.095 },
      { id: 'immortal', label: 'Immort: ON', color: '#7dff9b', x: -0.06, y: -0.095 },
      { id: 'mark', label: '★ Feels Bad', color: '#ff5a5a', x: 0.06, y: -0.095 },
      { id: 'reset', label: 'Reset', color: '#b4bcc8', x: 0.17, y: -0.095 },
    ];
    for (const def of vrDefs) {
      const tex = paintVrButton(def.label, def.color);
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.102, 0.056, 0.016),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.12 }),
      );
      mesh.position.set(def.x, def.y, 0.01);
      mesh.userData.stressAct = def.id;
      this.group.add(mesh);
      this.vrButtons.push({ ...def, mesh });
    }
    world.add(this.group);
    this.paintVrScore(null, this.lastStats);
  }

  setActive(on: boolean, presenting: boolean): void {
    this.active = on;
    if (!on) {
      this.autoRamp = false;
      this.vrPositioned = false;
      this.syncToggleLabels();
    } else {
      this.collapsed = false;
      this.bodyEl.classList.remove('hidden');
      this.collapseBtn.textContent = '−';
      this.vrPositioned = false;
    }
    this.el.classList.toggle('hidden', !on || presenting);
    this.group.visible = on && presenting;
  }

  resetVrPosition(): void {
    this.vrPositioned = false;
  }

  markFeelsBad(): StressSnapshot | null {
    const c = this.lastComfort;
    const s = this.lastStats;
    const base: Omit<StressSnapshot, 'code'> = {
      presenting: c?.presenting ?? false,
      score: c?.score ?? 0,
      grade: c?.grade ?? 'F',
      label: c?.label ?? 'Warming',
      fps: c?.fps ?? 0,
      avgMs: c?.avgMs ?? 0,
      p95Ms: c?.p95Ms ?? 0,
      calls: c?.calls ?? 0,
      triangles: c?.triangles ?? 0,
      simMs: c?.simMs ?? 0,
      totalUnits: s.totalUnits,
      gathering: s.gathering,
      fighting: s.fighting,
      totalBuildings: s.totalBuildings,
    };
    const snap: StressSnapshot = { ...base, code: formatStressCode(base) };
    this.snapshots.unshift(snap);
    if (this.snapshots.length > 5) this.snapshots.length = 5;
    this.renderLog();
    this.markBtn.textContent = '✓ Marked! Click to copy';
    window.setTimeout(() => {
      if (this.markBtn) this.markBtn.textContent = '★ Mark "Feels Bad"';
    }, 1200);
    void navigator.clipboard?.writeText(snap.code).catch(() => {});
    this.paintVrScore(this.lastComfort, this.lastStats);
    return snap;
  }

  state() {
    return {
      active: this.active,
      autoRamp: this.autoRamp,
      immortal: this.immortal,
      comfort: this.lastComfort,
      stats: this.lastStats,
      snapshots: this.snapshots.slice(0, 5),
    };
  }

  tick(
    dt: number,
    comfort: ComfortScore,
    stats: StressStats,
    presenting: boolean,
    camera: THREE.Camera,
    pointers: readonly XrPointer[] = [],
    tips: readonly THREE.Vector3[] = [],
  ): void {
    this.el.classList.toggle('hidden', !this.active || presenting);
    this.group.visible = this.active && presenting;
    if (!this.active) return;

    this.lastComfort = comfort;
    this.lastStats = stats;

    if (this.autoRamp) {
      this.rampAccum += dt;
      if (this.rampAccum >= 3) {
        this.rampAccum = 0;
        this.onSpawnUnits('swarm', 20);
        this.onSpawnBuildings(2);
      }
    } else {
      this.rampAccum = 0;
    }

    if (presenting) {
      if (!this.vrPositioned) {
        this.vrPositioned = true;
        camera.getWorldPosition(this.headPos);
        camera.getWorldQuaternion(this.headQuat);
        this.group.position.copy(this.vrOffset).applyQuaternion(this.headQuat).add(this.headPos);
        this.group.lookAt(this.headPos);
      }
      this.pollVrInput(pointers, tips);
    }

    this.paintAccum += dt;
    if (this.paintAccum < 0.33) return;
    this.paintAccum = 0;

    this.gradeEl.textContent = comfort.grade;
    this.gradeEl.style.background = comfort.color;
    this.scoreValEl.textContent = String(comfort.score);
    this.scoreLabelEl.textContent = `${comfort.label} (${comfort.presenting ? 'VR 72' : 'DT 60'})`;
    this.scoreLabelEl.style.color = comfort.color;
    this.scoreBarEl.style.width = `${comfort.score}%`;
    this.scoreBarEl.style.background = comfort.color;
    this.fpsEl.textContent = String(comfort.fps);
    this.p95El.textContent = `${comfort.p95Ms.toFixed(1)}ms`;
    this.dcEl.textContent = String(comfort.calls);
    this.simEl.textContent = `${comfort.simMs.toFixed(1)}ms`;
    this.countsEl.textContent = `Units: ${stats.totalUnits} (${stats.gathering}g / ${stats.fighting}f) · Bld: ${stats.totalBuildings}`;

    if (presenting) {
      this.paintVrScore(comfort, stats);
    }
  }

  private trigger(act: string): void {
    switch (act) {
      case 'gather':
        this.onSpawnUnits('gatherers', 10);
        break;
      case 'fight':
        this.onSpawnUnits('fighters', 10);
        break;
      case 'swarm':
        this.onSpawnUnits('swarm', 40);
        break;
      case 'bld':
        this.onSpawnBuildings(10);
        break;
      case 'ramp':
        this.autoRamp = !this.autoRamp;
        this.rampAccum = 0;
        this.syncToggleLabels();
        break;
      case 'immortal':
        this.immortal = !this.immortal;
        this.onToggleImmortal(this.immortal);
        this.syncToggleLabels();
        break;
      case 'mark':
        this.markFeelsBad();
        break;
      case 'reset':
        this.autoRamp = false;
        this.syncToggleLabels();
        this.onReset();
        break;
      case 'exit':
        this.autoRamp = false;
        this.onExit();
        break;
    }
  }

  private syncToggleLabels(): void {
    this.rampBtn.textContent = `Auto-Ramp: ${this.autoRamp ? 'ON' : 'OFF'}`;
    this.rampBtn.classList.toggle('on', this.autoRamp);
    this.immortalBtn.textContent = `Immortal: ${this.immortal ? 'ON' : 'OFF'}`;
    this.immortalBtn.classList.toggle('on', this.immortal);
    this.repaintVrButton('ramp', `Ramp: ${this.autoRamp ? 'ON' : 'OFF'}`, this.autoRamp ? '#7dff9b' : '#ffe066');
    this.repaintVrButton('immortal', `Immort: ${this.immortal ? 'ON' : 'OFF'}`, this.immortal ? '#7dff9b' : '#ff9f43');
  }

  private renderLog(): void {
    this.logEl.innerHTML = '';
    for (const snap of this.snapshots) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'stress-code-row';
      row.dataset.testid = 'stress-code-row';
      row.title = 'Click to copy report code';
      row.textContent = snap.code;
      row.addEventListener('click', () => {
        void navigator.clipboard?.writeText(snap.code).catch(() => {});
        row.classList.add('copied');
        window.setTimeout(() => row.classList.remove('copied'), 700);
      });
      this.logEl.appendChild(row);
    }
  }

  private pollVrInput(pointers: readonly XrPointer[], tips: readonly THREE.Vector3[]): void {
    const meshes = this.vrButtons.map((b) => b.mesh);
    for (let i = 0; i < pointers.length; i++) {
      const p = pointers[i];
      const key = `ptr-${i}`;
      const wasDown = this.lastDown.get(key) ?? false;
      this.lastDown.set(key, p.down);
      if (!p.down || wasDown) continue;
      this.raycaster.ray.copy(p.ray);
      const hit = this.raycaster.intersectObjects(meshes, false)[0];
      const act = hit?.object.userData.stressAct;
      if (typeof act === 'string') this.trigger(act);
    }
    for (let i = 0; i < tips.length; i++) {
      const tip = tips[i];
      let pokedId = '';
      for (const btn of this.vrButtons) {
        btn.mesh.getWorldPosition(this.tmpVec);
        if (this.tmpVec.distanceTo(tip) < 0.048) {
          pokedId = btn.id;
          break;
        }
      }
      const key = `tip-${i}`;
      const prev = this.lastDown.get(key) ?? false;
      const now = pokedId !== '';
      this.lastDown.set(key, now);
      if (now && !prev) this.trigger(pokedId);
    }
  }

  private repaintVrButton(id: string, label: string, color: string): void {
    const entry = this.vrButtons.find((b) => b.id === id);
    if (!entry) return;
    entry.label = label;
    entry.color = color;
    const mat = entry.mesh.material as THREE.MeshStandardMaterial;
    mat.map?.dispose();
    mat.map = paintVrButton(label, color);
    mat.needsUpdate = true;
  }

  private paintVrScore(comfort: ComfortScore | null, stats: StressStats): void {
    const ctx = this.vrCtx;
    if (!ctx) return;
    ctx.fillStyle = 'rgba(14, 18, 26, 0.92)';
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = comfort ? comfort.color : '#6d7786';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 504, 248);

    ctx.fillStyle = '#f4efe4';
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('STRESS TEST LAB · 512×512', 22, 34);

    if (comfort) {
      ctx.fillStyle = comfort.color;
      ctx.font = '800 68px ui-monospace, monospace';
      ctx.fillText(`${comfort.grade}`, 24, 112);
      ctx.font = '700 38px ui-monospace, monospace';
      ctx.fillText(`${comfort.score}/100`, 88, 98);
      ctx.font = '600 20px system-ui, sans-serif';
      ctx.fillText(`${comfort.label} · ${comfort.presenting ? 'VR 72Hz' : 'DT 60Hz'}`, 88, 126);

      ctx.fillStyle = '#dbe4ef';
      ctx.font = '600 22px ui-monospace, monospace';
      ctx.fillText(`FPS:${comfort.fps}  p95:${comfort.p95Ms.toFixed(1)}ms`, 22, 166);
      ctx.fillText(`DC:${comfort.calls}  SIM:${comfort.simMs.toFixed(1)}ms`, 22, 196);
    } else {
      ctx.fillStyle = '#9aa3ad';
      ctx.font = '600 28px system-ui, sans-serif';
      ctx.fillText('Measuring…', 24, 112);
    }

    ctx.fillStyle = '#ffe066';
    ctx.font = '600 20px ui-monospace, monospace';
    ctx.fillText(`U:${stats.totalUnits} (${stats.gathering}g/${stats.fighting}f)  B:${stats.totalBuildings}`, 22, 224);

    const latest = this.snapshots[0];
    if (latest) {
      ctx.fillStyle = '#ff9f43';
      ctx.font = '600 13px ui-monospace, monospace';
      ctx.fillText(`Last: ${latest.code.slice(0, 56)}`, 22, 244);
    }
    this.vrTex.needsUpdate = true;
  }

  dispose(): void {
    this.el.remove();
    this.group.removeFromParent();
    this.vrBoard.geometry.dispose();
    (this.vrBoard.material as THREE.Material).dispose();
    this.vrTex.dispose();
    for (const b of this.vrButtons) {
      b.mesh.geometry.dispose();
      const mat = b.mesh.material as THREE.MeshStandardMaterial;
      mat.map?.dispose();
      mat.dispose();
    }
  }
}

function paintVrButton(label: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1b1f29';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = color;
    ctx.lineWidth = 8;
    ctx.strokeRect(5, 5, 246, 118);
    ctx.fillStyle = '#f4efe4';
    ctx.font = '700 32px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 128, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
