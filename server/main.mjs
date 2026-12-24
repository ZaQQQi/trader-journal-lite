/**
 * Production WEB entry: serves dist/ + local API on 127.0.0.1:5173 (no Vite/HMR).
 * Usage: npm run build && npm start
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHttpServer } from './httpServer.ts';
import { getProjectDataDir } from './appDataPaths.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const host = '127.0.0.1';
const port = Number(process.env.TJ_WEB_PORT || 5173);

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('[web] dist/index.html missing. Run: npm run build');
  process.exit(1);
}

const startedAt = Date.now();
const httpServer = await createHttpServer({
  distDir,
  host,
  port,
  allowEphemeralPort: false,
  blockDevAssets: true,
});

const readyMs = Date.now() - startedAt;
console.log(`[web] listening http://${host}:${httpServer.port}/  (ready ${readyMs} ms)`);
console.log(`[web] data → ${getProjectDataDir()}`);

function shutdown(code = 0) {
  httpServer.server.close(() => process.exit(code));
  setTimeout(() => process.exit(code), 2000).unref();
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
