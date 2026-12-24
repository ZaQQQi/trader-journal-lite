import { memo, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Filter, Pencil, Trash2, X } from 'lucide-react';
import {
  type AssetAggregate,
  type CryptoHolding,
  STORAGE_TYPE_LABELS,
  aggregateHoldingsByAsset,
  canonicalPortfolioAsset,
  compareStorageLocationEntries,
  formatHoldingAmount,
  holdingValueUsd,
  roundHoldingAmount,
  storageLocationKey,
  storageTypeClass,
  type StorageLocationType,
} from '@/portfolioTypes';
import { formatPrice } from '@/types';
import { getAssetPrice } from '@/cryptoPrices';
import { useMediaQuery } from '@/useMediaQuery';
import AssetFilterPicker from '@/AssetFilterPicker';
import { useVirtualListWindow, VIRTUAL_LIST_THRESHOLD } from '@/useVirtualListWindow';

type Props = {
  holdings: CryptoHolding[];
  prices: Map<string, number>;
  onEdit: (holding: CryptoHolding) => void;
  onDelete: (id: string) => void;
  storageTypeFilter?: StorageLocationType | null;
  onStorageTypeFilterChange?: (type: StorageLocationType | null) => void;
  locationFilter?: string;
  onLocationFilterChange?: (locationKey: string) => void;
};

type SortKey = 'asset' | 'locations' | 'types' | 'amount' | 'price' | 'value' | 'note';
type SortDir = 'asc' | 'desc';

type HoldingAggregateRow = AssetAggregate & {
  notes: string[];
  sourceHoldings: CryptoHolding[];
};

const DEFAULT_SORT_DIR: Record<SortKey, SortDir> = {
  asset: 'asc',
  locations: 'asc',
  types: 'asc',
  amount: 'desc',
  price: 'desc',
  value: 'desc',
  note: 'asc',
};

function compareNullableNumber(a: number | null, b: number | null, dir: SortDir): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  const cmp = a - b;
  return dir === 'asc' ? cmp : -cmp;
}

function formatLocationOption(h: Pick<CryptoHolding, 'storageType' | 'storageLabel'>): string {
  return `${STORAGE_TYPE_LABELS[h.storageType]} · ${h.storageLabel}`;
}

