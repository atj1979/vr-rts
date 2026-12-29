import { expect, type Page } from '@playwright/test';
import { advance, aim, frames, lookQuaternion, state, tap } from './support.ts';

/**
 * Shared runner for the 8 revamped hall drills (2 per building: Foundry, Armory, Waystation, Spire).
 * Kiln & quench drills hold inside the mold/trough until ready, then drag to the rack/rail.
 * Pump valve must hit both high and low stops.
 * The harness clock is shortened with trainingSeconds and trainingScale.
 */

export const DRILL_QUERY = 'match&harness=1&pauseAi=1&paused=1&instantBuild=1&trainingSeconds=18&trainingScale=2';

export const DRILLS = [
  { kind: 'foundry', id: 'foundry-cylinder', title: 'Shape cylinders', prove: 'process' },
  { kind: 'foundry', id: 'foundry-quench', title: 'Cast & quench', prove: 'process' },
  { kind: 'armory', id: 'armory-assemble', title: 'Assemble lance', prove: 'score' },
  { kind: 'armory', id: 'armory-hammer', title: 'Forge plates', prove: 'score' },
  { kind: 'waystation', id: 'waystation-sort', title: 'Sort cargo', prove: 'score' },
  { kind: 'waystation', id: 'waystation-valve', title: 'Prime manifold', prove: 'valve' },
  { kind: 'spire', id: 'spire-align', title: 'Focus lenses', prove: 'score' },
  { kind: 'spire', id: 'spire-charge', title: 'Load condensers', prove: 'score' },
] as const;

export type DrillJob = (typeof DRILLS)[number];
export type HallKind = DrillJob['kind'];

type Prop = { role: string; primary: boolean; held: boolean; x: number; y: number; z: number };
type Vec3 = { x: number; y: number; z: number };

export interface DrillDriver {
  /** Open the drill and leave it on the intro card. */
  open(page: Page, job: DrillJob): Promise<void>;
  /** Intro → play. */
  start(page: Page): Promise<void>;
  /** Leave whatever phase the drill is in (intro, play, or results). */
  exit(page: Page): Promise<void>;
  /** Move a prop from one world point to another. Keep the grab if release is false. */
  drag(page: Page, from: Vec3, to: Vec3, release: boolean): Promise<void>;
  release(page: Page): Promise<void>;
}

export async function assertEarlyExit(page: Page, driver: DrillDriver, job: DrillJob = DRILLS[0]): Promise<void> {
  await driver.open(page, job);
  const introSnap = await state(page);
  if (introSnap.training?.anchor === 'vr') {
    expect(introSnap.training?.buttons.some((button) => button.id === 'exit')).toBe(true);
  } else {
    await expect(page.locator('#scene-exit')).toBeVisible({ timeout: 30_000 });
  }
  await driver.exit(page);
  await expect.poll(async () => (await state(page)).trainingPhase, { timeout: 30_000 }).toBe('table');
  expect((await state(page)).context).toBe('battlefield');

  await driver.open(page, job);
  await driver.start(page);
  await expect.poll(async () => (await state(page)).trainingPhase, { timeout: 30_000 }).toBe('training');
  await driver.exit(page);
  await expect.poll(async () => (await state(page)).trainingPhase, { timeout: 30_000 }).toBe('results');
  await driver.exit(page);
  await expect.poll(async () => (await state(page)).trainingPhase, { timeout: 30_000 }).toBe('table');
  await clearRest(page, job.kind);
}

export async function playAllDrills(page: Page, driver: DrillDriver): Promise<void> {
  for (const job of DRILLS) {
    await clearRest(page, job.kind);
    await driver.open(page, job);
    await driver.start(page);
    await playOne(page, driver, job);
    await driver.exit(page);
    await expect.poll(async () => (await state(page)).trainingPhase, { timeout: 30_000 }).toBe('table');
  }
}

