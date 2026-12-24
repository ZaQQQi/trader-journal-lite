import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import {
  PORTFOLIO_ASSETS,
  normalizeStorageLocationType,
  roundHoldingAmount,
  type CryptoHolding,
  type StorageLocationType,
} from '@/portfolioTypes';
import SpotStorageLocationPicker from '@/SpotStorageLocationPicker';
import {
  type SpotTransferInput,
  spotAvailableAmount,
  spotAvgCostBasis,
  spotGroupKey,
  spotLocalTodayIsoDate,
  spotTransferDebitAmount,
  formatSpotAmount,
  formatSpotAmountInput,
  type SpotPurchase,
} from '@/spotTypes';
import { connectedWalletsForDex, dexLabelSupportsConnectedWallets } from '@/dexConnectedWallets';
import { spotTransferPortfolioAlreadyCounted } from '@/spotPortfolioSync';
import { usePreferences } from '@/PreferencesContext';

type Props = {
  initial?: SpotTransferInput | null;
  defaultAsset?: string;
  defaultSyncPortfolio?: boolean;
  spotPurchases: SpotPurchase[];
  holdings: CryptoHolding[];
  onSubmit: (data: SpotTransferInput, options?: { syncPortfolio?: boolean }) => void;
  onClose: () => void;
};

const DECIMAL_INPUT = /^\d*[.,]?\d*$/;
const TIME_INPUT = /^\d{0,2}(:\d{0,2}(:\d{0,2})?)?$/;

function parseDecimalInput(raw: string): number {
  const normalized = raw.trim().replace(',', '.');
  if (normalized === '' || normalized === '.') return 0;
  const n = parseFloat(normalized);
  return Number.isNaN(n) ? 0 : n;
}

