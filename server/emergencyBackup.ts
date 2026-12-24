import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { unzipSync } from 'fflate';
import { writeFileAtomic } from './atomicFile.ts';
import { getProjectDataDir } from './appDataPaths.ts';
import {
  EMERGENCY_ENC_EXT,
  encryptZipArchive,
  resolveArchiveZipBytes,
} from './backupCrypto.ts';
import { getAutoBackupDir, getEmergencyBackupDir } from './backupPathsConfig.ts';
import { rotateApiToken } from './localApiSecurity.ts';
import {
  addProfileVaultToZip,
  restoreProfileVaultFromStaging,
} from './profileVaultDisk.ts';
import {
  SECRET_KEY_FILENAME,
  SECRET_KEY_PORTABLE_FILENAME,
  installSecretAesKeyFromBackup,
  writePortableSecretKeyFile,
} from './secretAtRest.ts';

/** Never pack/restore the live API token (rotated after restore anyway). */
const SKIP_API_TOKEN_FILES = new Set(['.api-token']);
/** HyperScan desktop credentials (DPAPI) — never pack in backups. */
export const SKIP_BACKUP_FILENAMES = new Set(['hyperscan-credentials.enc']);

/** Dotfiles that must be included in emergency/auto backups (encryption key material). */
const BACKUP_DOTFILE_ALLOWLIST = new Set([
  SECRET_KEY_FILENAME,
  SECRET_KEY_PORTABLE_FILENAME,
]);

export const EMERGENCY_ZIP_FORMAT = 'trader-journal-emergency-zip-v1';
/** Encrypted latest pointer (P1-7+). */
export const EMERGENCY_BACKUP_LATEST = `trader-journal-emergency-latest${EMERGENCY_ENC_EXT}`;
/** Pre-P1-7 plaintext ZIP latest (still listed for restore). */
export const EMERGENCY_BACKUP_LATEST_LEGACY_ZIP = 'trader-journal-emergency-latest.zip';

const MAX_EMERGENCY_BACKUPS = 10;
const BACKUP_PREFIX = 'trader-journal-emergency-';
const LEGACY_JSON_LATEST = 'trader-journal-emergency-latest.json';

const SKIP_DIR_NAMES = new Set([
  'ChromeProfile',
  'node_modules',
  '.git',
  'win-unpacked',
  'release',
]);
const SKIP_FILE_EXTS = new Set(['.zip', '.tjbak', '.exe', '.msi', '.asar', '.7z', '.rar']);
const MAX_ZIP_ENTRY_BYTES = 40 * 1024 * 1024;
/** Zip-bomb guards for restore extraction (mutable for tests). */
export const restoreLimits = {
  maxFiles: 5_000,
  maxTotalUncompressedBytes: 200 * 1024 * 1024,
};
export const MAX_RESTORE_ZIP_FILES = restoreLimits.maxFiles;
export const MAX_RESTORE_TOTAL_UNCOMPRESSED_BYTES = restoreLimits.maxTotalUncompressedBytes;

export function shouldSkipBackupEntry(name: string): boolean {
  if (BACKUP_DOTFILE_ALLOWLIST.has(name)) return false;
  return name.startsWith('.') || SKIP_DIR_NAMES.has(name);
}

function isEmergencyBackupName(name: string): boolean {
  return (
    name.startsWith(BACKUP_PREFIX) ||
    name === EMERGENCY_BACKUP_LATEST ||
    name === EMERGENCY_BACKUP_LATEST_LEGACY_ZIP ||
    name === LEGACY_JSON_LATEST
  );
}

function pathsEqual(a: string, b: string): boolean {
  return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
}

function isInsideDir(fullPath: string, dir: string): boolean {
  const root = path.resolve(dir).toLowerCase();
  const target = path.resolve(fullPath).toLowerCase();
  return target === root || target.startsWith(`${root}${path.sep}`);
}

