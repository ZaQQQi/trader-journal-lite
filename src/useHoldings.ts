import { useState, useCallback, useRef, useEffect } from 'react';
import {
  type CryptoHolding,
  type CryptoHoldingInput,
  normalizeHolding,
  canonicalPortfolioAsset,
} from '@/portfolioTypes';
import { loadHoldings, loadHoldingsLocal, saveHoldings, flushHoldings } from '@/holdingsStorage';

export function useHoldings(storageReady: boolean) {
  const [holdings, setHoldings] = useState<CryptoHolding[]>(() => loadHoldingsLocal());
  const holdingsRef = useRef(holdings);
  const skipSaveRef = useRef(true);

  holdingsRef.current = holdings;

  useEffect(() => {
    if (!storageReady) return;
    loadHoldings().then((loaded) => {
      setHoldings(loaded);
    });
  }, [storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    if (skipSaveRef.current) {
      skipSaveRef.current = false;
      return;
    }
    void saveHoldings(holdings);
  }, [holdings, storageReady]);

  const handleSave = useCallback((data: CryptoHoldingInput, id?: string) => {
    const storageLabel = data.storageLabel.trim();
    const payload: CryptoHoldingInput = {
      ...data,
      asset: canonicalPortfolioAsset(data.asset),
      storageLabel,
      note: data.note?.trim() || undefined,
    };

    if (id) {
      setHoldings((hs) =>
        hs.map((h) => (h.id === id ? normalizeHolding({ ...h, ...payload }) : h)),
      );
    } else {
      setHoldings((hs) => [normalizeHolding({ ...payload, id: crypto.randomUUID() }), ...hs]);
    }
  }, []);

  const handleDelete = useCallback((id: string) => {
    setHoldings((hs) => hs.filter((h) => h.id !== id));
  }, []);

  const handleImport = useCallback((imported: CryptoHolding[]) => {
    setHoldings((hs) => [...imported.map(normalizeHolding), ...hs]);
  }, []);

  const flush = useCallback(() => {
    flushHoldings(holdingsRef.current);
  }, []);

  return {
    holdings,
    setHoldings,
    holdingsRef,
    handleSave,
    handleDelete,
    handleImport,
    flush,
  };
}
