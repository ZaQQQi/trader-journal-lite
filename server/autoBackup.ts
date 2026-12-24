import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from './atomicFile.ts';
import { getAutoBackupDir } from './backupPathsConfig.ts';
import { copyProfileVaultToAutoBackupDir } from './profileVaultDisk.ts';
import { writePortableSecretKeyFile } from './secretAtRest.ts';

const MAX_AUTO_BACKUPS = 30;
const BACKUP_PREFIX = 'trader-journal-';

export { getAutoBackupDir };

function sanitizeUsername(username: string): string {
  const trimmed = username.trim();
  if (!trimmed) return 'profile';
  return trimmed.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 32);
}

function pruneOldBackups(dir: string): void {
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.startsWith(BACKUP_PREFIX) && name.endsWith('.json'))
    .map((name) => {
      const filePath = path.join(dir, name);
      return { name, mtime: fs.statSync(filePath).mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime);

  for (const file of files.slice(MAX_AUTO_BACKUPS)) {
    try {
      fs.unlinkSync(path.join(dir, file.name));
    } catch {
      /* ignore */
    }
  }
}

export function saveAutoBackupFile(
  username: string,
  jsonBody: string,
): { filename: string; path: string } {
  const dir = getAutoBackupDir();
  fs.mkdirSync(dir, { recursive: true });

  const safeUser = sanitizeUsername(username);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `${BACKUP_PREFIX}${safeUser}-${stamp}.json`;
  const filePath = path.join(dir, filename);

  writeFileAtomic(filePath, jsonBody);
  try {
    writePortableSecretKeyFile(dir);
  } catch {
    /* ignore */
  }
  try {
    copyProfileVaultToAutoBackupDir(dir);
  } catch {
    /* ignore */
  }
  pruneOldBackups(dir);

  return { filename, path: filePath };
}

/** Plaintext JSON export from Data modal → configured auto-backup folder. */
export function saveExportBackupFile(jsonBody: string): { filename: string; path: string } {
  const dir = getAutoBackupDir();
  fs.mkdirSync(dir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `${BACKUP_PREFIX}backup-${stamp}.json`;
  const filePath = path.join(dir, filename);

  writeFileAtomic(filePath, jsonBody);
  try {
    writePortableSecretKeyFile(dir);
  } catch {
    /* ignore */
  }
  try {
    copyProfileVaultToAutoBackupDir(dir);
  } catch {
    /* ignore */
  }
  pruneOldBackups(dir);

  return { filename, path: filePath };
}

export function wipeAutoBackupFiles(): void {
  const dir = getAutoBackupDir();
  if (!fs.existsSync(dir)) return;

  for (const name of fs.readdirSync(dir)) {
    if (!name.startsWith(BACKUP_PREFIX) || !name.endsWith('.json')) continue;
    try {
      fs.unlinkSync(path.join(dir, name));
    } catch {
      /* ignore */
    }
  }
}

export type AutoBackupListItem = {
  filename: string;
  exportedAt: string;
  size: number;
};

function isSafeBackupFilename(filename: string): boolean {
  if (!filename.startsWith(BACKUP_PREFIX) || !filename.endsWith('.json')) return false;
  if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) return false;
  return true;
}

export function listAutoBackupFiles(): AutoBackupListItem[] {
  const dir = getAutoBackupDir();
  if (!fs.existsSync(dir)) return [];

  return fs
    .readdirSync(dir)
    .filter((name) => isSafeBackupFilename(name))
    .map((filename) => {
      const filePath = path.join(dir, filename);
      const stat = fs.statSync(filePath);
      return {
        filename,
        exportedAt: stat.mtime.toISOString(),
        size: stat.size,
      };
    })
    .sort((a, b) => b.exportedAt.localeCompare(a.exportedAt));
}

export function readAutoBackupFile(filename: string): string | null {
  if (!isSafeBackupFilename(filename)) return null;
  const filePath = path.join(getAutoBackupDir(), filename);
  if (!fs.existsSync(filePath)) return null;
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
}
