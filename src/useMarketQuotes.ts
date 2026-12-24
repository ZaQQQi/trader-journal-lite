import { useCallback, useEffect, useState } from 'react';
import type { CryptoMarketRow, StockMarketRow } from '@/marketTypes';
import { fetchCryptoMarkets } from '@/marketQuotes';
import { useVisibleInterval } from '@/useVisibleInterval';

const CRYPTO_POLL_MS = 60_000;
const STOCK_POLL_MS = 120_000;

export type MarketQuotesState = {
  stocks: StockMarketRow[];
  etf: StockMarketRow[];
  indices: StockMarketRow[];
};

export function useCryptoMarkets(enabled = true) {
  const [rows, setRows] = useState<CryptoMarketRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const refresh = useCallback(
    async (initial = false) => {
      if (!enabled) return;
      if (initial) setLoading(true);
      try {
        const next = await fetchCryptoMarkets(100);
        setRows(next);
        setUpdatedAt(new Date());
        setError(next.length ? null : 'Нет данных');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Не удалось загрузить крипторынок');
      } finally {
        if (initial) setLoading(false);
      }
    },
    [enabled],
  );

  useEffect(() => {
    if (!enabled) return;
    void refresh(true);
  }, [enabled, refresh]);

  useVisibleInterval(() => void refresh(false), CRYPTO_POLL_MS, enabled);

  return { rows, loading, error, updatedAt, refresh: () => refresh(true) };
}

export function useStockMarkets(enabled = true) {
  const [data, setData] = useState<MarketQuotesState>({ stocks: [], etf: [], indices: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const refresh = useCallback(
    async (force = false, initial = false) => {
      if (!enabled) return;
      if (initial) setLoading(true);
      try {
        const url = force ? '/api/markets/stocks?refresh=1' : '/api/markets/stocks';
        const res = await fetch(url);
        const payload = (await res.json()) as MarketQuotesState & { error?: string };
        const next = {
          stocks: payload.stocks ?? [],
          etf: payload.etf ?? [],
          indices: payload.indices ?? [],
        };
        const total = next.stocks.length + next.etf.length + next.indices.length;
        if (!res.ok && total === 0) {
          throw new Error(payload.error ?? `HTTP ${res.status}`);
        }
        setData(next);
        setUpdatedAt(new Date());
        setError(total ? null : (payload.error ?? 'Нет данных'));
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Не удалось загрузить рынок акций');
      } finally {
        if (initial) setLoading(false);
      }
    },
    [enabled],
  );

  useEffect(() => {
    if (!enabled) return;
    void refresh(false, true);
  }, [enabled, refresh]);

  useVisibleInterval(() => void refresh(false, false), STOCK_POLL_MS, enabled);

  return { ...data, loading, error, updatedAt, refresh: () => refresh(true, false) };
}
