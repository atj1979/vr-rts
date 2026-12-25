import { expect, test, type Page } from '@playwright/test';
import { mouseTap, placeHall } from './drill-run.ts';
import { aim, enterVr, frames, mapToWorld, openGame, state, tap } from './support.ts';

test.use({ video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 1280, height: 720 } } });

const QUERY = 'match&harness=1&pauseAi=1&instantBuild=1&reveal=1';

async function pokeWrist(page: Page, id: string): Promise<void> {
  const button = (await state(page)).wristButtons.find((item) => item.id === id);
  expect(button, `missing wrist button ${id}`).toBeTruthy();
  const target = { x: button!.position[0], y: button!.position[1], z: button!.position[2] };
  const eye = {
    x: button!.position[0] + button!.normal[0] * 0.16,
    y: button!.position[1] + button!.normal[1] * 0.16,
    z: button!.position[2] + button!.normal[2] * 0.16,
  };
  await aim(page, 'right', target, eye);
  await tap(page, 'right', 'trigger');
}

test('vr phase 4: 5-button wrist row, Lever lock, and Rail Barrage orbital strike', async ({ page }) => {
  await openGame(page, true, QUERY);
  await placeHall(page, 'armory', mouseTap);
  await enterVr(page);

  const wrist = (await state(page)).wristButtons;
  for (const id of ['drop.beacon', 'camera.trench', 'order.arc', 'doctrine.lever', 'doctrine.power']) {
    expect(wrist.some((b) => b.id === id), `wrist missing ${id}`).toBe(true);
  }

  // Lock Breach doctrine via wrist Lever
  await pokeWrist(page, 'doctrine.lever');
  await frames(page, 3);
  expect((await state(page)).kiln).toBe('lance');

  // Arm Rail Barrage via wrist Power button & fire onto mid-mesa
  await pokeWrist(page, 'doctrine.power');
  await frames(page, 2);
  expect((await state(page)).doctrinePowerArmed).toBe(true);
  const target = mapToWorld((await state(page)).table, 22, 0.3, 22);
  await aim(page, 'right', target, { x: target.x, y: target.y + 0.35, z: target.z + 0.15 });
  await tap(page, 'right', 'trigger');
  await frames(page, 10);
  expect((await state(page)).doctrinePowersCast).toBe(1);
  expect((await state(page)).toasts.some((t) => /Rail Barrage/i.test(t))).toBe(true);
});
