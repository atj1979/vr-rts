import * as THREE from 'three';
import { FACTIONS } from '../sim/defs.ts';
import { paintTeam } from '../render/materials.ts';
import { loadShowcase } from '../assets/catalog.ts';
import type { BuiltModel } from '../assets/courier/build.ts';
import { poseModel } from '../assets/rigkit.ts';

export interface ShotSpec {
  file: string;
  label: string;
  row: string;
  angle: string;
  team: 'lumen' | 'umbra';
  lighting: 'studio' | 'ingame';
  clip: string;
  time: number;
  lod: 0 | 1;
}

interface StudioApi {
  ready: boolean;
  stats: BuiltModel['stats'] & { id: string; version: string };
  plan: () => { id: string; version: string; shots: ShotSpec[] };
  capture: (shot: ShotSpec) => string;
  contactSheet: () => Promise<string>;
  turntable: () => string[];
}

declare global {
  interface Window {
    __studio?: StudioApi;
  }
}

const SIZE = 640;
const ANGLES: { id: string; position: [number, number, number]; target: [number, number, number]; gameplay?: boolean }[] = [
  { id: 'front', position: [0, 0.62, 2.3], target: [0, 0.5, 0] },
  { id: 'back', position: [0, 0.62, -2.3], target: [0, 0.5, 0] },
  { id: 'left', position: [-2.3, 0.62, 0], target: [0, 0.5, 0] },
  { id: 'right', position: [2.3, 0.62, 0], target: [0, 0.5, 0] },
  { id: 'three-quarter-front', position: [1.5, 1.5, 1.65], target: [0, 0.46, 0] },
  { id: 'three-quarter-rear', position: [-1.5, 1.12, -1.6], target: [0, 0.42, 0] },
  { id: 'top', position: [0.001, 3.15, 0.02], target: [0, 0, 0] },
  { id: 'gameplay', position: [0.2, 0.58, 0.92], target: [0, 0.04, 0], gameplay: true },
];

const TEAM = {
  lumen: new THREE.Color(FACTIONS[0].color),
  umbra: new THREE.Color(FACTIONS[1].color),
};

async function main(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const id = params.get('id') || 'courier';
  const version = params.get('version') || undefined;
  const model = await loadShowcase(id, version);
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: false });
  renderer.setSize(SIZE, SIZE, false);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#cfc8bc');
  const studio = new THREE.Group();
  studio.name = 'studio-lights';
  studio.add(new THREE.HemisphereLight('#f4f1ea', '#b7b1a6', 0.55));
  const key = new THREE.DirectionalLight('#fff6ee', 2.35);
  key.position.set(2.4, 4.2, 2.2);
  const fill = new THREE.DirectionalLight('#d5e2ff', 0.7);
  fill.position.set(-3.2, 2.2, 1.4);
  const rim = new THREE.DirectionalLight('#ffffff', 1.45);
  rim.position.set(-1.2, 2.4, -3.2);
  studio.add(key, fill, rim);
  const ingame = new THREE.Group();
  ingame.name = 'ingame-lights';
  ingame.add(new THREE.HemisphereLight('#d7e6ff', '#6d5a44', 1.15));
  const sun = new THREE.DirectionalLight('#fff3df', 1.45);
  sun.position.set(6, 10, 3);
  ingame.add(sun);
  scene.add(studio, ingame);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(1.6, 48),
    new THREE.MeshStandardMaterial({ color: '#b7b1a6', roughness: 0.92, metalness: 0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.001;
  scene.add(ground);
  const grid = new THREE.GridHelper(4, 4, 0x8a847a, 0xaaa49a);
  grid.position.y = 0;
  scene.add(grid);
  const table = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 40),
    new THREE.MeshStandardMaterial({ color: '#2a2723', roughness: 0.8, metalness: 0.08 }),
  );
  table.rotation.x = -Math.PI / 2;
  table.position.y = 0;
  table.visible = false;
  scene.add(table);

  const holder = new THREE.Group();
  holder.name = 'holder';
  holder.add(model.root);
  scene.add(holder);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.02, 40);

  const taken: { label: string; row: string; url: string }[] = [];

  function applyShot(shot: ShotSpec): void {
    const gameplay = shot.angle === 'gameplay';
    holder.scale.setScalar(gameplay ? 0.068 : 1);
    holder.position.set(0, gameplay ? 0.02 : 0, 0);
    holder.rotation.set(0, 0, 0);
    ground.visible = !gameplay;
    grid.visible = !gameplay && shot.lighting === 'studio';
    table.visible = gameplay;
    studio.visible = shot.lighting === 'studio';
    ingame.visible = shot.lighting === 'ingame';
    scene.background = new THREE.Color(shot.lighting === 'studio' && !gameplay ? '#cfc8bc' : '#12151c');
    showLod(model, shot.lod);
    paintTeam(model.root, TEAM[shot.team], false);
    if (model.clips.length && shot.clip) poseModel(model, shot.clip, shot.time);
    const angle = ANGLES.find((item) => item.id === shot.angle) ?? ANGLES[0];
    camera.fov = gameplay ? 50 : 38;
    camera.position.set(angle.position[0], angle.position[1], angle.position[2]);
    camera.lookAt(angle.target[0], angle.target[1], angle.target[2]);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }

  const api: StudioApi = {
    ready: true,
    stats: { ...model.stats, id: model.id, version: model.version },
    plan: () => ({ id: model.id, version: model.version, shots: planShots(model) }),
    capture: (shot) => {
      applyShot(shot);
      const url = renderer.domElement.toDataURL('image/png');
      taken.push({ label: shot.label, row: shot.row, url });
      return url;
    },
    contactSheet: () => drawContact(taken),
    turntable: () => spin(model, applyShot, renderer, holder, camera),
  };
  window.__studio = api;
  applyShot(planShots(model)[0]);
}

