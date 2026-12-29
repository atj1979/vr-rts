import { expect, test } from '@playwright/test';
import { enterVr, frames, openGame, state } from './support.ts';

const QUERY = 'match&pauseAi=1&strike=1';

test('desktop orbit moves the alarm from one ear toward the other', async ({ page }) => {
  await openGame(page, false, QUERY);
  await expect.poll(async () => (await state(page)).hear?.kind).toBe('alarm');
  let snap = await state(page);
  const flare = snap.alerts?.[0];
  expect(flare, 'contact cell').toBeTruthy();
  expect(snap.hear?.x).toBeCloseTo(flare!.x, 1);
  expect(snap.hear?.z).toBeCloseTo(flare!.z, 1);
  const before = snap.hear!.side;
  await page.waitForTimeout(1600);
  await page.keyboard.down('e');
  await frames(page, 6);
  await page.waitForTimeout(300);
  await page.keyboard.up('e');
  await frames(page, 3);
  snap = await state(page);
  expect(Math.abs(snap.hear!.side - before)).toBeGreaterThan(0.04);
  expect(snap.hear?.kind).toBe('alarm');
  await page.waitForTimeout(2200);
});

test('vr turning the head moves the alarm between the ears', async ({ page }) => {
  await openGame(page, true, `harness=1&${QUERY}`);
  await enterVr(page);
  await expect.poll(async () => (await state(page)).hear?.kind).toBe('alarm');
  const before = (await state(page)).hear!.side;
  await page.waitForTimeout(1800);
  await page.evaluate(() => {
    const device = (window as unknown as { __iwer: { quaternion: { set: (x: number, y: number, z: number, w: number) => void } } }).__iwer;
    device.quaternion.set(0, 0.7071067811865476, 0, 0.7071067811865476);
  });
  await frames(page, 6);
  const after = (await state(page)).hear!;
  expect(after.kind).toBe('alarm');
  expect(Math.abs(after.side - before)).toBeGreaterThan(0.04);
  await page.waitForTimeout(2200);
});
