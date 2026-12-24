import { type ReactNode, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Search, X } from 'lucide-react';
import { formatMoney } from '@/types';
import AssetFilterPicker from '@/AssetFilterPicker';
import { STORAGE_TYPE_LABELS, storageTypeClass, type StorageLocationType } from '@/portfolioTypes';

export type PortfolioSummarySort = 'value' | 'name' | 'amount' | 'count' | 'change';
export type PortfolioValueFilter = 'all' | 'under100' | '100to1k' | '1kto10k' | 'over10k';
export type PortfolioChangeFilter = 'all' | 'up' | 'down' | 'up5' | 'down5';

const ALL_STORAGE_TYPES = Object.keys(STORAGE_TYPE_LABELS) as StorageLocationType[];

export function matchesValueFilter(
  value: number | null | undefined,
  filter: PortfolioValueFilter,
): boolean {
  if (filter === 'all') return true;
  if (value == null || !Number.isFinite(value)) return false;
  switch (filter) {
    case 'under100':
      return value < 100;
    case '100to1k':
      return value >= 100 && value < 1000;
    case '1kto10k':
      return value >= 1000 && value < 10_000;
    case 'over10k':
      return value >= 10_000;
    default:
      return true;
  }
}

export function matchesChangeFilter(
  change: number | undefined,
  filter: PortfolioChangeFilter,
): boolean {
  if (filter === 'all') return true;
  if (change == null || !Number.isFinite(change)) return false;
  switch (filter) {
    case 'up':
      return change > 0;
    case 'down':
      return change < 0;
    case 'up5':
      return change >= 5;
    case 'down5':
      return change <= -5;
    default:
      return true;
  }
}

export function formatChange24hPct(change: number | undefined): string {
  if (change == null || !Number.isFinite(change)) return '—';
  const sign = change > 0 ? '+' : '';
  return `${sign}${change.toFixed(2)}%`;
}

export function PortfolioSummaryFilterBar({
  query,
  onQueryChange,
  storageType,
  onStorageTypeChange,
  assetFilter,
  onAssetFilterChange,
  assetOptions,
  valueFilter,
  onValueFilterChange,
  changeFilter,
  onChangeFilterChange,
  sort,
  onSortChange,
  sortOptions,
  activeTypes,
  shown,
  total,
  onReset,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  storageType: StorageLocationType | 'all';
  onStorageTypeChange: (value: StorageLocationType | 'all') => void;
  assetFilter: string;
  onAssetFilterChange: (value: string) => void;
  assetOptions: string[];
  valueFilter: PortfolioValueFilter;
  onValueFilterChange: (value: PortfolioValueFilter) => void;
  changeFilter: PortfolioChangeFilter;
  onChangeFilterChange: (value: PortfolioChangeFilter) => void;
  sort: PortfolioSummarySort;
  onSortChange: (value: PortfolioSummarySort) => void;
  sortOptions: { value: PortfolioSummarySort; label: string }[];
  activeTypes: StorageLocationType[];
  shown: number;
  total: number;
  onReset?: () => void;
}) {
  const types = activeTypes.length > 0 ? activeTypes : ALL_STORAGE_TYPES;
  const hasExtraFilters = assetFilter !== 'all' || valueFilter !== 'all' || changeFilter !== 'all';

  const controlClass =
    'fluent-focus h-9 shrink-0 rounded-lg border border-ink-700 bg-ink-900 px-3 text-sm leading-none text-ink-200';

  return (
    <div className="mb-3 space-y-3 rounded-xl border border-ink-800 bg-ink-950/60 p-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
        <div className="relative min-w-0">
          <Search
            size={14}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-500"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Поиск…"
            className="fluent-focus h-9 w-full rounded-lg border border-ink-700 bg-ink-900 pl-8 pr-8 text-sm leading-none text-ink-100 placeholder:text-ink-600"
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              className="fluent-focus absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-500 hover:text-ink-300"
              aria-label="Очистить"
            >
              <X size={14} />
            </button>
          )}
        </div>
        <AssetFilterPicker
          value={assetFilter}
          onChange={onAssetFilterChange}
          options={assetOptions}
          allLabel="Все активы"
          allValue="all"
          searchPlaceholder="BTC, ETH…"
          triggerClassName="h-9 min-w-[8rem] max-w-[10rem] text-sm"
        />
        <select
          value={sort}
          onChange={(e) => onSortChange(e.target.value as PortfolioSummarySort)}
          className={`${controlClass} min-w-[10.5rem] sm:min-w-[11.5rem]`}
        >
          {sortOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={valueFilter}
          onChange={(e) => onValueFilterChange(e.target.value as PortfolioValueFilter)}
          className={`${controlClass} min-w-[9.5rem]`}
        >
          <option value="all">Любая стоимость</option>
          <option value="under100">до $100</option>
          <option value="100to1k">$100 – $1K</option>
          <option value="1kto10k">$1K – $10K</option>
          <option value="over10k">от $10K</option>
        </select>
        <select
          value={changeFilter}
          onChange={(e) => onChangeFilterChange(e.target.value as PortfolioChangeFilter)}
          className={`${controlClass} min-w-[11.5rem]`}
        >
          <option value="all">Любое изменение 24ч</option>
          <option value="up">В плюсе ↑</option>
          <option value="down">В минусе ↓</option>
          <option value="up5">Рост ≥ +5%</option>
          <option value="down5">Падение ≤ −5%</option>
        </select>
        {(query || storageType !== 'all' || hasExtraFilters) && onReset && (
          <button
            type="button"
            onClick={onReset}
            className="fluent-focus inline-flex h-9 shrink-0 items-center rounded-lg border border-ink-700 px-3 text-sm leading-none text-ink-400 transition hover:bg-ink-850 hover:text-ink-200"
          >
            Сбросить фильтры
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onStorageTypeChange('all')}
          className={`fluent-focus rounded-full px-3 py-1 text-xs font-medium transition ${
            storageType === 'all'
              ? 'bg-accent/15 text-accent ring-1 ring-accent/30'
              : 'border border-ink-700 text-ink-400 hover:bg-ink-850'
          }`}
        >
          Все типы
        </button>
        {types.map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => onStorageTypeChange(type)}
            className={`fluent-focus storage-type-pill rounded-full px-3 py-1 text-xs font-medium transition ${storageTypeClass(type)} ${
              storageType === type ? 'ring-1 ring-accent/40' : 'opacity-80 hover:opacity-100'
            }`}
          >
            {STORAGE_TYPE_LABELS[type]}
          </button>
        ))}
      </div>

      <p className="text-[11px] text-ink-500">
        Показано {shown} из {total}
        {(query || storageType !== 'all' || hasExtraFilters) &&
          shown !== total &&
          ' · фильтр активен'}
      </p>
    </div>
  );
}

