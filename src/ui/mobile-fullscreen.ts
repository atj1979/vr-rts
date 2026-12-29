/**
 * Mobile fullscreen controller with persistent top-left Fullscreen/Exit button.
 *
 * - On browsers with native element fullscreen (Android Chrome, iPadOS Safari),
 *   auto-enters fullscreen on the first user gesture and keeps a persistent
 *   top-left `#mobile-fullscreen-btn` to exit or re-enter.
 * - On browsers without element fullscreen (iPhone Safari & Chrome on iOS, where
 *   Apple blocks programmatic address-bar hiding inside browser tabs), keeps
 *   the button honest (`⛶ Fullscreen`) and opens a compact Add-to-Home-Screen
 *   guide modal instead of faking an active fullscreen state.
 * - In standalone PWA mode (`display-mode: standalone` / `navigator.standalone`),
 *   hides the button because there is no address bar to hide.
 * - Respects explicit exits (button tap or OS Escape/gesture `fullscreenchange`)
 *   so subsequent taps do not hijack the player back into fullscreen.
 * - Null-safe / dependency-injectable for headless Node unit tests.
 */

export interface FullscreenState {
  enabled: boolean;
  active: boolean;
  native: boolean;
  supported: boolean;
  standalone: boolean;
  helpOpen: boolean;
  fallback: boolean;
  userExited: boolean;
}

export interface ClassListLike {
  add(name: string): void;
  remove(name: string): void;
  toggle(name: string, force?: boolean): boolean;
  contains(name: string): boolean;
}

export interface ElementLike {
  id?: string;
  type?: string;
  className?: string;
  textContent: string | null;
  innerHTML?: string;
  classList: ClassListLike;
  dataset: Record<string, string | undefined>;
  setAttribute(name: string, value: string): void;
  appendChild?(child: ElementLike): unknown;
  querySelector?: (selector: string) => ElementLike | null;
  addEventListener(type: string, listener: (ev: EventLike) => void, options?: boolean | AddEventListenerOptions): void;
  requestFullscreen?: (options?: { navigationUI?: 'hide' | 'show' | 'auto' }) => Promise<void> | void;
  webkitRequestFullscreen?: () => Promise<void> | void;
  closest?: (selector: string) => ElementLike | null;
}

export interface EventLike {
  target?: unknown;
  preventDefault?: () => void;
  stopPropagation?: () => void;
}

export interface DocumentLike {
  fullscreenEnabled?: boolean;
  webkitFullscreenEnabled?: boolean;
  fullscreenElement?: unknown;
  webkitFullscreenElement?: unknown;
  documentElement: ElementLike;
  createElement(tag: string): ElementLike;
  addEventListener(type: string, listener: (ev: EventLike) => void, options?: boolean | AddEventListenerOptions): void;
  exitFullscreen?: () => Promise<void> | void;
  webkitExitFullscreen?: () => Promise<void> | void;
}

export interface WindowLike {
  scrollTo?: (x: number, y: number) => void;
  matchMedia?: (query: string) => { matches: boolean };
  addEventListener(type: string, listener: (ev: EventLike) => void, options?: boolean | AddEventListenerOptions): void;
  dispatchEvent?: (ev: Event) => boolean;
}

export interface ScreenLike {
  orientation?: { lock?: (mode: string) => Promise<void> };
}

export interface NavigatorLike {
  standalone?: boolean;
  userAgent?: string;
}

export interface MobileFullscreenEnv {
  doc?: DocumentLike;
  win?: WindowLike;
  screen?: ScreenLike;
  nav?: NavigatorLike;
}

const BTN_ID = 'mobile-fullscreen-btn';
const HELP_ID = 'mobile-fs-help';
const HELP_CLOSE_ID = 'mobile-fs-help-close';

function isTargetInside(target: EventLike['target'], id: string): boolean {
  const el = target as ElementLike | null | undefined;
  if (!el) return false;
  if (el.id === id) return true;
  if (typeof el.closest === 'function' && el.closest(`#${id}`)) return true;
  return false;
}

