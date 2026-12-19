import { expect, test } from '@playwright/test';
import { aim, enterVr, frames, openGame, state, tap } from './support.ts';

test('desktop Stop raises a mote over each idle Courier', async ({ page }) => {
  await openGame(page, false, 'match&pauseAi=1&paused=1');
  expect((await state(page)).motes).toBe(0);
  await page.getByRole('button', { name: /^Couriers/ }).click();
  await frames(page, 2);
  await page.getByTestId('dock-order.stop').click();
  await frames(page, 3);
  let snap = await state(page);
  const couriers = snap.orders.filter((unit) => unit.owner === 0 && unit.kind === 'courier');
  expect(couriers.length).toBeGreaterThan(0);
  expect(snap.motes).toBe(couriers.length);
  await page.waitForTimeout(2600);
  const ground = await page.evaluate(() => (
    window as unknown as { __glassreach: { project: (x: number, y: number, z: number) => { x: number; y: number } | null } }
  ).__glassreach.project(18, 0.4, 16));
  expect(ground).toBeTruthy();
  await page.mouse.click(ground!.x, ground!.y, { button: 'right' });
  await frames(page, 4);
  snap = await state(page);
  expect(snap.motes).toBe(0);
  await page.waitForTimeout(1600);
});

test('vr Stop raises the motes on the mesa', async ({ page }) => {
  // Opening Couriers are already walking to a vein. A load takes about two seconds,
  // and entering VR is slower than that once the halls are heavy. Stop leaves cargo
  // in hand, so a hauling Courier correctly has no mote. Freeze before the first tick.
  await openGame(page, true, 'match&harness=1&pauseAi=1&paused=1');
  expect((await state(page)).simTime).toBe(0);
  await enterVr(page);
  expect((await state(page)).motes).toBe(0);
  await poke(page, 'select.idle');
  await poke(page, 'order.stop');
  const snap = await state(page);
  const couriers = snap.orders.filter((unit) => unit.owner === 0 && unit.kind === 'courier');
  expect(snap.presenting).toBe(true);
  expect(snap.motes).toBe(couriers.length);
  await page.waitForTimeout(2800);
});

async function poke(page: import('@playwright/test').Page, id: string): Promise<void> {
  let button: { position: number[]; normal: number[] } | undefined;
  for (let attempt = 0; attempt < 8 && !button; attempt++) {
    button = (await state(page)).wristButtons.find((item) => item.id === id);
    if (!button) await frames(page, 2);
  }
  expect(button, id).toBeTruthy();
  const eye = {
    x: button!.position[0] + button!.normal[0] * 0.16,
    y: button!.position[1] + button!.normal[1] * 0.16,
    z: button!.position[2] + button!.normal[2] * 0.16,
  };
  await aim(page, 'right', { x: button!.position[0], y: button!.position[1], z: button!.position[2] }, eye);
  await tap(page, 'right', 'trigger');
  await frames(page, 3);
}
