import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { FACTIONS } from '../sim/defs.ts';
import { registerHistoryAssets, type GameAsset } from '../assets/registry.ts';
import {
  APPROVED_STRUCTURE_VERSION,
  APPROVED_UNIT_VERSION,
  type RiggedUnitKind,
  type StructureAssetKind,
} from '../assets/approved.ts';
import { STRUCTURE_RIGS, UNIT_RIGS } from '../assets/catalog.ts';
import { ARMORY_VERSIONS } from '../assets/armory/build.ts';
import { COURIER_VERSIONS } from '../assets/courier/build.ts';
import { DART_VERSIONS } from '../assets/dart/build.ts';
import { FOUNDRY_VERSIONS } from '../assets/foundry/build.ts';
import { RAMPART_VERSIONS } from '../assets/rampart/build.ts';
import { WAYSTATION_VERSIONS } from '../assets/waystation/build.ts';
import type { AssetStats } from '../assets/rigkit.ts';
import { paintTeam } from '../render/materials.ts';
import type { XrRig } from '../input/xr.ts';
import {
  REVIEW_TAGS,
  copyReviews,
  downloadReviews,
  loadReviews,
  saveReviews,
  serializeReviews,
  shortCode,
  type AssetReview,
} from './reviews.ts';

const TEAM = {
  lumen: new THREE.Color(FACTIONS[0].color),
  umbra: new THREE.Color(FACTIONS[1].color),
};

interface Exhibit {
  id: string;
  version: string | null;
  asset: GameAsset;
  anchor: THREE.Group;
  mixer: THREE.AnimationMixer | null;
}

interface PokeButton {
  id: string;
  mesh: THREE.Mesh;
}

export interface GalleryState {
  mode: 'gallery';
  presenting: boolean;
  selectedId: string;
  version: string | null;
  clip: string;
  team: 'lumen' | 'umbra';
  lod: 0 | 1;
  inspect: { x: number; y: number; z: number; yaw: number; pitch: number; scale: number };
  grabbed: boolean;
  loadScale: number;
  lastPoke: string | null;
  reviews: AssetReview[];
  draftTags: string[];
  draftNote: string;
  exportCode: string;
  buttons: { id: string; x: number; y: number; z: number }[];
  stats: AssetStats | null;
}

/**
 * Showroom at authored meters (1 cell = 1 m). Versioned couriers stand in a row.
 * Grip, two-hand scale, or a hand pinch moves the inspect copy.
 */
