import { expect, test } from '@playwright/test';
import { frames, state } from './support.ts';

test.use({
  viewport: { width: 1280, height: 720 },
  video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 1280, height: 720 } },
});

const ACTIVE_CARD = '.menu:not(.hidden) .slate-card, .controls-menu:not(.hidden) .slate-card';

async function assertNoScroll(page: import('@playwright/test').Page, label: string): Promise<void> {
  const card = page.locator(ACTIVE_CARD).first();
  await expect(card, label).toBeVisible();
  const metrics = await card.evaluate((el) => ({
    sh: el.scrollHeight,
    ch: el.clientHeight,
    sw: el.scrollWidth,
    cw: el.clientWidth,
  }));
  expect(metrics.sh, `${label} vertical scroll`).toBeLessThanOrEqual(metrics.ch + 2);
  expect(metrics.sw, `${label} horizontal scroll`).toBeLessThanOrEqual(metrics.cw + 2);
}

async function dragSlider(
  page: import('@playwright/test').Page,
  sliderTestId: string,
  readoutTestId: string,
  label: string,
): Promise<void> {
  const slider = page.locator(ACTIVE_CARD).locator(`[data-testid="${sliderTestId}"]`).first();
  const readout = page.locator(ACTIVE_CARD).locator(`[data-testid="${readoutTestId}"]`).first();
  await expect(slider, `${label} slider visible`).toBeVisible();
  const box = await slider.boundingBox();
  expect(box, `${label} bounding box`).toBeTruthy();
  const cy = box!.y + box!.height / 2;

  await slider.evaluate((el) => {
    (window as unknown as Record<string, unknown>).__dragSliderRef = el;
  });

  await page.mouse.move(box!.x + box!.width * 0.15, cy);
  await page.mouse.down();
  const vStart = Number(await slider.inputValue());

  const stops = [0.35, 0.55, 0.75, 0.90];
  let sameNode = true;
  let connected = true;
  for (const frac of stops) {
    await page.mouse.move(box!.x + box!.width * frac, cy, { steps: 4 });
    const check = await slider.evaluate((el) => ({
      connected: el.isConnected,
      same: (window as unknown as Record<string, unknown>).__dragSliderRef === el,
    }));
    if (!check.connected) connected = false;
    if (!check.same) sameNode = false;
  }
  await page.mouse.up();

  const vEnd = Number(await slider.inputValue());
  const readoutText = (await readout.textContent())?.trim() ?? '';
  expect(connected, `${label}: slider stayed connected throughout drag`).toBe(true);
  expect(sameNode, `${label}: exact same <input> DOM node survived drag`).toBe(true);
  expect(vEnd, `${label}: drag advanced slider past initial click (${vStart} -> ${vEnd})`).toBeGreaterThan(vStart);
  expect(readoutText, `${label}: readout reflects final value ${vEnd}`).toContain(String(vEnd));
}

