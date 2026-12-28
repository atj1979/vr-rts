import * as THREE from 'three';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import type { GameAsset } from '../assets/registry.ts';
import { buildFeatureModel } from '../assets/flora/build.ts';
import { buildBiomeLandmarkPair } from '../render/environment.ts';
import { BIOME_THEMES, type MapFeatureKind, type MapId, type UnitKind, type BuildingKind } from '../sim/defs.ts';
import type { XrRig } from '../input/xr.ts';

export type LodCategory = 'units' | 'buildings' | 'landmarks' | 'features';
export type LodMode = 'auto' | 'lod0' | 'lod1' | 'compare';

interface LodItemStats {
  id: string;
  label: string;
  lod0Tris: number;
  lod1Tris: number;
  reductionPct: number;
  deltaHeightPct: number;
  activeTier: 'LOD0' | 'LOD1' | 'BOTH' | 'MISS';
  issue: string;
}

interface LodDisplayEntry {
  id: string;
  label: string;
  root: THREE.Group;
  primary: THREE.Object3D;
  clonePair?: THREE.Object3D;
  lod0Tris: number;
  lod1Tris: number;
  deltaHeightPct: number;
  hasLod0: boolean;
  hasLod1: boolean;
  tintSaved: Map<THREE.Material, { color: THREE.Color | null; emissive: THREE.Color | null; emissiveIntensity: number }>;
}

const UNIT_IDS: readonly UnitKind[] = ['courier', 'dart', 'rampart', 'prism', 'bastion', 'warden', 'skydrone'];
const BUILDING_IDS: readonly BuildingKind[] = ['foundry', 'armory', 'waystation', 'spire'];
const FEATURE_IDS: readonly MapFeatureKind[] = ['bloom', 'beetle', 'warden'];
const LANDMARK_IDS: readonly MapId[] = ['shattered-mesa', 'twin-spires', 'sun-basin', 'frost-rift', 'mirror-atoll', 'stepped-quarry'];

const TINT_LOD0 = new THREE.Color('#2ecc71');
const TINT_LOD1 = new THREE.Color('#ff8c2b');

function matchesLod(node: THREE.Object3D, root: THREE.Object3D, suffix: '_lod0' | '_lod1'): boolean {
  let cur: THREE.Object3D | null = node;
  while (cur) {
    if (cur.name.endsWith(suffix)) return true;
    if (cur === root) break;
    cur = cur.parent;
  }
  return false;
}

function triCountOfObject(obj: THREE.Object3D, suffix?: '_lod0' | '_lod1'): number {
  let tris = 0;
  obj.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    if (suffix && !matchesLod(child, obj, suffix)) return;
    const geo = (child as THREE.Mesh).geometry;
    if (!geo) return;
    const pos = geo.getAttribute('position');
    if (geo.index) tris += Math.floor(geo.index.count / 3);
    else if (pos) tris += Math.floor(pos.count / 3);
  });
  return tris;
}

function heightOfObject(obj: THREE.Object3D, suffix?: '_lod0' | '_lod1'): number {
  const box = new THREE.Box3();
  const tmp = new THREE.Box3();
  obj.updateMatrixWorld(true);
  obj.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    if (suffix && !matchesLod(child, obj, suffix)) return;
    const geo = (child as THREE.Mesh).geometry;
    if (!geo) return;
    geo.computeBoundingBox();
    if (!geo.boundingBox) return;
    tmp.copy(geo.boundingBox).applyMatrix4(child.matrixWorld);
    box.union(tmp);
  });
  if (box.isEmpty()) return 0;
  return box.max.y - box.min.y;
}

function setSubtreeLod(obj: THREE.Object3D, near: boolean): void {
  obj.traverse((child) => {
    if (child.name.endsWith('_lod0')) child.visible = near;
    if (child.name.endsWith('_lod1')) child.visible = !near;
  });
}

function disposeTree(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) m?.dispose();
  });
}

function cloneMaterials(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map((m) => m.clone())
      : mesh.material.clone();
  });
}

/**
 * Dedicated LOD Inspector Lab (`?lod=1` or Developer Tools -> LOD Inspector Lab).
 * Renders every unit, building, feature, and biome landmark on a bright sunlit stage
 * with simulated distance sweep, forced LOD0/LOD1/side-by-side compare, tier tinting,
 * and a live triangle / height-mismatch audit table.
 */
export class LodLab {
  readonly root: HTMLElement;
  readonly group = new THREE.Group();
  onBack: () => void = () => {};

