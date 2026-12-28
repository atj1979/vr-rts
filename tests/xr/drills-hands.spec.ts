import { test } from '@playwright/test';
import { enterVr, openGame } from './support.ts';
import {
  DRILL_QUERY,
  assertArmoryWrist,
  assertEarlyExit,
  handDrag,
  mouseTap,
  placeHall,
  playAllDrills,
  xrDriver,
} from './drill-run.ts';

test('VR hand tracking completes all 8 drills, pokes assemble lance, and can leave early', async ({ page }) => {
  test.setTimeout(1_200_000);
  await openGame(page, true, DRILL_QUERY);
  await placeHall(page, 'armory', mouseTap);
  await placeHall(page, 'waystation', mouseTap);
  await placeHall(page, 'spire', mouseTap);
  await page.evaluate(() => {
    (window as unknown as { __iwer: { primaryInputMode: string } }).__iwer.primaryInputMode = 'hand';
  });
  await enterVr(page);
  const motion = handDrag();
  const driver = xrDriver('hand', motion);
  await assertArmoryWrist(page, 'hand');
  await assertEarlyExit(page, driver);
  await playAllDrills(page, driver);
});
