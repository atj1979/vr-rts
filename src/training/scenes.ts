import * as THREE from 'three';
import { SCENE_CATALOG, sceneMeta, scenesForBuilding, type SceneMeta } from './catalog.ts';
import { CarryScene, type DemoAnchors, type DrillEvent, type HandSample, type PropView } from './carry.ts';
import { spawnProp } from './props.ts';

export interface TrainingScene {
  readonly id: string;
  readonly meta: SceneMeta;
  readonly root: THREE.Object3D;
  instruction: string;
  readonly score: number;
  update(dt: number, hands: readonly HandSample[], elapsed: number, duration: number): void;
  poke?(worldPoint: THREE.Vector3): void;
  snapshot(): PropView[];
  demoAnchors(): DemoAnchors;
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
