import { apiGet, apiMutate } from '@/apiClient';
import { APP_VERSION_LABEL } from '@/appMeta';
import {
  parseAppDataBackup,
  summarizeBackup,
  type AppDataBackup,
} from '@/appDataBackup';
import { prepareSignedBackup } from '@/autoBackupStorage';
import {
  countBrowserStorageKeys,
  exportBrowserLocalStorageSnapshot,
  mergeNotepadIntoBrowserSnapshot,
} from '@/emergencyBrowserSnapshot';
import { getSessionUsername } from '@/profileSession';

export const EMERGENCY_BACKUP_LATEST = 'trader-journal-emergency-latest.tjbak';

const MAX_EMERGENCY_PAYLOAD_BYTES = 140 * 1024 * 1024;

export type EmergencyBackupListItem = {
  filename: string;
  exportedAt: string;
  size: number;
  kind?: 'zip' | 'encrypted' | 'json';
};

export type EmergencyBackupPreview =
  | {
      kind: 'zip' | 'encrypted';
      trades: number;
      holdings: number;
      spotPurchases: number;
      whiteBirdEntries: number;
      notepadEntries: number;
      browserStorageKeys: number;
      exportedAt: string;
    }
  | {
      kind: 'encrypted-pending';
    }
  | {
      kind: 'json';
      backup: AppDataBackup;
    };

function mapEmergencySaveError(status: number, serverError?: string): string {
  if (serverError?.trim()) return serverError;
  if (status === 401) {
    return 'Сессия сервера устарела — закройте и запустите приложение заново (stop-journal.bat → start-journal.vbs)';
  }
  if (status === 413) {
    return 'Копия слишком большая для сохранения — удалите тяжёлые вложения в блокноте и повторите';
  }
  if (status === 0) {
    return 'Сервер не отвечает — перезапустите приложение (stop-journal.bat → start-journal.vbs)';
  }
  return 'Не удалось сохранить аварийную копию';
}

export async function fetchEmergencyBackupList(): Promise<EmergencyBackupListItem[]> {
  const res = await apiGet('/api/emergency-backup/list');
  if (!res.ok) return [];
  const data = (await res.json()) as { files?: EmergencyBackupListItem[] };
  return Array.isArray(data.files) ? data.files : [];
}

export async function fetchEmergencyBackupPreview(
  filename: string,
): Promise<EmergencyBackupPreview | { error: string }> {
  const res = await apiGet(
    `/api/emergency-backup/preview?filename=${encodeURIComponent(filename)}`,
  );
  if (!res.ok) {
    return { error: 'Не удалось загрузить описание копии' };
  }

  const data = (await res.json()) as {
    kind?: 'zip' | 'encrypted' | 'json';
    needsPassword?: boolean;
    manifest?: {
      exportedAt?: string;
      summary?: {
        trades?: number;
        holdings?: number;
        spotPurchases?: number;
        whiteBirdEntries?: number;
        notepadEntries?: number;
        browserStorageKeys?: number;
      };
    };
    appDataBackup?: string;
  };

  if (data.kind === 'encrypted' && data.needsPassword) {
    return { kind: 'encrypted-pending' };
  }

  if ((data.kind === 'zip' || data.kind === 'encrypted') && data.manifest) {
    const summary = data.manifest.summary ?? {};
    return {
      kind: data.kind === 'encrypted' ? 'encrypted' : 'zip',
      trades: summary.trades ?? 0,
      holdings: summary.holdings ?? 0,
      spotPurchases: summary.spotPurchases ?? 0,
      whiteBirdEntries: summary.whiteBirdEntries ?? 0,
      notepadEntries: summary.notepadEntries ?? 0,
      browserStorageKeys: summary.browserStorageKeys ?? 0,
      exportedAt: data.manifest.exportedAt ?? '',
    };
  }

  if (data.kind === 'json' && typeof data.appDataBackup === 'string') {
    const parsed = parseAppDataBackup(data.appDataBackup);
    if (parsed.error || !parsed.backup) {
      return { error: parsed.error ?? 'Не удалось прочитать backup-файл' };
    }
    return { kind: 'json', backup: parsed.backup };
  }

  return { error: 'Не удалось прочитать backup-файл' };
}

