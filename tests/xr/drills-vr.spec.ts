import { test } from '@playwright/test';
import { enterVr, openGame } from './support.ts';
import {
  DRILL_QUERY,
  assertArmoryWrist,
  assertEarlyExit,
  controllerDrag,
  mouseTap,
  placeHall,
  playAllDrills,
  xrDriver,
} from './drill-run.ts';

test('VR controllers complete all 8 drills, launch assemble lance, and can leave early', async ({ page }) => {
  test.setTimeout(1_200_000);
  await openGame(page, true, DRILL_QUERY);
  await placeHall(page, 'armory', mouseTap);
  await placeHall(page, 'waystation', mouseTap);
  await placeHall(page, 'spire', mouseTap);
  await enterVr(page);
  const motion = controllerDrag();
  const driver = xrDriver('controller', motion);
  await assertArmoryWrist(page, 'controller');
  await assertEarlyExit(page, driver);
  await playAllDrills(page, driver);
});