  category: LodCategory = 'units';
  lodMode: LodMode = 'auto';
  simDistance = 18;
  autoSweep = false;
  tintTiers = false;

  private readonly stage = new THREE.Group();
  private readonly entries: LodDisplayEntry[] = [];
  private readonly teamColor = new THREE.Color('#3aa8ff');
  private active = false;
  private sweepDir = 1;
  private spinAngle = 0;

  private catBtns!: NodeListOf<HTMLButtonElement>;
  private modeBtns!: NodeListOf<HTMLButtonElement>;
  private distSlider!: HTMLInputElement;
  private distReadout!: HTMLSpanElement;
  private sweepBtn!: HTMLButtonElement;
  private tintBtn!: HTMLButtonElement;
  private tableBody!: HTMLTableSectionElement;

  constructor(
    mount: HTMLElement,
    private readonly scene: THREE.Scene,
    private readonly assets: Map<string, GameAsset>,
    private readonly camera: THREE.PerspectiveCamera,
  ) {
    this.group.name = 'lod-inspector-lab';
    this.group.visible = false;
    this.scene.add(this.group);

    this.root = document.createElement('div');
    this.root.className = 'lod-panel hidden';
    this.root.dataset.testid = 'lod-panel';
    this.root.innerHTML = `
      <div class="lod-head">
        <div>
          <h2>LOD Inspector Lab</h2>
          <p>Consistent distance hysteresis &amp; triangle audit across every asset</p>
        </div>
        <button type="button" data-act="back" data-testid="lod-back">Back</button>
      </div>
      <div class="lod-row">
        <span class="lod-lbl">Category</span>
        <div class="lod-pills">
          <button type="button" data-cat="units" data-testid="lod-cat-units" class="on">Units (${UNIT_IDS.length})</button>
          <button type="button" data-cat="buildings" data-testid="lod-cat-buildings">Buildings (4)</button>
          <button type="button" data-cat="landmarks" data-testid="lod-cat-landmarks">Landmarks (6)</button>
          <button type="button" data-cat="features" data-testid="lod-cat-features">Features (3)</button>
        </div>
      </div>
      <div class="lod-row">
        <span class="lod-lbl">Mode</span>
        <div class="lod-pills">
          <button type="button" data-mode="auto" data-testid="lod-mode-auto" class="on">Auto</button>
          <button type="button" data-mode="lod0" data-testid="lod-mode-lod0">Force LOD0</button>
          <button type="button" data-mode="lod1" data-testid="lod-mode-lod1">Force LOD1</button>
          <button type="button" data-mode="compare" data-testid="lod-mode-compare">Side-by-Side</button>
        </div>
      </div>
      <div class="lod-row">
        <span class="lod-lbl">Distance</span>
        <div class="lod-slider-wrap">
          <input type="range" min="4" max="60" step="1" value="18" data-testid="lod-distance" />
          <span class="lod-dist-val" data-testid="lod-distance-val">18 m</span>
        </div>
      </div>
      <div class="lod-toggles">
        <button type="button" data-act="sweep" data-testid="lod-sweep">Auto-Sweep: OFF</button>
        <button type="button" data-act="tint" data-testid="lod-tint">Tint Tiers: OFF</button>
      </div>
      <div class="lod-legend">
        <span><i style="background:#2ecc71"></i>LOD0 (Near &le;26m)</span>
        <span><i style="background:#ff8c2b"></i>LOD1 (Far &gt;31m)</span>
      </div>
      <div class="lod-table-wrap">
        <table class="lod-table" data-testid="lod-audit-table">
          <thead>
            <tr><th>Asset</th><th>LOD0</th><th>LOD1</th><th>Cut</th><th>Tier</th><th>&Delta;H</th></tr>
          </thead>
          <tbody></tbody>
        </table>
      </div>`;
    mount.appendChild(this.root);

    this.catBtns = this.root.querySelectorAll('[data-cat]');
    this.modeBtns = this.root.querySelectorAll('[data-mode]');
    this.distSlider = this.root.querySelector('[data-testid="lod-distance"]') as HTMLInputElement;
    this.distReadout = this.root.querySelector('[data-testid="lod-distance-val"]') as HTMLSpanElement;
    this.sweepBtn = this.root.querySelector('[data-act="sweep"]') as HTMLButtonElement;
    this.tintBtn = this.root.querySelector('[data-act="tint"]') as HTMLButtonElement;
    this.tableBody = this.root.querySelector('tbody') as HTMLTableSectionElement;

    this.root.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    this.root.addEventListener('click', (ev) => {
      const target = (ev.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!target) return;
      if (target.dataset.cat) {
        this.category = target.dataset.cat as LodCategory;
        this.syncButtons();
        this.rebuildStage();
      } else if (target.dataset.mode) {
        this.lodMode = target.dataset.mode as LodMode;
        this.syncButtons();
        this.applyState();
      } else if (target.dataset.act === 'sweep') {
        this.autoSweep = !this.autoSweep;
        this.syncButtons();
      } else if (target.dataset.act === 'tint') {
        this.tintTiers = !this.tintTiers;
        this.syncButtons();
        this.applyState();
      } else if (target.dataset.act === 'back') {
        this.onBack();
      }
    });
    this.distSlider.addEventListener('input', () => {
      this.simDistance = Number(this.distSlider.value);
      this.distReadout.textContent = `${Math.round(this.simDistance)} m`;
      this.applyState();
    });
  }

