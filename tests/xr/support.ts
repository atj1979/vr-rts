import { expect, type Page } from '@playwright/test';

export interface Vec {
  x: number;
  y: number;
  z: number;
}

export interface GlassState {
  ready?: boolean;
  mode?: string;
  frontView?: string;
  mapName?: string;
  mapId?: string;
  seed?: number;
  trainingPhase?: 'table' | 'intro' | 'training' | 'results';
  pauseMatch?: boolean;
  simTime?: number;
  selection: number[];
  orders: { id: number; kind: string; owner: number; x: number; z: number; hold: boolean; hp?: number; hpMax?: number; order: { type: string; x?: number; z?: number } | null; screen: { x: number; y: number } | null }[];
  buildings: { id: number; kind: string; owner: number; cx: number; cz: number; finished?: boolean; queue: string[]; queueLeft?: number[]; screen: { x: number; y: number } | null; world?: { x: number; y: number; z: number } }[];
  slots?: { id: string; key: string; label: string; sub: string; why: string; enabled: boolean; warn: boolean }[];
  pads?: { kind: string; screen: { x: number; y: number } | null; world?: { x: number; y: number; z: number } }[];
  nodes?: { id: number; kind: string; cx: number; cz: number; amount: number; screen: { x: number; y: number } | null }[];
  training?: {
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
  hands?: { hand: string; x: number; y: number; z: number; grab: boolean }[];
  boosts?: { buildingId: number; magnitude: number; remaining: number }[];
  groups: number[][];
  table: { position: number[]; quaternion: number[]; scale: number[]; lean?: number };
  camera: { target: number[]; yaw: number; pitch: number; dist: number };
  resources: { shard: number; flux: number; cinder: number; prism: number; geode: number; crewUsed: number; crewMax: number };
  kiln?: 'lance' | 'plate' | null;
  dropCooldown?: number;
  pendingDrops?: { x: number; z: number; left: number }[];
  trench?: boolean;
  trenchBlend?: number;
  beaconArmed?: boolean;
  doctrinePowerCooldown?: number;
  doctrinePowerArmed?: boolean;
  doctrinePowersCast?: number;
  aegisDomes?: { owner: number; x: number; z: number; left: number; radius: number }[];
  arcArmed?: boolean;
  arcStroke?: { x: number; z: number }[];
  tetherArmed?: boolean;
  tetherFrom?: { bridgeId: number; end: 'a' | 'b'; x: number; z: number } | null;
  deckFocus?: 'all' | 'upper' | 'mid' | 'under';
  tethers?: {
    id: number;
    ax: number;
    az: number;
    bx: number;
    bz: number;
    linked: boolean;
    owner: number | null;
    screenA: { x: number; y: number } | null;
    screenB: { x: number; y: number } | null;
    worldA: { x: number; y: number; z: number };
    worldB: { x: number; y: number; z: number };
  }[];
  tunnels?: { id: number; x: number; z: number; targetX: number; targetZ: number; progress: number; active: boolean }[];
  profile: { id: string; name: string; wrist: string };
  profiles: { id: string; name: string; wrist: string }[];
  context: string;
  bindings: Record<string, { action: string; input: { kind: string; code?: string; gesture?: string; hand?: string; control?: string; phase?: string } }[]>;
  build: string | null;
  toast: string | null;
  toasts: string[];
  alerts?: { x: number; z: number; life: number }[];
  cracks?: number;
  cracksAt?: { x: number; z: number; hall: boolean }[];
  motes?: number;
  haptics?: { enabled: boolean; count: number; last: { reason: string; intensity: number; duration: number; hand?: 'left' | 'right' } | null };
  hear?: { kind: string; x: number; z: number; side: number } | null;
  coach?: { step: string; active: boolean; text: string };
  menu: { open: boolean; screen?: string; page?: number; capturing: boolean; action: string | null; conflict: string[] | null; message: string };
  presenting: boolean;
  winner: number | null;
  wristButtons: { id: string; position: number[]; normal: number[] }[];
  wristPanelDepthTest?: boolean;
  wristPanelRenderOrder?: number;
  wristHover?: { u: number; v: number } | null;
  menuButtons: { id: string; position: number[]; normal: number[] }[];
  frontButtons?: { id: string; position: number[]; normal: number[] }[];
  frontView?: string;
  controlsOpen?: boolean;
  perf?: { calls: number; triangles: number };
  env?: {
    biome: string;
    mapDist: number;
    microScatterCount: number;
    lod0Props: number;
    lod1Props: number;
    lod0Buildings: number;
    lod1Buildings: number;
    hasSkyDome: boolean;
    surfaceFloorKind: 'water' | 'magma' | 'ice' | null;
    chamberVisible?: boolean;
  };
  fieldTarget?: {
    drillId: string;
    title: string;
    targetKind: string;
    targetId: number;
    label: string;
    x: number;
    z: number;
    cooldown: number;
  } | null;
  features?: { id: number; kind: string; cx: number; cz: number; active: boolean }[];
}

export async function openGame(page: Page, harness = false, query = 'match'): Promise<void> {
  await page.goto(harness ? `/vr-rts/tests/xr/harness.html?${query}` : `/vr-rts/?${query}`);
  const needTick = !query.includes('paused');
  await page.waitForFunction((tick) => {
    const probe = (window as unknown as { __glassreach?: { getState: () => GlassState } }).__glassreach;
    const s = probe?.getState();
    if (!s || (s.orders?.length ?? 0) === 0) return false;
    return !tick || (s.simTime ?? 0) > 0;
  }, needTick);
  await frames(page, 2);
}

export async function state(page: Page): Promise<GlassState> {
  return page.evaluate(() => (window as unknown as { __glassreach: { getState: () => GlassState } }).__glassreach.getState());
}

export async function advance(page: Page, seconds: number): Promise<void> {
  await page.evaluate((span) => {
    (window as unknown as { __glassreach?: { advance?: (seconds: number) => void } }).__glassreach?.advance?.(span);
  }, seconds);
  await frames(page, 2);
}

export async function frames(page: Page, count = 2): Promise<void> {
  await page.evaluate((n) => new Promise<void>((resolve) => {
    let left = n;
    const step = () => {
      left -= 1;
      if (left <= 0) resolve();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }), count);
}

export function playerUnits(snapshot: GlassState) {
  return snapshot.orders.filter((unit) => unit.owner === 0);
}

export async function enterVr(page: Page): Promise<void> {
  await page.evaluate(() => {
    const device = (window as unknown as { __iwer: { position: { set: (x: number, y: number, z: number) => void }; quaternion: { set: (x: number, y: number, z: number, w: number) => void } } }).__iwer;
    device.position.set(0, 1.6, 0.55);
    device.quaternion.set(0, 0, 0, 1);
  });
  await page.getByRole('button', { name: /enter vr/i }).click();
  await page.waitForFunction(() => (window as unknown as { __glassreach: { getState: () => GlassState } }).__glassreach.getState().presenting);
  await frames(page, 4);
}

export function mapToWorld(table: GlassState['table'], x: number, y: number, z: number): Vec {
  const lx = (x - 20) * table.scale[0];
  const ly = y * table.scale[1];
  const lz = (z - 20) * table.scale[2];
  const rotated = rotate([lx, ly, lz], table.quaternion);
  return {
    x: table.position[0] + rotated[0],
    y: table.position[1] + rotated[1],
    z: table.position[2] + rotated[2],
  };
}

export function lookQuaternion(eye: Vec, target: Vec): [number, number, number, number] {
  let dx = target.x - eye.x;
  let dy = target.y - eye.y;
  let dz = target.z - eye.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  dx /= len;
  dy /= len;
  dz /= len;
  const zx = -dx;
  const zy = -dy;
  const zz = -dz;
  let ux = 0;
  let uy = 1;
  let uz = 0;
  if (Math.abs(zy) > 0.9) {
    ux = 0;
    uy = 0;
    uz = 1;
  }
  let xx = uy * zz - uz * zy;
  let xy = uz * zx - ux * zz;
  let xz = ux * zy - uy * zx;
  const xl = Math.hypot(xx, xy, xz) || 1;
  xx /= xl;
  xy /= xl;
  xz /= xl;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  return matrixQuat(xx, yx, zx, xy, yy, zy, xz, yz, zz);
}

export async function aim(page: Page, hand: 'left' | 'right', target: Vec, eye: Vec): Promise<void> {
  const quaternion = lookQuaternion(eye, target);
  await page.evaluate(({ hand: which, eye: from, quaternion: q }) => {
    const controller = (window as unknown as { __iwer: { controllers: Record<string, { position: { set: (x: number, y: number, z: number) => void }; quaternion: { set: (x: number, y: number, z: number, w: number) => void } }> } }).__iwer.controllers[which];
    controller.position.set(from.x, from.y, from.z);
    controller.quaternion.set(q[0], q[1], q[2], q[3]);
  }, { hand, eye, quaternion });
  await frames(page, 2);
}

export async function tap(page: Page, hand: 'left' | 'right', button: string): Promise<void> {
  await page.evaluate(async ({ hand: which, button: id }) => {
    const controller = (window as unknown as { __iwer: { controllers: Record<string, { updateButtonValue: (name: string, value: number) => void }> } }).__iwer.controllers[which];
    const wait = (n: number) => new Promise<void>((resolve) => {
      let left = n;
      const step = () => {
        left -= 1;
        if (left <= 0) resolve();
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    controller.updateButtonValue(id, 1);
    await wait(3);
    controller.updateButtonValue(id, 0);
    await wait(3);
  }, { hand, button });
}

/** Aim at a unit and click in one XR turn so the courier cannot walk out from under the ray. */
export async function tapUnit(page: Page, id: number, button = 'trigger', source: 'controller' | 'hand' = 'controller'): Promise<void> {
  await page.evaluate(async ({ id: unitId, button: control, source: kind }) => {
    const probe = (window as unknown as { __glassreach: { getState: () => GlassState } }).__glassreach;
    const device = (window as unknown as {
      __iwer: {
        controllers: Record<string, { position: { set: (x: number, y: number, z: number) => void }; quaternion: { set: (x: number, y: number, z: number, w: number) => void }; updateButtonValue: (name: string, value: number) => void }>;
        hands: Record<string, { poseId: string; position: { set: (x: number, y: number, z: number) => void }; quaternion: { set: (x: number, y: number, z: number, w: number) => void }; updatePinchValue: (value: number) => void }>;
      };
    }).__iwer;
    const wait = (n: number) => new Promise<void>((resolve) => {
      let left = n;
      const step = () => { left -= 1; if (left <= 0) resolve(); else requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
    const place = () => {
      const snap = probe.getState();
      const unit = snap.orders.find((item) => item.id === unitId);
      if (!unit) throw new Error(`missing unit ${unitId}`);
      const table = snap.table;
      return {
        x: table.position[0] + (unit.x - 20) * table.scale[0],
        y: table.position[1] + 0.45 * table.scale[1],
        z: table.position[2] + (unit.z - 20) * table.scale[2],
      };
    };
    const down = [0, 0.7071067811865475, 0.7071067811865476, 0] as const;
    if (kind === 'hand') {
      const hand = device.hands.right;
      hand.poseId = 'point';
      hand.quaternion.set(down[0], down[1], down[2], down[3]);
      const point = place();
      hand.position.set(point.x, point.y + 0.3, point.z);
      await wait(1);
      const again = place();
      hand.position.set(again.x, again.y + 0.3, again.z);
      hand.updatePinchValue(1);
      await wait(1);
      hand.updatePinchValue(0);
      await wait(2);
      return;
    }
    const controller = device.controllers.right;
    controller.quaternion.set(down[0], down[1], down[2], down[3]);
    const point = place();
    controller.position.set(point.x, point.y + 0.3, point.z);
    await wait(1);
    const again = place();
    controller.position.set(again.x, again.y + 0.3, again.z);
    controller.updateButtonValue(control, 1);
    await wait(1);
    controller.updateButtonValue(control, 0);
    await wait(2);
  }, { id, button, source });
}

export async function holdButton(page: Page, hand: 'left' | 'right', button: string, value = 1): Promise<void> {
  await page.evaluate(({ hand: which, button: id, value: amount }) => {
    (window as unknown as { __iwer: { controllers: Record<string, { updateButtonValue: (name: string, value: number) => void }> } }).__iwer.controllers[which].updateButtonValue(id, amount);
  }, { hand, button, value });
  await frames(page, 3);
}

export function above(point: Vec, height = 0.42): Vec {
  return { x: point.x, y: point.y + height, z: point.z };
}

export async function expectOrder(page: Page, id: number, type: string | null): Promise<void> {
  const snapshot = await state(page);
  const unit = snapshot.orders.find((item) => item.id === id);
  expect(unit, `unit ${id}`).toBeTruthy();
  expect(unit?.order?.type ?? null).toBe(type);
}

function rotate(v: number[], q: number[]): [number, number, number] {
  const [x, y, z] = v;
  const [qx, qy, qz, qw] = q;
  const ix = qw * x + qy * z - qz * y;
  const iy = qw * y + qz * x - qx * z;
  const iz = qw * z + qx * y - qy * x;
  const iw = -qx * x - qy * y - qz * z;
  return [
    ix * qw + iw * -qx + iy * -qz - iz * -qy,
    iy * qw + iw * -qy + iz * -qx - ix * -qz,
    iz * qw + iw * -qz + ix * -qy - iy * -qx,
  ];
}

function matrixQuat(m00: number, m01: number, m02: number, m10: number, m11: number, m12: number, m20: number, m21: number, m22: number): [number, number, number, number] {
  const trace = m00 + m11 + m22;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    return [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s];
  }
  if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    return [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  }
  if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    return [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
}
