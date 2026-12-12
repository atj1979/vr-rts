import { expect, test } from '@playwright/test';
import { aim, enterVr, frames, holdButton, openGame, state, tap } from './support.ts';

test('desktop G, brackets, the Lean button, and V', async ({ page }) => {
  await openGame(page);
  expect((await state(page)).table.lean).toBeCloseTo(0, 2);
  await page.keyboard.press('g');
  await frames(page, 2);
  expect((await state(page)).table.lean).toBeCloseTo(-0.34, 2);
  await page.keyboard.press('g');
  await frames(page, 2);
  expect((await state(page)).table.lean).toBeCloseTo(-0.58, 2);
  await page.keyboard.press('v');
  await frames(page, 2);
  expect((await state(page)).table.lean).toBeCloseTo(0, 2);

  // Hold the bracket across real animation frames. A wall-clock wait can be a single
  // throttled frame on CI, which is not enough tip to see.
  await page.evaluate(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'BracketLeft', key: '[', bubbles: true }));
    await new Promise<void>((resolve) => {
      let left = 20;
      const step = () => {
        left -= 1;
        if (left <= 0) resolve();
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'BracketLeft', key: '[', bubbles: true }));
  });
  await frames(page, 2);
  expect((await state(page)).table.lean).toBeLessThan(-0.05);
  await page.keyboard.press('v');
  await frames(page, 2);
  expect((await state(page)).table.lean).toBeCloseTo(0, 2);

  await page.getByTestId('lean-step').click();
  await frames(page, 2);
  expect((await state(page)).table.lean).toBeCloseTo(-0.34, 2);
  await page.waitForTimeout(3200);
});

test('vr wrist Lean cycles and a one-hand grab pitches the mesa', async ({ page }) => {
  await openGame(page, true);
  await enterVr(page);
  let snap = await state(page);
  expect(snap.table.lean).toBeCloseTo(0, 2);
  const button = snap.wristButtons.find((item) => item.id === 'table.tilt.step');
  expect(button, 'wrist Lean').toBeTruthy();
  const eye = {
    x: button!.position[0] + button!.normal[0] * 0.16,
    y: button!.position[1] + button!.normal[1] * 0.16,
    z: button!.position[2] + button!.normal[2] * 0.16,
  };
  await aim(page, 'right', { x: button!.position[0], y: button!.position[1], z: button!.position[2] }, eye);
  await tap(page, 'right', 'trigger');
  await frames(page, 3);
  snap = await state(page);
  expect(snap.table.lean).toBeCloseTo(-0.34, 2);
  await page.keyboard.press('v');
  await frames(page, 2);
  expect((await state(page)).table.lean).toBeCloseTo(0, 2);

  await aim(page, 'right', { x: 0.1, y: 1.1, z: -0.4 }, { x: 0.1, y: 1.25, z: -0.2 });
  await holdButton(page, 'right', 'squeeze', 1);
  await frames(page, 3);
  await page.evaluate(() => {
    const controller = (window as unknown as { __iwer: { controllers: { right: { quaternion: { set: (x: number, y: number, z: number, w: number) => void } } } } }).__iwer.controllers.right;
    controller.quaternion.set(0.28, 0, 0, 0.96);
  });
  await frames(page, 4);
  snap = await state(page);
  expect(Math.abs(snap.table.lean ?? 0)).toBeGreaterThan(0.02);
  await holdButton(page, 'right', 'squeeze', 0);
  await page.waitForTimeout(1200);
});
