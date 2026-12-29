import { expect, test } from '@playwright/test';
import { MAP_PRESETS } from '../../src/ui/settings.ts';
import { enterVr, frames, state } from './support.ts';

async function stepToShard(page: import('@playwright/test').Page, name: string): Promise<void> {
  for (let i = 0; i < MAP_PRESETS.length + 1; i++) {
    const label = (await page.getByTestId('skirmish-shard-value').textContent())?.trim();
    if (label === name) return;
    await page.getByTestId('skirmish-shard-next').click();
  }
  throw new Error(`Could not find shard ${name}`);
}

test('command-slate menu, skirmish setup, quick drop, settings, and dedicated dev route', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/vr-rts/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'menu');

  // Level 1 Title Deck shows 2x2 beveled tiles: Quick Drop, Campaign, Skirmish, Settings
  await expect(page.getByTestId('menu-quickstart')).toBeVisible();
  await expect(page.getByTestId('menu-campaign')).toBeVisible();
  await expect(page.getByTestId('menu-maps')).toBeVisible();
  await expect(page.getByTestId('menu-settings')).toBeVisible();
  await expect(page.getByTestId('menu-sandbox')).toBeVisible();

  // Level 2 Skirmish Setup uses steppers for Shard, Difficulty, AI Style, Rival + seed + Launch Drop
  await page.getByTestId('menu-maps').click();
  await expect(page.getByTestId('skirmish-shard-value')).toBeVisible();
  await expect(page.getByTestId('skirmish-diff-value')).toBeVisible();
  await expect(page.getByTestId('skirmish-ai-value')).toBeVisible();
  await expect(page.getByTestId('skirmish-rival-value')).toBeVisible();
  await expect(page.getByTestId('maps-new-seed')).toBeVisible();
  await stepToShard(page, 'Sandbox (No Enemy)');
  await page.getByTestId('skirmish-launch').click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'match');
  let snap = await state(page);
  expect(snap.mapId).toBe('sandbox-mesa');
  expect(snap.buildings.filter((b) => b.owner === 1).length).toBe(0);
  expect(snap.orders.filter((u) => u.owner === 1).length).toBe(0);
  expect(snap.winner).toBeNull();

  // Tabletop pause button toggles cleanly
  await expect(page.getByTestId('match-pause')).toHaveText('Pause');
  await page.getByTestId('match-pause').click();
  await expect(page.getByTestId('match-pause')).toHaveText(/Resume/);
  await page.getByTestId('match-pause').click();
  await expect(page.getByTestId('match-pause')).toHaveText('Pause');

  // Launch Twin Pylon Shard from Skirmish Setup & verify deterministic seed
  await page.goto('/vr-rts/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'menu');
  await page.getByTestId('menu-maps').click();
  await stepToShard(page, 'Twin Pylon Shard');
  await page.getByTestId('skirmish-launch').click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'match');
  snap = await state(page);
  expect(snap.mapName).toBe('Twin Pylon Shard');
  expect(snap.mapId).toBe('twin-spires');
  expect(snap.seed).toBe(2401);

  // Quick Drop picks a skirmish map from the preset list and starts immediately
  await page.goto('/vr-rts/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'menu');
  await page.getByTestId('menu-quickstart').click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'match');
  snap = await state(page);
  expect(MAP_PRESETS.map((m) => m.seed)).toContain(snap.seed);
  expect(snap.mapId).not.toBe('sandbox-mesa');

  // FPS badge & Campaign Trial I objective checklist
  await page.goto('/vr-rts/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'menu');
  await expect(page.getByTestId('fps-badge')).toBeVisible();
  await expect(page.getByTestId('fps-badge')).toHaveText(/\d+\s*FPS.*\d+dc/, { timeout: 5_000 });
  const perfSnap = await page.evaluate(() => (window.__glassreach?.getState?.() as { perf?: { calls: number; triangles: number } })?.perf);
  expect(perfSnap?.calls ?? 0).toBeGreaterThan(0);
  expect(perfSnap?.calls ?? 999).toBeLessThan(200);
  await page.getByTestId('menu-campaign').click();
  await expect(page.getByTestId('campaign-trial-1')).toBeVisible();
  await page.getByTestId('campaign-trial-1').click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'match');
  await expect(page.getByTestId('trial-objectives')).toBeVisible();
  await expect(page.getByTestId('trial-objectives').locator('li')).toHaveCount(3);
  await expect(page.getByTestId('trial-objectives')).toContainText('Complete 1 Command Rig workshop job');
  await expect(page.getByTestId('trial-objectives')).toContainText('Construct an Armory');
  await expect(page.getByTestId('trial-objectives')).toContainText('Defeat the Varn Brood');
  await expect(page.getByTestId('fps-badge')).toBeVisible();

  // Settings Hub -> Audio & Feel / VR & Camera -> corner Dev Tools button
  await page.goto('/vr-rts/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'menu');
  await page.getByTestId('menu-settings').click();
  await page.getByTestId('settings-audio').click();
  await expect(page.getByTestId('settings-mute')).toBeVisible();
  await page.getByTestId('livery-next').click();
  await page.getByTestId('settings-mute').check();
  await page.getByTestId('audio-done').click();

  await page.getByTestId('settings-vrcam').click();
  await page.getByTestId('cam-speed-fast').click();
  await page.getByTestId('vrcam-done').click();

  await page.getByTestId('settings-dev').click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'dev');
  await expect(page.getByTestId('dev-menu')).toBeVisible();
  await expect(page.getByTestId('fps-badge')).toBeVisible();

  // Hop directly into Armory Assemble Lance drill without building placement
  await page.getByTestId('dev-train-armory-assemble').click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'sandbox');
  await expect(page.getByTestId('fps-badge')).toBeVisible();
  snap = await state(page);
  expect(snap.trainingPhase).toBe('intro');
  expect(snap.training?.sceneId).toBe('armory-assemble');
  await expect(page.locator('#stocks')).toBeHidden();
  await expect(page.locator('#scene-start')).toBeVisible();

  // Start the drill, then return straight back to Dev Tools
  await page.locator('#scene-start').click();
  await expect.poll(async () => (await state(page)).trainingPhase).toBe('training');
  await page.getByTestId('sandbox-dev').click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'dev');

  // Gallery reachable from Dev Tools and returns to Dev Tools cleanly
  await page.getByTestId('dev-gallery').click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'gallery');
  await expect(page.getByTestId('fps-badge')).toBeVisible();
  await page.getByTestId('gallery-dev').click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'dev');

  // Debug skirmish launch applies custom seed & starts match
  await page.getByTestId('dev-seed').fill('2026');
  await page.getByTestId('dev-launch-match').click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'match');
  await expect(page.getByTestId('fps-badge')).toBeVisible();
  snap = await state(page);
  expect(snap.buildings.length).toBeGreaterThanOrEqual(2);

  // Dedicated Developer Menu route (/vr-rts/dev/ and /vr-rts/#/dev) loads directly into dev tools
  await page.goto('/vr-rts/dev/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'dev');
  await expect(page.getByTestId('dev-menu')).toBeVisible();

  await page.goto('/vr-rts/#/dev', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'dev');
  await expect(page.getByTestId('dev-menu')).toBeVisible();

  // URL deep-link straight into freeplay + skipIntro training sandbox
  await page.goto('/vr-rts/?train=foundry-cylinder&freeplay=1&skipIntro=1&iwer=1', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'sandbox');
  snap = await state(page);
  expect(snap.training?.sceneId).toBe('foundry-cylinder');
  expect(snap.trainingPhase).toBe('training');
  await enterVr(page);
  await expect.poll(async () => (await state(page)).training?.anchor, { timeout: 15_000 }).toBe('vr');
  await frames(page, 4);
  expect(errors).toEqual([]);
});
