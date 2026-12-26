/**
 * Procedural Phase 3 tabletop visuals: floating shard under-hull & drifting sub-shards,
 * physical tether bridge anchors & energy spans, deck focus highlights, and Brood
 * subterranean tunneling dust plumes + underside bio-green chitin veins.
 * Original Three.js geometry only.
 */
import * as THREE from 'three';
import { BIOME_THEMES, MAP_H, MAP_W, type MapId } from '../sim/defs.ts';
import type { BroodTunnel, DeckFocus, TetherBridge } from '../sim/phase3.ts';
import type { Simulation } from '../sim/sim.ts';
import { attachMicroDetail } from './detail-maps.ts';

const DUST_COUNT = 24;
const VEIN_COUNT = 32;

export class Phase3Fx {
  readonly root = new THREE.Group();
  private readonly subShards: { mesh: THREE.Mesh; baseY: number; phase: number }[] = [];
  private readonly bridgeGroup = new THREE.Group();
  private readonly bridgeMeshes = new Map<
    number,
    {
      pylonA: THREE.Mesh;
      pylonB: THREE.Mesh;
      deck: THREE.Mesh;
      cableL: THREE.Mesh;
      cableR: THREE.Mesh;
      ringA: THREE.Mesh;
      ringB: THREE.Mesh;
      linked: boolean;
    }
  >();
  private readonly hull: THREE.Mesh;
  private readonly underPlate: THREE.Mesh;
  private readonly underCore: THREE.Mesh;
  private readonly coreRing: THREE.Mesh;
  private readonly previewLine: THREE.Line;
  private readonly deckRing: THREE.Mesh;
  private readonly underGlow: THREE.Mesh;
  private readonly dustMesh: THREE.InstancedMesh;
  private readonly veinMesh: THREE.InstancedMesh;
  private readonly breachRing: THREE.Mesh;
  private readonly hullMat: THREE.MeshStandardMaterial;
  private readonly coreMat: THREE.MeshBasicMaterial;
  private readonly underCoreMat: THREE.MeshBasicMaterial;
  private readonly dummy = new THREE.Object3D();
  private time = 0;
  private deckFocus: DeckFocus = 'all';
  private mapW = MAP_W;
  private mapH = MAP_H;

