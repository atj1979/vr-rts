import { expect, test } from '@playwright/test';
import { frames, openGame, playerUnits, state } from './support.ts';

test('remap profiles, conflicts, reset, and import', async ({ page }) => {
  await openGame(page);
  const unit = playerUnits(await state(page))[0];
  await page.mouse.click(unit.screen!.x, unit.screen!.y);
  await frames(page, 2);
  expect((await state(page)).selection).toContain(unit.id);
  expect(playerUnits(await state(page)).find((item) => item.id === unit.id)?.order?.type).toBe('gather');

  await page.getByTestId('open-controls').click();
  await page.getByRole('button', { name: 'Down' }).click();
  await page.getByTestId('bind-order.stop').click();
  await expect(page.getByTestId('menu-message')).toContainText('Stop');
  await page.keyboard.press('r');
  await frames(page, 2);
  await expect(page.getByTestId('menu-message')).toContainText(/R/);
  await page.getByTestId('menu-close').click();
  await frames(page, 1);
  await page.keyboard.press('r');
  await frames(page, 2);
  expect(playerUnits(await state(page)).find((item) => item.id === unit.id)?.order).toBeNull();

  const away = await page.evaluate(() => (window as unknown as { __glassreach: { project: (x: number, y: number, z: number) => { x: number; y: number } } }).__glassreach.project(15, 0.4, 12));
  await page.mouse.click(away.x, away.y, { button: 'right' });
  await frames(page, 2);
  expect(playerUnits(await state(page)).find((item) => item.id === unit.id)?.order?.type).toBe('move');

  await page.getByTestId('open-controls').click();
  await page.getByRole('button', { name: 'Down' }).click();
  await page.getByTestId('bind-order.stop').click();
  await page.keyboard.press('b');
  await frames(page, 2);
  await expect(page.getByTestId('menu-message')).toContainText('Armory');
  await page.getByTestId('conflict-replace').click();
  await frames(page, 1);
  const replaced = await state(page);
  expect(replaced.bindings.battlefield.some((binding) => binding.action === 'order.stop' && binding.input.code === 'KeyB')).toBe(true);
  expect(replaced.bindings.battlefield.some((binding) => binding.action === 'build.armory' && binding.input.code === 'KeyB')).toBe(false);
  await page.getByTestId('reset-profile').click();
  await frames(page, 1);
  const restored = await state(page);
  expect(restored.bindings.battlefield.some((binding) => binding.action === 'build.armory' && binding.input.code === 'KeyB')).toBe(true);

  await page.getByTestId('new-profile').click();
  await frames(page, 1);
  await expect(page.getByTestId('profile-name')).toHaveText(/Custom/);
  expect((await state(page)).profile.name).toMatch(/Custom/);

  for (let i = 0; i < 6; i++) {
    if ((await state(page)).profile.id === 'left-handed') break;
    await page.getByTestId('profile-next').click();
    await frames(page, 1);
  }
  expect((await state(page)).profile).toMatchObject({ id: 'left-handed', wrist: 'right' });
  for (let i = 0; i < 6; i++) {
    if ((await state(page)).profile.id === 'hand-tracking') break;
    await page.getByTestId('profile-next').click();
    await frames(page, 1);
  }
  const hands = await state(page);
  expect(hands.profile.id).toBe('hand-tracking');
  expect(hands.bindings.battlefield.some((binding) => binding.input.kind === 'controller')).toBe(false);
  expect(hands.bindings.battlefield.some((binding) => binding.action === 'pointer.use' && binding.input.kind === 'gesture')).toBe(true);

  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('export-controls').click();
  const download = await downloadPromise;
  const exported = await download.path();
  expect(exported).toBeTruthy();
  await page.getByTestId('profile-prev').click();
  await frames(page, 1);
  expect((await state(page)).profile.id).not.toBe('hand-tracking');
  await page.getByTestId('import-controls').setInputFiles(exported!);
  await frames(page, 2);
  expect((await state(page)).profile.id).toBe('hand-tracking');
  await page.getByTestId('menu-close').click();
  await frames(page, 1);
  expect((await state(page)).menu.open).toBe(false);
});
