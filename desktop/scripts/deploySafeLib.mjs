/**
 * Safe install deploy helpers (P0-7): soft stop, backup/rollback, health, PID by exe path.
 * Pure-enough exports for unit tests (injectable I/O).
 *
 * Deploy/rollback never delete backups. Optional prune is a separate CLI
 * (`npm run desktop:backups:prune`) with dry-run by default.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';

export const DESKTOP_API_PORT = 5179;
export const DESKTOP_API_HOST = '127.0.0.1';
export const HEALTH_PATH = '/api/launcher-heartbeat';
export const SHUTDOWN_PATH = '/api/shutdown';

/**
 * Resolve desktop/package.json without import.meta.url — that token is empty in
 * the CJS Electron bundle (esbuild) and crashes main on load via fileURLToPath.
 */
export function resolveDesktopPackageJsonPath(
  cwd = process.cwd(),
  existsSync = fs.existsSync,
) {
  const candidates = [
    path.join(cwd, 'desktop', 'package.json'),
    path.join(cwd, 'package.json'),
    path.join(cwd, '..', 'package.json'),
  ];
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    try {
      const pkg = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (pkg?.name === 'trader-journal-desktop' || pkg?.name === 'trader-journal') {
        return candidate;
      }
    } catch {
      /* try next */
    }
  }
  return candidates[0];
}

/**
 * Real (mutating) deploy requires an explicit confirm — blocks accidental agent runs.
 * `--dry-run` is always allowed without confirm.
 */
export function isDeployConfirmed(argv = [], env = process.env) {
  const set = argv instanceof Set ? argv : new Set(argv);
  if (set.has('--dry-run')) return true;
  if (set.has('--confirm')) return true;
  if (env && env.TJ_DEPLOY_CONFIRM === '1') return true;
  return false;
}

export function installedExePath(localAppData = process.env.LOCALAPPDATA ?? '') {
  return path.join(localAppData, 'Programs', 'Trader Journal', 'Trader Journal.exe');
}

export function installedResourcesDir(localAppData = process.env.LOCALAPPDATA ?? '') {
  return path.join(localAppData, 'Programs', 'Trader Journal', 'resources');
}

export function traderJournalAppDir(localAppData = process.env.LOCALAPPDATA ?? '') {
  return path.join(localAppData, 'TraderJournal');
}

export function writeDeployMarker(appDir, version) {
  try {
    const dir = path.join(appDir, 'observation', 'backup');
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, 'deploy-in-progress.json');
    const tmp = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ at: new Date().toISOString(), version }), 'utf8');
    fs.renameSync(tmp, filePath);
  } catch {
    /* marker is best-effort */
  }
}

export function clearDeployMarker(appDir) {
  try {
    fs.unlinkSync(path.join(appDir, 'observation', 'backup', 'deploy-in-progress.json'));
  } catch {
    /* already absent */
  }
}

export function apiTokenPath(localAppData = process.env.LOCALAPPDATA ?? '') {
  return path.join(traderJournalAppDir(localAppData), '.api-token');
}

export function deployBackupsRoot(localAppData = process.env.LOCALAPPDATA ?? '') {
  return path.join(traderJournalAppDir(localAppData), 'deploy-backups');
}

export function healthUrl(host = DESKTOP_API_HOST, port = DESKTOP_API_PORT) {
  return `http://${host}:${port}${HEALTH_PATH}`;
}

export function shutdownUrl(host = DESKTOP_API_HOST, port = DESKTOP_API_PORT) {
  return `http://${host}:${port}${SHUTDOWN_PATH}`;
}

export function readApiToken(tokenFile, readFile = fs.readFileSync) {
  try {
    if (!fs.existsSync(tokenFile)) return null;
    const t = String(readFile(tokenFile, 'utf8')).trim();
    return t || null;
  } catch {
    return null;
  }
}

export function hashFile(filePath, readFile = fs.readFileSync) {
  if (!fs.existsSync(filePath)) return '';
  return crypto.createHash('sha256').update(readFile(filePath)).digest('hex');
}

