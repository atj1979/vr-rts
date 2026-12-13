import { devices, expect, test, type Page } from '@playwright/test';
import { advance, frames, openGame, state, type GlassState } from './support.ts';

/**
 * iPhone proof. Landscape Safari has no WebXR, so training has to be obvious
 * from the dock and the queue strip under a finger.
 */
const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 15'];
test.use({
  ...iphone,
  viewport: { width: 844, height: 390 },
  screen: { width: 844, height: 390 },
  video: { mode: 'on', size: { width: 844, height: 390 } },
});

const QUERY = 'match&harness=1&pauseAi=1&instantBuild=1';

test('iPhone: tap a hall, read the price, and see why training stops', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as unknown as { xr?: unknown }).xr;
  });
  await openGame(page, false, QUERY);
  expect(await page.evaluate(() => 'xr' in navigator)).toBe(false);

  await expect(page.getByTestId('queue-strip')).toContainText('Select the Foundry');
  await page.getByTestId('dock-select.foundry').tap();
  await frames(page, 3);
  const courier = page.getByTestId('dock-train.courier');
  await expect(courier).toContainText('Shardglass');
  await expect(courier).toContainText('crew');
  await expect(page.getByTestId('queue-strip')).toContainText('need an Armory');

  await courier.tap();
  await frames(page, 3);
  await expect(page.getByTestId('queue-strip')).toContainText('Courier');
  const started = queueLeft(await state(page), 'foundry');
  await page.waitForTimeout(1400);
  expect(queueLeft(await state(page), 'foundry')).toBeLessThan(started);

  await fillCrew(page);
  await expect(page.getByTestId('dock-train.courier')).toContainText('Crew');
  await page.waitForTimeout(900);

  await openGame(page, false, QUERY);
  await page.getByTestId('dock-select.foundry').tap();
  await frames(page, 2);
  await page.getByTestId('dock-build.menu').tap();
  await frames(page, 2);
  await page.getByTestId('dock-build.armory').tap();
  await frames(page, 3);
  const pad = (await state(page)).pads?.find((item) => item.kind === 'armory');
  expect(pad?.screen).toBeTruthy();
  await page.touchscreen.tap(pad!.screen!.x, pad!.screen!.y);
  await frames(page, 4);
  expect((await state(page)).buildings.some((b) => b.owner === 0 && b.kind === 'armory' && b.finished)).toBe(true);

  const arm = (await state(page)).buildings.find((b) => b.owner === 0 && b.kind === 'armory');
  expect(arm?.screen).toBeTruthy();
  await page.touchscreen.tap(arm!.screen!.x, arm!.screen!.y);
  await frames(page, 3);
  expect((await state(page)).selection).toContain(arm!.id);
  await expect(page.getByTestId('dock-train.dart')).toContainText('Fluxwell');
  await expect(page.getByTestId('dock-train.rampart')).toContainText('Sunstone');
  await page.getByTestId('dock-train.dart').tap();
  await frames(page, 2);
  await page.getByTestId('dock-train.rampart').tap();
  await frames(page, 2);
  await expect(page.getByTestId('queue-strip')).toContainText('Dart');
  await page.getByTestId('dock-train.rampart').tap();
  await frames(page, 3);
  await expect(page.getByTestId('dock-train.rampart')).toContainText('Shardglass');
  await page.waitForTimeout(900);
});

async function fillCrew(page: Page): Promise<void> {
  for (let step = 0; step < 24; step++) {
    const why = (await state(page)).slots?.find((slot) => slot.id === 'train.courier')?.why ?? '';
    if (why.includes('Crew')) return;
    if (why.includes('Queue') || why.includes('Shardglass')) {
      await advance(page, 6.5);
      continue;
    }
    await page.getByTestId('dock-train.courier').tap();
    await frames(page, 2);
  }
  throw new Error('crew cap never appeared');
}

function queueLeft(snap: GlassState, kind: string): number {
  const hall = snap.buildings.find((building) => building.owner === 0 && building.kind === kind);
  return hall?.queueLeft?.[0] ?? 0;
}
