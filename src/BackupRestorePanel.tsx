import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Database, RefreshCw, Upload } from 'lucide-react';
import { usePreferences } from '@/PreferencesContext';
import {
  applyAppDataBackup,
  parseAppDataBackup,
  summarizeBackup,
  type AppDataBackup,
} from '@/appDataBackup';
import {
  AUTO_BACKUP_FORMAT,
  decryptAutoBackupPayload,
  fetchAutoBackupFile,
  fetchAutoBackupList,
  type AutoBackupListItem,
} from '@/autoBackupStorage';
import { fetchBackupPaths, formatBackupDirHint } from '@/backupPathsStorage';
import { verifyBackupIntegrity } from '@/backupIntegrity';
import { getSessionMasterKey, verifyProfilePassword } from '@/profileVault';
import { formatLocaleDateTime } from '@/i18n/localeFormat';

export type BackupRestorePayload = {
  trades: ReturnType<typeof applyAppDataBackup>['trades'];
  holdings: ReturnType<typeof applyAppDataBackup>['holdings'];
  spotPurchases: ReturnType<typeof applyAppDataBackup>['spotPurchases'];
  whiteBirdEntries: ReturnType<typeof applyAppDataBackup>['whiteBirdEntries'];
};

type Props = {
  profileId: string | null;
  onRestore: (data: BackupRestorePayload) => void;
  onDone?: () => void;
};

function formatBackupSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function BackupRestorePanel({ profileId, onRestore, onDone }: Props) {
  const { t, preferences } = usePreferences();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [autoBackups, setAutoBackups] = useState<AutoBackupListItem[]>([]);
  const [autoBackupDirHint, setAutoBackupDirHint] = useState('');
  const [autoLoading, setAutoLoading] = useState(false);
  const [selectedFilename, setSelectedFilename] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<AppDataBackup | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [restorePassword, setRestorePassword] = useState('');
  const [restoreBusy, setRestoreBusy] = useState(false);

  const refreshAutoBackups = useCallback(async () => {
    setAutoLoading(true);
    try {
      setAutoBackups(await fetchAutoBackupList());
    } finally {
      setAutoLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAutoBackups();
  }, [refreshAutoBackups]);

  useEffect(() => {
    void fetchBackupPaths().then((status) => {
      setAutoBackupDirHint(formatBackupDirHint(status, 'auto'));
    });
  }, []);

  function resetSelection() {
    setSelectedFilename(null);
    setImportPreview(null);
    setImportError(null);
    setRestorePassword('');
  }

  async function loadBackupPreview(backup: AppDataBackup) {
    setImportPreview(backup);
    setImportError(null);
    setRestorePassword('');
  }

  async function handleAutoBackupSelect(filename: string) {
    setSelectedFilename(filename);
    setImportError(null);
    setImportPreview(null);
    setRestorePassword('');

    const raw = await fetchAutoBackupFile(filename);
    if (!raw) {
      setImportError(t('settings.backupLoadFailed'));
      return;
    }

    const masterKey = getSessionMasterKey();
    if (raw.includes(`"format":"${AUTO_BACKUP_FORMAT}"`)) {
      if (!masterKey) {
        setImportError(t('settings.backupNeedUnlock'));
        return;
      }
      const backup = await decryptAutoBackupPayload(raw, masterKey);
      if (!backup) {
        setImportError(t('settings.backupDecryptFailed'));
        return;
      }
      await loadBackupPreview(backup);
      return;
    }

    const parsed = parseAppDataBackup(raw);
    if (parsed.backup) {
      await loadBackupPreview(parsed.backup);
      return;
    }

    setImportError(parsed.error ?? t('settings.backupFileInvalid'));
  }

  function handleFileSelect(file: File | null) {
    resetSelection();
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      void (async () => {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const masterKey = getSessionMasterKey();

        let backup: AppDataBackup | null = null;
        if (text.includes('"format":"trader-journal-auto-backup-v1"') && masterKey) {
          backup = await decryptAutoBackupPayload(text, masterKey);
        }
        if (!backup) {
          const parsed = parseAppDataBackup(text);
          if (parsed.error || !parsed.backup) {
            setImportError(parsed.error ?? t('settings.backupFileInvalid'));
            return;
          }
          backup = parsed.backup;
        }

        setSelectedFilename(file.name);
        await loadBackupPreview(backup);
      })();
    };
    reader.onerror = () => setImportError(t('settings.backupFileInvalid'));
    reader.readAsText(file, 'utf-8');
  }

  async function handleRestoreConfirm() {
    if (!importPreview || !profileId) return;
    if (!restorePassword.trim()) {
      setImportError(t('settings.backupPasswordRequired'));
      return;
    }

    setRestoreBusy(true);
    setImportError(null);
    try {
      const passwordOk = await verifyProfilePassword(profileId, restorePassword);
      if (!passwordOk) {
        setImportError(t('settings.backupWrongPassword'));
        return;
      }

      if (importPreview.integrity) {
        const masterKey = getSessionMasterKey();
        const integrityOk =
          masterKey != null && (await verifyBackupIntegrity(importPreview, masterKey));
        if (!integrityOk) {
          const proceed = window.confirm(t('settings.backupIntegrityMismatchConfirm'));
          if (!proceed) {
            setImportError(t('settings.backupIntegrityFailed'));
            return;
          }
        }
      } else {
        const proceed = window.confirm(t('settings.backupUnsignedConfirm'));
        if (!proceed) return;
      }

      const ok = window.confirm(t('settings.backupReplaceConfirm'));
      if (!ok) return;

      const restored = applyAppDataBackup(importPreview);
      onRestore(restored);
      resetSelection();
      onDone?.();
    } finally {
      setRestoreBusy(false);
    }
  }

  const previewSummary = importPreview ? summarizeBackup(importPreview) : null;

  return (
    <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
      <div className="mb-1 flex items-center gap-2 text-ink-300">
        <Database size={15} />
        <h3 className="text-sm font-medium">{t('settings.backupTitle')}</h3>
      </div>
      <p className="mb-3 text-xs text-ink-500">{t('settings.backupHint')}</p>
      <p className="mb-3 text-xs text-ink-600">
        {t('settings.backupAutoDir')}{' '}
        <span className="font-mono text-ink-400">{autoBackupDirHint}</span>
      </p>

      <div className="mb-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="fluent-focus inline-flex items-center gap-2 rounded-lg border border-ink-700 px-3 py-2 text-xs text-ink-200 transition hover:bg-ink-800"
        >
          <Upload size={14} />
          {t('settings.backupPickFile')}
        </button>
        <button
          type="button"
          onClick={() => void refreshAutoBackups()}
          disabled={autoLoading}
          className="fluent-focus inline-flex items-center gap-2 rounded-lg border border-ink-700 px-3 py-2 text-xs text-ink-300 transition hover:bg-ink-800 disabled:opacity-50"
        >
          <RefreshCw size={14} className={autoLoading ? 'animate-spin' : ''} />
          {t('settings.backupRefreshList')}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            handleFileSelect(e.target.files?.[0] ?? null);
            e.target.value = '';
          }}
        />
      </div>

      {autoBackups.length > 0 ? (
        <div className="mb-3 max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-ink-800 bg-ink-900/40 p-2">
          {autoBackups.map((item) => {
            const active = selectedFilename === item.filename;
            return (
              <button
                key={item.filename}
                type="button"
                onClick={() => void handleAutoBackupSelect(item.filename)}
                className={`fluent-focus flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs transition ${
                  active
                    ? 'border border-accent/30 bg-accent/10 text-ink-100'
                    : 'border border-transparent text-ink-300 hover:bg-ink-850'
                }`}
              >
                <span className="min-w-0 truncate font-mono">{item.filename}</span>
                <span className="shrink-0 tabular-nums text-ink-500">
                  {formatLocaleDateTime(new Date(item.exportedAt), preferences.locale)} ·{' '}
                  {formatBackupSize(item.size)}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="mb-3 text-xs text-ink-600">{t('settings.backupAutoEmpty')}</p>
      )}

      {importError ? <p className="mb-2 text-xs text-danger">{importError}</p> : null}

      {importPreview && previewSummary ? (
        <div className="rounded-lg border border-ink-700 bg-ink-900 p-3">
          <p className="text-sm font-medium text-ink-100">{t('settings.backupPreviewTitle')}</p>
          {selectedFilename ? (
            <p className="mt-0.5 truncate font-mono text-[11px] text-ink-500">{selectedFilename}</p>
          ) : null}
          <p className="mt-1 text-xs text-ink-500">
            {t('settings.backupPreviewDate', {
              time: formatLocaleDateTime(new Date(importPreview.exportedAt), preferences.locale),
            })}
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-ink-500">{t('settings.backupPreviewTrades')}</dt>
              <dd className="font-medium">{previewSummary.trades}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-500">{t('settings.backupPreviewHoldings')}</dt>
              <dd className="font-medium">{previewSummary.holdings}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-500">{t('settings.backupPreviewSpot')}</dt>
              <dd className="font-medium">{previewSummary.spotPurchases}</dd>
            </div>
          </dl>

          <div className="mt-3 flex gap-2 rounded-md border border-amber-500/20 bg-amber-500/5 p-2.5">
            <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-400" />
            <p className="text-[11px] leading-relaxed text-ink-400">{t('settings.backupWarning')}</p>
          </div>

          <label className="mt-3 block">
            <span className="mb-1.5 block text-xs font-medium text-ink-400">
              {t('settings.backupPassword')}
            </span>
            <input
              type="password"
              value={restorePassword}
              onChange={(e) => setRestorePassword(e.target.value)}
              autoComplete="current-password"
              className="w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent"
              placeholder={t('settings.backupPasswordPlaceholder')}
            />
          </label>
          <button
            type="button"
            disabled={restoreBusy || !restorePassword.trim()}
            onClick={() => void handleRestoreConfirm()}
            className="fluent-focus mt-3 rounded-lg border border-danger/40 px-4 py-2 text-sm font-medium text-danger transition hover:bg-danger/10 disabled:opacity-50"
          >
            {restoreBusy ? t('settings.backupRestoring') : t('settings.backupRestoreAction')}
          </button>
        </div>
      ) : null}
    </section>
  );
}