export class Gallery {
  readonly group = new THREE.Group();
  onMenu: () => void = () => {};
  private readonly exhibits: Exhibit[] = [];
  private readonly buttons: PokeButton[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private inspect = new THREE.Group();
  private inspectMixer: THREE.AnimationMixer | null = null;
  private selectedId = `courier@${APPROVED_UNIT_VERSION.courier}`;
  private clip = 'idle';
  private team: 'lumen' | 'umbra' = 'lumen';
  private lod: 0 | 1 = 0;
  private reviews: AssetReview[] = [];
  private draftTags = new Set<string>();
  private draftNote = '';
  private lastPoke: string | null = null;
  private exportCode = '';
  private grabbed = false;
  private readonly gripLast = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly gripHeld = [false, false];
  private noteMesh: THREE.Mesh | null = null;
  private statsMesh: THREE.Mesh | null = null;
  private orbitYaw = 0.15;
  private orbitPitch = 0.35;
  private orbitDist = 2.35;
  private pointer = new THREE.Vector2();
  private dragging = false;
  private dragMoved = false;
  private dragInspect = false;
  private dragButton = -1;
  private lastX = 0;
  private lastY = 0;
  private downX = 0;
  private downY = 0;
  private visible = false;

  constructor(
    scene: THREE.Scene,
    private readonly assets: Map<string, GameAsset>,
    private readonly canvas: HTMLCanvasElement,
    private readonly camera: THREE.PerspectiveCamera,
  ) {
    this.group.name = 'gallery';
    registerHistoryAssets(this.assets);
    scene.add(this.group);
    this.reviews = loadReviews();
    this.dressRoom();
    this.buildExhibits();
    this.buildControls();
    this.inspect.name = 'inspect';
    this.inspect.position.set(0.42, 1.08, -0.62);
    this.group.add(this.inspect);
    this.mountInspect(this.selectedId);
    this.applyLook();
    this.canvas.addEventListener('pointerdown', (ev) => this.onPointerDown(ev));
    this.canvas.addEventListener('pointermove', (ev) => this.onPointerMove(ev));
    window.addEventListener('pointerup', (ev) => this.onPointerUp(ev));
    this.canvas.addEventListener('wheel', (ev) => this.onWheel(ev), { passive: false });
    this.group.visible = false;
  }

  setVisible(on: boolean): void {
    this.visible = on;
    this.group.visible = on;
    if (on) this.frameCamera();
  }

  frame(dt: number, xr: XrRig, presenting: boolean): void {
    if (!this.visible) return;
    if (!presenting) this.frameCamera();
    this.grabbed = false;
    if (presenting) this.vrHands(xr);
    for (const exhibit of this.exhibits) exhibit.mixer?.update(dt);
    this.inspectMixer?.update(dt);
    this.refreshButtonGlow();
  }

  getState(presenting: boolean): GalleryState {
    this.group.updateWorldMatrix(true, true);
    const load = this.inspect.getObjectByName('load');
    const asset = this.assets.get(this.selectedId);
    return {
      mode: 'gallery',
      presenting,
      selectedId: this.selectedId,
      version: versionOf(this.selectedId),
      clip: this.clip,
      team: this.team,
      lod: this.lod,
      inspect: {
        x: this.inspect.position.x,
        y: this.inspect.position.y,
        z: this.inspect.position.z,
        yaw: this.inspect.rotation.y,
        pitch: this.inspect.rotation.x,
        scale: this.inspect.scale.x,
      },
      grabbed: this.grabbed,
      loadScale: load?.scale.x ?? 0,
      lastPoke: this.lastPoke,
      reviews: this.reviews,
      draftTags: [...this.draftTags],
      draftNote: this.draftNote,
      exportCode: this.exportCode,
      buttons: this.buttons.map((button) => {
        const pos = new THREE.Vector3();
        button.mesh.getWorldPosition(pos);
        return { id: button.id, x: pos.x, y: pos.y, z: pos.z };
      }),
      stats: readStats(asset),
    };
  }

  private dressRoom(): void {
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(8, 64),
      new THREE.MeshStandardMaterial({ color: '#1a1c22', roughness: 0.92, metalness: 0.04 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.name = 'gallery-floor';
    this.group.add(floor);
    const grid = new THREE.GridHelper(10, 10, 0x3a342c, 0x2a2722);
    grid.position.y = 0.002;
    this.group.add(grid);
  }

  private buildExhibits(): void {
    const rows: { kind: RiggedUnitKind; versions: readonly string[]; z: number; pedestal: number }[] = [
      { kind: 'courier', versions: COURIER_VERSIONS, z: -2.05, pedestal: 0.62 },
      { kind: 'dart', versions: DART_VERSIONS, z: -3.2, pedestal: 0.52 },
      { kind: 'rampart', versions: RAMPART_VERSIONS, z: -4.4, pedestal: 0.45 },
    ];
    for (const row of rows) {
      row.versions.forEach((version, index) => {
        const asset = this.assets.get(`${row.kind}@${version}`);
        if (!asset) return;
        const x = (index - (row.versions.length - 1) / 2) * 0.9;
        this.addExhibit(asset, version, row.kind, x, row.z, row.pedestal);
      });
    }
    const others = ['foundry', 'armory', 'waystation', 'shardglass', 'fluxwell'];
    others.forEach((id, index) => {
      const approvedV = id in APPROVED_STRUCTURE_VERSION ? APPROVED_STRUCTURE_VERSION[id as StructureAssetKind] : null;
      const asset = this.assets.get(approvedV ? `${id}@${approvedV}` : id) ?? this.assets.get(id);
      if (!asset) return;
      const x = -4.3 + index * 2.15;
      const tall = id === 'foundry' || id === 'armory';
      this.addExhibit(asset, approvedV, null, x, -6.0, tall ? 0.2 : 0.45);
    });
  }

  private addExhibit(
    asset: GameAsset,
    version: string | null,
    unitKind: RiggedUnitKind | null,
    x: number,
    z: number,
    pedestalH: number,
  ): void {
    const anchor = new THREE.Group();
    anchor.position.set(x, 0, z);
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.38, pedestalH, 8),
      new THREE.MeshStandardMaterial({ color: '#2c2924', roughness: 0.75, metalness: 0.2 }),
    );
    pedestal.position.y = pedestalH / 2;
    anchor.add(pedestal);
    const model = this.makeModel(asset);
    model.position.y = pedestalH;
    model.userData.poke = `select:${asset.id}`;
    anchor.add(model);
    const approved = unitKind ? APPROVED_UNIT_VERSION[unitKind] : null;
    const caption = version ? (version === approved ? `${unitKind} ${version} · match` : `${unitKind} ${version}`) : asset.id;
    const sprite = textSprite(caption);
    sprite.position.y = pedestalH + 1.15;
    anchor.add(sprite);
    this.group.add(anchor);
    const mixer = asset.clips.length ? new THREE.AnimationMixer(model) : null;
    this.exhibits.push({ id: asset.id, version, asset, anchor, mixer });
  }

  private buildControls(): void {
    const column = (ids: { id: string; label: string }[], x: number, y0: number, step = 0.072) => {
      ids.forEach((item, index) => this.addButton(item.id, item.label, x, y0 - index * step, -1.08));
    };
    column(
      [
        { id: 'unit:courier', label: 'Courier' },
        { id: 'unit:dart', label: 'Dart' },
        { id: 'unit:rampart', label: 'Rampart' },
        { id: 'unit:foundry', label: 'Foundry' },
        { id: 'unit:armory', label: 'Armory' },
        { id: 'unit:waystation', label: 'Waystation' },
      ],
      -1.36,
      1.56,
      0.072,
    );
    const maxVersions = Math.max(
      COURIER_VERSIONS.length,
      DART_VERSIONS.length,
      RAMPART_VERSIONS.length,
      FOUNDRY_VERSIONS.length,
      ARMORY_VERSIONS.length,
      WAYSTATION_VERSIONS.length,
    );
    column(
      Array.from({ length: maxVersions }, (_, i) => {
        const version = `v${i + 1}`;
        return {
          id: `version:${version}`,
          label: version === APPROVED_UNIT_VERSION.courier ? `${version} match` : version,
        };
      }),
      -1.12,
      1.56,
      0.068,
    );
    column(
      ['idle', 'walk', 'run', 'gather', 'build', 'work', 'death', 'attack'].map((clip) => ({ id: `clip:${clip}`, label: clip })),
      -0.88,
      1.48,
    );
    column(
      [
        { id: 'team', label: 'Team' },
        { id: 'lod', label: 'LOD' },
        { id: 'approve', label: 'Approve' },
        { id: 'reject', label: 'Reject' },
        { id: 'export', label: 'Export' },
        { id: 'menu', label: 'Menu' },
      ],
      -0.64,
      1.48,
    );
    REVIEW_TAGS.forEach((tag, index) => {
      const col = index % 4;
      const row = Math.floor(index / 4);
      this.addButton(`tag:${tag}`, tag, -0.2 + col * 0.34, 0.72 - row * 0.08, -1.08, 0.32, 0.06);
    });
    this.statsMesh = this.panelMesh(0.46, 0.55);
    this.statsMesh.position.set(1.15, 1.25, -1.08);
    this.group.add(this.statsMesh);
    this.noteMesh = this.panelMesh(0.7, 0.42);
    this.noteMesh.position.set(0.55, 0.95, -1.08);
    this.noteMesh.userData.poke = 'letters';
    this.group.add(this.noteMesh);
    this.syncVersionButtons();
    this.paintPanels();
  }

  private addButton(id: string, label: string, x: number, y: number, z: number, w = 0.2, h = 0.06): void {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#241c14';
      ctx.fillRect(0, 0, 256, 96);
      ctx.strokeStyle = '#e39b3a';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, 248, 88);
      ctx.fillStyle = '#f4efe4';
      ctx.font = '32px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 128, 48);
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, 0.02),
      new THREE.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0.12, emissive: '#000000', emissiveIntensity: 0.2 }),
    );
    mesh.position.set(x, y, z);
    mesh.userData.poke = id;
    mesh.name = `poke-${id}`;
    this.group.add(mesh);
    this.buttons.push({ id, mesh });
  }

  private panelMesh(w: number, h: number): THREE.Mesh {
    const map = new THREE.CanvasTexture(document.createElement('canvas'));
    map.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map, transparent: false }),
    );
    return mesh;
  }

  private makeModel(asset: GameAsset): THREE.Object3D {
    if (asset.skinnedTemplate) {
      const root = cloneSkinned(asset.skinnedTemplate);
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map((mat) => mat.clone()) : mesh.material.clone();
        mesh.frustumCulled = false;
      });
      return root;
    }
    if (asset.geometry) {
      const mesh = new THREE.Mesh(
        asset.geometry,
        new THREE.MeshStandardMaterial({
          name: 'team_color',
          color: TEAM.lumen.clone(),
          emissive: TEAM.lumen.clone(),
          emissiveIntensity: 0.2,
          roughness: 0.45,
          metalness: 0.4,
        }),
      );
      mesh.name = asset.id;
      const group = new THREE.Group();
      group.add(mesh);
      return group;
    }
    return asset.structure(TEAM.lumen);
  }

  private mountInspect(id: string): void {
    const asset = this.assets.get(id);
    if (!asset) return;
    this.selectedId = id;
    const pose = {
      position: this.inspect.position.clone(),
      quaternion: this.inspect.quaternion.clone(),
      scale: this.inspect.scale.x,
    };
    while (this.inspect.children.length) {
      const child = this.inspect.children[0];
      this.inspect.remove(child);
      disposeMaterials(child);
    }
    const model = this.makeModel(asset);
    model.name = 'inspect-model';
    model.userData.poke = 'inspect';
    const fp = asset.sidecar.footprint[0];
    const autoScale = fp >= 3 ? 0.36 : fp >= 2 ? 0.54 : 1;
    if (autoScale !== 1) model.scale.setScalar(autoScale);
    this.inspect.add(model);
    this.inspect.position.copy(pose.position);
    this.inspect.quaternion.copy(pose.quaternion);
    this.inspect.scale.setScalar(pose.scale || 1);
    this.inspectMixer = asset.clips.length ? new THREE.AnimationMixer(model) : null;
    this.syncVersionButtons();
    this.playClip(this.clip);
    this.applyLook();
    this.paintPanels();
  }

  private syncVersionButtons(): void {
    const base = baseOf(this.selectedId);
    const versions =
      base in UNIT_RIGS
        ? UNIT_RIGS[base as RiggedUnitKind].versions
        : base in STRUCTURE_RIGS
          ? STRUCTURE_RIGS[base as StructureAssetKind].versions
          : [];
    for (const button of this.buttons) {
      if (!button.id.startsWith('version:')) continue;
      const version = button.id.slice('version:'.length);
      button.mesh.visible = versions.includes(version);
    }
  }

  private playClip(name: string): void {
    this.clip = name;
    const play = (mixer: THREE.AnimationMixer | null, clips: THREE.AnimationClip[]) => {
      if (!mixer) return;
      mixer.stopAllAction();
      const clip = THREE.AnimationClip.findByName(clips, name);
      if (!clip) return;
      const action = mixer.clipAction(clip);
      action.clampWhenFinished = name === 'death';
      action.setLoop(name === 'death' ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      action.play();
    };
    for (const exhibit of this.exhibits) play(exhibit.mixer, exhibit.asset.clips);
    const selected = this.assets.get(this.selectedId);
    play(this.inspectMixer, selected?.clips ?? []);
  }

  private applyLook(): void {
    const tint = TEAM[this.team];
    const visit = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        if (obj.name.endsWith('_lod0')) obj.visible = this.lod === 0;
        if (obj.name.endsWith('_lod1')) obj.visible = this.lod === 1;
      });
      paintTeam(root, tint, false);
    };
    for (const exhibit of this.exhibits) visit(exhibit.anchor);
    visit(this.inspect);
  }

  private act(id: string, uv?: THREE.Vector2): void {
    this.lastPoke = id;
    if (id.startsWith('unit:')) {
      const kind = id.slice('unit:'.length);
      if (kind in UNIT_RIGS) this.mountInspect(`${kind}@${APPROVED_UNIT_VERSION[kind as RiggedUnitKind]}`);
      else if (kind in STRUCTURE_RIGS) this.mountInspect(`${kind}@${APPROVED_STRUCTURE_VERSION[kind as StructureAssetKind]}`);
      return;
    }
    if (id.startsWith('version:')) {
      const base = baseOf(this.selectedId);
      const kind = base in UNIT_RIGS || base in STRUCTURE_RIGS ? base : 'courier';
      this.mountInspect(`${kind}@${id.slice('version:'.length)}`);
      return;
    }
    if (id.startsWith('select:')) {
      this.mountInspect(id.slice('select:'.length));
      return;
    }
    if (id.startsWith('clip:')) {
      this.playClip(id.slice('clip:'.length));
      this.paintPanels();
      return;
    }
    if (id.startsWith('tag:')) {
      const tag = id.slice('tag:'.length);
      if (this.draftTags.has(tag)) this.draftTags.delete(tag);
      else this.draftTags.add(tag);
      this.paintPanels();
      return;
    }
    if (id === 'team') {
      this.team = this.team === 'lumen' ? 'umbra' : 'lumen';
      this.applyLook();
      this.paintPanels();
      return;
    }
    if (id === 'lod') {
      this.lod = this.lod === 0 ? 1 : 0;
      this.applyLook();
      this.paintPanels();
      return;
    }
    if (id === 'approve' || id === 'reject') {
      const asset = this.assets.get(this.selectedId);
      const version = versionOf(this.selectedId) ?? asset?.source ?? 'procedural';
      const baseId = baseOf(this.selectedId);
      this.reviews = [
        ...this.reviews,
        {
          assetId: baseId,
          version,
          verdict: id,
          tags: [...this.draftTags],
          note: this.draftNote,
          at: new Date().toISOString(),
        },
      ];
      saveReviews(this.reviews);
      this.paintPanels();
      return;
    }
    if (id === 'export') {
      void this.exportReviews();
      return;
    }
    if (id === 'menu') {
      this.onMenu();
      return;
    }
    if (id === 'letters' && uv) this.typeLetter(uv);
  }

  private typeLetter(uv: THREE.Vector2): void {
    const cols = 7;
    const x = uv.x * cols;
    const y = (1 - uv.y) * 320;
    if (y < 108) return;
    const col = Math.min(cols - 1, Math.max(0, Math.floor(x)));
    const row = Math.floor((y - 108) / 48);
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ ⌫';
    const ch = chars[row * cols + col];
    if (!ch) return;
    if (ch === '⌫') this.draftNote = this.draftNote.slice(0, -1);
    else if (this.draftNote.length < 48) this.draftNote += ch === ' ' ? ' ' : ch;
    this.lastPoke = `letter:${ch}`;
    this.paintPanels();
  }

  private async exportReviews(): Promise<void> {
    const json = serializeReviews(this.reviews);
    this.exportCode = shortCode(json);
    const copied = await copyReviews(this.reviews);
    if (!copied) downloadReviews(this.reviews);
    else if (typeof navigator !== 'undefined' && !navigator.userAgent.includes('Quest')) downloadReviews(this.reviews);
    this.paintPanels();
  }

  private paintPanels(): void {
    this.paintStats();
    this.paintNote();
  }

  private paintStats(): void {
    const mesh = this.statsMesh;
    if (!mesh) return;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 640;
    const ctx = canvas.getContext('2d');
    const stats = readStats(this.assets.get(this.selectedId));
    if (ctx) {
      ctx.fillStyle = '#16140f';
      ctx.fillRect(0, 0, 512, 640);
      ctx.fillStyle = '#e39b3a';
      ctx.font = '36px sans-serif';
      ctx.fillText(this.selectedId, 24, 48);
      ctx.fillStyle = '#f4efe4';
      ctx.font = '28px sans-serif';
      const lines = stats
        ? [
            `triangles  ${stats.triangles.lod0} / ${stats.triangles.lod1}`,
            `draw calls ${stats.drawCalls.lod0} / ${stats.drawCalls.lod1}`,
            `bones ${stats.bones}   influences ${stats.influencesPerVertex}`,
            `textures ${stats.textures.map((tex) => tex.width).join(', ') || 'none'}`,
            `radius ${stats.boundingRadius}`,
            `footprint ${stats.footprint[0]} x ${stats.footprint[1]}`,
            `team ${this.team}   lod ${this.lod}`,
            `clip ${this.clip}`,
          ]
        : ['no stats'];
      lines.forEach((line, index) => ctx.fillText(line, 24, 110 + index * 42));
    }
    this.swapMap(mesh, canvas);
  }

  private paintNote(): void {
    const mesh = this.noteMesh;
    if (!mesh) return;
    const canvas = document.createElement('canvas');
    canvas.width = 700;
    canvas.height = 320;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#16140f';
      ctx.fillRect(0, 0, 700, 320);
      ctx.fillStyle = '#f4efe4';
      ctx.font = '28px sans-serif';
      ctx.fillText(this.draftNote || 'note', 16, 36);
      ctx.fillStyle = '#7ecfc4';
      ctx.font = '22px sans-serif';
      const code = this.exportCode ? `export ${this.exportCode}` : 'export reviews';
      ctx.fillText(code, 16, 78);
      ctx.font = '26px sans-serif';
      ctx.fillStyle = '#f4efe4';
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ ⌫';
      for (let i = 0; i < chars.length; i++) {
        const col = i % 7;
        const row = Math.floor(i / 7);
        ctx.fillText(chars[i] === ' ' ? '␣' : chars[i], 28 + col * 96, 150 + row * 48);
      }
    }
    this.swapMap(mesh, canvas);
  }

  private swapMap(mesh: THREE.Mesh, canvas: HTMLCanvasElement): void {
    const mat = mesh.material as THREE.MeshBasicMaterial;
    const prev = mat.map;
    const next = new THREE.CanvasTexture(canvas);
    next.colorSpace = THREE.SRGBColorSpace;
    mat.map = next;
    mat.needsUpdate = true;
    prev?.dispose();
  }

  private refreshButtonGlow(): void {
    const base = baseOf(this.selectedId);
    for (const button of this.buttons) {
      const mat = button.mesh.material as THREE.MeshStandardMaterial;
      const on =
        button.id === `unit:${base}` ||
        button.id === `version:${versionOf(this.selectedId)}` ||
        button.id === `clip:${this.clip}` ||
        (button.id.startsWith('tag:') && this.draftTags.has(button.id.slice(4))) ||
        (button.id === 'team' && this.team === 'umbra') ||
        (button.id === 'lod' && this.lod === 1);
      mat.emissive.set(on ? '#e39b3a' : '#000000');
      mat.emissiveIntensity = on ? 0.55 : 0.15;
    }
  }

  private vrHands(xr: XrRig): void {
    const holding: number[] = [];
    xr.pointers.forEach((pointer, index) => {
      const grab = pointer.grip || (pointer.hand && pointer.pressed);
      if (pointer.down) {
        const hit = this.cast(pointer.ray);
        if (hit && hit.id !== 'inspect') this.act(hit.id, hit.uv);
      }
      if (grab && (this.nearInspect(pointer.ray.origin) || this.cast(pointer.ray)?.id === 'inspect')) {
        holding.push(index);
        if (!this.gripHeld[index]) this.gripLast[index].copy(pointer.ray.origin);
        this.gripHeld[index] = true;
      } else if (!grab) this.gripHeld[index] = false;
    });
    if (holding.length === 1) {
      const index = holding[0];
      const curr = xr.pointers[index].ray.origin;
      const delta = curr.clone().sub(this.gripLast[index]);
      this.inspect.position.add(delta);
      this.inspect.rotation.y += delta.x * 2.4;
      this.inspect.rotation.x = THREE.MathUtils.clamp(this.inspect.rotation.x - delta.y * 1.4, -1.1, 1.1);
      this.gripLast[index].copy(curr);
      this.grabbed = true;
    } else if (holding.length === 2) {
      const a = xr.pointers[holding[0]].ray.origin;
      const b = xr.pointers[holding[1]].ray.origin;
      const prevA = this.gripLast[holding[0]];
      const prevB = this.gripLast[holding[1]];
      const dist = a.distanceTo(b);
      const prev = prevA.distanceTo(prevB);
      if (prev > 0.05) {
        const next = THREE.MathUtils.clamp(this.inspect.scale.x * (dist / prev), 0.05, 3);
        this.inspect.scale.setScalar(next);
      }
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const prevMid = prevA.clone().add(prevB).multiplyScalar(0.5);
      this.inspect.position.add(mid.sub(prevMid));
      this.gripLast[holding[0]].copy(a);
      this.gripLast[holding[1]].copy(b);
      this.grabbed = true;
    }
  }

  private nearInspect(point: THREE.Vector3): boolean {
    return point.distanceTo(this.inspect.position) < 0.55;
  }

  private cast(ray: THREE.Ray): { id: string; uv?: THREE.Vector2 } | null {
    this.raycaster.ray.copy(ray);
    this.raycaster.camera = this.camera;
    const roots: THREE.Object3D[] = [...this.buttons.map((button) => button.mesh), this.inspect];
    if (this.noteMesh) roots.push(this.noteMesh);
    for (const exhibit of this.exhibits) roots.push(exhibit.anchor);
    const hits = this.raycaster.intersectObjects(roots, true);
    for (const hit of hits) {
      if (!hit.object.visible) continue;
      let obj: THREE.Object3D | null = hit.object;
      while (obj) {
        if (typeof obj.userData.poke === 'string') return { id: obj.userData.poke, uv: hit.uv };
        obj = obj.parent;
      }
    }
    return null;
  }

  private onPointerDown(ev: PointerEvent): void {
    if (!this.visible) return;
    this.dragging = true;
    this.dragMoved = false;
    this.dragButton = ev.button;
    this.lastX = ev.clientX;
    this.lastY = ev.clientY;
    this.downX = ev.clientX;
    this.downY = ev.clientY;
    this.track(ev);
    this.dragInspect = this.cast(this.cameraRay())?.id === 'inspect';
  }

  private onPointerMove(ev: PointerEvent): void {
    if (!this.visible || !this.dragging) return;
    const dx = ev.clientX - this.lastX;
    const dy = ev.clientY - this.lastY;
    this.lastX = ev.clientX;
    this.lastY = ev.clientY;
    if (Math.hypot(ev.clientX - this.downX, ev.clientY - this.downY) > 6) this.dragMoved = true;
    if (this.dragButton !== 0) return;
    if (this.dragInspect) {
      this.inspect.rotation.y += dx * 0.01;
      this.inspect.rotation.x = THREE.MathUtils.clamp(this.inspect.rotation.x + dy * 0.006, -1.1, 1.1);
      return;
    }
    this.orbitYaw -= dx * 0.005;
    this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.004, 0.05, 1.15);
  }

  private onPointerUp(ev: PointerEvent): void {
    if (!this.visible || !this.dragging) return;
    this.dragging = false;
    const inspectDrag = this.dragInspect;
    this.dragInspect = false;
    if (ev.button === 0 && !this.dragMoved && !inspectDrag) {
      this.track(ev);
      const hit = this.cast(this.cameraRay());
      if (hit && hit.id !== 'inspect') this.act(hit.id, hit.uv);
    }
  }

  private onWheel(ev: WheelEvent): void {
    if (!this.visible) return;
    ev.preventDefault();
    const next = THREE.MathUtils.clamp(this.inspect.scale.x * Math.exp(ev.deltaY * 0.001), 0.05, 3);
    this.inspect.scale.setScalar(next);
  }

  private frameCamera(): void {
    const target = new THREE.Vector3(0, 1.05, -1.3);
    const cos = Math.cos(this.orbitPitch);
    this.camera.position.set(
      target.x + Math.sin(this.orbitYaw) * cos * this.orbitDist,
      target.y + Math.sin(this.orbitPitch) * this.orbitDist,
      target.z + Math.cos(this.orbitYaw) * cos * this.orbitDist,
    );
    this.camera.lookAt(target);
  }

  private cameraRay(): THREE.Ray {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    return this.raycaster.ray;
  }

  private track(ev: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  }
}

