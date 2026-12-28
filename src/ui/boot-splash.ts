/**
 * Lightweight, zero-Three.js controller for the inline `#boot-splash` screen in `index.html`.
 * Keeps progress strictly monotonic, rotates field tips while assets load, handles fatal boot
 * errors cleanly, and removes itself from the DOM once the first frame is ready.
 */

const BOOT_TIPS: readonly string[] = [
  'Tip: Hover glowing veins & relics and press T for Field Ops.',
  'Tip: Plain right-click moves units cleanly — even to pull them off an enemy HQ.',
  'Tip: Try Sandbox (No Enemy) on the main menu to build, test, and zoom freely.',
  'Tip: Press Y for Trench Zoom, or scroll all the way in for a close-up tabletop view.',
  'Tip: In VR, grip or pinch the mesa rim to drag, rotate, and scale the battlefield.',
  'Tip: Press B to open the Build menu and deploy Armories, Outposts, or Auto-Turrets.',
];

let highestPct = 10;
let tipTimer: number | null = null;
let tipIndex = 0;
let settled = false;

function splashEl(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.getElementById('boot-splash');
}

function stopTipTicker(): void {
  if (tipTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(tipTimer);
    tipTimer = null;
  }
}

export function initBootSplash(): void {
  const el = splashEl();
  if (!el || settled || tipTimer !== null || typeof window === 'undefined') return;
  const tipEl = document.getElementById('boot-tip');
  tipIndex = Math.floor(Math.random() * BOOT_TIPS.length);
  if (tipEl) tipEl.textContent = BOOT_TIPS[tipIndex] ?? BOOT_TIPS[0];
  tipTimer = window.setInterval(() => {
    const node = document.getElementById('boot-tip');
    if (!node || settled) {
      stopTipTicker();
      return;
    }
    tipIndex = (tipIndex + 1) % BOOT_TIPS.length;
    node.style.opacity = '0';
    window.setTimeout(() => {
      if (settled) return;
      node.textContent = BOOT_TIPS[tipIndex] ?? BOOT_TIPS[0];
      node.style.opacity = '1';
    }, 180);
  }, 3200);
}

export function setBootProgress(pct: number, label: string): void {
  const el = splashEl();
  if (!el || settled) return;
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  highestPct = Math.max(highestPct, clamped);
  const fill = document.getElementById('boot-bar-fill');
  if (fill) fill.style.width = `${highestPct}%`;
  const pctEl = document.getElementById('boot-pct');
  if (pctEl) pctEl.textContent = `${highestPct}%`;
  const stage = document.getElementById('boot-stage');
  if (stage && label) stage.textContent = label;
}

export function yieldBootFrame(): Promise<void> {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return Promise.resolve();
  }
  if (document.hidden) return Promise.resolve();
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('harness')) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
}

export function failBootSplash(err: unknown): void {
  settled = true;
  stopTipTicker();
  const el = splashEl();
  if (!el) return;
  el.setAttribute('data-state', 'error');
  const stage = document.getElementById('boot-stage');
  if (stage) stage.textContent = 'Boot interrupted';
  const msgEl = document.getElementById('boot-error-msg');
  const detail = err instanceof Error ? err.message : String(err ?? 'Unknown startup error');
  if (msgEl) msgEl.textContent = `Unable to launch Shattered Frontier: ${detail}`;
  const btn = document.getElementById('boot-reload');
  if (btn) {
    btn.onclick = () => {
      window.location.reload();
    };
  }
}

export function dismissBootSplash(instant = false): void {
  const el = splashEl();
  if (!el) return;
  if (el.getAttribute('data-state') === 'error') return;
  setBootProgress(100, 'Frontier Ready');
  settled = true;
  stopTipTicker();
  const reduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.setAttribute('data-state', 'ready');
  el.classList.add('boot-ready');
  if (instant || reduced || typeof window === 'undefined') {
    el.remove();
    return;
  }
  window.setTimeout(() => {
    el.remove();
  }, 320);
}
