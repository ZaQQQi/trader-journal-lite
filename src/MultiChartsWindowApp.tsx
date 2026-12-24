import { useEffect, useMemo, useState } from 'react';
import { BookOpen } from 'lucide-react';
import TitleBar from '@/TitleBar';
import TickerTape from '@/TickerTape';
import MarketClocksBar from '@/MarketClocksBar';
import TodayEventsStrip from '@/TodayEventsStrip';
import { setupLauncherLifecycle, setupMultiChartsServerHeartbeat } from '@/launcherLifecycle';
import { usePreferences } from '@/PreferencesContext';
import { usePageVisible } from '@/usePageVisible';
import { isTradeOpen } from '@/types';
import { loadTradesLocal } from '@/storage';
import { loadMultiChartsLocal } from '@/multiChartsStorage';
import { notifyAppDataRestored, resetJournalChartsCache } from '@/journalChartsStorage';
import {
  openFullJournalFromCharts,
  registerMultiChartsDetachedWindow,
  touchMultiChartsDetachedWindow,
  unregisterMultiChartsDetachedWindow,
} from '@/multiChartsWindow';
import { hideAppSplash } from '@/splashScreen';
import MultiChartsView from '@/MultiChartsView';

export default function MultiChartsWindowApp() {
  const { t, preferences } = usePreferences();
  const [ready, setReady] = useState(false);

  const openAssets = useMemo(
    () => [
      ...new Set(
        loadTradesLocal()
          .filter(isTradeOpen)
          .map((tr) => tr.asset.trim())
          .filter(Boolean),
      ),
    ],
    [],
  );

  useEffect(() => {
    document.title = `${t('views.multiCharts')} — ${t('app.windowTitle')}`;
  }, [t]);

  useEffect(() => {
    hideAppSplash();
    setupLauncherLifecycle();
    setupMultiChartsServerHeartbeat();
  }, []);

  useEffect(() => {
    resetJournalChartsCache();
    loadMultiChartsLocal();
    notifyAppDataRestored();
    setReady(true);
  }, []);

  const pageVisible = usePageVisible();

  useEffect(() => {
    registerMultiChartsDetachedWindow();
    const onHide = () => unregisterMultiChartsDetachedWindow();
    window.addEventListener('pagehide', onHide);

    if (!pageVisible) {
      return () => {
        window.removeEventListener('pagehide', onHide);
        onHide();
      };
    }

    touchMultiChartsDetachedWindow();
    const heartbeat = window.setInterval(touchMultiChartsDetachedWindow, 2000);

    return () => {
      window.clearInterval(heartbeat);
      window.removeEventListener('pagehide', onHide);
      onHide();
    };
  }, [pageVisible]);

  return (
    <div className="multi-charts-window flex h-dvh max-h-dvh flex-col overflow-hidden bg-ink-950 text-ink-100">
      <div className="relative z-50 flex shrink-0 items-stretch bg-ink-900">
        <div className="min-w-0 flex-1 [&_.title-bar]:border-b-0">
          <TitleBar />
        </div>
        <div className="flex items-center border-l border-ink-800 px-3">
          <button
            type="button"
            onClick={() => void openFullJournalFromCharts()}
            className="fluent-focus inline-flex items-center gap-1.5 rounded-lg border border-accent/35 bg-accent/10 px-3 py-1.5 text-xs font-medium text-accent transition hover:bg-accent/15"
          >
            <BookOpen size={14} />
            {t('multiCharts.openFullJournal')}
          </button>
        </div>
      </div>
      <div className="multi-charts-clocks-host relative z-50 shrink-0">
        <MarketClocksBar />
        <TodayEventsStrip />
      </div>
      <div
        data-multi-charts-fs-root
        className="multi-charts-charts-host relative z-0 flex min-h-0 flex-1 flex-col overflow-hidden bg-ink-950"
      >
        {preferences.priceTickerEnabled ? <TickerTape enabled /> : null}
        <main className="flex min-h-0 flex-1 flex-col overflow-hidden px-2 pb-2 pt-1 sm:px-3">
          {ready ? (
            <MultiChartsView openAssets={openAssets} popupMode />
          ) : (
            <div className="py-16 text-center app-hint-sm">
              {t('views.loading', { label: t('views.multiCharts') })}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
