import { expect, test } from '@playwright/test';
import { aim, enterVr, frames, state, tap } from './support.ts';

test.use({ video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 1280, height: 720 } } });

async function pokeFront(page: import('@playwright/test').Page, id: string): Promise<void> {
  const snap = await state(page);
  const btn = snap.frontButtons?.find((b) => b.id === id);
  expect(btn, `front button ${id}`).toBeTruthy();
  const eye = {
    x: btn!.position[0] + btn!.normal[0] * 0.25,
    y: btn!.position[1] + btn!.normal[1] * 0.25,
    z: btn!.position[2] + btn!.normal[2] * 0.25,
  };
  await aim(page, 'right', { x: btn!.position[0], y: btn!.position[1], z: btn!.position[2] }, eye);
  await tap(page, 'right', 'trigger');
  await frames(page, 3);
}

async function pokePanel(page: import('@playwright/test').Page, id: string): Promise<void> {
  const snap = await state(page);
  const btn = snap.menuButtons.find((b) => b.id === id);
  expect(btn, `panel button ${id}`).toBeTruthy();
  const eye = {
    x: btn!.position[0] + btn!.normal[0] * 0.22,
    y: btn!.position[1] + btn!.normal[1] * 0.22,
    z: btn!.position[2] + btn!.normal[2] * 0.22,
  };
  await aim(page, 'right', { x: btn!.position[0], y: btn!.position[1], z: btn!.position[2] }, eye);
  await tap(page, 'right', 'trigger');
  await frames(page, 3);
}

async function pokeWrist(page: import('@playwright/test').Page, id: string): Promise<void> {
  const snap = await state(page);
  const btn = snap.wristButtons.find((b) => b.id === id);
  expect(btn, `wrist button ${id}`).toBeTruthy();
  const eye = {
    x: btn!.position[0] + btn!.normal[0] * 0.16,
    y: btn!.position[1] + btn!.normal[1] * 0.16,
    z: btn!.position[2] + btn!.normal[2] * 0.16,
  };
  await aim(page, 'right', { x: btn!.position[0], y: btn!.position[1], z: btn!.position[2] }, eye);
  await tap(page, 'right', 'trigger');
  await frames(page, 3);
}

test('vr command-slate menu: 2x2 Title Deck, Skirmish launch, Pause Deck, paged Remap Keys', async ({ page }) => {
  await page.goto('/vr-rts/tests/xr/harness.html', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'menu');
  await enterVr(page);
  await frames(page, 4);

  // Title Deck 2x2 VR tiles -> Settings -> Audio -> Done -> Back
  expect((await state(page)).frontButtons?.length).toBe(4);
  await pokeFront(page, 'home:settings');
  expect((await state(page)).frontView).toBe('settings');
  await pokeFront(page, 'set:audio');
  expect((await state(page)).frontView).toBe('settings-audio');
  await pokeFront(page, 'nav:settings');
  await pokeFront(page, 'nav:home');

  // Skirmish Setup -> Launch Drop
  await pokeFront(page, 'home:maps');
  expect((await state(page)).frontView).toBe('maps');
  await pokeFront(page, 'skirmish:launch');
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'match');
  await frames(page, 5);

  // In-match wrist Menu -> Pause Deck -> Settings -> Controls -> Remap Keys -> Back -> Resume
  await pokeWrist(page, 'menu.toggle');
  expect((await state(page)).menu.open).toBe(true);
  expect((await state(page)).menu.screen).toBe('pause');
  await pokePanel(page, 'nav:settings');
  expect((await state(page)).menu.screen).toBe('settings');
  await pokePanel(page, 'nav:controls');
  expect((await state(page)).menu.screen).toBe('controls');
  await pokePanel(page, 'nav:remap');
  expect((await state(page)).menu.screen).toBe('remap');
  expect((await state(page)).menuButtons.filter((b) => b.id.startsWith('bind:')).length).toBe(4);
  await pokePanel(page, 'page-next');
  expect((await state(page)).menu.page).toBe(1);
  await pokePanel(page, 'nav:controls');
  await pokePanel(page, 'nav:back');
  await pokePanel(page, 'nav:pause');
  await pokePanel(page, 'close');
  expect((await state(page)).menu.open).toBe(false);
});
