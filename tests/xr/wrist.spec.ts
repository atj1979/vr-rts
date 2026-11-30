import { expect, test } from '@playwright/test';
import { aim, enterVr, frames, openGame, playerUnits, state, tap, tapUnit } from './support.ts';

test('wrist panel buttons and placement cancel', async ({ page }) => {
  await openGame(page, true);
  await enterVr(page);
  let snap = await state(page);
  expect(snap.wristPanelDepthTest).toBe(true);
  expect(snap.wristPanelRenderOrder ?? 99).toBeLessThan(5);
  const unit = playerUnits(snap)[0];
  await tapUnit(page, unit.id);
  snap = await state(page);
  expect(snap.selection).toContain(unit.id);

  // Hovering wrist button reports wristHover coordinates before click
  const stopBtn = snap.wristButtons.find((item) => item.id === 'order.stop');
  expect(stopBtn).toBeTruthy();
  await aim(
    page,
    'right',
    { x: stopBtn!.position[0], y: stopBtn!.position[1], z: stopBtn!.position[2] },
    { x: stopBtn!.position[0] + stopBtn!.normal[0] * 0.16, y: stopBtn!.position[1] + stopBtn!.normal[1] * 0.16, z: stopBtn!.position[2] + stopBtn!.normal[2] * 0.16 },
  );
  await frames(page, 2);
  expect((await state(page)).wristHover).toBeTruthy();

  await pokeWrist(page, 'order.stop');
  snap = await state(page);
  expect(playerUnits(snap).find((item) => item.id === unit.id)?.order).toBeNull();

  // Trigger-tremor click across the wrist surface still activates the wrist button without marquee swallow
  await pokeWristWithTremor(page, 'order.hold');
  expect(playerUnits(await state(page)).find((item) => item.id === unit.id)?.hold).toBe(true);

  const stations = (await state(page)).buildings.filter((building) => building.owner === 0 && building.kind === 'waystation').length;
  await pokeWrist(page, 'build.menu');
  await pokeWrist(page, 'build.waystation');
  expect((await state(page)).build).toBe('waystation');
  await pokeWrist(page, 'build.cancel');
  snap = await state(page);
  expect(snap.build).toBeNull();
  expect(snap.buildings.filter((building) => building.owner === 0 && building.kind === 'waystation').length).toBe(stations);

  // Select Foundry directly with VR pointer so contextual wrist shows Train Courier
  const foundryObj = (await state(page)).buildings.find((building) => building.owner === 0 && building.kind === 'foundry') as { world?: { x: number; y: number; z: number } } | undefined;
  expect(foundryObj?.world).toBeTruthy();
  const fPos = foundryObj!.world!;
  await aim(page, 'right', fPos, { x: fPos.x, y: fPos.y + 0.35, z: fPos.z + 0.05 });
  await tap(page, 'right', 'trigger');
  const trainBefore = (await state(page)).resources.shard;
  await pokeWrist(page, 'train.courier');
  snap = await state(page);
  const foundry = snap.buildings.find((building) => building.owner === 0 && building.kind === 'foundry');
  expect(foundry?.queue.includes('courier') || snap.resources.shard < trainBefore || snap.toasts.length > 0).toBe(true);

  await pokeWrist(page, 'menu.toggle');
  snap = await state(page);
  expect(snap.menu.open).toBe(true);
  expect(snap.context).toBe('menu');
  const order = playerUnits(snap).find((item) => item.id === unit.id)?.hold;
  await page.keyboard.press('4');
  await frames(page, 2);
  expect(playerUnits(await state(page)).find((item) => item.id === unit.id)?.hold).toBe(order);
  await pokeMenu(page, 'close');
  expect((await state(page)).menu.open).toBe(false);
});

async function pokeWrist(page: import('@playwright/test').Page, id: string): Promise<void> {
  const snap = await state(page);
  const button = snap.wristButtons.find((item) => item.id === id);
  expect(button, id).toBeTruthy();
  const eye = {
    x: button!.position[0] + button!.normal[0] * 0.16,
    y: button!.position[1] + button!.normal[1] * 0.16,
    z: button!.position[2] + button!.normal[2] * 0.16,
  };
  const target = { x: button!.position[0], y: button!.position[1], z: button!.position[2] };
  await aim(page, 'right', target, eye);
  await tap(page, 'right', 'trigger');
}

async function pokeWristWithTremor(page: import('@playwright/test').Page, id: string): Promise<void> {
  const snap = await state(page);
  const button = snap.wristButtons.find((item) => item.id === id);
  expect(button, id).toBeTruthy();
  const eye = {
    x: button!.position[0] + button!.normal[0] * 0.16,
    y: button!.position[1] + button!.normal[1] * 0.16,
    z: button!.position[2] + button!.normal[2] * 0.16,
  };
  await aim(page, 'right', { x: button!.position[0], y: button!.position[1], z: button!.position[2] }, eye);
  await page.evaluate(() => window.__iwer?.controllers.right?.updateButtonValue('trigger', 1));
  await frames(page, 2);
  await aim(page, 'right', { x: button!.position[0] + 0.012, y: button!.position[1] - 0.008, z: button!.position[2] }, eye);
  await frames(page, 2);
  await page.evaluate(() => window.__iwer?.controllers.right?.updateButtonValue('trigger', 0));
  await frames(page, 3);
}

async function pokeMenu(page: import('@playwright/test').Page, id: string): Promise<void> {
  const snap = await state(page);
  const button = snap.menuButtons.find((item) => item.id === id);
  expect(button, id).toBeTruthy();
  const eye = {
    x: button!.position[0] + button!.normal[0] * 0.2,
    y: button!.position[1] + button!.normal[1] * 0.2,
    z: button!.position[2] + button!.normal[2] * 0.2,
  };
  await aim(page, 'right', { x: button!.position[0], y: button!.position[1], z: button!.position[2] }, eye);
  await tap(page, 'right', 'trigger');
}