function planShots(model: BuiltModel): ShotSpec[] {
  const shots: ShotSpec[] = [];
  for (const lighting of ['studio', 'ingame'] as const) {
    for (const team of ['lumen', 'umbra'] as const) {
      for (const angle of ANGLES) {
        shots.push({
          file: `${angle.id}_${team}_${lighting}.png`,
          label: `${angle.id} · ${team} · ${lighting}`,
          row: `${team} ${lighting}`,
          angle: angle.id,
          team,
          lighting,
          clip: model.clips.length ? 'idle' : '',
          time: 0.4,
          lod: 0,
        });
      }
    }
  }
  if (model.clips.length) {
    const anims: { clip: string; time: number; team: 'lumen' | 'umbra' }[] = [
      { clip: 'idle', time: 0.4, team: 'lumen' },
      { clip: 'walk', time: 0.2, team: 'lumen' },
      { clip: 'run', time: 0.12, team: 'lumen' },
      { clip: 'gather', time: 0.9, team: 'lumen' },
      { clip: 'gather', time: 1.85, team: 'lumen' },
      { clip: 'gather', time: 1.85, team: 'umbra' },
      { clip: 'build', time: 0.92, team: 'lumen' },
      { clip: 'work', time: 0.35, team: 'lumen' },
      { clip: 'attack', time: 0.35, team: 'lumen' },
      { clip: 'death', time: 1.2, team: 'lumen' },
    ];
    for (const anim of anims) {
      const tag = anim.clip === 'gather' ? `${anim.clip}-${anim.time.toFixed(2)}` : anim.clip;
      shots.push({
        file: `anim_${tag}_${anim.team}.png`,
        label: `${tag} · ${anim.team}`,
        row: 'animation',
        angle: 'three-quarter-front',
        team: anim.team,
        lighting: 'studio',
        clip: anim.clip,
        time: anim.time,
        lod: 0,
      });
    }
    shots.push({
      file: 'lod1_three-quarter-front_lumen_studio.png',
      label: 'lod1',
      row: 'lod',
      angle: 'three-quarter-front',
      team: 'lumen',
      lighting: 'studio',
      clip: 'idle',
      time: 0.4,
      lod: 1,
    });
  }
  return shots;
}

function showLod(model: BuiltModel, lod: 0 | 1): void {
  model.root.traverse((obj) => {
    if (obj.name.endsWith('_lod0')) obj.visible = lod === 0;
    if (obj.name.endsWith('_lod1')) obj.visible = lod === 1;
  });
}

async function drawContact(taken: { label: string; row: string; url: string }[]): Promise<string> {
  const rows = [...new Set(taken.map((shot) => shot.row))];
  const cols = Math.max(...rows.map((row) => taken.filter((shot) => shot.row === row).length), 1);
  const cell = 180;
  const caption = 22;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cell;
  canvas.height = rows.length * (cell + caption);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas.toDataURL('image/png');
  const images = await Promise.all(taken.map((shot) => loadImage(shot.url)));
  ctx.fillStyle = '#1a1814';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = '12px sans-serif';
  ctx.textAlign = 'center';
  let cursor = 0;
  for (let r = 0; r < rows.length; r++) {
    const rowShots = taken.filter((shot) => shot.row === rows[r]);
    for (let c = 0; c < rowShots.length; c++) {
      const x = c * cell;
      const y = r * (cell + caption);
      ctx.drawImage(images[cursor], x, y, cell, cell);
      ctx.fillStyle = '#f4efe4';
      ctx.fillText(rowShots[c].label, x + cell / 2, y + cell + 15);
      cursor++;
    }
  }
  return canvas.toDataURL('image/png');
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode a studio frame'));
    img.src = url;
  });
}

function spin(
  model: BuiltModel,
  applyShot: (shot: ShotSpec) => void,
  renderer: THREE.WebGLRenderer,
  holder: THREE.Group,
  camera: THREE.PerspectiveCamera,
): string[] {
  const base = planShots(model).find((shot) => shot.angle === 'three-quarter-front' && shot.team === 'lumen' && shot.lighting === 'studio' && shot.lod === 0);
  if (!base) return [];
  applyShot({ ...base, clip: model.clips.length ? 'idle' : '', time: 0.5 });
  const origin = camera.position.clone();
  const target = new THREE.Vector3(0, 0.46, 0);
  const frames: string[] = [];
  const steps = 24;
  for (let i = 0; i < steps; i++) {
    const yaw = (i / steps) * Math.PI * 2;
    camera.position.set(origin.x * Math.cos(yaw) + origin.z * Math.sin(yaw), origin.y, -origin.x * Math.sin(yaw) + origin.z * Math.cos(yaw));
    camera.lookAt(target);
    renderer.render(model.root.parent ? (holder.parent as THREE.Scene) : holder, camera);
    frames.push(renderer.domElement.toDataURL('image/png'));
  }
  return frames;
}

void main().catch((err) => {
  console.error(err);
  const pre = document.createElement('pre');
  pre.textContent = err instanceof Error ? err.stack ?? err.message : String(err);
  document.body.appendChild(pre);
});
