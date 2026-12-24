import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { buildAppDataBackup, type AppDataBackup } from '@/appDataBackup';
import { saveAutoBackupFromRefs, saveAutoBackupToDisk } from '@/autoBackupStorage';
import {
  flushJournalCharts,
  loadJournalChartsLocal,
} from '@/journalChartsStorage';
import { flushMultiCharts, loadMultiChartsLocal } from '@/multiChartsStorage';
import { type MyWalletEntry } from '@/myWalletTypes';
import { loadNotepadDocument, persistNotepad } from '@/notepadStorage';
import { type CryptoHolding } from '@/portfolioTypes';
import { persistProfileVault } from '@/profileVault';
import { flushPendingProfileVault, setLockBackupProvider } from '@/ProfileContext';
import { type SpotPurchase } from '@/spotTypes';
import { type Trade } from '@/types';
import { type WhiteBirdEntry } from '@/whiteBirdTypes';

type Flushable = { flush: () => void };

export type UseAppVaultSyncOptions = {
  storageReady: boolean;
  persistVault: (backup: AppDataBackup) => void;
  lock: (backup: AppDataBackup) => void;
  trades: Trade[];
  holdings: CryptoHolding[];
  spotPurchases: SpotPurchase[];
  whiteBirdEntries: WhiteBirdEntry[];
  myWallets: MyWalletEntry[];
  tradesRef: RefObject<Trade[]>;
  holdingsRef: RefObject<CryptoHolding[]>;
  spotPurchasesRef: RefObject<SpotPurchase[]>;
  whiteBirdEntriesRef: RefObject<WhiteBirdEntry[]>;
  myWalletsRef: RefObject<MyWalletEntry[]>;
  flushTrades: () => void;
  flushHoldings: () => void;
  flushMyWallets: () => void;
  spot: Flushable;
  whiteBird: Flushable;
};

export function useAppVaultSync(options: UseAppVaultSyncOptions) {
  const {
    storageReady,
    persistVault,
    lock,
    trades,
    holdings,
    spotPurchases,
    whiteBirdEntries,
    myWallets,
    tradesRef,
    holdingsRef,
    spotPurchasesRef,
    whiteBirdEntriesRef,
    myWalletsRef,
    flushTrades,
    flushHoldings,
    flushMyWallets,
    spot,
    whiteBird,
  } = options;

  const skipTradesVaultRef = useRef(true);
  const skipHoldingsVaultRef = useRef(true);
  const skipSpotVaultRef = useRef(true);
  const skipWhiteBirdVaultRef = useRef(true);
  const skipMyWalletsVaultRef = useRef(true);

  const appBackup = useCallback(
    () =>
      buildAppDataBackup(
        trades,
        holdings,
        spotPurchases,
        whiteBirdEntries,
        myWallets,
      ),
    [trades, holdings, spotPurchases, whiteBirdEntries, myWallets],
  );

  const persistVaultFromRefs = useCallback(() => {
    void persistVault(
      buildAppDataBackup(
        tradesRef.current,
        holdingsRef.current,
        spotPurchasesRef.current,
        whiteBirdEntriesRef.current,
        myWalletsRef.current,
      ),
    );
  }, [
    persistVault,
    tradesRef,
    holdingsRef,
    spotPurchasesRef,
    whiteBirdEntriesRef,
    myWalletsRef,
  ]);

  const skipVaultPersistOnReload = useCallback(() => {
    skipTradesVaultRef.current = true;
    skipHoldingsVaultRef.current = true;
    skipSpotVaultRef.current = true;
    skipWhiteBirdVaultRef.current = true;
    skipMyWalletsVaultRef.current = true;
  }, []);

  const prepareEmergencyBackup = useCallback(async () => {
    flushTrades();
    flushHoldings();
    spot.flush();
    whiteBird.flush();
    flushMyWallets();
    await persistNotepad(await loadNotepadDocument());
    flushJournalCharts(loadJournalChartsLocal());
    flushMultiCharts(loadMultiChartsLocal());
    await flushPendingProfileVault();
    await persistProfileVault(appBackup());
  }, [
    appBackup,
    flushHoldings,
    flushMyWallets,
    flushTrades,
    spot,
    whiteBird,
  ]);

  const handleLockProfile = useCallback(() => {
    void (async () => {
      await saveAutoBackupToDisk(appBackup());
      lock(appBackup());
    })();
  }, [appBackup, lock]);

  useEffect(() => {
    if (!storageReady) return;
    if (skipTradesVaultRef.current) {
      skipTradesVaultRef.current = false;
      return;
    }
    persistVaultFromRefs();
  }, [trades, storageReady, persistVaultFromRefs]);

  useEffect(() => {
    if (!storageReady) return;
    if (skipHoldingsVaultRef.current) {
      skipHoldingsVaultRef.current = false;
      return;
    }
    persistVaultFromRefs();
  }, [holdings, storageReady, persistVaultFromRefs]);

  useEffect(() => {
    if (!storageReady) return;
    if (skipSpotVaultRef.current) {
      skipSpotVaultRef.current = false;
      return;
    }
    persistVaultFromRefs();
  }, [spotPurchases, storageReady, persistVaultFromRefs]);

  useEffect(() => {
    if (!storageReady) return;
    if (skipWhiteBirdVaultRef.current) {
      skipWhiteBirdVaultRef.current = false;
      return;
    }
    persistVaultFromRefs();
  }, [whiteBirdEntries, storageReady, persistVaultFromRefs]);

  useEffect(() => {
    if (!storageReady) return;
    if (skipMyWalletsVaultRef.current) {
      skipMyWalletsVaultRef.current = false;
      return;
    }
    persistVaultFromRefs();
  }, [myWallets, storageReady, persistVaultFromRefs]);

  useEffect(() => {
    setLockBackupProvider(() => appBackup());
    return () => setLockBackupProvider(null);
  }, [appBackup]);

  useEffect(() => {
    if (!storageReady) return;
    const onChartsChanged = () => {
      void persistProfileVault(appBackup());
    };
    window.addEventListener('journal-charts-changed', onChartsChanged);
    window.addEventListener('multi-charts-changed', onChartsChanged);
    return () => {
      window.removeEventListener('journal-charts-changed', onChartsChanged);
      window.removeEventListener('multi-charts-changed', onChartsChanged);
    };
  }, [storageReady, appBackup]);

  const pageHideHandlerRef = useRef<() => void>(() => {});
  pageHideHandlerRef.current = () => {
    flushTrades();
    flushHoldings();
    spot.flush();
    whiteBird.flush();
    flushMyWallets();
    flushJournalCharts(loadJournalChartsLocal());
    flushMultiCharts(loadMultiChartsLocal());
    void flushPendingProfileVault();
    void persistProfileVault(
      buildAppDataBackup(
        tradesRef.current,
        holdingsRef.current,
        spotPurchasesRef.current,
        whiteBirdEntriesRef.current,
        myWalletsRef.current,
      ),
    );
    saveAutoBackupFromRefs({
      trades: tradesRef.current,
      holdings: holdingsRef.current,
      spotPurchases: spotPurchasesRef.current,
      whiteBirdEntries: whiteBirdEntriesRef.current,
      myWallets: myWalletsRef.current,
    });
  };

  useEffect(() => {
    if (!storageReady) return;
    const onPageHide = () => pageHideHandlerRef.current();
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, [storageReady]);

  return {
    appBackup,
    prepareEmergencyBackup,
    handleLockProfile,
    skipVaultPersistOnReload,
  };
}
