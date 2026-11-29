import { copyFile, mkdir } from 'node:fs/promises';
import { expect, test, type Page } from 'playwright-webxr';

declare global {
  interface Window {
    __glassreach?: {
      getState: () => {
        ready: boolean;
        mode: string;
        pauseMatch: boolean;
        selected: number[];
        buildings: { id: number; kind: string; owner: number; finished: boolean; screen: { x: number; y: number } | null }[];
        pads: { kind: string; screen: { x: number; y: number } | null }[];
        training: {
          anchor: string;
          sceneId: string;
          score: number;
          buildingId: number;
          remaining: number;
          duration: number;
          phase: string;
          started: boolean;
          showExample: boolean;
          exampleVisible: boolean;
          buttons: { id: string; x: number; y: number; z: number }[];
          props: { role: string; primary: boolean; held: boolean; x: number; y: number; z: number }[];
        } | null;
        hands: { hand: string; x: number; y: number; z: number }[];
        boosts: { buildingId: number; magnitude: number; remaining: number }[];
      };
    };
  }
}

/**
 * Proof for one scene per hall. IWER (via playwright-webxr) emulates a Quest 3.
 * The drill clock is shortened with ?harness=1 so the recording stays under 20s.
 * Scoring and the boost use the same rules as a full minute.
 */

const QUERY = '/vr-rts/?harness=1&trainingSeconds=5&clockOnVr=1&instantBuild=1';

test('foundry pour molds', async ({ page, xr }) => {
  await runScene(page, xr, { kind: 'foundry', sceneId: 'foundry-pour', persist: true });
  await saveProof(page, 'foundry-pour');
});

test('armory fit lances', async ({ page, xr }) => {
  await runScene(page, xr, { kind: 'armory', sceneId: 'armory-lance', place: true });
  await saveProof(page, 'armory-lance');
});

test('waystation shelve crates', async ({ page, xr }) => {
  await runScene(page, xr, { kind: 'waystation', sceneId: 'waystation-crates', place: true });
  await saveProof(page, 'waystation-crates');
});

async function saveProof(page: Page, name: string): Promise<void> {
  const video = page.video();
  await page.close();
  if (!video) throw new Error('no proof video');
  await mkdir('tests/xr/artifacts', { recursive: true });
  const source = await video.path();
  await copyFile(source, `tests/xr/artifacts/${name}.webm`);
}

async function runScene(
  page: Page,
  xr: {
    enterVR: () => Promise<unknown>;
    setGripPose: (hand: 'left' | 'right', pose: { position: number[] }) => Promise<unknown>;
    setControllerPose: (hand: 'left' | 'right', pose: { position: number[]; quaternion?: number[] }) => Promise<unknown>;
    pressButton: (hand: 'left' | 'right', id: string) => Promise<unknown>;
    waitForFrames: (count: number) => Promise<unknown>;
    drag: (
      hand: 'left' | 'right',
      opts: { from: number[]; to: number[]; space: 'grip'; ms: number; steps: number },
    ) => Promise<unknown>;
  },
  job: { kind: 'foundry' | 'armory' | 'waystation'; sceneId: string; place?: boolean; persist?: boolean },
): Promise<void> {
  const started = Date.now();
  await page.goto(QUERY);
  await page.waitForFunction(() => window.__glassreach?.getState().ready);
  await page.evaluate(() => localStorage.removeItem('glassreach.showExample'));
  await page.waitForTimeout(250);
  if (job.place) await placeHall(page, job.kind);
  await openScene(page, job.kind, job.sceneId);
  await page.waitForTimeout(400);
  await assertIntroFrozen(page, true);
  if (job.persist) {
    await page.locator('#example-toggle').click();
    await assertIntroFrozen(page, false);
    const stored = await page.evaluate(() => localStorage.getItem('glassreach.showExample'));
    expect(stored).toBe('0');
    await page.keyboard.press('Escape');
    await expect.poll(async () => page.evaluate(() => window.__glassreach?.getState().mode)).toBe('table');
    await openScene(page, job.kind, job.sceneId);
    await assertIntroFrozen(page, false);
    await page.locator('#example-toggle').click();
    await assertIntroFrozen(page, true);
  }
  await xr.enterVR();
  await expect.poll(async () => page.evaluate(() => window.__glassreach?.getState().training?.anchor), { timeout: 15_000 }).toBe('vr');
  await page.waitForTimeout(700);
  await assertIntroFrozen(page, true);
  await pokeControl(page, xr, 'toggle');
  await assertIntroFrozen(page, false);
  await pokeControl(page, xr, 'start');
  await expect.poll(async () => page.evaluate(() => window.__glassreach?.getState().mode), { timeout: 5_000 }).toBe('training');
  await expect
    .poll(async () => page.evaluate(() => window.__glassreach?.getState().training?.remaining ?? 99), { timeout: 3_000 })
    .toBeLessThan(5);

  const marker = [0.22, 1.72, 0.18];
  await xr.setGripPose('right', { position: marker });
  await xr.waitForFrames(3);
  const hands = await page.evaluate(() => window.__glassreach?.getState().hands ?? []);
  const right = hands.find((hand) => hand.hand === 'right') ?? hands[hands.length - 1];
  expect(right, `grip was not sampled: ${JSON.stringify(hands)}`).toBeTruthy();
  const delta = [right.x - marker[0], right.y - marker[1], right.z - marker[2]];
  const toTracking = (world: number[]) => [world[0] - delta[0], world[1] - delta[1], world[2] - delta[2]];

  for (let i = 0; i < 3; i++) {
    const props = await page.evaluate(() => window.__glassreach?.getState().training?.props ?? []);
    const piece = props.find((prop) => prop.role === 'grabbable' && prop.primary && !prop.held);
    const socket = props.find((prop) => prop.role === 'socket' && prop.primary);
    expect(piece && socket, `props missing on pass ${i}: ${JSON.stringify(props)}`).toBeTruthy();
    if (!piece || !socket) return;
    await xr.drag('right', {
      from: toTracking([piece.x, piece.y, piece.z]),
      to: toTracking([socket.x, socket.y, socket.z]),
      space: 'grip',
      ms: 180,
      steps: 4,
    });
    await xr.waitForFrames(2);
  }

  await expect
    .poll(async () => page.evaluate(() => window.__glassreach?.getState().mode), { timeout: 20_000 })
    .toBe('results');
  const state = await page.evaluate(() => window.__glassreach?.getState());
  expect(state?.training?.sceneId).toBe(job.sceneId);
  expect(state?.training?.score).toBeGreaterThanOrEqual(30);
  const boost = state?.boosts.find((item) => item.buildingId === state.training?.buildingId);
  expect(boost?.magnitude).toBeGreaterThanOrEqual(0.08);
  expect(boost?.remaining).toBeGreaterThan(80);
  expect(state?.pauseMatch).toBe(true);
  await page.waitForTimeout(600);
  const seconds = (Date.now() - started) / 1000;
  console.log(`${job.sceneId} proof ${seconds.toFixed(1)}s score ${state?.training?.score} boost ${boost?.magnitude}`);
  expect(seconds).toBeGreaterThan(5);
  expect(seconds).toBeLessThan(20);
}

