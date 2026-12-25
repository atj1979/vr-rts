import { expect, test } from '@playwright/test';
import { mouseTap, placeHall } from './drill-run.ts';
import { frames, openGame, state } from './support.ts';

test.use({ video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 1280, height: 720 } } });

const QUERY = 'match&harness=1&pauseAi=1&instantBuild=1&reveal=1';

test('desktop phase 4: Rail Barrage signature power and rewritten 5-trial campaign', async ({ page }) => {
  await openGame(page, true, QUERY);
  await placeHall(page, 'armory', mouseTap);

  // Lock Breach doctrine via lever -> unlocks Rail Barrage on R / Rail button
  await page.getByTestId('doctrine-lever').click();
  await frames(page, 3);
  expect((await state(page)).kiln).toBe('lance');
  await expect(page.getByTestId('doctrine-power')).toContainText('Rail');

  // Focus camera on rival Command Rig via the minimap so it sits center-frame clear of the topbar
  const box = await page.locator('#minimap').boundingBox();
  expect(box).toBeTruthy();
  const enemyRig = (await state(page)).buildings.find((b) => b.owner === 1 && b.kind === 'foundry');
  expect(enemyRig).toBeTruthy();
  await page.mouse.click(
    box!.x + ((enemyRig!.cx + 1.5) / 40) * box!.width,
    box!.y + ((enemyRig!.cz + 1.5) / 40) * box!.height,
  );
  await frames(page, 4);

  // Fire Rail Barrage onto the rival Command Rig
  await page.keyboard.press('r');
  await frames(page, 2);
  expect((await state(page)).doctrinePowerArmed).toBe(true);
  const rigNow = (await state(page)).buildings.find((b) => b.id === enemyRig!.id);
  expect(rigNow?.screen).toBeTruthy();
  const hpBefore = rigNow!.hp;
  await page.mouse.click(rigNow!.screen!.x, rigNow!.screen!.y);
  await frames(page, 8);
  expect((await state(page)).doctrinePowersCast).toBe(1);
  expect((await state(page)).buildings.find((b) => b.id === enemyRig!.id)!.hp).toBeLessThan(hpBefore);
  expect((await state(page)).toasts.some((t) => /Rail Barrage/i.test(t))).toBe(true);

  // Confirm rewritten 5-trial Shattered Frontier campaign on menu
  await page.goto('/vr-rts/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /campaign/i }).click();
  await expect(page.getByText('Trial I · First Landing')).toBeVisible();
  await expect(page.getByText('Trial III · Bridge the Shards')).toBeVisible();
  await expect(page.getByText('Trial IV · The Quarantine Wakes')).toBeVisible();
  await expect(page.getByText('Trial V · The Core Shard')).toBeVisible();
});
