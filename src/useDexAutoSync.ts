import { useCallback, useEffect, useRef } from 'react';
import { isAsterTrade } from '@/asterFills';
import { isValidAsterCredentials } from '@/asterApi';
import {
  ensureAsterCredentialsLoaded,
  loadAsterConnectedUserAddress,
  loadAsterCredentials,
  syncAsterTrades,
  syncAsterTradesPublic,
} from '@/asterSync';
import {
  reconcileClosedDexTrades,
  tradesDexReconcileChanged,
  tradesDexSyncChanged,
} from '@/dexTradeReconcile';
import { mergeHyperliquidSyncedTrades, syncHyperliquidTradesMulti } from '@/hyperliquidSync';
import { loadHyperliquidSyncWalletAddresses } from '@/hyperliquidSyncWallets';
import { useVisibleInterval } from '@/useVisibleInterval';
import type { Trade } from '@/types';

const AUTO_SYNC_MS = 60_000;
/** Фоновый автосинк не тянет всю историю fills — иначе UI зависает. */
const AUTO_SYNC_MAX_FILLS = 3_000;

type DexAutoSyncCallbacks = {
  onHyperliquidSync: (synced: Trade[]) => void;
  onAsterSync: (synced: Trade[]) => void;
  onReconcile: (trades: Trade[]) => void;
};

export function useDexAutoSync(
  trades: Trade[],
  enabled: boolean,
  callbacks: DexAutoSyncCallbacks,
): void {
  const tradesRef = useRef(trades);
  tradesRef.current = trades;

  const syncingRef = useRef(false);
  const lastSyncAtRef = useRef(0);
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  const sync = useCallback(async () => {
    if (!enabled || syncingRef.current) return;

    const now = Date.now();
    if (now - lastSyncAtRef.current < AUTO_SYNC_MS - 5_000) return;

    const hlWallets = loadHyperliquidSyncWalletAddresses();
    await ensureAsterCredentialsLoaded();
    const creds = loadAsterCredentials();
    const hasHl = hlWallets.length > 0;
    const hasAsterApi = isValidAsterCredentials(creds);
    const asterUser = loadAsterConnectedUserAddress();
    if (!hasHl && !asterUser) return;

    syncingRef.current = true;
    lastSyncAtRef.current = now;
    try {
      let snapshot = tradesRef.current;
      const { onHyperliquidSync, onAsterSync, onReconcile } = callbacksRef.current;

      if (hasHl) {
        const result = await syncHyperliquidTradesMulti(hlWallets, {
          maxFills: AUTO_SYNC_MAX_FILLS,
        });
        const failed = result.errors.length > 0 && result.trades.length === 0;
        if (!failed && result.trades.length > 0) {
          const merged = mergeHyperliquidSyncedTrades(snapshot, result.trades);
          if (tradesDexSyncChanged(snapshot, merged)) {
            onHyperliquidSync(result.trades);
            snapshot = merged;
          }
        }
      }

      // Aster auto-sync ONLY for Connected DEX Aster User — never Hyper wallets.
      const asterAddresses = asterUser ? [asterUser] : [];

      for (const asterAddr of asterAddresses) {
        const result = hasAsterApi && asterAddr === creds.user.trim().toLowerCase()
          ? await syncAsterTrades(creds)
          : await syncAsterTradesPublic(asterAddr);
        const failed =
          result.errors.length > 0 &&
          result.trades.length === 0 &&
          result.walletPositions.length === 0;
        if (failed) continue;

        if (result.trades.length > 0) {
          const merged = [...result.trades, ...snapshot.filter((t) => !isAsterTrade(t))];
          if (tradesDexSyncChanged(snapshot, merged)) {
            onAsterSync(result.trades);
            snapshot = merged;
          }
        } else if (result.walletPositions.length > 0) {
          const { trades: reconciled, closedCount } = reconcileClosedDexTrades(snapshot, {
            hlPositions: [],
            asterPositions: result.walletPositions,
            hasHl: false,
            hasAster: true,
          });
          if (closedCount > 0 && tradesDexReconcileChanged(snapshot, reconciled)) {
            onReconcile(reconciled);
            snapshot = reconciled;
          }
        }
      }
    } finally {
      syncingRef.current = false;
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    void sync();
  }, [enabled, sync]);

  useVisibleInterval(() => void sync(), AUTO_SYNC_MS, enabled, { showDebounceMs: 2_500 });
}
