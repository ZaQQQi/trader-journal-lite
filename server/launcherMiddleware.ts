import type { IncomingMessage, ServerResponse } from 'node:http';
import type { PreviewServer, ViteDevServer } from 'vite';
import { authorizeMutatingRequest } from './localApiSecurity.ts';
import { requestPathname } from './localApiPaths.ts';
import { parseJsonBody, readLimitedRequestBody, sendBadRequest } from './readRequestBody.ts';
import { applyWindowControl, ensureWindowControlHelper } from './windowControl.ts';
import { writeWindowBounds, readWindowBounds } from './windowBounds.ts';

type HttpServer = ViteDevServer['httpServer'] | PreviewServer['httpServer'];

export type LauncherMiddlewareState = {
  lastHeartbeat: number;
  multiChartsLastHeartbeat: number;
  launcherActive: boolean;
  watchdog: ReturnType<typeof setInterval> | null;
  httpServer: HttpServer | null;
};

export function createLauncherMiddlewareState(): LauncherMiddlewareState {
  return {
    lastHeartbeat: 0,
    multiChartsLastHeartbeat: 0,
    launcherActive: false,
    watchdog: null,
    httpServer: null,
  };
}

function latestHeartbeat(state: LauncherMiddlewareState): number {
  return Math.max(state.lastHeartbeat, state.multiChartsLastHeartbeat);
}

function markLauncherActive(state: LauncherMiddlewareState, at = Date.now()): void {
  state.lastHeartbeat = at;
  state.launcherActive = true;
  ensureWindowControlHelper();
}

function shutdownStaleLauncher(state: LauncherMiddlewareState): void {
  if (state.watchdog) {
    clearInterval(state.watchdog);
    state.watchdog = null;
  }
  if (state.httpServer) {
    state.httpServer.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500);
    return;
  }
  process.exit(0);
}

function startLauncherWatchdog(state: LauncherMiddlewareState): void {
  if (state.watchdog) return;
  // Chrome throttle в фоне/свёрнутом --app ≈ 1 раз/мин. 30с убивало живой журнал.
  const STALE_MS = 5 * 60 * 1000;
  state.watchdog = setInterval(() => {
    if (!state.launcherActive) return;
    const last = latestHeartbeat(state);
    if (!last) return;
    if (Date.now() - last > STALE_MS) {
      shutdownStaleLauncher(state);
    }
  }, 5000);
}

export function attachLauncherHttpServer(
  state: LauncherMiddlewareState,
  httpServer: HttpServer | null | undefined,
): void {
  state.httpServer = httpServer ?? null;
  startLauncherWatchdog(state);
  httpServer?.once('close', () => {
    if (state.watchdog) clearInterval(state.watchdog);
  });
}

export function handleLauncherRequest(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
  state: LauncherMiddlewareState,
): void {
  const path = requestPathname(req.url);

  if (path === '/api/launcher-heartbeat' && req.method === 'POST') {
    markLauncherActive(state);
    res.statusCode = 204;
    res.end();
    console.log('[heartbeat] POST /api/launcher-heartbeat → 204 active=true ageMs=0');
    return;
  }

  if (path === '/api/multi-charts-heartbeat' && req.method === 'POST') {
    state.multiChartsLastHeartbeat = Date.now();
    markLauncherActive(state, state.multiChartsLastHeartbeat);
    res.statusCode = 204;
    res.end();
    console.log('[heartbeat] POST /api/multi-charts-heartbeat → 204 active=true ageMs=0');
    return;
  }

  if (path === '/api/launcher-heartbeat' && req.method === 'GET') {
    const last = latestHeartbeat(state);
    const ageMs = last ? Date.now() - last : null;
    const body = {
      active: state.launcherActive,
      ageMs,
    };
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(body));
    console.log(
      `[heartbeat] GET /api/launcher-heartbeat → 200 active=${body.active} ageMs=${ageMs}`,
    );
    return;
  }

  if (path === '/api/shutdown' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;
    res.statusCode = 204;
    res.end();
    queueMicrotask(() => {
      shutdownStaleLauncher(state);
    });
    return;
  }

  if (path === '/api/window-bounds' && req.method === 'GET') {
    if (!authorizeMutatingRequest(req, res)) return;
    const bounds = readWindowBounds();
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(bounds ?? { ok: false }));
    return;
  }

  if (path === '/api/window-bounds' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return;

    void readLimitedRequestBody(req, res, { requireJsonContentType: true, maxBytes: 4096 }).then(
      (result) => {
        if (!result.ok) return;
        const parsed = parseJsonBody(result.body);
        const saved = writeWindowBounds(parsed);
        if (!saved) {
          sendBadRequest(res, 'Invalid window bounds');
          return;
        }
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
          width?: number;
          height?: number;
          x?: number;
          y?: number;
          maximized?: boolean;
        } | null;
        const action = parsed?.action;
        if (action !== 'minimize' && action !== 'maximize' && action !== 'restore' && action !== 'capture') {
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

        if (action === 'restore') {
          const saved = readWindowBounds();
          applyWindowControl('restore', title, {
            width: typeof parsed?.width === 'number' ? parsed.width : saved?.width,
            height: typeof parsed?.height === 'number' ? parsed.height : saved?.height,
            x: typeof parsed?.x === 'number' ? parsed.x : saved?.x,
            y: typeof parsed?.y === 'number' ? parsed.y : saved?.y,
            maximized:
              typeof parsed?.maximized === 'boolean' ? parsed.maximized : Boolean(saved?.maximized),
          });
        } else if (action === 'capture') {
          applyWindowControl('capture', title || 'Торговый журнал');
        } else {
          applyWindowControl(action, title);
        }
        res.statusCode = 204;
        res.end();
      },
    );
    return;
  }

  next();
}
