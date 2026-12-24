import { useCallback, useState } from 'react';
import { buildAppDataBackup } from '@/appDataBackup';
import { loadMyWalletsLocal } from '@/myWalletStorage';
import { type CryptoHolding, type CryptoHoldingInput } from '@/portfolioTypes';
import { type SpotPurchase } from '@/spotTypes';
import { type Trade, type TradeInput } from '@/types';
import { type WhiteBirdEntry, type WhiteBirdEntryInput } from '@/whiteBirdTypes';
import { useSpotFormActions } from '@/useSpotFormActions';

type SpotFormActions = ReturnType<typeof useSpotFormActions>;

type WhiteBirdActions = {
  handleSave: (data: WhiteBirdEntryInput, id?: string) => void;
  handleDelete: (id: string) => void;
  handleImport: (file: File) => Promise<void>;
};

export type UseAppModalsOptions = {
  trades: Trade[];
  setTrades: (value: Trade[] | ((prev: Trade[]) => Trade[])) => void;
  holdings: CryptoHolding[];
  setHoldings: (value: CryptoHolding[] | ((prev: CryptoHolding[]) => CryptoHolding[])) => void;
  spotPurchases: SpotPurchase[];
  setSpotPurchases: (purchases: SpotPurchase[]) => void;
  whiteBirdEntries: WhiteBirdEntry[];
  setWhiteBirdEntries: (entries: WhiteBirdEntry[]) => void;
  setMyWallets: (wallets: ReturnType<typeof loadMyWalletsLocal>) => void;
  persistVault: (backup: ReturnType<typeof buildAppDataBackup>) => void;
  appBackup: () => ReturnType<typeof buildAppDataBackup>;
  prepareEmergencyBackup: () => Promise<void>;
  spotActions: SpotFormActions;
  handleTradeSaveAction: (data: TradeInput, id?: string) => void;
  handleTradeDeleteAction: (id: string) => void;
  handleTradeClearClosedAction: () => void;
  handleTradeClearJournalAction: () => void;
  handleTradeImportAction: (imported: Trade[]) => void;
  handleHoldingSaveAction: (data: CryptoHoldingInput, id?: string) => void;
  handleHoldingDeleteAction: (id: string) => void;
  handleHoldingsImportAction: (imported: CryptoHolding[]) => void;
  whiteBird: WhiteBirdActions;
};

