import {
  BUILDING_STATS,
  FACTIONS,
  MAP_H,
  MAP_W,
  RESOURCE_LABEL,
  UNIT_STATS,
  type BuildingKind,
} from '../sim/defs.ts';
import type { Building, Simulation, Unit } from '../sim/sim.ts';
import { scenesForBuilding } from '../training/catalog.ts';
import { boostGlyph, effectLine } from '../training/boosts.ts';

export type HudAction =
  | 'build.armory'
  | 'build.waystation'
  | 'train.courier'
  | 'train.dart'
  | 'train.rampart'
  | 'order.stop'
  | 'order.hold'
  | 'build.cancel'
  | 'menu.toggle'
  | 'match.restart';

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
  onMinimap: (x: number, z: number) => void = () => {};
  onTrain: (sceneId: string) => void = () => {};
  onTogglePause: () => void = () => {};
  onSceneStart: () => void = () => {};
  onToggleExample: () => void = () => {};
  hints: Partial<Record<HudAction, string>> = {};
  toastText = '';
  private trainBoxes: { id: string; x: number; y: number; w: number; h: number }[] = [];
  private trainKey = '';
  private toastEl: HTMLElement;
  private toastUntil = 0;
  private banner: HTMLElement;
  private selectionEl: HTMLElement;
  private minimap: HTMLCanvasElement;
  private vrButtons: ButtonBox[] = [];
  private vrCtx: CanvasRenderingContext2D | null;
  private bannerShown = false;
  private lastStocksHtml = '';
  private lastSelectionHtml = '';
  private lastBackendText = '';
  private minimapFogSerial = -1;
  private minimapBase: ImageData | null = null;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.id = 'hud';
    this.root.innerHTML = `
      <header class="topbar">
        <div class="crest" aria-hidden="true"></div>
        <div>
          <div class="title">Glassreach</div>
          <div class="subtitle">Lumen Foundry</div>
        </div>
        <div class="stocks" id="stocks"></div>
        <button type="button" id="open-controls" data-testid="open-controls">Controls</button>
        <div class="backend" id="backend"></div>
        <button type="button" id="pause-match" class="pause">Training pauses match</button>
      </header>
      <div id="toast" class="toast"></div>
      <div id="banner" class="banner hidden"></div>
      <aside class="side">
        <canvas id="minimap" width="168" height="168"></canvas>
        <div id="selection" class="selection">Nothing selected</div>
        <div id="trainbar" class="trainbar"></div>
      </aside>
      <footer class="dock" id="dock"></footer>
      <div id="marquee" class="marquee"></div>
      <div id="drill" class="drill hidden"></div>
      <div id="scene-chrome" class="scene-chrome hidden">
        <button type="button" id="example-toggle">Skip example</button>
        <button type="button" id="scene-start">Start</button>
      </div>
    `;
    parent.appendChild(this.root);
    this.toastEl = this.root.querySelector('#toast') as HTMLElement;
    this.banner = this.root.querySelector('#banner') as HTMLElement;
    this.selectionEl = this.root.querySelector('#selection') as HTMLElement;
    this.minimap = this.root.querySelector('#minimap') as HTMLCanvasElement;
    this.minimap.dataset.testid = 'minimap';
    this.vrCanvas = document.createElement('canvas');
    this.vrCanvas.width = 512;
    this.vrCanvas.height = 512;
    this.vrCtx = this.vrCanvas.getContext('2d');
    this.buildDock();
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
    this.root.querySelector('#pause-match')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      (ev.currentTarget as HTMLButtonElement).blur();
      this.onTogglePause();
    });
    this.root.querySelector('#open-controls')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      (ev.currentTarget as HTMLButtonElement).blur();
      this.onAction('menu.toggle');
    });
    this.minimap.addEventListener('pointerdown', (ev) => {
      const rect = this.minimap.getBoundingClientRect();
      const u = (ev.clientX - rect.left) / rect.width;
      const v = (ev.clientY - rect.top) / rect.height;
      this.onMinimap(u * MAP_W, v * MAP_H);
    });
  }

  setVr(active: boolean): void {
    this.root.classList.toggle('vr', active);
  }

  setSandbox(active: boolean): void {
    this.root.classList.toggle('sandbox', active);
  }

  setPause(pauseMatch: boolean): void {
    const button = this.root.querySelector('#pause-match');
    if (!button) return;
    button.textContent = pauseMatch ? 'Training pauses match' : 'Training: match runs';
    button.classList.toggle('running', !pauseMatch);
  }

  setSceneChrome(chrome: { phase: string; showExample: boolean } | null): void {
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

  toast(message: string): void {
    this.toastText = message;
    this.toastEl.textContent = message;
    this.toastEl.classList.add('show');
    this.toastUntil = performance.now() + 2200;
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
  ): void {
    if (performance.now() > this.toastUntil) {
      this.toastEl.classList.remove('show');
      this.toastText = '';
    }
    const stock = sim.players[0];
    const crew = `${sim.crewUsed(0)}/${sim.crewMax(0)}`;
    const boosts = sim.buildings
      .filter((b) => b.owner === 0 && b.alive && b.boostLeft > 0)
      .map(
        (b) =>
          `<span class="boost"><i class="glyph ${boostGlyph(b.kind)}"></i> ${BUILDING_STATS[b.kind].label} ${Math.round(b.boostMag * 100)}%</span>`,
      )
      .join('');
    const idleCouriers = sim.units.filter(
      (u) => u.alive && u.owner === 0 && u.kind === 'courier' && !u.order && !u.hold && !u.carry,
    ).length;
    const idleBadge = idleCouriers > 0 ? `<span class="idle-count">${idleCouriers} idle</span>` : '';
    const stocksHtml = `
      <span><i class="shard"></i> ${RESOURCE_LABEL.shard} <b>${Math.floor(stock.shard)}</b></span>
      <span><i class="flux"></i> ${RESOURCE_LABEL.flux} <b>${Math.floor(stock.flux)}</b></span>
      <span>Crew <b>${crew}</b></span>${idleBadge}${boosts}`;
    if (stocksHtml !== this.lastStocksHtml) {
      this.lastStocksHtml = stocksHtml;
      (this.root.querySelector('#stocks') as HTMLElement).innerHTML = stocksHtml;
    }
    const backendText = backend === 'wasm' ? 'navigator · wasm' : 'navigator · js';
    if (backendText !== this.lastBackendText) {
      this.lastBackendText = backendText;
      (this.root.querySelector('#backend') as HTMLElement).textContent = backendText;
    }
    const selectionHtml = describeSelection(sim, selected);
    if (selectionHtml !== this.lastSelectionHtml) {
      this.lastSelectionHtml = selectionHtml;
      this.selectionEl.innerHTML = selectionHtml;
    }
    this.syncTrain(sim, selected);
    this.drawMinimap(sim);
    if (presenting) this.drawWrist(sim, selected, backend, wristHover);
    if (sim.winner === null) {
      this.banner.classList.add('hidden');
      this.bannerShown = false;
      return;
    }
    if (this.bannerShown) return;
    this.bannerShown = true;
    this.banner.classList.remove('hidden');
    const won = sim.winner === 0;
    const mins = Math.floor(sim.time / 60);
    const secs = Math.floor(sim.time % 60);
    const standing = sim.units.filter((u) => u.alive && u.owner === 0).length;
    this.banner.innerHTML = `
      <div class="banner-card">
        <h2>${won ? 'The mesa is yours' : 'Foundry shattered'}</h2>
        <p>${won ? 'Umbra Compact has lost its claim.' : 'Lumen Foundry fell.'}</p>
        <div class="banner-stats">
          <span>Time <b>${mins}:${String(secs).padStart(2, '0')}</b></span>
          <span>${RESOURCE_LABEL.shard} <b>${Math.floor(stock.shard)}</b></span>
          <span>${RESOURCE_LABEL.flux} <b>${Math.floor(stock.flux)}</b></span>
          <span>Units <b>${standing}</b></span>
        </div>
        <button type="button" data-testid="restart" data-action="match.restart">New skirmish</button>
      </div>`;
    this.banner.querySelector('button')?.addEventListener('click', () => this.onAction('match.restart'), { once: true });
  }

  get wristButtons(): readonly ButtonBox[] {
    return this.vrButtons;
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

  private syncTrain(sim: Simulation, selected: ReadonlySet<number>): void {
    const bar = this.root.querySelector('#trainbar') as HTMLElement | null;
    if (!bar) return;
    const building = soleHall(sim, selected);
    const unfinished = !building ? unfinishedHall(sim, selected) : null;
    const assisting = unfinished ? sim.countAssistants(unfinished) : 0;
    const scenes = building ? scenesForBuilding(building.kind) : [];
    const key = building
      ? `ready:${building.id}:${Math.ceil(building.boostCooldown)}`
      : unfinished
        ? `build:${unfinished.id}:${Math.ceil(unfinished.buildLeft)}:${assisting}`
        : '';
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
    if (!building) return;
    if (building.boostCooldown > 0) {
      const note = document.createElement('p');
      note.textContent = `Crew resting ${Math.ceil(building.boostCooldown)}s`;
      bar.appendChild(note);
      return;
    }
    const add = (id: string, label: string) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.scene = id;
      button.textContent = label;
      button.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.onTrain(id);
      });
      bar.appendChild(button);
    };
    add('any', 'Train');
    for (const scene of scenes) add(scene.id, scene.title);
  }

  private buildDock(): void {
    const dock = this.root.querySelector('#dock') as HTMLElement;
    const buttons: { id: HudAction; label: string; cost: string; hint: string }[] = [
      { id: 'build.armory', label: 'Armory', cost: `${BUILDING_STATS.armory.shard} / ${BUILDING_STATS.armory.flux}`, hint: 'B' },
      { id: 'build.waystation', label: 'Waystation', cost: `${BUILDING_STATS.waystation.shard}`, hint: 'N' },
      { id: 'train.courier', label: 'Courier', cost: `${UNIT_STATS.courier.shard}`, hint: 'C' },
      { id: 'train.dart', label: 'Dart', cost: `${UNIT_STATS.dart.shard} / ${UNIT_STATS.dart.flux}`, hint: 'D' },
      { id: 'train.rampart', label: 'Rampart', cost: `${UNIT_STATS.rampart.shard} / ${UNIT_STATS.rampart.flux}`, hint: 'F' },
      { id: 'order.stop', label: 'Stop', cost: 'clear orders', hint: 'S' },
      { id: 'order.hold', label: 'Hold', cost: 'stand ground', hint: 'H' },
    ];
    for (const button of buttons) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'cmd';
      el.dataset.action = button.id;
      el.dataset.testid = `dock-${button.id}`;
      el.innerHTML = `<span>${button.label}</span><small>${button.cost}</small><kbd>${button.hint}</kbd>`;
      el.addEventListener('pointerdown', (ev) => ev.preventDefault());
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.onAction(button.id);
      });
      dock.appendChild(el);
    }
  }

  private drawMinimap(sim: Simulation): void {
    const ctx = this.minimap.getContext('2d');
    if (!ctx) return;
    const w = this.minimap.width;
    if (!this.minimapBase || this.minimapFogSerial !== sim.fogSerial) {
      this.minimapFogSerial = sim.fogSerial;
      const fog = sim.fog[0];
      const img = this.minimapBase ?? ctx.createImageData(w, w);
      for (let y = 0; y < w; y++) {
        for (let x = 0; x < w; x++) {
          const gx = Math.min(MAP_W - 1, Math.floor((x / w) * MAP_W));
          const gz = Math.min(MAP_H - 1, Math.floor((y / w) * MAP_H));
          const state = fog[gz * MAP_W + gx];
          const o = (y * w + x) * 4;
          if (state === 0) {
            img.data[o] = 12;
            img.data[o + 1] = 14;
            img.data[o + 2] = 20;
          } else if (state === 1) {
            img.data[o] = 48;
            img.data[o + 1] = 52;
            img.data[o + 2] = 46;
          } else {
            img.data[o] = 186;
            img.data[o + 1] = 170;
            img.data[o + 2] = 130;
          }
          img.data[o + 3] = 255;
        }
      }
      this.minimapBase = img;
    }
    ctx.putImageData(this.minimapBase, 0, 0);
    const dot = (x: number, z: number, color: string, r: number) => {
      ctx.fillStyle = color;
      ctx.fillRect((x / MAP_W) * w - r, (z / MAP_H) * w - r, r * 2, r * 2);
    };
    for (const node of sim.nodes) {
      if (!sim.footprintExplored(0, node.cx, node.cz, 2, 2) || node.amount <= 0) continue;
      dot(node.cx + 1, node.cz + 1, node.kind === 'shard' ? '#7ef0e4' : '#ff7ad9', 2);
    }
    for (const building of sim.buildings) {
      if (!building.alive) continue;
      if (building.owner !== 0 && !sim.ghosts.has(building.id)) continue;
      const stat = BUILDING_STATS[building.kind];
      dot(building.cx + stat.w / 2, building.cz + stat.h / 2, FACTIONS[building.owner].color, 3);
    }
    for (const unit of sim.units) {
      if (!unit.alive) continue;
      if (unit.owner !== 0 && !sim.cellVisible(0, unit.x, unit.z)) continue;
      const idleCourier = unit.owner === 0 && unit.kind === 'courier' && !unit.order && !unit.hold && !unit.carry;
      dot(unit.x, unit.z, idleCourier ? '#ffe066' : FACTIONS[unit.owner].color, idleCourier ? 2.5 : 1.5);
    }
  }

  private drawWrist(
    sim: Simulation,
    selected: ReadonlySet<number>,
    backend: string,
    hover: { u: number; v: number } | null,
  ): void {
    const ctx = this.vrCtx;
    if (!ctx) return;
    const w = this.vrCanvas.width;
    const h = this.vrCanvas.height;
    const hoverAction = hover ? this.hitVr(hover.u, hover.v) : null;
    const hoverTrain = hover ? this.hitTrain(hover.u, hover.v) : null;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(16, 18, 24, 0.92)';
    roundRect(ctx, 8, 8, w - 16, h - 16, 28);
    ctx.fill();
    ctx.strokeStyle = 'rgba(227, 155, 58, 0.8)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#f4efe4';
    ctx.font = '600 28px system-ui, sans-serif';
    ctx.fillText('GLASSREACH', 36, 52);
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillStyle = '#7ef0e4';
    ctx.fillText(`${Math.floor(sim.players[0].shard)} shardglass`, 36, 92);
    ctx.fillStyle = '#ff9adf';
    ctx.fillText(`${Math.floor(sim.players[0].flux)} fluxwell`, 250, 92);
    ctx.fillStyle = '#f4efe4';
    ctx.fillText(`crew ${sim.crewUsed(0)}/${sim.crewMax(0)}`, 36, 124);
    ctx.fillStyle = '#9aa3ad';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText(backend === 'wasm' ? 'wasm navigator' : 'js navigator', 320, 124);
    if (sim.winner !== null) {
      const won = sim.winner === 0;
      const mins = Math.floor(sim.time / 60);
      const secs = Math.floor(sim.time % 60);
      ctx.fillStyle = won ? '#e39b3a' : '#ff8f8f';
      ctx.font = '700 30px system-ui, sans-serif';
      ctx.fillText(won ? 'The mesa is yours' : 'Foundry shattered', 36, 200);
      ctx.fillStyle = '#c9d0d6';
      ctx.font = '20px system-ui, sans-serif';
      ctx.fillText(won ? 'Umbra Compact has lost its claim.' : 'Lumen Foundry fell.', 36, 236);
      ctx.fillStyle = '#7ef0e4';
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText(`Time ${mins}:${String(secs).padStart(2, '0')} · ${sim.units.filter((u) => u.alive && u.owner === 0).length} standing`, 36, 272);
      this.vrButtons = [{ id: 'match.restart', x: 28, y: 310, w: 456, h: 64 }];
      ctx.fillStyle = hoverAction === 'match.restart' ? '#f6ba62' : '#e39b3a';
      roundRect(ctx, 28, 310, 456, 64, 12);
      ctx.fill();
      ctx.fillStyle = '#1a1208';
      ctx.font = '700 24px system-ui, sans-serif';
      ctx.fillText('New skirmish', 176, 350);
      if (hover) drawCursor(ctx, hover.u * w, (1 - hover.v) * h);
      return;
    }
    const labels: { id: HudAction; label: string }[] = [
      { id: 'build.armory', label: 'Armory' },
      { id: 'build.waystation', label: 'Waystation' },
      { id: 'train.courier', label: 'Courier' },
      { id: 'train.dart', label: 'Dart' },
      { id: 'train.rampart', label: 'Rampart' },
      { id: 'order.stop', label: 'Stop' },
      { id: 'order.hold', label: 'Hold' },
      { id: 'menu.toggle', label: 'Menu' },
      { id: 'build.cancel', label: 'Cancel' },
    ];
    this.vrButtons = [];
    this.trainBoxes = [];
    const hasArmory = sim.hasStructure(0, 'armory', false);
    const hall = soleHall(sim, selected);
    const unfinished = !hall ? unfinishedHall(sim, selected) : null;
    if (hall) {
      this.drawTrainWrist(ctx, hall, hasArmory, hoverAction, hoverTrain);
    } else {
      labels.forEach((button, index) => {
        const col = index % 2;
        const row = Math.floor(index / 2);
        const x = 28 + col * 236;
        const y = 142 + row * 56;
        const wide = button.id === 'build.cancel';
        const btnW = wide ? 456 : 220;
        const yPos = wide ? 142 + 4 * 56 : y;
        if (wide && col === 1) return;
        const locked = (button.id === 'train.dart' || button.id === 'train.rampart') && !hasArmory;
        const hot = hoverAction === button.id;
        this.vrButtons.push({ id: button.id, x, y: yPos, w: btnW, h: 48 });
        ctx.fillStyle = locked ? '#1a1c22' : hot ? '#453726' : '#2a241c';
        roundRect(ctx, x, yPos, btnW, 48, 10);
        ctx.fill();
        ctx.lineWidth = hot ? 4 : 2;
        ctx.strokeStyle = locked ? '#4a505c' : hot ? '#ffffff' : '#e39b3a';
        ctx.stroke();
        ctx.fillStyle = locked ? '#6e7685' : '#f4efe4';
        ctx.font = '20px system-ui, sans-serif';
        ctx.fillText(button.label, x + 14, yPos + 31);
      });
      if (unfinished) {
        ctx.fillStyle = '#9aa3ad';
        ctx.font = '15px system-ui, sans-serif';
        ctx.fillText(`${BUILDING_STATS[unfinished.kind].label} raising (${Math.ceil(unfinished.buildLeft)}s) — drill locked`, 28, 440);
      }
    }
    ctx.lineWidth = 2;
    const live = sim.buildings.filter((b) => b.owner === 0 && b.alive && b.boostLeft > 0);
    if (live.length) {
      ctx.fillStyle = '#f0c27a';
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillText(
        live.map((b) => `${BUILDING_STATS[b.kind].label} ${Math.round(b.boostMag * 100)}%`).join(' · ').slice(0, 46),
        28,
        462,
      );
    }
    ctx.fillStyle = this.toastText ? '#ffb4b4' : '#c9d0d6';
    ctx.font = '16px system-ui, sans-serif';
    const text = this.toastText || describeSelection(sim, selected).replace(/<[^>]+>/g, ' ');
    ctx.fillText(text.slice(0, 46), 28, 492);
    if (hover) drawCursor(ctx, hover.u * w, (1 - hover.v) * h);
  }

  private drawTrainWrist(
    ctx: CanvasRenderingContext2D,
    hall: Building,
    hasArmory: boolean,
    hoverAction: HudAction | null,
    hoverTrain: string | null,
  ): void {
    const scenes = scenesForBuilding(hall.kind);
    const choices = [{ id: 'any', label: 'Train' }, ...scenes.map((scene) => ({ id: scene.id, label: scene.title }))];
    const choiceRows = Math.ceil(choices.length / 2);
    const rowH = choiceRows > 2 ? 42 : 54;
    const btnH = choiceRows > 2 ? 36 : 46;
    ctx.fillStyle = '#f0c27a';
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText(BUILDING_STATS[hall.kind].label, 28, 148);
    if (hall.boostCooldown > 0) {
      ctx.fillStyle = '#d5d0c6';
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText(`Crew resting ${Math.ceil(hall.boostCooldown)}s`, 28, 194);
    } else {
      choices.forEach((choice, index) => {
        const col = index % 2;
        const row = Math.floor(index / 2);
        const x = 28 + col * 236;
        const y = 160 + row * rowH;
        const hot = hoverTrain === choice.id;
        this.trainBoxes.push({ id: choice.id, x, y, w: 220, h: btnH });
        ctx.fillStyle = hot ? '#1f3f3c' : '#2a241c';
        roundRect(ctx, x, y, 220, btnH, 10);
        ctx.fill();
        ctx.lineWidth = hot ? 4 : 2;
        ctx.strokeStyle = hot ? '#ffffff' : '#7ef0e4';
        ctx.stroke();
        ctx.fillStyle = '#f4efe4';
        ctx.font = choiceRows > 2 ? '16px system-ui, sans-serif' : '18px system-ui, sans-serif';
        ctx.fillText(choice.label, x + 12, y + (choiceRows > 2 ? 24 : 30));
      });
    }
    const coreStart = hall.boostCooldown > 0 ? 254 : 160 + choiceRows * rowH + 10;
    const coreRowH = choiceRows > 2 ? 46 : 50;
    const coreBtnH = choiceRows > 2 ? 38 : 42;
    const core: { id: HudAction; label: string }[] = [
      { id: 'train.courier', label: 'Courier' },
      { id: 'train.dart', label: 'Dart' },
      { id: 'train.rampart', label: 'Rampart' },
      { id: 'order.stop', label: 'Stop' },
      { id: 'order.hold', label: 'Hold' },
      { id: 'menu.toggle', label: 'Menu' },
    ];
    core.forEach((button, index) => {
      const col = index % 2;
      const row = Math.floor(index / 2);
      const x = 28 + col * 236;
      const y = coreStart + row * coreRowH;
      const locked = (button.id === 'train.dart' || button.id === 'train.rampart') && !hasArmory;
      const hot = hoverAction === button.id;
      this.vrButtons.push({ id: button.id, x, y, w: 220, h: coreBtnH });
      ctx.fillStyle = locked ? '#1a1c22' : hot ? '#453726' : '#2a241c';
      roundRect(ctx, x, y, 220, coreBtnH, 10);
      ctx.fill();
      ctx.lineWidth = hot ? 4 : 2;
      ctx.strokeStyle = locked ? '#4a505c' : hot ? '#ffffff' : '#e39b3a';
      ctx.stroke();
      ctx.fillStyle = locked ? '#6e7685' : '#f4efe4';
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText(button.label, x + 12, y + (coreBtnH - 14));
    });
  }
}

