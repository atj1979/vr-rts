import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = path.dirname(fileURLToPath(import.meta.url));

// GitHub Pages project site: https://atj1979.github.io/vr-rts/
export default defineConfig({
  base: '/vr-rts/',
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        main: path.resolve(root, 'index.html'),
        dev: path.resolve(root, 'dev/index.html'),
      },
    },
  },
  server: {
    host: true,
    port: 5173,
    watch: {
      ignored: ['**/tests/xr/artifacts/**', '**/tests/xr/results/**', '**/test-results/**', '**/playwright-report/**'],
    },
  },
});
