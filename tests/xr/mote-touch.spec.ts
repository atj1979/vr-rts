import { devices, expect, test } from '@playwright/test';
import { frames, openGame, state } from './support.ts';

const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 15'];
test.use({
  ...iphone,
  viewport: { width: 844, height: 390 },
  screen: { width: 844, height: 390 },
  video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 844, height: 390 } },
});

test('iPhone Stop raises a mote and a new order clears it', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as unknown as { xr?: unknown }).xr;
  });
  await openGame(page, false, 'match&pauseAi=1&paused=1');
  expect((await state(page)).motes).toBe(0);
  await page.getByRole('button', { name: /^Riggers/ }).tap();
  await frames(page, 2);
  await page.getByTestId('dock-order.stop').tap();
  await frames(page, 3);
  let snap = await state(page);
  const couriers = snap.orders.filter((unit) => unit.owner === 0 && unit.kind === 'courier');
  expect(snap.motes).toBe(couriers.length);
  await page.waitForTimeout(1600);
  const ground = await page.evaluate(() => (
    window as unknown as { __glassreach: { project: (x: number, y: number, z: number) => { x: number; y: number } | null } }
  ).__glassreach.project(18, 0.4, 16));
  expect(ground).toBeTruthy();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: ground!.x, y: ground!.y, id: 0 }] });
  await expect(page.locator('.touch-ring.on')).toHaveCount(1);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await frames(page, 4);
  snap = await state(page);
  expect(snap.motes).toBe(0);
  await page.waitForTimeout(1400);
});
