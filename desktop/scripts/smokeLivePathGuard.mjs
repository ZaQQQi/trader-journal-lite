import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Refuse to run smoke/tests against the real Desktop app-data.
 * Smoke must only use a temp TJ_APP_DIR under os.tmpdir().
 */
export function resolveLiveTraderJournalAppDir(
  localAppData = process.env.LOCALAPPDATA || process.env.APPDATA || '',
) {
  return path.resolve(path.join(localAppData, 'TraderJournal'));
}

export function resolveLiveAppDataDir(localAppData = process.env.LOCALAPPDATA || '') {
  return path.join(resolveLiveTraderJournalAppDir(localAppData), 'app-data');
}

export function assertSmokeRootNotLiveAppData(smokeRoot, localAppData = process.env.LOCALAPPDATA || '') {
  const root = path.resolve(smokeRoot);
  const liveApp = resolveLiveTraderJournalAppDir(localAppData);
  const liveData = resolveLiveAppDataDir(localAppData);
  const tmp = path.resolve(os.tmpdir());

  if (rootsEqual(root, liveApp) || rootsEqual(root, liveData)) {
    throw new Error(
      `Refusing smoke/test TJ_APP_DIR=${root} — equals live Desktop data (${liveApp}). Use a temp directory.`,
    );
  }
  if (isInside(liveApp, root) || isInside(liveData, root)) {
    throw new Error(
      `Refusing smoke/test TJ_APP_DIR=${root} — inside live Desktop data (${liveApp}).`,
    );
  }
  if (!isInside(tmp, root)) {
    throw new Error(
      `Refusing smoke/test TJ_APP_DIR=${root} — must be under os.tmpdir() (${tmp}).`,
    );
  }
  return true;
}

function rootsEqual(a, b) {
  return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
}

function isInside(parent, child) {
  const p = path.resolve(parent).toLowerCase();
  const c = path.resolve(child).toLowerCase();
  return c === p || c.startsWith(`${p}${path.sep}`);
}

/** After robocopy, promote .bakN → primary when primary is missing. */
export function repairAppDataPrimaries(appDataDir) {
  const restored = [];
  if (!fs.existsSync(appDataDir)) return restored;
  const names = fs.readdirSync(appDataDir);
  const primaries = new Set();
  for (const name of names) {
    const m = name.match(/^(.*)\.bak[123]$/);
    if (m) primaries.add(m[1]);
  }
  for (const primaryName of primaries) {
    const primaryPath = path.join(appDataDir, primaryName);
    if (fs.existsSync(primaryPath)) continue;
    let chosen = null;
    for (const gen of [1, 2, 3]) {
      const bak = path.join(appDataDir, `${primaryName}.bak${gen}`);
      if (fs.existsSync(bak)) {
        chosen = bak;
        break;
      }
    }
    if (!chosen) continue;
    fs.copyFileSync(chosen, primaryPath);
    restored.push(primaryName);
  }
  return restored;
}