export function useAppModals(options: UseAppModalsOptions) {
  const {
    trades,
    setTrades,
    holdings,
    setHoldings,
    spotPurchases,
    setSpotPurchases,
    whiteBirdEntries,
    setWhiteBirdEntries,
    setMyWallets,
    persistVault,
    appBackup,
    prepareEmergencyBackup,
    spotActions,
    handleTradeSaveAction,
    handleTradeDeleteAction,
    handleTradeClearClosedAction,
    handleTradeClearJournalAction,
    handleTradeImportAction,
    handleHoldingSaveAction,
    handleHoldingDeleteAction,
    handleHoldingsImportAction,
    whiteBird,
  } = options;

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Trade | null>(null);
  const [showHoldingForm, setShowHoldingForm] = useState(false);
  const [editingHolding, setEditingHolding] = useState<CryptoHolding | null>(null);
  const [showWhiteBirdForm, setShowWhiteBirdForm] = useState(false);
  const [editingWhiteBird, setEditingWhiteBird] = useState<WhiteBirdEntry | null>(null);
  const [showDataStorage, setShowDataStorage] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const handleSaveLocal = useCallback(
    (data: TradeInput, id?: string) => {
      handleTradeSaveAction(data, id);
      setShowForm(false);
      setEditing(null);
    },
    [handleTradeSaveAction],
  );

  const handleHoldingSaveLocal = useCallback(
    (data: CryptoHoldingInput, id?: string) => {
      handleHoldingSaveAction(data, id);
      setShowHoldingForm(false);
      setEditingHolding(null);
    },
    [handleHoldingSaveAction],
  );

  const handleEdit = useCallback((trade: Trade) => {
    setEditing(trade);
    setShowForm(true);
  }, []);

  const handleClearClosedLocal = useCallback(() => {
    handleTradeClearClosedAction();
  }, [handleTradeClearClosedAction]);

  const openNewTrade = useCallback(() => {
    setEditing(null);
    setShowForm(true);
  }, []);

  const handleTradeImportLocal = useCallback(
    (imported: Trade[]) => {
      handleTradeImportAction(imported);
    },
    [handleTradeImportAction],
  );

  const handleClearJournalLocal = useCallback(() => {
    handleTradeClearJournalAction();
    setShowForm(false);
    setEditing(null);
  }, [handleTradeClearJournalAction]);

  const openNewHolding = useCallback(() => {
    setEditingHolding(null);
    setShowHoldingForm(true);
  }, []);

  const handleHoldingEdit = useCallback((holding: CryptoHolding) => {
    setEditingHolding(holding);
    setShowHoldingForm(true);
  }, []);

  const handleHoldingDeleteLocal = useCallback(
    (id: string) => {
      handleHoldingDeleteAction(id);
    },
    [handleHoldingDeleteAction],
  );

  const handleHoldingsImportLocal = useCallback(
    (imported: CryptoHolding[]) => {
      handleHoldingsImportAction(imported);
    },
    [handleHoldingsImportAction],
  );

  const closeHoldingForm = useCallback(() => {
    setShowHoldingForm(false);
    setEditingHolding(null);
  }, []);

  const openNewWhiteBird = useCallback(() => {
    setEditingWhiteBird(null);
    setShowWhiteBirdForm(true);
  }, []);

  const handleWhiteBirdSave = useCallback(
    (data: WhiteBirdEntryInput, id?: string) => {
      whiteBird.handleSave(data, id);
      setShowWhiteBirdForm(false);
      setEditingWhiteBird(null);
    },
    [whiteBird],
  );

  const handleWhiteBirdEdit = useCallback((entry: WhiteBirdEntry) => {
    setEditingWhiteBird(entry);
    setShowWhiteBirdForm(true);
  }, []);

  const handleWhiteBirdDelete = useCallback(
    (id: string) => {
      whiteBird.handleDelete(id);
    },
    [whiteBird],
  );

  const closeWhiteBirdForm = useCallback(() => {
    setShowWhiteBirdForm(false);
    setEditingWhiteBird(null);
  }, []);

  const handleWhiteBirdImport = useCallback(
    async (file: File) => {
      await whiteBird.handleImport(file);
    },
    [whiteBird],
  );

  const closeTradeForm = useCallback(() => {
    setShowForm(false);
    setEditing(null);
  }, []);

  const handleDataRestore = useCallback(
    (data: {
      trades: Trade[];
      holdings: CryptoHolding[];
      spotPurchases: SpotPurchase[];
      whiteBirdEntries: WhiteBirdEntry[];
    }) => {
      setTrades(data.trades);
      setHoldings(data.holdings);
      setSpotPurchases(data.spotPurchases);
      setWhiteBirdEntries(data.whiteBirdEntries);
      void persistVault(
        buildAppDataBackup(
          data.trades,
          data.holdings,
          data.spotPurchases,
          data.whiteBirdEntries,
          loadMyWalletsLocal(),
        ),
      );
      setMyWallets(loadMyWalletsLocal());
      closeTradeForm();
      closeHoldingForm();
      spotActions.closeSpotUi();
      closeWhiteBirdForm();
    },
    [
      closeHoldingForm,
      closeTradeForm,
      closeWhiteBirdForm,
      persistVault,
      setHoldings,
      setMyWallets,
      setSpotPurchases,
      setTrades,
      setWhiteBirdEntries,
      spotActions,
    ],
  );

  return {
    openDataStorage: () => setShowDataStorage(true),
    openSettings: () => setShowSettings(true),
    handleEdit,
    openNewTrade,
    handleTradeImportLocal,
    handleClearJournalLocal,
    openNewHolding,
    handleHoldingEdit,
    handleHoldingDeleteLocal,
    handleHoldingsImportLocal,
    openNewWhiteBird,
    handleWhiteBirdEdit,
    handleWhiteBirdDelete,
    handleWhiteBirdImport,
    handleClearClosedLocal,
    handleTradeDeleteAction,
    modalsHost: {
      showSettings,
      closeSettings: () => setShowSettings(false),
      showDataStorage,
      closeDataStorage: () => setShowDataStorage(false),
      showForm,
      editing,
      handleSaveLocal,
      closeTradeForm,
      showHoldingForm,
      editingHolding,
      handleHoldingSaveLocal,
      handleHoldingDeleteLocal,
      closeHoldingForm,
      showWhiteBirdForm,
      editingWhiteBird,
      handleWhiteBirdSave,
      closeWhiteBirdForm,
      handleDataRestore,
      appBackup,
      prepareEmergencyBackup,
      trades,
      holdings,
      spotPurchases,
      whiteBirdEntries,
      spotActions,
    },
  };
}

export type AppModalsHostState = ReturnType<typeof useAppModals>['modalsHost'];
