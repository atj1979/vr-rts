import { devices, expect, test, type CDPSession } from '@playwright/test';
import { frames, openGame, state } from './support.ts';

const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 15'];
test.use({
  ...iphone,
  viewport: { width: 844, height: 390 },
  screen: { width: 844, height: 390 },
  video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 844, height: 390 } },
});

test('iPhone tap on the minimap diamond recenters on the contact', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as unknown as { xr?: unknown }).xr;
  });
  const cdp = await page.context().newCDPSession(page);
  await openGame(page, false, 'match&pauseAi=1&strike=1');
  expect((await state(page)).alerts?.length).toBe(1);
  await expect(page.getByTestId('alert-look')).toHaveCount(1);
  await page.waitForTimeout(2300);
  const before = (await state(page)).camera.target.slice();
  const box = await page.locator('#minimap').boundingBox();
  expect(box).toBeTruthy();
  await touchTap(cdp, box!.x + (6.5 / 40) * box!.width, box!.y + (6.5 / 40) * box!.height);
  await frames(page, 4);
  const after = await state(page);
  expect(Math.hypot(after.camera.target[0] - before[0], after.camera.target[2] - before[2])).toBeGreaterThan(0.2);
  await page.waitForTimeout(1200);
});

async function touchTap(cdp: CDPSession, x: number, y: number): Promise<void> {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 0 }] });
  await new Promise((resolve) => setTimeout(resolve, 40));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
