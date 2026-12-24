import { useMemo } from 'react';
import type { Trade } from '@/types';
import type { JournalLiveData } from '@/useJournalLivePositions';

const EMPTY_LIVE: JournalLiveData = {
  hlPositions: [],
  asterPositions: [],
  loading: false,
  hasHl: false,
  hasAster: false,
  hlError: null,
  asterError: null,
  hlBalances: [],
  asterBalances: [],
  lastUpdated: null,
  error: null,
  refresh: () => {},
  hasSource: false,
};

export function useLiteJournalData(trades: Trade[]) {
  const openChartAssets = useMemo(() => {
    const assets = new Set<string>();
    for (const t of trades) {
      if (t.asset?.trim()) assets.add(t.asset.trim().toUpperCase());
    }
    return [...assets];
  }, [trades]);

  return {
    openChartAssets,
    journalLive: EMPTY_LIVE,
    journalPrices: new Map<string, number>(),
    journalPricesUpdated: null as Date | null,
    journalHasOpenLive: false,
    handleHyperliquidSync: (_synced: Trade[]) => {},
    handleAsterSync: (_synced: Trade[]) => {},
    handleTradesReconcile: (_next: Trade[]) => {},
  };
}