import { useCallback, useEffect, useState } from 'react';
import type { EconomicCalendarEvent } from '../server/economicCalendar.ts';
import { useVisibleInterval } from '@/useVisibleInterval';

const REFRESH_MS = 2 * 60 * 1000;

export type EconomicCalendarHookState = {
  events: EconomicCalendarEvent[];
  loading: boolean;
  error: string | null;
  stale: boolean;
  cachedAt: string | null;
  refresh: () => void;
};

export function useEconomicCalendar(enabled = true): EconomicCalendarHookState {
  const [events, setEvents] = useState<EconomicCalendarEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);

  const refresh = useCallback(
    async (force = false, initial = false) => {
      if (!enabled) {
        setEvents([]);
        setError(null);
        setStale(false);
        setCachedAt(null);
        return;
      }
      if (initial) setLoading(true);
      try {
        const params = force ? '?refresh=1' : '';
        const res = await fetch(`/api/economic-calendar${params}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          events?: EconomicCalendarEvent[];
          error?: string;
          stale?: boolean;
          cachedAt?: string;
        };
        const next = data.events ?? [];
        setEvents(next);
        setStale(Boolean(data.stale));
        setCachedAt(typeof data.cachedAt === 'string' ? data.cachedAt : null);
        setError(next.length === 0 ? (data.error ?? null) : null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'calendar fetch failed');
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

  useVisibleInterval(() => void refresh(false, false), REFRESH_MS, enabled);

  return { events, loading, error, stale, cachedAt, refresh: () => refresh(true, false) };
}
