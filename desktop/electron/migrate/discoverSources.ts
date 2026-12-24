import fs from 'node:fs';
import path from 'node:path';
import {
  getBackupsDir,
  getProfilesDir,
  getProjectDataDir,
  getTraderJournalAppDir,
} from '../server/desktopStorage.ts';

/** Resolve desktop/ without import.meta (empty in CJS electron bundle). */
function resolveDesktopRoot(): string {
  const fromEnv = process.env.TRADER_JOURNAL_DESKTOP_ROOT?.trim();
  if (fromEnv) return path.resolve(fromEnv);

  const candidates = [process.cwd(), path.join(process.cwd(), 'desktop'), path.resolve(process.cwd(), '..')];
  for (const dir of candidates) {
    const pkgPath = path.join(dir, 'package.json');
    if (!fs.existsSync(pkgPath) || !fs.existsSync(path.join(dir, 'electron'))) continue;
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { name?: string };
      if (pkg.name === 'trader-journal-desktop') return dir;
    } catch {
      /* ignore */
    }
  }
  return process.cwd();
}

const desktopRoot = resolveDesktopRoot();
/** Parent repo root — `data/` lives here in Chrome mode. */
const defaultJournalRoot = path.resolve(desktopRoot, '..');

export type MigrationSources = {
  journalDataDir: string | null;
  vendorDataDir: string | null;
  chromeProfileDir: string | null;
  sharedBackupsDir: string;
};

export type MigrationTargets = {
  appDataDir: string;
  profilesDir: string;
  backupsDir: string;
  appDir: string;
};

function dirIfExists(dir: string): string | null {
  return fs.existsSync(dir) && fs.statSync(dir).isDirectory() ? dir : null;
}

export function resolveMigrationPaths(opts?: { journalRoot?: string }): {
  sources: MigrationSources;
  targets: MigrationTargets;
} {
  const journalRoot = opts?.journalRoot ?? process.env.TRADER_JOURNAL_ROOT ?? defaultJournalRoot;
  const vendorRoot = path.join(desktopRoot, 'vendor');

  return {
    sources: {
      journalDataDir: dirIfExists(path.join(journalRoot, 'data')),
      vendorDataDir: dirIfExists(path.join(vendorRoot, 'data')),
      chromeProfileDir: dirIfExists(path.join(getTraderJournalAppDir(), 'ChromeProfile')),
      sharedBackupsDir: getBackupsDir(),
    },
    targets: {
      appDataDir: getProjectDataDir(),
      profilesDir: getProfilesDir(),
      backupsDir: getBackupsDir(),
      appDir: getTraderJournalAppDir(),
    },
  };
}

export function findChromeLocalStorageLevelDb(chromeProfileDir: string): string | null {
  const candidates = [
    path.join(chromeProfileDir, 'Default', 'Local Storage', 'leveldb'),
    path.join(chromeProfileDir, 'Local Storage', 'leveldb'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      return candidate;
    }
  }
  return null;
}
