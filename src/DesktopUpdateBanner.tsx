import { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { usePreferences } from '@/PreferencesContext';
import {
  checkDesktopUpdates,
  downloadDesktopUpdate,
  fetchDesktopUpdateState,
  installDesktopUpdate,
  type DesktopUpdateClientState,
} from '@/desktopUpdatesApi';
import { isElectronDesktop } from '@/windowControls';
import { useVisibleInterval } from '@/useVisibleInterval';

const POLL_MS = 15_000;

export default function DesktopUpdateBanner() {
  const { t } = usePreferences();
  const [state, setState] = useState<DesktopUpdateClientState | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (!isElectronDesktop()) return;
    const next = await fetchDesktopUpdateState();
    setState(next);
  }, []);

  useEffect(() => {
    if (!isElectronDesktop()) return;
    void refresh();
  }, [refresh]);

  useVisibleInterval(() => void refresh(), POLL_MS, isElectronDesktop());

  if (!isElectronDesktop() || !state?.updaterActive || !state.checkEnabled) return null;

  const version = state.availableVersion ?? '';
  if (state.status === 'available' && version && dismissedVersion === version) return null;

  const showAvailable = state.status === 'available';
  const showDownloading = state.status === 'downloading';
  const showDownloaded = state.status === 'downloaded';
  if (!showAvailable && !showDownloading && !showDownloaded) return null;

  async function onDownload() {
    setBusy(true);
    try {
      setState(await downloadDesktopUpdate());
    } finally {
      setBusy(false);
    }
  }

  async function onInstall() {
    setBusy(true);
    try {
      setState(await installDesktopUpdate());
    } finally {
      setBusy(false);
    }
  }

  async function onRecheck() {
    setBusy(true);
    try {
      setState(await checkDesktopUpdates());
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shrink-0 border-b border-accent/30 bg-accent/10 px-3 py-2 text-sm text-ink-100">
      <div className="flex flex-wrap items-center gap-2">
        {showAvailable ? (
          <>
            <span className="flex-1">
              {t('desktopUpdates.available', { version })}
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onDownload()}
              className="fluent-focus inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/20 px-2.5 py-1 text-xs font-medium text-accent disabled:opacity-50"
            >
              <Download size={14} />
              {t('desktopUpdates.download')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setDismissedVersion(version)}
              className="fluent-focus inline-flex items-center gap-1 rounded-md border border-ink-700 px-2.5 py-1 text-xs text-ink-300 disabled:opacity-50"
            >
              {t('desktopUpdates.later')}
            </button>
          </>
        ) : null}

        {showDownloading ? (
          <span className="flex-1">
            {t('desktopUpdates.downloading', {
              pct: Math.round(state.percent ?? 0),
            })}
          </span>
        ) : null}

        {showDownloaded ? (
          <>
            <span className="flex-1">
              {t('desktopUpdates.downloaded', { version: version || state.currentVersion })}
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onInstall()}
              className="fluent-focus inline-flex items-center gap-1 rounded-md border border-success/40 bg-success/15 px-2.5 py-1 text-xs font-medium text-success disabled:opacity-50"
            >
              <RefreshCw size={14} />
              {t('desktopUpdates.restartInstall')}
            </button>
          </>
        ) : null}

        <button
          type="button"
          title={t('desktopUpdates.recheck')}
          disabled={busy}
          onClick={() => void onRecheck()}
          className="fluent-focus rounded-md p-1 text-ink-500 hover:text-ink-200 disabled:opacity-50"
        >
          <RefreshCw size={14} />
        </button>
      </div>
    </div>
  );
}