test('desktop command-slate menu redesign: 4-level tree, zero scroll, paged remap', async ({ page }) => {
  await page.goto('/vr-rts/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'menu');

  // L1 Title Deck (2x2 tiles + full-width Sandbox tile, single focal primary)
  await assertNoScroll(page, 'Title Deck');
  await expect(page.locator(ACTIVE_CARD).locator('.slate-grid .slate-tile')).toHaveCount(5);
  await expect(page.locator(ACTIVE_CARD).locator('.primary')).toHaveCount(1);
  await frames(page, 4);

  // Main Menu -> Settings -> Controls -> Remap Keys (previously broken because ControlsMenu was mounted inside hidden hud.root)
  await page.getByTestId('menu-settings').click();
  await assertNoScroll(page, 'Main Menu Settings');
  await page.getByTestId('settings-controls').click();
  await expect(page.getByTestId('controls-menu')).toBeVisible();
  await expect(page.getByTestId('controls-remap')).toBeVisible();
  await assertNoScroll(page, 'Main Menu Controls');
  await frames(page, 3);
  await page.getByTestId('controls-remap').click();
  await assertNoScroll(page, 'Main Menu Remap Keys');
  await expect(page.locator('[data-testid="action-list"] > button')).toHaveCount(4);
  await frames(page, 3);
  await page.getByTestId('remap-back').click();
  await page.getByTestId('controls-back').click();
  await expect(page.getByTestId('controls-menu')).toBeHidden();
  await page.getByTestId('settings-audio').click();
  await dragSlider(page, 'settings-volume', 'volume-readout', 'Title Audio Volume');
  await page.getByTestId('audio-done').click();
  await page.getByTestId('settings-vrcam').click();
  await dragSlider(page, 'settings-ring-smoothness', 'ring-smoothness-readout', 'Title Ring Detail');
  await page.getByTestId('vrcam-done').click();
  await page.getByTestId('settings-back').click();
  await assertNoScroll(page, 'Title Deck After Controls');

  // L2 Campaign (5 trials visible, no scroll)
  await page.getByTestId('menu-campaign').click();
  await assertNoScroll(page, 'Campaign');
  await expect(page.locator(ACTIVE_CARD).locator('.slate-trial')).toHaveCount(6);
  await expect(page.locator(ACTIVE_CARD).locator('.primary')).toHaveCount(1);
  await frames(page, 4);
  await page.getByTestId('menu-back').click();

  // L2 Skirmish Setup (steppers + Launch Drop)
  await page.getByTestId('menu-maps').click();
  await assertNoScroll(page, 'Skirmish Setup');
  await expect(page.locator(ACTIVE_CARD).locator('.primary')).toHaveCount(1);
  await page.getByTestId('skirmish-shard-next').click();
  await page.getByTestId('skirmish-diff-next').click();
  await page.getByTestId('skirmish-rival-next').click();
  await frames(page, 4);
  await page.getByTestId('skirmish-launch').click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'match');
  await frames(page, 4);

  // L1 Pause Deck (2x2 tiles)
  await page.getByTestId('open-controls').click();
  await assertNoScroll(page, 'Pause Deck');
  await expect(page.locator(ACTIVE_CARD).locator('.slate-grid .slate-tile')).toHaveCount(4);
  await expect(page.locator(ACTIVE_CARD).locator('.primary')).toHaveCount(1);
  await frames(page, 4);

  // L2 Settings Hub (2x2 tiles + corner Dev icon)
  await page.getByTestId('pause-settings').click();
  await assertNoScroll(page, 'Settings Hub');
  await expect(page.getByTestId('settings-dev')).toBeVisible();
  await expect(page.locator(ACTIVE_CARD).locator('.slate-grid .slate-tile')).toHaveCount(4);
  await frames(page, 4);

  // L3 Audio & Feel
  await page.getByTestId('settings-audio').click();
  await assertNoScroll(page, 'Audio & Feel');
  await dragSlider(page, 'settings-volume', 'volume-readout', 'Pause Audio Volume');
  await frames(page, 3);
  await page.getByTestId('audio-done').click();

  // L3 VR & Camera
  await page.getByTestId('settings-vrcam').click();
  await assertNoScroll(page, 'VR & Camera');
  await dragSlider(page, 'settings-ring-smoothness', 'ring-smoothness-readout', 'Pause Ring Detail');
  await frames(page, 3);
  await page.getByTestId('vrcam-done').click();

  // L3 Controls
  await page.getByTestId('settings-controls').click();
  await assertNoScroll(page, 'Controls');
  await expect(page.getByTestId('controls-remap')).toBeVisible();
  await frames(page, 3);

  // L4 Remap Keys (4 rows per page, Prev/Next paging)
  await page.getByTestId('controls-remap').click();
  await assertNoScroll(page, 'Remap Keys Page 1');
  await expect(page.locator('[data-testid="action-list"] > button')).toHaveCount(4);
  await expect(page.getByTestId('remap-page')).toContainText('Page 1 /');
  await frames(page, 4);
  await page.getByTestId('remap-next').click();
  await assertNoScroll(page, 'Remap Keys Page 2');
  await expect(page.getByTestId('remap-page')).toContainText('Page 2 /');
  await expect(page.locator('[data-testid="action-list"] > button')).toHaveCount(4);
  await frames(page, 4);

  // Exit to Title Deck via Escape unwind
  await page.getByTestId('remap-back').click();
  await page.getByTestId('controls-back').click();
  await page.getByTestId('settings-back').click();
  await page.getByTestId('menu-main').click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'menu');
  expect((await state(page)).mode).toBe('menu');
});
