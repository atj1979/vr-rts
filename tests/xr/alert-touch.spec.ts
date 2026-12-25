import { devices, expect, test, type CDPSession } from '@playwright/test';
import { frames, openGame, state } from './support.ts';

/**
 * Phone path for the contact flare. Tap the Look chip; the orbit camera recenters.
 * The recorded WebM is the proof.
 */
const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 15'];
test.use({
  ...iphone,
  viewport: { width: 844, height: 390 },
  screen: { width: 844, height: 390 },
  video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 844, height: 390 } },
});

test('iPhone tap on Look recenters on the contact flare', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as unknown as { xr?: unknown }).xr;
  });
  const cdp = await page.context().newCDPSession(page);
  await openGame(page, false, 'match&pauseAi=1&strike=1');
  await expect(page.getByTestId('alert-look')).toBeVisible();
  await page.waitForTimeout(2800);
  const before = (await state(page)).camera.target.slice();
  const box = await page.getByTestId('alert-look').boundingBox();
  expect(box).toBeTruthy();
  const x = box!.x + box!.width / 2;
  const y = box!.y + box!.height / 2;
  await touchTap(cdp, x, y);
  await frames(page, 4);
  const after = await state(page);
  expect(after.alerts?.length).toBe(1);
  expect(Math.hypot(after.camera.target[0] - before[0], after.camera.target[2] - before[2])).toBeGreaterThan(0.2);
  await page.waitForTimeout(1200);
});

async function touchTap(cdp: CDPSession, x: number, y: number): Promise<void> {
  const point = [{ x, y, id: 0 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point });
  await new Promise((resolve) => setTimeout(resolve, 40));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
