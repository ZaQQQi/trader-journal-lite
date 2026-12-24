import { attachBackupIntegrity } from '@/backupIntegrity';
import { apiGet, apiMutate, apiMutateKeepalive } from '@/apiClient';
import {
  buildAppDataBackup,
  parseAppDataBackup,
  type AppDataBackup,
} from '@/appDataBackup';
import { decryptText, encryptText } from '@/profileCrypto';
import { getSessionMasterKey, isProfileUnlocked } from '@/profileVault';
import { getSessionUsername } from '@/profileSession';

export const AUTO_BACKUP_FORMAT = 'trader-journal-auto-backup-v1';

export type EncryptedAutoBackupEnvelope = {
  format: typeof AUTO_BACKUP_FORMAT;
  exportedAt: string;
  iv: string;
  data: string;
};

let saveInFlight = false;

export type AutoBackupListItem = {
  filename: string;
  exportedAt: string;
  size: number;
};

export async function fetchAutoBackupList(): Promise<AutoBackupListItem[]> {
  const res = await apiGet('/api/auto-backup/list');
  if (!res.ok) return [];
  const data = (await res.json()) as { files?: AutoBackupListItem[] };
  return Array.isArray(data.files) ? data.files : [];
}

export async function fetchAutoBackupFile(filename: string): Promise<string | null> {
  const res = await apiGet(`/api/auto-backup/file?filename=${encodeURIComponent(filename)}`);
  if (!res.ok) return null;
  return res.text();
}

export async function decryptAutoBackupPayload(
  raw: string,
  masterKey: CryptoKey,
): Promise<AppDataBackup | null> {
  try {
    const envelope = JSON.parse(raw) as EncryptedAutoBackupEnvelope;
    if (envelope.format !== AUTO_BACKUP_FORMAT) return null;
    const plaintext = await decryptText(masterKey, envelope.iv, envelope.data);
    const parsed = parseAppDataBackup(plaintext);
    return parsed.backup ?? null;
  } catch {
    return null;
  }
}

export async function prepareSignedBackup(backup: AppDataBackup): Promise<AppDataBackup> {
  const masterKey = getSessionMasterKey();
  if (!masterKey) return backup;
  return attachBackupIntegrity(backup, masterKey);
}

export async function prepareEncryptedAutoBackupBody(
  backup: AppDataBackup,
): Promise<string | null> {
  const masterKey = getSessionMasterKey();
  if (!masterKey) return null;

  const signed = await attachBackupIntegrity(backup, masterKey);
  const encrypted = await encryptText(masterKey, JSON.stringify(signed));
  const envelope: EncryptedAutoBackupEnvelope = {
    format: AUTO_BACKUP_FORMAT,
    exportedAt: new Date().toISOString(),
    iv: encrypted.iv,
    data: encrypted.data,
  };
  return JSON.stringify(envelope, null, 2);
}

export async function saveAutoBackupToDisk(backup: AppDataBackup): Promise<void> {
  if (!isProfileUnlocked() || saveInFlight) return;
  saveInFlight = true;
  try {
    const body = await prepareEncryptedAutoBackupBody(backup);
    if (!body) return;

    const username = getSessionUsername();
    apiMutateKeepalive('/api/auto-backup', JSON.stringify({ username, backup: body }));
  } finally {
    saveInFlight = false;
  }
}

/** Plaintext export into the configured auto-backup folder (not browser Downloads). */
export async function saveExportBackupToDisk(
  backup: AppDataBackup,
): Promise<{ ok: true; path: string; filename: string } | { ok: false; error: string }> {
  try {
    const res = await apiMutate('/api/export-backup', JSON.stringify({ backup }));
    let data: { path?: string; filename?: string; error?: string } = {};
    try {
      data = (await res.json()) as { path?: string; filename?: string; error?: string };
    } catch {
      /* non-JSON error body */
    }
    if (!res.ok || !data.path || !data.filename) {
      return {
        ok: false,
        error: data.error ?? `Не удалось сохранить backup (HTTP ${res.status})`,
      };
    }
    return { ok: true, path: data.path, filename: data.filename };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Не удалось сохранить backup',
    };
  }
}

export function saveAutoBackupFromRefs(input: {
  trades: Parameters<typeof buildAppDataBackup>[0];
  holdings: Parameters<typeof buildAppDataBackup>[1];
  spotPurchases: Parameters<typeof buildAppDataBackup>[2];
  whiteBirdEntries?: Parameters<typeof buildAppDataBackup>[3];
  myWallets?: Parameters<typeof buildAppDataBackup>[4];
}): void {
  if (!isProfileUnlocked()) return;
  void saveAutoBackupToDisk(
    buildAppDataBackup(
      input.trades,
      input.holdings,
      input.spotPurchases,
      input.whiteBirdEntries ?? [],
      input.myWallets,
    ),
  );
}
