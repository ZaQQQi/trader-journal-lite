import { useCallback, useEffect, useState } from 'react';
import { fetchDerivativesAnalysis } from '@/derivativesAnalysis';
import type { AnalysisInterval, AnalysisSnapshot } from '@/analysisTypes';
import { useVisibleInterval } from '@/useVisibleInterval';

const POLL_MS = 60_000;

export function useDerivativesAnalysis(enabled = true, interval: AnalysisInterval = '1h') {
  const [snapshot, setSnapshot] = useState<AnalysisSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (initial = false) => {
    if (!enabled) return;
    if (initial) setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const next = await fetchDerivativesAnalysis(interval);
      setSnapshot(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить данные');
    } finally {
      if (initial) setLoading(false);
      else setRefreshing(false);
    }
  }, [enabled, interval]);

  useEffect(() => {
    if (!enabled) {
      setSnapshot(null);
      return;
    }
    void refresh(true);
  }, [enabled, refresh]);

  useVisibleInterval(() => void refresh(false), POLL_MS, enabled);

  const trends = snapshot?.trends ?? {};

  return {
    snapshot,
    trends,
    interval: snapshot?.interval ?? interval,
    loading,
    refreshing,
    error,
    refresh: () => refresh(true),
  };
}
