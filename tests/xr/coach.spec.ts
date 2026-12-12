import { expect, test } from '@playwright/test';
import { aim, enterVr, frames, openGame, state, tap } from './support.ts';

test('desktop coach asks for a select, then a send, and remembers a skip', async ({ page }) => {
  await openGame(page);
  let snap = await state(page);
  expect(snap.coach?.active).toBe(true);
  expect(snap.coach?.text).toContain('Select a Courier');
  await expect(page.getByTestId('coach')).toBeVisible();
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: /^Couriers/ }).click();
  await frames(page, 3);
  snap = await state(page);
  expect(snap.coach?.step).toBe('command');
  expect(snap.coach?.text).toContain('Send them');
  const ground = await page.evaluate(() => (
    window as unknown as { __glassreach: { project: (x: number, y: number, z: number) => { x: number; y: number } | null } }
  ).__glassreach.project(18, 0.4, 16));
  expect(ground).toBeTruthy();
  await page.mouse.click(ground!.x, ground!.y, { button: 'right' });
  await frames(page, 3);
  snap = await state(page);
  expect(snap.coach?.active).toBe(false);
  expect(await page.evaluate(() => localStorage.getItem('glassreach.coach.v1'))).toBe('done');
  await page.reload();
  await page.waitForFunction(() => (window as unknown as { __glassreach?: { getState: () => { orders: unknown[] } } }).__glassreach?.getState().orders.length);
  expect((await state(page)).coach?.active).toBe(false);
  await page.waitForTimeout(1000);
});

test('skip tip is remembered, and a harness match stays quiet', async ({ page }) => {
  await openGame(page);
  await page.getByTestId('coach-skip').click();
  await frames(page, 2);
  expect((await state(page)).coach?.active).toBe(false);
  await page.reload();
  await page.waitForFunction(() => (window as unknown as { __glassreach?: { getState: () => { orders: unknown[] } } }).__glassreach?.getState().orders.length);
  expect((await state(page)).coach?.active).toBe(false);

  await openGame(page, true);
  expect((await state(page)).coach?.active).toBe(false);
  await page.waitForTimeout(800);
});

test('vr skip tip clears the plaque', async ({ page }) => {
  await openGame(page, true, 'match&harness=1&coach=1');
  await enterVr(page);
  let snap = await state(page);
  expect(snap.coach?.active).toBe(true);
  expect(snap.coach?.text).toContain('Select a Courier');
  const button = snap.wristButtons.find((item) => item.id === 'coach.skip');
  expect(button, 'wrist Skip tip').toBeTruthy();
  const eye = {
    x: button!.position[0] + button!.normal[0] * 0.16,
    y: button!.position[1] + button!.normal[1] * 0.16,
    z: button!.position[2] + button!.normal[2] * 0.16,
  };
  await aim(page, 'right', { x: button!.position[0], y: button!.position[1], z: button!.position[2] }, eye);
  await tap(page, 'right', 'trigger');
  await frames(page, 3);
  snap = await state(page);
  expect(snap.coach?.active).toBe(false);
  await page.waitForTimeout(3200);
});
