import { expect, test, type Page } from '@playwright/test';
import { advance, frames, openGame, playerUnits, state } from './support.ts';

test.use({ video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 1280, height: 720 } } });

const QUERY = 'match&harness=1&pauseAi=1&instantBuild=1&reveal=1';

async function raiseArmory(page: Page): Promise<void> {
  await page.getByTestId('dock-build.menu').click();
  await frames(page, 2);
  await page.getByTestId('dock-build.armory').click();
  await frames(page, 2);
  const pad = (await state(page)).pads?.find((item) => item.kind === 'armory');
  expect(pad?.screen).toBeTruthy();
  await page.mouse.click(pad!.screen!.x, pad!.screen!.y);
  await frames(page, 4);
}

test('desktop phase 2: lever, beacon, trench, and attack arc', async ({ page }) => {
  await openGame(page, true, QUERY);
  await raiseArmory(page);

  await page.getByTestId('doctrine-lever').click();
  await frames(page, 3);
  expect((await state(page)).kiln).toBe('lance');

  await page.keyboard.press('k');
  await frames(page, 2);
  expect((await state(page)).kiln).toBe('lance');
  expect((await state(page)).toasts.some((toast) => /already locked/i.test(toast))).toBe(true);

  const before = playerUnits(await state(page)).length;
  await page.keyboard.press('o');
  await frames(page, 2);
  expect((await state(page)).beaconArmed).toBe(true);
  const land = await page.evaluate(() => {
    const hook = (window as unknown as { __glassreach: { project: (x: number, y: number, z: number) => { x: number; y: number } | null } }).__glassreach;
    return hook.project(16, 0.3, 18);
  });
  expect(land).toBeTruthy();
  await page.mouse.click(land!.x, land!.y);
  await frames(page, 3);
  expect((await state(page)).pendingDrops?.length ?? 0).toBeGreaterThan(0);
  await advance(page, 1.4);
  expect(playerUnits(await state(page)).length).toBeGreaterThan(before);
  expect((await state(page)).toasts.some((toast) => /Drop-pod landed/i.test(toast))).toBe(true);

  const cam = (await state(page)).camera;
  await page.keyboard.press('y');
  await frames(page, 20);
  const dove = (await state(page)).camera;
  expect((await state(page)).trench).toBe(true);
  expect(dove.dist).toBeLessThan(cam.dist - 0.2);
  expect(Math.abs(dove.yaw - cam.yaw)).toBeLessThan(0.05);
  await page.keyboard.down('ArrowRight');
  await frames(page, 8);
  await page.keyboard.up('ArrowRight');
  const panned = (await state(page)).camera.target;
  expect(Math.hypot(panned[0]! - dove.target[0]!, panned[2]! - dove.target[2]!)).toBeGreaterThan(0.05);
  await page.getByTestId('trench-toggle').click();
  await frames(page, 24);
  expect((await state(page)).trench).toBe(false);
  expect(Math.abs((await state(page)).camera.yaw - cam.yaw)).toBeLessThan(0.08);

  const squad = playerUnits(await state(page)).filter((unit) => unit.kind !== 'courier');
  expect(squad.length).toBeGreaterThan(0);
  await page.mouse.click(squad[0]!.screen!.x, squad[0]!.screen!.y);
  await frames(page, 2);
  await page.getByTestId('arc-draw').click();
  await frames(page, 2);
  expect((await state(page)).arcArmed).toBe(true);
  const a = await page.evaluate(() => (window as unknown as { __glassreach: { project: (x: number, y: number, z: number) => { x: number; y: number } | null } }).__glassreach.project(12, 0.3, 14));
  const b = await page.evaluate(() => (window as unknown as { __glassreach: { project: (x: number, y: number, z: number) => { x: number; y: number } | null } }).__glassreach.project(18, 0.3, 16));
  const c = await page.evaluate(() => (window as unknown as { __glassreach: { project: (x: number, y: number, z: number) => { x: number; y: number } | null } }).__glassreach.project(20, 0.3, 22));
  expect(a && b && c).toBeTruthy();
  await page.mouse.move(a!.x, a!.y);
  await page.mouse.down();
  await page.mouse.move(b!.x, b!.y, { steps: 6 });
  await page.mouse.move(c!.x, c!.y, { steps: 6 });
  await page.mouse.up();
  await frames(page, 4);
  const ordered = playerUnits(await state(page)).filter((unit) => (unit.kind !== 'courier' && unit.order?.type === 'move'));
  expect(ordered.length).toBeGreaterThan(0);
});
