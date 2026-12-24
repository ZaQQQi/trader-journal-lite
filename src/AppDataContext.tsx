import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { syncJournalDigestLiveCacheFromLocalStorage } from '@/journalDigestLiveCacheApi';
import { type AppView } from '@/AppSidebar';
import { type CryptoHolding, type CryptoHoldingInput } from '@/portfolioTypes';
import { type SpotPurchase } from '@/spotTypes';
import { type Trade } from '@/types';
import { useAppShellChrome } from '@/AppShellChrome';
import { useAppModals, type AppModalsHostState } from '@/useAppModals';
import { useAppStorageBoot } from '@/useAppStorageBoot';
import { useAppVaultSync } from '@/useAppVaultSync';
import { loadHoldingsLocal } from '@/holdingsStorage';
import { loadSpotPurchasesLocal } from '@/spotStorage';
import { loadTradesLocal } from '@/storage';
import { loadWhiteBirdEntriesLocal } from '@/whiteBirdStorage';
import { loadMyWalletsLocal } from '@/myWalletStorage';
import { useProfile } from '@/ProfileContext';
import { useTrades } from '@/useTrades';
import { useHoldings } from '@/useHoldings';
import { useSpotPurchases } from '@/useSpotPurchases';
import { useSpotFormActions } from '@/useSpotFormActions';
import type { JournalLiveData } from '@/useJournalLivePositions';
import { useLiteJournalData } from '@/lite/useLiteJournalData';
import type { MyWalletEntry } from '@/myWalletTypes';

type SpotFormActions = ReturnType<typeof useSpotFormActions>;

export type AppDataContextValue = {
  view: AppView;
  setView: (view: AppView) => void;
  storageReady: boolean;
  setTrades: (value: Trade[] | ((prev: Trade[]) => Trade[])) => void;
  mainScrollRef: React.RefObject<HTMLDivElement | null>;
  detachedChartsOpen: boolean;
  heavyViewActive: boolean;
  showTopTickers: boolean;
  profileName: string;
  onLockProfile: () => void;
  trades: Trade[];
  holdings: CryptoHolding[];
  spotPurchases: SpotPurchase[];
  myWallets: MyWalletEntry[];
  spotImportBusy: boolean;
  openChartAssets: string[];
  journalLive: JournalLiveData;
  journalPrices: Map<string, number>;
  journalPricesUpdated: Date | null;
  journalHasOpenLive: boolean;
  spotActions: SpotFormActions;
  openDataStorage: () => void;
  openSettings: () => void;
  modalsHost: AppModalsHostState;
  handleEdit: (trade: Trade) => void;
  openNewTrade: () => void;
  handleTradeImportLocal: (imported: Trade[]) => void;
  handleClearJournalLocal: () => void;
  openNewHolding: () => void;
  handleHoldingEdit: (holding: CryptoHolding) => void;
  handleHoldingSave: (data: CryptoHoldingInput, id?: string) => void;
  handleHoldingDeleteLocal: (id: string) => void;
  handleHoldingsImportLocal: (imported: CryptoHolding[]) => void;
  handleClearClosedLocal: () => void;
  handleTradeDeleteAction: (id: string) => void;
};

const AppDataContext = createContext<AppDataContextValue | null>(null);

export function useAppData(): AppDataContextValue {
  const value = useContext(AppDataContext);
  if (!value) {
    throw new Error('useAppData must be used within AppDataProvider');
  }
  return value;
}

export function useAppDataOptional(): AppDataContextValue | null {
  return useContext(AppDataContext);
}

const whiteBirdStub = {
  whiteBirdEntries: [] as import('@/whiteBirdTypes').WhiteBirdEntry[],
  setWhiteBirdEntries: (_entries?: import('@/whiteBirdTypes').WhiteBirdEntry[]) => {},
  whiteBirdEntriesRef: { current: [] },
  flush: () => {},
  importBusy: false,
  handleSave: () => {},
  handleDelete: () => {},
  handleImport: async () => {},
};

const myWalletsStub = {
  myWallets: [] as MyWalletEntry[],
  setMyWallets: (_wallets?: MyWalletEntry[]) => {},
  myWalletsRef: { current: [] as MyWalletEntry[] },
  flush: () => {},
};

