/**
 * Starts production WEB (dist + API) on a free port with a temp TJ_APP_DIR.
 * Writes base URL to e2e/.runtime.json for Playwright.
 */
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assertForbiddenPorts, assertSafeE2eDataDir } from './assertSafeDataDir.mjs';

const journalRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtimeFile = path.join(journalRoot, 'e2e', '.runtime.json');
const FORBIDDEN = new Set([5173, 5175]);

function claimPort(preferred) {
  return new Promise((resolve, reject) => {
    let port = preferred;
    const tryListen = () => {
      if (FORBIDDEN.has(port)) {
        reject(new Error(`E2E port ${port} is forbidden`));
        return;
      }
      const srv = net.createServer();
      srv.unref();
      srv.on('error', (err) => {
        if (/** @type {NodeJS.ErrnoException} */ (err).code === 'EADDRINUSE' && port < preferred + 40) {
          port += 1;
          if (FORBIDDEN.has(port)) port += 1;
          tryListen();
          return;
        }
        reject(err);
      });
      srv.listen(port, '127.0.0.1', () => {
        const addr = srv.address();
        const p = typeof addr === 'object' && addr ? addr.port : port;
        srv.close(() => resolve(p));
      });
    };
    tryListen();
  });
}

async function waitForHealth(baseUrl, timeoutMs = 60_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/launcher-heartbeat`);
      if (res.ok || res.status === 200) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`E2E server did not become ready: ${baseUrl}`);
}

const distIndex = path.join(journalRoot, 'dist', 'index.html');
if (!fs.existsSync(distIndex)) {
  console.error('[e2e] dist/index.html missing — run npm run build first');
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const appDir = assertSafeE2eDataDir(path.join(os.tmpdir(), `tj-e2e-${stamp}`));
const preferred = Number(process.env.TJ_E2E_PORT) || 5188;
assertForbiddenPorts(preferred);
const port = await claimPort(preferred);
assertForbiddenPorts(port);

const dataDir = path.join(appDir, 'app-data');
fs.mkdirSync(dataDir, { recursive: true });

const env = {
  ...process.env,
  TJ_APP_DIR: appDir,
  TJ_TOKEN_FILE: path.join(appDir, '.api-token'),
  TJ_WEB_PORT: String(port),
  // Avoid desktop-mode confusion; WEB uses TJ_APP_DIR/app-data when set.
};

const child = spawn(
  process.execPath,
  ['--experimental-strip-types', path.join(journalRoot, 'server', 'main.mjs')],
  {
    cwd: journalRoot,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  },
);

let stdout = '';
child.stdout?.on('data', (buf) => {
  const s = String(buf);
  stdout += s;
  process.stdout.write(s);
});
child.stderr?.on('data', (buf) => {
  process.stderr.write(buf);
});

const baseURL = `http://127.0.0.1:${port}`;
fs.writeFileSync(
  runtimeFile,
  JSON.stringify(
    {
      baseURL,
      port,
      appDir,
      dataDir,
      pid: child.pid,
      startedAt: new Date().toISOString(),
    },
    null,
    2,
  ),
  'utf8',
);

console.log(`[e2e] TJ_APP_DIR=${appDir}`);
console.log(`[e2e] listening ${baseURL}`);

try {
  await waitForHealth(baseURL);
  console.log('[e2e] health ok');
} catch (err) {
  child.kill();
  console.error(err);
  console.error('[e2e] server stdout:\n', stdout);
  process.exit(1);
}

function shutdown() {
  try {
    child.kill();
  } catch {
    /* ignore */
  }
  try {
    if (fs.existsSync(runtimeFile)) fs.unlinkSync(runtimeFile);
  } catch {
    /* ignore */
  }
}

process.on('SIGINT', () => {
  shutdown();
  process.exit(0);
});
process.on('SIGTERM', () => {
  shutdown();
  process.exit(0);
});
process.on('exit', shutdown);

// Keep alive for Playwright webServer
await new Promise(() => {});
