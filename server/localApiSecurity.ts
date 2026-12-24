import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { getApiTokenFilePath, getProjectDataDir } from './appDataPaths.ts';
import { wipeAutoBackupFiles } from './autoBackup.ts';
import { wipeNotepadFiles } from './notepadFiles.ts';
import { wipeTradeAttachments } from './tradeAttachments.ts';
import { writeFileAtomic } from './atomicFile.ts';
import {
  buildContentSecurityPolicy,
  type CspBuildOptions,
  isCspDevMode,
} from './journalCsp.ts';

export const DATA_DIR = getProjectDataDir();
/** Resolved once at load — desktop must set TJ_APP_DIR / TJ_TOKEN_FILE before importing this module. */
export const TOKEN_FILE = getApiTokenFilePath();

/** Bound listen port — Host / Origin allow-lists are built from this. */
let journalListenPort = 5173;

export function setJournalListenPort(port: number): void {
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`Invalid journal listen port: ${port}`);
  }
  journalListenPort = port;
}

export function getJournalListenPort(): number {
  return journalListenPort;
}

export function allowedHostHeaders(port: number = journalListenPort): string[] {
  return [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`];
}

export function allowedOrigins(port: number = journalListenPort): string[] {
  const origins = [
    `http://127.0.0.1:${port}`,
    `http://localhost:${port}`,
    `http://[::1]:${port}`,
  ];
  /**
   * Desktop:dev serves UI on Vite (:5184) and API on Electron (:5185).
   * Browser Origin is the UI port; without it POST /api/client-token fails
   * → no X-Journal-Token → observation APIs return 401.
   */
  if (process.env.DESKTOP_DEV_MODE === '1') {
    const raw = process.env.DESKTOP_UI_PORT?.trim();
    const uiPort = raw && /^\d+$/.test(raw) ? Number(raw) : 5184;
    if (Number.isInteger(uiPort) && uiPort >= 1 && uiPort <= 65535 && uiPort !== port) {
      origins.push(
        `http://127.0.0.1:${uiPort}`,
        `http://localhost:${uiPort}`,
        `http://[::1]:${uiPort}`,
      );
    }
  }
  return origins;
}