export function AppDataProvider({ children }: { children: ReactNode }) {
  const onDataRestoredRef = useRef<(() => void) | null>(null);
  const { storageReady, view, setView, mainScrollRef } = useAppStorageBoot({ onDataRestoredRef });
  const { username, lock, persistVault } = useProfile();
  const {
    trades,
    setTrades,
    tradesRef,
    handleSave: handleTradeSaveAction,
    handleDelete: handleTradeDeleteAction,
    handleClearClosed: handleTradeClearClosedAction,
    handleClearJournal: handleTradeClearJournalAction,
    handleImport: handleTradeImportAction,
    flush: flushTradesHook,
  } = useTrades(storageReady);

  const {
    holdings,
    setHoldings,
    holdingsRef,
    handleSave: handleHoldingSaveAction,
    handleDelete: handleHoldingDeleteAction,
    handleImport: handleHoldingsImportAction,
    flush: flushHoldingsHook,
  } = useHoldings(storageReady);

  const spot = useSpotPurchases(storageReady);
  const spotActions = useSpotFormActions({
    spot,
    holdingsRef,
    setHoldings,
  });

  const { appBackup, prepareEmergencyBackup, handleLockProfile, skipVaultPersistOnReload } =
    useAppVaultSync({
      storageReady,
      persistVault,
      lock,
      trades,
      holdings,
      spotPurchases: spot.spotPurchases,
      whiteBirdEntries: whiteBirdStub.whiteBirdEntries,
      myWallets: myWalletsStub.myWallets,
      tradesRef,
      holdingsRef,
      spotPurchasesRef: spot.spotPurchasesRef,
      whiteBirdEntriesRef: whiteBirdStub.whiteBirdEntriesRef,
      myWalletsRef: myWalletsStub.myWalletsRef,
      flushTrades: flushTradesHook,
      flushHoldings: flushHoldingsHook,
      flushMyWallets: myWalletsStub.flush,
      spot,
      whiteBird: whiteBirdStub,
    });

  const { detachedChartsOpen, heavyViewActive, showTopTickers } = useAppShellChrome(view);

  useEffect(() => {
    if (!storageReady) return;
    void syncJournalDigestLiveCacheFromLocalStorage();
  }, [storageReady]);

  const {
    openChartAssets,
    journalLive,
    journalPrices,
    journalPricesUpdated,
    journalHasOpenLive,
  } = useLiteJournalData(trades);

  const modals = useAppModals({
    trades,
    setTrades,
    holdings,
    setHoldings,
    spotPurchases: spot.spotPurchases,
    setSpotPurchases: spot.setSpotPurchases,
    whiteBirdEntries: whiteBirdStub.whiteBirdEntries,
    setWhiteBirdEntries: whiteBirdStub.setWhiteBirdEntries,
    setMyWallets: myWalletsStub.setMyWallets,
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
    whiteBird: whiteBirdStub,
  });

  onDataRestoredRef.current = () => {
    skipVaultPersistOnReload();
    setTrades(loadTradesLocal());
    setHoldings(loadHoldingsLocal());
    spot.setSpotPurchases(loadSpotPurchasesLocal());
    whiteBirdStub.setWhiteBirdEntries(loadWhiteBirdEntriesLocal());
    void loadMyWalletsLocal();
  };

  const value: AppDataContextValue = {
    view,
    setView,
    storageReady,
    setTrades,
    mainScrollRef,
    detachedChartsOpen,
    heavyViewActive,
    showTopTickers,
    profileName: username,
    onLockProfile: handleLockProfile,
    trades,
    holdings,
    spotPurchases: spot.spotPurchases,
    myWallets: [],
    spotImportBusy: spot.importBusy,
    openChartAssets,
    journalLive,
    journalPrices,
    journalPricesUpdated,
    journalHasOpenLive,
    spotActions,
    openDataStorage: modals.openDataStorage,
    openSettings: modals.openSettings,
    modalsHost: modals.modalsHost,
    handleEdit: modals.handleEdit,
    openNewTrade: modals.openNewTrade,
    handleTradeImportLocal: modals.handleTradeImportLocal,
    handleClearJournalLocal: modals.handleClearJournalLocal,
    openNewHolding: modals.openNewHolding,
    handleHoldingEdit: modals.handleHoldingEdit,
    handleHoldingSave: handleHoldingSaveAction,
    handleHoldingDeleteLocal: modals.handleHoldingDeleteLocal,
    handleHoldingsImportLocal: modals.handleHoldingsImportLocal,
    handleClearClosedLocal: modals.handleClearClosedLocal,
    handleTradeDeleteAction: modals.handleTradeDeleteAction,
  };

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}