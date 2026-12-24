import fs from 'node:fs';
import path from 'node:path';
import { APP_DATA_DIRS, APP_DATA_JSON_FILES, type MigrationAction } from './constants.ts';
import type { MigrationSources, MigrationTargets } from './discoverSources.ts';
import { readChromeLocalStorageSnapshot, writePendingBrowserSnapshot } from './readChromeLocalStorage.ts';

function copyDirRecursive(from: string, to: string): void {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    const src = path.join(from, name);
    const dest = path.join(to, name);
    const stat = fs.statSync(src);
    if (stat.isDirectory()) copyDirRecursive(src, dest);
    else fs.copyFileSync(src, dest);
  }
}

function pickDirSource(
  dirName: string,
  sources: MigrationSources,
): { path: string; label: string } | null {
  const fromJournal = sources.journalDataDir
    ? path.join(sources.journalDataDir, dirName)
    : null;
  const fromVendor = sources.vendorDataDir ? path.join(sources.vendorDataDir, dirName) : null;
  if (fromJournal && fs.existsSync(fromJournal) && fs.statSync(fromJournal).isDirectory()) {
    return { path: fromJournal, label: 'journal/data' };
  }
  if (fromVendor && fs.existsSync(fromVendor) && fs.statSync(fromVendor).isDirectory()) {
    return { path: fromVendor, label: 'vendor\\data' };
  }
  return null;
}

function fileSize(filePath: string): number {
  try {
    return fs.statSync(filePath).size;
  } catch {
    return 0;
  }
}

function pickJsonSource(
  fileName: string,
  sources: MigrationSources,
): { path: string; label: string } | null {
  const fromJournal = sources.journalDataDir
    ? path.join(sources.journalDataDir, fileName)
    : null;
  const fromVendor = sources.vendorDataDir ? path.join(sources.vendorDataDir, fileName) : null;

  if (fromJournal && fs.existsSync(fromJournal)) {
    return { path: fromJournal, label: 'journal/data' };
  }
  if (fromVendor && fs.existsSync(fromVendor)) {
    return { path: fromVendor, label: 'vendor\\data' };
  }
  return null;
}

function shouldCopyJson(targetPath: string, sourcePath: string, force: boolean): string | null {
  if (!fs.existsSync(targetPath)) return 'target missing';
  if (force) return 'force';
  const targetSize = fileSize(targetPath);
  if (targetSize === 0) return 'target empty';
  const sourceSize = fileSize(sourcePath);
  if (sourceSize > targetSize) return 'source newer/larger';
  return null;
}

