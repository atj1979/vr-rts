import { devices, expect, test, type CDPSession } from '@playwright/test';
import { frames, openGame, state } from './support.ts';

const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 15'];
test.use({
  ...iphone,
  viewport: { width: 844, height: 390 },
  screen: { width: 844, height: 390 },
  video: { mode: 'on', size: { width: 844, height: 390 } },
});

test('iPhone skip tip hides the coach and is remembered', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as unknown as { xr?: unknown }).xr;
  });
  const cdp = await page.context().newCDPSession(page);
  await openGame(page);
  expect((await state(page)).coach?.text).toContain('Select a Courier');
  await page.waitForTimeout(1200);
  const box = await page.getByTestId('coach-skip').boundingBox();
  expect(box).toBeTruthy();
  await touchTap(cdp, box!.x + box!.width / 2, box!.y + box!.height / 2);
  await frames(page, 4);
  expect((await state(page)).coach?.active).toBe(false);
  await page.reload();
  await page.waitForFunction(() => (window as unknown as { __glassreach?: { getState: () => { orders: unknown[] } } }).__glassreach?.getState().orders.length);
  expect((await state(page)).coach?.active).toBe(false);
  await page.waitForTimeout(1400);
});

async function touchTap(cdp: CDPSession, x: number, y: number): Promise<void> {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 0 }] });
  await new Promise((resolve) => setTimeout(resolve, 40));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
