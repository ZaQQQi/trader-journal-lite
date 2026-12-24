/** @vitest-environment node */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  allowedOrigins,
  assertAllowedOrigin,
  authorizeBootstrapRequest,
  authorizeMutatingRequest,
  ensureApiToken,
  ensureBootstrapSecret,
  isLocalhostAddress,
  isMutatingApiPath,
  isPersonalDataGetPath,
  requiresJournalApiToken,
  readRequestBootstrap,
  readRequestToken,
  rotateApiToken,
  setJournalListenPort,
  TOKEN_FILE,
} from './localApiSecurity.ts';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';

function mockReq(partial: Partial<IncomingMessage> & { headers?: Record<string, string> }): IncomingMessage {
  return {
    method: 'GET',
    url: '/',
    socket: { remoteAddress: '127.0.0.1' },
    headers: {},
    ...partial,
  } as IncomingMessage;
}

function mockRes(): ServerResponse & { status?: number; body?: string } {
  const res = {
    statusCode: 200,
    status: 200,
    body: '',
    setHeader: vi.fn(),
    end: vi.fn(function (this: ServerResponse & { body?: string }, chunk?: string) {
      if (chunk) this.body = chunk;
    }),
  } as unknown as ServerResponse & { status?: number; body?: string };
  return res;
}

describe('localApiSecurity', () => {
  beforeEach(() => {
    ensureBootstrapSecret();
    rotateApiToken();
    setJournalListenPort(5173);
  });

  afterEach(() => {
    try {
      if (fs.existsSync(TOKEN_FILE)) fs.unlinkSync(TOKEN_FILE);
    } catch {
      /* ignore */
    }
  });

  it('isLocalhostAddress accepts loopback addresses', () => {
    expect(isLocalhostAddress(mockReq({ socket: { remoteAddress: '127.0.0.1' } as never }))).toBe(true);
    expect(isLocalhostAddress(mockReq({ socket: { remoteAddress: '::1' } as never }))).toBe(true);
    expect(isLocalhostAddress(mockReq({ socket: { remoteAddress: '10.0.0.1' } as never }))).toBe(false);
  });

  it('desktop:dev allows Vite UI origin :5184 while API listens on :5185', () => {
    const prevDev = process.env.DESKTOP_DEV_MODE;
    const prevUi = process.env.DESKTOP_UI_PORT;
    process.env.DESKTOP_DEV_MODE = '1';
    delete process.env.DESKTOP_UI_PORT;
    setJournalListenPort(5185);
    try {
      expect(allowedOrigins(5185)).toContain('http://127.0.0.1:5184');
      expect(allowedOrigins(5185)).toContain('http://127.0.0.1:5185');
      const res = mockRes();
      const ok = assertAllowedOrigin(
        mockReq({
          method: 'POST',
          headers: { origin: 'http://127.0.0.1:5184' },
        }),
        res,
      );
      expect(ok).toBe(true);
    } finally {
      if (prevDev === undefined) delete process.env.DESKTOP_DEV_MODE;
      else process.env.DESKTOP_DEV_MODE = prevDev;
      if (prevUi === undefined) delete process.env.DESKTOP_UI_PORT;
      else process.env.DESKTOP_UI_PORT = prevUi;
      setJournalListenPort(5173);
    }
  });

  it('isMutatingApiPath matches POST storage routes only', () => {
    expect(isMutatingApiPath('/api/journal', 'POST')).toBe(true);
    expect(isMutatingApiPath('/api/journal', 'GET')).toBe(false);
    expect(isMutatingApiPath('/api/other', 'POST')).toBe(false);
  });

  it('personal data GET paths require journal token', () => {
    expect(isPersonalDataGetPath('/api/journal')).toBe(true);
    expect(isPersonalDataGetPath('/api/backup-paths')).toBe(true);
    expect(isPersonalDataGetPath('/api/desktop-sync/status')).toBe(true);
    expect(isPersonalDataGetPath('/api/notepad-files/abc12345')).toBe(true);
    expect(isPersonalDataGetPath('/api/preferences')).toBe(true);
    expect(isPersonalDataGetPath('/api/trade-attachments/abc12345')).toBe(true);
    expect(isPersonalDataGetPath('/api/trade-attachments/abc12345/thumb')).toBe(true);
    expect(isPersonalDataGetPath('/api/stock-quotes')).toBe(false);

    expect(requiresJournalApiToken('/api/journal', 'GET')).toBe(true);
    expect(requiresJournalApiToken('/api/journal', 'POST')).toBe(true);
    expect(requiresJournalApiToken('/api/stock-quotes', 'GET')).toBe(false);
  });

  it('authorizeMutatingRequest rejects missing token', () => {
    const res = mockRes();
    const ok = authorizeMutatingRequest(mockReq({ method: 'POST', url: '/api/journal' }), res);
    expect(ok).toBe(false);
    expect(res.statusCode).toBe(401);
  });

  it('authorizeMutatingRequest accepts valid token', () => {
    const token = ensureApiToken();
    const res = mockRes();
    const ok = authorizeMutatingRequest(
      mockReq({
        method: 'POST',
        url: '/api/journal',
        headers: { 'x-journal-token': token },
      }),
      res,
    );
    expect(ok).toBe(true);
  });

  it('authorizeBootstrapRequest requires bootstrap header', () => {
    const res = mockRes();
    expect(authorizeBootstrapRequest(mockReq({ method: 'POST' }), res)).toBe(false);
    expect(res.statusCode).toBe(401);

    const bootstrap = ensureBootstrapSecret();
    const ok = authorizeBootstrapRequest(
      mockReq({ method: 'POST', headers: { 'x-journal-bootstrap': bootstrap } }),
      mockRes(),
    );
    expect(ok).toBe(true);
  });

  it('rotateApiToken replaces persisted token file', () => {
    const first = ensureApiToken();
    const second = rotateApiToken();
    expect(second).not.toBe(first);
    expect(fs.readFileSync(TOKEN_FILE, 'utf8').trim()).toBe(second);
  });

  it('readRequestToken and readRequestBootstrap trim header values', () => {
    expect(readRequestToken(mockReq({ headers: { 'x-journal-token': ' abc ' } }))).toBe('abc');
    expect(readRequestBootstrap(mockReq({ headers: { 'x-journal-bootstrap': ' xyz ' } }))).toBe('xyz');
  });
});
