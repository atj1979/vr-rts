import { expect, test } from '@playwright/test';
import {
  APPROVED_ARMORY_VERSION,
  APPROVED_COURIER_VERSION,
  APPROVED_DART_VERSION,
  APPROVED_FOUNDRY_VERSION,
  APPROVED_RAMPART_VERSION,
  APPROVED_WAYSTATION_VERSION,
} from '../../src/assets/approved.ts';

interface ButtonPoint {
  id: string;
  x: number;
  y: number;
  z: number;
}

interface GalleryState {
  mode: string;
  presenting: boolean;
  selectedId: string;
  version: string | null;
  clip: string;
  lastPoke: string | null;
  loadScale: number;
  grabbed: boolean;
  inspect: { x: number; y: number; z: number; yaw: number; pitch: number; scale: number };
  reviews: { verdict: string; version: string; assetId: string }[];
  buttons: ButtonPoint[];
}

test('gallery grab, version, gather, and approve', async ({ page }) => {
  test.setTimeout(180000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/vr-rts/?gallery&iwer=1', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'gallery');
  await page.waitForTimeout(1500);

  const enter = page.getByRole('button', { name: /enter vr/i });
  await enter.click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().presenting === true, undefined, { timeout: 20000 });
  await page.waitForTimeout(800);

  const before = await state(page);
  const right = await page.evaluate(() => window.__iwer?.controllers.right);
  expect(right, errors.join('\n')).toBeTruthy();

  await page.evaluate((pose) => {
    const hand = window.__iwer?.controllers.right;
    if (!hand) return;
    hand.quaternion.set(0, 0, 0, 1);
    hand.position.set(pose.x, pose.y, pose.z);
    hand.updateButtonValue('squeeze', 0);
  }, before.inspect);
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__iwer?.controllers.right?.updateButtonValue('squeeze', 1));
  await page.waitForTimeout(250);
  for (let step = 1; step <= 8; step++) {
    await page.evaluate(
      ({ pose, step }) => {
        const hand = window.__iwer?.controllers.right;
        hand?.position.set(pose.x + step * 0.04, pose.y + step * 0.01, pose.z);
      },
      { pose: before.inspect, step },
    );
    await page.waitForTimeout(180);
  }
  await page.evaluate(() => window.__iwer?.controllers.right?.updateButtonValue('squeeze', 0));
  await page.waitForTimeout(400);
  const grabbed = await state(page);
  expect(Math.abs(grabbed.inspect.x - before.inspect.x), JSON.stringify(grabbed.inspect)).toBeGreaterThan(0.05);
  expect(Math.abs(grabbed.inspect.yaw - before.inspect.yaw)).toBeGreaterThan(0.15);

  await poke(page, 'version:forge-b');
  await page.waitForTimeout(1200);
  const versioned = await state(page);
  expect(versioned.version).toBe('forge-b');
  expect(versioned.lastPoke).toBe('version:forge-b');

  await poke(page, 'clip:gather');
  await expect
    .poll(async () => (await state(page)).loadScale, { timeout: 12000, intervals: [200] })
    .toBeGreaterThan(0.5);
  const gathering = await state(page);
  expect(gathering.clip).toBe('gather');
  await page.waitForTimeout(600);

  await poke(page, 'approve');
  await page.waitForTimeout(1200);
  const approved = await state(page);
  expect(approved.reviews.length).toBeGreaterThan(0);
  const last = approved.reviews[approved.reviews.length - 1];
  expect(last.verdict).toBe('approve');
  expect(last.version).toBe('forge-b');
  expect(last.assetId).toBe('courier');

  await poke(page, 'unit:dart');
  await page.waitForTimeout(800);
  expect((await state(page)).version).toBe(APPROVED_DART_VERSION);
  expect((await state(page)).selectedId).toContain('dart');

  await poke(page, 'unit:rampart');
  await page.waitForTimeout(800);
  expect((await state(page)).version).toBe(APPROVED_RAMPART_VERSION);
  expect((await state(page)).selectedId).toContain('rampart');

  await poke(page, 'unit:foundry');
  await page.waitForTimeout(800);
  expect((await state(page)).version).toBe(APPROVED_FOUNDRY_VERSION);
  expect((await state(page)).selectedId).toContain('foundry');

  await poke(page, 'version:v2');
  await page.waitForTimeout(800);
  expect((await state(page)).version).toBe('v2');

  await poke(page, 'unit:armory');
  await page.waitForTimeout(800);
  expect((await state(page)).version).toBe(APPROVED_ARMORY_VERSION);
  expect((await state(page)).selectedId).toContain('armory');

  await poke(page, 'unit:waystation');
  await page.waitForTimeout(800);
  expect((await state(page)).version).toBe(APPROVED_WAYSTATION_VERSION);
  expect((await state(page)).selectedId).toContain('waystation');

  await poke(page, 'unit:courier');
  await page.waitForTimeout(800);
  expect((await state(page)).version).toBe(APPROVED_COURIER_VERSION);
  expect((await state(page)).selectedId).toContain('courier');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('desktop gallery returns to main menu via button and Esc', async ({ page }) => {
  await page.goto('/vr-rts/?gallery', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'gallery');
  const backBtn = page.getByTestId('gallery-menu');
  await expect(backBtn).toBeVisible();
  await backBtn.click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'menu');

  await page.goto('/vr-rts/?gallery', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'gallery');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'menu');
});

async function state(page: import('@playwright/test').Page): Promise<GalleryState> {
  return page.evaluate(() => window.__glassreach?.getState() as GalleryState);
}

async function poke(page: import('@playwright/test').Page, id: string): Promise<void> {
  const current = await state(page);
  const button = current.buttons.find((item) => item.id === id);
  expect(button, `missing poke button ${id}`).toBeTruthy();
  if (!button) return;
  await page.evaluate((point) => {
    const hand = window.__iwer?.controllers.right;
    if (!hand) return;
    hand.quaternion.set(0, 0, 0, 1);
    hand.position.set(point.x, point.y, point.z + 0.22);
    hand.updateButtonValue('trigger', 0);
  }, button);
  await page.waitForTimeout(200);
  await page.evaluate(() => window.__iwer?.controllers.right?.updateButtonValue('trigger', 1));
  await page.waitForTimeout(250);
  await page.evaluate(() => window.__iwer?.controllers.right?.updateButtonValue('trigger', 0));
  await page.waitForTimeout(200);
}

declare global {
  interface Window {
    __glassreach?: { getState: () => GalleryState & { mode: string; presenting?: boolean } };
    __iwer?: {
      controllers: {
        right?: {
          position: { set: (x: number, y: number, z: number) => void };
          quaternion: { set: (x: number, y: number, z: number, w: number) => void };
          updateButtonValue: (id: string, value: number) => void;
        };
      };
    };
  }
}
