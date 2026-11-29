import { expect, test } from '@playwright/test';
import { enterVr, frames, openGame, playerUnits, state, tapUnit } from './support.ts';

test('hand tracking pinch, fist, and index poke', async ({ page }) => {
  await openGame(page, true);
  await page.evaluate(() => {
    (window as unknown as { __iwer: { primaryInputMode: string } }).__iwer.primaryInputMode = 'hand';
  });
  await enterVr(page);
  await frames(page, 4);
  let snap = await state(page);
  const unit = playerUnits(snap)[0];
  await tapUnit(page, unit.id, 'pinch', 'hand');
  snap = await state(page);
  expect(snap.selection).toContain(unit.id);

  const before = snap.table.position.slice();
  await page.evaluate(async () => {
    const hand = (window as unknown as { __iwer: { hands: { right: { poseId: string; position: { set: (x: number, y: number, z: number) => void; x: number; y: number; z: number } } } } }).__iwer.hands.right;
    const wait = (n: number) => new Promise<void>((resolve) => {
      let left = n;
      const step = () => { left -= 1; if (left <= 0) resolve(); else requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
    hand.position.set(0.05, 1.25, -0.25);
    hand.poseId = 'fist';
    await wait(4);
    hand.position.x += 0.14;
    hand.position.z -= 0.06;
    await wait(4);
    hand.poseId = 'open';
    await wait(2);
  });
  snap = await state(page);
  expect(Math.hypot(snap.table.position[0] - before[0], snap.table.position[2] - before[2])).toBeGreaterThan(0.04);

  await page.keyboard.press('v');
  await frames(page, 3);
  snap = await state(page);
  const fresh = playerUnits(snap)[0];
  await tapUnit(page, fresh.id, 'pinch', 'hand');
  expect((await state(page)).selection.length).toBeGreaterThan(0);
  await pokeButton(page, 'order.stop');
  snap = await state(page);
  expect(playerUnits(snap).some((item) => snap.selection.includes(item.id) && item.order === null)).toBe(true);
});

async function pokeButton(page: import('@playwright/test').Page, id: string): Promise<void> {
  await page.evaluate(async (buttonId) => {
    const device = (window as unknown as {
      __iwer: {
        hands: { right: { poseId: string; position: { x: number; y: number; z: number; set: (x: number, y: number, z: number) => void } } };
        remote: { dispatch: (method: string, params: unknown) => Promise<{ anchors?: Record<string, { x: number; y: number; z: number }> }> };
      };
    }).__iwer;
    const probe = (window as unknown as { __glassreach: { getState: () => { wristButtons: { id: string; position: number[] }[] } } }).__glassreach;
    const wait = (n: number) => new Promise<void>((resolve) => {
      let left = n;
      const step = () => { left -= 1; if (left <= 0) resolve(); else requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
    const button = probe.getState().wristButtons.find((item) => item.id === buttonId);
    if (!button) throw new Error(`missing wrist button ${buttonId}`);
    device.hands.right.poseId = 'point';
    await wait(3);
    for (let attempt = 0; attempt < 5; attempt++) {
      const info = await device.remote.dispatch('get_hand_state', { device: 'hand-right' });
      const tip = info.anchors?.['index-tip'];
      if (!tip) break;
      device.hands.right.position.set(
        device.hands.right.position.x + button.position[0] - tip.x,
        device.hands.right.position.y + button.position[1] - tip.y,
        device.hands.right.position.z + button.position[2] - tip.z,
      );
      await wait(2);
    }
    await wait(3);
    device.hands.right.position.y += 0.1;
    await wait(3);
  }, id);
}
