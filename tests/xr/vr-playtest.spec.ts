import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { aim, enterVr, frames, openGame, playerUnits, state, tap, tapUnit } from './support.ts';

async function pokeWrist(page: import('@playwright/test').Page, id: string): Promise<void> {
  const snap = await state(page);
  const button = snap.wristButtons.find((item) => item.id === id);
  expect(button, `wrist button ${id}`).toBeTruthy();
  const eye = {
    x: button!.position[0] + button!.normal[0] * 0.16,
    y: button!.position[1] + button!.normal[1] * 0.16,
    z: button!.position[2] + button!.normal[2] * 0.16,
  };
  await aim(page, 'right', { x: button!.position[0], y: button!.position[1], z: button!.position[2] }, eye);
  await tap(page, 'right', 'trigger');
}

test('quest vr playtest: full unit creation flow, lean, and 20s foundry drill', async ({ page }) => {
  const snapDir = path.resolve('tests/xr/artifacts/playtest');
  await mkdir(snapDir, { recursive: true });

  await openGame(page, true, 'match=1&harness=1&trainingSeconds=20&pauseAi=1&instantBuild=1');
  await enterVr(page);

  let snap = await state(page);
  expect(snap.presenting).toBe(true);
  expect(snap.wristButtons.some((b) => b.id === 'table.tilt.step')).toBe(true);
  expect(snap.wristButtons.some((b) => b.id === 'menu.toggle')).toBe(true);

  // 0. Verify coach.skip never overlaps any contextual command slot on the VR wrist
  const skipBtn = snap.wristButtons.find((b) => b.id === 'coach.skip');
  if (skipBtn) {
    for (const slot of snap.slots ?? []) {
      const btn = snap.wristButtons.find((b) => b.id === slot.id);
      if (!btn) continue;
      const dist = Math.hypot(
        btn.position[0] - skipBtn.position[0],
        btn.position[1] - skipBtn.position[1],
        btn.position[2] - skipBtn.position[2],
      );
      expect(dist, `coach.skip should not overlap ${slot.id}`).toBeGreaterThan(0.02);
    }
  }

  // 1. Select Foundry via VR wrist and train a Courier
  await pokeWrist(page, 'select.foundry');
  await frames(page, 2);
  await pokeWrist(page, 'train.courier');
  await frames(page, 3);
  snap = await state(page);
  const foundryAfterTrain = snap.buildings.find((b) => b.owner === 0 && b.kind === 'foundry');
  expect(foundryAfterTrain?.queue).toContain('courier');
  expect(snap.toasts.some((t) => /Training Courier/i.test(t))).toBe(true);

  // 2. Clear selection by tapping empty ground, then poke Armory on overview -> enters Armory placement directly!
  const clearPad = snap.pads?.find((p) => p.kind === 'armory');
  expect(clearPad?.world).toBeTruthy();
  await aim(page, 'right', clearPad!.world!, { x: clearPad!.world!.x, y: clearPad!.world!.y + 0.45, z: clearPad!.world!.z + 0.05 });
  await tap(page, 'right', 'trigger');
  await frames(page, 3);
  await pokeWrist(page, 'select.armory');
  await frames(page, 2);
  snap = await state(page);
  expect(snap.build).toBe('armory');

  // 3. Place Armory on an open pad -> auto-selects the Armory -> light Lance fire -> train a Dart!
  const pad = snap.pads?.find((p) => p.kind === 'armory');
  expect(pad?.world).toBeTruthy();
  await aim(page, 'right', pad!.world!, { x: pad!.world!.x, y: pad!.world!.y + 0.45, z: pad!.world!.z + 0.05 });
  await tap(page, 'right', 'trigger');
  await frames(page, 4);
  snap = await state(page);
  const armory = snap.buildings.find((b) => b.owner === 0 && b.kind === 'armory' && b.finished);
  expect(armory).toBeTruthy();
  expect(snap.selection).toContain(armory!.id);

  await pokeWrist(page, 'kiln.lance');
  await frames(page, 2);
  await pokeWrist(page, 'train.dart');
  await frames(page, 3);
  snap = await state(page);
  const armoryAfterTrain = snap.buildings.find((b) => b.id === armory!.id);
  expect(armoryAfterTrain?.queue).toContain('dart');

  // 4. Select a Courier with the right Quest controller ray and order it to gather
  const courier = playerUnits(snap).find((u) => u.kind === 'courier');
  expect(courier).toBeTruthy();
  await tapUnit(page, courier!.id, 'trigger');
  snap = await state(page);
  expect(snap.selection).toContain(courier!.id);

  await tap(page, 'right', 'a-button');
  await frames(page, 3);
  snap = await state(page);
  expect(playerUnits(snap).find((u) => u.id === courier!.id)?.order?.type).toBe('gather');

  // 5. Lean the mesa from the VR wrist panel and capture in-headset mesa screenshot
  const leanBefore = snap.table.lean ?? 0;
  await pokeWrist(page, 'table.tilt.step');
  await frames(page, 4);
  snap = await state(page);
  expect(snap.table.lean).not.toBe(leanBefore);
  await page.screenshot({ path: path.join(snapDir, 'vr-mesa.png') });

  // 6. Select Foundry with VR controller ray and launch a 20-second VR training drill
  const foundry = snap.buildings.find((b) => b.owner === 0 && b.kind === 'foundry');
  expect(foundry?.world).toBeTruthy();
  const fPos = foundry!.world!;
  await aim(page, 'right', fPos, { x: fPos.x, y: fPos.y + 0.35, z: fPos.z + 0.05 });
  await tap(page, 'right', 'trigger');
  await frames(page, 2);

  await pokeWrist(page, 'train.drill');
  await frames(page, 4);
  snap = await state(page);
  expect(snap.training).toBeTruthy();
  expect(snap.training!.duration).toBeGreaterThanOrEqual(15);
  expect(snap.training!.duration).toBeLessThanOrEqual(25);
  await page.screenshot({ path: path.join(snapDir, 'vr-drill.png') });
});
