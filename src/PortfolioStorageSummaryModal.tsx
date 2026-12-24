import { useMemo, useState } from 'react';
import {
  type CryptoHolding,
  aggregateHoldingsByStorage,
  formatHoldingAmount,
  holdingValueUsd,
  STORAGE_TYPE_LABELS,
  storageTypeBadgeClass,
  storageNameClass,
  storageTypeClass,
  sumHoldingsUsd,
  type StorageLocationType,
} from '@/portfolioTypes';
import { getAssetChange24h, getAssetPrice } from '@/cryptoPrices';
import { formatMoney } from '@/types';
import {
  formatChange24hPct,
  formatSharePct,
  matchesChangeFilter,
  matchesPortfolioQuery,
  matchesValueFilter,
  PortfolioMetricChip,
  PortfolioShareBar,
  portfolioMetaLine,
  PortfolioSummaryFilterBar,
  PortfolioSummaryModalFrame,
  sortPortfolioRows,
  type PortfolioChangeFilter,
  type PortfolioSummarySort,
  type PortfolioValueFilter,
} from '@/portfolioSummaryUi';

type Props = {
  holdings: CryptoHolding[];
  prices: Map<string, number>;
  changes24h: Map<string, number>;
  lastUpdated: Date | null;
  onClose: () => void;
};

const STORAGE_ICONS: Record<StorageLocationType, string> = {
  exchange: '🏦',
  hot_wallet: '🔥',
  cold_wallet: '🧊',
  dex: '⚡',
  defi: '🌐',
  other: '📦',
};

const SORT_OPTIONS: { value: PortfolioSummarySort; label: string }[] = [
  { value: 'value', label: 'По стоимости ↓' },
  { value: 'count', label: 'По числу активов ↓' },
  { value: 'name', label: 'По названию A–Я' },
];

