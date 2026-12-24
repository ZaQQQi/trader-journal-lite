import { apiGet, apiMutate } from '@/apiClient';

export type BackupPathsStatus = {
  autoBackupDir: string;
  emergencyBackupDir: string;
  defaultAutoBackupDir: string;
  defaultEmergencyBackupDir: string;
};

export async function fetchBackupPaths(): Promise<BackupPathsStatus | null> {
  try {
    const res = await apiGet('/api/backup-paths');
    if (!res.ok) return null;
    return (await res.json()) as BackupPathsStatus;
  } catch {
    return null;
  }
}

export async function saveBackupPaths(input: {
  autoBackupDir?: string;
  emergencyBackupDir?: string;
}): Promise<{ ok: true; status: BackupPathsStatus } | { ok: false; error: string }> {
  try {
    const res = await apiMutate('/api/backup-paths', JSON.stringify(input));
    const data = (await res.json()) as BackupPathsStatus & { error?: string };
    if (!res.ok) {
      return { ok: false, error: data.error ?? 'Failed to save backup paths' };
    }
    return { ok: true, status: data };
  } catch {
    return { ok: false, error: 'Failed to save backup paths' };
  }
}

export function formatBackupDirHint(status: BackupPathsStatus | null, kind: 'auto' | 'emergency'): string {
  if (!status) {
    return kind === 'auto'
      ? '%LOCALAPPDATA%\\TraderJournal\\backups'
      : '%LOCALAPPDATA%\\TraderJournal\\emergency-backups';
  }
  return kind === 'auto' ? status.autoBackupDir : status.emergencyBackupDir;
}