  constructor(mapRoot: THREE.Object3D) {
    this.root.name = 'phase3-fx';
    mapRoot.add(this.root);

    // 1. Floating Shard Under-Hull (recessed below Brood tunnel veins so veins & core ring glow clearly!)
    const hullMat = new THREE.MeshStandardMaterial({
      color: '#46586e',
      emissive: '#142c3e',
      emissiveIntensity: 0.65,
      roughness: 0.68,
      metalness: 0.22,
      flatShading: true,
    });
    attachMicroDetail(hullMat, 'rock');
    this.hullMat = hullMat;
    const hull = new THREE.Mesh(new THREE.ConeGeometry(MAP_W * 0.44, 4.4, 8), hullMat);
    hull.rotation.x = Math.PI;
    hull.position.set(MAP_W / 2, -3.55, MAP_H / 2);
    this.hull = hull;
    this.root.add(hull);

    // Subtle underside deck backing plate so crawling green veins pop against dark slate
    const underPlate = new THREE.Mesh(
      new THREE.PlaneGeometry(MAP_W * 0.96, MAP_H * 0.96),
      new THREE.MeshBasicMaterial({ color: '#1b2836', side: THREE.FrontSide }),
    );
    underPlate.rotation.x = Math.PI / 2;
    underPlate.position.set(MAP_W / 2, -0.22, MAP_H / 2);
    this.underPlate = underPlate;
    this.root.add(underPlate);

    const coreMat = new THREE.MeshBasicMaterial({
      color: '#5bf0e4',
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.coreMat = coreMat;
    const coreRing = new THREE.Mesh(new THREE.TorusGeometry(13.5, 0.34, 8, 32), coreMat);
    coreRing.rotation.x = Math.PI / 2;
    coreRing.position.set(MAP_W / 2, -1.85, MAP_H / 2);
    this.coreRing = coreRing;
    this.root.add(coreRing);

    const underCoreMat = new THREE.MeshBasicMaterial({ color: '#7ef0e4', transparent: true, opacity: 0.95 });
    this.underCoreMat = underCoreMat;
    const underCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(2.8, 0),
      underCoreMat,
    );
    underCore.position.set(MAP_W / 2, -6.2, MAP_H / 2);
    this.underCore = underCore;
    this.root.add(underCore);

    // 4 drifting sub-shard rocks suspended beneath the corners
    const subGeo = new THREE.DodecahedronGeometry(2.1, 0);
    const subCoords: [number, number, number][] = [
      [5, -3.4, 34],
      [35, -3.9, 6],
      [6, -4.2, 8],
      [34, -3.6, 33],
    ];
    subCoords.forEach(([x, y, z], i) => {
      const m = new THREE.Mesh(subGeo, hullMat);
      m.position.set(x, y, z);
      m.scale.set(1.2, 0.65, 1.0);
      this.root.add(m);
      this.subShards.push({ mesh: m, baseY: y, phase: i * 1.6 });
    });

    // 2. Tether Bridges container + live pull preview line
    this.bridgeGroup.name = 'tether-bridges';
    this.root.add(this.bridgeGroup);
    const previewGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    this.previewLine = new THREE.Line(
      previewGeo,
      new THREE.LineBasicMaterial({ color: '#7ef0e4', transparent: true, opacity: 0.95 }),
    );
    this.previewLine.visible = false;
    this.previewLine.frustumCulled = false;
    this.root.add(this.previewLine);

    // 3. Deck focus highlight rings (upper/main/under)
    this.deckRing = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 4.7, 32),
      new THREE.MeshBasicMaterial({
        color: '#ffe066',
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.deckRing.rotation.x = -Math.PI / 2;
    this.deckRing.visible = false;
    this.root.add(this.deckRing);

    this.underGlow = new THREE.Mesh(
      new THREE.RingGeometry(6.5, 13.5, 24),
      new THREE.MeshBasicMaterial({
        color: '#5be6c8',
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.underGlow.rotation.x = -Math.PI / 2;
    this.underGlow.position.set(MAP_W / 2, -0.75, MAP_H / 2);
    this.underGlow.visible = false;
    this.root.add(this.underGlow);

    // 4. Brood Tunneling VFX (topside churning dust + underside bio-green chitin vein + target breach ring)
    this.dustMesh = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.42, 0),
      new THREE.MeshBasicMaterial({ color: '#a89f7c', transparent: true, opacity: 0.78 }),
      DUST_COUNT,
    );
    this.dustMesh.count = 0;
    this.dustMesh.frustumCulled = false;
    this.root.add(this.dustMesh);

    this.veinMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.78, 8, 6),
      new THREE.MeshBasicMaterial({ color: '#45f086', transparent: true, opacity: 0.96 }),
      VEIN_COUNT,
    );
    this.veinMesh.count = 0;
    this.veinMesh.frustumCulled = false;
    this.root.add(this.veinMesh);

    this.breachRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.45, 20),
      new THREE.MeshBasicMaterial({
        color: '#45f086',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.breachRing.rotation.x = -Math.PI / 2;
    this.breachRing.visible = false;
    this.root.add(this.breachRing);

    this.root.traverse((obj) => {
      obj.raycast = () => {};
    });
  }

  applyBiome(mapId: MapId, w: number = MAP_W, h: number = MAP_H): void {
    const theme = BIOME_THEMES[mapId];
    this.hullMat.color.set(theme.underHullColor);
    this.hullMat.emissive.set(theme.skyHorizon);
    this.hullMat.emissiveIntensity = 0.45;
    this.coreMat.color.set(theme.underCoreColor);
    this.underCoreMat.color.set(theme.underCoreColor);
    if (w !== this.mapW || h !== this.mapH) {
      this.mapW = w;
      this.mapH = h;
      const sx = w / MAP_W;
      const sz = h / MAP_H;
      const hullDepth = Math.min(28, 4.4 * Math.sqrt(sx));
      this.hull.geometry.dispose();
      this.hull.geometry = new THREE.ConeGeometry(w * 0.44, hullDepth, 8);
      this.hull.position.set(w / 2, -hullDepth * 0.5 - 1.35, h / 2);
      this.underPlate.geometry.dispose();
      this.underPlate.geometry = new THREE.PlaneGeometry(w * 0.96, h * 0.96);
      this.underPlate.position.set(w / 2, -0.22, h / 2);
      this.coreRing.position.set(w / 2, -1.85, h / 2);
      this.coreRing.scale.set(sx, sz, 1);
      this.underCore.position.set(w / 2, -hullDepth - 1.8, h / 2);
      this.underGlow.position.set(w / 2, -0.75, h / 2);
      this.underGlow.scale.set(sx, sz, 1);
      const subBase: [number, number, number][] = [
        [5, -3.4, 34],
        [35, -3.9, 6],
        [6, -4.2, 8],
        [34, -3.6, 33],
      ];
      this.subShards.forEach((s, i) => {
        const [bx, by, bz] = subBase[i % subBase.length];
        s.mesh.position.set(bx * sx, by, bz * sz);
      });
    }
  }

  setCurveSmoothness(mult: number): void {
    const m = Math.max(1, Math.min(10, Math.round(mult)));
    const seg = (base: number, max = 256) => Math.min(max, Math.max(3, Math.round(base * m)));
    this.coreRing.geometry.dispose();
    this.coreRing.geometry = new THREE.TorusGeometry(13.5, 0.34, seg(8, 32), seg(32));
    this.deckRing.geometry.dispose();
    this.deckRing.geometry = new THREE.RingGeometry(4.2, 4.7, seg(32));
    this.underGlow.geometry.dispose();
    this.underGlow.geometry = new THREE.RingGeometry(6.5, 13.5, seg(24));
    this.breachRing.geometry.dispose();
    this.breachRing.geometry = new THREE.RingGeometry(0.95, 1.45, seg(20));
    if (this.bridgeMeshes.size > 0) {
      const nextRingGeo = new THREE.RingGeometry(0.55, 0.82, seg(16));
      for (const b of this.bridgeMeshes.values()) {
        b.ringA.geometry = nextRingGeo;
        b.ringB.geometry = nextRingGeo;
      }
    }
  }

  setDeckFocus(focus: DeckFocus, sim: Simulation): void {
    this.deckFocus = focus;
    this.underGlow.visible = focus === 'under';
    if (focus === 'all' || focus === 'under') {
      this.deckRing.visible = false;
      return;
    }
    if (focus === 'upper') {
      const w = sim.map.w;
      const h = sim.map.h;
      const step = Math.max(2, Math.floor(w / 20));
      let hiX = w / 2;
      let hiZ = h / 2;
      let hiY = -Infinity;
      for (let z = 4; z <= h - 4; z += step) {
        for (let x = 4; x <= w - 4; x += step) {
          const y = sim.sampleHeight(x, z);
          if (y > hiY) {
            hiY = y;
            hiX = x;
            hiZ = z;
          }
        }
      }
      this.deckRing.position.set(hiX, hiY + 0.14, hiZ);
      (this.deckRing.material as THREE.MeshBasicMaterial).color.set('#ffe066');
      this.deckRing.visible = true;
    } else {
      this.deckRing.position.set(sim.map.w / 2, sim.sampleHeight(sim.map.w / 2, sim.map.h / 2) + 0.14, sim.map.h / 2);
      (this.deckRing.material as THREE.MeshBasicMaterial).color.set('#7ef0e4');
      this.deckRing.visible = true;
    }
  }

  showTetherPreview(from: { x: number; y: number; z: number } | null, to: { x: number; y: number; z: number } | null): void {
    if (!from || !to) {
      this.previewLine.visible = false;
      return;
    }
    const pos = this.previewLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    pos.setXYZ(0, from.x, from.y + 0.9, from.z);
    pos.setXYZ(1, to.x, to.y + 0.9, to.z);
    pos.needsUpdate = true;
    this.previewLine.visible = true;
  }

  update(dt: number, sim: Simulation): void {
    this.time += dt;
    for (const sub of this.subShards) {
      sub.mesh.position.y = sub.baseY + Math.sin(this.time * 0.9 + sub.phase) * 0.35;
      sub.mesh.rotation.y += dt * 0.12;
    }
    if (this.deckRing.visible) {
      const pulse = 1 + Math.sin(this.time * 3.6) * 0.06;
      this.deckRing.scale.setScalar(pulse);
    }
    if (this.underGlow.visible) {
      (this.underGlow.material as THREE.MeshBasicMaterial).opacity = 0.22 + 0.08 * Math.sin(this.time * 2.8);
    }
    this.syncTethers(sim.tethers, sim);
    this.syncTunnels(sim.tunnels, sim);
    void this.deckFocus;
  }

  private syncTethers(tethers: readonly TetherBridge[], sim: Simulation): void {
    for (const bridge of tethers) {
      let entry = this.bridgeMeshes.get(bridge.id);
      if (!entry) {
        entry = this.createBridgeEntry(bridge, sim);
        this.bridgeMeshes.set(bridge.id, entry);
      }
      if (entry.linked !== bridge.linked) {
        entry.linked = bridge.linked;
        entry.deck.visible = bridge.linked;
        entry.cableL.visible = bridge.linked;
        entry.cableR.visible = bridge.linked;
        const color = bridge.linked ? '#7ef0e4' : '#ffb14a';
        (entry.ringA.material as THREE.MeshBasicMaterial).color.set(color);
        (entry.ringB.material as THREE.MeshBasicMaterial).color.set(color);
        (entry.pylonA.material as THREE.MeshStandardMaterial).emissive.set(color);
        (entry.pylonB.material as THREE.MeshStandardMaterial).emissive.set(color);
      }
      const pulse = bridge.linked ? 1.0 : 0.85 + 0.2 * Math.sin(this.time * 4.5 + bridge.id);
      entry.ringA.scale.setScalar(pulse);
      entry.ringB.scale.setScalar(pulse);
    }
  }

  private createBridgeEntry(bridge: TetherBridge, sim: Simulation) {
    const ya = sim.sampleHeight(bridge.ax, bridge.az);
    const yb = sim.sampleHeight(bridge.bx, bridge.bz);
    const pylonGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.35, 6);
    const makePylonMat = () =>
      new THREE.MeshStandardMaterial({
        color: '#2c3340',
        emissive: '#ffb14a',
        emissiveIntensity: 0.75,
        roughness: 0.35,
        metalness: 0.65,
      });
    const pylonA = new THREE.Mesh(pylonGeo, makePylonMat());
    pylonA.position.set(bridge.ax, ya + 0.65, bridge.az);
    const pylonB = new THREE.Mesh(pylonGeo, makePylonMat());
    pylonB.position.set(bridge.bx, yb + 0.65, bridge.bz);

    const ringGeo = new THREE.RingGeometry(0.55, 0.82, 16);
    const makeRingMat = () =>
      new THREE.MeshBasicMaterial({
        color: '#ffb14a',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
    const ringA = new THREE.Mesh(ringGeo, makeRingMat());
    ringA.rotation.x = -Math.PI / 2;
    ringA.position.set(bridge.ax, ya + 0.12, bridge.az);
    const ringB = new THREE.Mesh(ringGeo, makeRingMat());
    ringB.rotation.x = -Math.PI / 2;
    ringB.position.set(bridge.bx, yb + 0.12, bridge.bz);

    const mx = (bridge.ax + bridge.bx) * 0.5;
    const mz = (bridge.az + bridge.bz) * 0.5;
    const my = Math.max(ya, yb) + 0.18;
    const len = Math.hypot(bridge.bx - bridge.ax, bridge.bz - bridge.az);
    const angle = Math.atan2(bridge.bx - bridge.ax, bridge.bz - bridge.az);

    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.14, len),
      new THREE.MeshBasicMaterial({ color: '#58e8df', transparent: true, opacity: 0.62 }),
    );
    deck.position.set(mx, my, mz);
    deck.rotation.y = angle;
    deck.visible = bridge.linked;

    const cableGeo = new THREE.BoxGeometry(0.08, 0.08, len);
    const cableMat = new THREE.MeshBasicMaterial({ color: '#e3f9ff', transparent: true, opacity: 0.9 });
    const nx = Math.cos(angle) * 0.72;
    const nz = -Math.sin(angle) * 0.72;
    const cableL = new THREE.Mesh(cableGeo, cableMat);
    cableL.position.set(mx + nx, my + 0.82, mz + nz);
    cableL.rotation.y = angle;
    cableL.visible = bridge.linked;
    const cableR = new THREE.Mesh(cableGeo, cableMat);
    cableR.position.set(mx - nx, my + 0.82, mz - nz);
    cableR.rotation.y = angle;
    cableR.visible = bridge.linked;

    for (const obj of [pylonA, pylonB, ringA, ringB, deck, cableL, cableR]) {
      obj.raycast = () => {};
      this.bridgeGroup.add(obj);
    }
    return { pylonA, pylonB, deck, cableL, cableR, ringA, ringB, linked: bridge.linked };
  }

  private syncTunnels(tunnels: readonly BroodTunnel[], sim: Simulation): void {
    const active = tunnels.filter((t) => t.active);
    if (!active.length) {
      this.dustMesh.count = 0;
      this.veinMesh.count = 0;
      this.breachRing.visible = false;
      return;
    }
    let dustIdx = 0;
    let veinIdx = 0;
    const lead = active[0]!;
    this.breachRing.visible = true;
    this.breachRing.position.set(lead.targetX, sim.sampleHeight(lead.targetX, lead.targetZ) + 0.14, lead.targetZ);
    const bp = 0.85 + 0.3 * Math.sin(this.time * 7.2);
    this.breachRing.scale.setScalar(bp);

    for (const tunnel of active) {
      // Topside churning dust puffs trailing behind the tunneling front
      for (let i = 0; i < 10 && dustIdx < DUST_COUNT; i++) {
        const back = i * 0.55;
        const dx = tunnel.targetX - tunnel.startX;
        const dz = tunnel.targetZ - tunnel.startZ;
        const len = Math.hypot(dx, dz) || 1;
        const px = tunnel.x - (dx / len) * back;
        const pz = tunnel.z - (dz / len) * back;
        const py = sim.sampleHeight(px, pz) + 0.25 + ((this.time * 1.4 + i * 0.35) % 0.85);
        this.dummy.position.set(px + Math.sin(this.time * 5 + i) * 0.25, py, pz + Math.cos(this.time * 4 + i) * 0.25);
        const s = Math.max(0.3, 1.15 - i * 0.08);
        this.dummy.scale.setScalar(s);
        this.dummy.updateMatrix();
        this.dustMesh.setMatrixAt(dustIdx++, this.dummy.matrix);
      }
      // Glowing underside bio-green chitin vein crawling beneath the deck
      const steps = Math.max(4, Math.min(VEIN_COUNT - veinIdx, 18));
      for (let i = 0; i < steps && veinIdx < VEIN_COUNT; i++) {
        const t = (i / Math.max(1, steps - 1)) * Math.max(0.08, tunnel.progress);
        const dx = tunnel.targetX - tunnel.startX;
        const dz = tunnel.targetZ - tunnel.startZ;
        const len = Math.hypot(dx, dz) || 1;
        const curve = Math.sin(t * Math.PI) * 1.65;
        const px = tunnel.startX + dx * t + (-dz / len) * curve;
        const pz = tunnel.startZ + dz * t + (dx / len) * curve;
        this.dummy.position.set(px, -0.82 - Math.sin(t * Math.PI) * 0.42, pz);
        this.dummy.scale.set(1.35, 0.65, 1.35);
        this.dummy.updateMatrix();
        this.veinMesh.setMatrixAt(veinIdx++, this.dummy.matrix);
      }
    }
    this.dustMesh.count = dustIdx;
    this.dustMesh.instanceMatrix.needsUpdate = true;
    this.veinMesh.count = veinIdx;
    this.veinMesh.instanceMatrix.needsUpdate = true;
  }
}