  setVisible(on: boolean, presenting = false): void {
    this.active = on;
    this.root.classList.toggle('hidden', !on || presenting);
    this.group.visible = on;
    if (on) {
      this.buildBackdrop();
      this.rebuildStage();
      if (!presenting) this.frameCamera();
    } else {
      this.autoSweep = false;
      this.syncButtons();
      this.unloadStage();
    }
  }

  frame(dt: number, _xr: XrRig, presenting: boolean): void {
    if (!this.active) return;
    if (!presenting) this.frameCamera();
    if (this.autoSweep) {
      this.simDistance += this.sweepDir * dt * 11;
      if (this.simDistance >= 45) {
        this.simDistance = 45;
        this.sweepDir = -1;
      } else if (this.simDistance <= 6) {
        this.simDistance = 6;
        this.sweepDir = 1;
      }
      this.distSlider.value = String(Math.round(this.simDistance));
      this.distReadout.textContent = `${Math.round(this.simDistance)} m`;
      this.applyState();
    }
    this.spinAngle += dt * 0.45;
    for (const e of this.entries) {
      e.primary.rotation.y = this.spinAngle;
      if (e.clonePair) e.clonePair.rotation.y = this.spinAngle;
    }
  }

  getState(presenting = false) {
    return {
      mode: 'lod',
      presenting,
      category: this.category,
      lodMode: this.lodMode,
      simDistance: Math.round(this.simDistance),
      autoSweep: this.autoSweep,
      tintTiers: this.tintTiers,
      items: this.computeStats(),
    };
  }

  private buildBackdrop(): void {
    if (this.group.getObjectByName('lod-stage-floor')) return;
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 14),
      new THREE.MeshStandardMaterial({ color: '#6b7e94', roughness: 0.78, metalness: 0.1 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -2.5);
    floor.name = 'lod-stage-floor';
    this.group.add(floor);
    const grid = new THREE.GridHelper(24, 24, '#cbd8e8', '#8ca0b8');
    grid.position.set(0, 0.01, -2.5);
    grid.name = 'lod-stage-grid';
    this.group.add(grid);
    this.stage.name = 'lod-stage-items';
    this.group.add(this.stage);
  }

  private unloadStage(): void {
    this.clearEntries();
    while (this.group.children.length > 0) {
      const child = this.group.children.pop()!;
      disposeTree(child);
    }
  }

  private clearEntries(): void {
    for (const e of this.entries) {
      this.stage.remove(e.root);
      disposeTree(e.root);
    }
    this.entries.length = 0;
  }

  private frameCamera(): void {
    this.camera.position.set(0.9, 2.75, 4.4);
    this.camera.lookAt(0.5, 0.9, -2.2);
  }

  private rebuildStage(): void {
    this.clearEntries();
    const items = this.buildCategoryItems();
    const cols = items.length <= 3 ? 3 : items.length <= 4 ? 2 : 3;
    const rows = Math.ceil(items.length / cols);
    const spacingX = this.category === 'buildings' ? 3.9 : 2.95;
    const spacingZ = this.category === 'buildings' ? 3.4 : 2.75;

    items.forEach((entry, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = (col - (cols - 1) / 2) * spacingX + 0.55;
      const z = (row - (rows - 1) / 2) * spacingZ - 2.3;
      entry.root.position.set(x, 0, z);
      this.stage.add(entry.root);
      this.entries.push(entry);
    });
    this.applyState();
  }

