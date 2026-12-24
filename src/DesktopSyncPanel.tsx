import { useCallback, useEffect, useState } from 'react';
import { Monitor, Power, RefreshCw } from 'lucide-react';
import { apiGet, apiMutate } from '@/apiClient';
import { usePreferences } from '@/PreferencesContext';

type SyncStatus = {
  available: boolean;
  reason?: string;
  lastSyncedAt?: string | null;
  restartAvailable?: boolean;
};

type SyncResult = {
  ok: boolean;
  error?: string;
  log?: string[];
  syncedAt?: string;
};

function formatSyncedAt(iso: string | null | undefined, locale: string): string | null {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-US');
  } catch {
    return iso;
  }
}

export default function DesktopSyncPanel() {
  const { t, preferences } = usePreferences();
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [showSteps, setShowSteps] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async (): Promise<SyncStatus | null> => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiGet('/api/desktop-sync/status');
      if (!res.ok) {
        setStatus(null);
        return null;
      }
      const next = (await res.json()) as SyncStatus;
      setStatus(next);
      return next;
    } catch {
      setStatus(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleSync = async () => {
    setRunning(true);
    setMessage(null);
    setShowSteps(false);
    setError(null);
    try {
      const res = await apiMutate('/api/desktop-sync');
      const data = (await res.json()) as SyncResult;
      if (!res.ok || !data.ok) {
        setError(data.error ?? t('settings.desktopSyncFailed'));
        return;
      }
      const fresh = await loadStatus();
      setMessage(
        fresh?.restartAvailable
          ? t('settings.desktopSyncDoneDev')
          : t('settings.desktopSyncDone'),
      );
      setShowSteps(!fresh?.restartAvailable);
    } catch {
      setError(t('settings.desktopSyncFailed'));
    } finally {
      setRunning(false);
    }
  };

  const handleRestart = async () => {
    setRestarting(true);
    setMessage(null);
    setError(null);
    try {
      const res = await apiMutate('/api/desktop-sync/restart-dev');
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? t('settings.desktopSyncRestartFailed'));
        setRestarting(false);
        return;
      }
      setMessage(t('settings.desktopSyncRestarting'));
    } catch {
      setError(t('settings.desktopSyncRestartFailed'));
      setRestarting(false);
    }
  };

  if (loading) {
    return (
      <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
        <div className="mb-1 flex items-center gap-2 text-ink-300">
          <Monitor size={15} />
          <h3 className="text-sm font-medium">{t('settings.desktopSyncTitle')}</h3>
        </div>
        <p className="text-xs text-ink-500">{t('settings.desktopSyncLoading')}</p>
      </section>
    );
  }

  const unavailable = status != null && !status.available;
  const statusFailed = status == null;

  const lastSyncLabel = formatSyncedAt(status?.lastSyncedAt, preferences.locale);
  const restartAvailable = status?.restartAvailable === true;

  return (
    <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
      <div className="mb-1 flex items-center gap-2 text-ink-300">
        <Monitor size={15} />
        <h3 className="text-sm font-medium">{t('settings.desktopSyncTitle')}</h3>
      </div>
      <p className="mb-3 text-xs text-ink-500">{t('settings.desktopSyncHint')}</p>
      {unavailable ? (
        <p className="mb-3 text-xs text-ink-500">
          {status.reason ?? t('settings.desktopSyncUnavailable')}
        </p>
      ) : null}
      {statusFailed ? (
        <div className="mb-3">
          <p className="text-xs text-danger">{t('settings.desktopSyncStatusFailed')}</p>
          <button
            type="button"
            onClick={() => void loadStatus()}
            className="fluent-focus mt-2 text-xs font-medium text-accent transition hover:text-accent-strong"
          >
            {t('settings.desktopSyncRetry')}
          </button>
        </div>
      ) : null}
      {lastSyncLabel && !unavailable && !statusFailed ? (
        <p className="mb-3 text-xs text-ink-600">
          {t('settings.desktopSyncLast', { when: lastSyncLabel })}
        </p>
      ) : null}
      {!unavailable && !statusFailed ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleSync()}
            disabled={running || restarting}
            className="fluent-focus inline-flex items-center gap-2 rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-sm font-medium text-accent transition hover:bg-accent/15 disabled:opacity-50"
          >
            <RefreshCw size={14} className={running ? 'animate-spin' : undefined} />
            {running ? t('settings.desktopSyncRunning') : t('settings.desktopSyncButton')}
          </button>
          {restartAvailable ? (
            <button
              type="button"
              onClick={() => void handleRestart()}
              disabled={running || restarting}
              className="fluent-focus inline-flex items-center gap-2 rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm font-medium text-ink-200 transition hover:border-accent/30 hover:text-accent disabled:opacity-50"
            >
              <Power size={14} className={restarting ? 'animate-pulse' : undefined} />
              {restarting ? t('settings.desktopSyncRestarting') : t('settings.desktopSyncRestartButton')}
            </button>
          ) : null}
        </div>
      ) : null}
      {message ? <p className="mt-2 text-xs text-success">{message}</p> : null}
      {showSteps ? (
        <div className="mt-3 rounded-lg border border-ink-800 bg-ink-900/60 px-3 py-2">
          <p className="text-xs font-medium text-ink-300">{t('settings.desktopSyncStepsTitle')}</p>
          <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-[11px] leading-snug text-ink-500">
            <li>{t('settings.desktopSyncStep1')}</li>
            <li>{t('settings.desktopSyncStep2')}</li>
            <li>{t('settings.desktopSyncStep3')}</li>
            <li>{t('settings.desktopSyncStep4')}</li>
            <li>{t('settings.desktopSyncStep5')}</li>
          </ol>
        </div>
      ) : null}
      {error ? <p className="mt-2 text-xs text-danger">{error}</p> : null}
    </section>
  );
}
