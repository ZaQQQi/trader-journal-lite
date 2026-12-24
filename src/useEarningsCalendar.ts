import { useCallback, useEffect, useMemo, useState } from 'react';
import type { EarningsEvent } from '../server/earningsCalendar.ts';
import { useVisibleInterval } from '@/useVisibleInterval';

const REFRESH_MS = 30 * 60 * 1000;

export function useEarningsCalendar(symbols: string[], enabled = true) {
  const symbolKey = useMemo(
    () =>
      [...new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))]
        .sort()
        .join(','),
    [symbols],
  );
  const [events, setEvents] = useState<EarningsEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    async (initial = false) => {
      if (!enabled || !symbolKey) {
        setEvents([]);
        setError(null);
        return;
      }
      if (initial) setLoading(true);
      try {
        const res = await fetch(`/api/earnings-calendar?symbols=${encodeURIComponent(symbolKey)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { events?: EarningsEvent[]; error?: string };
        setEvents(data.events ?? []);
        setError(data.error ?? null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'earnings fetch failed');
        setEvents([]);
      } finally {
        if (initial) setLoading(false);
      }
    },
    [enabled, symbolKey],
  );

  useEffect(() => {
    void refresh(true);
  }, [refresh]);

  useVisibleInterval(() => void refresh(false), REFRESH_MS, enabled && !!symbolKey);

  return { events, loading, error, refresh: () => refresh(false) };
}