  private buildCategoryItems(): LodDisplayEntry[] {
    const out: LodDisplayEntry[] = [];
    if (this.category === 'units') {
      for (const id of UNIT_IDS) {
        const asset = this.assets.get(id);
        if (!asset) continue;
        const primary = asset.skinnedTemplate
          ? skeletonClone(asset.skinnedTemplate)
          : asset.structure(this.teamColor);
        primary.scale.setScalar(1.35);
        cloneMaterials(primary);
        const clonePair = asset.skinnedTemplate ? skeletonClone(asset.skinnedTemplate) : asset.structure(this.teamColor);
        clonePair.scale.setScalar(1.35);
        cloneMaterials(clonePair);
        out.push(this.wrapEntry(id, id.toUpperCase(), primary, clonePair));
      }
    } else if (this.category === 'buildings') {
      for (const id of BUILDING_IDS) {
        const asset = this.assets.get(id);
        if (!asset) continue;
        const primary = asset.structure(this.teamColor);
        primary.scale.setScalar(0.82);
        cloneMaterials(primary);
        const clonePair = asset.structure(this.teamColor);
        clonePair.scale.setScalar(0.82);
        cloneMaterials(clonePair);
        out.push(this.wrapEntry(id, id.toUpperCase(), primary, clonePair));
      }
    } else if (this.category === 'features') {
      for (const id of FEATURE_IDS) {
        const a = buildFeatureModel(id).root;
        a.scale.setScalar(1.1);
        cloneMaterials(a);
        const b = buildFeatureModel(id).root;
        b.scale.setScalar(1.1);
        cloneMaterials(b);
        out.push(this.wrapEntry(id, id.toUpperCase(), a, b));
      }
    } else {
      for (const id of LANDMARK_IDS) {
        const pair = buildBiomeLandmarkPair(id);
        const theme = BIOME_THEMES[id];
        const buildPairGroup = () => {
          const g = new THREE.Group();
          const m0 = new THREE.Mesh(pair.lod0.clone(), new THREE.MeshStandardMaterial({ color: theme.propColor, roughness: 0.72 }));
          m0.name = `${id}_lod0`;
          const m1 = new THREE.Mesh(pair.lod1.clone(), new THREE.MeshStandardMaterial({ color: theme.propColor, roughness: 0.72 }));
          m1.name = `${id}_lod1`;
          const acc = new THREE.Mesh(pair.accent.clone(), new THREE.MeshBasicMaterial({ color: theme.propAccent }));
          acc.name = `${id}_accent`;
          g.add(m0, m1, acc);
          g.scale.setScalar(0.85);
          return g;
        };
        out.push(this.wrapEntry(id, id.replace('-', ' '), buildPairGroup(), buildPairGroup()));
      }
    }
    return out;
  }

