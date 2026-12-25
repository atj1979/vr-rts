import { devices, expect, test, type CDPSession } from '@playwright/test';
import { frames, openGame, state } from './support.ts';

const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 15'];
test.use({
  ...iphone,
  viewport: { width: 844, height: 390 },
  screen: { width: 844, height: 390 },
  video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 844, height: 390 } },
});

test('iPhone coach walks select, send, Armory, and Look', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as unknown as { xr?: unknown }).xr;
  });
  const cdp = await page.context().newCDPSession(page);
  await openGame(page, false, 'match&pauseAi=1&strike=1');
  expect((await state(page)).coach?.text).toContain('Select a Rigger');
  await page.getByRole('button', { name: /^Riggers/ }).tap();
  await frames(page, 3);
  expect((await state(page)).coach?.step).toBe('command');

  const ground = await project(page, 18, 0.4, 16);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: ground.x, y: ground.y, id: 0 }] });
  await expect(page.locator('.touch-ring.on')).toHaveCount(1);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(async () => (await state(page)).coach?.step, { timeout: 8_000 }).toBe('armory');
  await page.getByTestId('dock-order.stop').tap();
  await frames(page, 2);

  await page.getByTestId('dock-build.menu').tap();
  await frames(page, 3);
  await page.getByTestId('dock-build.armory').tap();
  await frames(page, 2);
  let placed = false;
  for (const [x, z] of openFootprints(await state(page))) {
    const spot = await project(page, x, 0.4, z);
    const tag = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.tagName ?? 'none', [spot.x, spot.y]);
    if (tag !== 'CANVAS') continue;
    await touchTap(cdp, spot.x, spot.y, 40);
    await frames(page, 3);
    const snap = await state(page);
    placed = snap.buildings.some((building) => building.owner === 0 && building.kind === 'armory');
    if (placed) {
      expect(snap.coach?.step).toBe('contact');
      break;
    }
  }
  expect(placed, 'a tap places the Armory').toBe(true);
  await page.getByTestId('alert-look').tap();
  await frames(page, 3);
  expect((await state(page)).coach?.active).toBe(false);
  await page.waitForTimeout(1200);
});

function openFootprints(snap: Awaited<ReturnType<typeof state>>): [number, number][] {
  const blocked = [
    ...snap.orders.filter((unit) => unit.owner === 0).map((unit) => ({ x: unit.x, z: unit.z, r: 2.2 })),
    ...snap.buildings.filter((building) => building.owner === 0).map((building) => ({ x: building.cx + 1.5, z: building.cz + 1.5, r: 3.2 })),
  ];
  const spots: [number, number][] = [];
  for (let cx = 10; cx <= 28 && spots.length < 6; cx += 3) {
    for (let cz = 10; cz <= 28 && spots.length < 6; cz += 3) {
      const x = cx + 1.2;
      const z = cz + 1.2;
      if (blocked.some((item) => Math.hypot(item.x - x, item.z - z) < item.r)) continue;
      spots.push([x, z]);
    }
  }
  return spots;
}

async function project(page: import('@playwright/test').Page, x: number, y: number, z: number): Promise<{ x: number; y: number }> {
  const point = await page.evaluate(({ x: mx, y: my, z: mz }) => (
    window as unknown as { __glassreach: { project: (px: number, py: number, pz: number) => { x: number; y: number } | null } }
  ).__glassreach.project(mx, my, mz), { x, y, z });
  expect(point, `project ${x},${z}`).toBeTruthy();
  return point!;
}

test('iPhone skip tip hides the coach and is remembered', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as unknown as { xr?: unknown }).xr;
  });
  const cdp = await page.context().newCDPSession(page);
  await openGame(page);
  expect((await state(page)).coach?.text).toContain('Select a Rigger');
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

async function touchTap(cdp: CDPSession, x: number, y: number, hold = 40): Promise<void> {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 0 }] });
  await new Promise((resolve) => setTimeout(resolve, hold));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
