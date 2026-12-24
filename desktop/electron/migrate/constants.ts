/** JSON files stored in app-data (user data, not seeds). */
export const APP_DATA_JSON_FILES = [
  'trades.json',
  'holdings.json',
  'spot-purchases.json',
  'whitebird-entries.json',
  'journal-charts.json',
  'notepad.json',
  'preferences.json',
] as const;

export const MIGRATION_STATE_FILE = '.desktop-migration-v1.json';
export const PENDING_BROWSER_SNAPSHOT = 'chrome-localStorage-pending.json';
export const APPLIED_BROWSER_SNAPSHOT = 'chrome-localStorage-applied.json';

/** Origins used by the Chrome journal launcher. */
export const JOURNAL_STORAGE_ORIGINS = [
  'http://127.0.0.1:5173',
  'http://localhost:5173',
] as const;

export type MigrationAction =
  | { kind: 'copy-json'; from: string; to: string; reason: string }
  | { kind: 'skip-json'; file: string; reason: string }
  | { kind: 'copy-dir'; from: string; to: string; reason: string }
  | { kind: 'skip-dir'; dir: string; reason: string }
  | { kind: 'copy-backup'; from: string; to: string }
  | { kind: 'skip-backup'; file: string; reason: string }
  | { kind: 'browser-snapshot'; from: string; keys: number; to: string }
  | { kind: 'skip-browser'; reason: string }
  | { kind: 'note'; message: string };

/** Binary folders under data/ that must move with web→desktop sync. */
export const APP_DATA_DIRS = ['trade-attachments', 'notepad-files'] as const;

export type MigrationPlan = {
  sources: {
    journalDataDir: string | null;
    vendorDataDir: string | null;
    chromeProfileDir: string | null;
    sharedBackupsDir: string;
  };
  targets: {
    appDataDir: string;
    profilesDir: string;
    backupsDir: string;
    appDir: string;
  };
  actions: MigrationAction[];
};

export type MigrationState = {
  version: 1;
  appliedAt: string;
  dryRun: false;
  copiedJson: string[];
  browserKeys: number;
  sources: MigrationPlan['sources'];
};
