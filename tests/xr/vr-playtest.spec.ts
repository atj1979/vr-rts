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

test('quest vr playtest: mesa select, gather, lean, and 20s foundry drill', async ({ page }) => {
  const snapDir = path.resolve('tests/xr/artifacts/playtest');
  await mkdir(snapDir, { recursive: true });

  await openGame(page, true);
  await enterVr(page);

  let snap = await state(page);
  expect(snap.presenting).toBe(true);
  expect(snap.wristButtons.some((b) => b.id === 'table.tilt.step')).toBe(true);
  expect(snap.wristButtons.some((b) => b.id === 'menu.toggle')).toBe(true);

  // 1. Select a Courier with the right Quest controller ray and order it to gather
  const courier = playerUnits(snap).find((u) => u.kind === 'courier');
  expect(courier).toBeTruthy();
  await tapUnit(page, courier!.id, 'trigger');
  snap = await state(page);
  expect(snap.selection).toContain(courier!.id);

  await tap(page, 'right', 'a-button');
  await frames(page, 3);
  snap = await state(page);
  expect(playerUnits(snap).find((u) => u.id === courier!.id)?.order?.type).toBe('gather');

  // 2. Lean the mesa from the VR wrist panel and verify the angle updates
  const leanBefore = snap.table.lean ?? 0;
  await pokeWrist(page, 'table.tilt.step');
  await frames(page, 4);
  snap = await state(page);
  expect(snap.table.lean).not.toBe(leanBefore);
  await page.screenshot({ path: path.join(snapDir, 'vr-mesa.png') });

  // 3. Select Foundry with VR controller ray and launch a 20-second VR training drill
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