export default function SpotTransferForm({
  initial,
  defaultAsset,
  defaultSyncPortfolio = true,
  spotPurchases,
  holdings,
  onSubmit,
  onClose,
}: Props) {
  const { t } = usePreferences();
  const syncPortfolioTouched = useRef(false);
  const editPairId = initial?.pairId?.trim();
  const [syncPortfolio, setSyncPortfolio] = useState(defaultSyncPortfolio);
  const [form, setForm] = useState<SpotTransferInput>(() => ({
    asset: initial?.asset ?? defaultAsset ?? '',
    purchaseDate: initial?.purchaseDate ?? spotLocalTodayIsoDate(),
    purchaseTime: initial?.purchaseTime ?? '',
    amount: initial?.amount ?? 0,
    fromStorageType: normalizeStorageLocationType(initial?.fromStorageType ?? 'exchange'),
    fromStorageLabel: initial?.fromStorageLabel ?? '',
    toStorageType: normalizeStorageLocationType(initial?.toStorageType ?? 'exchange'),
    toStorageLabel: initial?.toStorageLabel ?? '',
    fromDexWalletAddress: initial?.fromDexWalletAddress ?? '',
    toDexWalletAddress: initial?.toDexWalletAddress ?? '',
    transferNetworkFee: initial?.transferNetworkFee ?? 0,
    note: initial?.note ?? '',
    pairId: initial?.pairId,
  }));
  const [amountInput, setAmountInput] = useState(() =>
    form.amount > 0 ? formatSpotAmountInput(form.amount) : '',
  );
  const [feeInput, setFeeInput] = useState(() =>
    (form.transferNetworkFee ?? 0) > 0 ? formatSpotAmountInput(form.transferNetworkFee ?? 0) : '',
  );

  const asset = form.asset.trim().toUpperCase();

  const fromAvailable = useMemo(() => {
    if (!asset || !form.fromStorageLabel.trim()) return 0;
    return spotAvailableAmount(
      spotPurchases,
      spotGroupKey({
        asset,
        storageType: form.fromStorageType,
        storageLabel: form.fromStorageLabel.trim(),
      }),
      undefined,
      editPairId,
    );
  }, [asset, editPairId, form.fromStorageLabel, form.fromStorageType, spotPurchases]);

  const portfolioAlreadyCounted = useMemo(
    () =>
      spotTransferPortfolioAlreadyCounted(
        holdings,
        asset,
        form.toStorageType,
        form.toStorageLabel,
        roundHoldingAmount(form.amount),
      ),
    [holdings, asset, form.amount, form.toStorageLabel, form.toStorageType],
  );

  useEffect(() => {
    syncPortfolioTouched.current = false;
    setSyncPortfolio(defaultSyncPortfolio);
  }, [defaultSyncPortfolio, editPairId, defaultAsset]);

  useEffect(() => {
    if (syncPortfolioTouched.current) return;
    const base = defaultSyncPortfolio;
    setSyncPortfolio(portfolioAlreadyCounted ? false : base);
  }, [
    portfolioAlreadyCounted,
    defaultSyncPortfolio,
    asset,
    form.amount,
    form.toStorageLabel,
    form.toStorageType,
  ]);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  function renderDexPicker(
    label: string,
    value: string,
    onChange: (v: string) => void,
    storageLabel: string,
    storageType: StorageLocationType,
  ) {
    const show =
      storageType === 'dex' && dexLabelSupportsConnectedWallets(storageLabel.trim());
    if (!show) return null;
    const wallets = connectedWalletsForDex(storageLabel.trim());
    return (
      <label className="mt-2 block text-xs text-ink-400">
        {label}
        <select
          className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm text-ink-200"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">—</option>
          {wallets.map((w) => (
            <option key={w.address} value={w.address}>
              {w.label || w.address.slice(0, 10)}
            </option>
          ))}
        </select>
      </label>
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!asset || !form.fromStorageLabel.trim() || !form.toStorageLabel.trim()) {
      window.alert(t('spotScreen.sellInvalidFields'));
      return;
    }
    const amount = roundHoldingAmount(form.amount);
    const fee = roundHoldingAmount(form.transferNetworkFee ?? 0);
    if (amount <= 0) {
      window.alert(t('spotScreen.sellInvalidFields'));
      return;
    }
    const debit = spotTransferDebitAmount({ amount, transferNetworkFee: fee });
    if (debit > fromAvailable + 1e-10) {
      window.alert(t('spotScreen.sellTooMuch', { available: formatSpotAmount(fromAvailable) }));
      return;
    }
    if (
      spotAvgCostBasis(
        spotPurchases,
        spotGroupKey({
          asset,
          storageType: form.fromStorageType,
          storageLabel: form.fromStorageLabel.trim(),
        }),
        undefined,
        editPairId,
      ) <= 0
    ) {
      window.alert(t('spotScreen.transferNoCost'));
      return;
    }
    onSubmit(
      {
        ...form,
        asset,
        amount,
        transferNetworkFee: fee > 0 ? fee : undefined,
        fromStorageLabel: form.fromStorageLabel.trim(),
        toStorageLabel: form.toStorageLabel.trim(),
        note: form.note?.trim() || undefined,
        fromDexWalletAddress: form.fromDexWalletAddress?.trim() || undefined,
        toDexWalletAddress: form.toDexWalletAddress?.trim() || undefined,
        purchaseTime:
          form.purchaseTime?.trim() && /^\d{2}:\d{2}(:\d{2})?$/.test(form.purchaseTime.trim())
            ? form.purchaseTime.trim()
            : undefined,
      },
      { syncPortfolio },
    );
  }

  function applyAllAmount() {
    const rounded = roundHoldingAmount(fromAvailable);
    setForm((f) => ({ ...f, amount: rounded }));
    setAmountInput(rounded > 0 ? formatSpotAmountInput(rounded) : '');
  }

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 p-4 sm:items-center">
      <div className="max-h-[92vh] w-full max-w-lg overflow-x-hidden overflow-y-auto rounded-2xl border border-ink-700 bg-ink-900 shadow-2xl">
        <TransferFormHeader title={t('spotScreen.transferTitle')} onClose={onClose} />
        <form className="space-y-4 p-4" onSubmit={submit}>
          <label className="block text-xs text-ink-400">
            {t('spotScreen.colAsset')}
            <select
              className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm"
              value={asset}
              disabled={Boolean(initial?.pairId)}
              onChange={(e) => setForm((f) => ({ ...f, asset: e.target.value }))}
            >
              <option value="">—</option>
              {[...new Set([...PORTFOLIO_ASSETS, asset].filter(Boolean))].map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-1 gap-3 min-[32rem]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <fieldset className="min-w-0 rounded-lg border border-ink-800 p-3">
              <legend className="px-1 text-xs font-medium text-ink-400">
                {t('spotScreen.transferFrom')}
              </legend>
              <SpotStorageLocationPicker
                storageType={form.fromStorageType}
                storageLabel={form.fromStorageLabel}
                holdings={holdings}
                spotPurchases={spotPurchases}
                asset={asset}
                role="from"
                excludeTransferPairId={editPairId}
                onStorageTypeChange={(type) =>
                  setForm((f) => ({ ...f, fromStorageType: type, fromStorageLabel: '' }))
                }
                onStorageLabelChange={(label) =>
                  setForm((f) => ({ ...f, fromStorageLabel: label, fromDexWalletAddress: '' }))
                }
              />
              {renderDexPicker(
                t('spotScreen.transferDexFrom'),
                form.fromDexWalletAddress ?? '',
                (v) => setForm((f) => ({ ...f, fromDexWalletAddress: v })),
                form.fromStorageLabel,
                form.fromStorageType,
              )}
              <p className="mt-1 text-[10px] text-ink-500">
                {t('spotScreen.transferAvailable', { amount: formatSpotAmount(fromAvailable) })}
              </p>
            </fieldset>

            <fieldset className="min-w-0 rounded-lg border border-ink-800 p-3">
              <legend className="px-1 text-xs font-medium text-ink-400">
                {t('spotScreen.transferTo')}
              </legend>
              <SpotStorageLocationPicker
                storageType={form.toStorageType}
                storageLabel={form.toStorageLabel}
                holdings={holdings}
                spotPurchases={spotPurchases}
                asset={asset}
                role="to"
                onStorageTypeChange={(type) =>
                  setForm((f) => ({ ...f, toStorageType: type, toStorageLabel: '' }))
                }
                onStorageLabelChange={(label) =>
                  setForm((f) => ({ ...f, toStorageLabel: label, toDexWalletAddress: '' }))
                }
              />
              {renderDexPicker(
                t('spotScreen.transferDexTo'),
                form.toDexWalletAddress ?? '',
                (v) => setForm((f) => ({ ...f, toDexWalletAddress: v })),
                form.toStorageLabel,
                form.toStorageType,
              )}
            </fieldset>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-ink-400">
              {t('spotScreen.colTotalAmount')}
              <input
                className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 font-mono text-sm"
                value={amountInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (!DECIMAL_INPUT.test(raw)) return;
                  setAmountInput(raw);
                  setForm((f) => ({ ...f, amount: parseDecimalInput(raw) }));
                }}
                onBlur={() => {
                  const parsed = roundHoldingAmount(parseDecimalInput(amountInput));
                  setForm((f) => ({ ...f, amount: parsed }));
                  setAmountInput(parsed > 0 ? formatSpotAmountInput(parsed) : '');
                }}
              />
              <button
                type="button"
                className="mt-1.5 rounded-md border border-ink-700 px-2 py-0.5 text-xs text-ink-300 hover:border-accent disabled:opacity-40"
                disabled={fromAvailable <= 0}
                onClick={applyAllAmount}
              >
                {t('spotScreen.transferAmountAll')}
              </button>
            </label>
            <label className="text-xs text-ink-400">
              {t('spotScreen.transferNetworkFee')}
              <input
                className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 font-mono text-sm"
                value={feeInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (!DECIMAL_INPUT.test(raw)) return;
                  setFeeInput(raw);
                  setForm((f) => ({ ...f, transferNetworkFee: parseDecimalInput(raw) }));
                }}
                onBlur={() => {
                  const parsed = roundHoldingAmount(parseDecimalInput(feeInput));
                  setForm((f) => ({ ...f, transferNetworkFee: parsed }));
                  setFeeInput(parsed > 0 ? formatSpotAmountInput(parsed) : '');
                }}
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs text-ink-400">
              {t('whiteBird.colDate')}
              <input
                type="date"
                className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm"
                value={form.purchaseDate}
                onChange={(e) => setForm((f) => ({ ...f, purchaseDate: e.target.value }))}
              />
            </label>
            <label className="block text-xs text-ink-400">
              {t('spotScreen.purchaseTimeOptional')}
              <input
                type="text"
                inputMode="numeric"
                placeholder="HH:mm"
                className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm"
                value={form.purchaseTime ?? ''}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (!TIME_INPUT.test(raw)) return;
                  setForm((f) => ({ ...f, purchaseTime: raw }));
                }}
              />
            </label>
          </div>

          <label className="block text-xs text-ink-400">
            Note
            <textarea
              className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm"
              rows={2}
              value={form.note ?? ''}
              onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
            />
          </label>

          <div className="space-y-1">
            <label className="flex items-center gap-2 text-sm text-ink-300">
              <input
                type="checkbox"
                checked={syncPortfolio}
                onChange={(e) => {
                  syncPortfolioTouched.current = true;
                  setSyncPortfolio(e.target.checked);
                }}
              />
              {t('spotScreen.syncPortfolio')}
            </label>
            {portfolioAlreadyCounted && (
              <p className="text-xs text-amber-400/90">{t('spotScreen.transferPortfolioAlreadyCounted')}</p>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-ink-700 px-4 py-2 text-sm text-ink-300"
            >
              {t('spotScreen.deleteCancel')}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-ink-950"
            >
              {t('spotScreen.transferSubmit')}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

function TransferFormHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="flex items-center justify-between border-b border-ink-800 px-4 py-3">
      <h2 className="text-base font-semibold text-ink-100">{title}</h2>
      <button type="button" onClick={onClose} className="rounded-md p-1 text-ink-400 hover:text-ink-100">
        <X size={18} />
      </button>
    </div>
  );
}