export async function saveEmergencyBackupToDisk(
  backup: AppDataBackup,
  password: string,
): Promise<{ ok: true; filename: string; path: string } | { ok: false; error: string }> {
  try {
    if (!password) {
      return { ok: false, error: 'Укажите пароль для шифрования копии' };
    }
    const signed = await prepareSignedBackup(backup);
    const summary = summarizeBackup(signed);
    const browserStorage = mergeNotepadIntoBrowserSnapshot(
      exportBrowserLocalStorageSnapshot(),
      JSON.stringify(signed.notepadEntries ?? []),
    );
    const username = getSessionUsername() ?? 'profile';
    const payload = JSON.stringify({
      username,
      password,
      appVersion: APP_VERSION_LABEL,
      backup: JSON.stringify(signed, null, 2),
      browserStorage,
      summary: {
        ...summary,
        browserStorageKeys: countBrowserStorageKeys(browserStorage),
      },
    });

    if (payload.length > MAX_EMERGENCY_PAYLOAD_BYTES) {
      return {
        ok: false,
        error:
          'Данные слишком большие для одной ZIP-копии — удалите тяжёлые вложения в блокноте и повторите',
      };
    }

    const ping = await apiGet('/api/emergency-backup/list');
    if (!ping.ok) {
      return { ok: false, error: mapEmergencySaveError(ping.status) };
    }

    const res = await apiMutate('/api/emergency-backup', payload);
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      return { ok: false, error: mapEmergencySaveError(res.status, data?.error) };
    }
    const data = (await res.json()) as { filename?: string; path?: string };
    if (!data.filename || !data.path) {
      return { ok: false, error: 'Сервер не вернул путь к файлу' };
    }
    return { ok: true, filename: data.filename, path: data.path };
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message.includes('Failed to fetch') || message.includes('NetworkError')) {
      return {
        ok: false,
        error: 'Сервер не отвечает — перезапустите приложение (stop-journal.bat → start-journal.vbs)',
      };
    }
    return { ok: false, error: message || 'Не удалось сохранить аварийную копию' };
  }
}

export async function restoreEmergencyBackupArchiveFromDisk(
  filename: string,
  password?: string,
): Promise<
  | { ok: true; browserStorage: Record<string, string>; notepadEntries?: unknown; appDataBackupJson?: string }
  | { ok: false; error: string }
> {
  try {
    const res = await apiMutate(
      '/api/emergency-backup/restore',
      JSON.stringify({ filename, password }),
    );
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      return { ok: false, error: data?.error ?? 'Не удалось восстановить архив' };
    }
    const data = (await res.json()) as {
      browserStorage?: Record<string, string>;
      notepadEntries?: unknown;
      appDataBackupJson?: string;
    };
    if (!data.browserStorage || typeof data.browserStorage !== 'object') {
      return { ok: false, error: 'Сервер не вернул snapshot браузера' };
    }
    return {
      ok: true,
      browserStorage: data.browserStorage,
      notepadEntries: data.notepadEntries,
      appDataBackupJson: data.appDataBackupJson,
    };
  } catch {
    return { ok: false, error: 'Не удалось восстановить архив' };
  }
}

/** Legacy JSON file restore helper. */
export async function loadEmergencyLegacyJsonBackup(
  filename: string,
): Promise<{ backup: AppDataBackup } | { error: string }> {
  const res = await apiGet(
    `/api/emergency-backup/file?filename=${encodeURIComponent(filename)}`,
  );
  if (!res.ok) return { error: 'Не удалось загрузить файл с диска' };
  const raw = await res.text();
  const parsed = parseAppDataBackup(raw);
  if (parsed.error || !parsed.backup) {
    return { error: parsed.error ?? 'Не удалось прочитать backup-файл' };
  }
  return { backup: parsed.backup };
}
