import { devices, expect, test, type Page } from '@playwright/test';
import { advance, frames, openGame, playerUnits, state } from './support.ts';

const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 15'];
test.use({
  ...iphone,
  viewport: { width: 844, height: 390 },
  screen: { width: 844, height: 390 },
  video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 844, height: 390 } },
});

const QUERY = 'match&harness=1&pauseAi=1&instantBuild=1&reveal=1';

async function project(page: Page, x: number, z: number) {
  return page.evaluate(({ x: mx, z: mz }) => {
    return (window as unknown as { __glassreach: { project: (x: number, y: number, z: number) => { x: number; y: number } | null } }).__glassreach.project(mx, 0.3, mz);
  }, { x, z });
}

test('iPhone phase 2: compact triggers keep tap, hold, and pan intact', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as unknown as { xr?: unknown }).xr;
  });
  await openGame(page, true, QUERY);

  await page.getByTestId('dock-build.menu').tap();
  await frames(page, 2);
  await page.getByTestId('dock-build.armory').tap();
  await frames(page, 2);
  const pad = (await state(page)).pads?.find((item) => item.kind === 'armory');
  expect(pad?.screen).toBeTruthy();
  await page.touchscreen.tap(pad!.screen!.x, pad!.screen!.y);
  await frames(page, 4);
  expect((await state(page)).buildings.some((b) => b.owner === 0 && b.kind === 'armory' && b.finished)).toBe(true);

  await page.getByTestId('ops-toggle').tap();
  await page.getByTestId('doctrine-lever').tap();
  await frames(page, 3);
  expect((await state(page)).kiln).toBe('lance');

  const before = playerUnits(await state(page)).length;
  await page.getByTestId('ops-toggle').tap();
  await page.getByTestId('beacon-arm').tap();
  await frames(page, 2);
  const land = await project(page, 16, 18);
  expect(land).toBeTruthy();
  await page.touchscreen.tap(land!.x, land!.y);
  await frames(page, 3);
  expect((await state(page)).pendingDrops?.length ?? 0).toBeGreaterThan(0);
  await advance(page, 1.4);
  await page.waitForTimeout(1400);
  expect(playerUnits(await state(page)).length).toBeGreaterThan(before);

  const yaw = (await state(page)).camera.yaw;
  await page.getByTestId('trench-toggle').tap();
  await frames(page, 18);
  expect((await state(page)).trench).toBe(true);
  expect(Math.abs((await state(page)).camera.yaw - yaw)).toBeLessThan(0.05);
  await page.getByTestId('trench-toggle').tap();
  await frames(page, 18);
  expect((await state(page)).trench).toBe(false);

  await frames(page, 4);
  const unit = playerUnits(await state(page)).find((item) => item.kind !== 'courier' && item.screen);
  expect(unit?.screen).toBeTruthy();
  await page.touchscreen.tap(unit!.screen!.x, unit!.screen!.y);
  await frames(page, 3);
  expect((await state(page)).selection.length).toBeGreaterThan(0);
  await page.getByTestId('ops-toggle').tap();
  await page.getByTestId('arc-draw').tap();
  await frames(page, 3);
  expect((await state(page)).arcArmed).toBe(true);
  const a = await project(page, 12, 14);
  const b = await project(page, 17, 16);
  const c = await project(page, 20, 21);
  expect(a && b && c).toBeTruthy();
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a!.x, y: a!.y, id: 0 }] });
  await frames(page, 2);
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: b!.x, y: b!.y, id: 0 }] });
  await frames(page, 2);
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: c!.x, y: c!.y, id: 0 }] });
  await frames(page, 2);
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await frames(page, 6);
  expect(playerUnits(await state(page)).some((item) => item.kind !== 'courier' && item.order?.type === 'move')).toBe(true);

  await expect.poll(async () => (await state(page)).arcArmed).toBe(false);
  const view = page.viewportSize() ?? { width: 844, height: 390 };
  const panBefore = (await state(page)).camera.target.slice();
  const panX = Math.round(view.width * 0.48);
  const panY = Math.round(view.height * 0.52);
  const panTag = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName ?? 'none', [panX, panY]);
  expect(panTag).toBe('CANVAS');
  // Move at once. Waiting on slow frames can cross the 420ms hold and turn the drag into a box select.
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: panX, y: panY, id: 0 }] });
  for (let i = 1; i <= 6; i++) {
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