function unitOrderLabel(sim: Simulation, unit: Unit): string {
  if (unit.carry) return `Hauling ${RESOURCE_LABEL[unit.carry.kind]}`;
  if (unit.hold) return 'Holding ground';
  if (!unit.order) return unit.kind === 'courier' ? '<span class="idle-badge">Idle</span>' : 'Ready';
  if (unit.order.type === 'gather') {
    const node = sim.nodeById(unit.order.nodeId);
    return node ? `Gathering ${RESOURCE_LABEL[node.kind]}` : 'Gathering';
  }
  if (unit.order.type === 'build') {
    const building = sim.buildingById(unit.order.buildingId);
    return building ? `Building ${BUILDING_STATS[building.kind].label}` : 'Building';
  }
  if (unit.order.type === 'attack') return 'Engaging foe';
  return unit.order.attackMove ? 'Attack-moving' : 'Moving';
}

function describeSelection(sim: Simulation, selected: ReadonlySet<number>): string {
  if (!selected.size) return 'Nothing selected. Point at your own glass.';
  const units: Unit[] = [];
  const buildings: Building[] = [];
  for (const id of selected) {
    const unit = sim.unitById(id);
    if (unit?.alive) units.push(unit);
    const building = sim.buildingById(id);
    if (building?.alive) buildings.push(building);
  }
  if (units.length === 1 && !buildings.length) {
    const unit = units[0];
    const stat = UNIT_STATS[unit.kind];
    const status = unitOrderLabel(sim, unit);
    return `<b>${stat.label}</b> · ${FACTIONS[unit.owner].short} · ${status}<br>${Math.ceil(unit.hp)} / ${Math.ceil(unit.hpMax)} · ${stat.blurb}`;
  }
  if (buildings.length === 1 && !units.length) {
    const building = buildings[0];
    const stat = BUILDING_STATS[building.kind];
    const queue = building.queue.map((item) => UNIT_STATS[item.kind].label).join(', ');
    const assisting = building.buildLeft > 0 ? sim.countAssistants(building) : 0;
    const progress =
      building.buildLeft > 0
        ? `<br>Raising… ${Math.ceil(building.buildLeft)}s${assisting > 0 ? ` · ${assisting} assisting` : ''}`
        : '';
    const boost =
      building.boostLeft > 0
        ? `<br><i class="glyph ${boostGlyph(building.kind)}"></i> ${effectLine(building.kind, building.boostMag, building.boostStacks)} · ${Math.ceil(building.boostLeft)}s`
        : building.boostCooldown > 0
          ? `<br>Crew resting ${Math.ceil(building.boostCooldown)}s`
          : '';
    return `<b>${stat.label}</b> · ${FACTIONS[building.owner].short}<br>${Math.ceil(building.hp)} / ${stat.hp}${queue ? `<br>Queue: ${queue}` : ''}${progress}${boost}`;
  }
  const counts = new Map<string, number>();
  for (const unit of units) counts.set(UNIT_STATS[unit.kind].label, (counts.get(UNIT_STATS[unit.kind].label) ?? 0) + 1);
  for (const building of buildings) {
    const label = BUILDING_STATS[building.kind as BuildingKind].label;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()].map(([name, n]) => `${n} ${name}`).join(' · ') || 'Selection empty';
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

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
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
