import { useEffect, useRef, useState, type RefObject } from 'react';
import { type AppView } from '@/AppSidebar';
import { APP_NAVIGATE_EVENT } from '@/appNavigation';
import { loadJournalCharts, notifyAppDataRestored } from '@/journalChartsStorage';
import { loadMultiCharts } from '@/multiChartsStorage';
import { hydratePreferencesFromDisk, loadPreferences } from '@/preferencesStorage';

export type UseAppStorageBootOptions = {
  onDataRestoredRef: RefObject<(() => void) | null>;
};

function initialView(): AppView {
  try {
    return loadPreferences().layout === 'gold-dashboard' ? 'dashboard' : 'journal';
  } catch {
    return 'journal';
  }
}

export function useAppStorageBoot(options: UseAppStorageBootOptions) {
  const { onDataRestoredRef } = options;
  const [storageReady, setStorageReady] = useState(false);
  const [view, setView] = useState<AppView>(initialView);
  const mainScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reload = () => onDataRestoredRef.current?.();
    window.addEventListener('app-data-restored', reload);
    return () => window.removeEventListener('app-data-restored', reload);
  }, [onDataRestoredRef]);

  useEffect(() => {
    const onNavigate = (event: Event) => {
      const detail = (event as CustomEvent<{ view: AppView }>).detail;
      if (detail?.view) setView(detail.view);
    };
    window.addEventListener(APP_NAVIGATE_EVENT, onNavigate);
    return () => window.removeEventListener(APP_NAVIGATE_EVENT, onNavigate);
  }, []);

  useEffect(() => {
    const preload = () => {
      void import('@/PortfolioView');
      void import('@/SpotTradingView');
    };
    const ric = window.requestIdleCallback;
    if (ric) {
      const id = ric(preload, { timeout: 3000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(preload, 1500);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.activeView = view;
    return () => {
      delete document.documentElement.dataset.activeView;
    };
  }, [view]);

  useEffect(() => {
    const sync = () => document.documentElement.classList.toggle('tab-hidden', document.hidden);
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([hydratePreferencesFromDisk(), loadJournalCharts()]).then(() => {
      if (cancelled) return;
      setStorageReady(true);
      loadMultiCharts();
      notifyAppDataRestored();
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const scrollEl = mainScrollRef.current;
    if (!scrollEl) return;

    let timer: number;
    const onScroll = () => {
      document.documentElement.classList.add('is-scrolling');
      window.clearTimeout(timer);
      timer = window.setTimeout(
        () => document.documentElement.classList.remove('is-scrolling'),
        200,
      );
    };

    scrollEl.addEventListener('scroll', onScroll, { passive: true });
    return () => scrollEl.removeEventListener('scroll', onScroll);
  }, [view]);

  return { storageReady, view, setView, mainScrollRef };
}
