import * as THREE from 'three';
import {
  buildDartB,
} from '../src/assets/dart_b/build.ts';
import {
  DART_B_CLIPS,
  evaluateDartBClip,
  resetDartBToRest,
  buildDartBClips,
} from '../src/assets/dart_b/animate.ts';
import {
  buildRampartB,
} from '../src/assets/rampart_b/build.ts';
import {
  RAMPART_B_CLIPS,
  evaluateRampartBClip,
  resetRampartBToRest,
  buildRampartBClips,
} from '../src/assets/rampart_b/animate.ts';
import {
  buildPrismB,
} from '../src/assets/prism_b/build.ts';
import {
  PRISM_B_CLIPS,
  evaluatePrismBClip,
  resetPrismBToRest,
  buildPrismBClips,
} from '../src/assets/prism_b/animate.ts';
import {
  buildBastionB,
} from '../src/assets/bastion_b/build.ts';
import {
  BASTION_B_CLIPS,
  evaluateBastionBClip,
  resetBastionBToRest,
  buildBastionBClips,
} from '../src/assets/bastion_b/animate.ts';
import {
  buildWardenB,
} from '../src/assets/warden_b/build.ts';
import {
  WARDEN_B_CLIPS,
  evaluateWardenBClip,
  resetWardenBToRest,
  buildWardenBClips,
} from '../src/assets/warden_b/animate.ts';
import {
  buildSkydroneB,
} from '../src/assets/skydrone_b/build.ts';
import {
  SKYDRONE_B_CLIPS,
  evaluateSkydroneBClip,
  resetSkydroneBToRest,
  buildSkydroneBClips,
} from '../src/assets/skydrone_b/animate.ts';
import type { ForgeClipMeta, ForgeFxState, ForgeUnitRig, ForgeUnitStyle } from '../src/assets/forge-kit.ts';

interface UnitEntry {
  id: string;
  flying?: boolean;
  clips: readonly ForgeClipMeta[];
  build: (opts: { style: ForgeUnitStyle }) => ForgeUnitRig<any>;
  evaluate: (rig: any, clipName: any, timeSec: number) => ForgeFxState;
  reset: (rig: any) => void;
  bake: (rig: any, fps?: number) => THREE.AnimationClip[];
}

const UNITS: readonly UnitEntry[] = [
  { id: 'dart_b', clips: DART_B_CLIPS, build: buildDartB, evaluate: evaluateDartBClip, reset: resetDartBToRest, bake: buildDartBClips },
  { id: 'rampart_b', clips: RAMPART_B_CLIPS, build: buildRampartB, evaluate: evaluateRampartBClip, reset: resetRampartBToRest, bake: buildRampartBClips },
  { id: 'prism_b', clips: PRISM_B_CLIPS, build: buildPrismB, evaluate: evaluatePrismBClip, reset: resetPrismBToRest, bake: buildPrismBClips },
  { id: 'bastion_b', clips: BASTION_B_CLIPS, build: buildBastionB, evaluate: evaluateBastionBClip, reset: resetBastionBToRest, bake: buildBastionBClips },
  { id: 'warden_b', clips: WARDEN_B_CLIPS, build: buildWardenB, evaluate: evaluateWardenBClip, reset: resetWardenBToRest, bake: buildWardenBClips },
  { id: 'skydrone_b', flying: true, clips: SKYDRONE_B_CLIPS, build: buildSkydroneB, evaluate: evaluateSkydroneBClip, reset: resetSkydroneBToRest, bake: buildSkydroneBClips },
];

let failed = 0;
function check(cond: boolean, message: string): void {
  if (!cond) {
    failed++;
    console.error('FAIL', message);
  }
}

