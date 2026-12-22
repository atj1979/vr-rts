import { expect, test } from '@playwright/test';
import { BUILDING_STATS } from '../../src/sim/defs.ts';
import { enterVr, frames, openGame, state } from './support.ts';

const QUERY = 'match&pauseAi=1&strike=1&nick=1';

test('desktop shows a glass crack on a wounded hall and courier', async ({ page }) => {
  await openGame(page, false, QUERY);
  let snap = await state(page);
  const foundry = snap.buildings.find((building) => building.owner === 0 && building.kind === 'foundry');
  const courier = snap.orders.find((unit) => unit.owner === 0 && unit.kind === 'courier' && (unit.hp ?? 99) < (unit.hpMax ?? 1));
  expect(foundry?.hp).toBeLessThan(BUILDING_STATS.foundry.hp);
  expect(courier?.hp).toBeLessThan(courier?.hpMax ?? 1);
  expect(snap.cracks).toBeGreaterThanOrEqual(2);
  const flare = snap.alerts?.[0];
  const hallShards = snap.cracksAt?.filter((shard) => shard.hall) ?? [];
  expect(hallShards.length).toBeGreaterThan(0);
  for (const shard of hallShards) {
    expect(Math.hypot(shard.x - flare!.x, shard.z - flare!.z)).toBeGreaterThan(0.55);
  }
  await page.waitForTimeout(1600);
  await page.getByTestId('alert-look').click();
  await frames(page, 4);
  await page.waitForTimeout(1400);
  await page.getByRole('button', { name: /^Command Rig/ }).click();
  await frames(page, 3);
  snap = await state(page);
  expect(snap.selection).toContain(foundry!.id);
  await expect(page.locator('#selection')).toContainText(String(Math.ceil(foundry!.hp)));
  await page.waitForTimeout(1600);
  snap = await state(page);
  expect(snap.cracks).toBeGreaterThanOrEqual(2);
});

test('vr keeps the glass crack on the mesa', async ({ page }) => {
  await openGame(page, true, `harness=1&${QUERY}`);
  await enterVr(page);
  const snap = await state(page);
  expect(snap.presenting).toBe(true);
  expect(snap.cracks).toBeGreaterThanOrEqual(2);
  const flare = snap.alerts?.[0];
  const hallShards = snap.cracksAt?.filter((shard) => shard.hall) ?? [];
  expect(hallShards.length).toBeGreaterThan(0);
  for (const shard of hallShards) {
    expect(Math.hypot(shard.x - flare!.x, shard.z - flare!.z)).toBeGreaterThan(0.55);
  }
  const foundry = snap.buildings.find((building) => building.owner === 0 && building.kind === 'foundry');
  expect(foundry?.hp).toBeLessThan(BUILDING_STATS.foundry.hp);
  await page.waitForTimeout(3200);
});
