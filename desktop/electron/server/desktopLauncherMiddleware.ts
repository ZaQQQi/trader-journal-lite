import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Server } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {
  type LauncherMiddlewareState,
  createLauncherMiddlewareState,
} from '../../vendor/server/launcherMiddleware.ts';
import {
  authorizeMutatingRequest,
  isLocalhostAddress,
  rejectUnauthorized,
} from '../../vendor/server/localApiSecurity.ts';
import { requestPathname } from '../../vendor/server/localApiPaths.ts';
import { parseJsonBody, readLimitedRequestBody, sendBadRequest } from '../../vendor/server/readRequestBody.ts';
import { getTraderJournalAppDir } from './desktopStorage.ts';

function readDesktopWindowBoundsFile(): unknown {
  try {
    const file = path.join(getTraderJournalAppDir(), 'window-bounds.json');
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
  } catch {
    return null;
  }
}

export type DesktopUpdateApiState = {
  status: string;
  currentVersion: string;
  availableVersion?: string;
  percent?: number;
  error?: string;
  checkEnabled: boolean;
  updaterActive: boolean;
  lastCheckedAt?: string;
  backupPath?: string;
};

export type DesktopLauncherHooks = {
  onWindowControl: (
    action: 'minimize' | 'maximize' | 'restore' | 'capture',
    title: string,
  ) => void;
  onShutdown: (source?: string, remoteAddress?: string) => void;
  onHideMain?: () => void;
  onShowMain?: () => void;
  onOpenJournal?: () => void;
  onArmChartsOnlyHide?: () => void;
  onDisarmChartsOnlyHide?: () => void;
  onGetCloseBehavior?: () => 'ask' | 'tray' | 'quit';
  onSetCloseBehavior?: (mode: 'ask' | 'tray' | 'quit') => void;
  onGetDesktopUpdateState?: () => DesktopUpdateApiState;
  onSetDesktopUpdateCheckEnabled?: (enabled: boolean) => DesktopUpdateApiState;
  onDesktopUpdateCheck?: () => Promise<DesktopUpdateApiState>;
  onDesktopUpdateDownload?: () => Promise<DesktopUpdateApiState>;
  onDesktopUpdateInstall?: () => Promise<DesktopUpdateApiState>;
};

function authorizeLocalhostOnly(req: IncomingMessage, res: ServerResponse): boolean {
  if (!isLocalhostAddress(req)) {
    rejectUnauthorized(res);
    return false;
  }
  return true;
}

function latestHeartbeat(state: LauncherMiddlewareState): number {
  return Math.max(state.lastHeartbeat, state.multiChartsLastHeartbeat);
}

function markLauncherActive(state: LauncherMiddlewareState, at = Date.now()): void {
  state.lastHeartbeat = at;
  state.launcherActive = true;
}

function startLauncherWatchdog(state: LauncherMiddlewareState, hooks: DesktopLauncherHooks): void {
  if (state.watchdog) return;
  // Electron: окно часто скрыто (режим «только графики») — renderer throttle, heartbeat молчит.
  // Не гасим приложение по heartbeat; выход только через tray /api/shutdown.
  void state;
  void hooks;
}

export function createDesktopLauncherState(): LauncherMiddlewareState {
  return createLauncherMiddlewareState();
}

export function attachDesktopLauncherServer(
  state: LauncherMiddlewareState,
  httpServer: Server,
  hooks: DesktopLauncherHooks,
): void {
  state.httpServer = httpServer;
  startLauncherWatchdog(state, hooks);
  httpServer.once('close', () => {
    if (state.watchdog) clearInterval(state.watchdog);
  });
}

