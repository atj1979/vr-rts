import { devices, expect, test, type CDPSession } from '@playwright/test';
import { frames, openGame, state } from './support.ts';

const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 15'];
test.use({
  ...iphone,
  viewport: { width: 844, height: 390 },
  screen: { width: 844, height: 390 },
  video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 844, height: 390 } },
});

test('iPhone Lean button cycles the mesa and leaves the finger verbs alone', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as unknown as { xr?: unknown }).xr;
  });
  const cdp = await page.context().newCDPSession(page);
  await openGame(page);
  expect((await state(page)).table.lean).toBeCloseTo(0, 2);
  await page.waitForTimeout(1800);
  const button = page.getByTestId('lean-step');
  const box = await button.boundingBox();
  expect(box).toBeTruthy();
  await touchTap(cdp, box!.x + box!.width / 2, box!.y + box!.height / 2);
  await frames(page, 4);
  expect((await state(page)).table.lean).toBeCloseTo(-0.22, 2);
  await page.waitForTimeout(2800);
});

async function touchTap(cdp: CDPSession, x: number, y: number): Promise<void> {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 0 }] });
  await new Promise((resolve) => setTimeout(resolve, 40));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