  private wrapEntry(id: string, label: string, primary: THREE.Object3D, clonePair: THREE.Object3D): LodDisplayEntry {
    const root = new THREE.Group();
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.92, 1.0, 0.06, 20),
      new THREE.MeshStandardMaterial({ color: '#4c5b6e', roughness: 0.85 }),
    );
    pad.position.y = 0.03;
    root.add(pad, primary, clonePair);
    primary.position.y = 0.06;
    clonePair.position.y = 0.06;

    const lod0Tris = triCountOfObject(primary, '_lod0');
    const lod1Tris = triCountOfObject(primary, '_lod1');
    const h0 = heightOfObject(primary, '_lod0');
    const h1 = heightOfObject(primary, '_lod1');
    const deltaHeightPct = h0 > 0.01 ? Math.round(((h1 - h0) / h0) * 100) : 0;

    const tintSaved = new Map<THREE.Material, { color: THREE.Color | null; emissive: THREE.Color | null; emissiveIntensity: number }>();
    for (const target of [primary, clonePair]) {
      target.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          const sm = m as THREE.MeshStandardMaterial;
          if (!tintSaved.has(m)) {
            tintSaved.set(m, {
              color: sm.color ? sm.color.clone() : null,
              emissive: sm.emissive ? sm.emissive.clone() : null,
              emissiveIntensity: typeof sm.emissiveIntensity === 'number' ? sm.emissiveIntensity : 0,
            });
          }
        }
      });
    }

    return {
      id,
      label,
      root,
      primary,
      clonePair,
      lod0Tris,
      lod1Tris,
      deltaHeightPct,
      hasLod0: lod0Tris > 0,
      hasLod1: lod1Tris > 0,
      tintSaved,
    };
  }

  private isAutoNear(): boolean {
    return this.simDistance <= 28;
  }

  private applyState(): void {
    const compare = this.lodMode === 'compare';
    const near = this.lodMode === 'lod0' ? true : this.lodMode === 'lod1' ? false : this.isAutoNear();
    for (const e of this.entries) {
      if (compare && e.clonePair) {
        e.primary.position.set(-0.62, 0.06, 0);
        e.clonePair.visible = true;
        e.clonePair.position.set(0.62, 0.06, 0);
        setSubtreeLod(e.primary, true);
        setSubtreeLod(e.clonePair, false);
      } else {
        e.primary.position.set(0, 0.06, 0);
        if (e.clonePair) e.clonePair.visible = false;
        setSubtreeLod(e.primary, near);
      }
      this.applyTint(e);
    }
    this.renderAuditTable();
  }

  private applyTint(entry: LodDisplayEntry): void {
    for (const target of [entry.primary, entry.clonePair]) {
      if (!target) continue;
      target.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        const is0 = matchesLod(child, target, '_lod0');
        const is1 = matchesLod(child, target, '_lod1');
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          const saved = entry.tintSaved.get(m);
          if (!saved) continue;
          const sm = m as THREE.MeshStandardMaterial;
          if (this.tintTiers && (is0 || is1)) {
            const tint = is0 ? TINT_LOD0 : TINT_LOD1;
            if (sm.color) sm.color.copy(tint);
            if (sm.emissive) {
              sm.emissive.copy(tint);
              sm.emissiveIntensity = 0.25;
            }
          } else {
            if (sm.color && saved.color) sm.color.copy(saved.color);
            if (sm.emissive && saved.emissive) sm.emissive.copy(saved.emissive);
            if (typeof sm.emissiveIntensity === 'number') sm.emissiveIntensity = saved.emissiveIntensity;
          }
        }
      });
    }
  }

  private computeStats(): LodItemStats[] {
    const compare = this.lodMode === 'compare';
    const near = this.lodMode === 'lod0' ? true : this.lodMode === 'lod1' ? false : this.isAutoNear();
    return this.entries.map((e) => {
      const reductionPct = e.lod0Tris > 0 ? Math.round((1 - e.lod1Tris / e.lod0Tris) * 100) : 0;
      const missing = !e.hasLod0 || !e.hasLod1;
      const activeTier: LodItemStats['activeTier'] = missing
        ? 'MISS'
        : compare
          ? 'BOTH'
          : near
            ? 'LOD0'
            : 'LOD1';
      let issue = '';
      if (!e.hasLod0) issue = 'Missing _lod0';
      else if (!e.hasLod1) issue = 'Missing _lod1';
      else if (Math.abs(e.deltaHeightPct) > 25) issue = `Height Δ${e.deltaHeightPct}%`;
      else if (reductionPct < 10) issue = 'Low reduction';
      return {
        id: e.id,
        label: e.label,
        lod0Tris: e.lod0Tris,
        lod1Tris: e.lod1Tris,
        reductionPct,
        deltaHeightPct: e.deltaHeightPct,
        activeTier,
        issue,
      };
    });
  }

  private renderAuditTable(): void {
    const stats = this.computeStats();
    this.tableBody.innerHTML = stats
      .map((s) => {
        const tierCls = s.activeTier === 'LOD0' ? 't0' : s.activeTier === 'LOD1' ? 't1' : s.activeTier === 'MISS' ? 'tm' : 'tb';
        const warn = s.issue ? ` title="${s.issue}"` : '';
        return `<tr${warn}>
          <td>${s.label}</td>
          <td>${s.lod0Tris}</td>
          <td>${s.lod1Tris}</td>
          <td>${s.reductionPct}%</td>
          <td class="${tierCls}">${s.activeTier}</td>
          <td class="${Math.abs(s.deltaHeightPct) > 25 ? 'tm' : ''}">${s.deltaHeightPct > 0 ? '+' : ''}${s.deltaHeightPct}%</td>
        </tr>`;
      })
      .join('');
  }

  private syncButtons(): void {
    this.catBtns.forEach((b) => b.classList.toggle('on', b.dataset.cat === this.category));
    this.modeBtns.forEach((b) => b.classList.toggle('on', b.dataset.mode === this.lodMode));
    this.sweepBtn.textContent = `Auto-Sweep: ${this.autoSweep ? 'ON' : 'OFF'}`;
    this.sweepBtn.classList.toggle('on', this.autoSweep);
    this.tintBtn.textContent = `Tint Tiers: ${this.tintTiers ? 'ON' : 'OFF'}`;
    this.tintBtn.classList.toggle('on', this.tintTiers);
  }

  dispose(): void {
    this.unloadStage();
    this.group.removeFromParent();
    this.root.remove();
  }
}
