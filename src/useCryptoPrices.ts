import { useCallback, useEffect, useMemo, useState } from 'react';
import { type Trade, tradeSupportsLivePrice } from '@/types';
import { fetchExchangePrices, parseExchangeName, type PriceRequest } from '@/exchangePrices';
import { priceMapsEqual } from '@/cryptoPrices';
import { useVisibleInterval } from '@/useVisibleInterval';

const POLL_MS = 30_000;
const EMPTY_PRICE_MAP = new Map<string, number>();

export function useCryptoPrices(trades: Trade[]) {
  const [prices, setPrices] = useState<Map<string, number>>(new Map());
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [loading, setLoading] = useState(false);

  const requests = useMemo(() => {
    const seen = new Set<string>();
    const list: PriceRequest[] = [];
    for (const t of trades) {
      if (!tradeSupportsLivePrice(t) || !t.asset.trim()) continue;
      const venue = t.venue || t.dex || '';
      const key = `${parseExchangeName(venue)}:${t.asset.toUpperCase().trim()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({ venue, asset: t.asset });
    }
    return list;
  }, [trades]);

  const requestsKey = requests
    .map((r) => `${parseExchangeName(r.venue)}:${r.asset.toUpperCase().trim()}`)
    .sort()
    .join(',');

  const load = useCallback(
    async (initial: boolean) => {
      if (!requestsKey) {
        setPrices((prev) => (prev.size === 0 ? prev : EMPTY_PRICE_MAP));
        return;
      }
      if (initial) setLoading(true);
      try {
        const next = await fetchExchangePrices(requests);
        setPrices((prev) => {
          if (priceMapsEqual(prev, next)) return prev;
          setLastUpdated(new Date());
          return next;
        });
      } catch {
        /* keep previous prices on error */
      } finally {
        if (initial) setLoading(false);
      }
    },
    [requestsKey, requests],
  );

  useEffect(() => {
    if (!requestsKey) {
      setPrices((prev) => (prev.size === 0 ? prev : EMPTY_PRICE_MAP));
      return;
    }

    const start = () => void load(true);
    const idleId =
      'requestIdleCallback' in window ? window.requestIdleCallback(start, { timeout: 1200 }) : null;
    const timeoutId = idleId == null ? window.setTimeout(start, 300) : null;

    return () => {
      if (idleId != null) window.cancelIdleCallback(idleId);
      if (timeoutId != null) window.clearTimeout(timeoutId);
    };
  }, [load, requestsKey]);

  useVisibleInterval(() => void load(false), POLL_MS, Boolean(requestsKey));

  const hasOpenLive = requests.length > 0;

  return { prices, lastUpdated, loading, hasOpenLive, hasOpenCrypto: hasOpenLive };
}
