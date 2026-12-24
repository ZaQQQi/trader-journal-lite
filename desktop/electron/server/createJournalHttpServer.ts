import type { IncomingMessage, ServerResponse } from 'node:http';
import { createHttpServer, type JournalHttpServer } from '../../../server/httpServer.ts';
import {
  attachDesktopLauncherServer,
  createDesktopLauncherState,
  handleDesktopLauncherRequest,
  type DesktopLauncherHooks,
} from './desktopLauncherMiddleware.ts';
import { handleDesktopSyncApiRequest, type DesktopSyncHooks } from './desktopSyncApi.ts';
import { DESKTOP_FIXED_HOST, DESKTOP_FIXED_PORT } from '../paths.ts';

export type { JournalHttpServer };

export type CreateJournalHttpServerOptions = {
  hooks: DesktopLauncherHooks;
  desktopSyncHooks?: DesktopSyncHooks;
  /** When set, non-API GET requests serve built SPA from this folder. */
  distDir?: string | null;
  /** Prefer fixed port so localStorage origin stays stable across restarts. */
  port?: number;
  host?: string;
  /** When false, fail instead of binding a random port (random origin wipes profiles). */
  allowEphemeralPort?: boolean;
};

/**
 * Desktop HTTP server — shared core from server/httpServer.ts plus launcher/sync hooks.
 */
export async function createJournalHttpServer(
  options: CreateJournalHttpServerOptions,
): Promise<JournalHttpServer> {
  const launcherState = createDesktopLauncherState();

  const httpServer = await createHttpServer({
    distDir: options.distDir,
    host: options.host ?? DESKTOP_FIXED_HOST,
    port: options.port ?? DESKTOP_FIXED_PORT,
    allowEphemeralPort: options.allowEphemeralPort === true,
    blockDevAssets: true,
    // Desktop owns launcher/sync via handleAroundApi — do not double-attach WEB launcher.
    enableLauncher: false,
    handleAroundApi: (req: IncomingMessage, res: ServerResponse, runApiAndStatic: () => void) => {
      void handleDesktopSyncApiRequest(req, res, options.desktopSyncHooks).then((handled) => {
        if (handled) return;
        handleDesktopLauncherRequest(
          req,
          res,
          runApiAndStatic,
          launcherState,
          options.hooks,
        );
      });
    },
  });

  attachDesktopLauncherServer(launcherState, httpServer.server, options.hooks);
  return httpServer;
}