async function playOne(page: Page, driver: DrillDriver, job: DrillJob): Promise<void> {
  let low = false;
  let high = false;
  let holding = false;
  const started = Date.now();
  // Slow SwiftShader frames clamp dt, so a kiln hold and the drill clock both take longer in wall time.
  while (Date.now() - started < 70_000) {
    const snap = await state(page);
    if (snap.trainingPhase === 'results') break;
    if (snap.trainingPhase !== 'training') {
      await frames(page, 2);
      continue;
    }
    const score = snap.training?.score ?? 0;
    const proven = job.prove === 'valve' ? low && high : score >= 10;
    if (proven && score >= 10) {
      if (holding) {
        await driver.release(page);
        holding = false;
      }
      const rem = snap.training?.remaining ?? 0;
      if (rem > 0.25) await advance(page, rem + 0.5);
      else await frames(page, 2);
      break;
    }
    const props = snap.training?.props ?? [];
    const piece = props.find((prop) => prop.role === 'grabbable' && prop.primary && !prop.held)
      ?? props.find((prop) => prop.role === 'grabbable' && prop.primary);
    const socket = props.find((prop) => prop.role === 'socket' && prop.primary);
    if (!piece || !socket) {
      await frames(page, 2);
      continue;
    }
    const kind = classify(props, socket, job.prove);
    const strike = job.id === 'armory-hammer' || job.id === 'waystation-valve';
    const isProcess = job.prove === 'process';
    const keep = (strike && !(job.prove === 'valve' && low && high)) || isProcess;
    if (isProcess) {
      if (holding) await driver.release(page);
      holding = false;
      await driver.drag(page, piece, socket, false);
      holding = true;
      const rack = await waitForRack(page, socket);
      if (rack) {
        await driver.drag(page, socket, rack, true);
        holding = false;
      } else {
        await driver.release(page);
        holding = false;
      }
      await frames(page, 2);
    } else if (strike && holding && piece.held) {
      await driver.drag(page, piece, socket, false);
    } else {
      if (holding) await driver.release(page);
      holding = false;
      await driver.drag(page, piece, socket, !keep);
      holding = keep;
    }
    if (strike) await page.waitForTimeout(360);
    else await frames(page, 1);
    const next = await state(page);
    if ((next.training?.score ?? 0) > score) {
      if (kind === 'low') low = true;
      if (kind === 'high') high = true;
    } else if (holding) {
      await driver.release(page);
      holding = false;
    }
  }
  if (holding) await driver.release(page);
  const closing = await state(page);
  if (closing.trainingPhase === 'training' && (closing.training?.score ?? 0) >= 10) {
    const rem = closing.training?.remaining ?? 0;
    if (rem > 0.05) await advance(page, rem + 0.5);
  }
  await expect.poll(async () => (await state(page)).trainingPhase, { timeout: 45_000 }).toBe('results');
  const done = await state(page);
  const score = done.training?.score ?? 0;
  expect(score, `${job.title} scored nothing. props=${JSON.stringify(done.training?.props)}`).toBeGreaterThanOrEqual(10);
  if (job.prove === 'valve') {
    expect(low, `${job.title} missed the low stop`).toBe(true);
    expect(high, `${job.title} missed the high stop`).toBe(true);
  }
  expect(done.training?.sceneId).toBe(job.id);
}

/** Hold in the mold until the kiln or quench flips the primary socket to the rack. */
async function waitForRack(page: Page, mold: Vec3): Promise<Prop | null> {
  const deadline = Date.now() + 12_000;
  while (Date.now() < deadline) {
    const snap = await state(page);
    if (snap.trainingPhase !== 'training') return null;
    const primary = (snap.training?.props ?? []).find((prop) => prop.role === 'socket' && prop.primary);
    if (primary && Math.hypot(primary.x - mold.x, primary.y - mold.y, primary.z - mold.z) > 0.2) return primary;
    await frames(page, 1);
  }
  return null;
}

function classify(props: Prop[], socket: Prop, prove: DrillJob['prove']): 'low' | 'high' | 'bench' {
  const sockets = props.filter((prop) => prop.role === 'socket');
  if (!sockets.length) return 'bench';
  const minY = Math.min(...sockets.map((item) => item.y));
  const maxY = Math.max(...sockets.map((item) => item.y));
  const span = maxY - minY;
  if (prove === 'valve' && span > 0.2) return socket.y >= (minY + maxY) / 2 ? 'high' : 'low';
  return 'bench';
}

