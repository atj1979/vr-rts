import { expect, test } from '@playwright/test';
import { aim, enterVr, frames, openGame, state, tap } from './support.ts';

const QUERY = 'match&pauseAi=1&strike=1';

test('desktop Look chip and L recenter on the contact flare', async ({ page }) => {
  await openGame(page, false, QUERY);
  let snap = await state(page);
  expect(snap.alerts?.length).toBe(1);
  expect(snap.alerts?.[0].x).toBeCloseTo(6.5, 1);
  expect(snap.toasts.some((toast) => toast.includes('pressing'))).toBe(true);
  await expect(page.getByTestId('alert-look')).toBeVisible();
  await page.waitForTimeout(3200);

  const before = snap.camera.target.slice();
  await page.getByTestId('alert-look').click();
  await frames(page, 3);
  snap = await state(page);
  expect(Math.hypot(snap.camera.target[0] - before[0], snap.camera.target[2] - before[2])).toBeGreaterThan(0.2);

  await page.keyboard.press('v');
  await frames(page, 3);
  const reset = await state(page);
  expect(Math.hypot(reset.camera.target[0] - snap.camera.target[0], reset.camera.target[2] - snap.camera.target[2])).toBeGreaterThan(0.2);
  await page.keyboard.press('l');
  await frames(page, 3);
  const looked = await state(page);
  expect(Math.hypot(looked.camera.target[0] - reset.camera.target[0], looked.camera.target[2] - reset.camera.target[2])).toBeGreaterThan(0.2);
  expect(looked.alerts?.length).toBe(1);
  await page.waitForTimeout(1200);
});

test('vr wrist Look slides the table onto the flare', async ({ page }) => {
  await openGame(page, true, `harness=1&${QUERY}`);
  await enterVr(page);
  let snap = await state(page);
  expect(snap.presenting).toBe(true);
  expect(snap.alerts?.length).toBe(1);
  await page.waitForTimeout(2800);
  const before = snap.table.position.slice();
  const button = snap.wristButtons.find((item) => item.id === 'alert.look');
  expect(button, 'wrist Look').toBeTruthy();
  const eye = {
    x: button!.position[0] + button!.normal[0] * 0.16,
    y: button!.position[1] + button!.normal[1] * 0.16,
    z: button!.position[2] + button!.normal[2] * 0.16,
  };
  await aim(page, 'right', { x: button!.position[0], y: button!.position[1], z: button!.position[2] }, eye);
  await tap(page, 'right', 'trigger');
  await frames(page, 3);
  snap = await state(page);
  expect(Math.hypot(snap.table.position[0] - before[0], snap.table.position[2] - before[2])).toBeGreaterThan(0.2);
  expect(Math.abs(snap.table.position[1] - before[1])).toBeLessThan(0.01);
  await page.waitForTimeout(1200);
});
