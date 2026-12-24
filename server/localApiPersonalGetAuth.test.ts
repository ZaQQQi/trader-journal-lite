/** @vitest-environment node */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-personal-get-auth-'));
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

// Avoid starting telegram/price-alert schedulers during import.
vi.stubEnv('npm_lifecycle_event', 'build');

const {
  ensureApiToken,
  rotateApiToken,
  setJournalListenPort,
  TOKEN_FILE,
  PERSONAL_DATA_GET_PREFIXES,
} = await import('./localApiSecurity.ts');
const { saveAsterCredentialsToDisk } = await import('./asterCredentialsDisk.ts');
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
  const headers: Record<string, string> = {};
  const res = {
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
  return res;
}

async function getStatus(url: string, headers: Record<string, string> = {}): Promise<number> {
  const res = mockRes();
  handleLocalApiRequest(mockReq('GET', url, headers), res, () => {
    res.statusCode = 404;
    res.end('next');
  });
  await Promise.race([
    res.ended,
    new Promise<void>((resolve) => setTimeout(resolve, 2000)),
  ]);
  return res.statusCode;
}

describe('personal data GET requires X-Journal-Token', () => {
  const notepadId = 'notepad01testfile';
  const cases: Array<{ path: string; prepare?: () => void }> = [
    {
      path: '/api/journal',
      prepare: () => fs.writeFileSync(path.join(tmpData, 'trades.json'), '[]', 'utf8'),
    },
    {
      path: '/api/holdings',
      prepare: () => fs.writeFileSync(path.join(tmpData, 'holdings.json'), '[]', 'utf8'),
    },
    {
      path: '/api/spot-purchases',
      prepare: () => fs.writeFileSync(path.join(tmpData, 'spot-purchases.json'), '[]', 'utf8'),
    },
    {
      path: '/api/whitebird-entries',
      prepare: () => fs.writeFileSync(path.join(tmpData, 'whitebird-entries.json'), '[]', 'utf8'),
    },
    {
      path: '/api/whitebird-seed',
      prepare: () => fs.writeFileSync(path.join(tmpData, 'whitebird-seed.json'), '[]', 'utf8'),
    },
    {
      path: '/api/notepad',
      prepare: () => fs.writeFileSync(path.join(tmpData, 'notepad.json'), '[]', 'utf8'),
    },
    {
      path: `/api/notepad-files/${notepadId}`,
      prepare: () => {
        const dir = path.join(tmpData, 'notepad-files');
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, `${notepadId}.bin`), Buffer.from('hello'));
        fs.writeFileSync(
          path.join(dir, `${notepadId}.json`),
          JSON.stringify({ id: notepadId, name: 'hello.txt', mime: 'text/plain', size: 5 }),
        );
      },
    },
    {
      path: `/api/trade-attachments/${notepadId}`,
      prepare: () => {
        const dir = path.join(tmpData, 'trade-attachments');
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, `${notepadId}.bin`), Buffer.from('img'));
        fs.writeFileSync(
          path.join(dir, `${notepadId}.json`),
          JSON.stringify({
            id: notepadId,
            name: 'shot.png',
            mime: 'image/png',
            size: 3,
          }),
        );
      },
    },
    {
      path: `/api/trade-attachments/${notepadId}/thumb`,
      prepare: () => {
        const dir = path.join(tmpData, 'trade-attachments');
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, `${notepadId}.bin`), Buffer.from('img'));
        fs.writeFileSync(path.join(dir, `${notepadId}.thumb.bin`), Buffer.from('t'));
        fs.writeFileSync(
          path.join(dir, `${notepadId}.json`),
          JSON.stringify({
            id: notepadId,
            name: 'shot.png',
            mime: 'image/png',
            size: 3,
          }),
        );
      },
    },
    {
      path: '/api/telegram-bots',
      prepare: () => fs.writeFileSync(path.join(tmpData, 'telegram-bots.json'), '[]', 'utf8'),
    },
    {
      path: '/api/price-alerts',
      prepare: () => fs.writeFileSync(path.join(tmpData, 'price-alerts.json'), '[]', 'utf8'),
    },
    {
      path: '/api/aster-credentials',
      prepare: () =>
        saveAsterCredentialsToDisk({
          user: '0x1111111111111111111111111111111111111111',
          signer: '0x2222222222222222222222222222222222222222',
          privateKey: '0x' + 'ab'.repeat(32),
        }),
    },
    { path: '/api/backup-paths' },
    { path: '/api/desktop-sync/status' },
  ];

  beforeAll(() => {
    setJournalListenPort(5173);
    expect(PERSONAL_DATA_GET_PREFIXES).toEqual(
      expect.arrayContaining([
        '/api/journal',
        '/api/holdings',
        '/api/spot-purchases',
        '/api/whitebird-entries',
        '/api/whitebird-seed',
        '/api/notepad',
        '/api/notepad-files',
        '/api/trade-attachments',
        '/api/telegram-bots',
        '/api/price-alerts',
        '/api/aster-credentials',
        '/api/backup-paths',
        '/api/desktop-sync/status',
        '/api/profile-vault',
      ]),
    );
  });


  beforeEach(() => {
    setJournalListenPort(5173);
    rotateApiToken();
    for (const c of cases) c.prepare?.();
  });

  afterAll(() => {
    try {
      if (fs.existsSync(TOKEN_FILE)) fs.unlinkSync(TOKEN_FILE);
    } catch {
      /* ignore */
    }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it.each(cases.map((c) => [c.path]))('GET %s without token → 401', async (url) => {
    await expect(getStatus(url)).resolves.toBe(401);
  });

  it.each(cases.map((c) => [c.path]))('GET %s with token → 200', async (url) => {
    const token = ensureApiToken();
    await expect(getStatus(url, { 'x-journal-token': token })).resolves.toBe(200);
  });
});
