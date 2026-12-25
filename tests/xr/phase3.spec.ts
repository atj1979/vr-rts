import { expect, test } from '@playwright/test';
import { advance, frames, openGame, state } from './support.ts';

test.use({ video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 1280, height: 720 } } });

const QUERY = 'match&harness=1&pauseAi=1&instantBuild=1&reveal=1&tunnel=1';

test('desktop phase 3: tether bridge link, deck focus lean-under, and brood tunnel alert', async ({ page }) => {
  await openGame(page, true, QUERY);
  await frames(page, 4);

  // Active Brood tunnel spawned via ?tunnel=1
  const initialTunnels = (await state(page)).tunnels ?? [];
  expect(initialTunnels.length).toBeGreaterThan(0);

  // 1. Link flank tether bridge via J -> Anchor A -> Anchor B
  await page.keyboard.press('j');
  await frames(page, 2);
  expect((await state(page)).tetherArmed).toBe(true);
  const bridge = (await state(page)).tethers?.[0];
  expect(bridge?.screenA && bridge?.screenB).toBeTruthy();
  await page.mouse.click(bridge!.screenA!.x, bridge!.screenA!.y);
  await frames(page, 2);
  expect((await state(page)).tetherFrom).toBeTruthy();
  await page.mouse.click(bridge!.screenB!.x, bridge!.screenB!.y);
  await frames(page, 4);
  expect((await state(page)).tethers?.[0]?.linked).toBe(true);

  // 2. Cycle Deck focus with Tab: all -> upper -> mid -> under (lean-under!)
  await page.keyboard.press('Tab');
  await frames(page, 4);
  expect((await state(page)).deckFocus).toBe('upper');
  await page.keyboard.press('Tab');
  await frames(page, 4);
  expect((await state(page)).deckFocus).toBe('mid');
  await page.keyboard.press('Tab');
  await frames(page, 8);
  const under = await state(page);
  expect(under.deckFocus).toBe('under');
  expect(under.table.lean ?? 0).toBeLessThan(-0.8);

  // Hold briefly so the proof video clearly shows the floating shard underside & glowing Brood tunnel vein
  await frames(page, 12);

  // Return to full shard view
  await page.keyboard.press('Tab');
  await frames(page, 6);
  expect((await state(page)).deckFocus).toBe('all');

  // 3. Advance the Brood tunnel until breach spawns Varn raiders
  const enemyBefore = (await state(page)).orders.filter((u) => u.owner === 1 && u.kind !== 'courier').length;
  await advance(page, 13);
  await frames(page, 4);
  const enemyAfter = (await state(page)).orders.filter((u) => u.owner === 1 && u.kind !== 'courier').length;
  expect(enemyAfter).toBeGreaterThanOrEqual(enemyBefore + 2);
  expect((await state(page)).toasts.some((t) => /Brood tunnel surfaced/i.test(t))).toBe(true);
});