export async function buildMigrationPlan(
  sources: MigrationSources,
  targets: MigrationTargets,
  opts: { force?: boolean } = {},
): Promise<MigrationAction[]> {
  const actions: MigrationAction[] = [];
  const force = opts.force === true;

  for (const fileName of APP_DATA_JSON_FILES) {
    const picked = pickJsonSource(fileName, sources);
    if (!picked) {
      actions.push({ kind: 'skip-json', file: fileName, reason: 'source not found' });
      continue;
    }

    const targetPath = path.join(targets.appDataDir, fileName);
    const reason = shouldCopyJson(targetPath, picked.path, force);
    if (!reason) {
      actions.push({
        kind: 'skip-json',
        file: fileName,
        reason: 'target already has data (use --force to overwrite)',
      });
      continue;
    }

    actions.push({
      kind: 'copy-json',
      from: picked.path,
      to: targetPath,
      reason: `${picked.label} → app-data (${reason})`,
    });
  }

  for (const dirName of APP_DATA_DIRS) {
    const picked = pickDirSource(dirName, sources);
    if (!picked) {
      actions.push({ kind: 'skip-dir', dir: dirName, reason: 'source not found' });
      continue;
    }
    const targetPath = path.join(targets.appDataDir, dirName);
    const targetEmpty =
      !fs.existsSync(targetPath) ||
      (fs.statSync(targetPath).isDirectory() && fs.readdirSync(targetPath).length === 0);
    if (!targetEmpty && !force) {
      actions.push({
        kind: 'skip-dir',
        dir: dirName,
        reason: 'target already has files (use --force to overwrite)',
      });
      continue;
    }
    actions.push({
      kind: 'copy-dir',
      from: picked.path,
      to: targetPath,
      reason: `${picked.label} → app-data (${force ? 'force' : 'target empty'})`,
    });
  }

  if (sources.journalDataDir) {
    actions.push({
      kind: 'note',
      message: `Journal data dir: ${sources.journalDataDir} (read-only)`,
    });
  }

  if (sources.sharedBackupsDir && fs.existsSync(sources.sharedBackupsDir)) {
    const backupFiles = fs
      .readdirSync(sources.sharedBackupsDir)
      .filter((name) => name.startsWith('trader-journal-') && name.endsWith('.json'));
    if (backupFiles.length === 0) {
      actions.push({ kind: 'note', message: 'No auto-backup files to merge (backups dir empty)' });
    } else {
      actions.push({
        kind: 'note',
        message: `${backupFiles.length} auto-backup file(s) already in shared backups dir`,
      });
    }
  }

  if (sources.chromeProfileDir) {
    try {
      const read = await readChromeLocalStorageSnapshot(sources.chromeProfileDir);
      if (!read || read.keyCount === 0) {
        actions.push({
          kind: 'skip-browser',
          reason: read
            ? 'Chrome profile found but no journal localStorage keys'
            : 'Chrome Local Storage leveldb not found',
        });
      } else {
        const pending = path.join(targets.profilesDir, 'chrome-localStorage-pending.json');
        actions.push({
          kind: 'browser-snapshot',
          from: read.levelDbPath,
          keys: read.keyCount,
          to: pending,
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      actions.push({
        kind: 'skip-browser',
        reason: `Chrome localStorage unreadable (${message}). Close Chrome journal and retry.`,
      });
    }
  } else {
    actions.push({
      kind: 'skip-browser',
      reason: 'ChromeProfile not found — JSON migration still OK',
    });
  }

  return actions;
}

export async function applyMigrationPlan(
  actions: MigrationAction[],
  sources: MigrationSources,
  targets: MigrationTargets,
): Promise<{ copiedJson: string[]; browserKeys: number }> {
  fs.mkdirSync(targets.appDataDir, { recursive: true });
  fs.mkdirSync(targets.profilesDir, { recursive: true });
  fs.mkdirSync(targets.backupsDir, { recursive: true });

  const copiedJson: string[] = [];
  let browserKeys = 0;

  for (const action of actions) {
    if (action.kind === 'copy-json') {
      fs.mkdirSync(path.dirname(action.to), { recursive: true });
      fs.copyFileSync(action.from, action.to);
      copiedJson.push(path.basename(action.to));
    }

    if (action.kind === 'copy-dir') {
      if (fs.existsSync(action.to)) {
        fs.rmSync(action.to, { recursive: true, force: true });
      }
      copyDirRecursive(action.from, action.to);
      copiedJson.push(`${path.basename(action.to)}/`);
    }

    if (action.kind === 'browser-snapshot' && sources.chromeProfileDir) {
      const read = await readChromeLocalStorageSnapshot(sources.chromeProfileDir);
      if (read && read.keyCount > 0) {
        writePendingBrowserSnapshot(targets.profilesDir, read.snapshot);
        browserKeys = read.keyCount;
        const applied = path.join(targets.profilesDir, 'chrome-localStorage-applied.json');
        if (fs.existsSync(applied)) fs.unlinkSync(applied);
      }
    }
  }

  return { copiedJson, browserKeys };
}

export function printMigrationPlan(actions: MigrationAction[]): void {
  for (const action of actions) {
    switch (action.kind) {
      case 'copy-json':
        console.log(`  COPY  ${path.basename(action.from)} → app-data\\${path.basename(action.to)}`);
        console.log(`        (${action.reason})`);
        break;
      case 'skip-json':
        console.log(`  SKIP  ${action.file} — ${action.reason}`);
        break;
      case 'copy-dir':
        console.log(`  COPY  ${path.basename(action.from)}\\ → app-data\\${path.basename(action.to)}\\`);
        console.log(`        (${action.reason})`);
        break;
      case 'skip-dir':
        console.log(`  SKIP  ${action.dir}/ — ${action.reason}`);
        break;
      case 'browser-snapshot':
        console.log(`  BROWSER  ${action.keys} localStorage key(s) → profiles\\chrome-localStorage-pending.json`);
        console.log(`           from ${action.from}`);
        break;
      case 'skip-browser':
        console.log(`  SKIP  Chrome localStorage — ${action.reason}`);
        break;
      case 'note':
        console.log(`  NOTE  ${action.message}`);
        break;
      default:
        break;
    }
  }
}
