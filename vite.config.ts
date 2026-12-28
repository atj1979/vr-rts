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
        riggerB: path.resolve(root, 'dev/rigger-b.html'),
        unitForge: path.resolve(root, 'dev/unit-forge.html'),
        resourceForge: path.resolve(root, 'dev/resource-forge.html'),
      },
      output: {
        manualChunks(id: string) {
          const norm = id.replace(/\\/g, '/');
          if (norm.includes('/node_modules/three/')) return 'vendor-three';
          if (norm.includes('/src/sim/')) return 'sim';
          if (norm.includes('/src/assets/')) return 'assets';
          if (norm.includes('/src/render/')) return 'render';
          if (norm.includes('/src/ui/')) return 'ui';
          return undefined;
        },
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
