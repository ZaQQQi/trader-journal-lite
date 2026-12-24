/** @vitest-environment node */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-dns-rebind-'));
const tmpData = path.join(tmpRoot, 'data');
const tmpApp = path.join(tmpRoot, 'app');
fs.mkdirSync(tmpData, { recursive: true });
fs.mkdirSync(tmpApp, { recursive: true });

vi.mock('./appDataPaths.ts', () => ({
  getProjectDataDir: () => tmpData,
  getTraderJournalAppDir: () => tmpApp,
  getJournalChartsFilePath: () => path.join(tmpData, 'journal-charts.json'),
  getApiTokenFilePath: () => path.join(tmpData, '.api-token'),
}));

vi.stubEnv('npm_lifecycle_event', 'build');

const {
  ensureApiToken,
  rotateApiToken,
  setJournalListenPort,
  TOKEN_FILE,
  safeEqualString,
} = await import('./localApiSecurity.ts');
const { handleLocalApiRequest } = await import('./localApiMiddleware.ts');
const { resolveSafePathUnderRoot, tryDecodeURIComponent } = await import('./staticPathSafety.ts');
const { listCspHostsForReport } = await import('./journalCsp.ts');

type MockRes = ServerResponse & {
  statusCode: number;
  body: string;
  headers: Record<string, string>;
  ended: Promise<void>;
};

function mockReq(
  method: string,
  url: string,
  headers: Record<string, string> = {},
): IncomingMessage {
  return {
    method,
    url,
    socket: { remoteAddress: '127.0.0.1' },
    headers: { host: '127.0.0.1:5173', ...headers },
  } as IncomingMessage;
}

function mockRes(): MockRes {
  let resolveEnded!: () => void;
  const ended = new Promise<void>((resolve) => {
    resolveEnded = resolve;
  });
  const res = {
    statusCode: 200,
    body: '',
    headers: {} as Record<string, string>,
    ended,
    setHeader: vi.fn((key: string, value: string) => {
      res.headers[key.toLowerCase()] = value;
    }),
    getHeader: vi.fn((key: string) => res.headers[key.toLowerCase()]),
    end: vi.fn(function (this: MockRes, chunk?: string | Buffer) {
      if (chunk != null) this.body = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      resolveEnded();
    }),
  } as unknown as MockRes;
  return res;
}

async function request(
  method: string,
  url: string,
  headers: Record<string, string> = {},
): Promise<MockRes> {
  const res = mockRes();
  handleLocalApiRequest(mockReq(method, url, headers), res, () => {
    res.statusCode = 404;
    res.end('next');
  });
  await Promise.race([res.ended, new Promise<void>((r) => setTimeout(r, 2000))]);
  return res;
}

describe('DNS rebinding and auth hardening', () => {
  beforeEach(() => {
    setJournalListenPort(5173);
    rotateApiToken();
    fs.writeFileSync(path.join(tmpData, 'trades.json'), '[]', 'utf8');
  });

  afterAll(() => {
    try {
      if (fs.existsSync(TOKEN_FILE)) fs.unlinkSync(TOKEN_FILE);
    } catch {
      /* ignore */
    }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('Host: evil.com → 403', async () => {
    const res = await request('GET', '/api/journal', {
      host: 'evil.com',
      'x-journal-token': ensureApiToken(),
    });
    expect(res.statusCode).toBe(403);
  });

  it('correct Host and token → 200', async () => {
    const res = await request('GET', '/api/journal', {
      host: '127.0.0.1:5173',
      'x-journal-token': ensureApiToken(),
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['x-frame-options']).toBe('DENY');
  });

  it('wrong token → 401', async () => {
    const res = await request('GET', '/api/journal', {
      host: '127.0.0.1:5173',
      'x-journal-token': '0'.repeat(64),
    });
    expect(res.statusCode).toBe(401);
  });

  it('foreign Origin on POST → 403', async () => {
    const res = await request('POST', '/api/journal', {
      host: '127.0.0.1:5173',
      origin: 'https://evil.example',
      'x-journal-token': ensureApiToken(),
      'content-type': 'application/json',
    });
    expect(res.statusCode).toBe(403);
  });

  it('Sec-Fetch-Site: cross-site → 403', async () => {
    const res = await request('POST', '/api/journal', {
      host: '127.0.0.1:5173',
      'sec-fetch-site': 'cross-site',
      'x-journal-token': ensureApiToken(),
      'content-type': 'application/json',
    });
    expect(res.statusCode).toBe(403);
  });

  it('same-origin Origin on POST with token is allowed past Origin gate', async () => {
    const { assertAllowedOrigin } = await import('./localApiSecurity.ts');
    const res = mockRes();
    const ok = assertAllowedOrigin(
      mockReq('POST', '/api/journal', {
        host: '127.0.0.1:5173',
        origin: 'http://127.0.0.1:5173',
        'x-journal-token': ensureApiToken(),
      }),
      res,
    );
    expect(ok).toBe(true);
    expect(res.statusCode).toBe(200);
  });

  it('timing-safe compare rejects different lengths without throwing', () => {
    expect(safeEqualString('abc', 'ab')).toBe(false);
    expect(safeEqualString('same', 'same')).toBe(true);
  });

  it('path ../ in static resolve → null (403/404 path)', () => {
    const root = path.join(tmpRoot, 'dist');
    fs.mkdirSync(root, { recursive: true });
    expect(resolveSafePathUnderRoot(root, '../secret.txt')).toBeNull();
    expect(resolveSafePathUnderRoot(root, '..\\secret.txt')).toBeNull();
    expect(resolveSafePathUnderRoot(root, 'assets/app.js')).toBe(
      path.resolve(root, 'assets/app.js'),
    );
  });

  it('broken percent-encoding → decode failure', () => {
    expect(tryDecodeURIComponent('%E0%A4%A')).toEqual({ ok: false });
    expect(tryDecodeURIComponent('/index.html')).toEqual({ ok: true, value: '/index.html' });
  });

  it('CSP host list has no wildcards and includes TradingView + exchanges', () => {
    const hosts = listCspHostsForReport();
    expect(hosts.some((h) => h.includes('*'))).toBe(false);
    expect(hosts).toEqual(
      expect.arrayContaining([
        'https://s.tradingview.com',
        'https://www.tradingview.com',
        'https://liquidate.fun',
        'wss://liquidate.fun',
        'https://api.bybit.com',
        'wss://stream.bybit.com',
        'https://fapi.binance.com',
        'wss://fstream.binance.com',
        'https://api.hyperliquid.xyz',
        'https://arbitrum-one-rpc.publicnode.com',
        'https://arb1.arbitrum.io',
      ]),
    );
  });
});