export function shouldSkipBackupFile(fullPath: string, name: string, size: number, skipRoots: string[]): boolean {
  if (SKIP_BACKUP_FILENAMES.has(name)) return true;
  if (shouldSkipBackupEntry(name) || isEmergencyBackupName(name)) return true;
  if (SKIP_FILE_EXTS.has(path.extname(name).toLowerCase())) return true;
  if (size > MAX_ZIP_ENTRY_BYTES) return true;
  return skipRoots.some((root) => isInsideDir(fullPath, root));
}

export type EmergencyManifest = {
  format: typeof EMERGENCY_ZIP_FORMAT;
  exportedAt: string;
  username: string;
  appVersion?: string;
  /** sha256 hex of each zip entry path (posix). */
  fileChecksums?: Record<string, string>;
  summary?: {
    trades: number;
    holdings: number;
    spotPurchases: number;
    whiteBirdEntries: number;
    notepadEntries?: number;
    browserStorageKeys: number;
  };
};

export type EmergencyBackupListItem = {
  filename: string;
  exportedAt: string;
  size: number;
  kind: 'zip' | 'encrypted' | 'json';
};

function sanitizeUsername(username: string): string {
  const trimmed = username.trim();
  if (!trimmed) return 'profile';
  return trimmed.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 32);
}

function isSafeBackupFilename(filename: string): boolean {
  if (
    filename === EMERGENCY_BACKUP_LATEST ||
    filename === EMERGENCY_BACKUP_LATEST_LEGACY_ZIP ||
    filename === LEGACY_JSON_LATEST
  ) {
    return true;
  }
  if (!filename.startsWith(BACKUP_PREFIX)) return false;
  if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) return false;
  return (
    filename.endsWith('.zip') ||
    filename.endsWith(EMERGENCY_ENC_EXT) ||
    filename.endsWith('.json')
  );
}

function backupKind(filename: string): 'zip' | 'encrypted' | 'json' {
  if (filename.endsWith(EMERGENCY_ENC_EXT)) return 'encrypted';
  if (filename.endsWith('.zip')) return 'zip';
  return 'json';
}

