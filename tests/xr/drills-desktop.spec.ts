import { test } from '@playwright/test';
import { openGame } from './support.ts';
import {
  DRILL_QUERY,
  assertEarlyExit,
  flatDriver,
  mouseDrag,
  mouseTap,
  placeHall,
  playAllDrills,
} from './drill-run.ts';

test('desktop mouse completes every drill and can leave early', async ({ page }) => {
  test.setTimeout(360_000);
  await openGame(page, true, DRILL_QUERY);
  await placeHall(page, 'armory', mouseTap);
  await placeHall(page, 'waystation', mouseTap);
  await placeHall(page, 'spire', mouseTap);
  const motion = mouseDrag();
  const driver = flatDriver(mouseTap, motion.drag, motion.release);
  await assertEarlyExit(page, driver);
  await playAllDrills(page, driver);
});
