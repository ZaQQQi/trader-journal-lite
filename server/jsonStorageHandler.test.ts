/** @vitest-environment node */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';

vi.mock('./localApiSecurity.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./localApiSecurity.ts')>();
  return {
    ...actual,
    authorizeMutatingRequest: vi.fn(() => true),
  };
});

import { handleJsonStorageRequest } from './jsonStorageHandler.ts';
import { authorizeMutatingRequest } from './localApiSecurity.ts';
import { generationBackupPath } from './atomicFile.ts';

function mockReq(
  method: string,
  url: string,
  options?: { body?: string; headers?: Record<string, string> },
): IncomingMessage {
  const body = options?.body ?? '';
  const stream = Readable.from([body]) as IncomingMessage;
  stream.method = method;
  stream.url = url;
  stream.headers = {
    'content-type': 'application/json',
    ...(options?.headers ?? {}),
  };
  Object.defineProperty(stream, 'socket', {
    value: { remoteAddress: '127.0.0.1' },
    configurable: true,
  });
  return stream;
}

function mockRes(): ServerResponse & { body: string } {
  const state = { body: '', statusCode: 200, headersSent: false };
  const res = {
    get statusCode() {
      return state.statusCode;
    },
    set statusCode(v: number) {
      state.statusCode = v;
    },
    get headersSent() {
      return state.headersSent;
    },
    setHeader: vi.fn(),
    end: vi.fn((chunk?: string | Buffer) => {
      state.body = chunk == null ? '' : String(chunk);
      state.headersSent = true;
    }),
    body: '',
  } as unknown as ServerResponse & { body: string };
  Object.defineProperty(res, 'body', {
    get: () => state.body,
  });
  return res;
}

async function waitForEnd(res: ServerResponse): Promise<void> {
  await vi.waitFor(() => {
    expect(res.end).toHaveBeenCalled();
  });
}

describe('handleJsonStorageRequest', () => {
  let tempFile: string;
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'json-store-'));
    tempFile = path.join(tempDir, 'trades.json');
    fs.writeFileSync(tempFile, '[{"id":"1"}]', 'utf8');
    vi.mocked(authorizeMutatingRequest).mockReturnValue(true);
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  });

  it('returns file contents on GET when authorized', () => {
    const res = mockRes();
    const handled = handleJsonStorageRequest(mockReq('GET', '/api/journal'), res, {
      apiPath: '/api/journal',
      dataFile: tempFile,
      shape: 'array',
    });
    expect(handled).toBe(true);
    expect(res.end).toHaveBeenCalledWith('[{"id":"1"}]');
  });

  it('returns empty array on GET when file missing', () => {
    const res = mockRes();
    handleJsonStorageRequest(mockReq('GET', '/api/journal'), res, {
      apiPath: '/api/journal',
      dataFile: path.join(tempDir, 'missing.json'),
      shape: 'array',
    });
    expect(res.end).toHaveBeenCalledWith('[]');
  });

  it('returns empty object on GET when object store file missing', () => {
    const res = mockRes();
    handleJsonStorageRequest(mockReq('GET', '/api/notepad'), res, {
      apiPath: '/api/notepad',
      dataFile: path.join(tempDir, 'missing-notepad.json'),
      shape: 'object',
    });
    expect(res.end).toHaveBeenCalledWith('{}');
  });

  it('ignores unrelated paths', () => {
    const res = mockRes();
    const handled = handleJsonStorageRequest(mockReq('GET', '/api/other'), res, {
      apiPath: '/api/journal',
      dataFile: tempFile,
      shape: 'array',
    });
    expect(handled).toBe(false);
  });

  it('rejects empty array overwrite without allow-empty header (409)', async () => {
    const res = mockRes();
    handleJsonStorageRequest(mockReq('POST', '/api/journal', { body: '[]' }), res, {
      apiPath: '/api/journal',
      dataFile: tempFile,
      shape: 'array',
    });
    await waitForEnd(res);
    expect(res.statusCode).toBe(409);
    expect(fs.readFileSync(tempFile, 'utf8')).toBe('[{"id":"1"}]');
  });

  it('allows empty overwrite with X-Journal-Allow-Empty: 1', async () => {
    const res = mockRes();
    handleJsonStorageRequest(
      mockReq('POST', '/api/journal', {
        body: '[]',
        headers: { 'x-journal-allow-empty': '1' },
      }),
      res,
      { apiPath: '/api/journal', dataFile: tempFile, shape: 'array' },
    );
    await waitForEnd(res);
    expect(res.statusCode).toBe(204);
    expect(fs.readFileSync(tempFile, 'utf8')).toBe('[]');
    expect(fs.readFileSync(generationBackupPath(tempFile, 1), 'utf8')).toBe('[{"id":"1"}]');
  });

  it('rejects wrong JSON shape', async () => {
    const res = mockRes();
    handleJsonStorageRequest(mockReq('POST', '/api/journal', { body: '{}' }), res, {
      apiPath: '/api/journal',
      dataFile: tempFile,
      shape: 'array',
    });
    await waitForEnd(res);
    expect(res.statusCode).toBe(400);
  });

  it('keeps server portfolio-risk cooldownUntil when client POST omits stale cooldown', async () => {
    const riskFile = path.join(tempDir, 'portfolio-risk.json');
    const serverCooldown = { leverage: '2030-06-01T12:00:00.000Z' };
    fs.writeFileSync(
      riskFile,
      `${JSON.stringify(
        {
          enabled: true,
          botId: 'bot-1',
          cooldownMinutes: 30,
          maxTotalLeverage: 5,
          cooldownUntil: serverCooldown,
        },
        null,
        2,
      )}\n`,
      'utf8',
    );
    const res = mockRes();
    handleJsonStorageRequest(
      mockReq(
        'POST',
        '/api/portfolio-risk',
        {
          body: JSON.stringify({
            enabled: true,
            botId: 'bot-1',
            cooldownMinutes: 45,
            maxTotalLeverage: 4,
            cooldownUntil: {},
          }),
        },
      ),
      res,
      {
        apiPath: '/api/portfolio-risk',
        dataFile: riskFile,
        shape: 'object',
      },
    );
    await waitForEnd(res);
    expect(res.statusCode).toBe(204);
    const saved = JSON.parse(fs.readFileSync(riskFile, 'utf8')) as {
      maxTotalLeverage: number;
      cooldownMinutes: number;
      cooldownUntil: Record<string, string>;
    };
    expect(saved.maxTotalLeverage).toBe(4);
    expect(saved.cooldownMinutes).toBe(45);
    expect(saved.cooldownUntil).toEqual(serverCooldown);
  });

  it('serves .bak1 when primary JSON is corrupt and does not rewrite primary', () => {
    fs.writeFileSync(tempFile, '{broken', 'utf8');
    fs.writeFileSync(generationBackupPath(tempFile, 1), '[{"id":"bak"}]', 'utf8');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const res = mockRes();
    handleJsonStorageRequest(mockReq('GET', '/api/journal'), res, {
      apiPath: '/api/journal',
      dataFile: tempFile,
      shape: 'array',
    });
    expect(res.end).toHaveBeenCalledWith('[{"id":"bak"}]');
    expect(fs.readFileSync(tempFile, 'utf8')).toBe('{broken');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