async function clearRest(page: Page, kind: HallKind): Promise<void> {
  const snap = await state(page);
  const hall = snap.buildings.find((building) => building.kind === kind && building.owner === 0 && building.finished);
  const cooldown = (hall as { cooldown?: number } | undefined)?.cooldown ?? 0;
  if (cooldown > 0) {
    await advance(page, cooldown + 0.4);
    await frames(page, 2);
  }
}

export async function projectWorld(page: Page, point: Vec3): Promise<{ x: number; y: number }> {
  const projected = await page.evaluate(({ x, y, z }) => (
    window as unknown as { __glassreach: { projectWorld: (px: number, py: number, pz: number) => { x: number; y: number } | null } }
  ).__glassreach.projectWorld(x, y, z), point);
  expect(projected, `projectWorld ${point.x},${point.y},${point.z}`).toBeTruthy();
  return projected!;
}

export function flatDriver(tapAt: (page: Page, x: number, y: number) => Promise<void>, drag: DrillDriver['drag'], release: DrillDriver['release']): DrillDriver {
  return {
    async open(page, job) {
      await selectHall(page, job.kind, tapAt);
      await page.locator(`[data-scene="${job.id}"]`).click({ force: true, timeout: 30_000 });
      await expect.poll(async () => (await state(page)).trainingPhase, { timeout: 30_000 }).toBe('intro');
      await expect.poll(async () => (await state(page)).training?.anchor, { timeout: 30_000 }).toBe('desktop');
      // trainingPhase flips before the next HUD frame unhides the drill chrome.
      await expect(page.locator('#scene-start')).toBeVisible({ timeout: 30_000 });
    },
    async start(page) {
      await expect(page.locator('#scene-start')).toBeVisible({ timeout: 30_000 });
      await page.locator('#scene-start').click({ timeout: 30_000 });
      await expect.poll(async () => (await state(page)).trainingPhase, { timeout: 30_000 }).toBe('training');
    },
    async exit(page) {
      await release(page);
      await expect(page.locator('#scene-exit')).toBeVisible({ timeout: 30_000 });
      await page.locator('#scene-exit').click({ timeout: 30_000 });
      await frames(page, 3);
    },
    drag,
    release,
  };
}

export function mouseDrag(): { drag: DrillDriver['drag']; release: DrillDriver['release'] } {
  let held = false;
  let cursor = { x: 0, y: 0 };
  return {
    async drag(page, from, to, release) {
      const dest = await projectWorld(page, to);
      const origin = held ? cursor : await projectWorld(page, from);
      if (!held) {
        await page.mouse.move(origin.x, origin.y);
        await page.mouse.down();
        held = true;
        await frames(page, 1);
      }
      const steps = 3;
      for (let step = 1; step <= steps; step += 1) {
        const t = step / steps;
        cursor = { x: origin.x + (dest.x - origin.x) * t, y: origin.y + (dest.y - origin.y) * t };
        await page.mouse.move(cursor.x, cursor.y);
        await frames(page, 1);
      }
      if (release) {
        await page.mouse.up();
        held = false;
        await frames(page, 2);
      }
    },
    async release(page) {
      if (!held) return;
      await page.mouse.up();
      held = false;
      await frames(page, 2);
    },
  };
}

export interface TouchFinger {
  down(x: number, y: number): Promise<void>;
  move(x: number, y: number): Promise<void>;
  up(): Promise<void>;
  tap(x: number, y: number): Promise<void>;
}

export function touchDrag(finger: TouchFinger): { drag: DrillDriver['drag']; release: DrillDriver['release'] } {
  let held = false;
  let cursor = { x: 0, y: 0 };
  return {
    async drag(page, from, to, release) {
      const dest = await projectWorld(page, to);
      const origin = held ? cursor : await projectWorld(page, from);
      if (!held) {
        await finger.down(origin.x, origin.y);
        held = true;
        await frames(page, 1);
      }
      const steps = 3;
      for (let step = 1; step <= steps; step += 1) {
        const t = step / steps;
        cursor = { x: origin.x + (dest.x - origin.x) * t, y: origin.y + (dest.y - origin.y) * t };
        await finger.move(cursor.x, cursor.y);
        await frames(page, 1);
      }
      if (release) {
        await finger.up();
        held = false;
        await frames(page, 2);
      }
    },
    async release(page) {
      if (!held) return;
      await finger.up();
      held = false;
      await frames(page, 2);
    },
  };
}

