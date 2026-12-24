import { useEffect, useMemo, useState } from 'react';
import {
  fetchCryptoPrices,
  flushCachedCryptoPrices,
  getCachedCryptoPricesUpdatedAt,
  loadCachedCryptoChanges24h,
  loadCachedCryptoPrices,
  priceMapsEqual,
  resolveAssetSymbol,
  saveCachedCryptoPrices,
} from '@/cryptoPrices';
import { type CryptoHolding, canonicalPortfolioAsset } from '@/portfolioTypes';
import { useVisibleInterval } from '@/useVisibleInterval';

const POLL_MS = 60_000;

function uniqueCanonicalSymbols(symbols: string[]): string[] {
  return [
    ...new Set(symbols.map((s) => resolveAssetSymbol(s).toUpperCase()).filter(Boolean)),
  ].sort();
}

export function useSymbolPrices(symbols: string[]) {
  const symbolsKey = useMemo(() => uniqueCanonicalSymbols(symbols).join(','), [symbols]);
  const symbolList = useMemo(() => (symbolsKey ? symbolsKey.split(',') : []), [symbolsKey]);

  const [prices, setPrices] = useState<Map<string, number>>(() => loadCachedCryptoPrices());
  const [changes24h, setChanges24h] = useState<Map<string, number>>(() =>
    loadCachedCryptoChanges24h(),
  );
  const [lastUpdated, setLastUpdated] = useState<Date | null>(() =>
    getCachedCryptoPricesUpdatedAt(),
  );
  const [loading, setLoading] = useState(() => loadCachedCryptoPrices().size === 0);

  useEffect(() => {
    if (!symbolsKey) return;

    let cancelled = false;
    const cached = loadCachedCryptoPrices();
    if (cached.size > 0) {
      setPrices((prev) => {
        const merged = new Map(cached);
        for (const [key, value] of prev) merged.set(key, value);
        return merged;
      });
      setChanges24h(loadCachedCryptoChanges24h());
      const cachedAt = getCachedCryptoPricesUpdatedAt();
      if (cachedAt) setLastUpdated(cachedAt);
      setLoading(false);
    }

    async function load(showSpinner: boolean) {
      if (showSpinner) setLoading(true);
      try {
        const next = await fetchCryptoPrices(symbolList);
        if (!cancelled && next.size > 0) {
          setPrices((prev) => {
            const merged = new Map(prev);
            for (const [key, value] of next) merged.set(key, value);
            if (priceMapsEqual(prev, merged)) return prev;
            saveCachedCryptoPrices(merged);
            return merged;
          });
          setLastUpdated(new Date());
          setChanges24h(loadCachedCryptoChanges24h());
        }
      } catch {
        /* keep previous prices */
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    const start = () => void load(cached.size === 0);
    const idleId =
      'requestIdleCallback' in window ? window.requestIdleCallback(start, { timeout: 1500 }) : null;
    const timeoutId = idleId == null ? window.setTimeout(start, 400) : null;

    return () => {
      cancelled = true;
      if (idleId != null) window.cancelIdleCallback(idleId);
      if (timeoutId != null) window.clearTimeout(timeoutId);
    };
  }, [symbolsKey, symbolList]);

  useEffect(() => {
    const onPageHide = () => flushCachedCryptoPrices();
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, []);

  useVisibleInterval(
    () => {
      if (!symbolsKey) return;
      void (async () => {
        try {
          const next = await fetchCryptoPrices(symbolList);
          if (next.size > 0) {
            setPrices((prev) => {
              const merged = new Map(prev);
              for (const [key, value] of next) merged.set(key, value);
              if (priceMapsEqual(prev, merged)) return prev;
              saveCachedCryptoPrices(merged);
              return merged;
            });
            setLastUpdated(new Date());
            setChanges24h(loadCachedCryptoChanges24h());
          }
        } catch {
          /* keep previous prices */
        }
      })();
    },
    POLL_MS,
    Boolean(symbolsKey),
  );

  return { prices, changes24h, lastUpdated, loading, hasPrices: symbolsKey.length > 0 };
}

export function useHoldingsPrices(holdings: CryptoHolding[]) {
  const symbolsKey = useMemo(
    () =>
      [...new Set(holdings.map((h) => canonicalPortfolioAsset(h.asset)))]
        .filter(Boolean)
        .sort()
        .join(','),
    [holdings],
  );
  const symbols = useMemo(() => (symbolsKey ? symbolsKey.split(',') : []), [symbolsKey]);
  return useSymbolPrices(symbols);
}
