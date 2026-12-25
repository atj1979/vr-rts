import { expect, test, type Page } from '@playwright/test';
import { advance, aim, enterVr, frames, mapToWorld, openGame, state, tap } from './support.ts';

test.use({ video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 1280, height: 720 } } });

const QUERY = 'match&harness=1&pauseAi=1&instantBuild=1&reveal=1&tunnel=1';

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

test('vr phase 3: wrist tether link, deck lean-under, nearest-hand tunnel rumble', async ({ page }) => {
  await openGame(page, true, QUERY);
  await enterVr(page);

  const wrist = (await state(page)).wristButtons;
  expect(wrist.some((b) => b.id === 'tether.bridge'), 'wrist missing Bridge').toBe(true);
  expect(wrist.some((b) => b.id === 'level.focus'), 'wrist missing Deck').toBe(true);

  // 1. Link tether bridge via wrist Bridge + ray trigger on Anchor A then Anchor B
  await pokeWrist(page, 'tether.bridge');
  await frames(page, 2);
  expect((await state(page)).tetherArmed).toBe(true);
  const b0 = (await state(page)).tethers?.[0];
  expect(b0?.worldA && b0?.worldB).toBeTruthy();
  await aim(page, 'right', b0!.worldA, { x: b0!.worldA.x, y: b0!.worldA.y + 0.35, z: b0!.worldA.z + 0.15 });
  await tap(page, 'right', 'trigger');
  await frames(page, 2);
  await aim(page, 'right', b0!.worldB, { x: b0!.worldB.x, y: b0!.worldB.y + 0.35, z: b0!.worldB.z + 0.15 });
  await tap(page, 'right', 'trigger');
  await frames(page, 4);
  expect((await state(page)).tethers?.[0]?.linked).toBe(true);

  // 2. Cycle wrist Deck button into 'under' (LEAN_UNDER exposes floating hull & glowing tunnel vein)
  await pokeWrist(page, 'level.focus');
  await pokeWrist(page, 'level.focus');
  await pokeWrist(page, 'level.focus');
  await frames(page, 10);
  expect((await state(page)).deckFocus).toBe('under');
  expect((await state(page)).table.lean ?? 0).toBeLessThan(-0.8);

  // 3. Position RIGHT hand directly near the active Brood tunnel & verify nearest-hand haptic rumble
  const tunnel = (await state(page)).tunnels?.[0];
  expect(tunnel?.active).toBe(true);
  const tWorld = mapToWorld((await state(page)).table, tunnel!.x, 0.2, tunnel!.z);
  await aim(page, 'left', { x: -0.9, y: 1.4, z: 0.2 }, { x: -0.9, y: 1.4, z: 0.4 });
  await aim(page, 'right', tWorld, { x: tWorld.x, y: tWorld.y + 0.08, z: tWorld.z + 0.08 });
  await expect
    .poll(async () => (await state(page)).haptics?.last, { timeout: 6_000 })
    .toMatchObject({ reason: 'tunnel', hand: 'right' });

  // Return to full shard view and advance tunnel to breach
  await pokeWrist(page, 'level.focus');
  await frames(page, 4);
  const enemyBefore = (await state(page)).orders.filter((u) => u.owner === 1 && u.kind !== 'courier').length;
  await advance(page, 13);
  await frames(page, 4);
  expect((await state(page)).orders.filter((u) => u.owner === 1 && u.kind !== 'courier').length).toBeGreaterThanOrEqual(enemyBefore + 2);
});
