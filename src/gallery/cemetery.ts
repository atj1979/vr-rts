/**
 * Fallen Units Cemetery — Lazy-loaded memorial courtyard honoring the 7 retired
 * original unit models replaced by the forged B-type Realistic PBR series.
 *
 * Strictly zero imports from legacy builders (all retired silhouettes are sculpted
 * directly in weathered granite/bronze) and imported only via dynamic `import()`
 * when the player chooses to visit from the menu.
 */
import * as THREE from 'three';

export interface FallenUnitRecord {
  id: 'courier' | 'dart' | 'rampart' | 'prism' | 'bastion' | 'warden' | 'skydrone';
  name: string;
  era: string;
  role: string;
  epitaph: string;
  successor: string;
  accent: string;
}

export const FALLEN_UNITS: readonly FallenUnitRecord[] = [
  {
    id: 'courier',
    name: 'Courier v9',
    era: 'v1 – v9 · First Drop Era',
    role: 'Crucible Hauler & Builder',
    epitaph: 'Nine drafts forged on slender stilts, hauling every first shard and raising every hall.',
    successor: 'Relieved by Rigger B',
    accent: '#e39b3a',
  },
  {
    id: 'dart',
    name: 'Dart v5',
    era: 'v1 – v5 · Breach Vanguard',
    role: 'Lance Scout',
    epitaph: 'First across the canyon ridge, lighting the fog before the heavier lines arrived.',
    successor: 'Relieved by Rifle Trooper B',
    accent: '#63d2ff',
  },
  {
    id: 'rampart',
    name: 'Rampart v5',
    era: 'v1 – v5 · Bulwark Line',
    role: 'Heavy Shield Trooper',
    epitaph: 'Held the narrow causeways unmoving, taking every storm on quiet angled plate.',
    successor: 'Relieved by Bulwark B',
    accent: '#b4c97e',
  },
  {
    id: 'prism',
    name: 'Prism v5',
    era: 'v1 – v5 · Spire Marksmen',
    role: 'Refractive Lance',
    epitaph: 'Outranged every turret on the mesa with a single patient beam split into two.',
    successor: 'Relieved by Railgun B',
    accent: '#c98cff',
  },
  {
    id: 'bastion',
    name: 'Bastion v5',
    era: 'v1 – v5 · Siege Foundry',
    role: 'Quadruped Siege Walker',
    epitaph: 'Four steady legs that shook the sandstone foundations of every rival keep.',
    successor: 'Relieved by Siege Mech B',
    accent: '#ffb84d',
  },
  {
    id: 'warden',
    name: 'Warden v5',
    era: 'v1 – v5 · Quarantine Relic',
    role: 'Ancient Sentinel',
    epitaph: 'Woken from silent stone to lend twin gilded lances to whoever repaired its heart.',
    successor: 'Relieved by Aegis Warden B',
    accent: '#52f5a6',
  },
  {
    id: 'skydrone',
    name: 'Skydrone v1',
    era: 'v1 · Skyward Expansion',
    role: 'Airborne Support Relay',
    epitaph: 'First frame to rise above the cliffs, humming a steady beacon over the squad below.',
    successor: 'Relieved by Sky Relay B',
    accent: '#63f0e4',
  },
];

