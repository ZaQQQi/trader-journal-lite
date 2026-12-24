import { useEffect, useState } from 'react';
import { type AppView } from '@/AppSidebar';
import { useDeferredMount } from '@/useDeferredMount';
import { isMultiChartsPopupOpen, subscribeMultiChartsPopup } from '@/multiChartsWindow';

export function useAppShellChrome(view: AppView) {
  const showChromeExtras = useDeferredMount();
  const [detachedChartsOpen, setDetachedChartsOpen] = useState(() => isMultiChartsPopupOpen());
  const heavyViewActive = view === 'multiCharts';
  const showTopTickers = showChromeExtras && !heavyViewActive && !detachedChartsOpen;

  useEffect(() => {
    const sync = () => setDetachedChartsOpen(isMultiChartsPopupOpen());
    sync();
    return subscribeMultiChartsPopup(sync);
  }, []);

  return { detachedChartsOpen, heavyViewActive, showTopTickers };
}
