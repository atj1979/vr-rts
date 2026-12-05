import { expect, test, type Page } from '@playwright/test';
import { aim, enterVr, frames, mapToWorld, openGame, playerUnits, state, tap, tapUnit, type GlassState } from './support.ts';

/**
 * Proof videos for the design pass: strike glance, haptics, table lean, the first-command
 * coach, and skirmish pace. Desktop, an iPhone-sized touch session, and emulated WebXR.
 */

test('desktop: coach, lean, strike glance, haptics', async ({ page }) => {
  await openGame(page, true, 'match&coach=1');
  let snap = await state(page);
  expect(snap.coach?.active).toBe(true);
  expect(snap.coach?.step).toBe('select');
  await expect(page.getByTestId('coach')).toBeVisible();
  await expect(page.getByTestId('coach')).toContainText('Select');

  const unit = playerUnits(snap)[0];
  expect(unit.screen).toBeTruthy();
  await page.mouse.click(unit.screen!.x, unit.screen!.y);
  await frames(page, 3);
  snap = await state(page);
  expect(snap.selection.length).toBeGreaterThan(0);
  expect(snap.coach?.step).toBe('command');
  expect(snap.haptics?.count ?? 0).toBeGreaterThan(0);

  const ground = await project(page, 12, 0.4, 14);
  await page.mouse.click(ground.x, ground.y, { button: 'right' });
  await frames(page, 4);
  snap = await state(page);
  expect(snap.coach?.active).toBe(false);
  await expect(page.getByTestId('coach')).toBeHidden();

  await page.getByTestId('lean-step').click();
  await frames(page, 2);
  snap = await state(page);
  expect(snap.table.lean ?? 0).toBeCloseTo(-0.34, 2);

  await page.keyboard.down('BracketLeft');
  await frames(page, 20);
  await page.keyboard.up('BracketLeft');
  await frames(page, 2);
  const tipped = (await state(page)).table.lean ?? 0;
  expect(tipped).toBeLessThan(-0.4);
  await page.keyboard.press('v');
  await frames(page, 3);
  expect((await state(page)).table.lean ?? 1).toBeCloseTo(0, 2);

  const beforeHaptics = (await state(page)).haptics?.count ?? 0;
  const strike = await page.evaluate(() => window.__glassreach?.exert?.() ?? null);
  expect(strike).toBeTruthy();
  await frames(page, 3);
  snap = await state(page);
  expect(snap.beacon && snap.beacon.life > 0).toBe(true);
  expect(snap.haptics?.last?.reason).toBe('alarm');
  expect(snap.haptics?.count ?? 0).toBeGreaterThan(beforeHaptics);
  await expect(page.getByTestId('strike-alert')).toBeVisible();
  await expect(page.getByTestId('haptic-rim')).toHaveClass(/on/);

  const cam = snap.camera.target.slice();
  await page.getByTestId('strike-alert').click();
  await frames(page, 2);
  snap = await state(page);
  const moved = Math.hypot(snap.camera.target[0] - cam[0], snap.camera.target[2] - cam[2]);
  expect(moved).toBeGreaterThan(0.05);
});

test('desktop: skirmish pace is chosen before the match', async ({ page }) => {
  await page.goto('/vr-rts/tests/xr/harness.html');
  await expect(page.getByTestId('menu-settings')).toBeVisible();
  await page.getByTestId('menu-settings').click();
  await page.getByTestId('pace-brisk').click();
  await expect(page.getByTestId('pace-brisk')).toHaveClass(/active/);
  await page.getByTestId('settings-haptics').uncheck();
  await page.getByTestId('settings-back').click();
  await page.getByTestId('menu-quickstart').click();
  await page.waitForFunction(() => {
    const probe = (window as unknown as { __glassreach?: { getState: () => GlassState } }).__glassreach;
    return (probe?.getState().orders.length ?? 0) > 0;
  });
  await frames(page, 2);
  const snap = await state(page);
  expect(snap.pace).toBe('brisk');
  expect(snap.haptics?.enabled).toBe(false);
});

test('webxr: coach, wrist lean, grab tip, glance slides the table', async ({ page }) => {
  await openGame(page, true, 'match&coach=1');
  await enterVr(page);
  let snap = await state(page);
  expect(snap.coach?.active).toBe(true);
  expect(snap.presenting).toBe(true);

  const unit = playerUnits(snap)[0];
  await tapUnit(page, unit.id);
  await frames(page, 2);
  snap = await state(page);
  expect(snap.coach?.step).toBe('command');

  const ground = mapToWorld(snap.table, 12, 0.5, 18);
  await aim(page, 'right', ground, { x: ground.x, y: ground.y + 0.45, z: ground.z + 0.2 });
  await tap(page, 'right', 'trigger');
  await frames(page, 3);
  snap = await state(page);
  expect(snap.coach?.active).toBe(false);

  await pokeWrist(page, 'table.tilt.step');
  await frames(page, 2);
  const stepped = (await state(page)).table.lean ?? 0;
  expect(stepped).toBeCloseTo(-0.34, 2);

  await page.evaluate(async () => {
    const controller = window.__iwer?.controllers.right;
    if (!controller) throw new Error('missing right controller');
    const wait = (n: number) => new Promise<void>((resolve) => {
      let left = n;
      const step = () => {
        left -= 1;
        if (left <= 0) resolve();
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    controller.quaternion.set(0, 0, 0, 1);
    controller.updateButtonValue('squeeze', 1);
    await wait(4);
    controller.quaternion.set(0.2225, 0, 0, 0.9749);
    await wait(4);
    controller.updateButtonValue('squeeze', 0);
    await wait(2);
  });
  const tipped = (await state(page)).table.lean ?? 0;
  expect(Math.abs(tipped - stepped)).toBeGreaterThan(0.05);

  const before = (await state(page)).table.position.slice();
  const beforeCount = (await state(page)).haptics?.count ?? 0;
  await page.evaluate(() => window.__glassreach?.exert?.());
  await frames(page, 4);
  snap = await state(page);
  expect(snap.beacon && snap.beacon.life > 0).toBe(true);
  expect(snap.haptics?.last?.reason).toBe('alarm');
  expect(snap.haptics?.count ?? 0).toBeGreaterThan(beforeCount);
  await pokeWrist(page, 'camera.alert');
  await frames(page, 3);
  snap = await state(page);
  const slid = Math.hypot(snap.table.position[0] - before[0], snap.table.position[2] - before[2]);
  expect(slid).toBeGreaterThan(0.05);
});

async function project(page: Page, x: number, y: number, z: number): Promise<{ x: number; y: number }> {
  const point = await page.evaluate(({ x: mx, y: my, z: mz }) => (
    window as unknown as { __glassreach: { project: (px: number, py: number, pz: number) => { x: number; y: number } | null } }
  ).__glassreach.project(mx, my, mz), { x, y, z });
  expect(point).toBeTruthy();
  return point!;
}

async function pokeWrist(page: Page, id: string): Promise<void> {
  const snap = await state(page);
  const button = snap.wristButtons.find((item) => item.id === id);
  expect(button, id).toBeTruthy();
  const eye = {
    x: button!.position[0] + button!.normal[0] * 0.16,
    y: button!.position[1] + button!.normal[1] * 0.16,
    z: button!.position[2] + button!.normal[2] * 0.16,
  };
  await aim(page, 'right', { x: button!.position[0], y: button!.position[1], z: button!.position[2] }, eye);
  await tap(page, 'right', 'trigger');
}
