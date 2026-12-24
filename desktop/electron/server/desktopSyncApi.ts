import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { authorizeMutatingRequest } from '../../vendor/server/localApiSecurity.ts';
import { requestPathname } from '../../vendor/server/localApiPaths.ts';
import { isDesktopDevMode, isPackagedApp } from '../paths.ts';

export type DesktopSyncHooks = {
  onRestartDev?: () => void;
};

type SyncCoreModule = {
  resolveDesktopSyncLayout: () => {
    available: boolean;
    reason?: string;
    lastSyncedAt?: string | null;
    journalRoot?: string;
    vendorRoot?: string;
  };
  runDesktopVendorSync: () => {
    ok: boolean;
    error?: string;
    log: string[];
    syncedAt?: string;
  };
};

function resolveSyncCoreUrl(): string | null {
  if (isPackagedApp()) return null;

  const base = typeof __dirname === 'string' ? __dirname : process.cwd();
  const modPath = path.join(path.resolve(base, '..', '..'), 'scripts', 'syncCore.mjs');
  if (fs.existsSync(modPath)) return pathToFileURL(modPath).href;
  return null;
}

async function loadSyncCore(): Promise<SyncCoreModule | null> {
  const syncCoreUrl = resolveSyncCoreUrl();
  if (!syncCoreUrl) return null;
  try {
    return (await import(syncCoreUrl)) as SyncCoreModule;
  } catch {
    return null;
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

export async function handleDesktopSyncApiRequest(
  req: IncomingMessage,
  res: ServerResponse,
  hooks: DesktopSyncHooks = {},
): Promise<boolean> {
  const pathOnly = requestPathname(req.url);

  if (pathOnly === '/api/desktop-sync/status' && req.method === 'GET') {
    if (!authorizeMutatingRequest(req, res)) return true;
    const core = await loadSyncCore();
    if (!core) {
      sendJson(res, 200, {
        available: false,
        reason: 'Desktop sync is only available in the dev repo (not in installed .exe).',
      });
      return true;
    }
    sendJson(res, 200, {
      ...core.resolveDesktopSyncLayout(),
      restartAvailable: isDesktopDevMode(),
    });
    return true;
  }

  if (pathOnly === '/api/desktop-sync/restart-dev' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return true;
    if (!isDesktopDevMode() || !hooks.onRestartDev) {
      sendJson(res, 503, {
        ok: false,
        error: 'Restart is only available in desktop:dev (Electron).',
      });
      return true;
    }
    sendJson(res, 200, { ok: true });
    setImmediate(() => hooks.onRestartDev?.());
    return true;
  }

  if (pathOnly === '/api/desktop-sync' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return true;
    const core = await loadSyncCore();
    if (!core) {
      sendJson(res, 503, {
        ok: false,
        error: 'Desktop sync is only available in the dev repo (not in installed .exe).',
        log: [],
      });
      return true;
    }
    const result = core.runDesktopVendorSync();
    sendJson(res, result.ok ? 200 : 500, result);
    return true;
  }

  return false;
}