export function safeEqualString(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export const LOCAL_DATA_FILES = [
  path.join(DATA_DIR, 'trades.json'),
  path.join(DATA_DIR, 'holdings.json'),
  path.join(DATA_DIR, 'spot-purchases.json'),
  path.join(DATA_DIR, 'whitebird-entries.json'),
  path.join(DATA_DIR, 'notepad.json'),
  // preferences.json intentionally omitted: UI prefs (incl. Gold mosaic) must
  // survive lockProfile → wipeLocalDataFiles; they are not vault-restored.
  path.join(DATA_DIR, 'telegram-bots.json'),
  path.join(DATA_DIR, 'price-alerts.json'),
  path.join(DATA_DIR, 'aster-credentials.enc.json'),
  path.join(DATA_DIR, 'exchange-import-credentials.enc.json'),
] as const;

/** GET (and writes) that expose personal journal data — always require X-Journal-Token. */
export const PERSONAL_DATA_GET_PREFIXES = [
  '/api/journal',
  '/api/holdings',
  '/api/spot-purchases',
  '/api/whitebird-entries',
  '/api/whitebird-seed',
  '/api/notepad',
  '/api/notepad-files',
  '/api/preferences',
  '/api/trade-attachments',
  '/api/telegram-bots',
  '/api/price-alerts',
  '/api/portfolio-risk',
  '/api/journal-telegram-digest',
  '/api/journal-telegram-trades-export',
  '/api/aster-credentials',
  '/api/exchange-import',
  '/api/backup-paths',
  '/api/desktop-sync/status',
  '/api/profile-vault',
  '/api/onchain',
  '/api/evm-wallet-balances',
  '/api/observation',
] as const;

const MUTATING_PREFIXES = [
  '/api/journal',
  '/api/holdings',
  '/api/spot-purchases',
  '/api/journal-charts',
  '/api/whitebird-entries',
  '/api/whitebird-seed',
  '/api/notepad',
  '/api/notepad-files',
  '/api/preferences',
  '/api/trade-attachments',
  '/api/telegram-bots',
  '/api/price-alerts',
  '/api/portfolio-risk',
  '/api/journal-telegram-digest',
  '/api/journal-telegram-trades-export',
  '/api/journal-digest',
  '/api/telegram-bot/test',
  '/api/telegram-send',
  '/api/aster-credentials',
  '/api/exchange-import',
  '/api/backup-paths',
  '/api/desktop-sync',
  '/api/hyperliquid/info',
  '/api/aster/fapi',
  '/api/aster/tapi',
  '/api/onchain',
  '/api/auto-backup',
  '/api/export-backup',
  '/api/emergency-backup',
  '/api/profile-vault',
  '/api/observation',
  '/api/shutdown',
  '/api/window-control',
  '/api/window-bounds',
  '/api/launcher-charts-only-arm',
  '/api/launcher-charts-only-disarm',
  '/api/launcher-hide-main',
  '/api/launcher-show-main',
  '/api/launcher-open-journal',
  '/api/wipe-local-data',
] as const;

function pathMatchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`) || pathname.startsWith(`${prefix}?`);
}

export function ensureApiToken(): string {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(TOKEN_FILE)) {
    return fs.readFileSync(TOKEN_FILE, 'utf8').trim();
  }
  return writeFreshApiToken();
}

function writeFreshApiToken(): string {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const token = crypto.randomBytes(32).toString('hex');
  writeFileAtomic(TOKEN_FILE, token);
  return token;
}

/**
 * Invalidate persisted API token (e.g. after restoring archives).
 * Does not touch `.secret-key` / at-rest secret encryption (P0-5).
 */
export function rotateApiToken(): string {
  try {
    if (fs.existsSync(TOKEN_FILE)) fs.unlinkSync(TOKEN_FILE);
  } catch {
    /* ignore */
  }
  return writeFreshApiToken();
}

let sessionBootstrap: string | null = null;

export function ensureBootstrapSecret(): string {
  if (!sessionBootstrap) {
    sessionBootstrap = crypto.randomBytes(32).toString('hex');
  }
  return sessionBootstrap;
}

export function readRequestBootstrap(req: IncomingMessage): string | null {
  const header = req.headers['x-journal-bootstrap'];
  if (typeof header === 'string' && header.trim()) return header.trim();
  return null;
}

export function authorizeBootstrapRequest(req: IncomingMessage, res: ServerResponse): boolean {
  if (!isLocalhostAddress(req)) {
    rejectUnauthorized(res);
    return false;
  }
  const provided = readRequestBootstrap(req);
  const expected = ensureBootstrapSecret();
  if (!provided || !safeEqualString(provided, expected)) {
    rejectUnauthorized(res);
    return false;
  }
  return true;
}

export function isLocalhostAddress(req: IncomingMessage): boolean {
  const remote = req.socket.remoteAddress ?? '';
  return remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
}

export function isPersonalDataGetPath(pathname: string): boolean {
  return PERSONAL_DATA_GET_PREFIXES.some((prefix) => pathMatchesPrefix(pathname, prefix));
}

export function isMutatingApiPath(pathname: string, method: string | undefined): boolean {
  if (method !== 'POST') return false;
  return MUTATING_PREFIXES.some((prefix) => pathMatchesPrefix(pathname, prefix));
}

/** True when the request must present a valid X-Journal-Token (localhost still required). */
export function requiresJournalApiToken(pathname: string, method: string | undefined): boolean {
  if (method === 'GET' || method === 'HEAD') return isPersonalDataGetPath(pathname);
  if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
    return isMutatingApiPath(pathname, 'POST') || isPersonalDataGetPath(pathname);
  }
  return false;
}

export function readRequestToken(req: IncomingMessage): string | null {
  const header = req.headers['x-journal-token'];
  if (typeof header === 'string' && header.trim()) return header.trim();
  return null;
}

export function rejectUnauthorized(res: ServerResponse): void {
  res.statusCode = 401;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: 'Unauthorized' }));
}

export function rejectForbidden(res: ServerResponse): void {
  res.statusCode = 403;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: 'Forbidden' }));
}

export function applySecurityHeaders(
  res: ServerResponse,
  port: number = journalListenPort,
  cspOptions?: CspBuildOptions,
): void {
  const options: CspBuildOptions = {
    allowUnsafeInlineScripts: cspOptions?.allowUnsafeInlineScripts ?? isCspDevMode(),
    scriptNonce: cspOptions?.scriptNonce,
  };
  // Always (re)write CSP so HTML responses can upgrade to a per-request nonce.
  res.setHeader('Content-Security-Policy', buildContentSecurityPolicy(port, options));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
}

/** DNS-rebinding guard: Host must match loopback + listen port. */
export function assertAllowedHost(req: IncomingMessage, res: ServerResponse): boolean {
  const raw = req.headers.host;
  if (typeof raw !== 'string' || !raw.trim()) {
    rejectForbidden(res);
    return false;
  }
  const host = raw.trim().toLowerCase();
  const allowed = new Set(allowedHostHeaders().map((value) => value.toLowerCase()));
  if (!allowed.has(host)) {
    rejectForbidden(res);
    return false;
  }
  return true;
}

function hasBrowserFetchHeaders(req: IncomingMessage): boolean {
  return (
    req.headers['sec-fetch-site'] != null ||
    req.headers['sec-fetch-mode'] != null ||
    req.headers['sec-fetch-dest'] != null ||
    req.headers['sec-fetch-user'] != null
  );
}

/**
 * CSRF / cross-origin guard for state-changing methods.
 * - Sec-Fetch-Site: cross-site → 403
 * - Origin present → must match loopback server origin
 * - No Origin → only with valid token and without browser fetch headers
 */
export function assertAllowedOrigin(req: IncomingMessage, res: ServerResponse): boolean {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;

  const secFetchSite = req.headers['sec-fetch-site'];
  if (typeof secFetchSite === 'string' && secFetchSite.toLowerCase() === 'cross-site') {
    rejectForbidden(res);
    return false;
  }

  const originRaw = req.headers.origin;
  const origin = typeof originRaw === 'string' ? originRaw.trim() : '';
  if (origin) {
    if (!allowedOrigins().includes(origin)) {
      rejectForbidden(res);
      return false;
    }
    return true;
  }

  if (hasBrowserFetchHeaders(req)) {
    rejectForbidden(res);
    return false;
  }

  const provided = readRequestToken(req);
  const expected = ensureApiToken();
  if (!provided || !safeEqualString(provided, expected)) {
    rejectForbidden(res);
    return false;
  }
  return true;
}

/** True when Host is allowed (no response written). Used before injecting bootstrap. */
export function isAllowedHost(req: IncomingMessage): boolean {
  const raw = req.headers.host;
  if (typeof raw !== 'string' || !raw.trim()) return false;
  const host = raw.trim().toLowerCase();
  return allowedHostHeaders().some((value) => value.toLowerCase() === host);
}

export function authorizeMutatingRequest(req: IncomingMessage, res: ServerResponse): boolean {
  if (!isLocalhostAddress(req)) {
    rejectUnauthorized(res);
    return false;
  }
  const expected = ensureApiToken();
  const provided = readRequestToken(req);
  if (!provided || !safeEqualString(provided, expected)) {
    rejectUnauthorized(res);
    return false;
  }
  return true;
}

/** Gate used by Vite / Electron before routing: Host + security headers + Origin for writes. */
export function enforceRequestGuards(req: IncomingMessage, res: ServerResponse): boolean {
  applySecurityHeaders(res);
  if (!assertAllowedHost(req, res)) return false;
  if (!assertAllowedOrigin(req, res)) return false;
  return true;
}

export function wipeLocalDataFiles(): void {
  for (const file of LOCAL_DATA_FILES) {
    try {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    } catch {
      /* ignore */
    }
  }
  wipeNotepadFiles();
  wipeTradeAttachments();
  wipeAutoBackupFiles();
  // Profile vault survives lock/wipe of journal JSON — delete only via explicit profile wipe.
}