/** Builds a weathered-stone memorial statue echoing each fallen original unit's silhouette. */
export function buildFallenStatue(id: FallenUnitRecord['id']): THREE.Group {
  const g = new THREE.Group();
  g.name = `statue-${id}`;
  const stone = new THREE.MeshStandardMaterial({ color: '#8f939a', roughness: 0.88, metalness: 0.08 });
  const darkStone = new THREE.MeshStandardMaterial({ color: '#585c66', roughness: 0.92, metalness: 0.06 });
  const bronze = new THREE.MeshStandardMaterial({ color: '#8b6f47', roughness: 0.56, metalness: 0.55 });

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    g.add(m);
    return m;
  };

  // Shared weathered plinth cap
  add(new THREE.CylinderGeometry(0.28, 0.34, 0.12, 8), darkStone, 0, 0.06, 0);

  if (id === 'courier') {
    // Classic glass crucible stilt-walker & yoke
    add(new THREE.CylinderGeometry(0.032, 0.025, 0.42, 6), darkStone, -0.10, 0.32, 0);
    add(new THREE.CylinderGeometry(0.032, 0.025, 0.42, 6), darkStone, 0.10, 0.32, 0);
    add(new THREE.CylinderGeometry(0.16, 0.12, 0.32, 10), stone, 0, 0.60, 0);
    add(new THREE.CylinderGeometry(0.11, 0.13, 0.10, 8), bronze, 0, 0.81, 0);
    add(new THREE.BoxGeometry(0.05, 0.30, 0.05), darkStone, 0.22, 0.56, 0.08, 0.35, 0, -0.2);
    add(new THREE.OctahedronGeometry(0.09, 0), bronze, -0.22, 0.58, -0.02);
  } else if (id === 'dart') {
    // Visored scout with dorsal lance coil
    add(new THREE.BoxGeometry(0.09, 0.34, 0.10), darkStone, -0.09, 0.28, 0);
    add(new THREE.BoxGeometry(0.09, 0.34, 0.10), darkStone, 0.09, 0.28, 0);
    add(new THREE.BoxGeometry(0.26, 0.24, 0.24), stone, 0, 0.54, 0, 0.12, 0, 0);
    add(new THREE.SphereGeometry(0.10, 8, 6), stone, 0, 0.72, 0.04);
    add(new THREE.BoxGeometry(0.16, 0.05, 0.06), bronze, 0, 0.72, 0.12);
    add(new THREE.CylinderGeometry(0.022, 0.032, 0.52, 6), bronze, 0.16, 0.56, 0.24, Math.PI / 2, 0, 0);
  } else if (id === 'rampart') {
    // Broad-shouldered shield-bearer
    add(new THREE.BoxGeometry(0.14, 0.34, 0.14), darkStone, -0.14, 0.28, 0);
    add(new THREE.BoxGeometry(0.14, 0.34, 0.14), darkStone, 0.14, 0.28, 0);
    add(new THREE.BoxGeometry(0.42, 0.38, 0.24), stone, 0, 0.60, 0);
    add(new THREE.BoxGeometry(0.16, 0.14, 0.14), bronze, 0, 0.84, 0.02);
    add(new THREE.BoxGeometry(0.08, 0.62, 0.36), stone, -0.28, 0.52, 0.12, 0, -0.35, 0);
    add(new THREE.BoxGeometry(0.08, 0.62, 0.36), bronze, 0.28, 0.52, 0.12, 0, 0.35, 0);
  } else if (id === 'prism') {
    // Tripod crystalline lance marksman
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2 + 0.4;
      add(new THREE.CylinderGeometry(0.03, 0.022, 0.46, 5), darkStone, Math.cos(ang) * 0.14, 0.30, Math.sin(ang) * 0.14, Math.sin(ang) * -0.38, 0, Math.cos(ang) * 0.38);
    }
    add(new THREE.OctahedronGeometry(0.18, 0), stone, 0, 0.62, 0);
    add(new THREE.CylinderGeometry(0.025, 0.045, 0.56, 6), bronze, 0, 0.66, 0.24, Math.PI / 2, 0, 0);
    add(new THREE.TorusGeometry(0.18, 0.022, 6, 12), bronze, 0, 0.72, -0.02, Math.PI / 2.2, 0, 0);
  } else if (id === 'bastion') {
    // Quadruped mortar walker
    for (const [lx, lz] of [[-0.22, 0.16], [0.22, 0.16], [-0.22, -0.16], [0.22, -0.16]]) {
      add(new THREE.BoxGeometry(0.08, 0.34, 0.08), darkStone, lx, 0.26, lz, lz > 0 ? -0.25 : 0.25, 0, lx > 0 ? -0.25 : 0.25);
    }
    add(new THREE.CylinderGeometry(0.24, 0.28, 0.22, 8), stone, 0, 0.44, 0);
    add(new THREE.CylinderGeometry(0.08, 0.11, 0.34, 8), bronze, 0, 0.64, -0.02, 0.38, 0, 0);
  } else if (id === 'warden') {
    // Tall sentinel with floating carved halo ring
    add(new THREE.CylinderGeometry(0.07, 0.09, 0.42, 6), darkStone, -0.09, 0.32, 0);
    add(new THREE.CylinderGeometry(0.07, 0.09, 0.42, 6), darkStone, 0.09, 0.32, 0);
    add(new THREE.CylinderGeometry(0.18, 0.10, 0.38, 6), stone, 0, 0.68, 0);
    add(new THREE.OctahedronGeometry(0.09, 0), stone, 0, 0.94, 0);
    const halo = add(new THREE.TorusGeometry(0.22, 0.024, 6, 16), bronze, 0, 0.94, -0.04);
    halo.name = 'memorial-halo';
    add(new THREE.ConeGeometry(0.04, 0.34, 4), bronze, -0.24, 0.60, 0.08, Math.PI, 0, 0.12);
    add(new THREE.ConeGeometry(0.04, 0.34, 4), bronze, 0.24, 0.60, 0.08, Math.PI, 0, -0.12);
  } else {
    // Hovering twin-wing skydrone on slender memorial stem
    add(new THREE.CylinderGeometry(0.018, 0.024, 0.48, 6), darkStone, 0, 0.34, 0);
    add(new THREE.BoxGeometry(0.28, 0.12, 0.30), stone, 0, 0.62, 0);
    add(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 10), bronze, -0.28, 0.62, 0);
    add(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 10), bronze, 0.28, 0.62, 0);
    add(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 4), darkStone, 0, 0.78, -0.04);
  }
  return g;
}

