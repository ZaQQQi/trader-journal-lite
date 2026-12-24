import { useCallback, useState, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { type CryptoHolding } from '@/portfolioTypes';
import { applySpotPortfolioSync } from '@/spotPortfolioSync';
import {
  type SpotPurchase,
  type SpotPurchaseInput,
  type SpotTransferInput,
  buildSpotTransferPair,
  spotAvailableAmount,
  spotAvgCostBasis,
  spotGroupKey,
  spotInventoryGroupKey,
  spotTransferDebitAmount,
  spotTransferInputFromPair,
  isSpotSale,
  isSpotTransfer,
} from '@/spotTypes';
import { usePreferences } from '@/PreferencesContext';

type SpotActions = {
  spotPurchases: SpotPurchase[];
  handleSave: (data: SpotPurchaseInput, id?: string) => void;
  handleTransfer: (data: SpotTransferInput, options?: { syncPortfolio?: boolean }) => void;
  handleReplaceTransfer: (data: SpotTransferInput, options?: { syncPortfolio?: boolean }) => void;
  handleDelete: (id: string) => void;
  handleImport: (file: File) => Promise<void>;
};

export type UseSpotFormActionsOptions = {
  spot: SpotActions;
  holdingsRef: RefObject<CryptoHolding[]>;
  setHoldings: Dispatch<SetStateAction<CryptoHolding[]>>;
};

export function useSpotFormActions(options: UseSpotFormActionsOptions) {
  const { spot, holdingsRef, setHoldings } = options;
  const { t } = usePreferences();

  const [showSpotForm, setShowSpotForm] = useState(false);
  const [showSpotTransferForm, setShowSpotTransferForm] = useState(false);
  const [editingTransfer, setEditingTransfer] = useState<SpotTransferInput | null>(null);
  const [editingSpot, setEditingSpot] = useState<SpotPurchase | null>(null);
  const [spotFormDefaults, setSpotFormDefaults] = useState<Partial<SpotPurchaseInput> | null>(null);
  const [spotMaxSellAmount, setSpotMaxSellAmount] = useState<number | undefined>(undefined);
  const [deletingSpot, setDeletingSpot] = useState<SpotPurchase | null>(null);
  const [deleteSpotSyncPortfolio, setDeleteSpotSyncPortfolio] = useState(false);
  const [transferFormDefaultSyncPortfolio, setTransferFormDefaultSyncPortfolio] = useState(true);

  const portfolioSyncErrorMessage = useCallback(
    (code: 'portfolioNotFound' | 'portfolioInsufficient'): string => {
      if (code === 'portfolioNotFound') return t('spotScreen.portfolioSyncNotFound');
      return t('spotScreen.portfolioSyncInsufficient');
    },
    [t],
  );

  const applyPortfolioSyncFromSpot = useCallback(
    (
      base: CryptoHolding[],
      purchase: SpotPurchase | SpotPurchaseInput,
      mode: 'apply' | 'reverse',
    ): CryptoHolding[] => {
      const result = applySpotPortfolioSync(base, purchase, mode);
      if (result.error) {
        window.alert(portfolioSyncErrorMessage(result.error));
        return base;
      }
      return result.holdings;
    },
    [portfolioSyncErrorMessage],
  );

  const closeSpotForm = useCallback(() => {
    setShowSpotForm(false);
    setShowSpotTransferForm(false);
    setEditingSpot(null);
    setEditingTransfer(null);
    setSpotFormDefaults(null);
    setSpotMaxSellAmount(undefined);
  }, []);

  const closeSpotUi = useCallback(() => {
    closeSpotForm();
    setDeletingSpot(null);
    setDeleteSpotSyncPortfolio(false);
  }, [closeSpotForm]);

  const openNewSpot = useCallback((defaults?: Partial<SpotPurchaseInput>, maxSell?: number) => {
    setEditingSpot(null);
    setSpotFormDefaults(defaults ?? null);
    setSpotMaxSellAmount(maxSell);
    setShowSpotForm(true);
  }, []);

  const handleSpotSave = useCallback(
    (data: SpotPurchaseInput, id?: string, options?: { syncPortfolio?: boolean }) => {
      const syncPortfolio = options?.syncPortfolio ?? true;
      const previous = id ? spot.spotPurchases.find((item) => item.id === id) : undefined;
      let nextHoldings = holdingsRef.current;

      if (previous?.portfolioSynced) {
        nextHoldings = applyPortfolioSyncFromSpot(nextHoldings, previous, 'reverse');
      }

      if (syncPortfolio) {
        nextHoldings = applyPortfolioSyncFromSpot(nextHoldings, data, 'apply');
      }

      if (nextHoldings !== holdingsRef.current) {
        setHoldings(nextHoldings);
      }

      spot.handleSave({ ...data, portfolioSynced: syncPortfolio || undefined }, id);
      closeSpotForm();
    },
    [applyPortfolioSyncFromSpot, closeSpotForm, holdingsRef, setHoldings, spot],
  );

  const handleSpotTransfer = useCallback(
    (data: SpotTransferInput, options?: { syncPortfolio?: boolean }) => {
      const syncPortfolio = options?.syncPortfolio ?? true;
      const fromKey = spotGroupKey({
        asset: data.asset,
        storageType: data.fromStorageType,
        storageLabel: data.fromStorageLabel,
      });
      const toKey = spotGroupKey({
        asset: data.asset,
        storageType: data.toStorageType,
        storageLabel: data.toStorageLabel,
      });
      if (fromKey === toKey) {
        window.alert(t('spotScreen.transferSamePlace'));
        return;
      }
      const pairId = data.pairId?.trim();
      const available = spotAvailableAmount(
        spot.spotPurchases,
        fromKey,
        undefined,
        pairId,
      );
      const debit = spotTransferDebitAmount(data);
      if (debit > available + 1e-10) {
        window.alert(t('spotScreen.sellTooMuch', { available: String(available) }));
        return;
      }
      const avgCost = spotAvgCostBasis(spot.spotPurchases, fromKey, undefined, pairId);
      if (avgCost <= 0) {
        window.alert(t('spotScreen.transferNoCost'));
        return;
      }

      const { out, inn } = buildSpotTransferPair(data, avgCost);
      if (data.pairId) {
        const oldLegs = spot.spotPurchases.filter((p) => p.transferPairId === data.pairId);
        if (syncPortfolio || oldLegs.some((p) => p.portfolioSynced)) {
          let nextHoldings = holdingsRef.current;
          for (const leg of oldLegs) {
            if (leg.portfolioSynced) {
              nextHoldings = applyPortfolioSyncFromSpot(nextHoldings, leg, 'reverse');
            }
          }
          if (syncPortfolio) {
            nextHoldings = applyPortfolioSyncFromSpot(nextHoldings, out, 'apply');
            nextHoldings = applyPortfolioSyncFromSpot(nextHoldings, inn, 'apply');
          }
          if (nextHoldings !== holdingsRef.current) {
            setHoldings(nextHoldings);
          }
        }
        spot.handleReplaceTransfer(data, { syncPortfolio });
      } else {
        if (syncPortfolio) {
          let nextHoldings = holdingsRef.current;
          nextHoldings = applyPortfolioSyncFromSpot(nextHoldings, out, 'apply');
          nextHoldings = applyPortfolioSyncFromSpot(nextHoldings, inn, 'apply');
          if (nextHoldings !== holdingsRef.current) {
            setHoldings(nextHoldings);
          }
        }
        spot.handleTransfer(data, { syncPortfolio });
      }
      closeSpotForm();
    },
    [applyPortfolioSyncFromSpot, closeSpotForm, holdingsRef, setHoldings, spot, t],
  );

  const handleSpotEdit = useCallback(
    (purchase: SpotPurchase) => {
      if (isSpotTransfer(purchase)) {
        const transferInput = spotTransferInputFromPair(spot.spotPurchases, purchase);
        if (!transferInput) return;
        setEditingTransfer(transferInput);
        setEditingSpot(null);
        setTransferFormDefaultSyncPortfolio(true);
        setShowSpotTransferForm(true);
        setShowSpotForm(false);
        return;
      }
      setEditingSpot(purchase);
      setEditingTransfer(null);
      setSpotFormDefaults(null);
      setShowSpotTransferForm(false);
      setSpotMaxSellAmount(
        isSpotSale(purchase)
          ? spotAvailableAmount(
              spot.spotPurchases,
              spotInventoryGroupKey(purchase),
              purchase.id,
            ) + purchase.amount
          : undefined,
      );
      setShowSpotForm(true);
    },
    [spot.spotPurchases],
  );

  const handleSpotAddSale = useCallback((defaults: SpotPurchaseInput, maxAmount?: number) => {
    setEditingSpot(null);
    setEditingTransfer(null);
    setSpotFormDefaults(defaults);
    setSpotMaxSellAmount(maxAmount);
    setShowSpotTransferForm(false);
    setShowSpotForm(true);
  }, []);

  const handleSpotAddPurchase = useCallback((defaults: SpotPurchaseInput) => {
    setEditingSpot(null);
    setEditingTransfer(null);
    setSpotFormDefaults(defaults);
    setSpotMaxSellAmount(undefined);
    setShowSpotTransferForm(false);
    setShowSpotForm(true);
  }, []);

  const handleSpotAddTransfer = useCallback((asset: string) => {
    setEditingSpot(null);
    setEditingTransfer(null);
    setSpotFormDefaults({ asset });
    setTransferFormDefaultSyncPortfolio(true);
    setShowSpotForm(false);
    setShowSpotTransferForm(true);
  }, []);

  const handleSpotTransferDraft = useCallback((draft: SpotTransferInput) => {
    setEditingSpot(null);
    setEditingTransfer(draft);
    setTransferFormDefaultSyncPortfolio(false);
    setShowSpotForm(false);
    setShowSpotTransferForm(true);
  }, []);

  const handleTransferFromPurchase = useCallback((draft: SpotTransferInput) => {
    setEditingTransfer({ ...draft, pairId: undefined });
    setTransferFormDefaultSyncPortfolio(true);
    setShowSpotForm(false);
    setShowSpotTransferForm(true);
  }, []);

  const closeSpotTransferForm = useCallback(() => {
    if (editingSpot && editingTransfer && !editingTransfer.pairId?.trim()) {
      setShowSpotTransferForm(false);
      setEditingTransfer(null);
      setShowSpotForm(true);
      return;
    }
    closeSpotForm();
  }, [closeSpotForm, editingSpot, editingTransfer]);

  const handleSpotDeleteRequest = useCallback(
    (id: string) => {
      const purchase = spot.spotPurchases.find((item) => item.id === id);
      if (!purchase) return;
      setDeletingSpot(purchase);
      setDeleteSpotSyncPortfolio(purchase.portfolioSynced ?? false);
    },
    [spot.spotPurchases],
  );

  const cancelSpotDelete = useCallback(() => {
    setDeletingSpot(null);
    setDeleteSpotSyncPortfolio(false);
  }, []);

  const confirmSpotDelete = useCallback(() => {
    if (!deletingSpot) return;
    if (deleteSpotSyncPortfolio) {
      const legs = deletingSpot.transferPairId
        ? spot.spotPurchases.filter((p) => p.transferPairId === deletingSpot.transferPairId)
        : [deletingSpot];
      let nextHoldings = holdingsRef.current;
      for (const leg of legs) {
        nextHoldings = applyPortfolioSyncFromSpot(nextHoldings, leg, 'reverse');
      }
      if (nextHoldings !== holdingsRef.current) {
        setHoldings(nextHoldings);
      }
    }
    spot.handleDelete(deletingSpot.id);
    setDeletingSpot(null);
    setDeleteSpotSyncPortfolio(false);
  }, [
    applyPortfolioSyncFromSpot,
    deleteSpotSyncPortfolio,
    deletingSpot,
    holdingsRef,
    setHoldings,
    spot,
  ]);

  const handleSpotImport = useCallback(
    async (file: File) => {
      await spot.handleImport(file);
    },
    [spot],
  );

  return {
    showSpotForm,
    showSpotTransferForm,
    editingTransfer,
    editingSpot,
    spotFormDefaults,
    spotMaxSellAmount,
    deletingSpot,
    deleteSpotSyncPortfolio,
    setDeleteSpotSyncPortfolio,
    transferFormDefaultSyncPortfolio,
    openNewSpot,
    handleSpotSave,
    handleSpotTransfer,
    handleSpotEdit,
    handleSpotAddSale,
    handleSpotAddPurchase,
    handleSpotAddTransfer,
    handleSpotTransferDraft,
    handleTransferFromPurchase,
    closeSpotTransferForm,
    handleSpotDeleteRequest,
    cancelSpotDelete,
    confirmSpotDelete,
    closeSpotForm,
    closeSpotUi,
    handleSpotImport,
  };
}
