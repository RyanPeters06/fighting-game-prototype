import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * `base: './'` keeps every emitted asset path relative, which is what lets the
 * same `dist/` folder work on GitHub Pages (served from a repo subpath) and on
 * Vercel (served from the domain root) with no rebuild.
 */
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    rollupOptions: {
      output: {
        // Phaser is by far the largest dependency and changes far less often
        // than game code, so give it its own long-lived cache entry.
        manualChunks: {
          phaser: ['phaser'],
          react: ['react', 'react-dom'],
        },
      },
    },
  },
  server: {
    port: 5173,
  },
});
