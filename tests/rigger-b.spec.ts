import * as THREE from 'three';
import { buildRiggerB, type RiggerBPose, type RiggerBStyle } from '../src/assets/rigger_b/build.ts';
import {
  buildRiggerBClips,
  evaluateRiggerBClip,
  RIGGER_B_CLIPS,
  resetRiggerBToRest,
} from '../src/assets/rigger_b/animate.ts';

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

const styles: RiggerBStyle[] = ['illustrated', 'realistic'];
const poses: RiggerBPose[] = ['turnaround', 'idle', 'gather', 'build', 'attack'];
const tmp = new THREE.Vector3();
const box = new THREE.Box3();
const size = new THREE.Vector3();
const footLP = new THREE.Vector3();
const footRP = new THREE.Vector3();

for (const style of styles) {
  const rig = buildRiggerB({ style });
  check(rig.root instanceof THREE.Group, `${style} rigger_b root is a THREE.Group`);
  check(rig.root.name === 'rigger_b', `${style} rigger_b root has expected name`);

  const requiredJointEntries: [string, THREE.Object3D][] = [
    ['pelvis', rig.joints.pelvis],
    ['waist', rig.joints.waist],
    ['torso', rig.joints.torso],
    ['head', rig.joints.head],
    ['rack', rig.joints.rack],
    ['reactor', rig.joints.reactor],
    ['shoulderR', rig.joints.shoulderR],
    ['upperArmR', rig.joints.upperArmR],
    ['forearmR', rig.joints.forearmR],
    ['cutterR', rig.joints.cutterR],
    ['sawWheel', rig.joints.sawWheel],
    ['shoulderL', rig.joints.shoulderL],
    ['upperArmL', rig.joints.upperArmL],
    ['forearmL', rig.joints.forearmL],
    ['handL', rig.joints.handL],
    ['thumbL.base', rig.joints.thumbL.base],
    ['thumbL.tip', rig.joints.thumbL.tip],
    ['thighR', rig.joints.thighR],
    ['shinR', rig.joints.shinR],
    ['footR', rig.joints.footR],
    ['thighL', rig.joints.thighL],
    ['shinL', rig.joints.shinL],
    ['footL', rig.joints.footL],
  ];
  const allNodes = new Set<THREE.Object3D>();
  rig.root.traverse((obj) => allNodes.add(obj));

  for (const [label, node] of requiredJointEntries) {
    check(allNodes.has(node), `${style} joint ${label} is attached under rig.root`);
  }
  check(rig.joints.fingersL.length === 4, `${style} fingersL has 4 articulated fingers (got ${rig.joints.fingersL.length})`);
  for (let i = 0; i < rig.joints.fingersL.length; i++) {
    check(allNodes.has(rig.joints.fingersL[i]!.base), `${style} fingersL[${i}].base attached under rig.root`);
    check(allNodes.has(rig.joints.fingersL[i]!.tip), `${style} fingersL[${i}].tip attached under rig.root`);
  }

  for (const [label, att] of [
    ['muzzle', rig.attachments.muzzle],
    ['carry', rig.attachments.carry],
    ['selection_ring', rig.attachments.selection_ring],
  ] as const) {
    check(allNodes.has(att), `${style} attachment ${label} is attached under rig.root`);
    rig.root.updateMatrixWorld(true);
    att.getWorldPosition(tmp);
    check(isFiniteVec3(tmp), `${style} attachment ${label} has finite world position`);
  }

  for (const pose of poses) {
    rig.setPose(pose);
    rig.root.updateMatrixWorld(true);
    let nonFinite = 0;
    rig.root.traverse((obj) => {
      for (const v of obj.matrixWorld.elements) {
        if (!Number.isFinite(v)) nonFinite++;
      }
    });
    check(nonFinite === 0, `${style} pose ${pose} has all finite matrixWorld elements`);

    box.setFromObject(rig.root);
    box.getSize(size);
    check(size.y >= 1.7 && size.y <= 2.6, `${style} pose ${pose} height ${size.y.toFixed(3)} in [1.7, 2.6]`);
    check(box.min.y >= -0.20 && box.min.y <= 0.25, `${style} pose ${pose} grounded minY ${box.min.y.toFixed(3)}`);

    rig.joints.footL.getWorldPosition(footLP);
    rig.joints.footR.getWorldPosition(footRP);
    check(
      Math.abs(footLP.y - footRP.y) < 0.05,
      `${style} pose ${pose} keeps both feet level (Δy=${Math.abs(footLP.y - footRP.y).toFixed(4)})`,
    );
  }

  rig.joints.sawWheel.rotation.z = 1.2;
  rig.updatePistons();
  rig.root.updateMatrixWorld(true);
  rig.attachments.muzzle.getWorldPosition(tmp);
  check(isFiniteVec3(tmp), `${style} muzzle remains finite after saw rotation & updatePistons()`);

  // Verify all 14 animation clips evaluate cleanly (finite matrices, grounded IK, deaths settle on y=0)
  for (const meta of RIGGER_B_CLIPS) {
    let minSoleY = Infinity;
    let maxSoleY = -Infinity;
    let sawPeak = 0;
    let glowPeak = 0;
    for (let i = 0; i <= 12; i++) {
      const t = (i / 12) * meta.duration;
      const fx = evaluateRiggerBClip(rig, meta.name, t);
      sawPeak = Math.max(sawPeak, fx.sawRpm);
      glowPeak = Math.max(glowPeak, fx.muzzleGlow);
      rig.root.updateMatrixWorld(true);
      let nonFinite = 0;
      rig.root.traverse((obj) => {
        for (const v of obj.matrixWorld.elements) {
          if (!Number.isFinite(v)) nonFinite++;
        }
      });
      check(nonFinite === 0, `${style} clip ${meta.name} t=${t.toFixed(2)} finite matrices`);

      if (meta.groundSpeed > 0) {
        rig.joints.footL.getWorldPosition(footLP);
        rig.joints.footR.getWorldPosition(footRP);
        minSoleY = Math.min(minSoleY, footLP.y - 0.061, footRP.y - 0.061);
        maxSoleY = Math.max(maxSoleY, footLP.y - 0.061, footRP.y - 0.061);
      }
    }

    if (meta.groundSpeed > 0) {
      check(minSoleY >= -0.04, `${style} ${meta.name} stance foot stays above ground (minSoleY=${minSoleY.toFixed(4)})`);
      check(maxSoleY >= 0.08, `${style} ${meta.name} swing foot lifts cleanly (maxSoleY=${maxSoleY.toFixed(4)})`);
    }
    if (meta.category === 'task') {
      check(
        Math.max(sawPeak, glowPeak) > 1.0,
        `${style} task ${meta.name} drives active tool FX (saw=${sawPeak.toFixed(2)}, glow=${glowPeak.toFixed(2)})`,
      );
    }
    if (meta.category === 'death') {
      evaluateRiggerBClip(rig, meta.name, meta.duration);
      rig.root.updateMatrixWorld(true);
      box.setFromObject(rig.root);
      check(
        box.min.y >= -0.05 && box.min.y <= 0.15,
        `${style} death ${meta.name} rests on ground (minY=${box.min.y.toFixed(4)})`,
      );
      if (meta.name === 'death_explode') {
        box.getSize(size);
        check(Math.max(size.x, size.z) > 2.2, `${style} death_explode scatters wreckage (span=${Math.max(size.x, size.z).toFixed(2)})`);
      }
    }
  }

  // Switching back from death_explode to idle cleanly restores rest offsets & pistons
  resetRiggerBToRest(rig);
  evaluateRiggerBClip(rig, 'idle', 0);
  rig.root.updateMatrixWorld(true);
  const pistonsVisible = rig.root.children.filter((c) => c.name === 'piston' && c.visible).length;
  check(pistonsVisible >= 8, `${style} reset restores visible pistons (got ${pistonsVisible})`);

  // Verify baked THREE.AnimationClip[] output for AnimationMixer integration (run once on illustrated)
  if (style === 'illustrated') {
    const baked = buildRiggerBClips(rig, 12);
    check(baked.length === RIGGER_B_CLIPS.length, `baked ${baked.length} AnimationClips (expected ${RIGGER_B_CLIPS.length})`);
    for (const clip of baked) {
      check(clip.tracks.length > 0 && clip.duration > 0, `baked clip ${clip.name} has tracks (${clip.tracks.length})`);
    }
  }

  rig.dispose();
}

if (failed > 0) {
  console.error(`${failed} rigger-b check(s) failed`);
  process.exit(1);
}
console.log(`rigger-b checks passed (${styles.length} styles × ${RIGGER_B_CLIPS.length} clips, IK locomotion, 5 deaths, AnimationClip baker).`);
