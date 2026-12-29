import { expect, test } from '@playwright/test';
import { enterVr, frames, openGame, playerUnits, state, tapUnit } from './support.ts';

test('desktop rim flashes on the alarm and on a select', async ({ page }) => {
  await page.goto('/vr-rts/?match&pauseAi=1&strike=1');
  await expect(page.locator('#haptic-rim')).toHaveClass(/on/, { timeout: 30_000 });
  let snap = await state(page);
  expect(snap.haptics?.enabled).toBe(true);
  expect(snap.haptics?.last?.reason).toBe('alarm');
  expect(snap.haptics?.count).toBeGreaterThan(0);
  await page.waitForTimeout(900);
  const before = (await state(page)).haptics?.count ?? 0;
  const unit = playerUnits(await state(page))[0];
  expect(unit.screen).toBeTruthy();
  await page.mouse.click(unit.screen!.x, unit.screen!.y);
  await expect(page.locator('#haptic-rim')).toHaveClass(/on/, { timeout: 15_000 });
  await expect.poll(async () => (await state(page)).selection, { timeout: 10_000 }).toContain(unit.id);
  snap = await state(page);
  expect(snap.haptics?.last?.reason).toBe('select');
  expect(snap.haptics?.count).toBeGreaterThan(before);
  await page.waitForTimeout(4000);
});

test('turning pulses off in settings leaves the rim dark', async ({ page }) => {
  await page.goto('/vr-rts/');
  await page.getByTestId('menu-settings').click();
  await page.getByTestId('settings-audio').click();
  await page.getByTestId('settings-haptics').uncheck();
  await page.getByTestId('audio-done').click();
  await page.getByTestId('settings-back').click();
  await page.getByTestId('menu-quickstart').click();
  await page.waitForFunction(() => (window as unknown as { __glassreach: { getState: () => { orders: unknown[] } } }).__glassreach.getState().orders.length > 0);
  const before = await state(page);
  expect(before.haptics?.enabled).toBe(false);
  expect(before.haptics?.count).toBe(0);
  const unit = playerUnits(before)[0];
  await page.mouse.click(unit.screen!.x, unit.screen!.y);
  await frames(page, 3);
  const after = await state(page);
  expect(after.selection.length).toBeGreaterThan(0);
  expect(after.haptics?.count).toBe(0);
  await expect(page.locator('#haptic-rim')).not.toHaveClass(/on/);
  await page.waitForTimeout(4600);
});

test('vr select pulses and brightens the aim line', async ({ page }) => {
  await openGame(page, true, 'match&harness=1&pauseAi=1&strike=1');
  await enterVr(page);
  const before = await state(page);
  expect(before.haptics?.last?.reason).toBe('alarm');
  const unit = playerUnits(before)[0];
  await tapUnit(page, unit.id);
  await frames(page, 3);
  const after = await state(page);
  expect(after.selection).toContain(unit.id);
  expect(after.haptics?.last?.reason).toBe('select');
  expect(after.haptics?.count).toBeGreaterThan(before.haptics?.count ?? 0);
  await page.waitForTimeout(3600);
});