export function handleDesktopLauncherRequest(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
  state: LauncherMiddlewareState,
  hooks: DesktopLauncherHooks,
): void {
  const path = requestPathname(req.url);

  if (path === '/api/launcher-heartbeat' && req.method === 'POST') {
    markLauncherActive(state);
    res.statusCode = 204;
    res.end();
    return;
  }

  if (path === '/api/multi-charts-heartbeat' && req.method === 'POST') {
    state.multiChartsLastHeartbeat = Date.now();
    markLauncherActive(state, state.multiChartsLastHeartbeat);
    res.statusCode = 204;
    res.end();
    return;
  }

  if (path === '/api/launcher-heartbeat' && req.method === 'GET') {
    const last = latestHeartbeat(state);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        active: state.launcherActive,
        ageMs: last ? Date.now() - last : null,
      }),
    );
    return;
  }

  if (path === '/api/shutdown' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    res.statusCode = 204;
    res.end();
    const rawSource = req.headers['x-journal-shutdown-source'];
    const source = typeof rawSource === 'string' ? rawSource : 'unknown';
    const allowed = source === 'deploy' || source === 'watchdog' || source === 'ui';
    const remoteAddress = typeof req.socket?.remoteAddress === 'string'
      ? req.socket.remoteAddress
      : 'unknown';
    queueMicrotask(() => hooks.onShutdown(allowed ? source : 'unknown', remoteAddress));
    return;
  }

  if (path === '/api/launcher-charts-only-arm' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    res.statusCode = 204;
    res.end();
    queueMicrotask(() => hooks.onArmChartsOnlyHide?.());
    return;
  }

  if (path === '/api/launcher-charts-only-disarm' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    res.statusCode = 204;
    res.end();
    queueMicrotask(() => hooks.onDisarmChartsOnlyHide?.());
    return;
  }

  if (path === '/api/launcher-hide-main' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    res.statusCode = 204;
    res.end();
    queueMicrotask(() => hooks.onHideMain?.());
    return;
  }

  if (path === '/api/launcher-show-main' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    res.statusCode = 204;
    res.end();
    queueMicrotask(() => hooks.onShowMain?.());
    return;
  }

  if (path === '/api/launcher-open-journal' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    res.statusCode = 204;
    res.end();
    queueMicrotask(() => hooks.onOpenJournal?.());
    return;
  }

  if (path === '/api/window-bounds' && req.method === 'GET') {
    if (!authorizeMutatingRequest(req, res)) return;
    const bounds = readDesktopWindowBoundsFile();
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(bounds ?? { ok: false }));
    return;
  }

  if (path === '/api/close-behavior' && req.method === 'GET') {
    if (!authorizeLocalhostOnly(req, res)) return;
    const mode = hooks.onGetCloseBehavior?.() ?? 'ask';
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ mode }));
    return;
  }

  if (path === '/api/close-behavior' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    void readLimitedRequestBody(req, res, { requireJsonContentType: true, maxBytes: 1024 }).then(
      (result) => {
        if (!result.ok) return;
        const parsed = parseJsonBody(result.body) as { mode?: string } | null;
        const mode = parsed?.mode;
        if (mode !== 'ask' && mode !== 'tray' && mode !== 'quit') {
          sendBadRequest(res, 'Invalid close behavior');
          return;
        }
        hooks.onSetCloseBehavior?.(mode);
        res.statusCode = 204;
        res.end();
      },
    );
    return;
  }

  if (path === '/api/window-control' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;

    void readLimitedRequestBody(req, res, { requireJsonContentType: true, maxBytes: 4096 }).then(
      (result) => {
        if (!result.ok) return;

        const parsed = parseJsonBody(result.body) as {
          action?: string;
          title?: string;
          titleB64?: string;
        } | null;
        const action = parsed?.action;
        if (
          action !== 'minimize' &&
          action !== 'maximize' &&
          action !== 'restore' &&
          action !== 'capture'
        ) {
          sendBadRequest(res, 'Invalid window action');
          return;
        }

        let title = typeof parsed?.title === 'string' ? parsed.title : '';
        if (!title && typeof parsed?.titleB64 === 'string') {
          try {
            title = Buffer.from(parsed.titleB64, 'base64').toString('utf8');
          } catch {
            title = '';
          }
        }

        hooks.onWindowControl(action, title);
        res.statusCode = 204;
        res.end();
      },
    );
    return;
  }

  // P2-6: packaged Desktop updates (GitHub Releases). No-op hooks in WEB/dev.
  if (path === '/api/desktop-updates' && req.method === 'GET') {
    if (!authorizeLocalhostOnly(req, res)) return;
    const state =
      hooks.onGetDesktopUpdateState?.() ??
      ({
        status: 'disabled',
        currentVersion: '',
        checkEnabled: true,
        updaterActive: false,
      } satisfies DesktopUpdateApiState);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(state));
    return;
  }

  if (path === '/api/desktop-updates/settings' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    void readLimitedRequestBody(req, res, { requireJsonContentType: true, maxBytes: 1024 }).then(
      (result) => {
        if (!result.ok) return;
        const parsed = parseJsonBody(result.body) as { checkEnabled?: unknown } | null;
        if (typeof parsed?.checkEnabled !== 'boolean') {
          sendBadRequest(res, 'checkEnabled boolean required');
          return;
        }
        const state =
          hooks.onSetDesktopUpdateCheckEnabled?.(parsed.checkEnabled) ??
          hooks.onGetDesktopUpdateState?.() ??
          null;
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(state ?? { ok: true, checkEnabled: parsed.checkEnabled }));
      },
    );
    return;
  }

  if (path === '/api/desktop-updates/check' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    void (async () => {
      try {
        const state = (await hooks.onDesktopUpdateCheck?.()) ?? hooks.onGetDesktopUpdateState?.();
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(state ?? { status: 'disabled', updaterActive: false }));
      } catch (e) {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            status: 'error',
            error: e instanceof Error ? e.message : 'check failed',
            updaterActive: false,
            checkEnabled: true,
            currentVersion: '',
          }),
        );
      }
    })();
    return;
  }

  if (path === '/api/desktop-updates/download' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    void (async () => {
      try {
        const state = (await hooks.onDesktopUpdateDownload?.()) ?? hooks.onGetDesktopUpdateState?.();
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(state ?? { status: 'disabled', updaterActive: false }));
      } catch (e) {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            status: 'error',
            error: e instanceof Error ? e.message : 'download failed',
            updaterActive: false,
            checkEnabled: true,
            currentVersion: '',
          }),
        );
      }
    })();
    return;
  }

  if (path === '/api/desktop-updates/install' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    void (async () => {
      try {
        const state = (await hooks.onDesktopUpdateInstall?.()) ?? hooks.onGetDesktopUpdateState?.();
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(state ?? { status: 'disabled', updaterActive: false }));
      } catch (e) {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            status: 'error',
            error: e instanceof Error ? e.message : 'install failed',
            updaterActive: false,
            checkEnabled: true,
            currentVersion: '',
          }),
        );
      }
    })();
    return;
  }

  next();
}
