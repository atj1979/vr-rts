import { devices, expect, test } from '@playwright/test';
import { frames, openGame, state } from './support.ts';

const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 15'];
test.use({
  ...iphone,
  viewport: { width: 844, height: 390 },
  screen: { width: 844, height: 390 },
  video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 844, height: 390 } },
});

const QUERY = 'match&harness=1&pauseAi=1&instantBuild=1&reveal=1';

test('iPhone phase 4: Bulwark Aegis Dome power and clean touch layout', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as unknown as { xr?: unknown }).xr;
  });
  await openGame(page, true, QUERY);

  // Place Armory & lock Bulwark (slot 2) to unlock Aegis Dome
  await page.getByTestId('dock-build.menu').tap();
  await frames(page, 2);
  await page.getByTestId('dock-build.armory').tap();
  await frames(page, 2);
  const pad = (await state(page)).pads?.find((item) => item.kind === 'armory');
  expect(pad?.screen).toBeTruthy();
  await page.touchscreen.tap(pad!.screen!.x, pad!.screen!.y);
  await frames(page, 4);
  await page.getByTestId('dock-kiln.plate').tap();
  await frames(page, 3);
  expect((await state(page)).kiln).toBe('plate');
  await expect(page.getByTestId('doctrine-power')).toContainText('Dome');

  // Tap Dome button and deploy over friendly Command Rig
  await page.getByTestId('doctrine-power').tap();
  await frames(page, 2);
  expect((await state(page)).doctrinePowerArmed).toBe(true);
  const rig = (await state(page)).buildings.find((b) => b.owner === 0 && b.kind === 'foundry');
  expect(rig?.screen).toBeTruthy();
  await page.touchscreen.tap(rig!.screen!.x, rig!.screen!.y);
  await frames(page, 10);
  expect((await state(page)).aegisDomes?.length ?? 0).toBe(1);
  expect((await state(page)).doctrinePowersCast).toBe(1);
  expect((await state(page)).toasts.some((t) => /Aegis Dome/i.test(t))).toBe(true);

  // Verify one-finger pan still works
  const view = page.viewportSize() ?? { width: 844, height: 390 };
  const panBefore = (await state(page)).camera.target.slice();
  const panX = Math.round(view.width * 0.48);
  const panY = Math.round(view.height * 0.52);
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: panX, y: panY, id: 0 }] });
  for (let i = 1; i <= 5; i++) {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: panX + i * 12, y: panY + i * 6, id: 0 }],
    });
    await page.waitForTimeout(25);
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await frames(page, 4);
  const panAfter = (await state(page)).camera.target;
  expect(Math.hypot(panAfter[0]! - panBefore[0]!, panAfter[2]! - panBefore[2]!)).toBeGreaterThan(0.01);
});
