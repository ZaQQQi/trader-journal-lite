import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export type DesktopSyncStatus = {
  available: boolean;
  reason?: string;
  desktopRoot?: string;
  journalRoot?: string;
  vendorRoot?: string;
  lastSyncedAt?: string | null;
  restartAvailable?: boolean;
};

export type DesktopSyncRunResult = {
  ok: boolean;
  error?: string;
  log: string[];
  syncedAt?: string;
  journalRoot?: string;
  vendorRoot?: string;
};

type SyncCoreModule = {
  resolveDesktopSyncLayout: (options?: { cwd?: string; desktopRoot?: string }) => DesktopSyncStatus;
  runDesktopVendorSync: (options?: { cwd?: string; desktopRoot?: string }) => DesktopSyncRunResult;
};

let syncCorePromise: Promise<SyncCoreModule | null> | null = null;

function resolveSyncCoreModuleUrl(): string | null {
  const candidates: string[] = [];
  const base = typeof __dirname === 'string' ? __dirname : process.cwd();
  candidates.push(path.join(path.resolve(base, '..', '..'), 'desktop', 'scripts', 'syncCore.mjs'));
  candidates.push(path.join(process.cwd(), 'desktop', 'scripts', 'syncCore.mjs'));

  for (const modPath of candidates) {
    if (fs.existsSync(modPath)) return pathToFileURL(modPath).href;
  }

  return null;
}

async function loadSyncCore(): Promise<SyncCoreModule | null> {
  if (!syncCorePromise) {
    syncCorePromise = (async () => {
      const url = resolveSyncCoreModuleUrl();
      if (!url) return null;
      return import(url)
        .then((mod) => mod as SyncCoreModule)
        .catch(() => null);
    })();
  }
  return syncCorePromise;
}

export async function getDesktopSyncStatus(): Promise<DesktopSyncStatus> {
  const core = await loadSyncCore();
  if (!core) {
    return {
      available: false,
      reason: 'Desktop sync module not found (dev repo only).',
    };
  }
  return {
    ...core.resolveDesktopSyncLayout(),
    restartAvailable: false,
  };
}

export async function runDesktopSyncFromApi(): Promise<DesktopSyncRunResult> {
  const core = await loadSyncCore();
  if (!core) {
    return { ok: false, error: 'Desktop sync module not found (dev repo only).', log: [] };
  }
  return core.runDesktopVendorSync();
}