async function withHudPassthrough<T>(page: Page, fn: () => Promise<T>): Promise<T> {
  await page.evaluate(() => {
    for (const node of document.querySelectorAll<HTMLElement>(
      '#hud .side, #hud .bottom-bar, #hud .topbar, #hud .help, #hud .toast, #hud .coach, #hud .alert-look, #hud .relic-alert, #hud .trial-panel, #fps-badge',
    )) {
      node.dataset.padPointer = node.style.pointerEvents;
      node.style.pointerEvents = 'none';
    }
  });
  try {
    return await fn();
  } finally {
    await page.evaluate(() => {
      for (const node of document.querySelectorAll<HTMLElement>('#hud [data-pad-pointer], #fps-badge[data-pad-pointer]')) {
        node.style.pointerEvents = node.dataset.padPointer ?? '';
        delete node.dataset.padPointer;
      }
    }).catch(() => undefined);
  }
}

async function selectHall(page: Page, kind: HallKind, tapAt: (page: Page, x: number, y: number) => Promise<void>): Promise<void> {
  const offsets: [number, number][] = [
    [0, 0],
    [-8, 6],
    [8, -6],
    [0, 12],
    [0, -12],
    [14, 4],
    [-14, -4],
  ];
  await withHudPassthrough(page, async () => {
    for (let attempt = 0; attempt < offsets.length; attempt += 1) {
      const snap = await state(page);
      if (snap.trainingPhase && snap.trainingPhase !== 'table') {
        throw new Error(`still in a drill (${snap.trainingPhase}) while selecting ${kind}`);
      }
      const building = snap.buildings.find((item) => item.kind === kind && item.owner === 0 && item.finished) ?? null;
      expect(building?.screen, `no screen point for ${kind}`).toBeTruthy();
      if (!building?.screen) return;
      const [dx, dy] = offsets[attempt];
      await tapAt(page, building.screen.x + dx, building.screen.y + dy);
      await frames(page, 3);
      if ((await state(page)).selection.includes(building.id)) return;
    }
    throw new Error(`could not select ${kind}`);
  });
}

export async function placeHall(page: Page, kind: 'armory' | 'waystation' | 'spire', tapAt: (page: Page, x: number, y: number) => Promise<void>): Promise<void> {
  if ((await state(page)).buildings.some((building) => building.kind === kind && building.owner === 0 && building.finished)) return;
  const armBuild = async () => {
    if ((await state(page)).build === kind) return;
    const menu = page.getByTestId('dock-build.menu');
    if (await menu.isVisible().catch(() => false)) await menu.click({ force: true, timeout: 30_000 });
    else await page.keyboard.press('b');
    await frames(page, 2);
    await page.getByTestId(`dock-build.${kind}`).click({ force: true, timeout: 30_000 });
    await expect.poll(async () => (await state(page)).build, { timeout: 30_000 }).toBe(kind);
  };
  await armBuild();
  const offsets: [number, number][] = [
    [0, 0],
    [10, 0],
    [-10, 0],
    [0, 10],
    [0, -10],
    [18, 10],
    [-18, 10],
    [18, -10],
    [-18, -10],
  ];
  await withHudPassthrough(page, async () => {
    for (let attempt = 0; attempt < offsets.length; attempt += 1) {
      const snap = await state(page);
      if (snap.buildings.some((building) => building.kind === kind && building.owner === 0 && building.finished)) return;
      if (snap.build !== kind) await armBuild();
      const pad = snap.pads?.find((item) => item.kind === kind) ?? null;
      expect(pad?.screen, `no pad for ${kind}`).toBeTruthy();
      if (!pad?.screen) return;
      const [dx, dy] = offsets[attempt];
      await tapAt(page, pad.screen.x + dx, pad.screen.y + dy);
      await frames(page, 4);
    }
    throw new Error(`could not place ${kind}`);
  });
}

export async function mouseTap(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.click(x, y);
}

async function setSqueeze(page: Page, value: number): Promise<void> {
  await page.evaluate((amount) => {
    window.__iwer?.controllers.right?.updateButtonValue('squeeze', amount);
  }, value);
  await frames(page, 1);
}