/** dist-electron files packed into app.asar (main + HyperScan preloads). */
export const DEPLOY_ASAR_BUNDLE_REL_PATHS = [
  'dist-electron/main.cjs',
  'dist-electron/journal-bridge-preload.cjs',
  'dist-electron/hyperscan-guest-preload.cjs',
];

/** sha256 fingerprint of the full asar dist-electron bundle (not main.cjs alone). */
export function hashDeployAsarBundle(desktopRoot, hashOne = hashFile) {
  const h = crypto.createHash('sha256');
  for (const rel of DEPLOY_ASAR_BUNDLE_REL_PATHS) {
    h.update(hashOne(path.join(desktopRoot, rel)));
    h.update('\n');
  }
  return h.digest('hex');
}

export function shouldRepackInstalledAsar({ skipAsar, nextBundleHash, installedStamp }) {
  if (skipAsar) return false;
  if (!nextBundleHash) return true;
  const stamp = String(installedStamp ?? '').trim();
  if (!stamp) return true;
  return stamp !== nextBundleHash;
}

export function normalizePathKey(p) {
  return path.resolve(p).replaceAll('/', '\\').toLowerCase();
}

/**
 * @param {string} exePath full path to Trader Journal.exe
 * @param {{ executablePath: string, pid: number }[]} processList
 * @returns {number[]}
 */
export function selectPidsByExePath(exePath, processList) {
  const want = normalizePathKey(exePath);
  const out = [];
  for (const row of processList) {
    if (!row || row.pid == null || !row.executablePath) continue;
    if (normalizePathKey(row.executablePath) === want) out.push(Number(row.pid));
  }
  return [...new Set(out.filter((n) => Number.isFinite(n) && n > 0))];
}

/** Windows: list processes with ExecutablePath via CIM. */
export function listWindowsProcesses() {
  if (process.platform !== 'win32') return [];
  const ps = `
    Get-CimInstance Win32_Process |
      Where-Object { $_.ExecutablePath } |
      ForEach-Object { "{0}\t{1}" -f $_.ProcessId, $_.ExecutablePath }
  `;
  try {
    const out = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', ps],
      { encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
    );
    const rows = [];
    for (const line of out.split(/\r?\n/)) {
      const tab = line.indexOf('\t');
      if (tab <= 0) continue;
      const pid = Number(line.slice(0, tab).trim());
      const executablePath = line.slice(tab + 1).trim();
      if (pid > 0 && executablePath) rows.push({ pid, executablePath });
    }
    return rows;
  } catch {
    return [];
  }
}

export function findInstalledJournalPids(exePath, listProcesses = listWindowsProcesses) {
  return selectPidsByExePath(exePath, listProcesses());
}

export function sleepMs(ms) {
  if (ms <= 0) return;
  if (process.platform === 'win32') {
    execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', `Start-Sleep -Milliseconds ${Math.floor(ms)}`],
      { stdio: 'ignore', windowsHide: true },
    );
  } else {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  }
}

export async function postShutdown({ url, token, fetchImpl = globalThis.fetch, shutdownSource = 'deploy' }) {
  if (!fetchImpl) throw new Error('fetch unavailable');
  const headers = { Accept: 'application/json' };
  if (token) headers['X-Journal-Token'] = token;
  headers['X-Journal-Shutdown-Source'] = shutdownSource;
  try {
    const res = await fetchImpl(url, { method: 'POST', headers });
    return { ok: res.ok || res.status === 204, status: res.status };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err) };
  }
}

export function taskkillPid(pid, { execFile = execFileSync } = {}) {
  if (process.platform !== 'win32') return;
  try {
    execFile('taskkill', ['/F', '/PID', String(pid)], {
      stdio: 'ignore',
      windowsHide: true,
    });
  } catch {
    /* already gone */
  }
}

