import * as THREE from 'three';
import { SCENE_CATALOG, sceneMeta, scenesForBuilding, type SceneMeta } from './catalog.ts';
import { CarryScene, type DrillEvent, type HandSample, type PropView } from './carry.ts';
import { spawnProp } from './props.ts';

export interface TrainingScene {
  readonly id: string;
  readonly meta: SceneMeta;
  readonly root: THREE.Object3D;
  instruction: string;
  readonly score: number;
  update(dt: number, hands: readonly HandSample[], elapsed: number, duration: number): void;
  snapshot(): PropView[];
  demoAnchors(): { from: THREE.Vector3; to: THREE.Vector3; toAlt?: THREE.Vector3 };
  drainEvents(): DrillEvent[];
  dispose(): void;
}

export interface SceneContext {
  baked(id: string): THREE.BufferGeometry | null;
}

export function scenesFor(kind: SceneMeta['building']): SceneMeta[] {
  return scenesForBuilding(kind);
}

export function createScene(id: string, ctx: SceneContext): TrainingScene {
  const meta = sceneMeta(id);
  if (!meta) throw new Error(`Unknown training scene ${id}`);
  const make = (propId: string) => spawnProp(propId, ctx.baked(propId));
  const carry = new CarryScene(meta, make);
  dress(meta.id, carry.root, make);
  return {
    id: meta.id,
    meta,
    root: carry.root,
    get instruction() {
      return carry.instruction;
    },
    get score() {
      return carry.score;
    },
    update(dt, hands, elapsed, duration) {
      carry.update(dt, hands, elapsed, duration);
    },
    snapshot: () => carry.snapshot(),
    demoAnchors: () => carry.demoAnchors(),
    drainEvents: () => carry.drainEvents(),
    dispose: () => carry.dispose(),
  };
}

export function pickSceneId(kind: SceneMeta['building'], requested: string): string {
  const list = scenesForBuilding(kind);
  if (requested !== 'any') {
    const found = list.find((scene) => scene.id === requested);
    if (found) return found.id;
  }
  const index = Math.floor(Math.random() * list.length);
  return list[index]?.id ?? SCENE_CATALOG[0].id;
}

/** Static dressing so each hall reads as its own job. Interactive pieces are added by the carry scene. */
function dress(id: string, root: THREE.Group, make: (propId: string) => THREE.Group): void {
  const add = (propId: string, x: number, y: number, z: number, scale = 1) => {
    const prop = make(propId);
    prop.position.set(x, y, z);
    prop.scale.setScalar(scale);
    prop.traverse((obj) => {
      obj.userData.scenery = true;
    });
    root.add(prop);
  };
  if (id === 'foundry-pour') {
    add('furnace-mouth', -0.34, 1.22, -0.86, 1.6);
    add('mold-cradle', 0.24, 1.22, -0.78, 0.8);
  } else if (id === 'foundry-charge') {
    add('furnace-mouth', 0.05, 1.16, -0.9, 2.1);
    add('shard-billet', -0.48, 1.3, -0.62, 0.7);
  } else if (id === 'foundry-quench') {
    add('quench-trough', 0.1, 1.2, -0.78, 1.5);
    add('glow-blank', -0.48, 1.42, -0.66, 0.8);
  } else if (id === 'armory-lance') {
    add('lance-socket', 0.24, 1.22, -0.78, 0.85);
    add('glass-lance', -0.5, 1.34, -0.7, 0.85);
  } else if (id === 'armory-hammer') {
    add('anvil-plate', 0.22, 1.18, -0.8, 1.3);
    add('plate-hammer', -0.5, 1.28, -0.68, 0.8);
  } else if (id === 'armory-rack') {
    add('shield-peg', 0.24, 1.16, -0.86, 1.4);
    add('glass-shield', -0.5, 1.28, -0.66, 0.75);
  } else if (id === 'armory-temper') {
    add('oil-bath', 0.24, 1.2, -0.82, 1.25);
    add('temper-blade', -0.5, 1.32, -0.68, 0.85);
  } else if (id === 'waystation-crates') {
    add('courier-crate', -0.48, 1.22, -0.74, 0.9);
    add('shelf-slot', 0.24, 1.2, -0.84, 1.15);
  } else if (id === 'waystation-sort') {
    add('sort-bin', 0.22, 1.18, -0.82, 1.05);
    add('shard-crate', -0.5, 1.28, -0.7, 0.8);
  } else if (id === 'waystation-valve') {
    add('valve-stop', 0.24, 1.18, -0.84, 1.2);
    add('flux-lever', -0.46, 1.24, -0.66, 0.85);
  }
  const lamp = new THREE.PointLight(id.startsWith('waystation-valve') ? '#ff7ad9' : '#e39b3a', 1.4, 3.2, 2);
  lamp.position.set(0, 1.85, -0.4);
  root.add(lamp);
}