/** World-space grip drag. Calibrates the controller-to-hand offset once per drill section. */
export function controllerDrag(): { drag: DrillDriver['drag']; release: DrillDriver['release']; reset(): void } {
  let held = false;
  let delta: [number, number, number] | null = null;
  const api = {
    reset() {
      held = false;
      delta = null;
    },
    async drag(page: Page, from: Vec3, to: Vec3, release: boolean) {
      delta = delta ?? await calibrate(page, 'controller');
      const place = async (point: Vec3) => {
        const at = [point.x - delta![0], point.y - delta![1], point.z - delta![2]];
        await page.evaluate((pos) => {
          const ctrl = window.__iwer?.controllers.right;
          if (!ctrl) throw new Error('missing right controller');
          ctrl.quaternion.set(0, 0, 0, 1);
          ctrl.position.set(pos[0], pos[1], pos[2]);
        }, at);
      };
      if (!held) {
        await place(from);
        await frames(page, 1);
        await setSqueeze(page, 1);
        held = true;
        await frames(page, 1);
      }
      await place(to);
      await frames(page, 2);
      if (release) {
        await setSqueeze(page, 0);
        held = false;
      }
    },
    async release(page: Page) {
      if (!held) return;
      await setSqueeze(page, 0);
      held = false;
    },
  };
  return api;
}

export function handDrag(): { drag: DrillDriver['drag']; release: DrillDriver['release']; reset(): void } {
  let held = false;
  let delta: [number, number, number] | null = null;
  return {
    reset() {
      held = false;
      delta = null;
    },
    async drag(page, from, to, release) {
      delta = delta ?? await calibrate(page, 'hand');
      const place = async (point: Vec3, pinch: number) => {
        const at = [point.x - delta![0], point.y - delta![1], point.z - delta![2]];
        await page.evaluate(({ pos, pinch: amount }) => {
          const hand = window.__iwer?.hands.right;
          if (!hand) throw new Error('missing right hand');
          hand.poseId = 'open';
          hand.quaternion.set(0, 0, 0, 1);
          hand.position.set(pos[0], pos[1], pos[2]);
          hand.updatePinchValue(amount);
        }, { pos: at, pinch });
      };
      if (!held) {
        await place(from, 0);
        await frames(page, 1);
        await place(from, 1);
        held = true;
        await frames(page, 1);
      }
      await place(to, 1);
      await frames(page, 2);
      if (release) {
        await page.evaluate(() => window.__iwer?.hands.right?.updatePinchValue(0));
        held = false;
        await frames(page, 1);
      }
    },
    async release(page) {
      if (!held) return;
      await page.evaluate(() => window.__iwer?.hands.right?.updatePinchValue(0));
      held = false;
      await frames(page, 2);
    },
  };
}

async function calibrate(page: Page, source: 'controller' | 'hand'): Promise<[number, number, number]> {
  const marker = [0.15, 2.15, 0.2];
  await page.evaluate(({ pos, source: which }) => {
    if (which === 'hand') {
      const hand = window.__iwer?.hands.right;
      if (!hand) throw new Error('missing right hand');
      hand.poseId = 'open';
      hand.quaternion.set(0, 0, 0, 1);
      hand.position.set(pos[0], pos[1], pos[2]);
      hand.updatePinchValue(1);
      return;
    }
    const ctrl = window.__iwer?.controllers.right;
    if (!ctrl) throw new Error('missing right controller');
    ctrl.quaternion.set(0, 0, 0, 1);
    ctrl.position.set(pos[0], pos[1], pos[2]);
  }, { pos: marker, source });
  await frames(page, 2);
  const hands = (await state(page)).hands ?? [];
  const right = hands.find((hand) => hand.hand === 'right') ?? hands[hands.length - 1];
  expect(right, `no sampled hand while calibrating ${source}`).toBeTruthy();
  if (source === 'hand') {
    await page.evaluate(() => window.__iwer?.hands.right?.updatePinchValue(0));
    await frames(page, 2);
  }
  return [right!.x - marker[0], right!.y - marker[1], right!.z - marker[2]];
}

