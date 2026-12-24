import { useCallback, useEffect, useState } from 'react';
import { fetchHyperliquidTickerQuotes, TOP_TICKER_ASSETS, type TickerQuote } from '@/tickerAssets';
import { useVisibleInterval } from '@/useVisibleInterval';

const POLL_MS = 30_000;

function quotesEqual(a: TickerQuote[], b: TickerQuote[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (
      left.asset !== right.asset ||
      left.price !== right.price ||
      left.changePct !== right.changePct
    ) {
      return false;
    }
  }
  return true;
}

export type { TickerQuote };

export function useTickerQuotes(enabled = true) {
  const [quotes, setQuotes] = useState<TickerQuote[]>([]);
  const [loading, setLoading] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const load = useCallback(
    async (initial: boolean) => {
      if (!enabled) return;
      if (initial) setLoading(true);
      try {
        const next = await fetchHyperliquidTickerQuotes(TOP_TICKER_ASSETS);
        setQuotes((prev) => (quotesEqual(prev, next) ? prev : next));
        setUpdatedAt(new Date());
      } catch {
        /* keep previous quotes */
      } finally {
        if (initial) setLoading(false);
      }
    },
    [enabled],
  );

  useEffect(() => {
    if (!enabled) return;

    const start = () => void load(true);
    const idleId =
      'requestIdleCallback' in window ? window.requestIdleCallback(start, { timeout: 1500 }) : null;
    const timeoutId = idleId == null ? window.setTimeout(start, 400) : null;

    return () => {
      if (idleId != null) window.cancelIdleCallback(idleId);
      if (timeoutId != null) window.clearTimeout(timeoutId);
    };
  }, [enabled, load]);

  useVisibleInterval(() => void load(false), POLL_MS, enabled);

  return { quotes, loading, updatedAt };
}
