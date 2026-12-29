/**
 * Unit verification for MobileFullscreenController:
 * - Android Chrome native Fullscreen API (`navigationUI: 'hide'`, exit stickiness, external exit)
 * - Android Chrome `touchend` rejection followed by `click` success (no fake fallback)
 * - iPadOS Safari `webkitRequestFullscreen` (sync void return + async `webkitfullscreenchange`)
 * - iPhone Safari & Chrome on iOS (unsupported API shows honest Add-to-Home-Screen guide modal)
 * - PWA Standalone mode (`display-mode: standalone` & `navigator.standalone`) hides button
 * - Desktop (disabled) and WebXR presentation hiding
 */
import assert from 'node:assert/strict';
import {
  MobileFullscreenController,
  type ClassListLike,
  type DocumentLike,
  type ElementLike,
  type EventLike,
  type NavigatorLike,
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

interface MockElement extends ElementLike {
  __emit: (t: string, ev?: EventLike) => void;
  __closeBtn?: MockElement;
}

function makeMockElement(): MockElement {
  const attrs = new Map<string, string>();
  const elListeners = new Map<string, Array<(ev: EventLike) => void>>();
  const closeBtn: MockElement | undefined = undefined;
  let innerClose: MockElement | null = null;
  const el: MockElement = {
    textContent: '',
    innerHTML: '',
    classList: makeClassList(),
    dataset: {},
    setAttribute: (k, v) => { attrs.set(k, v); },
    addEventListener: (t, fn) => {
      const arr = elListeners.get(t) ?? [];
      arr.push(fn);
      elListeners.set(t, arr);
    },
    querySelector: (selector) => {
      if (selector === '#mobile-fs-help-close') {
        if (!innerClose) innerClose = makeMockElement();
        return innerClose;
      }
      return null;
    },
    closest: () => null,
    __emit: (t, ev = {}) => {
      for (const fn of elListeners.get(t) ?? []) fn(ev);
    },
    __closeBtn: closeBtn,
  };
  Object.defineProperty(el, '__closeBtn', {
    get: () => innerClose ?? undefined,
  });
  return el;
}

interface EnvOptions {
  native?: boolean;
  webkit?: boolean;
  rejectFirst?: boolean;
  fullscreenMediaDuringNative?: boolean;
  standaloneMedia?: boolean;
  navStandalone?: boolean;
  userAgent?: string;
}

function makeEnv(options: EnvOptions = {}) {
  const listeners = new Map<string, Array<(ev: EventLike) => void>>();
  const docListeners = new Map<string, Array<(ev: EventLike) => void>>();
  const added: MockElement[] = [];
  const docEl: ElementLike = {
    textContent: null,
    classList: makeClassList(),
    dataset: {},
    setAttribute: () => {},
    addEventListener: () => {},
  };
  let fsRequested = 0;
  let fsOptions: Array<{ navigationUI?: 'hide' | 'show' | 'auto' } | undefined> = [];
  let fsExited = 0;
  let webkitRequested = 0;
  let locked = false;

  const doc: DocumentLike = {
    fullscreenEnabled: options.native === true,
    webkitFullscreenEnabled: options.webkit === true,
    fullscreenElement: null,
    webkitFullscreenElement: null,
    documentElement: docEl,
    createElement: () => makeMockElement(),
    addEventListener: (t, fn) => {
      const arr = docListeners.get(t) ?? [];
      arr.push(fn);
      docListeners.set(t, arr);
    },
  };

  if (options.native) {
    let remainingRejects = options.rejectFirst ? 1 : 0;
    docEl.requestFullscreen = async (opts) => {
      fsRequested++;
      fsOptions.push(opts);
      if (remainingRejects > 0) {
        remainingRejects--;
        throw new Error('NotAllowedError');
      }
      doc.fullscreenElement = docEl;
      for (const fn of docListeners.get('fullscreenchange') ?? []) fn({});
    };
    doc.exitFullscreen = async () => {
      fsExited++;
      doc.fullscreenElement = null;
      for (const fn of docListeners.get('fullscreenchange') ?? []) fn({});
    };
  }

  if (options.webkit) {
    // WebKit returns void synchronously and populates webkitFullscreenElement later via webkitfullscreenchange.
    docEl.webkitRequestFullscreen = () => {
      webkitRequested++;
    };
    doc.webkitExitFullscreen = () => {
      fsExited++;
      doc.webkitFullscreenElement = null;
      for (const fn of docListeners.get('webkitfullscreenchange') ?? []) fn({});
    };
  }

  const root: ElementLike = {
    textContent: null,
    classList: makeClassList(),
    dataset: {},
    setAttribute: () => {},
    addEventListener: () => {},
    appendChild: (child) => { added.push(child as MockElement); },
  };

  const win: WindowLike = {
    matchMedia: (q) => ({
      matches: Boolean(
        (options.standaloneMedia && q === '(display-mode: standalone)') ||
        (options.fullscreenMediaDuringNative && q === '(display-mode: fullscreen)' && Boolean(doc.fullscreenElement)),
      ),
    }),
    addEventListener: (t, fn) => {
      const arr = listeners.get(t) ?? [];
      arr.push(fn);
      listeners.set(t, arr);
    },
  };

  const nav: NavigatorLike = {
    standalone: options.navStandalone,
    userAgent: options.userAgent ?? '',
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
    nav,
    screen,
    get btn() { return added[0]!; },
    get helpEl() { return added[1]!; },
    get fsRequested() { return fsRequested; },
    get fsOptions() { return fsOptions; },
    get webkitRequested() { return webkitRequested; },
    get fsExited() { return fsExited; },
    get locked() { return locked; },
    emitWin(t: string, ev: EventLike = {}) {
      for (const fn of listeners.get(t) ?? []) fn(ev);
    },
    emitDoc(t: string) {
      for (const fn of docListeners.get(t) ?? []) fn({});
    },
    clickBtn() {
      added[0]!.__emit('click', {
        preventDefault: () => {},
        stopPropagation: () => {},
      });
    },
    clickHelpClose() {
      added[1]!.__closeBtn!.__emit('click', {
        preventDefault: () => {},
        stopPropagation: () => {},
      });
    },
  };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// 1. Android Chrome native Fullscreen path: auto-enter with navigationUI:'hide', exit sticks, re-enter works, external exit sticks
//    (including browsers where entering element fullscreen matches `(display-mode: fullscreen)` — Exit button MUST stay visible!)
{
  const env = makeEnv({ native: true, fullscreenMediaDuringNative: true });
  const ctrl = new MobileFullscreenController(env.root, true, { doc: env.doc, win: env.win, screen: env.screen, nav: env.nav });
  assert.equal(ctrl.active, false);
  assert.equal(ctrl.publicState().supported, true);
  assert.equal(env.btn.classList.contains('hidden'), false);
  assert.equal(env.btn.dataset.state, 'windowed');
  assert.equal(env.btn.dataset.native, 'true');

  env.emitWin('touchend', {});
  await flush();
  assert.equal(ctrl.active, true);
  assert.equal(ctrl.publicState().native, true);
  assert.equal(ctrl.publicState().fallback, false);
  assert.equal(env.fsRequested, 1);
  assert.deepEqual(env.fsOptions[0], { navigationUI: 'hide' });
  assert.equal(env.locked, true);
  assert.equal(env.btn.textContent, '✕ Exit Fullscreen');
  assert.equal(env.btn.dataset.state, 'fullscreen');
  assert.equal(env.btn.classList.contains('hidden'), false);
  assert.equal(ctrl.publicState().standalone, false);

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

// 2. Android Chrome: rejected touchend must NOT trip fake fallback; subsequent click enters real fullscreen
{
  const env = makeEnv({ native: true, rejectFirst: true });
  const ctrl = new MobileFullscreenController(env.root, true, { doc: env.doc, win: env.win, screen: env.screen, nav: env.nav });

  env.emitWin('touchend', {});
  await flush();
  assert.equal(env.fsRequested, 1);
  assert.equal(ctrl.active, false);
  assert.equal(ctrl.publicState().fallback, false);
  assert.equal(ctrl.publicState().userExited, false);
  assert.equal(env.btn.textContent, '⛶ Fullscreen');
  assert.equal(env.doc.documentElement.classList.contains('mobile-fullscreen'), false);

  env.emitWin('click', {});
  await flush();
  assert.equal(env.fsRequested, 2);
  assert.equal(ctrl.active, true);
  assert.equal(ctrl.publicState().native, true);
  assert.equal(env.btn.textContent, '✕ Exit Fullscreen');
}

// 3. iPadOS Safari: webkitRequestFullscreen returns void sync; webkitfullscreenchange activates fullscreen
{
  const env = makeEnv({ native: false, webkit: true });
  const ctrl = new MobileFullscreenController(env.root, true, { doc: env.doc, win: env.win, screen: env.screen, nav: env.nav });
  assert.equal(ctrl.publicState().supported, true);

  env.emitWin('touchend', {});
  await flush();
  assert.equal(env.webkitRequested, 1);
  // Before webkitfullscreenchange fires, state must stay honest (no fake fallback).
  assert.equal(ctrl.active, false);
  assert.equal(ctrl.publicState().fallback, false);
  assert.equal(env.btn.textContent, '⛶ Fullscreen');

  // Async WebKit event arrives
  env.doc.webkitFullscreenElement = env.doc.documentElement;
  env.emitDoc('webkitfullscreenchange');
  assert.equal(ctrl.active, true);
  assert.equal(ctrl.publicState().native, true);
  assert.equal(env.doc.documentElement.classList.contains('mobile-fullscreen'), true);
  assert.equal(env.btn.textContent, '✕ Exit Fullscreen');

  env.clickBtn();
  await flush();
  assert.equal(env.fsExited, 1);
  assert.equal(ctrl.active, false);
  assert.equal(ctrl.publicState().userExited, true);
}

// 4. iPhone Safari (no fullscreen API): honest button opens Add-to-Home-Screen help modal
{
  const env = makeEnv({
    native: false,
    webkit: false,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
  });
  const ctrl = new MobileFullscreenController(env.root, true, { doc: env.doc, win: env.win, screen: env.screen, nav: env.nav });
  assert.equal(ctrl.publicState().supported, false);
  assert.equal(env.btn.dataset.native, 'false');

  // First game tap must NOT fake fullscreen or pop help unprompted
  env.emitWin('touchend', {});
  env.emitWin('click', {});
  await flush();
  assert.equal(ctrl.active, false);
  assert.equal(ctrl.publicState().fallback, false);
  assert.equal(ctrl.publicState().helpOpen, false);
  assert.equal(env.btn.textContent, '⛶ Fullscreen');
  assert.equal(env.helpEl.classList.contains('hidden'), true);

  // Clicking the top-left button opens the help guide
  env.clickBtn();
  await flush();
  assert.equal(ctrl.publicState().helpOpen, true);
  assert.equal(env.helpEl.classList.contains('hidden'), false);
  assert.match(env.helpEl.innerHTML ?? '', /Fullscreen on iPhone/);
  assert.match(env.helpEl.innerHTML ?? '', /Add to Home Screen/);
  assert.match(env.helpEl.innerHTML ?? '', /Hide Toolbar/);

  // Clicking Got it closes the guide
  env.clickHelpClose();
  assert.equal(ctrl.publicState().helpOpen, false);
  assert.equal(env.helpEl.classList.contains('hidden'), true);

  // Clicking button toggles open and closed
  env.clickBtn();
  await flush();
  assert.equal(ctrl.publicState().helpOpen, true);
  env.clickBtn();
  await flush();
  assert.equal(ctrl.publicState().helpOpen, false);
}

// 5. Chrome on iOS (CriOS): Chrome-specific Share location text
{
  const env = makeEnv({
    native: false,
    webkit: false,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/131.0.0.0 Mobile/15E148 Safari/604.1',
  });
  new MobileFullscreenController(env.root, true, { doc: env.doc, win: env.win, screen: env.screen, nav: env.nav });
  assert.match(env.helpEl.innerHTML ?? '', /at the top right/);
  assert.doesNotMatch(env.helpEl.innerHTML ?? '', /Quick Safari option/);
}

// 6. PWA standalone mode hides the button and never requests fullscreen
{
  for (const env of [
    makeEnv({ native: true, standaloneMedia: true }),
    makeEnv({ native: false, navStandalone: true }),
  ]) {
    const ctrl = new MobileFullscreenController(env.root, true, { doc: env.doc, win: env.win, screen: env.screen, nav: env.nav });
    assert.equal(ctrl.publicState().standalone, true);
    assert.equal(env.btn.classList.contains('hidden'), true);
    assert.equal(env.doc.documentElement.classList.contains('pwa-standalone'), true);
    env.emitWin('touchend', {});
    env.emitWin('click', {});
    await flush();
    assert.equal(env.fsRequested, 0);
  }
}

// 7. Desktop (disabled) and WebXR presenting hide the button and never enter
{
  const env = makeEnv({ native: true });
  const ctrl = new MobileFullscreenController(env.root, false, { doc: env.doc, win: env.win, screen: env.screen, nav: env.nav });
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
