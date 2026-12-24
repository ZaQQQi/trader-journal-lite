import { useMemo, useState } from 'react';
import {
  type CryptoHolding,
  aggregateHoldingsByAsset,
  countUniquePortfolioAssets,
  formatHoldingAmount,
  formatHoldingValue,
  holdingValueUsd,
  STORAGE_TYPE_LABELS,
  storageTypeBadgeClass,
  storageNameClass,
  sumHoldingsUsd,
  type StorageLocationType,
} from '@/portfolioTypes';
import { getAssetChange24h, getAssetPrice } from '@/cryptoPrices';
import { formatMoney, formatPrice } from '@/types';
import {
  formatChange24hPct,
  formatSharePct,
  matchesChangeFilter,
  matchesValueFilter,
  PortfolioMetricChip,
  PortfolioShareBar,
  portfolioMetaLine,
  PortfolioSummaryFilterBar,
  PortfolioSummaryModalFrame,
  portfolioTotalMeta,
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

const SORT_OPTIONS: { value: PortfolioSummarySort; label: string }[] = [
  { value: 'value', label: 'По стоимости ↓' },
  { value: 'change', label: 'По изменению 24ч ↓' },
  { value: 'name', label: 'По названию A–Я' },
  { value: 'amount', label: 'По количеству ↓' },
];

function resetFilters(setters: {
  setQuery: (v: string) => void;
  setStorageType: (v: StorageLocationType | 'all') => void;
  setAssetFilter: (v: string) => void;
  setValueFilter: (v: PortfolioValueFilter) => void;
  setChangeFilter: (v: PortfolioChangeFilter) => void;
}) {
  setters.setQuery('');
  setters.setStorageType('all');
  setters.setAssetFilter('all');
  setters.setValueFilter('all');
  setters.setChangeFilter('all');
}

export default function PortfolioAssetsSummaryModal({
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

  const aggregated = useMemo(() => aggregateHoldingsByAsset(holdings), [holdings]);

  const priceFor = useMemo(() => (asset: string) => getAssetPrice(prices, asset), [prices]);

  const changeFor = useMemo(
    () => (asset: string) => getAssetChange24h(changes24h, asset),
    [changes24h],
  );

  const assetOptions = useMemo(
    () => [...aggregated].map((row) => row.asset).sort((a, b) => a.localeCompare(b, 'ru')),
    [aggregated],
  );

  const allRows = useMemo(() => {
    return aggregated.map((row) => {
      const price = priceFor(row.asset);
      const value = holdingValueUsd(row.totalAmount, price);
      const change24h = changeFor(row.asset);
      return { ...row, price, value, change24h };
    });
  }, [aggregated, priceFor, changeFor]);

  const activeTypes = useMemo(() => {
    const set = new Set<StorageLocationType>();
    for (const row of allRows) {
      for (const loc of row.locations) set.add(loc.storageType);
    }
    return [...set];
  }, [allRows]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const mapped = allRows
      .map((row) => {
        if (assetFilter !== 'all' && row.asset !== assetFilter) return null;

        let locations = row.locations;
        if (storageType !== 'all') {
          locations = locations.filter((loc) => loc.storageType === storageType);
        }
        if (q) {
          const assetMatch = row.asset.toLowerCase().includes(q);
          if (!assetMatch) {
            locations = locations.filter(
              (loc) =>
                loc.storageLabel.toLowerCase().includes(q) ||
                STORAGE_TYPE_LABELS[loc.storageType].toLowerCase().includes(q),
            );
          }
        }
        if (locations.length === 0) return null;

        const filteredAmount = locations.reduce((sum, loc) => sum + loc.amount, 0);
        const value = holdingValueUsd(filteredAmount, row.price);
        if (!matchesValueFilter(value, valueFilter)) return null;
        if (!matchesChangeFilter(row.change24h, changeFilter)) return null;

        return { ...row, locations, totalAmount: filteredAmount, value };
      })
      .filter((row): row is NonNullable<typeof row> => row != null);

    return sortPortfolioRows(mapped, sort, {
      value: (row) => row.value,
      name: (row) => row.asset,
      amount: (row) => row.totalAmount,
      change: (row) => row.change24h,
    });
  }, [allRows, assetFilter, changeFilter, query, sort, storageType, valueFilter]);

  const totals = useMemo(() => sumHoldingsUsd(holdings, priceFor), [holdings, priceFor]);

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

  const assetCount = countUniquePortfolioAssets(holdings);
  const meta = portfolioMetaLine([
    hasFilter
      ? `По фильтру · ${formatMoney(filteredTotalUsd)}`
      : portfolioTotalMeta(totals.pricedCount, totals.totalUsd, []),
    `${assetCount} ${assetCount === 1 ? 'актив' : 'активов'}`,
    `${holdings.length} ${holdings.length === 1 ? 'запись' : 'записей'}`,
    lastUpdated &&
      `обновлено ${lastUpdated.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`,
  ]);

  return (
    <PortfolioSummaryModalFrame
      title="Сводка по активам"
      subtitle="Сколько каждой монеты и где она лежит"
      totalLabel={hasFilter ? 'Итого по фильтру' : 'Итого портфель'}
      totalValue={
        hasFilter
          ? formatMoney(filteredTotalUsd)
          : totals.pricedCount > 0
            ? formatMoney(totals.totalUsd)
            : '—'
      }
      meta={meta}
      onClose={onClose}
      empty={allRows.length === 0}
      emptyText="Нет активов для отображения"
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
        onReset={() =>
          resetFilters({
            setQuery,
            setStorageType,
            setAssetFilter,
            setValueFilter,
            setChangeFilter,
          })
        }
      />

      {filteredRows.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-500">
          Ничего не найдено — измените фильтры
        </p>
      ) : (
        <ul className="space-y-3">
          {filteredRows.map((row, index) => {
            const shareBase = hasFilter ? filteredTotalUsd : totals.totalUsd;
            const sharePct = formatSharePct(row.value, shareBase);
            const changeClass =
              row.change24h == null
                ? 'text-ink-500'
                : row.change24h >= 0
                  ? 'text-success'
                  : 'text-danger';
            return (
              <li
                key={row.asset}
                className="rounded-xl border border-ink-800 bg-ink-950/50 p-4 transition hover:border-ink-700"
              >
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-success/10 text-xs font-bold leading-none text-success">
                      {row.asset.slice(0, 3)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-base font-semibold leading-tight text-ink-100">
                        {row.asset}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs leading-snug text-ink-500">
                        <span className="whitespace-nowrap">
                          {formatHoldingAmount(row.totalAmount)}
                        </span>
                        {row.price != null && (
                          <>
                            <span className="text-ink-600" aria-hidden>
                              ·
                            </span>
                            <span className="whitespace-nowrap">{formatPrice(row.price)}</span>
                          </>
                        )}
                        {row.change24h != null && (
                          <>
                            <span className="text-ink-600" aria-hidden>
                              ·
                            </span>
                            <span className={`whitespace-nowrap ${changeClass}`}>
                              24ч {formatChange24hPct(row.change24h)}
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-semibold leading-tight tabular-nums text-ink-100">
                      {formatHoldingValue(row.totalAmount, row.price)}
                    </p>
                    <p className="mt-0.5 whitespace-nowrap text-[11px] leading-none text-ink-500">
                      #{index + 1} по стоимости
                    </p>
                  </div>
                </div>

                <div className="mt-3">
                  <PortfolioShareBar pct={sharePct} tone={index === 0 ? 'accent' : 'success'} />
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  <PortfolioMetricChip label="Мест" value={String(row.locations.length)} />
                  {sharePct != null && (
                    <PortfolioMetricChip label="Доля" value={`${sharePct.toFixed(1)}%`} />
                  )}
                  {row.change24h != null && (
                    <PortfolioMetricChip label="24ч" value={formatChange24hPct(row.change24h)} />
                  )}
                </div>

                <ul className="mt-3 space-y-2 border-t border-ink-800/80 pt-3">
                  {row.locations.map((loc) => (
                    <li
                      key={`${loc.storageType}:${loc.storageLabel}`}
                      className="flex items-center justify-between gap-3 rounded-lg bg-ink-900/80 px-3 py-2"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <span className={`shrink-0 ${storageTypeBadgeClass(loc.storageType)}`}>
                          {STORAGE_TYPE_LABELS[loc.storageType]}
                        </span>
                        <span className={`min-w-0 truncate ${storageNameClass(loc.storageType, loc.storageLabel)}`}>
                          {loc.storageLabel}
                        </span>
                      </div>
                      <span className="font-mono text-sm tabular-nums text-ink-200">
                        {formatHoldingAmount(loc.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </PortfolioSummaryModalFrame>
  );
}
