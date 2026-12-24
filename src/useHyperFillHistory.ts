import { useCallback, useEffect, useState } from 'react';
import { isValidHyperliquidWallet } from '@/hyperliquidApi';
import {
  fetchHyperliquidFillHistory,
  fetchHyperliquidFillHistoryMulti,
  type HlFillHistoryRow,
} from '@/hyperliquidFillHistory';

export function useHyperFillHistory(wallets: string[], enabled: boolean) {
  const [fills, setFills] = useState<HlFillHistoryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastLoaded, setLastLoaded] = useState<Date | null>(null);

  const walletsKey = wallets
    .map((w) => w.trim().toLowerCase())
    .filter(isValidHyperliquidWallet)
    .sort()
    .join(',');

  const refresh = useCallback(async () => {
    const list = walletsKey ? walletsKey.split(',') : [];
    if (list.length === 0) {
      setFills([]);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const next =
        list.length === 1
          ? await fetchHyperliquidFillHistory(list[0])
          : await fetchHyperliquidFillHistoryMulti(list);
      setFills(next);
      setLastLoaded(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить историю сделок');
    } finally {
      setLoading(false);
    }
  }, [walletsKey]);

  useEffect(() => {
    if (enabled && walletsKey) void refresh();
    else {
      setFills([]);
      setError(null);
    }
  }, [enabled, walletsKey, refresh]);

  return { fills, loading, error, lastLoaded, refresh };
}
