import http, { type Server } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  ensureBootstrapSecret,
  enforceRequestGuards,
  setJournalListenPort,
} from './localApiSecurity.ts';
import { handleLocalApiRequest } from './localApiMiddleware.ts';
import { ensureSecretAtRestReady } from './secretAtRestMigrate.ts';
import { createDistStaticHandler } from './serveStatic.ts';
import {
  attachLauncherHttpServer,
  createLauncherMiddlewareState,
  handleLauncherRequest,
  type LauncherMiddlewareState,
} from './launcherMiddleware.ts';

export type JournalHttpServer = {
  server: Server;
  port: number;
  bootstrap: string;
  /** Present when shared launcher routes are enabled (WEB prod / default). */
  launcherState?: LauncherMiddlewareState;
};

export type CreateHttpServerOptions = {
  /** When set, non-API GET requests serve built SPA from this folder. */
  distDir?: string | null;
  port?: number;
  host?: string;
  /** When false, fail instead of binding a random port. */
  allowEphemeralPort?: boolean;
  /** Reject /src, /@vite, sourcemaps (default true when distDir is set). */
  blockDevAssets?: boolean;
  /**
   * Enable /api/launcher-heartbeat (+ window-control/shutdown) from launcherMiddleware.
   * Default: true when `handleAroundApi` is absent (WEB). Desktop passes handleAroundApi
   * and its own launcher — set false there.
   */
  enableLauncher?: boolean;
  /**
   * Optional wrapper around the API+static pipeline (desktop launcher/sync).
   * Must either end the response or call `runApiAndStatic()`.
   */
  handleAroundApi?: (
    req: IncomingMessage,
    res: ServerResponse,
    runApiAndStatic: () => void,
  ) => void;
};

function listen(server: Server, host: string, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (err: NodeJS.ErrnoException) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind HTTP server'));
        return;
      }
      resolve(addr.port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

async function listenPreferFixed(
  server: Server,
  host: string,
  preferredPort: number,
  allowFallback: boolean,
): Promise<number> {
  try {
    return await listen(server, host, preferredPort);
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err ? (err as NodeJS.ErrnoException).code : '';
    if (code !== 'EADDRINUSE') throw err;
    if (!allowFallback) throw err;
    console.warn(
      `[http] port ${preferredPort} busy — falling back to ephemeral port (profiles may look empty)`,
    );
    return listen(server, host, 0);
  }
}

function sendMigratePage(req: IncomingMessage, res: ServerResponse): void {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(
    req.method === 'HEAD'
      ? undefined
      : '<!doctype html><meta charset="utf-8"><title>TJ migrate</title><body></body>',
  );
}

/**
 * Shared localhost HTTP server: API + optional dist static with the same
 * Host/Origin/CSP/token guards used by desktop.
 */
export async function createHttpServer(
  options: CreateHttpServerOptions = {},
): Promise<JournalHttpServer> {
  ensureSecretAtRestReady();
  const bootstrap = ensureBootstrapSecret();
  const blockDevAssets = options.blockDevAssets ?? Boolean(options.distDir);
  const serveStatic = options.distDir
    ? createDistStaticHandler(options.distDir, bootstrap, { blockDevAssets })
    : null;
  // WEB prod needs tray heartbeats; desktop supplies its own via handleAroundApi.
  const enableLauncher =
    options.enableLauncher ?? options.handleAroundApi == null;
  const launcherState = enableLauncher ? createLauncherMiddlewareState() : undefined;

  const server = http.createServer((req, res) => {
    if (!enforceRequestGuards(req, res)) return;

    try {
      const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
      if (
        (req.method === 'GET' || req.method === 'HEAD') &&
        (pathname === '/__tj_migrate' || pathname === '/__tj_migrate/')
      ) {
        sendMigratePage(req, res);
        return;
      }
    } catch {
      /* fall through */
    }

    const finishStatic = () => {
      if (serveStatic?.(req, res)) return;
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Not found');
    };

    const runApiAndStatic = () => {
      handleLocalApiRequest(req, res, () => {
        if (req.method === 'GET' || req.method === 'HEAD') {
          finishStatic();
          return;
        }
        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Not found' }));
      });
    };

    const runPipeline = () => {
      if (launcherState) {
        handleLauncherRequest(req, res, runApiAndStatic, launcherState);
        return;
      }
      runApiAndStatic();
    };

    if (options.handleAroundApi) {
      options.handleAroundApi(req, res, runPipeline);
      return;
    }
    runPipeline();
  });

  const host = options.host ?? '127.0.0.1';
  const preferred =
    typeof options.port === 'number' && options.port > 0 ? options.port : 5173;
  const bindPort =
    typeof options.port === 'number' && options.port === 0 ? 0 : preferred;
  // Host/Origin allow-lists need a positive port before listen; ephemeral uses 5173 then real port.
  setJournalListenPort(preferred);
  const port =
    bindPort === 0
      ? await listen(server, host, 0)
      : await listenPreferFixed(
          server,
          host,
          preferred,
          options.allowEphemeralPort === true,
        );
  setJournalListenPort(port);

  if (launcherState) {
    attachLauncherHttpServer(launcherState, server);
  }

  return { server, port, bootstrap, launcherState };
}
