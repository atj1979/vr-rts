import { expect, test, type Page } from '@playwright/test';
import { advance, frames, openGame, state, type GlassState } from './support.ts';

/**
 * Desktop proof that a new player can open a hall, read the price, queue a unit,
 * and see why the next one will not start.
 */
const QUERY = 'match&harness=1&pauseAi=1&instantBuild=1';

test('desktop: costs, queue, crew cap, and the missing resources', async ({ page }) => {
  await openGame(page, true, QUERY);
  await expect(page.getByTestId('queue-strip')).toBeHidden();
  await expect(page.getByTestId('dock-select.armory')).toContainText('Build an Armory first');

  await page.getByTestId('dock-select.foundry').click();
  await frames(page, 3);
  const courier = page.getByTestId('dock-train.courier');
  await expect(courier).toContainText('Crystal');
  await expect(courier).toContainText('crew');
  await expect(page.getByTestId('queue-strip')).toBeHidden();
  await expect(page.locator('#drillbar')).toContainText('Drill');
  await expect(page.locator('#selection')).not.toContainText('Queue empty');

  await courier.click();
  await courier.click();
  await frames(page, 3);
  const pill = page.getByTestId('queue-item-courier');
  await expect(pill).toContainText('Rigger');
  await expect(pill).toContainText('×2');
  // Clicking the stacked pill cancels one unit from that exact stack
  await pill.click();
  await frames(page, 2);
  await expect(pill).not.toContainText('×2');
  const started = queueLeft(await state(page), 'foundry');
  expect(started).toBeGreaterThan(4);
  await page.waitForTimeout(1400);
  expect(queueLeft(await state(page), 'foundry')).toBeLessThan(started);

  await fillCrew(page);
  await expect(page.getByTestId('dock-train.courier')).toContainText('Crew');
  await page.waitForTimeout(900);

  await openGame(page, true, QUERY);
  await page.getByTestId('dock-select.foundry').click();
  await frames(page, 2);
  await expect(page.getByTestId('queue-strip')).toBeHidden();
  await page.getByTestId('dock-build.menu').click();
  await frames(page, 2);
  await page.getByTestId('dock-build.armory').click();
  await frames(page, 2);
  const pad = (await state(page)).pads?.find((item) => item.kind === 'armory');
  expect(pad?.screen).toBeTruthy();
  await page.mouse.click(pad!.screen!.x, pad!.screen!.y);
  await frames(page, 4);
  expect((await state(page)).buildings.some((b) => b.owner === 0 && b.kind === 'armory' && b.finished)).toBe(true);

  const arm = (await state(page)).buildings.find((b) => b.owner === 0 && b.kind === 'armory');
  expect(arm?.screen).toBeTruthy();
  await page.mouse.click(arm!.screen!.x, arm!.screen!.y);
  await frames(page, 3);
  expect((await state(page)).selection).toContain(arm!.id);
  await page.getByTestId('dock-kiln.lance').click();
  await frames(page, 3);
  const dart = page.getByTestId('dock-train.dart');
  await expect(dart).toContainText('Crystal');
  await expect(dart).toContainText('Fuel');
  await expect(page.getByTestId('dock-train.rampart')).toContainText('Breach');
  await expect(page.getByTestId('dock-train.prism')).toContainText('Rail Core');
  await dart.click();
  await frames(page, 3);
  await expect(page.getByTestId('queue-strip')).toContainText('Rifle Trooper');
  await page.waitForTimeout(600);
});

async function fillCrew(page: Page): Promise<void> {
  for (let step = 0; step < 24; step++) {
    const why = (await state(page)).slots?.find((slot) => slot.id === 'train.courier')?.why ?? '';
    if (why.includes('Crew')) return;
    if (why.includes('Queue') || why.includes('Crystal')) {
      await advance(page, 6.5);
      continue;
    }
    await page.getByTestId('dock-train.courier').click();
    await frames(page, 2);
  }
  throw new Error('crew cap never appeared');
}

function queueLeft(snap: GlassState, kind: string): number {
  const hall = snap.buildings.find((building) => building.owner === 0 && building.kind === kind);
  return hall?.queueLeft?.[0] ?? 0;
}