export class MobileFullscreenController {
  private readonly doc: DocumentLike | null;
  private readonly win: WindowLike | null;
  private readonly screen: ScreenLike | null;
  private readonly nav: NavigatorLike | null;
  private readonly btn: ElementLike | null;
  private readonly helpEl: ElementLike | null;

  private enabled: boolean;
  private presenting = false;
  private helpOpen = false;
  private entering = false;
  private userExited = false;
  private wasNative = false;
  private listenersAttached = false;

  constructor(root: ElementLike | HTMLElement | null, enabled: boolean, env: MobileFullscreenEnv = {}) {
    this.doc = env.doc ?? (typeof document !== 'undefined' ? (document as unknown as DocumentLike) : null);
    this.win = env.win ?? (typeof window !== 'undefined' ? (window as unknown as WindowLike) : null);
    this.screen = env.screen ?? (typeof screen !== 'undefined' ? (screen as unknown as ScreenLike) : null);
    this.nav = env.nav ?? (typeof navigator !== 'undefined' ? (navigator as unknown as NavigatorLike) : null);
    this.enabled = enabled;
    this.wasNative = this.isNativeFullscreen();

    if (root && this.doc && typeof (root as ElementLike).appendChild === 'function') {
      const btn = this.doc.createElement('button');
      btn.id = BTN_ID;
      btn.type = 'button';
      btn.className = 'mobile-fs-btn hidden';
      btn.dataset.testid = BTN_ID;
      btn.setAttribute('aria-label', 'Enter Fullscreen');

      const swallow = (ev: EventLike) => {
        ev.stopPropagation?.();
      };
      btn.addEventListener('pointerdown', swallow, { passive: false });
      btn.addEventListener('touchstart', swallow, { passive: false });
      btn.addEventListener('click', (ev) => {
        ev.preventDefault?.();
        ev.stopPropagation?.();
        void this.toggle();
      });

      (root as ElementLike).appendChild!(btn);
      this.btn = btn;

      const helpEl = this.doc.createElement('div');
      helpEl.id = HELP_ID;
      helpEl.className = 'mobile-fs-help hidden';
      helpEl.dataset.testid = HELP_ID;
      helpEl.setAttribute('role', 'dialog');
      helpEl.setAttribute('aria-modal', 'true');
      helpEl.setAttribute('aria-label', 'Fullscreen on Mobile');
      helpEl.innerHTML = this.buildHelpMarkup();

      helpEl.addEventListener('pointerdown', swallow, { passive: false });
      helpEl.addEventListener('touchstart', swallow, { passive: false });
      helpEl.addEventListener('click', (ev) => {
        ev.stopPropagation?.();
        if (ev.target === helpEl) {
          ev.preventDefault?.();
          this.closeHelp();
        }
      });

      const closeBtn = helpEl.querySelector?.(`#${HELP_CLOSE_ID}`) ?? null;
      closeBtn?.addEventListener('click', (ev) => {
        ev.preventDefault?.();
        ev.stopPropagation?.();
        this.closeHelp();
      });

      (root as ElementLike).appendChild!(helpEl);
      this.helpEl = helpEl;
    } else {
      this.btn = null;
      this.helpEl = null;
    }

    if (this.enabled) {
      this.attachListeners();
    }
    this.syncUi();
  }