/** True if something still answers (or refuses) on the desktop API port. */
export async function isLocalPortBusy(
  port = DESKTOP_API_PORT,
  fetchImpl = globalThis.fetch,
  host = DESKTOP_API_HOST,
) {
  if (!fetchImpl) return false;
  try {
    await fetchImpl(`http://${host}:${port}/api/launcher-heartbeat`, {
      method: 'GET',
      signal: AbortSignal.timeout(800),
    });
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // Connection refused → free. Timeout / reset → treat as still busy.
    if (/ECONNREFUSED|fetch failed|Failed to fetch/i.test(msg)) return false;
    return true;
  }
}

/**
 * Soft stop: POST /api/shutdown with token → wait ≤ waitMs → taskkill exact PIDs (no /T).
 */
export async function softStopInstalled({
  exePath,
  tokenFile,
  shutdownEndpoint = shutdownUrl(),
  waitMs = 10_000,
  pollMs = 400,
  listProcesses = listWindowsProcesses,
  fetchImpl = globalThis.fetch,
  killPid = taskkillPid,
  sleep = sleepMs,
  now = () => Date.now(),
  log = () => {},
}) {
  const token = readApiToken(tokenFile);
  const before = findInstalledJournalPids(exePath, listProcesses);
  log(`soft-stop: pids=${before.join(',') || 'none'} token=${token ? 'yes' : 'no'}`);

  if (before.length === 0 && !token) {
    return { pids: [], shutdown: null, killed: [] };
  }

  const shutdown = await postShutdown({
    url: shutdownEndpoint,
    token,
    fetchImpl,
  });
  log(`soft-stop: POST shutdown → ${shutdown.status}${shutdown.error ? ` (${shutdown.error})` : ''}`);

  const deadline = now() + waitMs;
  let killed = [];
  while (now() < deadline) {
    const live = findInstalledJournalPids(exePath, listProcesses);
    if (live.length === 0) {
      log('soft-stop: process exited after shutdown');
      break;
    }
    sleep(pollMs);
  }

  const still = findInstalledJournalPids(exePath, listProcesses);
  for (const pid of still) {
    log(`soft-stop: taskkill /F /PID ${pid} (no /T)`);
    killPid(pid);
    killed.push(pid);
  }
  if (killed.length) sleep(500);
  const afterKill = findInstalledJournalPids(exePath, listProcesses);
  if (afterKill.length > 0) {
    log(`soft-stop: WARNING still live after taskkill: ${afterKill.join(',')}`);
  }
  // Deploy health binds :5175 — wait until the port actually frees (avoids EADDRINUSE /
  // second-instance quit when a dying process still holds the listen socket).
  const portDeadline = now() + Math.max(3000, waitMs);
  let portFree = false;
  while (now() < portDeadline) {
    const busy = await isLocalPortBusy(DESKTOP_API_PORT, fetchImpl);
    if (!busy) {
      portFree = true;
      log(`soft-stop: port :${DESKTOP_API_PORT} free`);
      break;
    }
    sleep(pollMs);
  }
  if (!portFree) {
    log(`soft-stop: WARNING port :${DESKTOP_API_PORT} still busy after wait`);
  }
  return { pids: before, shutdown, killed, remaining: afterKill, portFree };
}

/** Compact local stamp for backup folder names: YYYYMMDD-HHMMSS */
export function backupCompactStamp(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}` +
    `-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
  );
}

/**
 * Legacy ISO-like stamp previously used as the whole folder name
 * (`2026-10-31T03-09-36`). Kept for parsing old backups only.
 */
