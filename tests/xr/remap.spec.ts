import { expect, test } from '@playwright/test';
import { frames, openGame, playerUnits, state } from './support.ts';

async function openRemapFromMatch(page: import('@playwright/test').Page): Promise<void> {
  await page.getByTestId('open-controls').click();
  await page.getByTestId('pause-settings').click();
  await page.getByTestId('settings-controls').click();
  await page.getByTestId('controls-remap').click();
}

async function pageToAction(page: import('@playwright/test').Page, testId: string): Promise<void> {
  for (let i = 0; i < 20; i++) {
    const rows = await page.locator('[data-testid="action-list"] > button').count();
    expect(rows).toBeLessThanOrEqual(4);
    if (await page.getByTestId(testId).isVisible().catch(() => false)) return;
    await page.getByTestId('remap-next').click();
    await frames(page, 1);
  }
  throw new Error(`Could not page to ${testId}`);
}

test('remap profiles, conflicts, reset, and import', async ({ page }) => {
  await openGame(page);
  const unit = playerUnits(await state(page))[0];
  await page.mouse.click(unit.screen!.x, unit.screen!.y);
  await frames(page, 2);
  expect((await state(page)).selection).toContain(unit.id);
  expect(playerUnits(await state(page)).find((item) => item.id === unit.id)?.order?.type).toBe('gather');

  // Navigate Pause Deck -> Settings Hub -> Controls -> Remap Keys (4 rows/page)
  await openRemapFromMatch(page);
  await pageToAction(page, 'bind-order.stop');
  await page.getByTestId('bind-order.stop').click();
  await expect(page.getByTestId('menu-message')).toContainText('Stop');
  await page.keyboard.press('n');
  await frames(page, 2);
  await expect(page.getByTestId('menu-message')).toContainText(/N/);
  for (const expected of ['controls', 'settings', 'pause']) {
    await page.keyboard.press('Escape');
    await frames(page, 2);
    expect((await state(page)).menu.screen).toBe(expected);
  }
  await page.keyboard.press('Escape');
  await frames(page, 2);
  expect((await state(page)).menu.open).toBe(false);
  await page.keyboard.press('n');
  await frames(page, 2);
  expect(playerUnits(await state(page)).find((item) => item.id === unit.id)?.order).toBeNull();

  const away = await page.evaluate(() => (window as unknown as { __glassreach: { project: (x: number, y: number, z: number) => { x: number; y: number } } }).__glassreach.project(15, 0.4, 12));
  await page.mouse.click(away.x, away.y, { button: 'right' });
  await frames(page, 2);
  expect(playerUnits(await state(page)).find((item) => item.id === unit.id)?.order?.type).toBe('move');

  // Conflict replace check inside Remap Keys
  await openRemapFromMatch(page);
  await pageToAction(page, 'bind-order.stop');
  await page.getByTestId('bind-order.stop').click();
  await page.keyboard.press('b');
  await frames(page, 2);
  await expect(page.getByTestId('menu-message')).toContainText('Build menu');
  await page.getByTestId('conflict-replace').click();
  await frames(page, 1);
  const replaced = await state(page);
  expect(replaced.bindings.battlefield.some((binding) => binding.action === 'order.stop' && binding.input.code === 'KeyB')).toBe(true);
  expect(replaced.bindings.battlefield.some((binding) => binding.action === 'build.menu' && binding.input.code === 'KeyB')).toBe(false);

  // Back to Level 3 Controls for Reset, New Profile, Switching, Export, Import
  await page.getByTestId('remap-back').click();
  await page.getByTestId('reset-profile').click();
  await frames(page, 1);
  const restored = await state(page);
  expect(restored.bindings.battlefield.some((binding) => binding.action === 'build.menu' && binding.input.code === 'KeyB')).toBe(true);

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

  // Unwind Controls -> Settings Hub -> Pause Deck -> Resume
  await page.getByTestId('controls-back').click();
  await page.getByTestId('settings-back').click();
  await page.getByTestId('menu-close').click();
  await frames(page, 1);
  expect((await state(page)).menu.open).toBe(false);
});
