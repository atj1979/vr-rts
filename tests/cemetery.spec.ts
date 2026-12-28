/**
 * Verifies the lazy-loaded Fallen Units Cemetery memorial scene in pure Node.
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';

const mod = await import('../src/gallery/cemetery.ts');
const { FALLEN_UNITS, buildFallenStatue, CemeteryScene } = mod;

assert.equal(FALLEN_UNITS.length, 7, 'cemetery should honor all 7 retired original units');
const expectedIds = ['courier', 'dart', 'rampart', 'prism', 'bastion', 'warden', 'skydrone'];
for (const id of expectedIds) {
  const entry = FALLEN_UNITS.find((u) => u.id === id);
  assert.ok(entry, `missing fallen unit entry for ${id}`);
  assert.ok(entry.epitaph.length > 20, `epitaph too short for ${id}`);
  assert.ok(entry.successor.includes('Relieved by'), `missing successor note for ${id}`);

  const statue = buildFallenStatue(id as typeof entry.id);
  const box = new THREE.Box3().setFromObject(statue);
  assert.ok(!box.isEmpty(), `statue for ${id} should have non-empty geometry`);
  const sz = box.getSize(new THREE.Vector3());
  assert.ok(Number.isFinite(sz.x) && Number.isFinite(sz.y) && Number.isFinite(sz.z), `statue bounds NaN for ${id}`);
  assert.ok(sz.y >= 0.45 && sz.y <= 1.5, `statue height out of range for ${id}: ${sz.y.toFixed(2)}`);
}

// Verify headless instantiation, cycling, animation frame, and clean disposal
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 100);
const cemetery = new CemeteryScene(scene, null, cam, null);
assert.ok(scene.children.includes(cemetery.group), 'cemetery group added to scene');
cemetery.setVisible(true);
for (let i = 0; i < FALLEN_UNITS.length; i++) {
  cemetery.selectIndex(i);
  cemetery.frame(0.05, false);
}
assert.ok(Number.isFinite(cam.position.x) && Number.isFinite(cam.position.y) && Number.isFinite(cam.position.z));
cemetery.dispose();
assert.ok(!scene.children.includes(cemetery.group), 'dispose should remove cemetery group from scene');

console.log('cemetery.spec.ts passed (7 fallen monuments + lazy scene verified)');
