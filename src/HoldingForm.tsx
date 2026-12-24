import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookmarkPlus, ChevronDown, Loader2, Search, Trash2, X } from 'lucide-react';
import {
  type CryptoHolding,
  type CryptoHoldingInput,
  type StorageLocationType,
  STORAGE_TYPE_LABELS,
  STORAGE_PRESETS,
  PORTFOLIO_ASSETS,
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

type Props = {
  initial?: CryptoHolding | null;
  onSave: (data: CryptoHoldingInput, id?: string) => void;
  onDelete?: (id: string) => void;
  onClose: () => void;
};

const DECIMAL_INPUT = /^\d*[.,]?\d*$/;
const SEARCH_DEBOUNCE_MS = 400;

function parseDecimalInput(raw: string): number {
  const normalized = raw.trim().replace(',', '.');
  if (normalized === '' || normalized === '.') return 0;
  const n = parseFloat(normalized);
  return Number.isNaN(n) ? 0 : n;
}

function isExactPopularAsset(value: string): boolean {
  return PORTFOLIO_ASSETS.includes(value.toUpperCase().trim());
}

const STORAGE_TYPES = Object.keys(STORAGE_TYPE_LABELS) as StorageLocationType[];

export default function HoldingForm({ initial, onSave, onDelete, onClose }: Props) {
  const [form, setForm] = useState<CryptoHoldingInput>(() => ({
    asset: initial?.asset ?? '',
    amount: initial?.amount ?? 0,
    storageType: initial?.storageType ?? 'exchange',
    storageLabel: initial?.storageLabel ?? '',
    note: initial?.note ?? '',
  }));
  const [amountInput, setAmountInput] = useState(() =>
    initial?.amount ? formatSizeInput(initial.amount) : '',
  );
  const [assetQuery, setAssetQuery] = useState(initial?.asset ?? '');
  const [assetSearchResults, setAssetSearchResults] = useState<CryptoSearchResult[]>([]);
  const [assetSearchLoading, setAssetSearchLoading] = useState(false);
  const [assetDropdownOpen, setAssetDropdownOpen] = useState(false);
  const [savedLocations, setSavedLocations] = useState<SavedStorageLocation[]>(() =>
    loadSavedStorageLocations(),
  );
  const [newLocationName, setNewLocationName] = useState('');
  const [locationError, setLocationError] = useState<string | null>(null);
  const assetInputRef = useRef<HTMLInputElement>(null);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchSeqRef = useRef(0);

  const assetQueryTrimmed = assetQuery.trim();
  const assetSelected = form.asset.trim().length > 0;
  const canSearchAssets = assetQueryTrimmed.length >= 2;
  const showAssetSearchPanel = assetDropdownOpen && canSearchAssets;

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

  useEffect(
    () => () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    },
    [],
  );

  function pickAsset(symbol: string) {
    const normalized = symbol.toUpperCase().trim();
    if (blurTimerRef.current) {
      clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    setForm((f) => ({ ...f, asset: normalized }));
    setAssetQuery(normalized);
    setAssetSearchResults([]);
    setAssetSearchLoading(false);
    setAssetDropdownOpen(false);
  }

  function handleAmountChange(raw: string) {
    if (raw !== '' && !DECIMAL_INPUT.test(raw)) return;
    setAmountInput(raw);
    setForm((f) => ({ ...f, amount: parseDecimalInput(raw) }));
  }

  function handleAmountBlur() {
    const parsed = parseDecimalInput(amountInput);
    setForm((f) => ({ ...f, amount: parsed }));
    setAmountInput(parsed > 0 ? formatSizeInput(parsed) : '');
  }

  function handleAssetFocus() {
    if (blurTimerRef.current) {
      clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    setAssetDropdownOpen(true);
  }

  function handleAssetBlur() {
    blurTimerRef.current = setTimeout(() => {
      setAssetDropdownOpen(false);
    }, 150);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const asset = (form.asset || assetQuery).trim().toUpperCase();
    if (!asset || form.amount <= 0 || !form.storageLabel.trim()) return;
    onSave(
      {
        ...form,
        asset,
        storageLabel: form.storageLabel.trim(),
        note: form.note?.trim() || undefined,
      },
      initial?.id,
    );
  }

  function handleCreateLocation() {
    if (!supportsCustomStorageLocations(form.storageType)) return;
    const label = newLocationName.trim() || form.storageLabel.trim();
    if (!label) {
      setLocationError('Введите название места хранения');
      return;
    }
    setLocationError(null);
    const next = addSavedStorageLocation(label, form.storageType);
    setSavedLocations(next);
    setForm((f) => ({ ...f, storageLabel: label }));
    setNewLocationName('');
  }

  function handleRemoveLocation(id: string) {
    setSavedLocations(removeSavedStorageLocation(id));
  }

  function setStorageType(type: StorageLocationType) {
    setForm((f) => ({
      ...f,
      storageType: type,
      storageLabel:
        type === 'exchange'
          ? STORAGE_PRESETS.exchange.includes(f.storageLabel)
            ? f.storageLabel
            : ''
          : f.storageLabel,
    }));
    setLocationError(null);
    setNewLocationName('');
  }

  const field =
    'w-full rounded-lg border border-ink-700 bg-ink-850 px-3.5 py-2.5 text-sm text-ink-100 placeholder:text-ink-500 outline-none transition focus:border-accent focus:bg-ink-800';
  const label = 'mb-1.5 block text-xs font-medium text-ink-400';
  const presets = STORAGE_PRESETS[form.storageType];
  const canManageLocations = supportsCustomStorageLocations(form.storageType);
  const usePresetList = form.storageType === 'exchange' && presets.length > 0;
  const savedForType = canManageLocations
    ? savedLocationsForType(savedLocations, form.storageType)
    : [];
  const selectedSaved = savedForType.find(
    (item) => item.label.toLowerCase() === form.storageLabel.trim().toLowerCase(),
  );

  const storageSelectClass =
    'fluent-focus w-full appearance-none rounded-lg border border-ink-700 bg-ink-850 py-2.5 pl-3 pr-9 text-sm text-ink-100 outline-none transition focus:border-accent';

  function renderStorageChevron() {
    return (
      <ChevronDown
        size={16}
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-500"
      />
    );
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[250] flex items-end justify-center bg-ink-950/85 p-4 sm:items-center"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="isolate w-full max-w-md rounded-xl border border-ink-700 bg-ink-900 p-5 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-ink-100">
            {initial ? 'Редактировать запись' : 'Добавить крипту'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="fluent-focus rounded-lg p-1.5 text-ink-400 transition hover:bg-ink-800 hover:text-ink-200"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className={label}>Актив</label>
            <div className="relative">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-ink-500"
              />
              <input
                ref={assetInputRef}
                className={`${field} pl-9 pr-9`}
                value={assetQuery}
                onChange={(e) => {
                  const next = e.target.value;
                  setAssetQuery(next);
                  setForm((f) => ({ ...f, asset: '' }));
                  setAssetDropdownOpen(true);
                }}
                onFocus={handleAssetFocus}
                onBlur={handleAssetBlur}
                placeholder="BTC, ETH или название монеты…"
                autoComplete="off"
                spellCheck={false}
                autoFocus
              />
              {assetSearchLoading && showAssetSearchPanel && (
                <Loader2
                  size={14}
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-ink-500"
                />
              )}

              {showAssetSearchPanel && (
                <div
                  className="absolute left-0 right-0 top-[calc(100%+4px)] z-20 overflow-hidden rounded-lg border border-ink-700 bg-ink-900 shadow-lg"
                  onMouseDown={(e) => e.preventDefault()}
                >
                  {assetSearchLoading && assetSearchResults.length === 0 ? (
                    <p className="px-3 py-2.5 text-xs text-ink-500">Поиск…</p>
                  ) : assetSearchResults.length === 0 ? (
                    <p className="px-3 py-2.5 text-xs text-ink-500">
                      {isExactPopularAsset(assetQueryTrimmed)
                        ? 'Выберите монету кнопкой выше или введите полное название'
                        : 'Ничего не найдено'}
                    </p>
                  ) : (
                    <ul className="max-h-48 overflow-y-auto">
                      {assetSearchResults.map((result) => (
                        <li key={result.id}>
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => pickAsset(result.symbol)}
                            className="fluent-focus flex w-full items-center gap-2.5 px-3 py-2 text-left transition hover:bg-ink-850"
                          >
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink-800 text-[9px] font-bold text-ink-400">
                              {result.symbol.slice(0, 2)}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="font-semibold text-success">{result.symbol}</span>
                              <span className="ml-2 truncate text-xs text-ink-400">
                                {result.name}
                              </span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {assetSelected && (
              <p className="mt-1.5 text-[11px] text-success">Выбрано: {form.asset}</p>
            )}

            <div className="mt-2 flex flex-wrap gap-1.5">
              {PORTFOLIO_ASSETS.slice(0, 6).map((a) => (
                <button
                  key={a}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pickAsset(a)}
                  className={`rounded-md px-2 py-1 text-xs transition ${
                    form.asset === a
                      ? 'bg-accent/15 text-accent'
                      : 'bg-ink-800 text-ink-400 hover:bg-ink-850 hover:text-ink-200'
                  }`}
                >
                  {a}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className={label}>Количество</label>
            <input
              className={field}
              value={amountInput}
              onChange={(e) => handleAmountChange(e.target.value)}
              onBlur={handleAmountBlur}
              placeholder="0.5"
              inputMode="decimal"
            />
          </div>

          <div>
            <label className={label}>Тип хранения</label>
            <div className="flex flex-wrap gap-1.5">
              {STORAGE_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setStorageType(type)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    form.storageType === type
                      ? 'bg-accent text-ink-950'
                      : 'border border-ink-700 text-ink-400 hover:border-ink-600 hover:text-ink-200'
                  }`}
                >
                  {STORAGE_TYPE_LABELS[type]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className={label}>Название</label>
            <p className="mb-2 text-[11px] leading-snug text-ink-500">
              Имя кошелька, биржи или сервиса. Меняется только эта запись — другие активы на том же
              кошельке не затрагиваются.
            </p>

            {usePresetList ? (
              <div className="relative">
                <select
                  value={presets.includes(form.storageLabel) ? form.storageLabel : ''}
                  onChange={(e) => {
                    setForm((f) => ({ ...f, storageLabel: e.target.value }));
                    setLocationError(null);
                  }}
                  className={storageSelectClass}
                >
                  <option value="" hidden />
                  {presets.map((preset) => (
                    <option key={preset} value={preset}>
                      {preset}
                    </option>
                  ))}
                </select>
                {renderStorageChevron()}
              </div>
            ) : (
              <>
                {canManageLocations && savedForType.length > 0 && (
                  <div className="mb-2 flex items-end gap-2">
                    <div className="relative min-w-0 flex-1">
                      <select
                        value={selectedSaved?.id ?? ''}
                        onChange={(e) => {
                          const item = savedForType.find((loc) => loc.id === e.target.value);
                          if (item) {
                            setForm((f) => ({ ...f, storageLabel: item.label }));
                            setLocationError(null);
                          }
                        }}
                        className={storageSelectClass}
                      >
                        <option value="" hidden />
                        {savedForType.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                      {renderStorageChevron()}
                    </div>
                    {selectedSaved && (
                      <button
                        type="button"
                        onClick={() => handleRemoveLocation(selectedSaved.id)}
                        title="Удалить кошелёк"
                        className="fluent-focus shrink-0 rounded-lg border border-ink-700 px-3 py-2.5 text-ink-500 transition hover:border-danger/30 hover:bg-danger/5 hover:text-danger"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                )}

                <input
                  className={field}
                  value={form.storageLabel}
                  onChange={(e) => {
                    setForm((f) => ({ ...f, storageLabel: e.target.value }));
                    setLocationError(null);
                  }}
                  placeholder={
                    form.storageType === 'hot_wallet'
                      ? 'MetaMask, Trust Wallet…'
                      : form.storageType === 'cold_wallet'
                        ? 'Ledger, Trezor…'
                        : form.storageType === 'dex'
                          ? 'Hyperliquid, Aster…'
                          : 'Название места хранения'
                  }
                />

                {canManageLocations && (
                  <div className="mt-2 flex gap-2">
                    <input
                      className={`${field} min-w-0 flex-1`}
                      value={newLocationName}
                      onChange={(e) => {
                        setNewLocationName(e.target.value);
                        setLocationError(null);
                      }}
                      placeholder={
                        form.storageType === 'dex'
                          ? 'Название нового DEX'
                          : 'Название нового кошелька'
                      }
                    />
                    <button
                      type="button"
                      onClick={handleCreateLocation}
                      className="fluent-focus flex shrink-0 items-center gap-1.5 rounded-lg border border-ink-700 px-3 py-2.5 text-xs font-medium text-ink-300 transition hover:border-accent/40 hover:bg-ink-800 hover:text-accent"
                    >
                      <BookmarkPlus size={14} />
                      Создать
                    </button>
                  </div>
                )}
              </>
            )}

            {locationError && <p className="mt-1.5 text-xs text-danger">{locationError}</p>}

            {!usePresetList &&
              (presets.length > 0 || (canManageLocations && savedForType.length > 0)) && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {presets.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, storageLabel: preset }))}
                      className={`rounded-md px-2 py-1 text-xs transition ${
                        form.storageLabel === preset
                          ? 'bg-accent/15 text-accent'
                          : 'bg-ink-800 text-ink-400 hover:bg-ink-850 hover:text-ink-200'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                  {canManageLocations &&
                    savedForType.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, storageLabel: item.label }))}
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
          </div>

          <div>
            <label className={label}>Заметка (необязательно)</label>
            <textarea
              className={`${field} min-h-[72px] resize-y`}
              value={form.note ?? ''}
              onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
              placeholder="Адрес кошелька, комментарий…"
            />
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {initial && onDelete ? (
              <button
                type="button"
                onClick={() => {
                  const ok = window.confirm(
                    `Удалить ${initial.asset} с «${initial.storageLabel}» из портфеля?`,
                  );
                  if (!ok) return;
                  onDelete(initial.id);
                  onClose();
                }}
                className="fluent-focus inline-flex items-center gap-1.5 rounded-lg border border-danger/40 px-4 py-2.5 text-sm font-medium text-danger transition hover:bg-danger/10"
              >
                <Trash2 size={14} />
                Удалить
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="fluent-focus flex-1 rounded-lg border border-ink-700 px-4 py-2.5 text-sm text-ink-300 transition hover:bg-ink-800"
            >
              Отмена
            </button>
            <button
              type="submit"
              className="fluent-focus flex-1 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-ink-950 transition hover:bg-accent-strong active:scale-[0.98]"
            >
              {initial ? 'Сохранить' : 'Добавить'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
