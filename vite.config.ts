import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ command }) => {
  return {
    // Use '/' in Vite dev server so preview/proxy hosts resolve cleanly, and
    // relative './' in production builds for GitHub Pages repository subpaths.
    base: command === 'build' ? './' : '/',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs still resolve in production builds.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    optimizeDeps: {
      // Keep jassub un-prebundled so Vite preserves its worker new URL('./worker/worker.js', import.meta.url),
      // while pre-bundling its CJS deps and lazy-loaded media engines so dev dynamic imports resolve instantly.
      include: ['throughput', 'rvfc-polyfill', 'movi-player/player', '@cryguy/mkv-subtitle-extractor'],
      exclude: ['jassub'],
    },
    worker: {
      format: 'es' as const,
    },
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      // Allow AI Studio preview URLs, Cloud Run hosts, and reverse proxies (Vite 8 blocks unknown Host headers by default).
      allowedHosts: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      allowedHosts: true,
    },
  };
});
