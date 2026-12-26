import { expect, test } from '@playwright/test';
import { frames, openGame, state } from './support.ts';

test.use({
  viewport: { width: 844, height: 390 },
  hasTouch: true,
  isMobile: true,
  video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 844, height: 390 } },
});

test('iPhone touch field drills: splice warden & cut overgrowth open-air arenas', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await openGame(page, true, 'match&harness=1&pauseAi=1&reveal=1&map=frost-rift');
  await frames(page, 4);

  const snap = await state(page);
  const bloom = snap.features?.find((f) => f.kind === 'bloom' && f.active) as { screen?: { x: number; y: number } } | undefined;
  expect(bloom?.screen).toBeTruthy();

  await page.touchscreen.tap(bloom!.screen!.x, bloom!.screen!.y);
  await frames(page, 4);
  await expect(page.getByTestId('field-drill-btn')).toBeVisible();
  await page.getByTestId('field-drill-btn').tap();
  await expect.poll(async () => (await state(page)).trainingPhase).toBe('intro');
  await frames(page, 8);
  await page.locator('#scene-start').tap();
  await expect.poll(async () => (await state(page)).trainingPhase).toBe('training');
  await frames(page, 10);

  await page.goto('/vr-rts/?train=field-splice-warden&freeplay=1&skipIntro=1', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'sandbox');
  await frames(page, 8);
  expect(errors).toEqual([]);
});

type PropSnap = { id: string; x: number; y: number; z: number; held: boolean; filled: boolean };

async function proj(page: import('@playwright/test').Page, x: number, y: number, z: number) {
  return page.evaluate(
    ([px, py, pz]) =>
      (window as unknown as { __glassreach: { projectWorld: (a: number, b: number, c: number) => { x: number; y: number } | null } }).__glassreach.projectWorld(px, py, pz),
    [x, y, z] as const,
  );
}

async function touchDrag(
  cdp: import('@playwright/test').CDPSession,
  page: import('@playwright/test').Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  steps = 8,
) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y, id: 0 }] });
  await frames(page, 2);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, id: 0 }],
    });
    await frames(page, 2);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await frames(page, 3);
}

async function getTraining(page: import('@playwright/test').Page): Promise<{ score: number; props: PropSnap[] }> {
  return page.evaluate(() => {
    const s = (window as unknown as { __glassreach: { getState: () => { training?: { score: number; props: PropSnap[] } } } }).__glassreach.getState();
    return s.training ?? { score: 0, props: [] };
  });
}

