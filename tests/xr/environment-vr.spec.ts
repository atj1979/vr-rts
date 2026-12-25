import { expect, test } from '@playwright/test';
import { aim, enterVr, frames, openGame, state, tap } from './support.ts';

test.use({ video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 1280, height: 720 } } });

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
  await frames(page, 4);
}

test('vr environment: orbital skybox, ice sheet, distance LOD upgrade & micro-scatter in Trench Zoom', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await openGame(page, true, 'match&harness=1&pauseAi=1&reveal=1&map=frost-rift');
  await enterVr(page);
  await frames(page, 8);
  const overview = await state(page);
  expect(overview.env?.biome).toBe('frost-rift');
  expect(overview.env?.hasSkyDome).toBe(true);
  expect(overview.env?.surfaceFloorKind).toBe('ice');
  expect(overview.env?.chamberVisible).toBe(true);
  // WebXR stereo renders 2 eyes + ?reveal=1 shows every entity simultaneously
  expect(overview.perf?.calls ?? 999).toBeLessThan(620);

  // Enter VR Trench-Level Zoom -> hides dark Command Chamber pillars, upgrades nearby buildings to lod0 & activates micro-scatter
  await pokeWrist(page, 'camera.trench');
  await frames(page, 26);
  const trench = await state(page);
  expect(trench.env?.chamberVisible).toBe(false);
  expect(trench.env?.lod0Buildings ?? 0).toBeGreaterThan(0);
  expect(trench.env?.microScatterCount ?? 0).toBeGreaterThan(0);
  expect(trench.perf?.calls ?? 999).toBeLessThan(620);
  expect(errors).toEqual([]);
});
