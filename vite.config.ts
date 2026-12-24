import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { visualizer } from 'rollup-plugin-visualizer';
import { journalLocalApiPlugins } from './server/viteLocalApiPlugin.ts';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const appVersion = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'),
).version as string;

/** Replace `%VITE_APP_VERSION%` in index.html (splash) from root package.json. */
function htmlAppVersionPlugin(): Plugin {
  return {
    name: 'html-app-version',
    transformIndexHtml(html) {
      return html.replaceAll('%VITE_APP_VERSION%', appVersion);
    },
  };
}

const analyze = process.env.ANALYZE === '1' || process.env.ANALYZE === 'true';

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  plugins: [
    react(),
    tailwindcss(),
    htmlAppVersionPlugin(),
    ...journalLocalApiPlugins(),
    analyze
      ? visualizer({
          filename: 'stats.html',
          gzipSize: true,
          brotliSize: true,
          open: false,
          template: 'treemap',
        })
      : null,
  ].filter(Boolean) as Plugin[],
  server: {
    host: '127.0.0.1',
    port: Number(process.env.TJ_DEV_PORT || 5173),
    strictPort: true,
    open: false,
    watch: {
      ignored: ['**/data/**'],
    },
  },
  preview: {
    host: '127.0.0.1',
    port: Number(process.env.TJ_DEV_PORT || 5173),
    strictPort: true,
  },
  resolve: {
    tsconfigPaths: true,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const norm = id.replace(/\\/g, '/').toLowerCase();
          // Always claim React first. Putting /src/aave* in manualChunks caused
          // Rolldown to park React inside aave-*.js; PriceAlerts then did
          // `import {X as react} from './aave-*.js'` and crashed on open.
          if (
            norm.includes('node_modules/react-dom') ||
            norm.includes('node_modules/scheduler') ||
            norm.includes('node_modules/react/') ||
            norm.endsWith('node_modules/react/index.js') ||
            /\/react\.production(\.min)?\.js$/.test(norm) ||
            /\/react-jsx-runtime/.test(norm) ||
            /\/react-jsx-dev-runtime/.test(norm) ||
            // Keep TanStack Virtual on the same React instance as react-vendor.
            norm.includes('node_modules/@tanstack/react-virtual') ||
            norm.includes('node_modules/@tanstack/virtual-core')
          ) {
            return 'react-vendor';
          }
          if (
            norm.includes('node_modules/viem') ||
            norm.includes('node_modules/ox') ||
            norm.includes('node_modules/abitype')
          ) {
            return 'viem';
          }
          if (norm.includes('node_modules/lightweight-charts')) {
            return 'lightweight-charts';
          }
          // Do not force /src/aave* into manualChunks: Rolldown still parks React
          // inside that chunk (PriceAlerts then imports React from aave → crash).
          // Lazy LandingMarkets/Portfolio + viem manualChunk already split AAVE.
          if (norm.includes('/server/economiccalendar')) {
            return 'calendar';
          }
        },
      },
    },
  },
});