interface Monument {
  record: FallenUnitRecord;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  statue: THREE.Group;
  flame: THREE.Mesh;
  lightPos: THREE.Vector3;
  baseYaw: number;
}

export class CemeteryScene {
  readonly group = new THREE.Group();
  onBack: () => void = () => {};

  private readonly monuments: Monument[] = [];
  private readonly motes: THREE.Points;
  private readonly moteBaseY: Float32Array;
  private readonly centralFlame: THREE.Mesh;
  private readonly brazierLight: THREE.PointLight;
  private readonly focusLight: THREE.PointLight;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly domOverlay: HTMLElement | null = null;
  private readonly plaqueName: HTMLElement | null = null;
  private readonly plaqueEra: HTMLElement | null = null;
  private readonly plaqueRole: HTMLElement | null = null;
  private readonly plaqueEpitaph: HTMLElement | null = null;
  private readonly plaqueSuccessor: HTMLElement | null = null;
  private readonly plaqueIndex: HTMLElement | null = null;
  private readonly prevBtnListener: (() => void) | null = null;
  private readonly nextBtnListener: (() => void) | null = null;
  private readonly backBtnListener: (() => void) | null = null;
  private readonly onPtrDown: (ev: PointerEvent) => void;
  private readonly onPtrMove: (ev: PointerEvent) => void;
  private readonly onPtrUp: (ev: PointerEvent) => void;
  private readonly onWheelEv: (ev: WheelEvent) => void;
  private readonly targetLook = new THREE.Vector3(0, 0.9, -2.5);
  private readonly curLook = new THREE.Vector3(0, 0.9, -2.5);
  private readonly targetPos = new THREE.Vector3(0, 2.8, 5.2);
  private activeIdx = 0;
  private orbitYaw = 0;
  private orbitPitch = 0.28;
  private orbitDist = 6.2;
  private dragging = false;
  private dragMoved = false;
  private lastX = 0;
  private lastY = 0;
  private downX = 0;
  private downY = 0;
  private elapsed = 0;
  private visible = false;
  private disposed = false;

  private readonly scene: THREE.Scene;
  private readonly canvas: HTMLCanvasElement | null;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly parent: HTMLElement | null;

