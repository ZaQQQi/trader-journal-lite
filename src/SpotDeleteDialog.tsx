import { type SpotPurchase, formatSpotAmount, isSpotSale, isSpotTransfer } from '@/spotTypes';
import { usePreferences } from '@/PreferencesContext';

type SpotDeleteDialogProps = {
  purchase: SpotPurchase;
  syncPortfolio: boolean;
  onSyncPortfolioChange: (value: boolean) => void;
  onCancel: () => void;
  onConfirm: () => void;
};

export default function SpotDeleteDialog({
  purchase,
  syncPortfolio,
  onSyncPortfolioChange,
  onCancel,
  onConfirm,
}: SpotDeleteDialogProps) {
  const { t } = usePreferences();
  const body = isSpotTransfer(purchase)
    ? t('spotScreen.deleteTransferBody')
    : isSpotSale(purchase)
      ? t('spotScreen.deleteSellBody')
      : t('spotScreen.deleteBuyBody');

  return (
    <div
      className="fixed inset-0 z-[250] flex items-end justify-center bg-ink-950/85 p-4 sm:items-center"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        className="isolate w-full max-w-md rounded-xl border border-ink-700 bg-ink-900 p-5 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 className="text-base font-semibold text-ink-100">{t('spotScreen.deleteTitle')}</h2>
        <p className="mt-2 text-sm text-ink-400">{body}</p>
        <p className="mt-2 font-mono text-sm text-ink-200">
          {purchase.asset} · {formatSpotAmount(purchase.amount)} · {purchase.storageLabel}
        </p>
        <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-lg border border-ink-800 bg-ink-850/40 px-3 py-3">
          <input
            type="checkbox"
            className="mt-0.5 accent-accent"
            checked={syncPortfolio}
            onChange={(e) => onSyncPortfolioChange(e.target.checked)}
          />
          <span>
            <span className="block text-sm font-medium text-ink-100">{t('spotScreen.syncPortfolio')}</span>
            <span className="mt-0.5 block text-xs text-ink-500">{t('spotScreen.deleteSyncHint')}</span>
          </span>
        </label>
        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="fluent-focus flex-1 rounded-lg border border-ink-700 px-3 py-2.5 text-sm text-ink-300 hover:bg-ink-850"
          >
            {t('spotScreen.deleteCancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="fluent-focus flex-1 rounded-lg bg-danger px-3 py-2.5 text-sm font-semibold text-white hover:bg-danger/90"
          >
            {t('spotScreen.deleteConfirm')}
          </button>
        </div>
      </div>
    </div>
  );
}
