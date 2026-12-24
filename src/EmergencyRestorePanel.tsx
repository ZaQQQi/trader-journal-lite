import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, HardDriveUpload, RefreshCw } from 'lucide-react';
import { usePreferences } from '@/PreferencesContext';
import {
  restoreFromEmergencyArchive,
  restoreFromEmergencyBackup,
} from '@/emergencyBackupRestore';
import {
  EMERGENCY_BACKUP_LATEST,
  fetchEmergencyBackupList,
  fetchEmergencyBackupPreview,
  loadEmergencyLegacyJsonBackup,
  restoreEmergencyBackupArchiveFromDisk,
  type EmergencyBackupListItem,
} from '@/emergencyBackupStorage';
import { fetchBackupPaths, formatBackupDirHint } from '@/backupPathsStorage';
import { formatLocaleDateTime } from '@/i18n/localeFormat';

type Props = {
  username: string;
  password: string;
  onUsernameChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onUnlocked: () => void | Promise<void>;
  onProfileCreated: (payload: { recoveryCode: string; username: string }) => void;
};

function formatBackupSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function EmergencyRestorePanel({
  username,
  password,
  onUsernameChange,
  onPasswordChange,
  onUnlocked,
  onProfileCreated,
}: Props) {
  const { t, preferences } = usePreferences();
  const [files, setFiles] = useState<EmergencyBackupListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedFilename, setSelectedFilename] = useState<string | null>(null);
  const [previewSummary, setPreviewSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [emergencyDirHint, setEmergencyDirHint] = useState('');

  const refreshFiles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchEmergencyBackupList();
      setFiles(list);
      setSelectedFilename((current) => {
        if (current && list.some((item) => item.filename === current)) return current;
        if (list.length === 0) return null;
        return (
          list.find((item) => item.filename === EMERGENCY_BACKUP_LATEST)?.filename ??
          list.find((item) => item.filename === 'trader-journal-emergency-latest.zip')
            ?.filename ??
          list[0].filename
        );
      });
    } catch {
      setError(t('auth.emergencyRestoreLoadFailed'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void refreshFiles();
  }, [refreshFiles]);

  useEffect(() => {
    void fetchBackupPaths().then((status) => {
      setEmergencyDirHint(formatBackupDirHint(status, 'emergency'));
    });
  }, []);

  useEffect(() => {
    if (!selectedFilename) {
      setPreviewSummary(null);
      return;
    }

    let cancelled = false;
    void fetchEmergencyBackupPreview(selectedFilename).then((result) => {
      if (cancelled) return;
      if ('error' in result) {
        setPreviewSummary(null);
        setError(result.error);
        return;
      }

      if (result.kind === 'encrypted-pending') {
        setPreviewSummary(t('auth.emergencyRestoreEncryptedPreview'));
      } else if (result.kind === 'json') {
        setPreviewSummary(
          t('auth.backupPreview', {
            trades: result.backup.trades.length,
            holdings: result.backup.holdings.length,
            spotPurchases: result.backup.spotPurchases.length,
          }),
        );
      } else {
        setPreviewSummary(
          t('auth.emergencyRestoreZipPreview', {
            trades: result.trades,
            holdings: result.holdings,
            spotPurchases: result.spotPurchases,
            notepad: result.notepadEntries,
            keys: result.browserStorageKeys,
          }),
        );
      }
      setError(null);
    });

    return () => {
      cancelled = true;
    };
  }, [selectedFilename, t]);

  async function handleRestore() {
    if (!selectedFilename) {
      setError(t('auth.emergencyRestorePickFile'));
      return;
    }
    if (!username.trim()) {
      setError(t('auth.emergencyRestoreUsernameRequired'));
      return;
    }
    if (!password) {
      setError(t('auth.emergencyRestorePasswordRequired'));
      return;
    }

    const messages = {
      wrongPassword: t('auth.wrongPassword'),
      vaultResealFailed: t('auth.vaultResealFailed'),
      integrityFailed: t('auth.backupIntegrityFailed'),
      integrityMismatchConfirm: t('auth.backupIntegrityMismatchConfirm'),
      unsignedConfirm: t('auth.backupUnsignedConfirm'),
      profileCreateFailed: t('auth.emergencyRestoreCreateFailed'),
      passwordTooShort: t('auth.passwordTooShort'),
    };

    setBusy(true);
    setError(null);
    try {
      const selected = files.find((file) => file.filename === selectedFilename);
      const isArchive =
        selected?.kind === 'zip' ||
        selected?.kind === 'encrypted' ||
        selectedFilename.endsWith('.zip') ||
        selectedFilename.endsWith('.tjbak');

      if (isArchive) {
        const archived = await restoreEmergencyBackupArchiveFromDisk(
          selectedFilename,
          password,
        );
        if (!archived.ok) {
          setError(archived.error);
          return;
        }

        const result = await restoreFromEmergencyArchive({
          username,
          password,
          browserStorage: archived.browserStorage,
          notepadEntries: archived.notepadEntries,
          appDataBackupJson: archived.appDataBackupJson,
          messages,
        });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        if (result.mode === 'created') {
          onProfileCreated({ recoveryCode: result.recoveryCode, username: result.username });
          return;
        }
        await onUnlocked();
        return;
      }

      const loaded = await loadEmergencyLegacyJsonBackup(selectedFilename);
      if ('error' in loaded) {
        setError(loaded.error);
        return;
      }

      const result = await restoreFromEmergencyBackup({
        username,
        password,
        backup: loaded.backup,
        messages,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (result.mode === 'created') {
        onProfileCreated({ recoveryCode: result.recoveryCode, username: result.username });
        return;
      }
      await onUnlocked();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-3 rounded-lg border border-rose-500/25 bg-ink-950 p-3">
      <div className="flex items-start gap-2 text-xs text-rose-200/90">
        <AlertTriangle size={14} className="mt-0.5 shrink-0" />
        <div>
          <p>{t('auth.emergencyRestoreHint')}</p>
          <p className="mt-1 font-mono text-[11px] text-ink-500">{emergencyDirHint}</p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-ink-400">{t('auth.emergencyRestoreCopies')}</span>
        <button
          type="button"
          disabled={loading}
          onClick={() => void refreshFiles()}
          className="fluent-focus inline-flex items-center gap-1 text-xs text-ink-500 transition hover:text-accent"
        >
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
          {t('settings.backupRefreshList')}
        </button>
      </div>

      {files.length === 0 ? (
        <p className="text-xs text-ink-500">{t('auth.emergencyRestoreEmpty')}</p>
      ) : (
        <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-ink-800 bg-ink-900/60 p-1">
          {files.map((file) => {
            const active = selectedFilename === file.filename;
            const label =
              file.filename === EMERGENCY_BACKUP_LATEST
                ? t('auth.emergencyRestoreLatest')
                : file.filename;
            return (
              <button
                key={file.filename}
                type="button"
                onClick={() => setSelectedFilename(file.filename)}
                className={`fluent-focus w-full rounded px-2 py-1.5 text-left text-xs transition ${
                  active
                    ? 'bg-rose-500/15 text-rose-100'
                    : 'text-ink-400 hover:bg-ink-850 hover:text-ink-200'
                }`}
              >
                <div className="truncate font-medium">{label}</div>
                <div className="text-[11px] text-ink-500">
                  {formatLocaleDateTime(new Date(file.exportedAt), preferences.locale)} ·{' '}
                  {formatBackupSize(file.size)}
                  {file.kind === 'zip' ? ' · ZIP' : file.filename.endsWith('.json') ? ' · JSON' : ''}
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-ink-400">{t('auth.username')}</span>
          <input
            value={username}
            onChange={(e) => onUsernameChange(e.target.value)}
            autoComplete="username"
            className="w-full rounded-lg border border-ink-800 bg-ink-900 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent/50"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-ink-400">{t('auth.password')}</span>
          <input
            type="password"
            value={password}
            onChange={(e) => onPasswordChange(e.target.value)}
            autoComplete="current-password"
            className="w-full rounded-lg border border-ink-800 bg-ink-900 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent/50"
          />
        </label>
      </div>

      {previewSummary && <p className="text-xs text-ink-500">{previewSummary}</p>}
      {error && <p className="text-xs text-danger">{error}</p>}

      <button
        type="button"
        disabled={busy || !selectedFilename || files.length === 0}
        onClick={() => void handleRestore()}
        className="fluent-focus inline-flex w-full items-center justify-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 py-2 text-xs font-medium text-rose-200 transition hover:bg-rose-500/15 disabled:opacity-50"
      >
        <HardDriveUpload size={14} />
        {busy ? t('auth.emergencyRestoreBusy') : t('auth.emergencyRestoreAction')}
      </button>
    </div>
  );
}
