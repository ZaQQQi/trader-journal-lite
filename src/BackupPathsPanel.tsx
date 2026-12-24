import { useCallback, useEffect, useState } from 'react';
import { FolderOpen, RotateCcw, Save } from 'lucide-react';
import { usePreferences } from '@/PreferencesContext';
import {
  fetchBackupPaths,
  saveBackupPaths,
  type BackupPathsStatus,
} from '@/backupPathsStorage';

export default function BackupPathsPanel() {
  const { t } = usePreferences();
  const [status, setStatus] = useState<BackupPathsStatus | null>(null);
  const [autoDir, setAutoDir] = useState('');
  const [emergencyDir, setEmergencyDir] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const next = await fetchBackupPaths();
    setStatus(next);
    if (next) {
      setAutoDir(next.autoBackupDir);
      setEmergencyDir(next.emergencyBackupDir);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSave() {
    setSaving(true);
    setMessage(null);
    setError(null);
    const result = await saveBackupPaths({
      autoBackupDir: autoDir,
      emergencyBackupDir: emergencyDir,
    });
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setStatus(result.status);
    setAutoDir(result.status.autoBackupDir);
    setEmergencyDir(result.status.emergencyBackupDir);
    setMessage(t('settings.backupPathsSaved'));
  }

  function resetAutoDir() {
    if (!status) return;
    setAutoDir(status.defaultAutoBackupDir);
  }

  function resetEmergencyDir() {
    if (!status) return;
    setEmergencyDir(status.defaultEmergencyBackupDir);
  }

  return (
    <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
      <div className="mb-1 flex items-center gap-2 text-ink-300">
        <FolderOpen size={15} />
        <h3 className="text-sm font-medium">{t('settings.backupPathsTitle')}</h3>
      </div>
      <p className="mb-3 text-xs leading-relaxed text-ink-500">{t('settings.backupPathsHint')}</p>

      {loading ? (
        <p className="text-xs text-ink-500">{t('settings.backupPathsLoading')}</p>
      ) : (
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-ink-400">
              {t('settings.backupPathsAutoLabel')}
            </span>
            <input
              type="text"
              value={autoDir}
              onChange={(e) => setAutoDir(e.target.value)}
              placeholder={status?.defaultAutoBackupDir}
              className="fluent-focus w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 font-mono text-[11px] text-ink-200"
            />
            <button
              type="button"
              onClick={resetAutoDir}
              className="fluent-focus mt-1 inline-flex items-center gap-1 text-[11px] text-ink-500 transition hover:text-accent"
            >
              <RotateCcw size={11} />
              {t('settings.backupPathsResetDefault')}
            </button>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-ink-400">
              {t('settings.backupPathsEmergencyLabel')}
            </span>
            <input
              type="text"
              value={emergencyDir}
              onChange={(e) => setEmergencyDir(e.target.value)}
              placeholder={status?.defaultEmergencyBackupDir}
              className="fluent-focus w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 font-mono text-[11px] text-ink-200"
            />
            <button
              type="button"
              onClick={resetEmergencyDir}
              className="fluent-focus mt-1 inline-flex items-center gap-1 text-[11px] text-ink-500 transition hover:text-accent"
            >
              <RotateCcw size={11} />
              {t('settings.backupPathsResetDefault')}
            </button>
          </label>

          <button
            type="button"
            disabled={saving || !autoDir.trim() || !emergencyDir.trim()}
            onClick={() => void handleSave()}
            className="fluent-focus inline-flex items-center gap-2 rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-sm font-medium text-accent transition hover:bg-accent/15 disabled:opacity-50"
          >
            <Save size={14} />
            {saving ? t('settings.backupPathsSaving') : t('settings.backupPathsSave')}
          </button>
        </div>
      )}

      {message ? <p className="mt-2 text-xs text-success">{message}</p> : null}
      {error ? <p className="mt-2 text-xs text-danger">{error}</p> : null}
    </section>
  );
}
