import { expect, test, type Page } from '@playwright/test';
import { aim, enterVr, frames, lookQuaternion, openGame, state, tap } from './support.ts';

/**
 * Headset proof. The wrist shows both fires, then the closed line.
 */
const QUERY = 'match&harness=1&pauseAi=1&instantBuild=1';

test('VR: the wrist kiln is one permanent fire', async ({ page }) => {
  await openGame(page, true, QUERY);
  await enterVr(page);
  await poke(page, 'build.menu');
  await poke(page, 'build.armory');
  let armory = (await state(page)).buildings.find((b) => b.owner === 0 && b.kind === 'armory' && b.finished);
  for (let attempt = 0; attempt < 4 && !armory; attempt++) {
    const pad = (await state(page)).pads?.find((item) => item.kind === 'armory');
    expect(pad?.world).toBeTruthy();
    await aim(page, 'right', pad!.world!, { x: pad!.world!.x, y: pad!.world!.y + 0.45, z: pad!.world!.z + 0.05 });
    await tap(page, 'right', 'trigger');
    await frames(page, 4);
    armory = (await state(page)).buildings.find((b) => b.owner === 0 && b.kind === 'armory' && b.finished);
  }
  expect(armory?.world).toBeTruthy();
  await aim(page, 'right', armory!.world!, { x: armory!.world!.x, y: armory!.world!.y + 0.4, z: armory!.world!.z + 0.08 });
  await tap(page, 'right', 'trigger');
  await frames(page, 4);

  const open = await state(page);
  expect(open.slots?.find((slot) => slot.id === 'kiln.lance')?.sub).toContain('locks Bulwark');
  expect(open.slots?.find((slot) => slot.id === 'kiln.plate')?.sub).toContain('locks Breach');
  await lookAt(page, 'kiln.lance');
  await page.waitForTimeout(600);
  await lookAt(page, 'kiln.plate');
  await page.waitForTimeout(500);
  await poke(page, 'kiln.lance');
  expect((await state(page)).kiln).toBe('lance');
  await lookAt(page, 'train.rampart');
  const closed = (await state(page)).slots?.find((slot) => slot.id === 'train.rampart');
  expect(closed?.why ?? '').toContain('Breach');
  expect((await state(page)).slots?.find((slot) => slot.id === 'train.dart')?.sub ?? '').toContain('Crystal');
  await poke(page, 'train.bastion');
  expect((await state(page)).kiln).toBe('lance');
  expect((await state(page)).toasts.some((toast) => /Breach Doctrine/i.test(toast))).toBe(true);
  await page.waitForTimeout(700);
});

async function poke(page: Page, id: string): Promise<void> {
  const button = (await state(page)).wristButtons.find((item) => item.id === id);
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

async function lookAt(page: Page, id: string): Promise<void> {
  const button = (await state(page)).wristButtons.find((item) => item.id === id);
  expect(button, id).toBeTruthy();
  const target = { x: button!.position[0], y: button!.position[1], z: button!.position[2] };
  const eye = {
    x: target.x + button!.normal[0] * 0.24,
    y: target.y + button!.normal[1] * 0.24,
    z: target.z + button!.normal[2] * 0.24,
  };
  const quaternion = lookQuaternion(eye, target);
  await page.evaluate(({ from, quaternion: q }) => {
    const device = (window as unknown as {
      __iwer: {
        position: { set: (x: number, y: number, z: number) => void };
        quaternion: { set: (x: number, y: number, z: number, w: number) => void };
      };
    }).__iwer;
    device.position.set(from.x, from.y, from.z);
    device.quaternion.set(q[0], q[1], q[2], q[3]);
  }, { from: eye, quaternion });
  await frames(page, 6);
}
