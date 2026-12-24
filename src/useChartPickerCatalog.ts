import { useEffect, useMemo, useState } from 'react';
import {
  loadCryptoChartCatalog,
  mergeChartCatalog,
  type ChartPickerEntry,
} from '@/chartPickerCatalog';

export function useChartPickerCatalog(openPositionAssets: string[], enabled = true) {
  const [cryptoEntries, setCryptoEntries] = useState<ChartPickerEntry[]>([]);
  const [loading, setLoading] = useState(enabled);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    void loadCryptoChartCatalog(250).then((entries) => {
      if (!cancelled) {
        setCryptoEntries(entries);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  const catalog = useMemo(
    () => mergeChartCatalog(openPositionAssets, cryptoEntries),
    [openPositionAssets, cryptoEntries],
  );

  return { catalog, loading };
}
