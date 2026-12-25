import { devices, expect, test } from '@playwright/test';
import { frames, openGame, state } from './support.ts';

const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 15'];
test.use({
  ...iphone,
  viewport: { width: 844, height: 390 },
  screen: { width: 844, height: 390 },
  video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 844, height: 390 } },
});

test('iPhone select vibrates and flashes the rim', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as unknown as { xr?: unknown }).xr;
    const vib: unknown[] = [];
    (window as unknown as { __vib: unknown[] }).__vib = vib;
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: (pattern: number | number[]) => {
        vib.push(pattern);
        return true;
      },
    });
  });
  const cdp = await page.context().newCDPSession(page);
  await openGame(page, false, 'match&pauseAi=1&strike=1');
  const alarm = await page.evaluate(() => (window as unknown as { __vib: unknown[] }).__vib.slice());
  expect(alarm.length).toBeGreaterThan(0);
  expect((await state(page)).haptics?.last?.reason).toBe('alarm');
  await page.waitForTimeout(1000);
  const before = (await state(page)).haptics?.count ?? 0;
  const button = page.getByRole('button', { name: /^Riggers/ });
  const box = await button.boundingBox();
  expect(box).toBeTruthy();
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: box!.x + box!.width / 2, y: box!.y + box!.height / 2, id: 0 }],
  });
  await new Promise((resolve) => setTimeout(resolve, 40));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await frames(page, 4);
  const after = await state(page);
  expect(after.selection.length).toBeGreaterThan(0);
  expect(after.haptics?.last?.reason).toBe('select');
  expect(after.haptics?.count).toBeGreaterThan(before);
  const vib = await page.evaluate(() => (window as unknown as { __vib: unknown[] }).__vib.length);
  expect(vib).toBeGreaterThan(alarm.length);
  await page.waitForTimeout(3000);
});