  private buildHelpMarkup(): string {
    const ua = this.nav?.userAgent ?? '';
    const isCriOS = /CriOS/i.test(ua);
    const isIPhone = /iPhone|iPod/i.test(ua);
    const isIOS = /iPhone|iPod|iPad/i.test(ua);

    const heading = isIPhone ? 'Fullscreen on iPhone' : 'Hide Address Bar';
    const lead = isIOS
      ? 'iOS does not allow websites to hide the address bar inside a browser tab.'
      : 'This browser does not allow websites to hide the address bar inside a tab.';
    const shareStep = isCriOS
      ? '<strong>True Fullscreen:</strong> Tap <strong>Share (↑)</strong> at the top right → <strong>Add to Home Screen</strong>, then launch <strong>Shattered Frontier</strong> from your Home Screen.'
      : '<strong>True Fullscreen:</strong> Tap <strong>Share (↑)</strong> → <strong>Add to Home Screen</strong>, then launch <strong>Shattered Frontier</strong> from your Home Screen.';
    const safariStep = isCriOS
      ? ''
      : '<li><strong>Quick Safari option:</strong> Tap <strong>Page Settings / aA</strong> in the address bar → <strong>Hide Toolbar</strong>.</li>';

    return [
      '<div class="mobile-fs-help-card">',
      `<h3>${heading}</h3>`,
      `<p>${lead}</p>`,
      '<ol>',
      `<li>${shareStep}</li>`,
      safariStep,
      '</ol>',
      '<div class="mobile-fs-help-actions">',
      `<button id="${HELP_CLOSE_ID}" data-testid="${HELP_CLOSE_ID}" type="button" class="mobile-fs-help-close">Got it</button>`,
      '</div>',
      '</div>',
    ].join('');
  }

  private get isStandalone(): boolean {
    if (this.nav?.standalone === true) return true;
    if (this.win?.matchMedia?.('(display-mode: standalone)').matches === true) return true;
    return false;
  }

  private get nativeSupported(): boolean {
    if (!this.doc) return false;
    const el = this.doc.documentElement;
    const hasStandard = typeof el.requestFullscreen === 'function' && this.doc.fullscreenEnabled !== false;
    const hasWebkit = typeof el.webkitRequestFullscreen === 'function' && this.doc.webkitFullscreenEnabled !== false;
    return hasStandard || hasWebkit;
  }

  private isNativeFullscreen(): boolean {
    if (!this.doc) return false;
    return Boolean(this.doc.fullscreenElement || this.doc.webkitFullscreenElement);
  }

  get active(): boolean {
    return this.isNativeFullscreen();
  }

  private attachListeners(): void {
    if (this.listenersAttached) return;
    this.listenersAttached = true;

    const onGesture = (ev: EventLike) => {
      if (
        !this.enabled ||
        this.presenting ||
        this.isStandalone ||
        !this.nativeSupported ||
        this.entering ||
        this.active ||
        this.userExited ||
        this.helpOpen
      ) {
        return;
      }
      if (isTargetInside(ev.target, BTN_ID) || isTargetInside(ev.target, HELP_ID)) return;
      void this.enter(false);
    };

    this.win?.addEventListener('touchend', onGesture, { capture: true, passive: true });
    this.win?.addEventListener('click', onGesture, { capture: true, passive: true });

    const onFsChange = () => {
      const nowNative = this.isNativeFullscreen();
      if (nowNative) {
        this.userExited = false;
        this.helpOpen = false;
        this.doc?.documentElement.classList.add('mobile-fullscreen');
        this.screen?.orientation?.lock?.('landscape')?.catch?.(() => {});
      } else if (this.wasNative && !nowNative) {
        this.userExited = true;
        this.doc?.documentElement.classList.remove('mobile-fullscreen');
      }
      this.wasNative = nowNative;
      this.syncUi();
      this.notifyResize();
    };

    this.doc?.addEventListener('fullscreenchange', onFsChange);
    this.doc?.addEventListener('webkitfullscreenchange', onFsChange);
  }

  private notifyResize(): void {
    if (!this.win?.dispatchEvent || typeof Event === 'undefined') return;
    try {
      this.win.dispatchEvent(new Event('resize'));
    } catch {
      /* ignore in minimal test envs */
    }
  }

  openHelp(): void {
    if (!this.enabled || this.presenting || this.isStandalone) return;
    this.helpOpen = true;
    this.syncUi();
  }

  closeHelp(): void {
    if (!this.helpOpen) return;
    this.helpOpen = false;
    this.syncUi();
  }

  enable(): void {
    this.enabled = true;
    this.attachListeners();
    this.syncUi();
  }

