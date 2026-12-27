import * as THREE from 'three';
import type { XrPointer } from '../input/xr.ts';
import type { BuildingKind, MapId, MapSize } from '../sim/defs.ts';
import { SCENE_CATALOG, scenesForBuilding } from '../training/catalog.ts';
import { FIELD_DRILL_CATALOG } from '../training/field-catalog.ts';

export interface DevMatchOptions {
  seed: number;
  mapId?: MapId;
  mapSize?: MapSize;
  instantBuild: boolean;
  revealMap: boolean;
  pauseAi: boolean;
  stressMode?: boolean;
}

export interface DevSandboxOptions {
  freeplay: boolean;
  skipIntro: boolean;
}

/**
 * Developer Tools hub (desktop HTML + pokeable VR 3D panels) for hopping
 * directly into any training drill, the Asset Gallery, Render Studio, or a debug skirmish.
 */
export class DevToolsMenu {
  readonly root: HTMLElement;
  readonly group = new THREE.Group();
  onTrain: (sceneId: string, opts: DevSandboxOptions) => void = () => {};
  onGallery: () => void = () => {};
  onMatch: (opts: DevMatchOptions) => void = () => {};
  onStressLab: () => void = () => {};
  onLodLab: () => void = () => {};
  onBack: () => void = () => {};

  sandbox: DevSandboxOptions = { freeplay: false, skipIntro: false };
  matchOpts: DevMatchOptions = { seed: 1979, instantBuild: true, revealMap: true, pauseAi: false };

  private readonly vrButtons: { id: string; mesh: THREE.Mesh; label: string }[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private freeplayEl!: HTMLInputElement;
  private skipIntroEl!: HTMLInputElement;
  private instantBuildEl!: HTMLInputElement;
  private revealMapEl!: HTMLInputElement;
  private pauseAiEl!: HTMLInputElement;
  private seedEl!: HTMLInputElement;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'dev-menu hidden';
    this.root.dataset.testid = 'dev-menu';
    this.root.innerHTML = this.renderHtml();
    parent.appendChild(this.root);

    this.freeplayEl = this.root.querySelector('#dev-freeplay') as HTMLInputElement;
    this.skipIntroEl = this.root.querySelector('#dev-skip-intro') as HTMLInputElement;
    this.instantBuildEl = this.root.querySelector('#dev-instant-build') as HTMLInputElement;
    this.revealMapEl = this.root.querySelector('#dev-reveal') as HTMLInputElement;
    this.pauseAiEl = this.root.querySelector('#dev-pause-ai') as HTMLInputElement;
    this.seedEl = this.root.querySelector('#dev-seed') as HTMLInputElement;

    this.bindDom();
    this.group.name = 'dev-tools-vr';
    this.group.visible = false;
  }

  setVisible(on: boolean, presenting = false): void {
    this.root.classList.toggle('hidden', !on || presenting);
    this.group.visible = on;
    if (on) {
      if (this.vrButtons.length === 0) this.buildVrBoard();
    } else {
      this.unloadVr();
    }
  }

  /** Dispose and remove all 3D VR board meshes/textures while Dev Tools is closed. */
  unloadVr(): void {
    for (const b of this.vrButtons) {
      this.group.remove(b.mesh);
      b.mesh.geometry?.dispose();
      const mat = b.mesh.material as THREE.MeshStandardMaterial;
      mat.map?.dispose();
      mat.dispose();
    }
    this.vrButtons.length = 0;
  }

  poke(pointers: readonly XrPointer[]): void {
    if (!this.group.visible) return;
    for (const pointer of pointers) {
      if (!pointer.down) continue;
      const hit = this.hit(pointer.ray);
      if (hit) this.triggerVr(hit);
    }
  }

  buttons(): { id: string; x: number; y: number; z: number }[] {
    this.group.updateWorldMatrix(true, true);
    return this.vrButtons.map((b) => {
      const pos = new THREE.Vector3();
      b.mesh.getWorldPosition(pos);
      return { id: b.id, x: pos.x, y: pos.y, z: pos.z };
    });
  }

