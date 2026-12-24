import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin, ViteDevServer } from 'vite';
import {
  ensureBootstrapSecret,
  enforceRequestGuards,
  isAllowedHost,
  setJournalListenPort,
} from './localApiSecurity.ts';
import { injectBootstrapHtml, setCspDevMode } from './journalCsp.ts';
import { handleLocalApiRequest } from './localApiMiddleware.ts';
import {
  attachLauncherHttpServer,
  createLauncherMiddlewareState,
  handleLauncherRequest,
} from './launcherMiddleware.ts';
import { ensureSecretAtRestReady } from './secretAtRestMigrate.ts';

/**
 * Inject `__JOURNAL_BOOTSTRAP__` only while the Vite *dev/preview* server is
 * running (`apply: 'serve'`). Never during `vite build` — a baked secret in
 * dist/index.html caused 3.3.0 black screen after process restart.
 *
 * Vite 8 often omits `ctx.req` on transformIndexHtml. We still inject in serve
 * mode (host check only when req is present). A middleware also injects into
 * HTML responses as a belt-and-suspenders path matching prod serveStatic.
 */
function htmlBootstrapPlugin(): Plugin {
  return {
    name: 'html-bootstrap',
    apply: 'serve',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        // Build must never reach here (apply:'serve'). Extra guard:
        if (!ctx.server) return html;
        const req = (ctx as { req?: IncomingMessage }).req;
        if (req && !isAllowedHost(req)) return html;
        return injectBootstrapHtml(html, ensureBootstrapSecret());
      },
    },
    configureServer(server) {
      // Mid-stack: after Vite transforms HTML, ensure bootstrap is present even
      // when transformIndexHtml ran without a request context.
      return () => {
        server.middlewares.use((req, res, next) => {
          const originalEnd = res.end.bind(res);
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (res as any).end = (chunk?: any, encoding?: any, cb?: any) => {
            try {
              const type = String(res.getHeader('content-type') ?? '');
              if (
                type.includes('text/html') &&
                typeof chunk === 'string' &&
                chunk.includes('<html') &&
                !/window\.__JOURNAL_BOOTSTRAP__\s*=/.test(chunk)
              ) {
                const hostOk = !req.headers.host || isAllowedHost(req as IncomingMessage);
                if (hostOk) {
                  chunk = injectBootstrapHtml(chunk, ensureBootstrapSecret());
                }
              }
            } catch {
              /* fall through with original chunk */
            }
            return originalEnd(chunk, encoding, cb);
          };
          next();
        });
      };
    },
  };
}

function bindListenPort(
  httpServer: { once: (event: 'listening', cb: () => void) => void; address: () => unknown } | null | undefined,
  fallbackPort: number,
) {
  setJournalListenPort(fallbackPort);
  if (!httpServer) return;
  httpServer.once('listening', () => {
    const addr = httpServer.address();
    if (addr && typeof addr === 'object' && addr !== null && 'port' in addr) {
      const port = (addr as { port: number }).port;
      if (typeof port === 'number') setJournalListenPort(port);
    }
  });
}

function localApiPlugin(): Plugin {
  const launcherState = createLauncherMiddlewareState();

  const handler = (
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) => {
    if (!enforceRequestGuards(req, res)) return;
    handleLauncherRequest(req, res, () => handleLocalApiRequest(req, res, next), launcherState);
  };

  function attach(server: ViteDevServer, fallbackPort: number) {
    // Vite HMR / preamble scripts cannot take a per-request nonce — keep
    // script-src 'unsafe-inline' only while the Vite middleware is active.
    setCspDevMode(true);
    ensureSecretAtRestReady();
    bindListenPort(server.httpServer, fallbackPort);
    attachLauncherHttpServer(launcherState, server.httpServer);
    server.middlewares.use(handler);
  }

  return {
    name: 'local-api',
    apply: 'serve',
    configureServer(server) {
      attach(server, Number(process.env.TJ_DEV_PORT || 5173));
    },
    configurePreviewServer(server) {
      // `vite preview` still uses Vite's HTML pipeline; keep unsafe-inline.
      attach(server as unknown as ViteDevServer, Number(process.env.TJ_DEV_PORT || 5173));
    },
  };
}

export function journalLocalApiPlugins(): Plugin[] {
  return [htmlBootstrapPlugin(), localApiPlugin()];
}

/** Test helper: inject bootstrap the same way production HTML does. */
export function injectJournalBootstrapForTest(html: string): string {
  return injectBootstrapHtml(html, ensureBootstrapSecret());
}