function formatHoldingValue(amount: number, price?: number): string {
  const value = holdingValueUsd(amount, price);
  if (value == null) return '—';
  return `$${value.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function storageBadge(type: StorageLocationType) {
  return (
    <span
      className={`${storageTypeClass(type)} rounded-md border border-ink-700 bg-transparent px-2 py-0.5 text-[11px] shadow-none`}
    >
      {STORAGE_TYPE_LABELS[type]}
    </span>
  );
}

function rowLocationLabel(row: HoldingAggregateRow): string {
  return row.locations
    .map((loc) => `${loc.storageLabel} (${formatHoldingAmount(loc.amount)})`)
    .join(' · ');
}

function rowTypeLabel(row: HoldingAggregateRow): string {
  return [...new Set(row.locations.map((loc) => STORAGE_TYPE_LABELS[loc.storageType]))].join(' · ');
}

function rowNoteLabel(row: HoldingAggregateRow): string {
  return row.notes.join(' · ');
}

const HoldingDesktopRow = memo(function HoldingDesktopRow({
  row,
  price,
  onEdit,
  onDelete,
  onLocationClick,
  onTypeClick,
}: {
  row: HoldingAggregateRow;
  price: number | undefined;
  onEdit: (row: HoldingAggregateRow) => void;
  onDelete: (row: HoldingAggregateRow) => void;
  onLocationClick: (key: string) => void;
  onTypeClick: (type: StorageLocationType) => void;
}) {
  return (
    <tr className="holdings-row border-b border-ink-800/80 last:border-0 hover:bg-ink-850/50">
      <td className="px-4 py-3 align-top">
        <div className="font-semibold text-success">{row.asset}</div>
        <div className="mt-1 text-[11px] text-ink-600">
          {row.locationCount} мест{row.locationCount === 1 ? 'о' : ''}
        </div>
      </td>
      <td className="px-3 py-3 align-top">
        <div className="flex flex-col items-start gap-1">
          {row.locations.map((loc) => (
            <button
              type="button"
              key={`${loc.storageType}:${loc.storageLabel}`}
              onClick={() => onLocationClick(storageLocationKey(loc))}
              className={`${storageTypeClass(loc.storageType)} rounded-md border border-ink-700 bg-transparent px-2 py-0.5 text-left text-xs shadow-none`}
            >
              {loc.storageLabel}
            </button>
          ))}
        </div>
      </td>
      <td className="px-3 py-3 align-top">
        <div className="flex flex-col items-end gap-1 font-mono text-xs text-ink-200">
          {row.locations.map((loc) => (
            <span
              key={`${loc.storageType}:${loc.storageLabel}:amt`}
              className="leading-[22px]"
              title={`${loc.storageLabel}: ${formatHoldingAmount(loc.amount)}`}
            >
              {formatHoldingAmount(loc.amount)}
            </span>
          ))}
        </div>
      </td>
      <td className="px-3 py-3 align-top">
        <div className="flex flex-col items-start gap-1">
          {[...new Set(row.locations.map((loc) => loc.storageType))].map((type) => (
            <button
              type="button"
              key={type}
              className="bg-transparent p-0 text-[11px] text-left"
              onClick={() => onTypeClick(type)}
            >
              {storageBadge(type)}
            </button>
          ))}
        </div>
      </td>
      <td className="px-3 py-3 text-right font-mono text-sm text-ink-200 align-top">
        {formatHoldingAmount(row.totalAmount)}
      </td>
      <td className="px-3 py-3 text-right text-sm text-ink-400 align-top">
        {price != null ? formatPrice(price) : '—'}
      </td>
      <td className="px-3 py-3 text-right text-sm font-medium text-ink-100 align-top">
        {formatHoldingValue(row.totalAmount, price)}
      </td>
      <td className="max-w-[220px] px-3 py-3 text-xs text-ink-500 align-top" title={rowNoteLabel(row) || undefined}>
        {row.notes.length > 0 ? row.notes.join(' · ') : '—'}
      </td>
      <td className="px-3 py-3 align-top">
        <div className="flex justify-end gap-1">
          <button
            type="button"
            onClick={() => onEdit(row)}
            className="fluent-focus rounded-md p-1.5 text-ink-400 hover:bg-ink-800 hover:text-accent"
            title="Редактировать"
          >
            <Pencil size={14} />
          </button>
          <button
            type="button"
            onClick={() => onDelete(row)}
            className="fluent-focus rounded-md p-1.5 text-ink-400 hover:bg-danger/10 hover:text-danger"
            title="Удалить"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </td>
    </tr>
  );
});

const HoldingMobileRow = memo(function HoldingMobileRow({
  row,
  price,
  onEdit,
  onDelete,
  onLocationClick,
  onTypeClick,
}: {
  row: HoldingAggregateRow;
  price: number | undefined;
  onEdit: (row: HoldingAggregateRow) => void;
  onDelete: (row: HoldingAggregateRow) => void;
  onLocationClick: (key: string) => void;
  onTypeClick: (type: StorageLocationType) => void;
}) {
  const value = holdingValueUsd(row.totalAmount, price);
  return (
    <div className="holdings-mobile-row holdings-row p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-base font-semibold text-success">{row.asset}</span>
          </div>
          <div className="mt-2 flex flex-col items-start gap-1">
            {row.locations.map((loc) => (
              <button
                type="button"
                key={`${loc.storageType}:${loc.storageLabel}`}
                onClick={() => onLocationClick(storageLocationKey(loc))}
                className={`${storageTypeClass(loc.storageType)} inline-flex items-center gap-2 rounded-md border border-ink-700 bg-transparent px-2 py-0.5 text-left text-xs shadow-none`}
              >
                <span>{loc.storageLabel}</span>
                <span className="font-mono text-ink-300">{formatHoldingAmount(loc.amount)}</span>
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-col items-start gap-1">
            {[...new Set(row.locations.map((loc) => loc.storageType))].map((type) => (
              <button
                type="button"
                key={type}
                className="bg-transparent p-0 text-[11px] text-left"
                onClick={() => onTypeClick(type)}
              >
                {storageBadge(type)}
              </button>
            ))}
          </div>
          <p className="mt-1 font-mono text-sm text-ink-300">
            Итого: {formatHoldingAmount(row.totalAmount)}
            {price != null && <span className="ml-2 text-ink-500">· {formatPrice(price)}</span>}
          </p>
          {row.notes.length > 0 && <p className="mt-1 text-xs text-ink-500">{row.notes.join(' · ')}</p>}
        </div>
        <div className="text-right">
          <p className="text-sm font-medium text-ink-100">
            {value != null ? formatHoldingValue(row.totalAmount, price) : '—'}
          </p>
          <p className="mt-1 text-[11px] text-ink-600">{row.locationCount} мест</p>
          <div className="mt-2 flex justify-end gap-1">
            <button
              type="button"
              onClick={() => onEdit(row)}
              className="fluent-focus rounded-md p-1.5 text-ink-400 hover:bg-ink-800 hover:text-accent"
              title="Редактировать"
            >
              <Pencil size={14} />
            </button>
            <button
              type="button"
              onClick={() => onDelete(row)}
              className="fluent-focus rounded-md p-1.5 text-ink-400 hover:bg-danger/10 hover:text-danger"
              title="Удалить"
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});

export default memo(function HoldingsTable({
  holdings,
  prices,
  onEdit,
  onDelete,
  storageTypeFilter = null,
  onStorageTypeFilterChange,
  locationFilter: locationFilterProp,
  onLocationFilterChange,
}: Props) {
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const [assetFilter, setAssetFilter] = useState('');
  const [locationFilterInternal, setLocationFilterInternal] = useState('');
  const locationFilter = locationFilterProp ?? locationFilterInternal;
  const setLocationFilter = (key: string) => {
    if (onLocationFilterChange) onLocationFilterChange(key);
    else setLocationFilterInternal(key);
  };
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [pendingAction, setPendingAction] = useState<{
    mode: 'edit' | 'delete';
    row: HoldingAggregateRow;
  } | null>(null);
  const [selectedLocationKey, setSelectedLocationKey] = useState('');
  const [selectedEntryIndex, setSelectedEntryIndex] = useState('0');
  const [openedLocationKey, setOpenedLocationKey] = useState('');
  const [openedType, setOpenedType] = useState<StorageLocationType | null>(null);
  const [locationModalSortKey, setLocationModalSortKey] = useState<'asset' | 'amount' | 'price' | 'value'>('amount');
  const [locationModalSortDir, setLocationModalSortDir] = useState<SortDir>('desc');
  const [typeModalSortKey, setTypeModalSortKey] = useState<
    'asset' | 'storageLabel' | 'amount' | 'price' | 'value'
  >('amount');
  const [typeModalSortDir, setTypeModalSortDir] = useState<SortDir>('desc');

  const assets = useMemo(
    () =>
      [...new Set(holdings.map((h) => canonicalPortfolioAsset(h.asset)))].sort((a, b) =>
        a.localeCompare(b, 'ru'),
      ),
    [holdings],
  );

  const locations = useMemo(() => {
    const map = new Map<string, Pick<CryptoHolding, 'storageType' | 'storageLabel'>>();
    for (const h of holdings) {
      const key = storageLocationKey(h);
      if (!map.has(key)) {
        map.set(key, { storageType: h.storageType, storageLabel: h.storageLabel });
      }
    }
    return [...map.entries()]
      .map(([key, loc]) => ({ key, loc, label: formatLocationOption(loc) }))
      .sort((a, b) => compareStorageLocationEntries(a.loc, b.loc))
      .map(({ key, label }) => ({ key, label }));
  }, [holdings]);

  const aggregated = useMemo((): HoldingAggregateRow[] => {
    const notesMap = new Map<string, string[]>();
    for (const holding of holdings) {
      const asset = canonicalPortfolioAsset(holding.asset);
      const notes = notesMap.get(asset) ?? [];
      if (holding.note?.trim()) notes.push(holding.note.trim());
      notesMap.set(asset, notes);
    }

    return aggregateHoldingsByAsset(holdings).map((row) => ({
      ...row,
      notes: [...new Set(notesMap.get(row.asset) ?? [])],
      sourceHoldings: holdings.filter((holding) => canonicalPortfolioAsset(holding.asset) === row.asset),
    }));
  }, [holdings]);

  const staticallyFiltered = useMemo(() => {
    return aggregated.flatMap((row) => {
      if (assetFilter && row.asset !== assetFilter) return [];

      const hasPlaceFilter = Boolean(storageTypeFilter || locationFilter);
      if (!hasPlaceFilter) return [row];

      let locations = row.locations;
      if (storageTypeFilter) {
        locations = locations.filter((loc) => loc.storageType === storageTypeFilter);
      }
      if (locationFilter) {
        locations = locations.filter((loc) => storageLocationKey(loc) === locationFilter);
      }
      if (locations.length === 0) return [];

      const locationKeys = new Set(locations.map((loc) => storageLocationKey(loc)));
      const sourceHoldings = row.sourceHoldings.filter((holding) =>
        locationKeys.has(storageLocationKey(holding)),
      );
      if (sourceHoldings.length === 0) return [];

      const totalAmount = roundHoldingAmount(
        locations.reduce((sum, loc) => sum + loc.amount, 0),
      );
      const notes = [
        ...new Set(sourceHoldings.map((h) => h.note?.trim()).filter((n): n is string => Boolean(n))),
      ];

      return [
        {
          ...row,
          locations,
          totalAmount,
          locationCount: locations.length,
          entryCount: sourceHoldings.length,
          sourceHoldings,
          notes,
        },
      ];
    });
  }, [aggregated, assetFilter, locationFilter, storageTypeFilter]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return staticallyFiltered;

    return staticallyFiltered.filter((row) => {
      const price = getAssetPrice(prices, row.asset);
      const value = holdingValueUsd(row.totalAmount, price);
      const haystack = [
        row.asset,
        formatHoldingAmount(row.totalAmount),
        rowLocationLabel(row),
        rowTypeLabel(row),
        price != null ? formatPrice(price) : '',
        value != null ? formatHoldingValue(row.totalAmount, price) : '',
        rowNoteLabel(row),
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [staticallyFiltered, query, prices]);

  const displayed = useMemo(() => {
    if (!sortKey) return filtered;

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'asset') {
        cmp = a.asset.localeCompare(b.asset, 'ru');
      } else if (sortKey === 'locations') {
        cmp = rowLocationLabel(a).localeCompare(rowLocationLabel(b), 'ru');
      } else if (sortKey === 'types') {
        cmp = rowTypeLabel(a).localeCompare(rowTypeLabel(b), 'ru');
      } else if (sortKey === 'amount') {
        cmp = compareNullableNumber(a.totalAmount, b.totalAmount, 'asc');
      } else if (sortKey === 'price') {
        cmp = compareNullableNumber(
          getAssetPrice(prices, a.asset) ?? null,
          getAssetPrice(prices, b.asset) ?? null,
          'asc',
        );
      } else if (sortKey === 'value') {
        cmp = compareNullableNumber(
          holdingValueUsd(a.totalAmount, getAssetPrice(prices, a.asset)),
          holdingValueUsd(b.totalAmount, getAssetPrice(prices, b.asset)),
          'asc',
        );
      } else if (sortKey === 'note') {
        cmp = rowNoteLabel(a).localeCompare(rowNoteLabel(b), 'ru');
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [filtered, sortKey, sortDir, prices]);

  const virtualWindow = useVirtualListWindow({
    itemCount: displayed.length,
    enabled: displayed.length >= VIRTUAL_LIST_THRESHOLD,
  });
  const renderedRows = virtualWindow.enabled
    ? displayed.slice(virtualWindow.startIndex, virtualWindow.endIndex)
    : displayed;

  const filteredAssetTotal = useMemo(() => {
    if (!assetFilter) return null;
    const total = filtered.reduce((sum, row) => sum + row.totalAmount, 0);
    return roundHoldingAmount(total);
  }, [assetFilter, filtered]);

  const hasFilters =
    storageTypeFilter != null || assetFilter !== '' || locationFilter !== '' || query.trim() !== '';

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(DEFAULT_SORT_DIR[key]);
    }
  }

  function SortIcon({ k }: { k: SortKey }) {
    if (sortKey !== k) return <ArrowUpDown size={13} className="text-ink-600" />;
    return sortDir === 'asc' ? (
      <ArrowUp size={13} className="text-accent" />
    ) : (
      <ArrowDown size={13} className="text-accent" />
    );
  }

  const thBase = 'cursor-pointer select-none px-3 py-3 font-medium transition hover:text-ink-300';
  const thRight = `${thBase} text-right`;
  const thLeft = `${thBase} text-left`;

  function clearFilters() {
    setAssetFilter('');
    setLocationFilter('');
    setQuery('');
    onStorageTypeFilterChange?.(null);
  }

  function openActionPicker(mode: 'edit' | 'delete', row: HoldingAggregateRow) {
    const firstLocation = row.sourceHoldings[0] ? storageLocationKey(row.sourceHoldings[0]) : '';
    setPendingAction({ mode, row });
    setSelectedLocationKey(firstLocation);
    setSelectedEntryIndex('0');
  }

  function handleEditRow(row: HoldingAggregateRow) {
    if (row.sourceHoldings.length === 1) {
      const picked = row.sourceHoldings[0];
      if (picked) onEdit(picked);
      return;
    }
    openActionPicker('edit', row);
  }

  function handleDeleteRow(row: HoldingAggregateRow) {
    if (row.sourceHoldings.length === 1) {
      const picked = row.sourceHoldings[0];
      if (picked) onDelete(picked.id);
      return;
    }
    openActionPicker('delete', row);
  }

  const openedLocation = useMemo(() => {
    if (!openedLocationKey) return null;
    const source = holdings.filter((holding) => storageLocationKey(holding) === openedLocationKey);
    if (source.length === 0) return null;
    const first = source[0];
    return {
      key: openedLocationKey,
      title: `${STORAGE_TYPE_LABELS[first.storageType]} · ${first.storageLabel}`,
      items: source.slice(),
    };
  }, [holdings, openedLocationKey]);

  const openedTypeDetails = useMemo(() => {
    if (!openedType) return null;
    return {
      type: openedType,
      title: STORAGE_TYPE_LABELS[openedType],
      items: holdings.filter((holding) => holding.storageType === openedType).slice(),
    };
  }, [holdings, openedType]);

  const sortedOpenedLocationItems = useMemo(() => {
    if (!openedLocation) return [];
    return openedLocation.items.slice().sort((a, b) => {
      let cmp = 0;
      if (locationModalSortKey === 'asset') cmp = a.asset.localeCompare(b.asset, 'ru');
      else if (locationModalSortKey === 'amount') cmp = a.amount - b.amount;
      else if (locationModalSortKey === 'price')
        cmp = compareNullableNumber(
          getAssetPrice(prices, a.asset) ?? null,
          getAssetPrice(prices, b.asset) ?? null,
          'asc',
        );
      else if (locationModalSortKey === 'value')
        cmp = compareNullableNumber(
          holdingValueUsd(a.amount, getAssetPrice(prices, a.asset)),
          holdingValueUsd(b.amount, getAssetPrice(prices, b.asset)),
          'asc',
        );
      return locationModalSortDir === 'asc' ? cmp : -cmp;
    });
  }, [openedLocation, locationModalSortKey, locationModalSortDir, prices]);

  const sortedOpenedTypeItems = useMemo(() => {
    if (!openedTypeDetails) return [];
    return openedTypeDetails.items.slice().sort((a, b) => {
      let cmp = 0;
      if (typeModalSortKey === 'asset') cmp = a.asset.localeCompare(b.asset, 'ru');
      else if (typeModalSortKey === 'storageLabel')
        cmp = a.storageLabel.localeCompare(b.storageLabel, 'ru');
      else if (typeModalSortKey === 'amount') cmp = a.amount - b.amount;
      else if (typeModalSortKey === 'price')
        cmp = compareNullableNumber(
          getAssetPrice(prices, a.asset) ?? null,
          getAssetPrice(prices, b.asset) ?? null,
          'asc',
        );
      else if (typeModalSortKey === 'value')
        cmp = compareNullableNumber(
          holdingValueUsd(a.amount, getAssetPrice(prices, a.asset)),
          holdingValueUsd(b.amount, getAssetPrice(prices, b.asset)),
          'asc',
        );
      return typeModalSortDir === 'asc' ? cmp : -cmp;
    });
  }, [openedTypeDetails, typeModalSortKey, typeModalSortDir, prices]);

  function openLocationDetails(key: string) {
    setLocationModalSortKey('amount');
    setLocationModalSortDir('desc');
    setOpenedLocationKey(key);
  }

  function focusType(type: StorageLocationType) {
    setTypeModalSortKey('amount');
    setTypeModalSortDir('desc');
    setOpenedType(type);
  }

  const pendingLocationOptions = useMemo(() => {
    if (!pendingAction) return [];
    const locationGroups = new Map<string, CryptoHolding[]>();
    for (const holding of pendingAction.row.sourceHoldings) {
      const key = storageLocationKey(holding);
      const list = locationGroups.get(key) ?? [];
      list.push(holding);
      locationGroups.set(key, list);
    }
    return [...locationGroups.entries()].map(([key, list]) => ({
      key,
      holdings: list,
      label: `${STORAGE_TYPE_LABELS[list[0].storageType]} · ${list[0].storageLabel} (${formatHoldingAmount(
        list.reduce((sum, item) => sum + item.amount, 0),
      )})`,
    }));
  }, [pendingAction]);

  const pendingEntries = useMemo(() => {
    const selected = pendingLocationOptions.find((item) => item.key === selectedLocationKey);
    return selected?.holdings ?? [];
  }, [pendingLocationOptions, selectedLocationKey]);

  function confirmPendingAction() {
    if (!pendingAction) return;
    const picked = pendingEntries[Number(selectedEntryIndex)] ?? pendingEntries[0];
    if (!picked) return;
    if (pendingAction.mode === 'edit') onEdit(picked);
    else onDelete(picked.id);
    setPendingAction(null);
  }

  function toggleLocationModalSort(key: 'asset' | 'amount' | 'price' | 'value') {
    if (locationModalSortKey === key) {
      setLocationModalSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setLocationModalSortKey(key);
    setLocationModalSortDir(key === 'asset' ? 'asc' : 'desc');
  }

  function toggleTypeModalSort(key: 'asset' | 'storageLabel' | 'amount' | 'price' | 'value') {
    if (typeModalSortKey === key) {
      setTypeModalSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setTypeModalSortKey(key);
    setTypeModalSortDir(key === 'asset' || key === 'storageLabel' ? 'asc' : 'desc');
  }

  if (holdings.length === 0) {
    return (
      <div className="reveal rounded-xl border border-ink-800 bg-ink-900 px-6 py-12 text-center">
        <p className="text-sm text-ink-400">Пока нет записей</p>
        <p className="mt-1 text-xs text-ink-600">
          Добавьте криптовалюту и укажите, где она хранится
        </p>
      </div>
    );
  }

  return (
    <div className="holdings-table overflow-hidden rounded-xl border border-ink-800 bg-ink-900">
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-800 p-3">
        <Filter size={15} className="text-ink-500" />
        <AssetFilterPicker
          value={assetFilter}
          onChange={setAssetFilter}
          options={assets}
          allLabel="Все активы"
          searchPlaceholder="BTC, ETH…"
        />
        <select
          value={locationFilter}
          onChange={(e) => setLocationFilter(e.target.value)}
          className="max-w-[240px] rounded-lg border border-ink-700 bg-ink-850 px-3 py-1.5 text-sm text-ink-200 outline-none transition focus:border-accent"
        >
          <option value="">Все места хранения</option>
          {locations.map(({ key, label }) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Поиск по монете и местам хранения…"
          className="min-w-[180px] flex-1 rounded-lg border border-ink-700 bg-ink-850 px-3 py-1.5 text-sm text-ink-200 outline-none transition placeholder:text-ink-600 focus:border-accent"
        />
        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="fluent-focus flex items-center gap-1 rounded-lg border border-ink-700 px-2.5 py-1.5 text-xs text-ink-400 transition hover:bg-ink-800 hover:text-ink-200"
          >
            <X size={14} />
            Сбросить
          </button>
        )}
        <span className="ml-auto text-xs text-ink-600">
          {displayed.length} из {aggregated.length}
          {filteredAssetTotal != null && (
            <>
              {' · '}
              <span className="font-mono text-ink-400">
                {formatHoldingAmount(filteredAssetTotal)} {assetFilter}
              </span>
            </>
          )}
        </span>
      </div>

      {displayed.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sm text-ink-400">Ничего не найдено</p>
          <p className="mt-1 text-xs text-ink-600">Измените фильтры или сбросьте их</p>
        </div>
      ) : isDesktop ? (
        <div
          ref={virtualWindow.containerRef}
          className={`overflow-x-auto ${virtualWindow.enabled ? 'max-h-[560px] overflow-y-auto' : ''}`}
          onScroll={virtualWindow.enabled ? virtualWindow.onScroll : undefined}
        >
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-ink-800 text-[11px] uppercase tracking-wider text-ink-500">
                <th className={`${thLeft} px-4`} onClick={() => toggleSort('asset')}>
                  <span className="inline-flex items-center gap-1">
                    Актив
                    <SortIcon k="asset" />
                  </span>
                </th>
                <th className={thLeft} onClick={() => toggleSort('locations')}>
                  <span className="inline-flex items-center gap-1">
                    Места хранения
                    <SortIcon k="locations" />
                  </span>
                </th>
                <th className={thRight}>
                  <span className="inline-flex items-center justify-end gap-1">По местам</span>
                </th>
                <th className={thLeft} onClick={() => toggleSort('types')}>
                  <span className="inline-flex items-center gap-1">
                    Типы
                    <SortIcon k="types" />
                  </span>
                </th>
                <th className={thRight} onClick={() => toggleSort('amount')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    Итого
                    <SortIcon k="amount" />
                  </span>
                </th>
                <th className={thRight} onClick={() => toggleSort('price')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    Цена
                    <SortIcon k="price" />
                  </span>
                </th>
                <th className={thRight} onClick={() => toggleSort('value')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    Стоимость
                    <SortIcon k="value" />
                  </span>
                </th>
                <th className={thLeft} onClick={() => toggleSort('note')}>
                  <span className="inline-flex items-center gap-1">
                    Заметка
                    <SortIcon k="note" />
                  </span>
                </th>
                <th className="w-20 px-3 py-3" />
              </tr>
            </thead>
            <tbody>
              {virtualWindow.enabled && virtualWindow.paddingTop > 0 && (
                <tr aria-hidden="true">
                  <td
                    colSpan={9}
                    style={{ height: virtualWindow.paddingTop, padding: 0, border: 0 }}
                  />
                </tr>
              )}
              {renderedRows.map((row) => (
                <HoldingDesktopRow
                  key={row.asset}
                  row={row}
                  price={getAssetPrice(prices, row.asset)}
                  onEdit={handleEditRow}
                  onDelete={handleDeleteRow}
                  onLocationClick={openLocationDetails}
                  onTypeClick={focusType}
                />
              ))}
              {virtualWindow.enabled && virtualWindow.paddingBottom > 0 && (
                <tr aria-hidden="true">
                  <td
                    colSpan={9}
                    style={{ height: virtualWindow.paddingBottom, padding: 0, border: 0 }}
                  />
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          ref={virtualWindow.containerRef}
          className={`divide-y divide-ink-800 ${virtualWindow.enabled ? 'max-h-[560px] overflow-y-auto' : ''}`}
          onScroll={virtualWindow.enabled ? virtualWindow.onScroll : undefined}
        >
          {virtualWindow.enabled && virtualWindow.paddingTop > 0 && (
            <div aria-hidden="true" style={{ height: virtualWindow.paddingTop }} />
          )}
          {renderedRows.map((row) => (
            <HoldingMobileRow
              key={row.asset}
              row={row}
              price={getAssetPrice(prices, row.asset)}
              onEdit={handleEditRow}
              onDelete={handleDeleteRow}
              onLocationClick={openLocationDetails}
              onTypeClick={focusType}
            />
          ))}
          {virtualWindow.enabled && virtualWindow.paddingBottom > 0 && (
            <div aria-hidden="true" style={{ height: virtualWindow.paddingBottom }} />
          )}
        </div>
      )}
      {openedLocation && (
        <div className="fixed inset-0 z-[220] flex items-center justify-center bg-ink-950/80 p-4">
          <div className="w-full max-w-xl rounded-xl border border-ink-700 bg-ink-900 p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-ink-100">{openedLocation.title}</h3>
                <p className="mt-1 text-sm text-ink-400">
                  Активов: {openedLocation.items.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpenedLocationKey('')}
                className="fluent-focus rounded-lg border border-ink-700 px-3 py-1.5 text-sm text-ink-300 hover:bg-ink-800"
              >
                Закрыть
              </button>
            </div>

            <div className="mt-4 max-h-[60vh] overflow-y-auto rounded-lg border border-ink-800">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-ink-800 bg-ink-850 text-xs uppercase tracking-wide text-ink-500">
                    <th className="cursor-pointer px-3 py-2" onClick={() => toggleLocationModalSort('asset')}>
                      <span className="inline-flex items-center gap-1">
                        Актив
                        <SortIcon k={locationModalSortKey === 'asset' ? 'asset' : 'note'} />
                      </span>
                    </th>
                    <th className="cursor-pointer px-3 py-2 text-right" onClick={() => toggleLocationModalSort('amount')}>
                      <span className="inline-flex items-center gap-1">
                        Количество
                        <SortIcon k={locationModalSortKey === 'amount' ? 'amount' : 'note'} />
                      </span>
                    </th>
                    <th className="cursor-pointer px-3 py-2 text-right" onClick={() => toggleLocationModalSort('price')}>
                      <span className="inline-flex items-center gap-1">
                        Цена
                        <SortIcon k={locationModalSortKey === 'price' ? 'price' : 'note'} />
                      </span>
                    </th>
                    <th className="cursor-pointer px-3 py-2 text-right" onClick={() => toggleLocationModalSort('value')}>
                      <span className="inline-flex items-center gap-1">
                        Стоимость
                        <SortIcon k={locationModalSortKey === 'value' ? 'value' : 'note'} />
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedOpenedLocationItems.map((holding) => {
                    const price = getAssetPrice(prices, holding.asset);
                    return (
                      <tr key={holding.id} className="border-b border-ink-800/70 last:border-0">
                        <td className="px-3 py-2 font-medium text-success">{holding.asset}</td>
                        <td className="px-3 py-2 text-right font-mono text-ink-200">
                          {formatHoldingAmount(holding.amount)}
                        </td>
                        <td className="px-3 py-2 text-right text-ink-400">
                          {price != null ? formatPrice(price) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-medium text-ink-100">
                          {formatHoldingValue(holding.amount, price)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      {openedTypeDetails && (
        <div className="fixed inset-0 z-[220] flex items-center justify-center bg-ink-950/80 p-4">
          <div className="w-full max-w-xl rounded-xl border border-ink-700 bg-ink-900 p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-ink-100">{openedTypeDetails.title}</h3>
                <p className="mt-1 text-sm text-ink-400">
                  Активов: {openedTypeDetails.items.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpenedType(null)}
                className="fluent-focus rounded-lg border border-ink-700 px-3 py-1.5 text-sm text-ink-300 hover:bg-ink-800"
              >
                Закрыть
              </button>
            </div>

            <div className="mt-4 max-h-[60vh] overflow-y-auto rounded-lg border border-ink-800">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-ink-800 bg-ink-850 text-xs uppercase tracking-wide text-ink-500">
                    <th className="cursor-pointer px-3 py-2" onClick={() => toggleTypeModalSort('asset')}>
                      <span className="inline-flex items-center gap-1">
                        Актив
                        <SortIcon k={typeModalSortKey === 'asset' ? 'asset' : 'note'} />
                      </span>
                    </th>
                    <th className="cursor-pointer px-3 py-2" onClick={() => toggleTypeModalSort('storageLabel')}>
                      <span className="inline-flex items-center gap-1">
                        Место хранения
                        <SortIcon k={typeModalSortKey === 'storageLabel' ? 'locations' : 'note'} />
                      </span>
                    </th>
                    <th className="cursor-pointer px-3 py-2 text-right" onClick={() => toggleTypeModalSort('amount')}>
                      <span className="inline-flex items-center gap-1">
                        Количество
                        <SortIcon k={typeModalSortKey === 'amount' ? 'amount' : 'note'} />
                      </span>
                    </th>
                    <th className="cursor-pointer px-3 py-2 text-right" onClick={() => toggleTypeModalSort('price')}>
                      <span className="inline-flex items-center gap-1">
                        Цена
                        <SortIcon k={typeModalSortKey === 'price' ? 'price' : 'note'} />
                      </span>
                    </th>
                    <th className="cursor-pointer px-3 py-2 text-right" onClick={() => toggleTypeModalSort('value')}>
                      <span className="inline-flex items-center gap-1">
                        Стоимость
                        <SortIcon k={typeModalSortKey === 'value' ? 'value' : 'note'} />
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedOpenedTypeItems.map((holding) => {
                    const price = getAssetPrice(prices, holding.asset);
                    return (
                      <tr key={holding.id} className="border-b border-ink-800/70 last:border-0">
                        <td className="px-3 py-2 font-medium text-success">{holding.asset}</td>
                        <td className="px-3 py-2 text-ink-300">{holding.storageLabel}</td>
                        <td className="px-3 py-2 text-right font-mono text-ink-200">
                          {formatHoldingAmount(holding.amount)}
                        </td>
                        <td className="px-3 py-2 text-right text-ink-400">
                          {price != null ? formatPrice(price) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-medium text-ink-100">
                          {formatHoldingValue(holding.amount, price)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      {pendingAction && (
        <div className="fixed inset-0 z-[220] flex items-center justify-center bg-ink-950/80 p-4">
          <div className="w-full max-w-lg rounded-xl border border-ink-700 bg-ink-900 p-5 shadow-2xl">
            <h3 className="text-base font-semibold text-ink-100">
              {pendingAction.mode === 'edit' ? 'Редактировать' : 'Удалить'} {pendingAction.row.asset}
            </h3>
            <p className="mt-1 text-sm text-ink-400">Выбери место хранения:</p>

            <select
              value={selectedLocationKey}
              onChange={(e) => {
                setSelectedLocationKey(e.target.value);
                setSelectedEntryIndex('0');
              }}
              className="mt-3 w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent"
            >
              {pendingLocationOptions.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>

            {pendingEntries.length > 1 && (
              <>
                <p className="mt-4 text-sm text-ink-400">В этом месте несколько записей:</p>
                <select
                  value={selectedEntryIndex}
                  onChange={(e) => setSelectedEntryIndex(e.target.value)}
                  className="mt-3 w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent"
                >
                  {pendingEntries.map((holding, index) => (
                    <option key={holding.id} value={String(index)}>
                      {formatHoldingAmount(holding.amount)}
                      {holding.note ? ` · ${holding.note}` : ''}
                    </option>
                  ))}
                </select>
              </>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="fluent-focus rounded-lg border border-ink-700 px-4 py-2 text-sm text-ink-300 hover:bg-ink-800"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={confirmPendingAction}
                className="fluent-focus rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-ink-950 hover:bg-accent-strong"
              >
                {pendingAction.mode === 'edit' ? 'Редактировать' : 'Удалить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
