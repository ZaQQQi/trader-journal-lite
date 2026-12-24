import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Loader2, Search, X, BookmarkPlus } from 'lucide-react';
import {
  STORAGE_TYPE_LABELS,
  STORAGE_PRESETS,
  PORTFOLIO_ASSETS,
  normalizeStorageLocationType,
  type StorageLocationType,
} from '@/portfolioTypes';
import { formatSizeInput } from '@/types';
import { searchCryptoAssets, type CryptoSearchResult } from '@/cryptoPrices';
import {
  addSavedStorageLocation,
  loadSavedStorageLocations,
  removeSavedStorageLocation,
  savedLocationsForType,
  supportsCustomStorageLocations,
  type SavedStorageLocation,
} from '@/useSavedStorageLocations';
import {
  type SpotPurchase,
  type SpotPurchaseInput,
  type SpotTransferInput,
  SPOT_DUST_EPS,
  buildTransferDraftFromPurchase,
  computeSpotLotState,
  formatMoney,
  formatPrice,
  formatSpotPnl,
  isSpotSale,
  pnlToneClass,
  spotAvailableAmount,
  spotBuyTransferDestinationLabels,
  spotGroupKey,
  spotInventoryGroupKey,
  spotProceeds,
  spotPurchaseEditIsDirty,
  spotSide,
  spotSourceLocationsForAsset,
  formatSpotAmount,
  formatSpotAmountInput,
} from '@/spotTypes';
import { roundHoldingAmount } from '@/portfolioTypes';
import { connectedWalletsForDex, dexLabelSupportsConnectedWallets } from '@/dexConnectedWallets';
import { usePreferences } from '@/PreferencesContext';

export type SpotSaveOptions = {
  syncPortfolio?: boolean;
};

type Props = {
  initial?: SpotPurchase | null;
  defaults?: Partial<SpotPurchaseInput> | null;
  maxSellAmount?: number;
  spotPurchases?: SpotPurchase[];
  onSave: (data: SpotPurchaseInput, id?: string, options?: SpotSaveOptions) => void;
  onClose: () => void;
  onTransferFromPurchase?: (draft: SpotTransferInput) => void;
};

const SELL_AMOUNT_FRACTIONS = [
  { label: '25%', fraction: 0.25 },
  { label: '50%', fraction: 0.5 },
  { label: '75%', fraction: 0.75 },
  { label: 'All', fraction: 1 },
] as const;

const DECIMAL_INPUT = /^\d*[.,]?\d*$/;
const TIME_INPUT = /^\d{0,2}(:\d{0,2}(:\d{0,2})?)?$/;
const SEARCH_DEBOUNCE_MS = 400;
const STORAGE_TYPES = Object.keys(STORAGE_TYPE_LABELS) as StorageLocationType[];

function parseDecimalInput(raw: string): number {
  const normalized = raw.trim().replace(',', '.');
  if (normalized === '' || normalized === '.') return 0;
  const n = parseFloat(normalized);
  return Number.isNaN(n) ? 0 : n;
}

function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function initialSourceFrom(
  initial?: SpotPurchase | null,
  defaults?: Partial<SpotPurchaseInput> | null,
): { storageType: StorageLocationType; storageLabel: string } {
  if (initial?.sourceStorageLabel?.trim()) {
    return {
      storageType: normalizeStorageLocationType(initial.sourceStorageType ?? initial.storageType),
      storageLabel: initial.sourceStorageLabel.trim(),
    };
  }
  if (defaults?.sourceStorageLabel?.trim()) {
    return {
      storageType: normalizeStorageLocationType(defaults.sourceStorageType ?? defaults.storageType),
      storageLabel: defaults.sourceStorageLabel.trim(),
    };
  }
  // При продаже из позиции «где куплено» = место этой позиции
  if (defaults?.side === 'sell' && defaults.storageLabel?.trim()) {
    return {
      storageType: normalizeStorageLocationType(defaults.storageType),
      storageLabel: defaults.storageLabel.trim(),
    };
  }
  if (initial && isSpotSale(initial)) {
    return {
      storageType: normalizeStorageLocationType(initial.storageType),
      storageLabel: initial.storageLabel.trim(),
    };
  }
  return {
    storageType: normalizeStorageLocationType(initial?.storageType ?? defaults?.storageType),
    storageLabel: (initial?.storageLabel ?? defaults?.storageLabel ?? '').trim(),
  };
}