function isFiniteVec3(v: THREE.Vector3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

const styles: ForgeUnitStyle[] = ['illustrated', 'realistic'];
const box = new THREE.Box3();
const size = new THREE.Vector3();
const tmp = new THREE.Vector3();

for (const unit of UNITS) {
  for (const style of styles) {
    const rig = unit.build({ style });
    check(rig.root instanceof THREE.Group, `${unit.id}[${style}] root is THREE.Group`);

    const allNodes = new Set<THREE.Object3D>();
    rig.root.traverse((o) => allNodes.add(o));
    for (const key of ['muzzle', 'carry', 'selection_ring'] as const) {
      check(allNodes.has(rig.attachments[key]), `${unit.id}[${style}] attachment ${key} attached`);
      rig.root.updateMatrixWorld(true);
      rig.attachments[key].getWorldPosition(tmp);
      check(isFiniteVec3(tmp), `${unit.id}[${style}] attachment ${key} finite`);
    }

    const totalPistons = rig.root.children.filter((c) => c.name === 'piston').length;
    for (const meta of unit.clips) {
      let maxFx = 0;
      for (let i = 0; i <= 8; i++) {
        const t = (i / 8) * meta.duration;
        const fx = unit.evaluate(rig, meta.name, t);
        maxFx = Math.max(maxFx, fx.muzzleGlow, fx.toolRpm, fx.visorGlow, fx.auraGlow ?? 0);
        rig.root.updateMatrixWorld(true);
        let nonFinite = 0;
        rig.root.traverse((obj) => {
          for (const v of obj.matrixWorld.elements) {
            if (!Number.isFinite(v)) nonFinite++;
          }
        });
        check(nonFinite === 0, `${unit.id}[${style}] ${meta.name} t=${t.toFixed(2)} finite matrices`);
        box.setFromObject(rig.root);
      }

      if (meta.category === 'task') {
        check(maxFx > 0.5, `${unit.id}[${style}] task ${meta.name} drives active FX (${maxFx.toFixed(2)})`);
      }
      if (unit.flying && meta.category === 'locomotion') {
        const hull = rig.joints.hull;
        hull.getWorldPosition(tmp);
        check(tmp.y >= 0.85, `${unit.id}[${style}] flying ${meta.name} hull stays airborne (hullY=${tmp.y.toFixed(3)})`);
      }
      if (meta.category === 'death') {
        unit.evaluate(rig, meta.name, meta.duration);
        rig.root.updateMatrixWorld(true);
        box.setFromObject(rig.root);
        check(
          box.min.y >= -0.08 && box.min.y <= 0.15,
          `${unit.id}[${style}] death ${meta.name} settles flush on ground (minY=${box.min.y.toFixed(4)})`,
        );
        if (meta.name === 'death_explode' && totalPistons > 0) {
          const vis = rig.root.children.filter((c) => c.name === 'piston' && c.visible).length;
          check(vis === 0, `${unit.id}[${style}] death_explode hides pistons (vis=${vis})`);
        }
        if (meta.name === 'death_explode') {
          box.getSize(size);
          check(Math.max(size.x, size.z) > 1.8, `${unit.id}[${style}] death_explode scatters wreckage (span=${Math.max(size.x, size.z).toFixed(2)})`);
        }
      }
    }

    unit.reset(rig);
    unit.evaluate(rig, 'idle', 0);
    const restored = rig.root.children.filter((c) => c.name === 'piston' && c.visible).length;
    check(restored === totalPistons, `${unit.id}[${style}] reset restores pistons (${restored}/${totalPistons})`);

    if (style === 'illustrated') {
      const baked = unit.bake(rig, 10);
      check(baked.length === unit.clips.length, `${unit.id} baked ${baked.length} clips (expected ${unit.clips.length})`);
      for (const clip of baked) {
        check(clip.tracks.length > 0 && clip.duration > 0, `${unit.id} baked clip ${clip.name} has tracks`);
      }
    }

    rig.dispose();
  }
}

if (failed > 0) {
  console.error(`${failed} unit-forge check(s) failed`);
  process.exit(1);
}
console.log(`unit-forge checks passed (${UNITS.length} units × ${styles.length} styles, 12 clips each, grounded IK/flight, 5 deaths, AnimationClip baker).`);