  private renderHtml(): string {
    const hallGroup = (kind: BuildingKind, label: string) => {
      const scenes = scenesForBuilding(kind);
      const btns = scenes
        .map((s) => `<button type="button" data-train="${s.id}" data-testid="dev-train-${s.id}">${s.title}</button>`)
        .join('');
      return `<div class="dev-hall"><h4>${label}</h4><div class="dev-hall-btns">${btns}</div></div>`;
    };
    return `
      <div class="dev-card">
        <header>
          <div>
            <h2>Developer Tools</h2>
            <p class="dev-sub">Direct drill sandbox, asset gallery, and match debug presets</p>
          </div>
          <button type="button" id="dev-back" data-testid="dev-menu-back">Main menu</button>
        </header>

        <section class="dev-section">
          <div class="dev-section-head">
            <h3>Training Drills (${SCENE_CATALOG.length})</h3>
            <div class="dev-toggles">
              <label><input type="checkbox" id="dev-freeplay" data-testid="dev-freeplay" /> Free-play (no timer)</label>
              <label><input type="checkbox" id="dev-skip-intro" data-testid="dev-skip-intro" /> Skip intro demo</label>
            </div>
          </div>
          <div class="dev-halls">
            ${hallGroup('foundry', 'Command Rig')}
            ${hallGroup('armory', 'Armory')}
            ${hallGroup('waystation', 'Waystation')}
            ${hallGroup('spire', 'Prism Spire')}
          </div>
          <div class="dev-hall" style="margin-top:8px;">
            <h4>Environmental Field Ops (${FIELD_DRILL_CATALOG.length})</h4>
            <div class="dev-hall-btns">
              ${FIELD_DRILL_CATALOG.map((d) => `<button type="button" data-train="${d.id}" data-testid="dev-train-${d.id}">${d.title}</button>`).join('')}
            </div>
          </div>
        </section>

        <section class="dev-section dev-row">
          <div>
            <h3>Assets & Review</h3>
            <div class="dev-btn-row">
              <button type="button" id="dev-gallery" data-testid="dev-gallery">Asset gallery</button>
              <button type="button" id="dev-studio" data-testid="dev-studio">Render studio</button>
            </div>
          </div>
          <div>
            <h3>Match Sandbox</h3>
            <div class="dev-toggles">
              <label><input type="checkbox" id="dev-instant-build" data-testid="dev-instant-build" checked /> Instant build</label>
              <label><input type="checkbox" id="dev-reveal" data-testid="dev-reveal" checked /> Reveal mesa</label>
              <label><input type="checkbox" id="dev-pause-ai" data-testid="dev-pause-ai" /> Pause AI</label>
              <label>Seed <input type="number" id="dev-seed" data-testid="dev-seed" value="1979" /></label>
              <button type="button" id="dev-rand-seed" title="Randomize seed">🎲</button>
            </div>
            <div class="dev-btn-row">
              <button type="button" class="primary" id="dev-launch-match" data-testid="dev-launch-match">Launch debug skirmish</button>
              <button type="button" id="dev-stress-lab" data-testid="dev-stress-lab">Stress Test Lab (512×512)</button>
              <button type="button" id="dev-lod-lab" data-testid="dev-lod-lab">LOD Inspector Lab</button>
            </div>
          </div>
        </section>
      </div>`;
  }

