import { expect, test } from '@playwright/test';
import { frames, openGame, state } from './support.ts';

/**
 * Desktop proof of the one kiln fire: both tradeoffs, then a permanent close.
 */
const QUERY = 'match&harness=1&pauseAi=1&instantBuild=1';

test('desktop: one kiln fire closes the other line', async ({ page }) => {
  await openGame(page, true, QUERY);
  await page.getByTestId('dock-build.menu').click();
  await frames(page, 2);
  await page.getByTestId('dock-build.armory').click();
  await frames(page, 2);
  const pad = (await state(page)).pads?.find((item) => item.kind === 'armory');
  expect(pad?.screen).toBeTruthy();
  await page.mouse.click(pad!.screen!.x, pad!.screen!.y);
  await frames(page, 4);
  const arm = (await state(page)).buildings.find((b) => b.owner === 0 && b.kind === 'armory');
  expect(arm?.screen).toBeTruthy();
  await page.mouse.click(arm!.screen!.x, arm!.screen!.y);
  await frames(page, 4);

  await expect(page.locator('#selection')).toContainText('Choose a doctrine');
  await expect(page.getByTestId('dock-kiln.lance')).toContainText('locks Bulwark');
  await expect(page.getByTestId('dock-kiln.plate')).toContainText('locks Breach');
  await page.waitForTimeout(700);

  await page.getByTestId('dock-kiln.lance').click();
  await frames(page, 4);
  expect((await state(page)).kiln).toBe('lance');
  await expect(page.locator('#selection')).toContainText('Breach Doctrine');
  await expect(page.getByTestId('dock-train.dart')).toContainText('Crystal');
  await expect(page.getByTestId('dock-train.prism')).toContainText('Rail Core');
  await expect(page.getByTestId('dock-train.rampart')).toContainText('Breach');
  await expect(page.getByTestId('dock-train.bastion')).toContainText('Breach');
  await page.waitForTimeout(600);

  await page.getByTestId('dock-train.rampart').click();
  await frames(page, 3);
  expect((await state(page)).kiln).toBe('lance');
  expect((await state(page)).buildings.find((b) => b.id === arm!.id)?.queue ?? []).not.toContain('rampart');
  expect((await state(page)).toasts.some((toast) => /Breach Doctrine/i.test(toast))).toBe(true);
  await page.waitForTimeout(700);
});
