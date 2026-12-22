import { expect, test } from '@playwright/test';
import { advance, enterVr, frames, openGame, playerUnits, state, tap } from './support.ts';

const QUERY = 'match&harness=1&pauseAi=1&instantBuild=1&reveal=1';

test('vr phase 2: wrist triggers for beacon, trench, lever, and arc', async ({ page }) => {
  await openGame(page, true, QUERY);
  await enterVr(page);

  await page.keyboard.press('b');
  await frames(page, 2);
  await page.keyboard.press('1');
  await frames(page, 2);
  const pad = (await state(page)).pads?.find((item) => item.kind === 'armory');
  expect(pad).toBeTruthy();

  await page.getByRole('button', { name: /beacon/i }).count();
  await page.evaluate(() => {
    const wrist = (window as unknown as { __glassreach: { getState: () => { wristButtons: { id: string }[] } } }).__glassreach.getState().wristButtons;
    if (!wrist.some((button) => button.id === 'drop.beacon')) throw new Error('wrist missing Beacon');
    if (!wrist.some((button) => button.id === 'camera.trench')) throw new Error('wrist missing Trench');
    if (!wrist.some((button) => button.id === 'order.arc')) throw new Error('wrist missing Arc');
    if (!wrist.some((button) => button.id === 'doctrine.lever')) throw new Error('wrist missing Lever');
  });

  const table = (await state(page)).table.scale[0];
  await page.keyboard.press('y');
  await frames(page, 16);
  expect((await state(page)).trench).toBe(true);
  expect((await state(page)).table.scale[0]).toBeGreaterThan(table + 0.02);
  await page.keyboard.press('y');
  await frames(page, 20);
  expect((await state(page)).trench).toBe(false);

  await tap(page, 'right', 'thumbstick');
  await frames(page, 8);

  const squad = playerUnits(await state(page));
  expect(squad.length).toBeGreaterThan(0);
});
