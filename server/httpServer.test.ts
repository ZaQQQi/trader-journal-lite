/** @vitest-environment node */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHttpServer, type JournalHttpServer } from './httpServer.ts';
import { ensureApiToken, TOKEN_FILE } from './localApiSecurity.ts';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-http-'));
const distDir = path.join(tmpRoot, 'dist');

function writeDist() {
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(
    path.join(distDir, 'index.html'),
    '<!doctype html><html><head></head><body><div id="root"></div><script>window.__TJ=1</script></body></html>\n',
    'utf8',
  );
}

async function request(
  port: number,
  urlPath: string,
  init: { method?: string; headers?: Record<string, string> } = {},
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method: init.method ?? 'GET',
        headers: init.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

describe('createHttpServer (P1-5)', () => {
  let server: JournalHttpServer | null = null;

  beforeEach(() => {
    writeDist();
    process.env.TJ_APP_DIR = '';
    delete process.env.TJ_APP_DIR;
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.server.close(() => resolve()));
      server = null;
    }
    try {
      if (fs.existsSync(TOKEN_FILE)) fs.unlinkSync(TOKEN_FILE);
    } catch {
      /* ignore */
    }
  });

  it('serves index with CSP nonce and blocks vite/src assets', async () => {
    server = await createHttpServer({
      distDir,
      host: '127.0.0.1',
      port: 0,
      allowEphemeralPort: true,
      blockDevAssets: true,
    });

    const index = await request(server.port, '/', {
      headers: { Host: `127.0.0.1:${server.port}` },
    });
    expect(index.status).toBe(200);
    expect(index.body).toContain('nonce=');
    const csp = String(index.headers['content-security-policy'] ?? '');
    expect(csp).toMatch(/script-src[^;]*'nonce-/);

    const src = await request(server.port, '/src/main.tsx', {
      headers: { Host: `127.0.0.1:${server.port}` },
    });
    expect(src.status).toBe(404);

    const vite = await request(server.port, '/@vite/client', {
      headers: { Host: `127.0.0.1:${server.port}` },
    });
    expect(vite.status).toBe(404);
  });

  it('rejects foreign Host and unauthenticated mutating API', async () => {
    server = await createHttpServer({
      distDir,
      host: '127.0.0.1',
      port: 0,
      allowEphemeralPort: true,
    });

    const badHost = await request(server.port, '/api/launcher-heartbeat', {
      headers: { Host: 'evil.example' },
    });
    expect(badHost.status).toBe(403);

    const noToken = await request(server.port, '/api/journal', {
      method: 'POST',
      headers: {
        Host: `127.0.0.1:${server.port}`,
        Origin: `http://127.0.0.1:${server.port}`,
        'Content-Type': 'application/json',
      },
    });
    expect(noToken.status).toBe(401);

    const token = ensureApiToken();
    const okHb = await request(server.port, '/api/launcher-heartbeat', {
      headers: {
        Host: `127.0.0.1:${server.port}`,
        'X-Journal-Token': token,
      },
    });
    // heartbeat may be 200 without token depending on route — at least Host must pass
    expect(okHb.status).not.toBe(403);

    const alerts = await request(server.port, '/api/price-alerts', {
      headers: {
        Host: `127.0.0.1:${server.port}`,
        'X-Journal-Token': token,
      },
    });
    expect(alerts.status).toBe(200);
    expect(alerts.body).toBe('[]');
  });

  it('launcher heartbeat works without token (tray GET) and marks active on POST', async () => {
    server = await createHttpServer({
      distDir,
      host: '127.0.0.1',
      port: 0,
      allowEphemeralPort: true,
    });
    expect(server.launcherState).toBeTruthy();

    const idle = await request(server.port, '/api/launcher-heartbeat', {
      headers: { Host: `127.0.0.1:${server.port}` },
    });
    expect(idle.status).toBe(200);
    const idleBody = JSON.parse(idle.body) as { active: boolean; ageMs: number | null };
    expect(idleBody.active).toBe(false);

    const post = await request(server.port, '/api/launcher-heartbeat', {
      method: 'POST',
      headers: {
        Host: `127.0.0.1:${server.port}`,
        Origin: `http://127.0.0.1:${server.port}`,
      },
    });
    expect(post.status).toBe(204);

    const live = await request(server.port, '/api/launcher-heartbeat', {
      headers: { Host: `127.0.0.1:${server.port}` },
    });
    expect(live.status).toBe(200);
    const liveBody = JSON.parse(live.body) as { active: boolean; ageMs: number | null };
    expect(liveBody.active).toBe(true);
    expect(liveBody.ageMs).toBeTypeOf('number');
    expect(liveBody.ageMs!).toBeLessThan(5_000);
    // Same freshness rule as start-journal-tray.ps1 ($hbFresh)
    const trayConsidersAlive =
      liveBody.active && liveBody.ageMs != null && liveBody.ageMs < 180_000;
    expect(trayConsidersAlive).toBe(true);
  });
});