async function openScene(page: Page, kind: string, sceneId: string): Promise<void> {
  await selectHall(page, kind);
  await page.locator(`[data-scene="${sceneId}"]`).click();
  await expect.poll(async () => page.evaluate(() => window.__glassreach?.getState().mode)).toBe('intro');
}

async function assertIntroFrozen(page: Page, example: boolean): Promise<void> {
  const state = await page.evaluate(() => window.__glassreach?.getState());
  expect(state?.mode).toBe('intro');
  expect(state?.training?.started).toBe(false);
  expect(state?.training?.exampleVisible).toBe(example);
  expect(state?.training?.showExample).toBe(example);
  expect(state?.training?.remaining).toBe(state?.training?.duration);
  expect(state?.training?.buttons.some((button) => button.id === 'start')).toBe(true);
  expect(state?.training?.buttons.some((button) => button.id === 'toggle')).toBe(true);
}

async function pokeControl(
  page: Page,
  xr: {
    setControllerPose: (hand: 'left' | 'right', pose: { position: number[]; quaternion?: number[] }) => Promise<unknown>;
    pressButton: (hand: 'left' | 'right', id: string) => Promise<unknown>;
    waitForFrames: (count: number) => Promise<unknown>;
  },
  id: 'start' | 'toggle',
): Promise<void> {
  const button = await page.evaluate((wanted) => {
    return window.__glassreach?.getState().training?.buttons.find((item) => item.id === wanted) ?? null;
  }, id);
  expect(button, `missing ${id} button`).toBeTruthy();
  if (!button) return;
  await xr.setControllerPose('right', { position: [button.x, button.y, button.z + 0.2], quaternion: [0, 0, 0, 1] });
  await xr.waitForFrames(2);
  await xr.pressButton('right', 'trigger');
  await xr.waitForFrames(2);
}

async function placeHall(page: Page, kind: 'armory' | 'waystation'): Promise<void> {
  await page.locator(`[data-action="${kind}"]`).click();
  for (let attempt = 0; attempt < 8; attempt++) {
    const ready = await page.evaluate((wanted) => {
      return !!window.__glassreach?.getState().buildings.some((building) => building.kind === wanted && building.owner === 0 && building.finished);
    }, kind);
    if (ready) return;
    const pad = await page.evaluate((wanted) => {
      return window.__glassreach?.getState().pads.find((item) => item.kind === wanted) ?? null;
    }, kind);
    expect(pad?.screen, `no pad for ${kind}`).toBeTruthy();
    if (!pad?.screen) return;
    await page.mouse.click(pad.screen.x + (attempt % 3) * 12, pad.screen.y + Math.floor(attempt / 3) * 10);
    await page.waitForTimeout(120);
  }
  throw new Error(`could not place ${kind}`);
}

async function selectHall(page: Page, kind: string): Promise<void> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const building = await page.evaluate((wanted) => {
      return window.__glassreach?.getState().buildings.find((item) => item.kind === wanted && item.owner === 0 && item.finished) ?? null;
    }, kind);
    expect(building?.screen, `no screen point for ${kind}`).toBeTruthy();
    if (!building?.screen) return;
    await page.mouse.click(building.screen.x + (attempt - 2) * 8, building.screen.y + (attempt % 2) * 6);
    await page.waitForTimeout(80);
    const selected = await page.evaluate(() => window.__glassreach?.getState().selected ?? []);
    if (selected.includes(building.id)) return;
  }
  throw new Error(`could not select ${kind}`);
}