  setPresenting(presenting: boolean): void {
    this.presenting = presenting;
    if (presenting) this.helpOpen = false;
    this.doc?.documentElement.classList.toggle('vr-presenting', presenting);
    this.syncUi();
  }

  async enter(fromUserButton = true): Promise<boolean> {
    if (!this.enabled || this.presenting || !this.doc || this.isStandalone) return false;
    if (!this.nativeSupported) {
      if (fromUserButton) this.openHelp();
      return false;
    }
    if (this.active || this.entering) return this.active;

    if (fromUserButton) {
      this.userExited = false;
      this.helpOpen = false;
    }

    const el = this.doc.documentElement;
    this.entering = true;
    try {
      if (typeof el.requestFullscreen === 'function' && this.doc.fullscreenEnabled !== false) {
        let req: Promise<void> | void;
        try {
          req = el.requestFullscreen({ navigationUI: 'hide' });
        } catch {
          req = el.requestFullscreen();
        }
        await req;
        this.wasNative = this.isNativeFullscreen();
        if (this.wasNative) {
          el.classList.add('mobile-fullscreen');
          this.screen?.orientation?.lock?.('landscape')?.catch?.(() => {});
        }
      } else if (typeof el.webkitRequestFullscreen === 'function' && this.doc.webkitFullscreenEnabled !== false) {
        const req = el.webkitRequestFullscreen();
        if (req && typeof (req as Promise<void>).then === 'function') {
          await req;
        }
        if (this.isNativeFullscreen()) {
          this.wasNative = true;
          el.classList.add('mobile-fullscreen');
          this.screen?.orientation?.lock?.('landscape')?.catch?.(() => {});
        }
      }
    } catch {
      // Do not mark userExited or fake active fullscreen; a subsequent click or button tap may succeed.
    } finally {
      this.entering = false;
    }

    this.syncUi();
    this.notifyResize();
    return this.active;
  }

  async exit(): Promise<void> {
    this.userExited = true;
    this.helpOpen = false;
    this.doc?.documentElement.classList.remove('mobile-fullscreen');

    if (this.doc && this.isNativeFullscreen()) {
      try {
        if (typeof this.doc.exitFullscreen === 'function') {
          await this.doc.exitFullscreen();
        } else if (typeof this.doc.webkitExitFullscreen === 'function') {
          await this.doc.webkitExitFullscreen();
        }
      } catch {
        /* ignore */
      }
      this.wasNative = this.isNativeFullscreen();
    }

    this.syncUi();
    this.notifyResize();
  }

  async toggle(): Promise<void> {
    if (this.active) {
      await this.exit();
    } else if (!this.nativeSupported) {
      if (this.helpOpen) this.closeHelp();
      else this.openHelp();
    } else {
      await this.enter(true);
    }
  }

  private syncUi(): void {
    const standalone = this.isStandalone;
    this.doc?.documentElement.classList.toggle('pwa-standalone', standalone);
    const show = this.enabled && !this.presenting && !standalone;

    if (this.btn) {
      this.btn.classList.toggle('hidden', !show);
      if (this.active) {
        this.btn.textContent = '✕ Exit Fullscreen';
        this.btn.setAttribute('aria-label', 'Exit Fullscreen');
        this.btn.dataset.state = 'fullscreen';
      } else {
        this.btn.textContent = '⛶ Fullscreen';
        this.btn.setAttribute('aria-label', 'Enter Fullscreen');
        this.btn.dataset.state = 'windowed';
      }
      this.btn.dataset.native = this.nativeSupported ? 'true' : 'false';
    }

    if (this.helpEl) {
      this.helpEl.classList.toggle('hidden', !this.helpOpen || !show);
    }
  }

  publicState(): FullscreenState {
    return {
      enabled: this.enabled,
      active: this.active,
      native: this.isNativeFullscreen(),
      supported: this.nativeSupported,
      standalone: this.isStandalone,
      helpOpen: this.helpOpen,
      fallback: false,
      userExited: this.userExited,
    };
  }
}