export async function pokeScene(page: Page, id: string, how: 'controller' | 'hand'): Promise<void> {
  if (how === 'controller') {
    const button = (await state(page)).training?.buttons.find((item) => item.id === id);
    expect(button, `missing ${id} plaque`).toBeTruthy();
    if (!button) return;
    const eye = await page.evaluate(() => {
      const rig = window.__iwer;
      return { x: rig?.position.x ?? 0, y: rig?.position.y ?? 1.6, z: rig?.position.z ?? 0.55 };
    });
    await aim(page, 'right', button, {
      x: button.x + (eye.x - button.x) * 0.45,
      y: button.y + (eye.y - button.y) * 0.45,
      z: button.z + (eye.z - button.z) * 0.45,
    });
    await tap(page, 'right', 'trigger');
    return;
  }
  await page.evaluate(async (buttonId) => {
    const device = window.__iwer;
    const probe = window.__glassreach;
    if (!device?.hands.right || !probe) throw new Error('hand tracking is not up');
    const wait = (n: number) => new Promise<void>((resolve) => {
      let left = n;
      const step = () => {
        left -= 1;
        if (left <= 0) resolve();
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    const button = probe.getState().training?.buttons.find((item) => item.id === buttonId);
    if (!button) throw new Error(`missing ${buttonId} plaque`);
    const hand = device.hands.right;
    hand.updatePinchValue(0);
    hand.poseId = 'point';
    hand.quaternion.set(0, 0, 0, 1);
    hand.position.set(button.x, button.y, button.z);
    await wait(3);
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const info = await device.remote.dispatch('get_hand_state', { device: 'hand-right' });
      const tip = info.anchors?.['index-tip'];
      if (!tip) break;
      hand.position.set(
        hand.position.x + button.x - tip.x,
        hand.position.y + button.y - tip.y,
        hand.position.z + button.z - tip.z,
      );
      await wait(2);
    }
    await wait(4);
    hand.position.y += 0.12;
    await wait(3);
  }, id);
  await frames(page, 2);
}

export async function pokeWrist(page: Page, id: string, how: 'controller' | 'hand'): Promise<void> {
  if (how === 'hand') {
    const button = (await state(page)).wristButtons.find((item) => item.id === id);
    expect(button, id).toBeTruthy();
    if (!button) return;
    const target = { x: button.position[0], y: button.position[1], z: button.position[2] };
    const eye = {
      x: target.x + button.normal[0] * 0.16,
      y: target.y + button.normal[1] * 0.16,
      z: target.z + button.normal[2] * 0.16,
    };
    const quaternion = lookQuaternion(eye, target);
    await page.evaluate(async ({ from, quaternion: q }) => {
      const hand = window.__iwer?.hands.right;
      if (!hand) throw new Error('missing right hand');
      const wait = (n: number) => new Promise<void>((resolve) => {
        let left = n;
        const step = () => {
          left -= 1;
          if (left <= 0) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
      hand.updatePinchValue(0);
      hand.poseId = 'point';
      hand.position.set(from.x, from.y, from.z);
      hand.quaternion.set(q[0], q[1], q[2], q[3]);
      await wait(3);
      hand.updatePinchValue(1);
      await wait(2);
      hand.updatePinchValue(0);
      await wait(2);
    }, { from: eye, quaternion });
    await frames(page, 2);
    return;
  }
  const button = (await state(page)).wristButtons.find((item) => item.id === id);
  expect(button, id).toBeTruthy();
  if (!button) return;
  const eye = {
    x: button.position[0] + button.normal[0] * 0.16,
    y: button.position[1] + button.normal[1] * 0.16,
    z: button.position[2] + button.normal[2] * 0.16,
  };
  await aim(page, 'right', { x: button.position[0], y: button.position[1], z: button.position[2] }, eye);
  await tap(page, 'right', 'trigger');
  await frames(page, 1);
}

export async function selectHallXr(page: Page, kind: HallKind, how: 'controller' | 'hand'): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const snap = await state(page);
    const building = snap.buildings.find((item) => item.kind === kind && item.owner === 0 && item.finished);
    expect(building?.world, `no world point for ${kind}`).toBeTruthy();
    if (!building?.world) return;
    if (snap.selection.includes(building.id)) return;
    const target = {
      x: building.world.x,
      y: building.world.y + 0.05,
      z: building.world.z,
    };
    const eye = { x: target.x, y: target.y + 0.42, z: target.z + 0.06 };
    if (how === 'controller') {
      await aim(page, 'right', target, eye);
      await tap(page, 'right', 'trigger');
    } else {
      await page.evaluate(async ({ at }) => {
        const hand = window.__iwer?.hands.right;
        if (!hand) throw new Error('missing right hand');
        const wait = (n: number) => new Promise<void>((resolve) => {
          let left = n;
          const step = () => {
            left -= 1;
            if (left <= 0) resolve();
            else requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        });
        hand.poseId = 'point';
        hand.quaternion.set(0, 0.7071067811865475, 0.7071067811865476, 0);
        hand.position.set(at.x, at.y + 0.35, at.z);
        hand.updatePinchValue(0);
        await wait(2);
        hand.updatePinchValue(1);
        await wait(2);
        hand.updatePinchValue(0);
        await wait(2);
      }, { at: target });
    }
    await frames(page, 1);
  }
  const snap = await state(page);
  const building = snap.buildings.find((item) => item.kind === kind && item.owner === 0);
  expect(snap.selection, `could not select ${kind}`).toContain(building?.id);
}

export function xrDriver(
  how: 'controller' | 'hand',
  motion: { drag: DrillDriver['drag']; release: DrillDriver['release']; reset?: () => void },
): DrillDriver {
  return {
    async open(page, job) {
      await selectHallXr(page, job.kind, how);
      await frames(page, 1);
      for (let attempt = 0; attempt < 3; attempt += 1) {
        if ((await state(page)).trainingPhase !== 'table') {
          await pokeScene(page, 'exit', how);
          await frames(page, 1);
        }
        await pokeWrist(page, job.id, how);
        await frames(page, 1);
        const snap = await state(page);
        if (snap.trainingPhase === 'intro' && snap.training?.sceneId === job.id) break;
      }
      await expect.poll(async () => (await state(page)).trainingPhase, { timeout: 8_000 }).toBe('intro');
      expect((await state(page)).training?.sceneId, `wrist launched the wrong drill for ${job.title}`).toBe(job.id);
      await expect.poll(async () => (await state(page)).training?.anchor, { timeout: 8_000 }).toBe('vr');
    },
    async start(page) {
      motion.reset?.();
      await pokeScene(page, 'start', how);
      await frames(page, 2);
      if ((await state(page)).trainingPhase !== 'training') await pokeScene(page, 'start', how);
      await expect.poll(async () => (await state(page)).trainingPhase, { timeout: 8_000 }).toBe('training');
    },
    async exit(page) {
      await motion.release(page);
      const before = (await state(page)).trainingPhase;
      await pokeScene(page, 'exit', how);
      await frames(page, 1);
      if ((await state(page)).trainingPhase === before) {
        await pokeScene(page, 'exit', how);
        await frames(page, 1);
      }
    },
    drag: motion.drag,
    release: motion.release,
  };
}

export async function assertArmoryWrist(page: Page, how: 'controller' | 'hand'): Promise<void> {
  await selectHallXr(page, 'armory', how);
  await frames(page, 4);
  if ((await state(page)).kiln !== 'lance' && (await state(page)).kiln !== 'plate') {
    await pokeWrist(page, 'kiln.lance', how);
  }
  await expect.poll(async () => (await state(page)).kiln, { timeout: 8_000 }).toBe('lance');
  await expect.poll(async () => (await state(page)).wristButtons.some((button) => button.id === 'armory-assemble'), {
    timeout: 8_000,
  }).toBe(true);
  const ids = (await state(page)).wristButtons.map((button) => button.id);
  for (const id of ['armory-assemble', 'armory-hammer']) {
    expect(ids, `wrist missing ${id} after the fire`).toContain(id);
  }
  await pokeWrist(page, 'armory-assemble', how);
  await expect.poll(async () => (await state(page)).training?.sceneId, { timeout: 8_000 }).toBe('armory-assemble');
  expect((await state(page)).trainingPhase).toBe('intro');
  await pokeScene(page, 'exit', how);
  await expect.poll(async () => (await state(page)).trainingPhase, { timeout: 8_000 }).toBe('table');
  await clearRest(page, 'armory');
}
