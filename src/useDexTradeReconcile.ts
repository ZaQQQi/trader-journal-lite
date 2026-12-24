import { useEffect, useRef } from 'react';
import { getAssetPrice } from '@/cryptoPrices';
import {
  reconcileClosedDexTrades,
  tradesDexReconcileChanged,
  tradesDexSyncChanged,
} from '@/dexTradeReconcile';
import { applyAsterLiveMetaToOpenTrades } from '@/asterSync';
import type { JournalLiveSnapshot } from '@/useJournalLivePositions';
import type { Trade } from '@/types';

export function useDexTradeReconcile(
  trades: Trade[],
  onApply: (trades: Trade[]) => void,
  enabled: boolean,
  live: JournalLiveSnapshot,
  prices: Map<string, number>,
): { lastClosedCount: number } {
  const lastClosedCountRef = useRef(0);

  useEffect(() => {
    if (!enabled || live.loading) return;

    const hasHlReady = live.hasHl && !live.hlError;
    // Allow Aster closed-reconcile when we still have live rows even if a soft/API error banner is set.
    const hasAsterReady =
      live.hasAster && (live.asterPositions.length > 0 || !live.asterError);
    if (!hasHlReady && !hasAsterReady) return;

    const { trades: closedReconciled, closedCount } = reconcileClosedDexTrades(trades, {
      hlPositions: live.hlPositions,
      asterPositions: live.asterPositions,
      hasHl: hasHlReady,
      hasAster: hasAsterReady,
      getPrice: (asset) => getAssetPrice(prices, asset),
    });

    const reconciled = applyAsterLiveMetaToOpenTrades(
      closedReconciled,
      live.asterPositions,
    );

    const closedChanged = closedCount > 0 && tradesDexReconcileChanged(trades, reconciled);
    const metaChanged = tradesDexSyncChanged(trades, reconciled);
    if (!closedChanged && !metaChanged) return;

    if (closedCount > 0) lastClosedCountRef.current = closedCount;
    onApply(reconciled);
  }, [
    enabled,
    live.asterError,
    live.asterPositions,
    live.hasAster,
    live.hasHl,
    live.hlError,
    live.hlPositions,
    live.loading,
    onApply,
    prices,
    trades,
  ]);

  return { lastClosedCount: lastClosedCountRef.current };
}
