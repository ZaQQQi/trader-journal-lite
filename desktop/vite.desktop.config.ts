import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const vendorRoot = path.dirname(fileURLToPath(import.meta.url));
const apiPort = process.env.DESKTOP_API_PORT ?? '18765';
const bootstrap = process.env.DESKTOP_BOOTSTRAP ?? '';

function readAppVersion() {
  for (const candidate of [
    path.join(vendorRoot, 'package.json'),
    path.join(vendorRoot, '..', 'package.json'),
    path.join(vendorRoot, '..', '..', 'package.json'),
  ]) {
    try {
      const v = JSON.parse(fs.readFileSync(candidate, 'utf8')).version;
      if (typeof v === 'string' && v) return v;
    } catch {
      /* try next */
    }
  }
  return '0.0.0';
}

const appVersion = readAppVersion();

/** Desktop-only Vite config: UI + proxy /api → Electron main. Not used by Chrome journal. */
export default defineConfig({
  root: vendorRoot,
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'desktop-html-bootstrap',
      // Dev-server only. Baking bootstrap into `vite build` output pollutes dist/index.html
      // so packaged serveStatic skips inject and client-token stays 401 after restart.
      apply: 'serve',
      transformIndexHtml(html) {
        let next = html.replaceAll('%VITE_APP_VERSION%', appVersion);
        if (!bootstrap) return next;
        next = next.replace(
          /<script\b[^>]*>\s*window\.__JOURNAL_BOOTSTRAP__\s*=\s*(?:["'].*?["']|[^;]*);?\s*<\/script>/gi,
          '',
        );
        const script = `<script>window.__JOURNAL_BOOTSTRAP__=${JSON.stringify(bootstrap)};</script>`;
        return next.includes('</head>') ? next.replace('</head>', `${script}</head>`) : `${script}${next}`;
      },
    },
  ],
  server: {
    host: '127.0.0.1',
    port: Number(process.env.DESKTOP_UI_PORT || 5184),
    strictPort: true,
    open: false,
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${apiPort}`,
        changeOrigin: true,
      },
    },
    watch: {
      ignored: ['**/data/**'],
    },
  },
  resolve: {
    tsconfigPaths: true,
  },
});
