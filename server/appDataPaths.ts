import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TJ_LITE_APP_DIR_NAME } from './liteConfig.ts';

/**
 * Repo root for web/dev defaults. Desktop always sets TJ_APP_DIR so this is unused there.
 * Packaged Electron main is CJS — `import.meta.url` is empty under esbuild `format:'cjs'`,
 * so never call fileURLToPath on a missing URL (that crashed 3.3.0 boot / deploy health).
 */
function resolveProjectRoot(): string {
  try {
    // import.meta.dirname (not import.meta.url): esbuild CJS output must not contain
    // the "import.meta.url" token — desktop:pack rejects the bundle if it does.
    const metaDirname = import.meta.dirname;
    if (typeof metaDirname === 'string' && metaDirname.length > 0) {
      return path.resolve(metaDirname, '..');
    }
  } catch {
    /* CJS bundle / non-URL */
  }
  return path.resolve(process.cwd());
}

const projectRoot = resolveProjectRoot();

function defaultLocalAppTraderJournalDir(): string {
  const base = process.env.LOCALAPPDATA || process.env.APPDATA || os.homedir();
  return path.join(base, TJ_LITE_APP_DIR_NAME);
}

/**
 * Desktop sets `TJ_APP_DIR` (and usually `TJ_TOKEN_FILE`) before loading the server.
 * When set: data → `<TJ_APP_DIR>/app-data`, profiles → `<TJ_APP_DIR>/profiles`.
 * When unset (web/dev): data → `<repo>/data`, profiles → `<repo>/data/profiles`.
 */
export function isDesktopAppDataMode(): boolean {
  return Boolean(process.env.TJ_APP_DIR?.trim());
}

/** Ensure desktop process env points at `%LOCALAPPDATA%\\TraderJournal` (idempotent). */
export function applyDesktopDataEnvDefaults(): void {
  if (!process.env.TJ_APP_DIR?.trim()) {
    process.env.TJ_APP_DIR = defaultLocalAppTraderJournalDir();
  }
  if (!process.env.TJ_TOKEN_FILE?.trim()) {
    process.env.TJ_TOKEN_FILE = path.join(process.env.TJ_APP_DIR.trim(), '.api-token');
  }
}

export function getTraderJournalAppDir(): string {
  const fromEnv = process.env.TJ_APP_DIR?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  return defaultLocalAppTraderJournalDir();
}

/** JSON / secrets store: repo `data/` (web) or `%LOCALAPPDATA%\\TraderJournal\\app-data` (desktop). */
export function getProjectDataDir(): string {
  if (isDesktopAppDataMode()) {
    return path.join(getTraderJournalAppDir(), 'app-data');
  }
  return path.join(projectRoot, 'data');
}

/** Chart settings live next to trades.json. */
export function getJournalChartsFilePath(): string {
  return path.join(getProjectDataDir(), 'journal-charts.json');
}

/**
 * WEB: `<project>/data/profiles`
 * Desktop (`TJ_APP_DIR`): `%LOCALAPPDATA%\\TraderJournal\\profiles`
 */
export function getProfilesDir(): string {
  if (isDesktopAppDataMode()) {
    return path.join(getTraderJournalAppDir(), 'profiles');
  }
  return path.join(getProjectDataDir(), 'profiles');
}

/** Encrypted profile-vault.json directory (P1-1). */
export function getProfileVaultDir(): string {
  return getProfilesDir();
}

export function getProfileVaultFilePath(): string {
  return path.join(getProfileVaultDir(), 'profile-vault.json');
}

/**
 * WEB: `<project>/data/.api-token`
 * Desktop: `TJ_TOKEN_FILE` or `%LOCALAPPDATA%\\TraderJournal\\.api-token`
 */
export function getApiTokenFilePath(): string {
  const fromEnv = process.env.TJ_TOKEN_FILE?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  if (isDesktopAppDataMode()) {
    return path.join(getTraderJournalAppDir(), '.api-token');
  }
  return path.join(getProjectDataDir(), '.api-token');
}

export function getLogsDir(): string {
  return path.join(getTraderJournalAppDir(), 'logs');
}

export function getBackupsDir(): string {
  return path.join(getTraderJournalAppDir(), 'backups');
}

export function ensureDesktopDataDirs(): void {
  fs.mkdirSync(getProjectDataDir(), { recursive: true });
  fs.mkdirSync(getBackupsDir(), { recursive: true });
  fs.mkdirSync(getProfilesDir(), { recursive: true });
  fs.mkdirSync(getLogsDir(), { recursive: true });
}
