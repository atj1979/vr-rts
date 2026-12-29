import { expect, test } from '@playwright/test';
import { aim, enterVr, frames, openGame, state, tap } from './support.ts';

const QUERY = 'match&pauseAi=1&strike=1';

async function diamondHot(page: import('@playwright/test').Page): Promise<boolean> {
  return page.evaluate(() => {
    const canvas = document.querySelector('#minimap') as HTMLCanvasElement | null;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return false;
    const px = Math.round((6.5 / 40) * canvas.width);
    const pz = Math.round((6.5 / 40) * canvas.height);
    const data = ctx.getImageData(Math.max(0, px - 5), Math.max(0, pz - 5), 11, 11).data;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 240 && data[i + 1] < 120 && data[i + 2] < 110) return true;
    }
    return false;
  });
}

test('desktop minimap diamond is the same contact as Look', async ({ page }) => {
  await openGame(page, false, QUERY);
  await frames(page, 3);
  const snap = await state(page);
  expect(snap.alerts?.length).toBe(1);
  await expect(page.getByTestId('alert-look')).toHaveCount(1);
  await expect(page.getByTestId('strike-alert')).toHaveCount(0);
  await expect.poll(() => diamondHot(page), { timeout: 15_000, intervals: [150, 250, 500] }).toBe(true);
  await page.waitForTimeout(1400);
  const before = (await state(page)).camera.target.slice();
  const box = await page.locator('#minimap').boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.click(box!.x + (6.5 / 40) * box!.width, box!.y + (6.5 / 40) * box!.height);
  await frames(page, 3);
  const after = await state(page);
  expect(Math.hypot(after.camera.target[0] - before[0], after.camera.target[2] - before[2])).toBeGreaterThan(0.2);
  await page.waitForTimeout(1200);
});

test('vr still looks with the one wrist button', async ({ page }) => {
  await openGame(page, true, `harness=1&${QUERY}`);
  await enterVr(page);
  let snap = await state(page);
  expect(snap.alerts?.length).toBe(1);
  expect(snap.wristButtons.some((button) => button.id === 'alert.look')).toBe(true);
  expect(snap.wristButtons.some((button) => button.id === 'camera.alert')).toBe(false);
  await page.waitForTimeout(1400);
  const before = snap.table.position.slice();
  const button = snap.wristButtons.find((item) => item.id === 'alert.look')!;
  const eye = {
    x: button.position[0] + button.normal[0] * 0.16,
    y: button.position[1] + button.normal[1] * 0.16,
    z: button.position[2] + button.normal[2] * 0.16,
  };
  await aim(page, 'right', { x: button.position[0], y: button.position[1], z: button.position[2] }, eye);
  await tap(page, 'right', 'trigger');
  await frames(page, 3);
  snap = await state(page);
  expect(Math.hypot(snap.table.position[0] - before[0], snap.table.position[2] - before[2])).toBeGreaterThan(0.2);
  await page.waitForTimeout(1000);
});