  private bindDom(): void {
    this.root.querySelector('#dev-back')?.addEventListener('click', () => this.onBack());
    this.root.querySelector('#dev-gallery')?.addEventListener('click', () => this.onGallery());
    this.root.querySelector('#dev-studio')?.addEventListener('click', () => {
      window.open(`${import.meta.env.BASE_URL}studio.html`, '_blank', 'noopener');
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-train]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sceneId = btn.dataset.train;
        if (!sceneId) return;
        this.readControls();
        this.onTrain(sceneId, { ...this.sandbox });
      });
    });
    this.root.querySelector('#dev-rand-seed')?.addEventListener('click', () => {
      this.seedEl.value = String(Math.floor(1000 + Math.random() * 9000));
    });
    this.root.querySelector('#dev-launch-match')?.addEventListener('click', () => {
      this.readControls();
      this.onMatch({ ...this.matchOpts });
    });
    this.root.querySelector('#dev-stress-lab')?.addEventListener('click', () => {
      this.onStressLab();
    });
    this.root.querySelector('#dev-lod-lab')?.addEventListener('click', () => {
      this.onLodLab();
    });
  }

  private readControls(): void {
    this.sandbox = {
      freeplay: this.freeplayEl.checked,
      skipIntro: this.skipIntroEl.checked,
    };
    const parsedSeed = Number(this.seedEl.value);
    this.matchOpts = {
      seed: Number.isFinite(parsedSeed) && parsedSeed > 0 ? Math.floor(parsedSeed) : 1979,
      instantBuild: this.instantBuildEl.checked,
      revealMap: this.revealMapEl.checked,
      pauseAi: this.pauseAiEl.checked,
    };
  }

  private triggerVr(id: string): void {
    if (id.startsWith('train:')) {
      this.onTrain(id.slice('train:'.length), { ...this.sandbox });
      return;
    }
    if (id === 'gallery') {
      this.onGallery();
      return;
    }
    if (id === 'freeplay') {
      this.sandbox.freeplay = !this.sandbox.freeplay;
      this.freeplayEl.checked = this.sandbox.freeplay;
      this.repaintButton('freeplay', this.sandbox.freeplay ? 'Free-play: ON' : 'Free-play: OFF');
      return;
    }
    if (id === 'debug-match') {
      this.onMatch({ ...this.matchOpts });
      return;
    }
    if (id === 'stress-lab') {
      this.onStressLab();
      return;
    }
    if (id === 'lod-lab') {
      this.onLodLab();
      return;
    }
    if (id === 'menu') {
      this.onBack();
    }
  }

  private buildVrBoard(): void {
    const halls: { kind: BuildingKind; title: string; x: number }[] = [
      { kind: 'foundry', title: 'Command Rig', x: -0.80 },
      { kind: 'armory', title: 'Armory', x: -0.38 },
      { kind: 'waystation', title: 'Outpost', x: 0.04 },
      { kind: 'spire', title: 'Turret', x: 0.46 },
    ];
    for (const hall of halls) {
      const scenes = scenesForBuilding(hall.kind);
      scenes.forEach((s, i) => {
        this.addVrButton(`train:${s.id}`, `${hall.title}: ${s.title}`, hall.x, 1.56 - i * 0.13, -1.25, 0.38, 0.1, '#7ef0e4');
      });
    }
    const actions: { id: string; label: string; color: string }[] = [
      { id: 'gallery', label: 'Asset gallery', color: '#e39b3a' },
      { id: 'freeplay', label: 'Free-play: OFF', color: '#7ef0e4' },
      { id: 'debug-match', label: 'Debug skirmish', color: '#ff9adf' },
      { id: 'stress-lab', label: 'Stress Lab (512)', color: '#ffe066' },
      { id: 'lod-lab', label: 'LOD Inspector', color: '#7dff9b' },
      { id: 'menu', label: 'Main menu', color: '#e39b3a' },
    ];
    actions.forEach((act, i) => {
      this.addVrButton(act.id, act.label, 0.88, 1.56 - i * 0.13, -1.25, 0.38, 0.1, act.color);
    });
  }

  private addVrButton(
    id: string,
    label: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    stroke: string,
  ): void {
    const map = paintVrLabel(label, stroke);
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, 0.025),
      new THREE.MeshStandardMaterial({ map, roughness: 0.5, metalness: 0.14 }),
    );
    mesh.position.set(x, y, z);
    mesh.name = `dev-${id}`;
    mesh.userData.poke = id;
    this.group.add(mesh);
    this.vrButtons.push({ id, mesh, label });
  }

  private repaintButton(id: string, label: string): void {
    const entry = this.vrButtons.find((b) => b.id === id);
    if (!entry) return;
    entry.label = label;
    const mat = entry.mesh.material as THREE.MeshStandardMaterial;
    mat.map?.dispose();
    mat.map = paintVrLabel(label, this.sandbox.freeplay ? '#ffe066' : '#7ef0e4');
    mat.needsUpdate = true;
  }

  private hit(ray: THREE.Ray): string | null {
    this.raycaster.ray.copy(ray);
    const hit = this.raycaster.intersectObjects(this.vrButtons.map((b) => b.mesh), false)[0];
    return typeof hit?.object.userData.poke === 'string' ? hit.object.userData.poke : null;
  }
}

function paintVrLabel(label: string, stroke: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1b1d24';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 500, 116);
    ctx.fillStyle = '#f4efe4';
    ctx.font = '600 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 256, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
