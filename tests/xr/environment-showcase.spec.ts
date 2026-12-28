import { expect, test } from '@playwright/test';
import { frames, openGame, state } from './support.ts';

test.use({
  viewport: { width: 1280, height: 720 },
  video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 1280, height: 720 } },
});

const SHARDS: { id: string; floor: 'ice' | 'magma' | 'water' | null }[] = [
  { id: 'shattered-mesa', floor: null },
  { id: 'twin-spires', floor: null },
  { id: 'stepped-quarry', floor: null },
  { id: 'frost-rift', floor: 'ice' },
  { id: 'sun-basin', floor: 'magma' },
  { id: 'mirror-atoll', floor: 'water' },
];

for (const shard of SHARDS) {
  test(`desktop environment showcase: ${shard.id} overview + human-scale Trench Zoom`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await openGame(page, true, `match&harness=1&pauseAi=1&reveal=1&map=${shard.id}`);
    await frames(page, 5);
    const overview = await state(page);
    expect(overview.env?.biome).toBe(shard.id);
    expect(overview.env?.hasSkyDome).toBe(true);
    expect(overview.env?.surfaceFloorKind).toBe(shard.floor);
    // ?reveal=1 exposes every entity across the full 40x40 shard simultaneously
    expect(overview.perf?.calls ?? 999).toBeLessThan(380);

    // Toggle Trench-Level Zoom (human scale) -> micro-scatter & micro-detail shader fade in
    await page.keyboard.press('y');
    await frames(page, 22);
    const trench = await state(page);
    expect(trench.env?.microScatterCount ?? 0, `${shard.id} micro-scatter in trench`).toBeGreaterThan(0);
    expect(trench.env?.lod0Buildings ?? 0, `${shard.id} lod0 buildings in trench`).toBeGreaterThan(0);
    expect(trench.perf?.calls ?? 999, `${shard.id} draw calls in trench`).toBeLessThan(380);

    // Exit Trench Zoom back to overview cleanly
    await page.keyboard.press('y');
    await frames(page, 6);
    expect(errors).toEqual([]);
  });
}
