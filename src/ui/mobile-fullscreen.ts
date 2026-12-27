/**
 * Mobile fullscreen controller with persistent top-left Exit/Enter Fullscreen button.
 *
 * - Automatically enters fullscreen on the first user gesture on touch/mobile devices
 *   (uses native Fullscreen API with `navigationUI: 'hide'`, falling back to CSS
 *   `html.mobile-fullscreen` + scroll hide on browsers without element fullscreen like iPhone Safari).
 * - Keeps a persistent top-left `#mobile-fullscreen-btn` visible on mobile (hidden on desktop
 *   and during WebXR presentation) so players can always exit or re-enter fullscreen.
 * - Respects explicit exits (button tap or OS Escape/gesture `fullscreenchange`) so subsequent
 *   taps do not hijack the player back into fullscreen.
 * - Null-safe / dependency-injectable for headless Node unit tests.
 */

export interface FullscreenState {
  enabled: boolean;
  active: boolean;
  native: boolean;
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
  classList: ClassListLike;
  dataset: Record<string, string | undefined>;
  setAttribute(name: string, value: string): void;
  appendChild?(child: ElementLike): unknown;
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
  addEventListener(type: string, listener: (ev: EventLike) => void, options?: boolean | AddEventListenerOptions): void;
  dispatchEvent?: (ev: Event) => boolean;
}

export interface ScreenLike {
  orientation?: { lock?: (mode: string) => Promise<void> };
}

export interface MobileFullscreenEnv {
  doc?: DocumentLike;
  win?: WindowLike;
  screen?: ScreenLike;
}

const BTN_ID = 'mobile-fullscreen-btn';

export class MobileFullscreenController {
  private readonly doc: DocumentLike | null;
  private readonly win: WindowLike | null;
  private readonly screen: ScreenLike | null;
  private readonly btn: ElementLike | null;

  private enabled: boolean;
  private presenting = false;
  private immersiveFallback = false;
  private userExited = false;
  private wasNative = false;
  private listenersAttached = false;

  constructor(root: ElementLike | HTMLElement | null, enabled: boolean, env: MobileFullscreenEnv = {}) {
    this.doc = env.doc ?? (typeof document !== 'undefined' ? (document as unknown as DocumentLike) : null);
    this.win = env.win ?? (typeof window !== 'undefined' ? (window as unknown as WindowLike) : null);
    this.screen = env.screen ?? (typeof screen !== 'undefined' ? (screen as unknown as ScreenLike) : null);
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
    } else {
      this.btn = null;
    }

    if (this.enabled) {
      this.attachListeners();
    }
    this.syncUi();
  }

  private get nativeSupported(): boolean {
    if (!this.doc) return false;
    if (this.doc.fullscreenEnabled === false) return false;
    const el = this.doc.documentElement;
    return typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function';
  }

  private isNativeFullscreen(): boolean {
    if (!this.doc) return false;
    return Boolean(this.doc.fullscreenElement || this.doc.webkitFullscreenElement);
  }

  get active(): boolean {
    return this.isNativeFullscreen() || this.immersiveFallback;
  }

  private attachListeners(): void {
    if (this.listenersAttached) return;
    this.listenersAttached = true;

    const onGesture = (ev: EventLike) => {
      if (!this.enabled || this.presenting || this.active || this.userExited) return;
      const target = ev.target as ElementLike | null | undefined;
      if (target && typeof target.closest === 'function' && target.closest(`#${BTN_ID}`)) return;
      if (target && target.id === BTN_ID) return;
      void this.enter();
    };

    this.win?.addEventListener('touchend', onGesture, { capture: true, passive: true });
    this.win?.addEventListener('click', onGesture, { capture: true, passive: true });

    const onFsChange = () => {
      const nowNative = this.isNativeFullscreen();
      if (this.wasNative && !nowNative) {
        this.userExited = true;
        this.immersiveFallback = false;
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

  private applyFallback(): void {
    this.immersiveFallback = true;
    this.doc?.documentElement.classList.add('mobile-fullscreen');
    try {
      this.win?.scrollTo?.(0, 1);
    } catch {
      /* ignore */
    }
  }

  enable(): void {
    this.enabled = true;
    this.attachListeners();
    this.syncUi();
  }

  setPresenting(presenting: boolean): void {
    this.presenting = presenting;
    this.doc?.documentElement.classList.toggle('vr-presenting', presenting);
    this.syncUi();
  }

  async enter(): Promise<boolean> {
    if (!this.enabled || this.presenting || !this.doc) return false;
    this.userExited = false;

    const el = this.doc.documentElement;
    let enteredNative = false;
    if (this.nativeSupported) {
      if (typeof el.requestFullscreen === 'function') {
        try {
          await el.requestFullscreen({ navigationUI: 'hide' });
          enteredNative = true;
        } catch {
          try {
            await el.requestFullscreen();
            enteredNative = true;
          } catch {
            enteredNative = false;
          }
        }
      } else if (typeof el.webkitRequestFullscreen === 'function') {
        try {
          await el.webkitRequestFullscreen();
          enteredNative = true;
        } catch {
          enteredNative = false;
        }
      }
    }

    if (enteredNative) {
      this.wasNative = this.isNativeFullscreen();
      if (!this.wasNative) {
        // Some WebViews resolve without actually populating fullscreenElement.
        this.applyFallback();
      } else {
        this.immersiveFallback = false;
        el.classList.add('mobile-fullscreen');
      }
    } else {
      this.applyFallback();
    }

    this.screen?.orientation?.lock?.('landscape')?.catch?.(() => {});
    this.syncUi();
    this.notifyResize();
    return this.active;
  }

  async exit(): Promise<void> {
    this.userExited = true;
    this.immersiveFallback = false;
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
    if (this.active) await this.exit();
    else await this.enter();
  }

  private syncUi(): void {
    if (!this.btn) return;
    const show = this.enabled && !this.presenting;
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
  }

  publicState(): FullscreenState {
    return {
      enabled: this.enabled,
      active: this.active,
      native: this.isNativeFullscreen(),
      fallback: this.immersiveFallback,
      userExited: this.userExited,
    };
  }
}
