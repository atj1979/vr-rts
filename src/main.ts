import './style.css';
import './globals.ts';
import { failBootSplash, initBootSplash, setBootProgress } from './ui/boot-splash.ts';

const root = document.querySelector('#app');
if (!root) throw new Error('Missing #app');

initBootSplash();

const params = new URLSearchParams(location.search);
if (params.has('iwer')) {
  setBootProgress(16, 'Initializing WebXR Emulator…');
  const { XRDevice, metaQuest3 } = await import('iwer');
  const device = new XRDevice(metaQuest3);
  device.installRuntime({ forceInstall: true });
  device.stereoEnabled = true;
  device.position.set(0, 1.6, 1.2);
  window.__iwer = device as unknown as Window['__iwer'];
}

try {
  setBootProgress(24, 'Loading Frontier Engine…');
  const { boot } = await import('./game.ts');
  await boot(root as HTMLElement);
} catch (err) {
  console.error('Failed to boot Shattered Frontier:', err);
  failBootSplash(err);
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      /* offline SW unavailable in private browsing or restricted WebViews */
    });
  });
}