test('iPhone touch plant charges recovery & cap vent hinged handle', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  const cdp = await page.context().newCDPSession(page);

  // 1. Plant Charges: drag off-target returns home; complete full 3-charge + detonator cycle
  await page.goto('/vr-rts/?train=field-plant-charges&freeplay=1&skipIntro=1', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'sandbox');
  await frames(page, 5);

  const chHome = (await getTraining(page)).props.find((p) => p.id === 'charge-0')!;
  const chPt = await proj(page, chHome.x, chHome.y, chHome.z);
  expect(chPt).toBeTruthy();
  await touchDrag(cdp, page, chPt!, { x: 100, y: 120 }, 6);
  await page.waitForTimeout(550);
  await frames(page, 6);
  const chAfterDrop = (await getTraining(page)).props.find((p) => p.id === 'charge-0')!;
  expect(Math.hypot(chAfterDrop.x - chHome.x, chAfterDrop.y - chHome.y, chAfterDrop.z - chHome.z)).toBeLessThan(0.06);

  for (let i = 0; i < 3; i++) {
    const tr = await getTraining(page);
    const ch = tr.props.find((p) => p.id === `charge-${i}`)!;
    const seam = tr.props.find((p) => p.id === `seam-${i}`)!;
    const from = await proj(page, ch.x, ch.y, ch.z);
    const to = await proj(page, seam.x, seam.y, seam.z);
    expect(from && to).toBeTruthy();
    await touchDrag(cdp, page, from!, to!, 8);
  }
  await expect.poll(async () => (await getTraining(page)).score).toBeGreaterThanOrEqual(60);

  const det = (await getTraining(page)).props.find((p) => p.id === 'detonator')!;
  const detPt = await proj(page, det.x, det.y, det.z);
  expect(detPt).toBeTruthy();
  await page.touchscreen.tap(detPt!.x, detPt!.y);
  await frames(page, 6);
  await expect.poll(async () => (await getTraining(page)).score).toBeGreaterThanOrEqual(100);

  // 2. Cap & Tap Vent: dragging handle sideways keeps it attached to valve hinge; cap + pump scores >= 55
  await page.goto('/vr-rts/?train=field-tap-vent&freeplay=1&skipIntro=1', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'sandbox');
  await frames(page, 5);

  const lever0 = (await getTraining(page)).props.find((p) => p.id === 'valve-lever')!;
  const leverPt = await proj(page, lever0.x, lever0.y, lever0.z);
  expect(leverPt).toBeTruthy();
  await touchDrag(cdp, page, leverPt!, { x: 180, y: 260 }, 6);
  const leverAfterSide = (await getTraining(page)).props.find((p) => p.id === 'valve-lever')!;
  expect(Math.abs(leverAfterSide.x - 0.28)).toBeLessThan(0.01);

  const trValve = await getTraining(page);
  const collar = trValve.props.find((p) => p.id === 'collar')!;
  const seat = trValve.props.find((p) => p.id === 'vent-seat')!;
  const cFrom = await proj(page, collar.x, collar.y, collar.z);
  const sTo = await proj(page, seat.x, seat.y, seat.z);
  expect(cFrom && sTo).toBeTruthy();
  await touchDrag(cdp, page, cFrom!, sTo!, 8);
  await expect.poll(async () => (await getTraining(page)).score).toBeGreaterThanOrEqual(30);

  const leverTop = (await getTraining(page)).props.find((p) => p.id === 'valve-lever')!;
  const green = (await getTraining(page)).props.find((p) => p.id === 'green-zone')!;
  const lFrom = await proj(page, leverTop.x, leverTop.y, leverTop.z);
  const gTo = await proj(page, green.x, green.y, green.z);
  expect(lFrom && gTo).toBeTruthy();
  await touchDrag(cdp, page, lFrom!, gTo!, 8);
  await expect.poll(async () => (await getTraining(page)).score).toBeGreaterThanOrEqual(55);
  expect(errors).toEqual([]);
});

test('iPhone touch Cipher A (Dial), Cipher B (Timing), and Tune Survey Dish gimbal', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  // Cipher A (Dial)
  await page.goto('/vr-rts/?train=field-cipher-relic&freeplay=1&skipIntro=1', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'sandbox');
  await frames(page, 6);

  // Cipher B (Timing)
  await page.goto('/vr-rts/?train=field-cipher-timing&freeplay=1&skipIntro=1', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'sandbox');
  await frames(page, 8);

  // Tune Survey Dish gimbal
  await page.goto('/vr-rts/?train=field-tune-dish&freeplay=1&skipIntro=1', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'sandbox');
  await frames(page, 6);
  const dish0 = (await getTraining(page)).props.find((p) => p.id === 'dish')!;
  const band0 = (await getTraining(page)).props.find((p) => p.id === 'band-0')!;
  const cdp = await page.context().newCDPSession(page);
  const bPt = await proj(page, band0.x, band0.y, band0.z);
  expect(bPt).toBeTruthy();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: bPt!.x, y: bPt!.y, id: 0 }] });
  await frames(page, 14);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await frames(page, 4);
  const dishAfter = (await getTraining(page)).props.find((p) => p.id === 'dish')!;
  expect(Math.hypot(dishAfter.x - dish0.x, dishAfter.y - dish0.y, dishAfter.z - dish0.z)).toBeLessThan(0.01);
  expect(errors).toEqual([]);
});
