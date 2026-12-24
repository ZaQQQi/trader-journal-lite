import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Desktop-side path helpers. Prefer TJ_APP_DIR / TJ_TOKEN_FILE (same as server/appDataPaths).
 * Call applyDesktopProcessEnv() before loading vendor/server modules.
 */

function defaultAppDir(): string {
  const base = process.env.LOCALAPPDATA || process.env.APPDATA || os.homedir();
  return path.join(base, 'TraderJournalLite');
}

/** Idempotent: sets TJ_APP_DIR + TJ_TOKEN_FILE to historical desktop locations. */
export function applyDesktopProcessEnv(): void {
  if (!process.env.TJ_APP_DIR?.trim()) {
    process.env.TJ_APP_DIR = defaultAppDir();
  }
  if (!process.env.TJ_TOKEN_FILE?.trim()) {
    process.env.TJ_TOKEN_FILE = path.join(process.env.TJ_APP_DIR.trim(), '.api-token');
  }
}

export function getTraderJournalAppDir(): string {
  const fromEnv = process.env.TJ_APP_DIR?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  return defaultAppDir();
}

export function getProjectDataDir(): string {
  return path.join(getTraderJournalAppDir(), 'app-data');
}

export function getProfilesDir(): string {
  return path.join(getTraderJournalAppDir(), 'profiles');
}

export function getLogsDir(): string {
  return path.join(getTraderJournalAppDir(), 'logs');
}

export function getBackupsDir(): string {
  return path.join(getTraderJournalAppDir(), 'backups');
}

export function getApiTokenFilePath(): string {
  const fromEnv = process.env.TJ_TOKEN_FILE?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  return path.join(getTraderJournalAppDir(), '.api-token');
}

export function ensureDesktopStorageLayout(): void {
  applyDesktopProcessEnv();
  fs.mkdirSync(getProjectDataDir(), { recursive: true });
  fs.mkdirSync(getBackupsDir(), { recursive: true });
  fs.mkdirSync(getProfilesDir(), { recursive: true });
  fs.mkdirSync(getLogsDir(), { recursive: true });
}

const LEGACY_JSON = [
  'trades.json',
  'holdings.json',
  'spot-purchases.json',
  'whitebird-entries.json',
  'journal-charts.json',
  'notepad.json',
  'preferences.json',
] as const;

/** One-time copy from vendor/data when app-data is still empty (dev convenience). */
export function seedAppDataFromLegacyVendor(vendorRoot: string): void {
  const legacyDir = path.join(vendorRoot, 'data');
  if (!fs.existsSync(legacyDir)) return;

  const targetDir = getProjectDataDir();
  const hasJson = fs.readdirSync(targetDir).some((name) => name.endsWith('.json'));
  if (hasJson) return;

  let copied = 0;
  for (const name of LEGACY_JSON) {
    const src = path.join(legacyDir, name);
    const dest = path.join(targetDir, name);
    if (!fs.existsSync(src)) continue;
    fs.copyFileSync(src, dest);
    copied += 1;
  }

  const legacyToken = path.join(legacyDir, '.api-token');
  const rootToken = getApiTokenFilePath();
  if (fs.existsSync(legacyToken) && !fs.existsSync(rootToken)) {
    fs.mkdirSync(path.dirname(rootToken), { recursive: true });
    fs.copyFileSync(legacyToken, rootToken);
  }

  for (const dirName of ['trade-attachments', 'notepad-files'] as const) {
    const srcDir = path.join(legacyDir, dirName);
    const destDir = path.join(targetDir, dirName);
    if (!fs.existsSync(srcDir) || !fs.statSync(srcDir).isDirectory()) continue;
    const destEmpty =
      !fs.existsSync(destDir) ||
      (fs.statSync(destDir).isDirectory() && fs.readdirSync(destDir).length === 0);
    if (!destEmpty) continue;
    fs.mkdirSync(destDir, { recursive: true });
    for (const name of fs.readdirSync(srcDir)) {
      const from = path.join(srcDir, name);
      const to = path.join(destDir, name);
      if (fs.statSync(from).isDirectory()) continue;
      fs.copyFileSync(from, to);
      copied += 1;
    }
  }

  if (copied > 0) {
    console.log(`[desktop] seeded app-data from vendor/data (${copied} file(s))`);
  }
}

export function logDesktopStoragePaths(): void {
  console.log(`[desktop] data  → ${getProjectDataDir()}`);
  console.log(`[desktop] profiles → ${getProfilesDir()}`);
  console.log(`[desktop] backups → ${getBackupsDir()}`);
  console.log(`[desktop] token  → ${getApiTokenFilePath()}`);
}
