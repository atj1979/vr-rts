import { devices, expect, test } from '@playwright/test';
import { frames, openGame, state } from './support.ts';

/**
 * iPhone proof. The same two dock buttons, tapped.
 */
const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 15'];
test.use({
  ...iphone,
  viewport: { width: 844, height: 390 },
  screen: { width: 844, height: 390 },
  video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 844, height: 390 } },
});

const QUERY = 'match&harness=1&pauseAi=1&instantBuild=1';

test('iPhone: tap one kiln fire and the other stays closed', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as unknown as { xr?: unknown }).xr;
  });
  await openGame(page, false, QUERY);
  await page.getByTestId('dock-build.menu').tap();
  await frames(page, 2);
  await page.getByTestId('dock-build.armory').tap();
  await frames(page, 3);
  const pad = (await state(page)).pads?.find((item) => item.kind === 'armory');
  expect(pad?.screen).toBeTruthy();
  await page.touchscreen.tap(pad!.screen!.x, pad!.screen!.y);
  await frames(page, 4);
  const arm = (await state(page)).buildings.find((b) => b.owner === 0 && b.kind === 'armory');
  expect(arm?.screen).toBeTruthy();
  await page.touchscreen.tap(arm!.screen!.x, arm!.screen!.y);
  await frames(page, 4);

  await expect(page.getByTestId('dock-kiln.lance')).toContainText('locks Bulwark');
  await expect(page.getByTestId('dock-kiln.plate')).toContainText('locks Breach');
  await page.waitForTimeout(700);
  await page.getByTestId('dock-kiln.plate').tap();
  await frames(page, 4);
  expect((await state(page)).kiln).toBe('plate');
  await expect(page.getByTestId('dock-train.rampart')).toContainText('Alloy');
  await expect(page.getByTestId('dock-train.bastion')).toContainText('Siege Core');
  await expect(page.getByTestId('dock-train.dart')).toContainText('Bulwark');
  await page.waitForTimeout(500);
  await page.getByTestId('dock-train.dart').tap();
  await frames(page, 3);
  expect((await state(page)).kiln).toBe('plate');
  expect((await state(page)).buildings.find((b) => b.id === arm!.id)?.queue ?? []).not.toContain('dart');
  await page.waitForTimeout(600);
});