export function backupTimestamp(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`
  );
}

/** Canonical folder name: pre-deploy-<version>-<YYYYMMDD-HHMMSS> */
export function formatDeployBackupName(version, d = new Date()) {
  const ver = String(version || '0.0.0').trim() || '0.0.0';
  return `pre-deploy-${ver}-${backupCompactStamp(d)}`;
}

export function readDesktopAppVersion({
  packageJsonPath = resolveDesktopPackageJsonPath(),
  readFile = fs.readFileSync,
} = {}) {
  try {
    const raw = JSON.parse(readFile(packageJsonPath, 'utf8'));
    const v = raw && typeof raw.version === 'string' ? raw.version.trim() : '';
    return v || '0.0.0';
  } catch {
    return '0.0.0';
  }
}

const PRE_DEPLOY_NAME_RE =
  /^pre-deploy-(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)[-_](\d{8})-(\d{6})$/;
const ISO_FOLDER_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})$/;
const Z_ROLLBACK_RE =
  /^z-rollback-(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)-/;

/**
 * Version encoded in the folder name, if any (null for unknown/legacy ISO-only).
 */
export function parseDeployBackupVersion(folderName) {
  const name = path.basename(folderName);
  const pre = PRE_DEPLOY_NAME_RE.exec(name);
  if (pre) return pre[1];
  const z = Z_ROLLBACK_RE.exec(name);
  if (z) return z[1];
  return null;
}

/**
 * Best-effort creation time in epoch ms for sorting.
 * Prefers time encoded in the folder name; falls back to directory mtime.
 */
export function parseDeployBackupTimeMs(
  folderNameOrPath,
  { backupsRoot, statSync = fs.statSync } = {},
) {
  const name = path.basename(folderNameOrPath);
  const pre = PRE_DEPLOY_NAME_RE.exec(name);
  if (pre) {
    const ymd = pre[2];
    const hms = pre[3];
    const y = Number(ymd.slice(0, 4));
    const mo = Number(ymd.slice(4, 6)) - 1;
    const d = Number(ymd.slice(6, 8));
    const h = Number(hms.slice(0, 2));
    const mi = Number(hms.slice(2, 4));
    const s = Number(hms.slice(4, 6));
    return new Date(y, mo, d, h, mi, s).getTime();
  }
  const iso = ISO_FOLDER_RE.exec(name);
  if (iso) {
    const [, ys, mos, ds, hs, mis, ss] = iso;
    return new Date(
      Number(ys),
      Number(mos) - 1,
      Number(ds),
      Number(hs),
      Number(mis),
      Number(ss),
    ).getTime();
  }
  const full = path.isAbsolute(folderNameOrPath)
    ? folderNameOrPath
    : backupsRoot
      ? path.join(backupsRoot, name)
      : folderNameOrPath;
  try {
    return statSync(full).mtimeMs;
  } catch {
    return 0;
  }
}

/**
 * Resolve folder name for a new backup.
 * - `folderName`: exact directory name
 * - `stamp`: full legacy/new name, or compact `YYYYMMDD-HHMMSS` (prefixed with pre-deploy-<ver>-)
 */
export function resolveDeployBackupFolderName({
  version,
  stamp,
  folderName,
  now = new Date(),
} = {}) {
  if (folderName) return folderName;
  if (stamp) {
    const s = String(stamp);
    if (
      s.startsWith('pre-deploy-') ||
      s.startsWith('z-rollback-') ||
      ISO_FOLDER_RE.test(s)
    ) {
      return s;
    }
    if (/^\d{8}-\d{6}$/.test(s)) {
      return `pre-deploy-${version || '0.0.0'}-${s}`;
    }
    return s;
  }
  return formatDeployBackupName(version || '0.0.0', now);
}

const BACKUP_NAMES = ['app.asar', 'app.asar.unpacked', '.deploy-main.sha256'];

/** Extra trees that must roll back with asar (UI + Electron profile partition). */
export function deployExtraBackupEntries(
  resourcesDir,
  localAppData = process.env.LOCALAPPDATA ?? '',
) {
  return [
    {
      name: 'vendor-dist',
      src: path.join(resourcesDir, 'vendor', 'dist'),
    },
    {
      name: 'profiles-Partitions',
      src: path.join(traderJournalAppDir(localAppData), 'profiles', 'Partitions'),
    },
  ];
}

/**
 * Copy current install artifacts into
 * backupsRoot/pre-deploy-<version>-<YYYYMMDD-HHMMSS>.
 * Does NOT delete any existing backups (prune is a separate command).
 * @returns {string} backup directory path
 */
export function createDeployBackup(
  resourcesDir,
  backupsRoot,
  {
    stamp,
    folderName,
    version = readDesktopAppVersion(),
    localAppData = process.env.LOCALAPPDATA ?? '',
    now = new Date(),
  } = {},
) {
  const name = resolveDeployBackupFolderName({ version, stamp, folderName, now });
  const dest = path.join(backupsRoot, name);
  fs.mkdirSync(dest, { recursive: true });

  const copied = [];
  for (const artifact of BACKUP_NAMES) {
    const src = path.join(resourcesDir, artifact);
    if (!fs.existsSync(src)) continue;
    const target = path.join(dest, artifact);
    fs.cpSync(src, target, { recursive: true });
    copied.push(artifact);
  }

  for (const extra of deployExtraBackupEntries(resourcesDir, localAppData)) {
    if (!fs.existsSync(extra.src)) continue;
    const target = path.join(dest, extra.name);
    try {
      fs.cpSync(extra.src, target, { recursive: true });
      copied.push(extra.name);
    } catch (err) {
      console.warn(
        `[deploy] skip backup ${extra.name}:`,
        err instanceof Error ? err.message : err,
      );
    }
  }

  fs.writeFileSync(
    path.join(dest, 'MANIFEST.json'),
    `${JSON.stringify(
      {
        createdAt: new Date().toISOString(),
        version,
        folderName: name,
        copied,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );

  return dest;
}

/**
 * List backup directories sorted oldest → newest by creation time
 * (name stamp when parseable, else mtime). Never alphabetical-only.
 */
export function listDeployBackupDirs(backupsRoot) {
  if (!fs.existsSync(backupsRoot)) return [];
  const names = fs
    .readdirSync(backupsRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);
  names.sort((a, b) => {
    const ta = parseDeployBackupTimeMs(a, { backupsRoot });
    const tb = parseDeployBackupTimeMs(b, { backupsRoot });
    if (ta !== tb) return ta - tb;
    return a.localeCompare(b);
  });
  return names.map((name) => path.join(backupsRoot, name));
}

/**
 * `pre-deploy-*` backups only, newest → oldest.
 */
export function listPreDeployBackupDirs(backupsRoot) {
  return listDeployBackupDirs(backupsRoot).filter((dir) =>
    path.basename(dir).startsWith('pre-deploy-'),
  );
}

/**
 * After a successful deploy: keep the newest `keep` `pre-deploy-*` folders;
 * delete older pre-deploy backups. Other folders in deploy-backups are untouched.
 */
export function rotatePreDeployBackups(
  backupsRoot,
  { keep = 3, rmSync = fs.rmSync, log = (msg) => console.log(msg) } = {},
) {
  const keepN = Number(keep);
  if (!Number.isFinite(keepN) || keepN < 0 || !Number.isInteger(keepN)) {
    throw new Error(`rotatePreDeployBackups: keep must be a non-negative integer (got ${keep})`);
  }
  const dirs = listPreDeployBackupDirs(backupsRoot);
  const newestFirst = [...dirs].reverse();
  const kept = newestFirst.slice(0, keepN);
  const toDelete = newestFirst.slice(keepN);
  for (const dir of toDelete) {
    rmSync(dir, { recursive: true, force: true });
  }
  const keptNames = kept.map((d) => path.basename(d));
  log(
    `[desktop:deploy] deploy-backups rotation: removed ${toDelete.length} old pre-deploy backup(s); kept ${keptNames.length}: ${keptNames.join(', ') || '(none)'}`,
  );
  return { deleted: toDelete, kept };
}

/**
 * Plan which backups to delete for `--keep N`.
 * Never proposes deleting the newest backup or any backup of `currentVersion`.
 * Does not mutate the filesystem.
 */
export function planPruneDeployBackups(
  backupsRoot,
  { keep, currentVersion = readDesktopAppVersion() } = {},
) {
  const keepN = Number(keep);
  if (!Number.isFinite(keepN) || keepN < 0 || !Number.isInteger(keepN)) {
    throw new Error(`prune: --keep must be a non-negative integer (got ${keep})`);
  }
  const dirs = listDeployBackupDirs(backupsRoot);
  if (dirs.length === 0) {
    return {
      keep: keepN,
      currentVersion,
      all: [],
      protected: [],
      toDelete: [],
      remaining: [],
    };
  }
  const newest = dirs[dirs.length - 1];
  const protectedSet = new Set();
  protectedSet.add(newest);
  for (const dir of dirs) {
    const ver = parseDeployBackupVersion(dir);
    if (ver && currentVersion && ver === currentVersion) {
      protectedSet.add(dir);
    }
  }
  const protectedDirs = dirs.filter((d) => protectedSet.has(d));
  // Oldest non-protected first — delete these until total <= keep (or only protected left).
  const deletableOldestFirst = dirs.filter((d) => !protectedSet.has(d));
  const toDelete = [];
  let remainingCount = dirs.length;
  for (const dir of deletableOldestFirst) {
    if (remainingCount <= keepN) break;
    toDelete.push(dir);
    remainingCount -= 1;
  }
  const deleteSet = new Set(toDelete);
  const remaining = dirs.filter((d) => !deleteSet.has(d));
  return {
    keep: keepN,
    currentVersion,
    all: dirs,
    protected: protectedDirs,
    toDelete,
    remaining,
  };
}

/**
 * Apply a prune plan. Pass `confirm: true` to delete; otherwise no-op (dry-run).
 * @returns {{ deleted: string[], dryRun: boolean, plan: ReturnType<typeof planPruneDeployBackups> }}
 */
export function pruneDeployBackups(
  backupsRoot,
  { keep, currentVersion, confirm = false, rmSync = fs.rmSync } = {},
) {
  const plan = planPruneDeployBackups(backupsRoot, { keep, currentVersion });
  if (!confirm) {
    return { deleted: [], dryRun: true, plan };
  }
  const deleted = [];
  for (const dir of plan.toDelete) {
    rmSync(dir, { recursive: true, force: true });
    deleted.push(dir);
  }
  return { deleted, dryRun: false, plan };
}

export function latestDeployBackup(backupsRoot) {
  const dirs = listDeployBackupDirs(backupsRoot);
  return dirs.length ? dirs[dirs.length - 1] : null;
}

/** Human label for rollback logs: version from name/MANIFEST, or "unknown". */
export function describeDeployBackup(backupDir) {
  const base = path.basename(backupDir || '');
  let version = parseDeployBackupVersion(base);
  if (!version && backupDir && fs.existsSync(path.join(backupDir, 'MANIFEST.json'))) {
    try {
      const man = JSON.parse(fs.readFileSync(path.join(backupDir, 'MANIFEST.json'), 'utf8'));
      if (man && typeof man.version === 'string' && man.version.trim()) {
        version = man.version.trim();
      }
    } catch {
      /* ignore */
    }
  }
  const timeMs = parseDeployBackupTimeMs(backupDir);
  return {
    path: backupDir,
    folderName: base,
    version: version || null,
    timeMs,
    label: version ? `version ${version}` : 'version unknown',
  };
}

export function restoreDeployBackup(
  backupDir,
  resourcesDir,
  { localAppData = process.env.LOCALAPPDATA ?? '' } = {},
) {
  if (!backupDir || !fs.existsSync(backupDir)) {
    throw new Error(`rollback: backup missing: ${backupDir}`);
  }
  fs.mkdirSync(resourcesDir, { recursive: true });
  for (const name of BACKUP_NAMES) {
    const src = path.join(backupDir, name);
    const dest = path.join(resourcesDir, name);
    if (!fs.existsSync(src)) {
      if (fs.existsSync(dest)) {
        fs.rmSync(dest, { recursive: true, force: true });
      }
      continue;
    }
    if (fs.existsSync(dest)) {
      fs.rmSync(dest, { recursive: true, force: true });
    }
    fs.cpSync(src, dest, { recursive: true });
  }

  for (const extra of deployExtraBackupEntries(resourcesDir, localAppData)) {
    const src = path.join(backupDir, extra.name);
    if (!fs.existsSync(src)) continue;
    const dest = extra.src;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (fs.existsSync(dest)) {
      fs.rmSync(dest, { recursive: true, force: true });
    }
    fs.cpSync(src, dest, { recursive: true });
  }
}

/**
 * Replace asar artifacts; on any error invoke restoreFn and rethrow.
 */
export function replaceWithRollback({
  resourcesDir,
  backupDir,
  apply,
  restore = restoreDeployBackup,
}) {
  try {
    apply();
  } catch (err) {
    try {
      restore(backupDir, resourcesDir);
    } catch (restoreErr) {
      const msg = err instanceof Error ? err.message : String(err);
      const rmsg = restoreErr instanceof Error ? restoreErr.message : String(restoreErr);
      throw new Error(`Deploy failed (${msg}); rollback also failed (${rmsg})`);
    }
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Deploy failed: ${msg}. Restored previous install from ${backupDir}`,
    );
  }
}

export async function waitForHealth({
  url = healthUrl(),
  timeoutMs = 20_000,
  pollMs = 500,
  fetchImpl = globalThis.fetch,
  sleep = sleepMs,
  now = () => Date.now(),
}) {
  if (!fetchImpl) return false;
  const deadline = now() + timeoutMs;
  while (now() < deadline) {
    try {
      const res = await fetchImpl(url, { method: 'GET', headers: { Accept: 'application/json' } });
      if (res.ok) return true;
    } catch {
      /* retry */
    }
    sleep(pollMs);
  }
  return false;
}

export function startInstalledApp(
  exePath,
  { spawnImpl = spawn, platform = process.platform, mode = 'explorer' } = {},
) {
  if (!fs.existsSync(exePath)) {
    throw new Error(`cannot start — missing ${exePath}`);
  }
  let child;
  if (platform === 'win32' && mode === 'explorer') {
    try {
      child = spawnImpl('explorer.exe', [exePath], {
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      });
    } catch (err) {
      console.error(
        `[desktop:deploy] explorer launch failed, falling back to direct spawn: ${err instanceof Error ? err.message : String(err)}`,
      );
      child = spawnImpl(exePath, [], {
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      });
    }
  } else {
    child = spawnImpl(exePath, [], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
  }
  child.unref?.();
  return child;
}

export function planDryRun({
  exePath,
  resourcesDir,
  backupsRoot,
  tokenFile,
  listProcesses = listWindowsProcesses,
}) {
  const pids = findInstalledJournalPids(exePath, listProcesses);
  const token = readApiToken(tokenFile);
  const artifacts = BACKUP_NAMES.map((name) => {
    const p = path.join(resourcesDir, name);
    return {
      name,
      path: p,
      exists: fs.existsSync(p),
      sha256: name === 'app.asar' && fs.existsSync(p) ? hashFile(p) : null,
    };
  });
  return {
    dryRun: true,
    softStop: {
      exePath,
      pids,
      shutdownUrl: shutdownUrl(),
      tokenPresent: Boolean(token),
      tokenFile,
    },
    backup: {
      wouldCopyInto: path.join(
        backupsRoot,
        formatDeployBackupName(readDesktopAppVersion()),
      ),
      artifacts: artifacts.filter((a) => a.exists).map((a) => a.name),
      prune: false,
      note: 'deploy never deletes backups; use desktop:backups:prune',
    },
    replace: {
      resourcesDir,
      targets: artifacts.filter((a) => a.exists || a.name === 'app.asar').map((a) => a.path),
    },
    health: {
      url: healthUrl(),
      timeoutMs: 20_000,
    },
  };
}