function versionOf(id: string): string | null {
  const at = id.indexOf('@');
  return at >= 0 ? id.slice(at + 1) : null;
}

function baseOf(id: string): string {
  const at = id.indexOf('@');
  return at >= 0 ? id.slice(0, at) : id;
}

function disposeMaterials(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) mat.dispose();
  });
}

function readStats(asset: GameAsset | undefined): AssetStats | null {
  if (!asset) return null;
  const cached = asset.skinnedTemplate?.userData.stats as AssetStats | undefined;
  if (cached) return cached;
  if (asset.geometry) {
    const tris = asset.geometry.index
      ? asset.geometry.index.count / 3
      : asset.geometry.getAttribute('position').count / 3;
    return {
      triangles: { lod0: tris, lod1: tris },
      drawCalls: { lod0: 1, lod1: 1 },
      bones: 0,
      influencesPerVertex: 1,
      textures: [],
      boundingRadius: asset.sidecar.boundingRadius,
      footprint: asset.sidecar.footprint,
      animations: asset.sidecar.animations,
    };
  }
  const built = asset.structure(TEAM.lumen);
  let tris = 0;
  let draws = 0;
  built.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    tris += mesh.geometry.index ? mesh.geometry.index.count / 3 : mesh.geometry.getAttribute('position').count / 3;
    draws += 1;
    mesh.geometry.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) mat.dispose();
  });
  return {
    triangles: { lod0: tris, lod1: tris },
    drawCalls: { lod0: draws, lod1: draws },
    bones: 0,
    influencesPerVertex: 1,
    textures: [],
    boundingRadius: asset.sidecar.boundingRadius,
    footprint: asset.sidecar.footprint,
    animations: asset.sidecar.animations,
  };
}

function textSprite(label: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(16, 14, 10, 0.8)';
    ctx.fillRect(0, 0, 512, 96);
    ctx.fillStyle = '#f4efe4';
    ctx.font = '42px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 256, 48);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: true }));
  sprite.scale.set(0.7, 0.14, 1);
  sprite.raycast = () => {};
  return sprite;
}
