/**
 * Unit verification for MobileFullscreenController:
 * - Auto-enter on first mobile gesture (native Fullscreen API + iOS CSS fallback)
 * - Persistent top-left button label/state toggling & explicit exit stickiness
 * - External OS `fullscreenchange` exit handling
 * - Desktop (disabled) and WebXR presentation hiding
 */
import assert from 'node:assert/strict';
import {
  MobileFullscreenController,
  type ClassListLike,
  type DocumentLike,
  type ElementLike,
  type EventLike,
  type WindowLike,
} from '../src/ui/mobile-fullscreen.ts';

function makeClassList(): ClassListLike {
  const set = new Set<string>();
  return {
    add: (n) => { set.add(n); },
    remove: (n) => { set.delete(n); },
    toggle: (n, force) => {
      const next = force !== undefined ? force : !set.has(n);
      if (next) set.add(n);
      else set.delete(n);
      return next;
    },
    contains: (n) => set.has(n),
  };
}

function makeEnv(options: { native?: boolean } = {}) {
  const listeners = new Map<string, Array<(ev: EventLike) => void>>();
  const docListeners = new Map<string, Array<(ev: EventLike) => void>>();
  const added: ElementLike[] = [];
  const docEl: ElementLike = {
    textContent: null,
    classList: makeClassList(),
    dataset: {},
    setAttribute: () => {},
    addEventListener: () => {},
  };
  let scrolled: [number, number] | null = null;
  let fsRequested = 0;
  let fsExited = 0;
  let locked = false;

  const doc: DocumentLike = {
    fullscreenEnabled: options.native !== false,
    fullscreenElement: null,
    documentElement: docEl,
    createElement: () => {
      const attrs = new Map<string, string>();
      const elListeners = new Map<string, Array<(ev: EventLike) => void>>();
      const el: ElementLike = {
        textContent: '',
        classList: makeClassList(),
        dataset: {},
        setAttribute: (k, v) => { attrs.set(k, v); },
        addEventListener: (t, fn) => {
          const arr = elListeners.get(t) ?? [];
          arr.push(fn);
          elListeners.set(t, arr);
        },
        closest: () => null,
      };
      // Expose click emitter via dataset helper for test calls
      (el as unknown as { __emit: (t: string, ev?: EventLike) => void }).__emit = (t, ev = {}) => {
        for (const fn of elListeners.get(t) ?? []) fn(ev);
      };
      return el;
    },
    addEventListener: (t, fn) => {
      const arr = docListeners.get(t) ?? [];
      arr.push(fn);
      docListeners.set(t, arr);
    },
  };

  if (options.native) {
    docEl.requestFullscreen = async () => {
      fsRequested++;
      doc.fullscreenElement = docEl;
      for (const fn of docListeners.get('fullscreenchange') ?? []) fn({});
    };
    doc.exitFullscreen = async () => {
      fsExited++;
      doc.fullscreenElement = null;
      for (const fn of docListeners.get('fullscreenchange') ?? []) fn({});
    };
  }

  const root: ElementLike = {
    textContent: null,
    classList: makeClassList(),
    dataset: {},
    setAttribute: () => {},
    addEventListener: () => {},
    appendChild: (child) => { added.push(child); },
  };

  const win: WindowLike = {
    scrollTo: (x, y) => { scrolled = [x, y]; },
    addEventListener: (t, fn) => {
      const arr = listeners.get(t) ?? [];
      arr.push(fn);
      listeners.set(t, arr);
    },
  };

  const screen = {
    orientation: {
      lock: async () => { locked = true; },
    },
  };

  return {
    root,
    doc,
    win,
    screen,
    get btn() { return added[0]!; },
    get fsRequested() { return fsRequested; },
    get fsExited() { return fsExited; },
    get scrolled() { return scrolled; },
    get locked() { return locked; },
    emitWin(t: string, ev: EventLike = {}) {
      for (const fn of listeners.get(t) ?? []) fn(ev);
    },
    emitDoc(t: string) {
      for (const fn of docListeners.get(t) ?? []) fn({});
    },
    clickBtn() {
      (added[0] as unknown as { __emit: (t: string, ev?: EventLike) => void }).__emit('click', {
        preventDefault: () => {},
        stopPropagation: () => {},
      });
    },
  };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// 1. Native Fullscreen path: auto-enter on gesture, exit sticks, re-enter works, external exit sticks
{
  const env = makeEnv({ native: true });
  const ctrl = new MobileFullscreenController(env.root, true, { doc: env.doc, win: env.win, screen: env.screen });
  assert.equal(ctrl.active, false);
  assert.equal(env.btn.classList.contains('hidden'), false);
  assert.equal(env.btn.dataset.state, 'windowed');

  env.emitWin('touchend', {});
  await flush();
  assert.equal(ctrl.active, true);
  assert.equal(ctrl.publicState().native, true);
  assert.equal(env.fsRequested, 1);
  assert.equal(env.locked, true);
  assert.equal(env.btn.textContent, '✕ Exit Fullscreen');
  assert.equal(env.btn.dataset.state, 'fullscreen');

  // Tap Exit Fullscreen button
  env.clickBtn();
  await flush();
  assert.equal(ctrl.active, false);
  assert.equal(env.fsExited, 1);
  assert.equal(ctrl.publicState().userExited, true);
  assert.equal(env.btn.textContent, '⛶ Fullscreen');
  assert.equal(env.btn.dataset.state, 'windowed');

  // Subsequent game taps must NOT auto-re-enter fullscreen after explicit exit
  env.emitWin('click', {});
  await flush();
  assert.equal(ctrl.active, false);
  assert.equal(env.fsRequested, 1);

  // Tapping Fullscreen button re-enters
  env.clickBtn();
  await flush();
  assert.equal(ctrl.active, true);
  assert.equal(env.fsRequested, 2);
  assert.equal(env.btn.textContent, '✕ Exit Fullscreen');

  // External OS exit (Escape / swipe) sets userExited and syncs button
  env.doc.fullscreenElement = null;
  env.emitDoc('fullscreenchange');
  assert.equal(ctrl.active, false);
  assert.equal(ctrl.publicState().userExited, true);
  assert.equal(env.btn.textContent, '⛶ Fullscreen');
}

// 2. iOS Safari fallback path (no requestFullscreen): CSS mobile-fullscreen + scrollTo(0, 1)
{
  const env = makeEnv({ native: false });
  const ctrl = new MobileFullscreenController(env.root, true, { doc: env.doc, win: env.win, screen: env.screen });
  env.emitWin('touchend', {});
  await flush();
  assert.equal(ctrl.active, true);
  assert.equal(ctrl.publicState().native, false);
  assert.equal(ctrl.publicState().fallback, true);
  assert.equal(env.doc.documentElement.classList.contains('mobile-fullscreen'), true);
  assert.deepEqual(env.scrolled, [0, 1]);
  assert.equal(env.btn.textContent, '✕ Exit Fullscreen');

  env.clickBtn();
  await flush();
  assert.equal(ctrl.active, false);
  assert.equal(env.doc.documentElement.classList.contains('mobile-fullscreen'), false);
  assert.equal(ctrl.publicState().userExited, true);
}

// 3. Desktop (disabled) and WebXR presenting hide the button and never enter
{
  const env = makeEnv({ native: true });
  const ctrl = new MobileFullscreenController(env.root, false, { doc: env.doc, win: env.win, screen: env.screen });
  assert.equal(env.btn.classList.contains('hidden'), true);
  env.emitWin('click', {});
  await flush();
  assert.equal(ctrl.active, false);
  assert.equal(env.fsRequested, 0);

  ctrl.enable();
  assert.equal(env.btn.classList.contains('hidden'), false);
  ctrl.setPresenting(true);
  assert.equal(env.btn.classList.contains('hidden'), true);
  assert.equal(env.doc.documentElement.classList.contains('vr-presenting'), true);
  assert.equal(await ctrl.enter(), false);
  ctrl.setPresenting(false);
  assert.equal(env.btn.classList.contains('hidden'), false);
}

console.log('mobile-fullscreen.spec.ts passed');
