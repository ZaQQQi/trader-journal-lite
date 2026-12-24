import { lazy, Suspense } from 'react';
import SpotDeleteDialog from '@/SpotDeleteDialog';
import DataStorageModal from '@/DataStorageModal';
import SettingsModal from '@/SettingsModal';
import { useAppData } from '@/AppDataContext';

const TradeForm = lazy(() => import('@/TradeForm'));
const HoldingForm = lazy(() => import('@/HoldingForm'));
const SpotPurchaseForm = lazy(() => import('@/SpotPurchaseForm'));
const SpotTransferForm = lazy(() => import('@/SpotTransferForm'));
export default function AppModalsHost() {
  const { modalsHost } = useAppData();
  const {
    showSettings,
    closeSettings,
    showDataStorage,
    closeDataStorage,
    showForm,
    editing,
    handleSaveLocal,
    closeTradeForm,
    showHoldingForm,
    editingHolding,
    handleHoldingSaveLocal,
    handleHoldingDeleteLocal,
    closeHoldingForm,
    handleDataRestore,
    appBackup,
    prepareEmergencyBackup,
    trades,
    holdings,
    spotPurchases,
    whiteBirdEntries,
    spotActions,
  } = modalsHost;

  return (
    <>
      {showSettings && (
        <SettingsModal
          onClose={closeSettings}
          onRestoreFromBackup={handleDataRestore}
          onBuildEmergencyBackup={appBackup}
          onPrepareEmergencyBackup={prepareEmergencyBackup}
        />
      )}

      {showDataStorage && (
        <DataStorageModal
          trades={trades}
          holdings={holdings}
          spotPurchases={spotPurchases}
          whiteBirdEntries={whiteBirdEntries}
          onClose={closeDataStorage}
          onRestore={handleDataRestore}
        />
      )}

      {showHoldingForm && (
        <Suspense fallback={null}>
          <HoldingForm
            initial={editingHolding}
            onSave={handleHoldingSaveLocal}
            onDelete={handleHoldingDeleteLocal}
            onClose={closeHoldingForm}
          />
        </Suspense>
      )}

      {spotActions.showSpotForm && (
        <Suspense fallback={null}>
          <SpotPurchaseForm
            initial={spotActions.editingSpot}
            defaults={spotActions.spotFormDefaults}
            maxSellAmount={spotActions.spotMaxSellAmount}
            spotPurchases={spotPurchases}
            onSave={spotActions.handleSpotSave}
            onClose={spotActions.closeSpotForm}
            onTransferFromPurchase={spotActions.handleTransferFromPurchase}
          />
        </Suspense>
      )}

      {spotActions.showSpotTransferForm && (
        <Suspense fallback={null}>
          <SpotTransferForm
            initial={spotActions.editingTransfer}
            defaultAsset={spotActions.spotFormDefaults?.asset}
            defaultSyncPortfolio={spotActions.transferFormDefaultSyncPortfolio}
            spotPurchases={spotPurchases}
            holdings={holdings}
            onSubmit={spotActions.handleSpotTransfer}
            onClose={spotActions.closeSpotTransferForm}
          />
        </Suspense>
      )}

      {spotActions.deletingSpot && (
        <SpotDeleteDialog
          purchase={spotActions.deletingSpot}
          syncPortfolio={spotActions.deleteSpotSyncPortfolio}
          onSyncPortfolioChange={spotActions.setDeleteSpotSyncPortfolio}
          onCancel={spotActions.cancelSpotDelete}
          onConfirm={spotActions.confirmSpotDelete}
        />
      )}

      {showForm && (
        <Suspense fallback={null}>
          <TradeForm
            initial={editing}
            existingTrades={trades}
            onSave={handleSaveLocal}
            onClose={closeTradeForm}
          />
        </Suspense>
      )}
    </>
  );
}
