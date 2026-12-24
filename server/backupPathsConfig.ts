import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from './atomicFile.ts';
import { getTraderJournalAppDir } from './appDataPaths.ts';

const CONFIG_FILE = 'backup-paths.json';

export type BackupPathsConfig = {
  autoBackupDir?: string;
  emergencyBackupDir?: string;
};

export type BackupPathsStatus = {
  autoBackupDir: string;
  emergencyBackupDir: string;
  defaultAutoBackupDir: string;
  defaultEmergencyBackupDir: string;
};

function configFilePath(): string {
  return path.join(getTraderJournalAppDir(), CONFIG_FILE);
}

export function getDefaultAutoBackupDir(): string {
  return path.join(getTraderJournalAppDir(), 'backups');
}

export function getDefaultEmergencyBackupDir(): string {
  // Under TJ_APP_DIR / %LOCALAPPDATA%\TraderJournal (no drive-letter literals).
  return path.join(getTraderJournalAppDir(), 'emergency-backups');
}

function readRawConfig(): BackupPathsConfig {
  const filePath = configFilePath();
  if (!fs.existsSync(filePath)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as BackupPathsConfig;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function normalizeBackupDirInput(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error('Path is required');
  }
  if (trimmed.includes('..')) {
    throw new Error('Invalid path');
  }
  const resolved = path.resolve(trimmed);
  if (!path.isAbsolute(resolved)) {
    throw new Error('Path must be absolute');
  }
  return resolved;
}

export function assertWritableBackupDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
  const probe = path.join(dir, `.write-test-${process.pid}`);
  fs.writeFileSync(probe, 'ok', 'utf8');
  fs.unlinkSync(probe);
}

export function getAutoBackupDir(): string {
  const configured = readRawConfig().autoBackupDir?.trim();
  if (!configured) return getDefaultAutoBackupDir();
  try {
    return normalizeBackupDirInput(configured);
  } catch {
    return getDefaultAutoBackupDir();
  }
}

export function getEmergencyBackupDir(): string {
  const configured = readRawConfig().emergencyBackupDir?.trim();
  if (!configured) return getDefaultEmergencyBackupDir();
  try {
    return normalizeBackupDirInput(configured);
  } catch {
    return getDefaultEmergencyBackupDir();
  }
}

export function readBackupPathsStatus(): BackupPathsStatus {
  return {
    autoBackupDir: getAutoBackupDir(),
    emergencyBackupDir: getEmergencyBackupDir(),
    defaultAutoBackupDir: getDefaultAutoBackupDir(),
    defaultEmergencyBackupDir: getDefaultEmergencyBackupDir(),
  };
}

export function saveBackupPathsConfig(
  input: Partial<BackupPathsConfig>,
): { ok: true; status: BackupPathsStatus } | { ok: false; error: string } {
  const current = readRawConfig();
  const next: BackupPathsConfig = { ...current };

  if (input.autoBackupDir !== undefined) {
    const trimmed = input.autoBackupDir.trim();
    if (!trimmed) {
      delete next.autoBackupDir;
    } else {
      try {
        const dir = normalizeBackupDirInput(trimmed);
        assertWritableBackupDir(dir);
        next.autoBackupDir = dir;
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Invalid auto-backup path',
        };
      }
    }
  }

  if (input.emergencyBackupDir !== undefined) {
    const trimmed = input.emergencyBackupDir.trim();
    if (!trimmed) {
      delete next.emergencyBackupDir;
    } else {
      try {
        const dir = normalizeBackupDirInput(trimmed);
        assertWritableBackupDir(dir);
        next.emergencyBackupDir = dir;
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Invalid emergency-backup path',
        };
      }
    }
  }

  fs.mkdirSync(getTraderJournalAppDir(), { recursive: true });
  writeFileAtomic(configFilePath(), JSON.stringify(next, null, 2));
  return { ok: true, status: readBackupPathsStatus() };
}