export function matchesPortfolioQuery(query: string, ...parts: string[]): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return parts.some((part) => part.toLowerCase().includes(q));
}

export function sortPortfolioRows<T>(
  rows: T[],
  sort: PortfolioSummarySort,
  getters: {
    value: (row: T) => number | null;
    name: (row: T) => string;
    amount?: (row: T) => number;
    count?: (row: T) => number;
    change?: (row: T) => number | undefined;
  },
): T[] {
  const copy = [...rows];
  copy.sort((a, b) => {
    if (sort === 'value') {
      return (getters.value(b) ?? -1) - (getters.value(a) ?? -1);
    }
    if (sort === 'change' && getters.change) {
      return (getters.change(b) ?? -Infinity) - (getters.change(a) ?? -Infinity);
    }
    if (sort === 'amount' && getters.amount) {
      return getters.amount(b) - getters.amount(a);
    }
    if (sort === 'count' && getters.count) {
      return getters.count(b) - getters.count(a);
    }
    return getters.name(a).localeCompare(getters.name(b), 'ru');
  });
  return copy;
}

export function PortfolioShareBar({
  pct,
  tone = 'accent',
}: {
  pct: number | null;
  tone?: 'accent' | 'success' | 'warning';
}) {
  if (pct == null || !Number.isFinite(pct)) {
    return <div className="h-1.5 rounded-full bg-ink-800" />;
  }
  const width = Math.min(100, Math.max(0, pct));
  const toneClass =
    tone === 'success' ? 'bg-success' : tone === 'warning' ? 'bg-warning' : 'bg-accent';
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-ink-800">
        <div
          className={`h-full rounded-full transition-all ${toneClass}`}
          style={{ width: `${width}%` }}
        />
      </div>
      <span className="w-10 shrink-0 text-right text-[11px] tabular-nums text-ink-500">
        {width.toFixed(1)}%
      </span>
    </div>
  );
}

type ModalFrameProps = {
  title: string;
  subtitle: string;
  totalLabel: string;
  totalValue: string;
  meta: string;
  onClose: () => void;
  empty?: boolean;
  emptyText?: string;
  children: ReactNode;
};

export function PortfolioSummaryModalFrame({
  title,
  subtitle,
  totalLabel,
  totalValue,
  meta,
  onClose,
  empty,
  emptyText,
  children,
}: ModalFrameProps) {
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onEsc);
    };
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="relative flex max-h-[min(92vh,820px)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-ink-700 bg-ink-900 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="shrink-0 border-b border-ink-800 bg-ink-950/60 px-4 py-4 sm:px-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-ink-100 sm:text-lg">{title}</h2>
              <p className="mt-0.5 app-hint sm:text-sm">{subtitle}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="fluent-focus rounded-lg p-2 text-ink-400 transition hover:bg-ink-800 hover:text-ink-100"
              aria-label="Закрыть"
            >
              <X size={18} />
            </button>
          </div>

          {!empty && (
            <div className="mt-4 rounded-xl border border-accent/20 bg-accent/5 px-4 py-3">
              <p className="text-xs font-medium text-accent">{totalLabel}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-ink-100 sm:text-3xl">
                {totalValue}
              </p>
              <p className="mt-1 app-hint">{meta}</p>
            </div>
          )}
        </header>

        {empty ? (
          <div className="px-5 py-16 text-center app-hint-sm">{emptyText}</div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-4 sm:py-4">{children}</div>
        )}

        {!empty && (
          <footer className="shrink-0 border-t border-ink-800 px-4 py-3 sm:px-5">
            <button
              type="button"
              onClick={onClose}
              className="fluent-focus w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-ink-950 transition hover:bg-accent-strong sm:w-auto sm:px-6"
            >
              Закрыть
            </button>
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function portfolioMetaLine(parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' · ');
}

export function formatSharePct(value: number | null, total: number): number | null {
  if (value == null || total <= 0) return null;
  return (value / total) * 100;
}

export function PortfolioMetricChip({ label, value }: { label: string; value: string }) {
  return (
    <span className="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md border border-ink-700 bg-ink-850 px-2 text-xs leading-none">
      <span className="text-ink-500">{label}</span>
      <span className="font-medium tabular-nums text-ink-200">{value}</span>
    </span>
  );
}

export function portfolioTotalMeta(
  pricedCount: number,
  totalUsd: number,
  extras: string[],
): string {
  const base =
    pricedCount > 0
      ? `Оценка по CoinGecko · ${formatMoney(totalUsd)}`
      : 'Нет активов с известной ценой';
  return portfolioMetaLine([base, ...extras]);
}
