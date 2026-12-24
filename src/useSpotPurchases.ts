import { useState, useCallback, useRef, useEffect } from 'react';
import {
  type SpotPurchase,
  type SpotPurchaseInput,
  type SpotTransferInput,
  normalizeSpotPurchase,
  applySpotTransferToPurchases,
  spotAvailableAmount,
  spotGroupKey,
  spotInventoryGroupKey,
  spotSide,
  isSpotSale,
  formatSpotAmount,
} from '@/spotTypes';
import {
  loadSpotPurchases,
  loadSpotPurchasesLocal,
  saveSpotPurchases,
  flushSpotPurchases,
} from '@/spotStorage';
import { parseSpotCsv, mergeSpotPurchases } from '@/spotImport';
import { usePreferences } from '@/PreferencesContext';
import { LITE_MAX_SPOT_PURCHASES } from '@/lite/liteConfig';

export function useSpotPurchases(storageReady: boolean) {
  const { t } = usePreferences();
  const [spotPurchases, setSpotPurchases] = useState<SpotPurchase[]>(() =>
    loadSpotPurchasesLocal(),
  );
  const [importBusy, setImportBusy] = useState(false);
  const spotPurchasesRef = useRef(spotPurchases);
  const skipSaveRef = useRef(true);

  spotPurchasesRef.current = spotPurchases;

  useEffect(() => {
    if (!storageReady) return;
    loadSpotPurchases().then((loaded) => {
      setSpotPurchases(loaded);
    });
  }, [storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    if (skipSaveRef.current) {
      skipSaveRef.current = false;
      return;
    }
    void saveSpotPurchases(spotPurchases);
  }, [spotPurchases, storageReady]);

  const handleSave = useCallback(
    (data: SpotPurchaseInput, id?: string) => {
      let payload: SpotPurchaseInput = {
        ...data,
        asset: data.asset.trim().toUpperCase(),
        storageLabel: data.storageLabel.trim(),
        side: spotSide(data),
        note: data.note?.trim() || undefined,
        dexWalletAddress: data.dexWalletAddress?.trim().toLowerCase() || undefined,
        portfolioSynced: data.portfolioSynced === true ? true : undefined,
        purchaseTime:
          data.purchaseTime?.trim() && /^\d{2}:\d{2}(:\d{2})?$/.test(data.purchaseTime.trim())
            ? data.purchaseTime.trim()
            : undefined,
      };

      setSpotPurchases((items) => {
        if (isSpotSale(payload) || spotSide(payload) === 'transfer_out') {
          const inventoryKey = spotInventoryGroupKey(payload);
          const available = spotAvailableAmount(items, inventoryKey, id);
          if (payload.amount > available + 1e-10) {
            window.alert(t('spotScreen.sellTooMuch', { available: formatSpotAmount(available) }));
            return items;
          }
          if (available > 0 && payload.amount >= available - 1e-8) {
            payload = { ...payload, amount: available };
          }
        }

        if (id) {
          return items.map((p) =>
            p.id === id
              ? normalizeSpotPurchase({
                  ...p,
                  ...payload,
                  createdAt: p.createdAt,
                })
              : p,
          );
        }

        if (items.length >= LITE_MAX_SPOT_PURCHASES) {
          window.alert(t('lite.limits.spot', { max: LITE_MAX_SPOT_PURCHASES }));
          return items;
        }

        return [
          normalizeSpotPurchase({
            ...payload,
            id: crypto.randomUUID(),
            createdAt: new Date().toISOString(),
          }),
          ...items,
        ];
      });
    },
    [t],
  );

  const applyTransferToItems = useCallback(
    (
      items: SpotPurchase[],
      data: SpotTransferInput,
      replacePairId?: string,
    ): SpotPurchase[] | null => {
      const result = applySpotTransferToPurchases(items, data, replacePairId);
      if (result.ok) return result.purchases;
      if (result.error === 'samePlace') {
        window.alert(t('spotScreen.transferSamePlace'));
      } else if (result.error === 'tooMuch') {
        const fromKey = spotGroupKey({
          asset: data.asset,
          storageType: data.fromStorageType,
          storageLabel: data.fromStorageLabel,
        });
        const base = replacePairId
          ? items.filter((p) => p.transferPairId !== replacePairId)
          : items;
        const available = spotAvailableAmount(base, fromKey);
        window.alert(t('spotScreen.sellTooMuch', { available: formatSpotAmount(available) }));
      } else {
        window.alert(t('spotScreen.transferNoCost'));
      }
      return null;
    },
    [t],
  );

  const handleTransfer = useCallback(
    (data: SpotTransferInput, options?: { syncPortfolio?: boolean }) => {
      const syncPortfolio = options?.syncPortfolio !== false;
      setSpotPurchases((items) => {
        const next = applyTransferToItems(items, data);
        if (!next) return items;
        const synced = syncPortfolio || undefined;
        const pairId = next.find((p) => spotSide(p) === 'transfer_out')?.transferPairId;
        return next.map((p) =>
          p.transferPairId === pairId ? { ...p, portfolioSynced: synced } : p,
        );
      });
    },
    [applyTransferToItems],
  );

  const handleReplaceTransfer = useCallback(
    (data: SpotTransferInput, options?: { syncPortfolio?: boolean }) => {
      const pairId = data.pairId?.trim();
      if (!pairId) {
        handleTransfer(data, options);
        return;
      }
      const syncPortfolio = options?.syncPortfolio ?? true;
      setSpotPurchases((items) => {
        const next = applyTransferToItems(items, { ...data, pairId }, pairId);
        if (!next) return items;
        return next.map((p) =>
          p.transferPairId === data.pairId
            ? { ...p, portfolioSynced: syncPortfolio || undefined }
            : p,
        );
      });
    },
    [applyTransferToItems, handleTransfer],
  );

  const handleDelete = useCallback((id: string) => {
    setSpotPurchases((items) => {
      const target = items.find((p) => p.id === id);
      if (!target?.transferPairId) {
        return items.filter((p) => p.id !== id);
      }
      return items.filter((p) => p.transferPairId !== target.transferPairId);
    });
  }, []);

  const handleImport = useCallback(
    async (file: File) => {
      setImportBusy(true);
      try {
        const text = await file.text();
        const result = parseSpotCsv(text, { fileName: file.name });
        if (result.purchases.length === 0) {
          const message =
            result.errors.length > 0
              ? result.errors.slice(0, 8).join('\n')
              : t('spotScreen.importEmpty');
          window.alert(message);
          return;
        }
        if (result.errors.length > 0) {
          const proceed = window.confirm(
            `${result.errors.slice(0, 5).join('\n')}\n\n${t('spotScreen.importPartialConfirm', { n: result.purchases.length })}`,
          );
          if (!proceed) return;
        }

        if (spotPurchases.length > 0) {
          const proceed = window.confirm(
            t('spotScreen.importConfirmAppend', { n: result.purchases.length }),
          );
          if (!proceed) return;
        }

        const merged = mergeSpotPurchases(spotPurchases, result.purchases, 'append');
        setSpotPurchases(merged);
        window.alert(
          `${t('spotScreen.importDone', { n: result.purchases.length })}\n${t('spotScreen.importSkipped', { n: result.skipped })}`,
        );
      } finally {
        setImportBusy(false);
      }
    },
    [spotPurchases, t],
  );

  const flush = useCallback(() => {
    flushSpotPurchases(spotPurchasesRef.current);
  }, []);

  return {
    spotPurchases,
    setSpotPurchases,
    spotPurchasesRef,
    handleSave,
    handleTransfer,
    handleReplaceTransfer,
    handleDelete,
    handleImport,
    importBusy,
    flush,
  };
}