  constructor(
    scene: THREE.Scene,
    canvas: HTMLCanvasElement | null,
    camera: THREE.PerspectiveCamera,
    parent: HTMLElement | null = null,
  ) {
    this.scene = scene;
    this.canvas = canvas;
    this.camera = camera;
    this.parent = parent;
    this.group.name = 'fallen-units-cemetery';
    this.group.visible = false;

    const stoneDark = new THREE.MeshStandardMaterial({ color: '#2b303a', roughness: 0.92, metalness: 0.08 });
    const stoneFloor = new THREE.MeshStandardMaterial({ color: '#454b54', roughness: 0.88, metalness: 0.06 });
    const mossStone = new THREE.MeshStandardMaterial({ color: '#3b4a42', roughness: 0.95, metalness: 0.02 });
    const granite = new THREE.MeshStandardMaterial({ color: '#6b717c', roughness: 0.84, metalness: 0.10 });
    const iron = new THREE.MeshStandardMaterial({ color: '#252930', roughness: 0.52, metalness: 0.78 });
    const goldMat = new THREE.MeshStandardMaterial({ color: '#d4a359', roughness: 0.36, metalness: 0.72 });

    // Twilight courtyard ambient lights scoped inside the group
    const hemi = new THREE.HemisphereLight('#9fb8db', '#2c3038', 1.15);
    this.group.add(hemi);
    const moon = new THREE.DirectionalLight('#d8e6ff', 1.25);
    moon.position.set(5, 9, 6);
    this.group.add(moon);
    const warmRim = new THREE.DirectionalLight('#ffbe7a', 0.65);
    warmRim.position.set(-5, 4, -6);
    this.group.add(warmRim);

    // Floating memorial island shard
    const shardBase = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 4.9, 1.1, 14), stoneDark);
    shardBase.position.y = -0.58;
    this.group.add(shardBase);
    const courtyard = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 6.6, 0.12, 24), stoneFloor);
    courtyard.position.y = -0.02;
    this.group.add(courtyard);
    const mossRing = new THREE.Mesh(new THREE.RingGeometry(4.8, 6.35, 24), mossStone);
    mossRing.rotation.x = -Math.PI / 2;
    mossRing.position.y = 0.045;
    this.group.add(mossRing);

    // Stepped central eternal-flame dais
    const step1 = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.65, 0.18, 12), stoneDark);
    step1.position.set(0, 0.12, -0.3);
    const step2 = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.12, 0.18, 12), granite);
    step2.position.set(0, 0.30, -0.3);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.24, 0.26, 8), iron);
    bowl.position.set(0, 0.52, -0.3);
    const flameMat = new THREE.MeshBasicMaterial({ color: '#ffca6e' });
    this.centralFlame = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 1), flameMat);
    this.centralFlame.scale.set(0.75, 1.65, 0.75);
    this.centralFlame.position.set(0, 0.88, -0.3);
    this.brazierLight = new THREE.PointLight('#ffaa48', 4.5, 14, 1.6);
    this.brazierLight.position.set(0, 1.25, -0.3);
    this.group.add(step1, step2, bowl, this.centralFlame, this.brazierLight);

    // Arched stone & iron entry gate behind camera
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.75, 0.55), granite);
      pillar.position.set(side * 1.95, 1.38, 4.45);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.16, 0.72), stoneDark);
      cap.position.set(side * 1.95, 2.82, 4.45);
      this.group.add(pillar, cap);
    }
    const arch = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.18, 8, 20, Math.PI), iron);
    arch.position.set(0, 2.75, 4.45);
    this.group.add(arch);

    // Focused accent light gliding to the selected headstone
    this.focusLight = new THREE.PointLight('#ffe0a8', 3.6, 8.5, 1.5);
    this.group.add(this.focusLight);

    // Semicircle of 7 granite monolith headstones + sculpted fallen statues
    const radius = 4.35;
    FALLEN_UNITS.forEach((record, i) => {
      const t = (i / (FALLEN_UNITS.length - 1)) * 2 - 1; // -1 .. +1
      const angle = t * (Math.PI * 0.44);
      const x = Math.sin(angle) * radius;
      const z = -Math.cos(angle) * radius - 0.15;
      const baseYaw = -angle;

      const mGroup = new THREE.Group();
      mGroup.position.set(x, 0.04, z);
      mGroup.rotation.y = baseYaw;

      const base = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.22, 0.88), stoneDark);
      base.position.y = 0.11;
      const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.48, 0.22), granite);
      tablet.position.set(0, 0.92, -0.18);
      const archGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.22, 16, 1, false, -Math.PI / 2, Math.PI);
      archGeo.rotateX(-Math.PI / 2);
      const archTop = new THREE.Mesh(archGeo, granite);
      archTop.position.set(0, 1.66, -0.18);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.28, 0.05), goldMat);
      trim.position.set(0, 1.18, -0.06);

      // Pedestal right in front of the stone holding the statue
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.46, 0.42, 8), stoneDark);
      ped.position.set(0, 0.42, 0.26);
      const statue = buildFallenStatue(record.id);
      statue.position.set(0, 0.63, 0.26);

      // Small candle lantern beside each plinth
      const lanternBody = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.16, 6), iron);
      lanternBody.position.set(0.42, 0.30, 0.36);
      const flame = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.055, 0),
        new THREE.MeshBasicMaterial({ color: record.accent }),
      );
      flame.position.set(0.42, 0.44, 0.36);

      // Invisible generous click target
      const hitMesh = new THREE.Mesh(
        new THREE.BoxGeometry(1.25, 2.0, 1.05),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hitMesh.position.set(0, 1.0, 0);
      hitMesh.userData.cemeteryIndex = i;

      mGroup.add(base, tablet, archTop, trim, ped, statue, lanternBody, flame, hitMesh);
      this.group.add(mGroup);

      const lightPos = new THREE.Vector3(x * 0.85, 1.55, z * 0.85 + 0.6);
      this.monuments.push({ record, group: mGroup, hitMesh, statue, flame, lightPos, baseYaw });
    });

    // Soft pale-gold rising memory motes
    const moteCount = 96;
    const motePos = new Float32Array(moteCount * 3);
    this.moteBaseY = new Float32Array(moteCount);
    for (let i = 0; i < moteCount; i++) {
      const a = (i * 2.39996) % (Math.PI * 2);
      const r = 0.8 + ((i * 7) % 100) / 100 * 5.2;
      motePos[i * 3] = Math.cos(a) * r;
      const by = 0.25 + ((i * 13) % 100) / 100 * 3.8;
      motePos[i * 3 + 1] = by;
      this.moteBaseY[i] = by;
      motePos[i * 3 + 2] = Math.sin(a) * r - 0.5;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    this.motes = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({ color: '#ffe3a8', size: 0.085, transparent: true, opacity: 0.68, depthWrite: false }),
    );
    this.group.add(this.motes);

    this.scene.add(this.group);

    // Optional null-safe DOM epitaph plaque & navigation bar
    if (this.parent && typeof document !== 'undefined') {
      const overlay = document.createElement('div');
      overlay.dataset.testid = 'cemetery-overlay';
      overlay.style.cssText =
        'position:fixed;inset:0;pointer-events:none;z-index:20;display:none;flex-direction:column;justify-content:space-between;padding:16px;font-family:ui-sans-serif,system-ui,sans-serif;color:#f5efe4;';
      overlay.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;pointer-events:auto;">
          <div style="background:rgba(16,20,28,0.84);border:1px solid rgba(255,226,168,0.22);border-radius:10px;padding:8px 14px;backdrop-filter:blur(8px);">
            <div style="font-size:15px;font-weight:700;letter-spacing:0.04em;color:#f7d58e;">Fallen Units Cemetery</div>
            <div style="font-size:11px;color:#b2bccb;">In honor of the original 7 Shattered Frontier silhouettes</div>
          </div>
          <button type="button" data-cem="back" style="background:rgba(16,20,28,0.88);color:#f5efe4;border:1px solid rgba(255,226,168,0.32);border-radius:8px;padding:8px 14px;font-size:12px;font-weight:600;cursor:pointer;">Back to Menu</button>
        </div>
        <div style="display:flex;justify-content:center;pointer-events:auto;">
          <div style="width:min(540px,96vw);background:rgba(16,20,28,0.88);border:1px solid rgba(255,226,168,0.28);border-radius:12px;padding:12px 16px;backdrop-filter:blur(10px);box-shadow:0 12px 32px rgba(0,0,0,0.4);">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <button type="button" data-cem="prev" style="background:rgba(255,248,236,0.08);color:#f5efe4;border:1px solid rgba(255,240,215,0.22);border-radius:6px;padding:4px 10px;font-size:14px;cursor:pointer;">‹</button>
              <div style="text-align:center;flex:1;min-width:0;">
                <div data-cem-el="name" style="font-size:16px;font-weight:700;color:#ffe2a8;"></div>
                <div data-cem-el="era" style="font-size:11px;color:#98a4b8;letter-spacing:0.04em;"></div>
              </div>
              <button type="button" data-cem="next" style="background:rgba(255,248,236,0.08);color:#f5efe4;border:1px solid rgba(255,240,215,0.22);border-radius:6px;padding:4px 10px;font-size:14px;cursor:pointer;">›</button>
            </div>
            <div data-cem-el="role" style="text-align:center;font-size:11.5px;color:#d6dce6;margin-top:4px;font-weight:600;"></div>
            <p data-cem-el="epitaph" style="text-align:center;font-size:12.5px;font-style:italic;color:#efe6d4;margin:8px 0 6px;line-height:1.4;"></p>
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#9aa8b8;border-top:1px solid rgba(255,240,215,0.12);padding-top:6px;">
              <span data-cem-el="successor" style="color:#7ef0e4;"></span>
              <span data-cem-el="index" style="font-variant-numeric:tabular-nums;"></span>
            </div>
          </div>
        </div>
      `;
      this.parent.appendChild(overlay);
      this.domOverlay = overlay;
      this.plaqueName = overlay.querySelector('[data-cem-el="name"]');
      this.plaqueEra = overlay.querySelector('[data-cem-el="era"]');
      this.plaqueRole = overlay.querySelector('[data-cem-el="role"]');
      this.plaqueEpitaph = overlay.querySelector('[data-cem-el="epitaph"]');
      this.plaqueSuccessor = overlay.querySelector('[data-cem-el="successor"]');
      this.plaqueIndex = overlay.querySelector('[data-cem-el="index"]');
      this.prevBtnListener = () => this.selectIndex(this.activeIdx - 1);
      this.nextBtnListener = () => this.selectIndex(this.activeIdx + 1);
      this.backBtnListener = () => this.onBack();
      overlay.querySelector('[data-cem="prev"]')?.addEventListener('click', this.prevBtnListener);
      overlay.querySelector('[data-cem="next"]')?.addEventListener('click', this.nextBtnListener);
      overlay.querySelector('[data-cem="back"]')?.addEventListener('click', this.backBtnListener);
    }

    this.onPtrDown = (ev: PointerEvent) => {
      if (!this.visible) return;
      this.dragging = true;
      this.dragMoved = false;
      this.downX = this.lastX = ev.clientX;
      this.downY = this.lastY = ev.clientY;
    };
    this.onPtrMove = (ev: PointerEvent) => {
      if (!this.visible || !this.dragging) return;
      const dx = ev.clientX - this.lastX;
      const dy = ev.clientY - this.lastY;
      this.lastX = ev.clientX;
      this.lastY = ev.clientY;
      if (Math.hypot(ev.clientX - this.downX, ev.clientY - this.downY) > 5) this.dragMoved = true;
      this.orbitYaw -= dx * 0.0065;
      this.orbitPitch = Math.max(0.08, Math.min(0.85, this.orbitPitch + dy * 0.005));
    };
    this.onPtrUp = (ev: PointerEvent) => {
      if (!this.visible || !this.dragging) return;
      this.dragging = false;
      if (!this.dragMoved && this.canvas) {
        const rect = this.canvas.getBoundingClientRect();
        this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
        this.raycaster.setFromCamera(this.pointer, this.camera);
        const hits = this.raycaster.intersectObjects(this.monuments.map((m) => m.hitMesh), false);
        if (hits.length > 0) {
          const idx = hits[0].object.userData.cemeteryIndex;
          if (typeof idx === 'number') this.selectIndex(idx);
        }
      }
    };
    this.onWheelEv = (ev: WheelEvent) => {
      if (!this.visible) return;
      ev.preventDefault();
      this.orbitDist = Math.max(3.6, Math.min(11.5, this.orbitDist + ev.deltaY * 0.004));
    };

    if (this.canvas) {
      this.canvas.addEventListener('pointerdown', this.onPtrDown);
      window.addEventListener('pointermove', this.onPtrMove);
      window.addEventListener('pointerup', this.onPtrUp);
      this.canvas.addEventListener('wheel', this.onWheelEv, { passive: false });
    }

    this.selectIndex(0);
  }

  selectIndex(idx: number): void {
    const n = this.monuments.length;
    this.activeIdx = ((idx % n) + n) % n;
    const m = this.monuments[this.activeIdx];
    const rec = m.record;
    if (this.plaqueName) this.plaqueName.textContent = rec.name;
    if (this.plaqueEra) this.plaqueEra.textContent = rec.era;
    if (this.plaqueRole) this.plaqueRole.textContent = rec.role;
    if (this.plaqueEpitaph) this.plaqueEpitaph.textContent = `“${rec.epitaph}”`;
    if (this.plaqueSuccessor) this.plaqueSuccessor.textContent = rec.successor;
    if (this.plaqueIndex) this.plaqueIndex.textContent = `${this.activeIdx + 1} / ${n}`;
    this.focusLight.color.set(rec.accent);
    this.focusLight.position.copy(m.lightPos);
    const wp = new THREE.Vector3();
    m.group.getWorldPosition(wp);
    this.targetLook.set(wp.x * 0.65, 1.0, wp.z * 0.65);
    this.orbitYaw = Math.atan2(wp.x, wp.z) * 0.25;
  }

  setVisible(on: boolean): void {
    this.visible = on;
    this.group.visible = on;
    if (this.domOverlay) this.domOverlay.style.display = on ? 'flex' : 'none';
    if (on) {
      this.orbitDist = 6.4;
      this.orbitPitch = 0.28;
      this.scene.background = new THREE.Color('#131824');
      this.scene.fog = new THREE.Fog('#131824', 9, 26);
    }
  }

  frame(dt: number, presenting: boolean): void {
    if (!this.visible || this.disposed) return;
    this.elapsed += Math.min(dt, 0.1);

    // Gentle eternal-flame flicker
    const flick = 0.92 + Math.sin(this.elapsed * 9.3) * 0.08 + Math.sin(this.elapsed * 17.1) * 0.04;
    this.centralFlame.scale.set(0.75 * flick, 1.65 * (0.9 + flick * 0.15), 0.75 * flick);
    this.brazierLight.intensity = 4.5 * flick;

    // Gentle rising memory motes
    const pos = this.motes.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = (this.moteBaseY[i] + this.elapsed * (0.14 + (i % 5) * 0.025)) % 4.0 + 0.2;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;

    // Subtle statue highlight pulse on the active monument
    this.monuments.forEach((m, idx) => {
      const active = idx === this.activeIdx;
      const targetScale = active ? 1.08 : 1.0;
      m.statue.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), Math.min(1, dt * 6));
      const halo = m.statue.getObjectByName('memorial-halo');
      if (halo) halo.rotation.y += dt * 0.5;
      m.flame.scale.setScalar((active ? 1.35 : 0.9) * (0.92 + 0.12 * Math.sin(this.elapsed * 7 + idx)));
    });

    if (!presenting) {
      this.curLook.lerp(this.targetLook, Math.min(1, dt * 4.5));
      this.targetPos.set(
        this.curLook.x + Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
        this.curLook.y + Math.sin(this.orbitPitch) * this.orbitDist + 0.5,
        this.curLook.z + Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
      );
      this.camera.position.lerp(this.targetPos, Math.min(1, dt * 5.0));
      this.camera.lookAt(this.curLook);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.visible = false;
    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this.onPtrDown);
      window.removeEventListener('pointermove', this.onPtrMove);
      window.removeEventListener('pointerup', this.onPtrUp);
      this.canvas.removeEventListener('wheel', this.onWheelEv);
    }
    if (this.domOverlay) {
      if (this.prevBtnListener) this.domOverlay.querySelector('[data-cem="prev"]')?.removeEventListener('click', this.prevBtnListener);
      if (this.nextBtnListener) this.domOverlay.querySelector('[data-cem="next"]')?.removeEventListener('click', this.nextBtnListener);
      if (this.backBtnListener) this.domOverlay.querySelector('[data-cem="back"]')?.removeEventListener('click', this.backBtnListener);
      this.domOverlay.remove();
    }
    this.group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
      for (const mat of mats) mat.dispose();
    });
    this.scene.remove(this.group);
  }
}