function isArchiveBackupFilename(filename: string): boolean {
  return filename.endsWith('.zip') || filename.endsWith(EMERGENCY_ENC_EXT);
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function pruneOldBackups(dir: string): void {
  const files = fs
    .readdirSync(dir)
    .filter(
      (name) =>
        name.startsWith(BACKUP_PREFIX) &&
        (name.endsWith('.zip') ||
          name.endsWith(EMERGENCY_ENC_EXT) ||
          name.endsWith('.json')),
    )
    .map((name) => {
      const filePath = path.join(dir, name);
      return { name, mtime: fs.statSync(filePath).mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime);

  for (const file of files.slice(MAX_EMERGENCY_BACKUPS)) {
    try {
      fs.unlinkSync(path.join(dir, file.name));
    } catch {
      /* ignore */
    }
  }
}

function addDirectoryToZip(
  zip: AdmZip,
  sourceDir: string,
  zipRoot: string,
  skipRoots: string[],
  checksums: Record<string, string>,
): void {
  if (!fs.existsSync(sourceDir)) return;
  if (skipRoots.some((root) => pathsEqual(sourceDir, root))) return;

  for (const name of fs.readdirSync(sourceDir)) {
    if (shouldSkipBackupEntry(name) || isEmergencyBackupName(name)) continue;
    const fullPath = path.join(sourceDir, name);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(fullPath);
    } catch {
      continue;
    }

    if (stat.isDirectory()) {
      if (skipRoots.some((root) => pathsEqual(fullPath, root) || isInsideDir(fullPath, root))) {
        continue;
      }
      addDirectoryToZip(zip, fullPath, path.join(zipRoot, name), skipRoots, checksums);
      continue;
    }

    if (!stat.isFile()) continue;
    if (shouldSkipBackupFile(fullPath, name, stat.size, skipRoots)) continue;
    if (SKIP_API_TOKEN_FILES.has(name)) continue;
    const zipPath = path.join(zipRoot, name).replace(/\\/g, '/');
    // Pack sealed telegram-bots / aster credentials + .secret-key(.portable) as-is.
    const bytes = fs.readFileSync(fullPath);
    zip.addFile(zipPath, bytes);
    checksums[zipPath] = sha256Hex(bytes);
  }
}

/**
 * Resolve an entry name under destRoot; reject absolute paths, NUL, and `..` (zip-slip).
 */
export function resolveSafeZipEntryPath(destRoot: string, entryName: string): string {
  const normalized = entryName.replace(/\\/g, '/');
  if (!normalized || normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    throw new Error(`zip-slip: absolute path rejected (${entryName})`);
  }
  if (normalized.includes('\0')) {
    throw new Error('zip-slip: NUL in path');
  }
  const parts = normalized.split('/').filter((p) => p && p !== '.');
  if (parts.some((p) => p === '..')) {
    throw new Error(`zip-slip: .. rejected (${entryName})`);
  }
  const resolvedRoot = path.resolve(destRoot);
  const resolved = path.resolve(resolvedRoot, ...parts);
  const rootWithSep = resolvedRoot.endsWith(path.sep) ? resolvedRoot : `${resolvedRoot}${path.sep}`;
  if (resolved !== resolvedRoot && !resolved.toLowerCase().startsWith(rootWithSep.toLowerCase())) {
    throw new Error(`zip-slip: escaped dest (${entryName})`);
  }
  return resolved;
}

function copyDirectoryRecursive(src: string, dest: string): void {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    if (name.startsWith('pre-restore-')) continue;
    const from = path.join(src, name);
    const to = path.join(dest, name);
    const stat = fs.statSync(from);
    if (stat.isDirectory()) {
      copyDirectoryRecursive(from, to);
    } else if (stat.isFile()) {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      writeFileAtomic(to, fs.readFileSync(from));
    }
  }
}

function wipeDirectoryContents(dir: string, keepPrefix?: string): void {
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    if (keepPrefix && name.startsWith(keepPrefix)) continue;
    if (SKIP_API_TOKEN_FILES.has(name)) continue;
    try {
      fs.rmSync(path.join(dir, name), { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

/** Snapshot live data/ + auto-backups before restore. */
export function createPreRestoreSnapshot(): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const snapshotDir = path.join(getAutoBackupDir(), `pre-restore-${stamp}`);
  fs.mkdirSync(snapshotDir, { recursive: true });
  copyDirectoryRecursive(getProjectDataDir(), path.join(snapshotDir, 'data'));
  const autoDir = getAutoBackupDir();
  copyDirectoryRecursive(autoDir, path.join(snapshotDir, 'backups'));
  return snapshotDir;
}

export function restoreFromPreRestoreSnapshot(snapshotDir: string): void {
  if (!fs.existsSync(snapshotDir)) {
    throw new Error('pre-restore snapshot missing');
  }
  const dataSnap = path.join(snapshotDir, 'data');
  const backupsSnap = path.join(snapshotDir, 'backups');
  wipeDirectoryContents(getProjectDataDir());
  copyDirectoryRecursive(dataSnap, getProjectDataDir());
  wipeDirectoryContents(getAutoBackupDir(), 'pre-restore-');
  copyDirectoryRecursive(backupsSnap, getAutoBackupDir());
}

function validateJsonBuffer(buf: Buffer, label: string): void {
  try {
    JSON.parse(buf.toString('utf8'));
  } catch {
    throw new Error(`Invalid JSON in archive entry: ${label}`);
  }
}

type ExtractedZip = {
  manifest: EmergencyManifest;
  browserStorage: Record<string, string>;
  appDataBackupJson?: string;
  notepadEntries?: unknown;
  stagingRoot: string;
};

/**
 * Extract + validate plaintext ZIP bytes into a staging directory (does not touch live data).
 * Uses fflate for inflate so entry names (incl. zip-slip probes) are preserved faithfully.
 */
export function extractEmergencyZipToStaging(
  zipInput: string | Buffer | Uint8Array,
  stagingRoot: string,
): ExtractedZip {
  const zipBytes =
    typeof zipInput === 'string'
      ? new Uint8Array(fs.readFileSync(zipInput))
      : zipInput instanceof Uint8Array
        ? zipInput
        : new Uint8Array(zipInput);
  let unzipped: Record<string, Uint8Array>;
  try {
    unzipped = unzipSync(zipBytes);
  } catch (err) {
    throw new Error(`Invalid zip archive: ${err instanceof Error ? err.message : err}`);
  }

  const names = Object.keys(unzipped);
  if (names.length > restoreLimits.maxFiles) {
    throw new Error(`zip-bomb: too many entries (${names.length})`);
  }

  const manifestBytes = unzipped['manifest.json'];
  if (!manifestBytes || manifestBytes.length === 0) {
    throw new Error('Invalid emergency archive: missing manifest');
  }
  let manifest: EmergencyManifest;
  try {
    manifest = JSON.parse(Buffer.from(manifestBytes).toString('utf8')) as EmergencyManifest;
  } catch (err) {
    throw new Error(
      `Invalid emergency archive: manifest JSON (${err instanceof Error ? err.message : err})`,
    );
  }
  if (manifest.format !== EMERGENCY_ZIP_FORMAT) {
    throw new Error('Unsupported archive format');
  }
  const checksumsExpected = manifest.fileChecksums ?? null;

  fs.mkdirSync(stagingRoot, { recursive: true });
  let totalUncompressed = 0;

  for (const nameRaw of names) {
    const name = nameRaw.replace(/\\/g, '/');
    if (!name || name.endsWith('/')) continue;
    resolveSafeZipEntryPath(stagingRoot, name);

    const data = Buffer.from(unzipped[nameRaw]!);
    totalUncompressed += data.length;
    if (data.length > MAX_ZIP_ENTRY_BYTES) {
      throw new Error(`zip-bomb: entry too large (${name})`);
    }
    if (totalUncompressed > restoreLimits.maxTotalUncompressedBytes) {
      throw new Error('zip-bomb: total uncompressed size exceeded');
    }

    if (checksumsExpected && name !== 'manifest.json') {
      const expected = checksumsExpected[name];
      if (!expected) {
        throw new Error(`Unexpected archive entry without checksum: ${name}`);
      }
      if (sha256Hex(data) !== expected) {
        throw new Error(`Checksum mismatch for ${name}`);
      }
    }

    if (name.endsWith('.json')) {
      validateJsonBuffer(data, name);
    }

    const outPath = resolveSafeZipEntryPath(stagingRoot, name);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    writeFileAtomic(outPath, data);
  }

  const browserRaw = fs.readFileSync(path.join(stagingRoot, 'browser-localStorage.json'), 'utf8');
  const browserStorage = JSON.parse(browserRaw) as Record<string, string>;
  if (!browserStorage || typeof browserStorage !== 'object' || Array.isArray(browserStorage)) {
    throw new Error('Invalid browser storage snapshot');
  }

  let notepadEntries: unknown;
  let appDataBackupJson: string | undefined;
  const appDataPath = path.join(stagingRoot, 'app-data-backup.json');
  if (fs.existsSync(appDataPath)) {
    appDataBackupJson = fs.readFileSync(appDataPath, 'utf8');
    try {
      const appData = JSON.parse(appDataBackupJson) as { notepadEntries?: unknown };
      if (appData.notepadEntries !== undefined) notepadEntries = appData.notepadEntries;
    } catch {
      /* already validated as JSON above */
    }
  }

  return { manifest, browserStorage, appDataBackupJson, notepadEntries, stagingRoot };
}

function promoteStagingToLive(stagingRoot: string): void {
  const stagedData = path.join(stagingRoot, 'data');
  const stagedBackups = path.join(stagingRoot, 'local-app', 'backups');

  if (fs.existsSync(stagedData)) {
    for (const name of fs.readdirSync(stagedData)) {
      if (SKIP_API_TOKEN_FILES.has(name)) continue;
      // Key material installed separately (portable preferred).
      if (name === SECRET_KEY_FILENAME || name === SECRET_KEY_PORTABLE_FILENAME) continue;
      const from = path.join(stagedData, name);
      const to = path.join(getProjectDataDir(), name);
      const stat = fs.statSync(from);
      if (stat.isDirectory()) {
        fs.mkdirSync(to, { recursive: true });
        copyDirectoryRecursive(from, to);
      } else {
        writeFileAtomic(to, fs.readFileSync(from));
      }
    }

    const portablePath = path.join(stagedData, SECRET_KEY_PORTABLE_FILENAME);
    const wrappedPath = path.join(stagedData, SECRET_KEY_FILENAME);
    const portableHex = fs.existsSync(portablePath)
      ? fs.readFileSync(portablePath, 'utf8')
      : null;
    const wrappedContents = fs.existsSync(wrappedPath)
      ? fs.readFileSync(wrappedPath, 'utf8')
      : null;
    if (portableHex || wrappedContents) {
      try {
        installSecretAesKeyFromBackup({
          portableHex,
          secretKeyFileContents: wrappedContents,
        });
        writePortableSecretKeyFile(getProjectDataDir());
      } catch (err) {
        console.warn('[emergencyBackup] secret key restore:', err);
        // Sealed bots/aster may land as tokenNeedsReentry — rows are still restored.
      }
    }
  }

  if (fs.existsSync(stagedBackups)) {
    fs.mkdirSync(getAutoBackupDir(), { recursive: true });
    for (const name of fs.readdirSync(stagedBackups)) {
      if (name.startsWith('pre-restore-')) continue;
      const from = path.join(stagedBackups, name);
      const to = path.join(getAutoBackupDir(), name);
      if (fs.statSync(from).isFile()) {
        writeFileAtomic(to, fs.readFileSync(from));
      }
    }
    // Keep a portable key sidecar beside auto-backups for WEB/Desktop restore kits.
    try {
      writePortableSecretKeyFile(getAutoBackupDir());
    } catch {
      /* ignore */
    }
  }

  try {
    restoreProfileVaultFromStaging(stagingRoot);
  } catch (err) {
    console.warn('[emergencyBackup] profile vault restore:', err);
  }
}

export function saveEmergencyBackupZip(input: {
  username: string;
  password: string;
  appVersion?: string;
  browserStorage: Record<string, string>;
  appDataBackupJson: string;
  summary?: EmergencyManifest['summary'];
}): { filename: string; path: string; latestPath: string } {
  if (!input.password || input.password.length < 1) {
    throw new Error('Password required to create encrypted emergency backup');
  }

  const dir = getEmergencyBackupDir();
  fs.mkdirSync(dir, { recursive: true });

  const safeUser = sanitizeUsername(input.username);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `${BACKUP_PREFIX}${safeUser}-${stamp}${EMERGENCY_ENC_EXT}`;
  const filePath = path.join(dir, filename);
  const latestPath = path.join(dir, EMERGENCY_BACKUP_LATEST);

  const checksums: Record<string, string> = {};
  const zip = new AdmZip();

  const browserBuf = Buffer.from(JSON.stringify(input.browserStorage, null, 2), 'utf8');
  const appDataBuf = Buffer.from(input.appDataBackupJson, 'utf8');
  zip.addFile('browser-localStorage.json', browserBuf);
  checksums['browser-localStorage.json'] = sha256Hex(browserBuf);
  zip.addFile('app-data-backup.json', appDataBuf);
  checksums['app-data-backup.json'] = sha256Hex(appDataBuf);

  // Ensure portable hex key exists for WEB restore and cross-machine Desktop restore.
  // Secret key / Telegram sealed blobs live only inside the AES-GCM ciphertext below.
  try {
    writePortableSecretKeyFile(getProjectDataDir());
  } catch (err) {
    console.warn('[emergencyBackup] portable secret key export failed:', err);
  }
  addDirectoryToZip(zip, getProjectDataDir(), 'data', [dir], checksums);
  addProfileVaultToZip(zip, checksums, sha256Hex);
  const autoDir = getAutoBackupDir();
  if (!pathsEqual(autoDir, dir)) {
    try {
      writePortableSecretKeyFile(autoDir);
    } catch {
      /* ignore */
    }
    addDirectoryToZip(zip, autoDir, path.join('local-app', 'backups'), [dir], checksums);
  }

  const manifest: EmergencyManifest = {
    format: EMERGENCY_ZIP_FORMAT,
    exportedAt: new Date().toISOString(),
    username: input.username.trim() || safeUser,
    appVersion: input.appVersion,
    summary: input.summary,
    // Content entries only — manifest is the source of truth for checksums.
    fileChecksums: { ...checksums },
  };
  zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'));

  const plainZip = zip.toBuffer();
  const encrypted = encryptZipArchive(plainZip, input.password);
  writeFileAtomic(filePath, encrypted);
  try {
    fs.rmSync(latestPath, { force: true });
  } catch {
    /* ignore */
  }
  try {
    fs.copyFileSync(filePath, latestPath);
  } catch {
    writeFileAtomic(latestPath, encrypted);
  }
  // Drop stale plaintext latest pointer if present.
  try {
    fs.rmSync(path.join(dir, EMERGENCY_BACKUP_LATEST_LEGACY_ZIP), { force: true });
  } catch {
    /* ignore */
  }
  pruneOldBackups(dir);

  return { filename, path: filePath, latestPath };
}

/** Legacy JSON-only backup (still listed for restore). */
export function saveEmergencyBackupFile(
  username: string,
  jsonBody: string,
): { filename: string; path: string; latestPath: string } {
  const dir = getEmergencyBackupDir();
  fs.mkdirSync(dir, { recursive: true });

  const safeUser = sanitizeUsername(username);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `${BACKUP_PREFIX}${safeUser}-${stamp}.json`;
  const filePath = path.join(dir, filename);

  writeFileAtomic(filePath, jsonBody);
  pruneOldBackups(dir);

  return { filename, path: filePath, latestPath: filePath };
}

export function listEmergencyBackupFiles(): EmergencyBackupListItem[] {
  const dir = getEmergencyBackupDir();
  if (!fs.existsSync(dir)) return [];

  const items: EmergencyBackupListItem[] = [];

  for (const filename of fs.readdirSync(dir)) {
    if (!isSafeBackupFilename(filename)) continue;
    const filePath = path.join(dir, filename);
    try {
      const stat = fs.statSync(filePath);
      items.push({
        filename,
        exportedAt: stat.mtime.toISOString(),
        size: stat.size,
        kind: backupKind(filename),
      });
    } catch {
      /* ignore */
    }
  }

  return items.sort((a, b) => {
    if (
      a.filename === EMERGENCY_BACKUP_LATEST ||
      a.filename === EMERGENCY_BACKUP_LATEST_LEGACY_ZIP ||
      a.filename === LEGACY_JSON_LATEST
    ) {
      return -1;
    }
    if (
      b.filename === EMERGENCY_BACKUP_LATEST ||
      b.filename === EMERGENCY_BACKUP_LATEST_LEGACY_ZIP ||
      b.filename === LEGACY_JSON_LATEST
    ) {
      return 1;
    }
    return b.exportedAt.localeCompare(a.exportedAt);
  });
}

export function readEmergencyBackupFile(filename: string): string | null {
  if (!isSafeBackupFilename(filename)) return null;
  const filePath = path.join(getEmergencyBackupDir(), filename);
  if (!fs.existsSync(filePath)) return null;
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
}

export function readEmergencyBackupManifest(
  filename: string,
  password?: string,
): EmergencyManifest | null {
  if (!isSafeBackupFilename(filename) || !isArchiveBackupFilename(filename)) return null;
  const filePath = path.join(getEmergencyBackupDir(), filename);
  if (!fs.existsSync(filePath)) return null;

  try {
    const resolved = resolveArchiveZipBytes(fs.readFileSync(filePath), password);
    if (!resolved.ok) return null;
    const unzipped = unzipSync(new Uint8Array(resolved.zipBytes));
    const raw = unzipped['manifest.json'];
    if (!raw) return null;
    const parsed = JSON.parse(Buffer.from(raw).toString('utf8')) as EmergencyManifest;
    if (parsed.format !== EMERGENCY_ZIP_FORMAT) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function readEmergencyZipAppDataBackup(
  filename: string,
  password?: string,
): string | null {
  if (!isArchiveBackupFilename(filename)) return null;
  const filePath = path.join(getEmergencyBackupDir(), filename);
  if (!fs.existsSync(filePath)) return null;

  try {
    const resolved = resolveArchiveZipBytes(fs.readFileSync(filePath), password);
    if (!resolved.ok) return null;
    const unzipped = unzipSync(new Uint8Array(resolved.zipBytes));
    const raw = unzipped['app-data-backup.json'];
    if (!raw) return null;
    return Buffer.from(raw).toString('utf8');
  } catch {
    return null;
  }
}

/**
 * Atomic restore: decrypt (if needed) → extract to temp → validate → promote.
 * On failure restores pre-restore snapshot; live data is not left half-written.
 */
export function restoreEmergencyBackupArchive(
  filename: string,
  password?: string,
):
  | {
      ok: true;
      manifest: EmergencyManifest;
      browserStorage: Record<string, string>;
      notepadEntries?: unknown;
      appDataBackupJson?: string;
    }
  | { ok: false; error: string } {
  if (!isSafeBackupFilename(filename) || !isArchiveBackupFilename(filename)) {
    return { ok: false, error: 'Unsupported backup file' };
  }

  const filePath = path.join(getEmergencyBackupDir(), filename);
  if (!fs.existsSync(filePath)) {
    return { ok: false, error: 'Backup not found' };
  }

  const fileBytes = fs.readFileSync(filePath);
  const resolved = resolveArchiveZipBytes(fileBytes, password);
  if (!resolved.ok) {
    return { ok: false, error: resolved.error };
  }

  let snapshotDir: string | null = null;
  let stagingRoot: string | null = null;
  let promoted = false;

  try {
    stagingRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-restore-'));
    const extracted = extractEmergencyZipToStaging(resolved.zipBytes, stagingRoot);
    // Snapshot only after decrypt+validate so wrong password never touches live data.
    snapshotDir = createPreRestoreSnapshot();
    promoteStagingToLive(extracted.stagingRoot);
    promoted = true;
    rotateApiToken();
    return {
      ok: true,
      manifest: extracted.manifest,
      browserStorage: extracted.browserStorage,
      notepadEntries: extracted.notepadEntries,
      appDataBackupJson: extracted.appDataBackupJson,
    };
  } catch (err) {
    if (promoted && snapshotDir) {
      try {
        restoreFromPreRestoreSnapshot(snapshotDir);
      } catch (rollbackErr) {
        console.error('[emergencyBackup] rollback failed:', rollbackErr);
      }
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to restore emergency archive',
    };
  } finally {
    if (stagingRoot) {
      try {
        fs.rmSync(stagingRoot, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
  }
}