export default function PortfolioStorageSummaryModal({
  holdings,
  prices,
  changes24h,
  lastUpdated,
  onClose,
}: Props) {
  const [query, setQuery] = useState('');
  const [storageType, setStorageType] = useState<StorageLocationType | 'all'>('all');
  const [assetFilter, setAssetFilter] = useState('all');
  const [valueFilter, setValueFilter] = useState<PortfolioValueFilter>('all');
  const [changeFilter, setChangeFilter] = useState<PortfolioChangeFilter>('all');
  const [sort, setSort] = useState<PortfolioSummarySort>('value');

  const aggregated = useMemo(() => aggregateHoldingsByStorage(holdings), [holdings]);

  const priceFor = useMemo(() => (asset: string) => getAssetPrice(prices, asset), [prices]);

  const changeFor = useMemo(
    () => (asset: string) => getAssetChange24h(changes24h, asset),
    [changes24h],
  );

  const assetOptions = useMemo(() => {
    const set = new Set<string>();
    for (const row of aggregated) {
      for (const item of row.assets) set.add(item.asset);
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'ru'));
  }, [aggregated]);

  const allRows = useMemo(() => {
    return aggregated.map((row) => {
      const locationHoldings = holdings.filter(
        (h) => h.storageType === row.storageType && h.storageLabel === row.storageLabel,
      );
      const summary = sumHoldingsUsd(locationHoldings, priceFor);
      const value = summary.pricedCount > 0 ? summary.totalUsd : null;
      return { ...row, value, summary };
    });
  }, [aggregated, holdings, priceFor]);

  const activeTypes = useMemo(() => {
    const set = new Set<StorageLocationType>();
    for (const row of allRows) set.add(row.storageType);
    return [...set];
  }, [allRows]);

  const filteredRows = useMemo(() => {
    const filtered = allRows.filter((row) => {
      if (storageType !== 'all' && row.storageType !== storageType) return false;
      if (
        !matchesPortfolioQuery(
          query,
          row.storageLabel,
          STORAGE_TYPE_LABELS[row.storageType],
          ...row.assets.map((a) => a.asset),
        )
      ) {
        return false;
      }
      if (assetFilter !== 'all' && !row.assets.some((a) => a.asset === assetFilter)) return false;
      if (!matchesValueFilter(row.value, valueFilter)) return false;
      if (changeFilter !== 'all') {
        const hasMatchingAsset = row.assets.some((a) =>
          matchesChangeFilter(changeFor(a.asset), changeFilter),
        );
        if (!hasMatchingAsset) return false;
      }
      return true;
    });

    return sortPortfolioRows(filtered, sort, {
      value: (row) => row.value,
      name: (row) => row.storageLabel,
      count: (row) => row.assetCount,
    });
  }, [allRows, assetFilter, changeFilter, changeFor, query, sort, storageType, valueFilter]);

  const portfolioTotal = useMemo(() => sumHoldingsUsd(holdings, priceFor), [holdings, priceFor]);

  const filteredTotalUsd = useMemo(
    () => filteredRows.reduce((sum, row) => sum + (row.value ?? 0), 0),
    [filteredRows],
  );

  const hasFilter =
    query.trim() !== '' ||
    storageType !== 'all' ||
    assetFilter !== 'all' ||
    valueFilter !== 'all' ||
    changeFilter !== 'all';

  const meta = portfolioMetaLine([
    hasFilter
      ? `По фильтру · ${formatMoney(filteredTotalUsd)}`
      : portfolioTotal.pricedCount > 0
        ? `Оценка · ${formatMoney(portfolioTotal.totalUsd)}`
        : 'Нет активов с известной ценой',
    `${allRows.length} ${allRows.length === 1 ? 'место' : 'мест'}`,
    portfolioTotal.unpricedCount > 0 && `${portfolioTotal.unpricedCount} без цены`,
    lastUpdated &&
      `обновлено ${lastUpdated.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`,
  ]);

  return (
    <PortfolioSummaryModalFrame
      title="Сводка по местам хранения"
      subtitle="Что лежит на каждой бирже, кошельке или сервисе"
      totalLabel={hasFilter ? 'Итого по фильтру' : 'Итого портфель'}
      totalValue={
        hasFilter
          ? formatMoney(filteredTotalUsd)
          : portfolioTotal.pricedCount > 0
            ? formatMoney(portfolioTotal.totalUsd)
            : '—'
      }
      meta={meta}
      onClose={onClose}
      empty={allRows.length === 0}
      emptyText="Нет мест хранения для отображения"
    >
      <PortfolioSummaryFilterBar
        query={query}
        onQueryChange={setQuery}
        storageType={storageType}
        onStorageTypeChange={setStorageType}
        assetFilter={assetFilter}
        onAssetFilterChange={setAssetFilter}
        assetOptions={assetOptions}
        valueFilter={valueFilter}
        onValueFilterChange={setValueFilter}
        changeFilter={changeFilter}
        onChangeFilterChange={setChangeFilter}
        sort={sort}
        onSortChange={setSort}
        sortOptions={SORT_OPTIONS}
        activeTypes={activeTypes}
        shown={filteredRows.length}
        total={allRows.length}
        onReset={() => {
          setQuery('');
          setStorageType('all');
          setAssetFilter('all');
          setValueFilter('all');
          setChangeFilter('all');
        }}
      />

      {filteredRows.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-500">
          Ничего не найдено — измените фильтры
        </p>
      ) : (
        <ul className="space-y-3">
          {filteredRows.map((row, index) => {
            const key = `${row.storageType}:${row.storageLabel}`;
            const shareBase = hasFilter ? filteredTotalUsd : portfolioTotal.totalUsd;
            const sharePct = formatSharePct(row.value, shareBase);
            const visibleAssets = row.assets.filter((item) => {
              if (assetFilter !== 'all' && item.asset !== assetFilter) return false;
              if (
                changeFilter !== 'all' &&
                !matchesChangeFilter(changeFor(item.asset), changeFilter)
              ) {
                return false;
              }
              if (query.trim() && !matchesPortfolioQuery(query, item.asset)) return false;
              return true;
            });

            return (
              <li
                key={key}
                className={`rounded-xl border bg-ink-950/50 p-4 transition hover:border-ink-700 ${storageTypeClass(row.storageType)} border-ink-800`}
                style={{ borderLeftWidth: '3px' }}
              >
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center self-center rounded-lg bg-ink-900/80 text-lg leading-none"
                      aria-hidden
                    >
                      {STORAGE_ICONS[row.storageType]}
                    </span>
                    <div className="portfolio-summary-location flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <span className={`shrink-0 ${storageTypeBadgeClass(row.storageType)}`}>
                        {STORAGE_TYPE_LABELS[row.storageType]}
                      </span>
                      <span className={`min-w-0 truncate ${storageNameClass(row.storageType, row.storageLabel)}`}>
                        {row.storageLabel}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-semibold leading-tight tabular-nums text-ink-100">
                      {row.value != null ? formatMoney(row.value) : '—'}
                    </p>
                    <p className="mt-0.5 whitespace-nowrap text-[11px] leading-none text-ink-500">
                      #{index + 1} по стоимости
                    </p>
                  </div>
                </div>

                <div className="mt-3">
                  <PortfolioShareBar pct={sharePct} tone={index === 0 ? 'accent' : 'warning'} />
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  <PortfolioMetricChip label="Активов" value={String(row.assetCount)} />
                  <PortfolioMetricChip label="Записей" value={String(row.entryCount)} />
                  {row.summary.unpricedCount > 0 && (
                    <PortfolioMetricChip
                      label="Без цены"
                      value={String(row.summary.unpricedCount)}
                    />
                  )}
                </div>

                <ul className="mt-3 grid gap-1.5 border-t border-ink-800/80 pt-3 sm:grid-cols-2">
                  {visibleAssets.map((item) => {
                    const lineValue = holdingValueUsd(item.amount, priceFor(item.asset));
                    const change = changeFor(item.asset);
                    const changeClass =
                      change == null
                        ? 'text-ink-500'
                        : change >= 0
                          ? 'text-success'
                          : 'text-danger';
                    return (
                      <li
                        key={item.asset}
                        className="flex items-center justify-between gap-3 rounded-lg bg-ink-900/80 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold leading-tight text-success">
                            {item.asset}
                          </p>
                          {change != null && (
                            <p
                              className={`mt-0.5 whitespace-nowrap text-[11px] leading-none tabular-nums ${changeClass}`}
                            >
                              24ч {formatChange24hPct(change)}
                            </p>
                          )}
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="font-mono text-xs leading-tight tabular-nums text-ink-200">
                            {formatHoldingAmount(item.amount)}
                          </p>
                          {lineValue != null && (
                            <p className="mt-0.5 whitespace-nowrap text-[11px] leading-none tabular-nums text-ink-500">
                              {formatMoney(lineValue)}
                            </p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </PortfolioSummaryModalFrame>
  );
}
