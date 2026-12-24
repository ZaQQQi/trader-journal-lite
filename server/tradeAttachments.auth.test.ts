/** @vitest-environment node */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-att-auth-'));
const tmpData = path.join(tmpRoot, 'data');
fs.mkdirSync(tmpData, { recursive: true });

vi.mock('./appDataPaths.ts', () => ({
  getProjectDataDir: () => tmpData,
  getTraderJournalAppDir: () => tmpRoot,
  getApiTokenFilePath: () => path.join(tmpData, '.api-token'),
}));

vi.stubEnv('npm_lifecycle_event', 'build');

const { ensureApiToken, rotateApiToken, setJournalListenPort } = await import('./localApiSecurity.ts');
const { handleLocalApiRequest } = await import('./localApiMiddleware.ts');

type MockRes = ServerResponse & {
  statusCode: number;
  body: string;
  ended: Promise<void>;
};

function mockReq(
  method: string,
  url: string,
  headers: Record<string, string> = {},
  body?: string,
): IncomingMessage {
  const chunks = body ? [Buffer.from(body)] : [];
  return {
    method,
    url,
    socket: { remoteAddress: '127.0.0.1' },
    headers: {
      host: '127.0.0.1:5173',
      origin: 'http://127.0.0.1:5173',
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    on(event: string, cb: (...args: unknown[]) => void) {
      if (event === 'data') {
        for (const c of chunks) cb(c);
      }
      if (event === 'end') queueMicrotask(() => cb());
      return this;
    },
    resume() {
      return this;
    },
  } as unknown as IncomingMessage;
}

function mockRes(): MockRes {
  let resolveEnded!: () => void;
  const ended = new Promise<void>((resolve) => {
    resolveEnded = resolve;
  });
  const headers: Record<string, string> = {};
  return {
    statusCode: 200,
    body: '',
    ended,
    setHeader: vi.fn((key: string, value: string) => {
      headers[key.toLowerCase()] = value;
    }),
    getHeader: vi.fn((key: string) => headers[key.toLowerCase()]),
    end: vi.fn(function (this: MockRes, chunk?: string | Buffer) {
      if (chunk != null) this.body = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      resolveEnded();
    }),
  } as unknown as MockRes;
}

async function run(
  method: string,
  url: string,
  headers: Record<string, string> = {},
  body?: string,
): Promise<number> {
  const res = mockRes();
  handleLocalApiRequest(mockReq(method, url, headers, body), res, () => {
    res.statusCode = 404;
    res.end('next');
  });
  await Promise.race([res.ended, new Promise<void>((r) => setTimeout(r, 3000))]);
  return res.statusCode;
}

const payload = JSON.stringify({
  id: 'attauthid00000001',
  name: 'a.png',
  mime: 'image/png',
  dataBase64: Buffer.from('png-bytes').toString('base64'),
});

describe('trade-attachments auth', () => {
  beforeAll(() => {
    setJournalListenPort(5173);
  });

  beforeEach(() => {
    rotateApiToken();
    const dir = path.join(tmpData, 'trade-attachments');
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  });

  afterAll(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('POST without token → 401', async () => {
    await expect(run('POST', '/api/trade-attachments', {}, payload)).resolves.toBe(401);
  });

  it('POST with token → 204', async () => {
    const token = ensureApiToken();
    await expect(
      run('POST', '/api/trade-attachments', { 'x-journal-token': token }, payload),
    ).resolves.toBe(204);
  });

  it('GET /:id without token → 401; with token → 200 after upload', async () => {
    const token = ensureApiToken();
    expect(
      await run('POST', '/api/trade-attachments', { 'x-journal-token': token }, payload),
    ).toBe(204);
    expect(await run('GET', '/api/trade-attachments/attauthid00000001')).toBe(401);
    expect(
      await run('GET', '/api/trade-attachments/attauthid00000001', {
        'x-journal-token': token,
      }),
    ).toBe(200);
  });

  it('DELETE without token → 401; with token → 204', async () => {
    const token = ensureApiToken();
    expect(
      await run('POST', '/api/trade-attachments', { 'x-journal-token': token }, payload),
    ).toBe(204);
    expect(await run('DELETE', '/api/trade-attachments/attauthid00000001')).toBe(401);
    expect(
      await run('DELETE', '/api/trade-attachments/attauthid00000001', {
        'x-journal-token': token,
      }),
    ).toBe(204);
  });
});
