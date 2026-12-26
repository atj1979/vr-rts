import { devices, expect, test } from '@playwright/test';
import { advance, frames, openGame, state } from './support.ts';

const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 15'];
test.use({
  ...iphone,
  viewport: { width: 844, height: 390 },
  screen: { width: 844, height: 390 },
  video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 844, height: 390 } },
});

const QUERY = 'match&harness=1&pauseAi=1&instantBuild=1&reveal=1&tunnel=1';

test('iPhone phase 3: bridge tap, deck lean-under, brood tunnel, and pan', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as unknown as { xr?: unknown }).xr;
  });
  await openGame(page, true, QUERY);
  await frames(page, 4);

  expect(((await state(page)).tunnels ?? []).length).toBeGreaterThan(0);

  // 1. Link tether bridge by opening Ops drawer and tapping Bridge pill + Anchor A + Anchor B
  await page.getByTestId('ops-toggle').tap();
  await page.getByTestId('tether-bridge').tap();
  await frames(page, 2);
  const bridge = (await state(page)).tethers?.[0];
  expect(bridge?.screenA && bridge?.screenB).toBeTruthy();
  await page.touchscreen.tap(bridge!.screenA!.x, bridge!.screenA!.y);
  await frames(page, 2);
  await page.touchscreen.tap(bridge!.screenB!.x, bridge!.screenB!.y);
  await frames(page, 4);
  expect((await state(page)).tethers?.[0]?.linked).toBe(true);

  // 2. Tap Deck pill (via Ops drawer) through upper -> mid -> under
  await page.getByTestId('ops-toggle').tap();
  await page.getByTestId('level-focus').tap();
  await frames(page, 3);
  await page.getByTestId('ops-toggle').tap();
  await page.getByTestId('level-focus').tap();
  await frames(page, 3);
  await page.getByTestId('ops-toggle').tap();
  await page.getByTestId('level-focus').tap();
  await frames(page, 8);
  expect((await state(page)).deckFocus).toBe('under');
  expect((await state(page)).table.lean ?? 0).toBeLessThan(-0.8);

  // Return to full shard view
  await page.getByTestId('ops-toggle').tap();
  await page.getByTestId('level-focus').tap();
  await frames(page, 4);
  expect((await state(page)).deckFocus).toBe('all');

  // 3. Advance tunnel to breach
  const enemyBefore = (await state(page)).orders.filter((u) => u.owner === 1 && u.kind !== 'courier').length;
  await advance(page, 13);
  await frames(page, 4);
  expect((await state(page)).orders.filter((u) => u.owner === 1 && u.kind !== 'courier').length).toBeGreaterThanOrEqual(enemyBefore + 2);

  // 4. Verify one-finger pan still works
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
