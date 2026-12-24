import { useEffect, useState } from 'react';
import { HardDriveDownload, Loader2 } from 'lucide-react';
import { usePreferences } from '@/PreferencesContext';
import { type AppDataBackup } from '@/appDataBackup';
import { fetchBackupPaths, formatBackupDirHint } from '@/backupPathsStorage';
import {
  saveEmergencyBackupToDisk,
} from '@/emergencyBackupStorage';

type Props = {
  disabled?: boolean;
  onPrepare?: () => void | Promise<void>;
  onBuildBackup: () => AppDataBackup;
};

export default function EmergencyBackupPanel({ disabled, onPrepare, onBuildBackup }: Props) {
  const { t } = usePreferences();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [emergencyDirHint, setEmergencyDirHint] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');

  useEffect(() => {
    void fetchBackupPaths().then((status) => {
      setEmergencyDirHint(formatBackupDirHint(status, 'emergency'));
    });
  }, []);

  async function handleSave() {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      if (!password) {
        setError(t('settings.emergencyBackupPasswordRequired'));
        return;
      }
      if (password !== passwordConfirm) {
        setError(t('settings.emergencyBackupPasswordMismatch'));
        return;
      }
      if (onPrepare) await onPrepare();
      const backup = onBuildBackup();
      const result = await saveEmergencyBackupToDisk(backup, password);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setMessage(t('settings.emergencyBackupSaved', { path: result.path }));
      setPassword('');
      setPasswordConfirm('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('settings.emergencyBackupFailed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-lg border border-rose-500/25 bg-rose-950/20 p-4">
      <div className="mb-1 flex items-center gap-2 text-rose-200">
        <HardDriveDownload size={15} />
        <h3 className="text-sm font-medium">{t('settings.emergencyBackupTitle')}</h3>
      </div>
      <p className="mb-1 text-xs leading-relaxed text-ink-500">{t('settings.emergencyBackupHint')}</p>
      <p className="mb-1 text-xs leading-relaxed text-amber-500/90">
        {t('settings.emergencyBackupSecretsWarning')}
      </p>
      <p className="mb-3 font-mono text-[11px] text-ink-500">{emergencyDirHint}</p>
      <div className="mb-3 grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-ink-400">
            {t('settings.emergencyBackupPassword')}
          </span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            disabled={disabled || busy}
            className="fluent-focus w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm text-ink-100"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-ink-400">
            {t('settings.emergencyBackupPasswordConfirm')}
          </span>
          <input
            type="password"
            value={passwordConfirm}
            onChange={(e) => setPasswordConfirm(e.target.value)}
            autoComplete="new-password"
            disabled={disabled || busy}
            className="fluent-focus w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm text-ink-100"
          />
        </label>
      </div>
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => void handleSave()}
        className="fluent-focus inline-flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm font-medium text-rose-200 transition hover:bg-rose-500/15 disabled:opacity-50"
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : <HardDriveDownload size={14} />}
        {busy ? t('settings.emergencyBackupSaving') : t('settings.emergencyBackupAction')}
      </button>
      {message && <p className="mt-3 text-xs text-emerald-400">{message}</p>}
      {error && <p className="mt-3 text-xs text-danger">{error}</p>}
    </section>
  );
}
