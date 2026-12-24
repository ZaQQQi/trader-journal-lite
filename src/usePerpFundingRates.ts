import { useEffect, useState } from 'react';
import { fetchPerpFundingRatesCached } from '@/portfolioRisk/fetchPerpFundingRates';
import type { PerpFundingRatesMap } from '@/portfolioRisk/portfolioFundingUsdPerDay';

export function usePerpFundingRates(enabled: boolean): PerpFundingRatesMap {
  const [map, setMap] = useState<PerpFundingRatesMap>(() => new Map());

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const load = () => {
      void fetchPerpFundingRatesCached().then((next) => {
        if (!cancelled) setMap(next);
      });
    };
    load();
    const id = window.setInterval(load, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [enabled]);

  return map;
}