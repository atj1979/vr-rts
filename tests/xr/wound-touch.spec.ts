import { devices, expect, test, type CDPSession } from '@playwright/test';
import { BUILDING_STATS } from '../../src/sim/defs.ts';
import { frames, openGame, state } from './support.ts';

const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 15'];
test.use({
  ...iphone,
  viewport: { width: 844, height: 390 },
  screen: { width: 844, height: 390 },
  video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 844, height: 390 } },
});

test('iPhone shows the wounded hall crack and its hit points', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as unknown as { xr?: unknown }).xr;
  });
  const cdp = await page.context().newCDPSession(page);
  await openGame(page, false, 'match&pauseAi=1&strike=1&nick=1');
  const snap = await state(page);
  const foundry = snap.buildings.find((building) => building.owner === 0 && building.kind === 'foundry');
  expect(foundry?.hp).toBeLessThan(BUILDING_STATS.foundry.hp);
  expect(snap.cracks).toBeGreaterThanOrEqual(2);
  await page.waitForTimeout(1400);
  const look = page.getByTestId('alert-look');
  const lookBox = await look.boundingBox();
  expect(lookBox).toBeTruthy();
  await touchTap(cdp, lookBox!.x + lookBox!.width / 2, lookBox!.y + lookBox!.height / 2);
  await frames(page, 4);
  await page.waitForTimeout(1200);
  const button = page.getByRole('button', { name: /^Command Rig/ });
  const box = await button.boundingBox();
  expect(box).toBeTruthy();
  await touchTap(cdp, box!.x + box!.width / 2, box!.y + box!.height / 2);
  await frames(page, 4);
  const after = await state(page);
  expect(after.selection).toContain(foundry!.id);
  await expect(page.locator('#selection')).toContainText(String(Math.ceil(foundry!.hp)));
  await page.waitForTimeout(1400);
});

async function touchTap(cdp: CDPSession, x: number, y: number): Promise<void> {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 0 }] });
  await new Promise((resolve) => setTimeout(resolve, 40));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