export default function SpotPurchaseForm({
  initial,
  defaults,
  maxSellAmount,
  spotPurchases,
  onSave,
  onClose,
  onTransferFromPurchase,
}: Props) {
  const { t } = usePreferences();
  const [syncPortfolio, setSyncPortfolio] = useState(() => initial?.portfolioSynced ?? true);
  const [form, setForm] = useState<SpotPurchaseInput>(() => {
    const source = initialSourceFrom(initial, defaults);
    const side = initial ? spotSide(initial) : defaults?.side === 'sell' ? 'sell' : 'buy';
    return {
      asset: initial?.asset ?? defaults?.asset ?? '',
      purchaseDate: initial?.purchaseDate ?? defaults?.purchaseDate ?? todayIsoDate(),
      storageType: normalizeStorageLocationType(initial?.storageType ?? defaults?.storageType),
      storageLabel: initial?.storageLabel ?? defaults?.storageLabel ?? '',
      purchasePrice: initial?.purchasePrice ?? defaults?.purchasePrice ?? 0,
      amount: initial?.amount ?? defaults?.amount ?? 0,
      side,
      note: initial?.note ?? defaults?.note ?? '',
      dexWalletAddress: initial?.dexWalletAddress ?? defaults?.dexWalletAddress ?? '',
      purchaseTime: initial?.purchaseTime ?? '',
      sourceStorageType: side === 'sell' ? source.storageType : undefined,
      sourceStorageLabel: side === 'sell' ? source.storageLabel : undefined,
    };
  });
  const [amountInput, setAmountInput] = useState(() =>
    initial?.amount || defaults?.amount
      ? formatSpotAmountInput(initial?.amount ?? defaults?.amount ?? 0)
      : '',
  );
  const [priceInput, setPriceInput] = useState(() =>
    initial?.purchasePrice || defaults?.purchasePrice
      ? formatSizeInput(initial?.purchasePrice ?? defaults?.purchasePrice ?? 0)
      : '',
  );
  const [assetQuery, setAssetQuery] = useState(initial?.asset ?? defaults?.asset ?? '');
  const [assetSearchResults, setAssetSearchResults] = useState<CryptoSearchResult[]>([]);
  const [assetSearchLoading, setAssetSearchLoading] = useState(false);
  const [assetDropdownOpen, setAssetDropdownOpen] = useState(false);
  const [savedLocations, setSavedLocations] = useState<SavedStorageLocation[]>(() =>
    loadSavedStorageLocations(),
  );
  const [newLocationName, setNewLocationName] = useState('');
  const [locationError, setLocationError] = useState<string | null>(null);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchSeqRef = useRef(0);

  const assetQueryTrimmed = assetQuery.trim();
  const canSearchAssets = assetQueryTrimmed.length >= 2;
  const showAssetSearchPanel = assetDropdownOpen && canSearchAssets;
  const isSell = spotSide(form) === 'sell';
  const isEditBuy = Boolean(initial && spotSide(initial) === 'buy');
  const transferDraftAmount = useMemo(() => {
    if (!isEditBuy || !initial || !spotPurchases) return 0;
    return buildTransferDraftFromPurchase(initial, spotPurchases).amount;
  }, [isEditBuy, initial, spotPurchases]);
  const transferDisabled = transferDraftAmount <= SPOT_DUST_EPS;
  const movedDestinations = useMemo(() => {
    if (!isEditBuy || !initial || !spotPurchases) return [];
    return spotBuyTransferDestinationLabels(spotPurchases, initial);
  }, [isEditBuy, initial, spotPurchases]);
  const lockAssetOnly =
    !initial && Boolean(defaults?.asset?.trim()) && !defaults?.storageLabel?.trim();
  const lockAssetFields =
    !initial && Boolean(defaults?.asset?.trim() && defaults?.storageLabel?.trim());
  const sideLocked = Boolean(initial);
  const dexLabel = form.storageLabel.trim();
  const showDexWalletPicker =
    form.storageType === 'dex' && dexLabelSupportsConnectedWallets(dexLabel);
  const connectedDexWallets = useMemo(
    () => (showDexWalletPicker ? connectedWalletsForDex(dexLabel) : []),
    [showDexWalletPicker, dexLabel],
  );

  const assetSymbol = (form.asset || assetQuery).trim().toUpperCase();

  const resetFormFromInitial = () => {
    if (!initial) return;
    setForm({
      asset: initial.asset,
      purchaseDate: initial.purchaseDate,
      storageType: normalizeStorageLocationType(initial.storageType),
      storageLabel: initial.storageLabel,
      purchasePrice: initial.purchasePrice,
      amount: initial.amount,
      side: 'buy',
      note: initial.note ?? '',
      dexWalletAddress: initial.dexWalletAddress ?? '',
    });
    setAmountInput(formatSpotAmountInput(initial.amount));
    setPriceInput(formatSizeInput(initial.purchasePrice));
    setSyncPortfolio(initial.portfolioSynced ?? true);
    setAssetQuery(initial.asset);
  };

  const openTransferFromPurchase = () => {
    if (!initial || !onTransferFromPurchase || !spotPurchases || transferDisabled) return;
    if (spotPurchaseEditIsDirty(initial, form, syncPortfolio)) {
      const ok = window.confirm(t('spotScreen.transferFromPurchaseDirtyConfirm'));
      if (!ok) return;
      resetFormFromInitial();
    }
    onTransferFromPurchase(buildTransferDraftFromPurchase(initial, spotPurchases));
  };

  const sourceOptions = useMemo(() => {
    if (!isSell || !spotPurchases || !assetSymbol) return [];
    return spotSourceLocationsForAsset(spotPurchases, assetSymbol, initial?.id);
  }, [isSell, spotPurchases, assetSymbol, initial?.id]);

  useEffect(() => {
    if (!isSell || sourceOptions.length === 0) return;
    const currentLabel = form.sourceStorageLabel?.trim();
    const currentType = normalizeStorageLocationType(
      form.sourceStorageType ?? form.storageType,
    );
    const stillValid =
      currentLabel &&
      sourceOptions.some(
        (opt) => opt.storageLabel === currentLabel && opt.storageType === currentType,
      );
    if (stillValid) return;
    const pick = sourceOptions[0];
    setForm((f) => ({
      ...f,
      sourceStorageType: pick.storageType,
      sourceStorageLabel: pick.storageLabel,
    }));
  }, [
    isSell,
    sourceOptions,
    form.sourceStorageLabel,
    form.sourceStorageType,
    form.storageType,
  ]);

  const sellCap = useMemo(() => {
    if (!isSell) return undefined;
    const sourceLabel = form.sourceStorageLabel?.trim();
    if (spotPurchases && assetSymbol && sourceLabel) {
      return spotAvailableAmount(
        spotPurchases,
        spotGroupKey({
          asset: assetSymbol,
          storageType: normalizeStorageLocationType(form.sourceStorageType ?? form.storageType),
          storageLabel: sourceLabel,
        }),
        initial?.id,
      );
    }
    return maxSellAmount;
  }, [
    isSell,
    form.sourceStorageType,
    form.sourceStorageLabel,
    form.storageType,
    assetSymbol,
    spotPurchases,
    initial?.id,
    maxSellAmount,
  ]);

  function applySellAmount(amount: number) {
    const rounded = roundHoldingAmount(Math.max(0, amount));
    setForm((f) => ({ ...f, amount: rounded }));
    setAmountInput(rounded > 0 ? formatSpotAmountInput(rounded) : '');
  }

  function applySellFraction(fraction: number) {
    if (sellCap == null || sellCap <= 0) return;
    applySellAmount(fraction >= 1 ? sellCap : sellCap * fraction);
  }

  const dealPreview = useMemo(() => {
    const amount = form.amount;
    const price = form.purchasePrice;
    if (amount <= 0 || price <= 0) return null;

    const total = spotProceeds({ amount, purchasePrice: price });
    if (!isSell) return { total, realizedPnl: null as number | null, avgCost: null as number | null };

    const sourceLabel = form.sourceStorageLabel?.trim() || form.storageLabel.trim();
    if (!spotPurchases || !assetSymbol || !sourceLabel) {
      return { total, realizedPnl: null, avgCost: null };
    }

    const invKey = spotInventoryGroupKey({
      asset: assetSymbol,
      storageType: form.storageType,
      storageLabel: form.storageLabel,
      side: 'sell',
      sourceStorageType: form.sourceStorageType ?? form.storageType,
      sourceStorageLabel: sourceLabel,
    });
    const txs = spotPurchases.filter(
      (p) => spotInventoryGroupKey(p) === invKey && p.id !== initial?.id,
    );
    const state = computeSpotLotState(txs);
    const avgCost = state.amount > 1e-10 ? state.cost / state.amount : null;
    const realizedPnl = avgCost != null ? total - amount * avgCost : null;

    return { total, realizedPnl, avgCost };
  }, [
    form.amount,
    form.purchasePrice,
    form.storageType,
    form.storageLabel,
    form.sourceStorageType,
    form.sourceStorageLabel,
    assetSymbol,
    isSell,
    spotPurchases,
    initial?.id,
  ]);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  useEffect(() => {
    if (!canSearchAssets) {
      setAssetSearchResults([]);
      setAssetSearchLoading(false);
      return;
    }
    const query = assetQueryTrimmed;
    let cancelled = false;
    const seq = ++searchSeqRef.current;
    const timer = setTimeout(() => {
      setAssetSearchLoading(true);
      void searchCryptoAssets(query).then((results) => {
        if (cancelled || seq !== searchSeqRef.current) return;
        setAssetSearchResults(results);
        setAssetSearchLoading(false);
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [assetQueryTrimmed, canSearchAssets]);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (assetDropdownOpen) {
        setAssetDropdownOpen(false);
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [onClose, assetDropdownOpen]);

  function pickAsset(symbol: string) {
    const normalized = symbol.toUpperCase().trim();
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    setForm((f) => ({ ...f, asset: normalized }));
    setAssetQuery(normalized);
    setAssetSearchResults([]);
    setAssetDropdownOpen(false);
  }

  function setSide(next: 'buy' | 'sell') {
    if (sideLocked) return;
    setForm((f) => {
      if (next === 'sell') {
        const sourceLabel = f.sourceStorageLabel?.trim() || f.storageLabel.trim();
        return {
          ...f,
          side: 'sell',
          sourceStorageType: f.sourceStorageType ?? f.storageType,
          sourceStorageLabel: sourceLabel || undefined,
        };
      }
      return {
        ...f,
        side: 'buy',
        sourceStorageType: undefined,
        sourceStorageLabel: undefined,
      };
    });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const asset = (form.asset || assetQuery).trim().toUpperCase();
    if (!asset || form.amount <= 0 || form.purchasePrice <= 0 || !form.storageLabel.trim()) {
      window.alert(t('spotScreen.sellInvalidFields'));
      return;
    }
    if (isSell) {
      const sourceLabel = form.sourceStorageLabel?.trim();
      if (!sourceLabel) {
        window.alert(t('spotScreen.sellNeedSource'));
        return;
      }
      if (sellCap != null && form.amount > sellCap + 1e-10) {
        window.alert(
          t('spotScreen.sellTooMuch', {
            available: formatSpotAmount(sellCap),
          }),
        );
        return;
      }
    }
    onSave(
      {
        ...form,
        asset,
        storageLabel: form.storageLabel.trim(),
        side: isSell ? 'sell' : 'buy',
        note: form.note?.trim() || undefined,
        dexWalletAddress: form.dexWalletAddress?.trim() || undefined,
        sourceStorageType: isSell
          ? normalizeStorageLocationType(form.sourceStorageType ?? form.storageType)
          : undefined,
        sourceStorageLabel: isSell ? form.sourceStorageLabel?.trim() || undefined : undefined,
        purchaseTime:
          form.purchaseTime?.trim() && /^\d{2}:\d{2}(:\d{2})?$/.test(form.purchaseTime.trim())
            ? form.purchaseTime.trim()
            : undefined,
      },
      initial?.id,
      { syncPortfolio },
    );
  }

  const field =
    'w-full rounded-lg border border-ink-700 bg-ink-850 px-3.5 py-2.5 text-sm text-ink-100 placeholder:text-ink-500 outline-none transition focus:border-accent focus:bg-ink-800';
  const label = 'mb-1.5 block text-xs font-medium text-ink-400';
  const presets = STORAGE_PRESETS[form.storageType] ?? [];
  const canManageLocations = supportsCustomStorageLocations(form.storageType);
  const useFlexibleLocationPicker = canManageLocations;
  const savedForType = canManageLocations
    ? savedLocationsForType(savedLocations, form.storageType)
    : [];
  const selectedSaved = savedForType.find(
    (item) => item.label.toLowerCase() === form.storageLabel.trim().toLowerCase(),
  );

  function handleCreateLocation() {
    const label = newLocationName.trim() || form.storageLabel.trim();
    if (!label) {
      setLocationError('Введите название');
      return;
    }
    setLocationError(null);
    const next = addSavedStorageLocation(label, form.storageType);
    setSavedLocations(next);
    setForm((f) => ({ ...f, storageLabel: label, dexWalletAddress: '' }));
    setNewLocationName('');
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[250] flex items-end justify-center bg-ink-950/85 p-4 sm:items-center"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="isolate max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-ink-700 bg-ink-900 p-5 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-ink-100">
            {initial
              ? isSell
                ? 'Редактировать продажу'
                : 'Редактировать покупку'
              : isSell
                ? 'Spot-продажа'
                : 'Spot-покупка'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="fluent-focus rounded-lg p-1.5 text-ink-400 hover:bg-ink-800"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          {!sideLocked && (
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-ink-800 bg-ink-850 p-1">
              <button
                type="button"
                onClick={() => setSide('buy')}
                className={`rounded-md px-3 py-2 text-sm font-medium transition ${
                  !isSell ? 'bg-accent/15 text-accent' : 'text-ink-400 hover:text-ink-200'
                }`}
              >
                Покупка
              </button>
              <button
                type="button"
                onClick={() => setSide('sell')}
                className={`rounded-md px-3 py-2 text-sm font-medium transition ${
                  isSell ? 'bg-danger/15 text-danger' : 'text-ink-400 hover:text-ink-200'
                }`}
              >
                Продажа
              </button>
            </div>
          )}
          {isSell && !sideLocked ? (
            <p className="text-xs text-ink-500">
              Укажите, где продаёте и с какого места покупки списать остаток в Spot.
            </p>
          ) : null}

          <div>
            <label className={label}>Монета</label>
            <div className="relative">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500"
              />
              <input
                className={`${field} pl-9`}
                value={assetQuery}
                disabled={lockAssetFields || lockAssetOnly}
                onChange={(e) => {
                  setAssetQuery(e.target.value);
                  setForm((f) => ({ ...f, asset: '' }));
                  setAssetDropdownOpen(true);
                }}
                onFocus={() => setAssetDropdownOpen(true)}
                onBlur={() => {
                  blurTimerRef.current = setTimeout(() => {
                    setAssetDropdownOpen(false);
                    const sym = assetQuery.trim().toUpperCase();
                    if (/^[A-Z0-9.-]{2,15}$/.test(sym)) {
                      setForm((f) => ({ ...f, asset: sym }));
                    }
                  }, 150);
                }}
                placeholder="BTC, ETH…"
                autoComplete="off"
                autoFocus
              />
              {showAssetSearchPanel && (
                <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-20 overflow-hidden rounded-lg border border-ink-700 bg-ink-900 shadow-lg">
                  {assetSearchLoading ? (
                    <p className="flex items-center gap-2 px-3 py-2.5 text-xs text-ink-500">
                      <Loader2 size={12} className="animate-spin" /> Поиск…
                    </p>
                  ) : assetSearchResults.length === 0 ? (
                    <p className="px-3 py-2.5 text-xs text-ink-500">Ничего не найдено</p>
                  ) : (
                    <ul className="max-h-40 overflow-y-auto">
                      {assetSearchResults.map((r) => (
                        <li key={r.id}>
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => pickAsset(r.symbol)}
                            className="fluent-focus w-full px-3 py-2 text-left text-sm hover:bg-ink-850"
                          >
                            <span className="font-semibold text-success">{r.symbol}</span>
                            <span className="ml-2 text-xs text-ink-400">{r.name}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {!lockAssetFields &&
                !lockAssetOnly &&
                PORTFOLIO_ASSETS.slice(0, 8).map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => pickAsset(sym)}
                    className="fluent-focus rounded-md border border-ink-700 px-2 py-0.5 text-xs text-ink-300 hover:border-accent hover:text-accent"
                  >
                    {sym}
                  </button>
                ))}
            </div>
          </div>

          {lockAssetOnly && !isSell && (
            <p className="rounded-lg border border-accent/20 bg-accent/5 px-3 py-2 text-xs text-ink-300">
              Усреднение на другой площадке: выберите биржу или кошелёк — в списке появится новое
              место покупки.
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={label}>{isSell ? 'Дата продажи' : 'Дата покупки'}</label>
              <input
                type="date"
                className={field}
                value={form.purchaseDate}
                onChange={(e) => setForm((f) => ({ ...f, purchaseDate: e.target.value }))}
                required
              />
            </div>
            <div>
              <label className={label}>{t('spotScreen.purchaseTimeOptional')}</label>
              <input
                type="text"
                inputMode="numeric"
                placeholder="HH:mm"
                className={field}
                value={form.purchaseTime ?? ''}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (!TIME_INPUT.test(raw)) return;
                  setForm((f) => ({ ...f, purchaseTime: raw }));
                }}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={label}>{isSell ? 'Цена продажи, $' : 'Цена покупки, $'}</label>
              <input
                className={field}
                inputMode="decimal"
                value={priceInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw !== '' && !DECIMAL_INPUT.test(raw)) return;
                  setPriceInput(raw);
                  setForm((f) => ({ ...f, purchasePrice: parseDecimalInput(raw) }));
                }}
                onBlur={() => {
                  const parsed = parseDecimalInput(priceInput);
                  setForm((f) => ({ ...f, purchasePrice: parsed }));
                  setPriceInput(parsed > 0 ? formatSizeInput(parsed) : '');
                }}
                placeholder="0.00"
                required
              />
            </div>
            <div>
              <label className={label}>Количество</label>
              <input
                className={field}
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw !== '' && !DECIMAL_INPUT.test(raw)) return;
                  setAmountInput(raw);
                  setForm((f) => ({ ...f, amount: parseDecimalInput(raw) }));
                }}
                onBlur={() => {
                  const parsed = parseDecimalInput(amountInput);
                  setForm((f) => ({ ...f, amount: parsed }));
                  setAmountInput(parsed > 0 ? formatSpotAmountInput(parsed) : '');
                }}
                placeholder="0"
                required
              />
              {isSell && sellCap != null && sellCap > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {SELL_AMOUNT_FRACTIONS.map(({ label, fraction }) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => applySellFraction(fraction)}
                      className="fluent-focus rounded-md border border-ink-700 px-2 py-0.5 text-xs font-medium text-ink-300 transition hover:border-danger/40 hover:bg-danger/10 hover:text-danger"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {isSell && sellCap != null && (
                <p className="mt-1 app-hint">
                  Доступно с места покупки: {sellCap > 0 ? formatSpotAmountInput(sellCap) : '0'}
                  {form.amount > sellCap + 1e-10 && (
                    <span className="ml-2 text-danger">Превышает остаток</span>
                  )}
                </p>
              )}
            </div>
          </div>

          {dealPreview && (
            <div className="rounded-lg border border-ink-800 bg-ink-850/60 px-3 py-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span className="text-ink-400">
                  {isSell ? 'Сумма продажи' : 'Сумма покупки'}
                </span>
                <span className="font-semibold tabular-nums text-ink-100">
                  {formatMoney(dealPreview.total)}
                </span>
              </div>
              {isSell && dealPreview.realizedPnl != null && (
                <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <span className="text-ink-400">Результат сделки</span>
                  <span
                    className={`font-semibold tabular-nums ${pnlToneClass(dealPreview.realizedPnl)}`}
                  >
                    {formatSpotPnl(dealPreview.realizedPnl)}
                  </span>
                </div>
              )}
              {isSell && dealPreview.avgCost != null && (
                <p className="mt-1 text-[11px] text-ink-500">
                  Средняя цена входа: {formatPrice(dealPreview.avgCost)}
                </p>
              )}
            </div>
          )}

          <div>
            <label className={label}>{isSell ? 'Тип места продажи' : 'Тип места покупки'}</label>
            <div className="relative">
              <select
                className="fluent-focus w-full appearance-none rounded-lg border border-ink-700 bg-ink-850 py-2.5 pl-3 pr-9 text-sm text-ink-100 focus:border-accent"
                value={form.storageType}
                disabled={lockAssetFields}
                onChange={(e) => {
                  const type = e.target.value as StorageLocationType;
                  setForm((f) => ({
                    ...f,
                    storageType: type,
                    storageLabel: '',
                    dexWalletAddress: '',
                  }));
                  setLocationError(null);
                }}
              >
                {STORAGE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {STORAGE_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={16}
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-500"
              />
            </div>
          </div>

          <div>
            <label className={label}>
              {isSell ? 'Название места продажи' : 'Название места покупки'}
            </label>
            {useFlexibleLocationPicker ? (
              <>
                {savedForType.length > 0 && (
                  <div className="mb-2 flex items-end gap-2">
                    <div className="relative min-w-0 flex-1">
                      <select
                        className="fluent-focus w-full appearance-none rounded-lg border border-ink-700 bg-ink-850 py-2.5 pl-3 pr-9 text-sm text-ink-100 focus:border-accent"
                        value={selectedSaved?.id ?? ''}
                        disabled={lockAssetFields}
                        onChange={(e) => {
                          const item = savedForType.find((loc) => loc.id === e.target.value);
                          if (item) {
                            setForm((f) => ({
                              ...f,
                              storageLabel: item.label,
                              dexWalletAddress: '',
                            }));
                            setLocationError(null);
                          }
                        }}
                      >
                        <option value="" hidden />
                        {savedForType.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        size={16}
                        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-500"
                      />
                    </div>
                    {selectedSaved && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = removeSavedStorageLocation(selectedSaved.id);
                          setSavedLocations(next);
                          if (form.storageLabel === selectedSaved.label) {
                            setForm((f) => ({ ...f, storageLabel: '', dexWalletAddress: '' }));
                          }
                        }}
                        title="Удалить"
                        className="fluent-focus shrink-0 rounded-lg border border-ink-700 px-3 py-2.5 text-ink-500 transition hover:border-danger/30 hover:bg-danger/5 hover:text-danger"
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
                )}
                <input
                  className={field}
                  value={form.storageLabel}
                  disabled={lockAssetFields}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      storageLabel: e.target.value,
                      dexWalletAddress: '',
                    }))
                  }
                  placeholder={
                    form.storageType === 'dex'
                      ? 'Hyperliquid, OKX DEX…'
                      : form.storageType === 'exchange'
                        ? 'Binance, Bybit…'
                        : 'Название места'
                  }
                  required
                />
                <div className="mt-2 flex gap-2">
                  <input
                    className={`${field} min-w-0 flex-1`}
                    value={newLocationName}
                    disabled={lockAssetFields}
                    onChange={(e) => {
                      setNewLocationName(e.target.value);
                      setLocationError(null);
                    }}
                    placeholder={
                      form.storageType === 'dex'
                        ? 'Новый DEX…'
                        : form.storageType === 'exchange'
                          ? 'Новая биржа…'
                          : 'Сохранить новое место…'
                    }
                  />
                  <button
                    type="button"
                    disabled={lockAssetFields}
                    onClick={handleCreateLocation}
                    className="fluent-focus flex shrink-0 items-center gap-1.5 rounded-lg border border-ink-700 px-3 py-2.5 text-xs font-medium text-ink-300 transition hover:border-accent/40 hover:bg-ink-800 hover:text-accent"
                  >
                    <BookmarkPlus size={14} />
                    Создать
                  </button>
                </div>
                {(presets.length > 0 || savedForType.length > 0) && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {presets.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={lockAssetFields}
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            storageLabel: preset,
                            dexWalletAddress: '',
                          }))
                        }
                        className={`rounded-md px-2 py-1 text-xs transition ${
                          form.storageLabel === preset
                            ? 'bg-accent/15 text-accent'
                            : 'bg-ink-800 text-ink-400 hover:bg-ink-850 hover:text-ink-200'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                    {savedForType
                      .filter(
                        (item) =>
                          !presets.some(
                            (preset) => preset.toLowerCase() === item.label.toLowerCase(),
                          ),
                      )
                      .map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          disabled={lockAssetFields}
                          onClick={() =>
                            setForm((f) => ({
                              ...f,
                              storageLabel: item.label,
                              dexWalletAddress: '',
                            }))
                          }
                          className={`rounded-md px-2 py-1 text-xs transition ${
                            form.storageLabel === item.label
                              ? 'bg-accent/15 text-accent'
                              : 'bg-ink-800 text-ink-400 hover:bg-ink-850 hover:text-ink-200'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                  </div>
                )}
                {locationError && <p className="mt-1 text-xs text-danger">{locationError}</p>}
              </>
            ) : (
              <input
                className={field}
                value={form.storageLabel}
                disabled={lockAssetFields}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    storageLabel: e.target.value,
                    dexWalletAddress: '',
                  }))
                }
                placeholder="Название места"
                required
              />
            )}
          </div>

          {isSell && (
            <div>
              <label className={label}>Где куплено (списать остаток)</label>
              {sourceOptions.length > 0 ? (
                <div className="relative">
                  <select
                    className="fluent-focus w-full appearance-none rounded-lg border border-ink-700 bg-ink-850 py-2.5 pl-3 pr-9 text-sm text-ink-100 focus:border-accent"
                    value={
                      form.sourceStorageLabel
                        ? `${form.sourceStorageType ?? form.storageType}|${form.sourceStorageLabel}`
                        : ''
                    }
                    onChange={(e) => {
                      const [type, ...rest] = e.target.value.split('|');
                      const label = rest.join('|');
                      setForm((f) => ({
                        ...f,
                        sourceStorageType: normalizeStorageLocationType(type),
                        sourceStorageLabel: label,
                      }));
                    }}
                    required
                  >
                    <option value="" disabled>
                      Выберите место покупки
                    </option>
                    {sourceOptions.map((opt) => (
                      <option
                        key={`${opt.storageType}|${opt.storageLabel}`}
                        value={`${opt.storageType}|${opt.storageLabel}`}
                      >
                        {STORAGE_TYPE_LABELS[opt.storageType]} · {opt.storageLabel} (
                        {formatSpotAmount(opt.available)})
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={16}
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-500"
                  />
                </div>
              ) : (
                <p className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-xs text-danger">
                  Нет остатка Spot по этой монете. Сначала добавьте покупку.
                </p>
              )}
              <p className="mt-1 text-[11px] text-ink-500">
                Место продажи — где продали. «Где куплено» — с какого Spot-остатка списать монеты.
              </p>
            </div>
          )}

          {showDexWalletPicker && dexLabel && (
            <div>
              <label className={label}>
                Кошелёк DEX
                <span className="ml-1.5 font-normal text-ink-600">(необязательно)</span>
              </label>
              {connectedDexWallets.length > 0 ? (
                <div className="relative">
                  <select
                    className="fluent-focus w-full appearance-none rounded-lg border border-ink-700 bg-ink-850 py-2.5 pl-3 pr-9 text-sm text-ink-100 focus:border-accent"
                    value={form.dexWalletAddress ?? ''}
                    onChange={(e) => setForm((f) => ({ ...f, dexWalletAddress: e.target.value }))}
                  >
                    <option value="">— не указан —</option>
                    {connectedDexWallets.map((wallet) => (
                      <option key={wallet.id} value={wallet.address}>
                        {wallet.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={16}
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-500"
                  />
                </div>
              ) : (
                <p className="rounded-lg border border-ink-800 bg-ink-850 px-3 py-2 text-xs text-ink-500">
                  Нет кошельков для {form.storageLabel}. Добавьте их в разделе My Wallet.
                </p>
              )}
            </div>
          )}

          <div>
            <label className={label}>Заметка</label>
            <input
              className={field}
              value={form.note ?? ''}
              onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
              placeholder="Необязательно"
            />
          </div>

          {isEditBuy && onTransferFromPurchase && (
            <div className="rounded-lg border border-ink-800 bg-ink-850/40 px-3 py-3">
              {movedDestinations.length > 0 && (
                <p className="mb-2 text-xs text-ink-500">
                  {movedDestinations
                    .map((place) => t('spotScreen.movedToPlace', { place }))
                    .join(' · ')}
                </p>
              )}
              <button
                type="button"
                className="fluent-focus w-full rounded-lg border border-ink-700 bg-ink-800 py-2 text-sm font-medium text-ink-100 hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
                disabled={transferDisabled}
                title={transferDisabled ? t('spotScreen.transferFromPurchaseNothing') : undefined}
                onClick={openTransferFromPurchase}
              >
                {t('spotScreen.transferFromPurchase')}
              </button>
            </div>
          )}

          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-ink-800 bg-ink-850/40 px-3 py-3">
            <input
              type="checkbox"
              className="mt-0.5 accent-accent"
              checked={syncPortfolio}
              onChange={(e) => setSyncPortfolio(e.target.checked)}
            />
            <span>
              <span className="block text-sm font-medium text-ink-100">{t('spotScreen.syncPortfolio')}</span>
              <span className="mt-0.5 block text-xs text-ink-500">{t('spotScreen.syncPortfolioHint')}</span>
            </span>
          </label>

          <button
            type="submit"
            className="fluent-focus w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-ink-950 hover:bg-accent-strong disabled:opacity-50"
            disabled={
              (isSell && (!form.sourceStorageLabel?.trim() || sourceOptions.length === 0)) ||
              (isSell && sellCap != null && form.amount > sellCap + 1e-10)
            }
          >
            {initial ? 'Сохранить' : isSell ? 'Зафиксировать продажу' : 'Добавить'}
          </button>
        </form>
      </div>
    </div>,
    document.body,
  );
}
