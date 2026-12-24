import { memo, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Filter, Pencil, Search, Trash2, X } from 'lucide-react';
import { getAssetPrice } from '@/cryptoPrices';
import { useMediaQuery } from '@/useMediaQuery';
import { useVirtualListWindow, VIRTUAL_LIST_THRESHOLD } from '@/useVirtualListWindow';
import {
  storageTypeBadgeClass,
  storageNameClass,
  STORAGE_TYPE_LABELS,
  canonicalPortfolioAsset,
  storageLocationKey,
  compareStorageLocationEntries,
  compareStorageLocationTypes,
  normalizeStorageLocationType,
  type CryptoHolding,
  type StorageLocationType,
} from '@/portfolioTypes';
import { formatDexWalletAddress } from '@/dexConnectedWallets';
import { usePreferences } from '@/PreferencesContext';
import SpotAssetHoldingsSummary from '@/SpotAssetHoldingsSummary';
import {
  computeSpotHoldings,
  type SpotHoldingTxMeta,
} from '@/spotHoldings';
import {
  type SpotPurchase,
  type SpotPurchaseEnriched,
  SPOT_DUST_EPS,
  enrichSpotTransactions,
  spotBuyTransferDestinationLabels,
  spotTransferLegs,
  type SpotTransferInput,
  formatSpotAmount,
  formatSpotPurchaseDate,
  formatSpotPnl,
  formatSpotPct,
  formatPrice,
  formatMoney,
  isSpotInventoryOut,
  isSpotSale,
  pnlToneClass,
  spotCostBasis,
  spotCurrentValue,
  spotGroupKey,
  spotPnlUsd,
  spotPriceChangePct,
  spotProceeds,
  spotSide,
} from '@/spotTypes';

type Props = {
  purchases: SpotPurchase[];
  /** Полная история монеты для остатков (без обрезки скрытых покупок). */
  holdingsSourcePurchases?: SpotPurchase[];
  transferLookupPurchases?: SpotPurchase[];
  holdings?: CryptoHolding[];
  prices: Map<string, number>;
  onEdit: (purchase: SpotPurchase) => void;
  onDelete: (id: string) => void;
  onDraftTransfer?: (draft: SpotTransferInput) => void;
  detailMode?: boolean;
};

type OperationFilter = '' | 'buy' | 'sell' | 'transfer';

type SortKey =
  | 'asset'
  | 'purchaseDate'
  | 'storageType'
  | 'storageLabel'
  | 'purchasePrice'
  | 'amount'
  | 'cost'
  | 'currentPrice'
  | 'value'
  | 'changePct'
  | 'pnl'
  | 'positionPnl'
  | 'holding';

type SortDir = 'asc' | 'desc';
type PnlFilter = '' | 'profit' | 'loss';
type AvailabilityFilter = '' | 'open' | 'closed';

function storageBadge(type: SpotPurchase['storageType']) {
  return <span className={storageTypeBadgeClass(type)}>{STORAGE_TYPE_LABELS[type]}</span>;
}

function formatLocationOption(p: Pick<SpotPurchase, 'storageType' | 'storageLabel'>): string {
  return `${STORAGE_TYPE_LABELS[p.storageType]} · ${p.storageLabel}`;
}

function spotPlaceContent(
  p: SpotPurchase,
  lookup: SpotPurchase[],
  t: (key: string, params?: Record<string, string | number>) => string,
) {
  if (spotSide(p) === 'transfer_out' && p.transferPairId) {
    const { inn } = spotTransferLegs(lookup, p.transferPairId);
    if (inn) {
      return (
        <>
          <span className="text-ink-200">
            {t('spotScreen.transferRoute', {
              from: p.storageLabel,
              to: inn.storageLabel,
            })}
          </span>
          {p.dexWalletAddress && (
            <span className="mt-0.5 block font-mono text-[10px] text-ink-500">
              {formatDexWalletAddress(p.dexWalletAddress)}
            </span>
          )}
          {inn.dexWalletAddress && (
            <span className="mt-0.5 block font-mono text-[10px] text-ink-500">
              → {formatDexWalletAddress(inn.dexWalletAddress)}
            </span>
          )}
        </>
      );
    }
  }
  const sell = isSpotSale(p);
  const sourceLabel = p.sourceStorageLabel?.trim();
  const showSource =
    sell &&
    Boolean(sourceLabel) &&
    spotGroupKey({
      asset: p.asset,
      storageType: normalizeStorageLocationType(p.sourceStorageType ?? p.storageType),
      storageLabel: sourceLabel!,
    }) !== spotGroupKey(p);

  return (
    <>
      <span className={`${storageNameClass(p.storageType, p.storageLabel)} spot-places-cell`}>
        {p.storageLabel}
      </span>
      {showSource && (
        <span className="mt-0.5 block text-[10px] text-ink-500">из {sourceLabel}</span>
      )}
      {p.dexWalletAddress && (
        <span className="mt-0.5 block font-mono text-[10px] text-ink-500">
          {formatDexWalletAddress(p.dexWalletAddress)}
        </span>
      )}
    </>
  );
}

function purchaseYear(purchaseDate: string): string {
  return purchaseDate.slice(0, 4);
}

type SpotRowProps = {
  purchase: SpotPurchaseEnriched;
  transferLookup: SpotPurchase[];
  transferLabel: string;
  movedToHint?: string;
  currentPrice: number | undefined;
  holdingMeta?: SpotHoldingTxMeta;
  holdingTooltip?: string;
  onEdit: (purchase: SpotPurchase) => void;
  onDelete: (id: string) => void;
};

function sideBadge(purchase: SpotPurchase, transferLabel: string) {
  const side = spotSide(purchase);
  if (side === 'transfer_out') {
    return (
      <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase bg-sky-500/15 text-sky-300">
        {transferLabel}
      </span>
    );
  }
  if (side === 'transfer_in') {
    return (
      <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase bg-sky-500/15 text-sky-300">
        In
      </span>
    );
  }
  const sell = side === 'sell';
  return (
    <span
      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
        sell ? 'bg-danger/15 text-danger' : 'bg-success/15 text-success'
      }`}
    >
      {sell ? 'Sell' : 'Buy'}
    </span>
  );
}

const SpotDesktopRow = memo(function SpotDesktopRow({
  purchase: p,
  transferLookup,
  transferLabel,
  movedToHint,
  currentPrice,
  holdingMeta,
  holdingTooltip,
  onEdit,
  onDelete,
  detailMode = false,
}: SpotRowProps & { detailMode?: boolean }) {
  const { t } = usePreferences();
  const sell = spotSide(p) === 'sell';
  const cost = sell ? undefined : spotCostBasis(p);
  const proceeds = sell ? spotProceeds(p) : undefined;
  const value = sell ? proceeds : spotCurrentValue(p.amount, currentPrice);
  const changePct = spotPriceChangePct(p.purchasePrice, currentPrice);
  const pnl = sell ? (p.realizedPnl ?? null) : spotPnlUsd(p, currentPrice);
  const positionPnl = sell ? (p.positionPnl ?? null) : spotPnlUsd(p, currentPrice);

  return (
    <tr className="spot-row group border-b border-ink-800/80 last:border-0 hover:bg-ink-850/50">
      <td className="px-3 py-3 font-semibold text-success" hidden={detailMode}>
        {p.asset}
      </td>
      <td className="px-3 py-3">{sideBadge(p, transferLabel)}</td>
      <td className="px-3 py-3 text-ink-300">{formatSpotPurchaseDate(p.purchaseDate)}</td>
      <td className="px-3 py-3">{storageBadge(p.storageType)}</td>
      <td className="px-3 py-3">
        {spotPlaceContent(p, transferLookup, t)}
        {movedToHint && (
          <span className="mt-0.5 block text-[10px] text-ink-500" title={movedToHint}>
            {movedToHint}
          </span>
        )}
      </td>
      <td className="px-3 py-3 text-right font-mono text-ink-200">
        {!sell ? formatPrice(p.purchasePrice) : '—'}
      </td>
      <td className="px-3 py-3 text-right font-mono text-ink-200">
        {sell ? formatPrice(p.purchasePrice) : '—'}
      </td>
      <td className="px-3 py-3 text-right font-mono text-ink-200">{formatSpotAmount(p.amount)}</td>
      <td className="px-3 py-3 text-right text-ink-300">
        {sell
          ? proceeds != null
            ? formatMoney(proceeds)
            : '—'
          : cost != null
            ? formatMoney(cost)
            : '—'}
      </td>
      <td className="px-3 py-3 text-right font-mono text-ink-400">
        {currentPrice != null ? formatPrice(currentPrice) : '—'}
      </td>
      <td className="px-3 py-3 text-right font-medium text-ink-100">
        {value != null ? formatMoney(value) : '—'}
      </td>
      <td className={`px-3 py-3 text-right font-medium ${pnlToneClass(changePct)}`}>
        {formatSpotPct(changePct)}
      </td>
      <td className={`px-3 py-3 text-right font-medium ${pnlToneClass(pnl)}`}>
        {formatSpotPnl(pnl)}
      </td>
      <td className={`px-3 py-3 text-right font-medium ${pnlToneClass(positionPnl)}`}>
        {formatSpotPnl(positionPnl)}
      </td>
      <td
        className={`px-3 py-3 text-right font-mono text-ink-200 ${
          holdingMeta?.overSold || holdingMeta?.addressMismatch ? 'text-warning' : ''
        }`}
        title={holdingTooltip}
      >
        {holdingMeta != null ? formatSpotAmount(holdingMeta.holdingAfter) : '—'}
      </td>
      <td className="px-3 py-3">
        <div className="flex justify-end gap-1 opacity-0 transition group-hover:opacity-100">
          <button
            type="button"
            onClick={() => onEdit(p)}
            className="fluent-focus rounded-md p-1.5 text-ink-400 hover:bg-ink-800 hover:text-accent"
          >
            <Pencil size={14} />
          </button>
          <button
            type="button"
            onClick={() => onDelete(p.id)}
            className="fluent-focus rounded-md p-1.5 text-ink-400 hover:bg-danger/10 hover:text-danger"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </td>
    </tr>
  );
});

const SpotMobileRow = memo(function SpotMobileRow({
  purchase: p,
  transferLookup,
  transferLabel,
  movedToHint,
  currentPrice,
  holdingMeta,
  holdingTooltip,
  onEdit,
  onDelete,
}: SpotRowProps) {
  const { t } = usePreferences();
  const sell = spotSide(p) === 'sell';
  const proceeds = sell ? spotProceeds(p) : undefined;
  const changePct = spotPriceChangePct(p.purchasePrice, currentPrice);
  const pnl = sell ? (p.realizedPnl ?? null) : spotPnlUsd(p, currentPrice);
  const positionPnl = sell ? (p.positionPnl ?? null) : spotPnlUsd(p, currentPrice);
  const value = sell ? proceeds : spotCurrentValue(p.amount, currentPrice);

  return (
    <div className="spot-row p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold text-success">{p.asset}</span>
            {sideBadge(p, transferLabel)}
            <span className="text-xs text-ink-500">{formatSpotPurchaseDate(p.purchaseDate)}</span>
          </div>
          <p className="mt-1">{storageBadge(p.storageType)}</p>
          <p className="mt-0.5">{spotPlaceContent(p, transferLookup, t)}</p>
          {movedToHint && <p className="mt-0.5 text-[10px] text-ink-500">{movedToHint}</p>}
          <p className="mt-2 font-mono text-sm text-ink-300">
            {formatSpotAmount(p.amount)}
            {sell ? (
              <> · продажа {formatPrice(p.purchasePrice)}</>
            ) : (
              <> × {formatPrice(p.purchasePrice)}</>
            )}
            {sell && proceeds != null ? ` · ${formatMoney(proceeds)}` : ''}
          </p>
          {p.note && <p className="mt-1 text-xs text-ink-500">{p.note}</p>}
        </div>
        <div className="text-right">
          <p className="text-sm font-medium text-ink-100">
            {value != null ? formatMoney(value) : '—'}
          </p>
          <p className={`mt-0.5 text-xs font-medium ${pnlToneClass(changePct)}`}>
            {formatSpotPct(changePct)}
          </p>
          <p className={`text-xs ${pnlToneClass(pnl)}`}>{formatSpotPnl(pnl)}</p>
          <p className={`text-xs ${pnlToneClass(positionPnl)}`}>
            {`Позиция: ${formatSpotPnl(positionPnl)}`}
          </p>
          {holdingMeta != null && (
            <p
              className={`mt-0.5 text-xs font-mono ${
                holdingMeta.overSold || holdingMeta.addressMismatch ? 'text-warning' : 'text-ink-300'
              }`}
              title={holdingTooltip}
            >
              {formatSpotAmount(holdingMeta.holdingAfter)}
            </p>
          )}
          <div className="mt-2 flex justify-end gap-1">
            <button
              type="button"
              onClick={() => onEdit(p)}
              className="fluent-focus rounded-md p-1.5 text-ink-400 hover:bg-ink-800"
            >
              <Pencil size={14} />
            </button>
            <button
              type="button"
              onClick={() => onDelete(p.id)}
              className="fluent-focus rounded-md p-1.5 text-ink-400 hover:bg-danger/10 hover:text-danger"
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});

export default memo(function SpotPurchasesTable({
  purchases,
  holdingsSourcePurchases,
  transferLookupPurchases,
  holdings,
  prices,
  onEdit,
  onDelete,
  onDraftTransfer,
  detailMode = false,
}: Props) {
  const { t } = usePreferences();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const tablePurchases = useMemo(
    () => purchases.filter((p) => spotSide(p) !== 'transfer_in'),
    [purchases],
  );
  const transferLookup = transferLookupPurchases ?? holdingsSourcePurchases ?? purchases;
  const [yearFilter, setYearFilter] = useState('');
  const [assetFilter, setAssetFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<StorageLocationType | ''>('');
  const [operationFilter, setOperationFilter] = useState<OperationFilter>('');
  const [locationFilter, setLocationFilter] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState<AvailabilityFilter>('');
  const [pnlFilter, setPnlFilter] = useState<PnlFilter>('');
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('purchaseDate');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const years = useMemo(
    () =>
      [...new Set(tablePurchases.map((p) => purchaseYear(p.purchaseDate)))]
        .filter((y) => /^\d{4}$/.test(y))
        .sort((a, b) => b.localeCompare(a)),
    [tablePurchases],
  );

  const assets = useMemo(
    () =>
      [...new Set(tablePurchases.map((p) => canonicalPortfolioAsset(p.asset)))].sort((a, b) =>
        a.localeCompare(b, 'ru'),
      ),
    [tablePurchases],
  );

  const typesInData = useMemo(() => {
    const set = new Set<StorageLocationType>();
    for (const p of tablePurchases) set.add(p.storageType);
    return (Object.keys(STORAGE_TYPE_LABELS) as StorageLocationType[])
      .filter((t) => set.has(t))
      .sort(compareStorageLocationTypes);
  }, [tablePurchases]);

  const locations = useMemo(() => {
    const map = new Map<string, Pick<SpotPurchase, 'storageType' | 'storageLabel'>>();
    for (const p of tablePurchases) {
      const key = storageLocationKey(p);
      if (!map.has(key)) {
        map.set(key, { storageType: p.storageType, storageLabel: p.storageLabel });
      }
    }
    return [...map.entries()]
      .map(([key, loc]) => ({ key, loc, label: formatLocationOption(loc) }))
      .sort((a, b) => compareStorageLocationEntries(a.loc, b.loc))
      .map(({ key, label }) => ({ key, label }));
  }, [tablePurchases]);

  const buyMovedHints = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of transferLookup) {
      if (spotSide(p) !== 'buy') continue;
      const dests = spotBuyTransferDestinationLabels(transferLookup, p);
      if (dests.length > 0) {
        map.set(p.id, t('spotScreen.movedToPlace', { place: dests.join(', ') }));
      }
    }
    return map;
  }, [transferLookup, t]);

  const staticallyFiltered = useMemo(() => {
    return tablePurchases.filter((p) => {
      if (yearFilter && purchaseYear(p.purchaseDate) !== yearFilter) return false;
      if (assetFilter && canonicalPortfolioAsset(p.asset) !== assetFilter) return false;
      if (typeFilter && p.storageType !== typeFilter) return false;
      if (locationFilter && storageLocationKey(p) !== locationFilter) return false;
      if (operationFilter) {
        const side = spotSide(p);
        if (operationFilter === 'buy' && side !== 'buy') return false;
        if (operationFilter === 'sell' && side !== 'sell') return false;
        if (operationFilter === 'transfer' && side !== 'transfer_out') return false;
      }
      return true;
    });
  }, [tablePurchases, yearFilter, assetFilter, typeFilter, locationFilter, operationFilter]);

  const enrichedAll = useMemo(() => enrichSpotTransactions(purchases), [purchases]);
  const enrichedById = useMemo(
    () => new Map(enrichedAll.map((row) => [row.id, row])),
    [enrichedAll],
  );

  const holdingsHistory = holdingsSourcePurchases ?? purchases;
  const holdingsAsset = useMemo(() => {
    const sample = holdingsHistory[0] ?? purchases[0];
    return sample ? canonicalPortfolioAsset(sample.asset) : undefined;
  }, [holdingsHistory, purchases]);

  const holdingsSnapshot = useMemo(
    () =>
      computeSpotHoldings(
        holdingsHistory,
        (asset) => getAssetPrice(prices, asset),
        holdingsAsset,
      ),
    [holdingsHistory, holdingsAsset, prices],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const needsPrice = pnlFilter !== '' || q.length > 0;
    const needsAvailability = availabilityFilter !== '';

    const base = staticallyFiltered.filter((p) => {
      if (!needsAvailability) return true;
      const meta = holdingsSnapshot.byTransactionId.get(p.id);
      const groupKey = meta?.holdingGroupKey;
      const current =
        groupKey != null ? (holdingsSnapshot.byGroupKey.get(groupKey)?.amount ?? 0) : 0;
      if (availabilityFilter === 'open' && current <= SPOT_DUST_EPS) return false;
      if (availabilityFilter === 'closed' && current > SPOT_DUST_EPS) return false;
      return true;
    });

    if (!needsPrice) return base;

    return base.filter((p) => {
      const enriched = enrichedById.get(p.id);
      if (pnlFilter) {
        const pnl =
          spotSide(p) === 'sell'
            ? (enriched?.positionPnl ?? null)
            : spotPnlUsd(p, getAssetPrice(prices, p.asset));
        if (pnl == null) return false;
        if (pnlFilter === 'profit' && pnl <= 0) return false;
        if (pnlFilter === 'loss' && pnl >= 0) return false;
      }

      if (!q) return true;

      const currentPrice = getAssetPrice(prices, p.asset);
      const changePct = spotPriceChangePct(p.purchasePrice, currentPrice);
      const pnl = spotSide(p) === 'sell' ? (enriched?.positionPnl ?? null) : spotPnlUsd(p, currentPrice);
      const haystack = [
        p.asset,
        formatSpotPurchaseDate(p.purchaseDate),
        purchaseYear(p.purchaseDate),
        STORAGE_TYPE_LABELS[p.storageType],
        p.storageLabel,
        formatPrice(p.purchasePrice),
        formatSpotAmount(p.amount),
        formatMoney(spotCostBasis(p)),
        currentPrice != null ? formatPrice(currentPrice) : '',
        changePct != null ? formatSpotPct(changePct) : '',
        pnl != null ? formatSpotPnl(pnl) : '',
        enriched?.realizedPnl != null ? formatSpotPnl(enriched.realizedPnl) : '',
        p.note ?? '',
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [staticallyFiltered, availabilityFilter, pnlFilter, query, prices, enrichedById, holdingsSnapshot]);

  const displayed = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const priceA = getAssetPrice(prices, a.asset);
      const priceB = getAssetPrice(prices, b.asset);
      const enrichedA = enrichedById.get(a.id);
      const enrichedB = enrichedById.get(b.id);
      let cmp = 0;
      switch (sortKey) {
        case 'asset':
          cmp = a.asset.localeCompare(b.asset);
          break;
        case 'purchaseDate':
          cmp = a.purchaseDate.localeCompare(b.purchaseDate);
          break;
        case 'storageType':
          cmp = STORAGE_TYPE_LABELS[a.storageType].localeCompare(
            STORAGE_TYPE_LABELS[b.storageType],
          );
          break;
        case 'storageLabel':
          cmp = a.storageLabel.localeCompare(b.storageLabel);
          break;
        case 'purchasePrice':
          cmp = a.purchasePrice - b.purchasePrice;
          break;
        case 'amount':
          cmp = a.amount - b.amount;
          break;
        case 'cost':
          cmp = spotCostBasis(a) - spotCostBasis(b);
          break;
        case 'currentPrice':
          cmp = (priceA ?? -1) - (priceB ?? -1);
          break;
        case 'value':
          cmp =
            (spotCurrentValue(a.amount, priceA) ?? -1) - (spotCurrentValue(b.amount, priceB) ?? -1);
          break;
        case 'changePct':
          cmp =
            (spotPriceChangePct(a.purchasePrice, priceA) ?? -999) -
            (spotPriceChangePct(b.purchasePrice, priceB) ?? -999);
          break;
        case 'pnl':
          cmp =
            (spotSide(a) === 'sell' ? (enrichedA?.realizedPnl ?? -999) : (spotPnlUsd(a, priceA) ?? -999)) -
            (spotSide(b) === 'sell' ? (enrichedB?.realizedPnl ?? -999) : (spotPnlUsd(b, priceB) ?? -999));
          break;
        case 'positionPnl':
          cmp =
            (spotSide(a) === 'sell' ? (enrichedA?.positionPnl ?? -999) : (spotPnlUsd(a, priceA) ?? -999)) -
            (spotSide(b) === 'sell' ? (enrichedB?.positionPnl ?? -999) : (spotPnlUsd(b, priceB) ?? -999));
          break;
        case 'holding':
          cmp =
            (holdingsSnapshot.byTransactionId.get(a.id)?.holdingAfter ?? -1) -
            (holdingsSnapshot.byTransactionId.get(b.id)?.holdingAfter ?? -1);
          break;
      }
      return cmp * dir;
    });
  }, [filtered, sortKey, sortDir, prices, enrichedById, holdingsSnapshot]);

  function buildHoldingTooltip(p: SpotPurchase, meta?: SpotHoldingTxMeta): string | undefined {
    if (!meta) return undefined;
    const lines = [
      t('spotScreen.holdingTooltipAfter', { amount: formatSpotAmount(meta.holdingAfter) }),
    ];
    if (meta.avgHoldingPrice > 0 && meta.holdingAfter > SPOT_DUST_EPS) {
      lines.push(t('spotScreen.holdingTooltipAvg', { price: formatPrice(meta.avgHoldingPrice) }));
    }
    if (isSpotInventoryOut(p)) {
      lines.push(t('spotScreen.holdingTooltipDebited', { amount: formatSpotAmount(p.amount) }));
    }
    if (meta.overSold) lines.push(t('spotScreen.holdingOverSoldWarning'));
    if (meta.addressMismatch) lines.push(t('spotScreen.holdingAddressMismatch'));
    return lines.join('\n');
  }

  const tableColSpan = detailMode ? 15 : 16;

  const virtualWindow = useVirtualListWindow({
    itemCount: displayed.length,
    enabled: displayed.length >= VIRTUAL_LIST_THRESHOLD,
  });
  const renderedPurchases = virtualWindow.enabled
    ? displayed.slice(virtualWindow.startIndex, virtualWindow.endIndex)
    : displayed;

  const transferBadgeLabel = t('spotScreen.transferBadge');

  const hasFilters = Boolean(
    yearFilter ||
      assetFilter ||
      typeFilter ||
      operationFilter ||
      locationFilter ||
      availabilityFilter ||
      pnlFilter ||
      query.trim(),
  );

  function clearFilters() {
    setYearFilter('');
    setAssetFilter('');
    setTypeFilter('');
    setOperationFilter('');
    setLocationFilter('');
    setAvailabilityFilter('');
    setPnlFilter('');
    setQuery('');
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(
        key === 'purchaseDate' || key === 'pnl' || key === 'positionPnl' || key === 'changePct'
          ? 'desc'
          : 'asc',
      );
    }
  }

  function SortIcon({ k }: { k: SortKey }) {
    if (sortKey !== k) return <ArrowUpDown size={12} className="opacity-40" />;
    return sortDir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />;
  }

  const th =
    'cursor-pointer select-none px-3 py-3 text-left text-[11px] font-medium uppercase tracking-wider text-ink-500 hover:text-ink-300';
  const thRight = `${th} text-right`;

  if (purchases.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-ink-700 bg-ink-900/50 px-6 py-16 text-center">
        <p className="text-sm text-ink-400">Нет spot-покупок</p>
        <p className="mt-1 text-xs text-ink-600">
          Добавьте первую запись — монета, дата, место и цена покупки
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-ink-800 bg-ink-900">
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-800 p-3">
        <Filter size={15} className="shrink-0 text-ink-500" />
        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          className="rounded-lg border border-ink-700 bg-ink-850 px-3 py-1.5 text-sm text-ink-200 outline-none transition focus:border-accent"
        >
          <option value="">Все годы</option>
          {years.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>
        <select
          value={assetFilter}
          onChange={(e) => setAssetFilter(e.target.value)}
          className="rounded-lg border border-ink-700 bg-ink-850 px-3 py-1.5 text-sm text-ink-200 outline-none transition focus:border-accent"
          hidden={detailMode}
        >
          <option value="">Все монеты</option>
          {assets.map((asset) => (
            <option key={asset} value={asset}>
              {asset}
            </option>
          ))}
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as StorageLocationType | '')}
          className="rounded-lg border border-ink-700 bg-ink-850 px-3 py-1.5 text-sm text-ink-200 outline-none transition focus:border-accent"
        >
          <option value="">Все типы</option>
          {typesInData.map((type) => (
            <option key={type} value={type}>
              {STORAGE_TYPE_LABELS[type]}
            </option>
          ))}
        </select>
        <select
          value={operationFilter}
          onChange={(e) => setOperationFilter(e.target.value as OperationFilter)}
          className="rounded-lg border border-ink-700 bg-ink-850 px-3 py-1.5 text-sm text-ink-200 outline-none transition focus:border-accent"
        >
          <option value="">{t('spotScreen.filterOperationAll')}</option>
          <option value="buy">{t('spotScreen.filterOperationBuy')}</option>
          <option value="sell">{t('spotScreen.filterOperationSell')}</option>
          <option value="transfer">{t('spotScreen.filterOperationTransfer')}</option>
        </select>
        <select
          value={locationFilter}
          onChange={(e) => setLocationFilter(e.target.value)}
          className="max-w-[220px] rounded-lg border border-ink-700 bg-ink-850 px-3 py-1.5 text-sm text-ink-200 outline-none transition focus:border-accent"
        >
          <option value="">Все места</option>
          {locations.map(({ key, label }) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <select
          value={pnlFilter}
          onChange={(e) => setPnlFilter(e.target.value as PnlFilter)}
          className="rounded-lg border border-ink-700 bg-ink-850 px-3 py-1.5 text-sm text-ink-200 outline-none transition focus:border-accent"
        >
          <option value="">Любой PnL</option>
          <option value="profit">В плюсе</option>
          <option value="loss">В минусе</option>
        </select>
        <select
          value={availabilityFilter}
          onChange={(e) => setAvailabilityFilter(e.target.value as AvailabilityFilter)}
          className="rounded-lg border border-ink-700 bg-ink-850 px-3 py-1.5 text-sm text-ink-200 outline-none transition focus:border-accent"
          title={t('spotScreen.filterAvailabilityLabel')}
        >
          <option value="">{t('spotScreen.filterAvailabilityAll')}</option>
          <option value="open">{t('spotScreen.filterAvailabilityOpen')}</option>
          <option value="closed">{t('spotScreen.filterAvailabilityClosed')}</option>
        </select>
        <div className="relative min-w-[160px] flex-1">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500"
          />
          <input
            type="search"
            className="fluent-focus w-full rounded-lg border border-ink-700 bg-ink-850 py-1.5 pl-9 pr-3 text-sm text-ink-200 placeholder:text-ink-600 focus:border-accent"
            placeholder="Поиск…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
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
        <span className="w-full text-xs text-ink-600 sm:ml-auto sm:w-auto">
          {displayed.length} из {tablePurchases.length}
        </span>
      </div>

      {detailMode && holdingsSourcePurchases && holdingsSourcePurchases.length > 0 && (
        <div className="border-b border-ink-800 px-3 py-3">
          <SpotAssetHoldingsSummary
            purchases={holdingsSourcePurchases}
            holdings={holdings ?? []}
            prices={prices}
            storageTypeFilter={typeFilter}
            locationFilter={locationFilter}
            onDraftTransfer={onDraftTransfer}
          />
        </div>
      )}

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
          <table className="w-full min-w-[1300px] text-left text-sm">
            <thead>
              <tr className="border-b border-ink-800">
                <th className={th} onClick={() => toggleSort('asset')} hidden={detailMode}>
                  <span className="inline-flex items-center gap-1">
                    Монета <SortIcon k="asset" />
                  </span>
                </th>
                <th className="px-3 py-3 text-left text-[11px] font-medium uppercase tracking-wider text-ink-500">
                  Операция
                </th>
                <th className={th} onClick={() => toggleSort('purchaseDate')}>
                  <span className="inline-flex items-center gap-1">
                    Дата <SortIcon k="purchaseDate" />
                  </span>
                </th>
                <th className={th} onClick={() => toggleSort('storageType')}>
                  <span className="inline-flex items-center gap-1">
                    Тип <SortIcon k="storageType" />
                  </span>
                </th>
                <th className={th} onClick={() => toggleSort('storageLabel')}>
                  <span className="inline-flex items-center gap-1">
                    Место <SortIcon k="storageLabel" />
                  </span>
                </th>
                <th className={thRight} onClick={() => toggleSort('purchasePrice')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    Цена покупки <SortIcon k="purchasePrice" />
                  </span>
                </th>
                <th className={thRight}>
                  <span className="inline-flex items-center justify-end gap-1">Цена продажи</span>
                </th>
                <th className={thRight} onClick={() => toggleSort('amount')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    Кол-во <SortIcon k="amount" />
                  </span>
                </th>
                <th className={thRight} onClick={() => toggleSort('cost')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    Сумма <SortIcon k="cost" />
                  </span>
                </th>
                <th className={thRight} onClick={() => toggleSort('currentPrice')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    Тек. цена <SortIcon k="currentPrice" />
                  </span>
                </th>
                <th className={thRight} onClick={() => toggleSort('value')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    Тек. стоимость <SortIcon k="value" />
                  </span>
                </th>
                <th className={thRight} onClick={() => toggleSort('changePct')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    Δ цены <SortIcon k="changePct" />
                  </span>
                </th>
                <th className={thRight} onClick={() => toggleSort('pnl')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    PnL <SortIcon k="pnl" />
                  </span>
                </th>
                <th className={thRight} onClick={() => toggleSort('positionPnl')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    PnL поз. <SortIcon k="positionPnl" />
                  </span>
                </th>
                <th className={thRight} onClick={() => toggleSort('holding')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    {t('spotScreen.colHolding')} <SortIcon k="holding" />
                  </span>
                </th>
                <th className="px-3 py-3 w-16" />
              </tr>
            </thead>
            <tbody>
              {virtualWindow.enabled && virtualWindow.paddingTop > 0 && (
                <tr aria-hidden="true">
                  <td colSpan={tableColSpan} style={{ height: virtualWindow.paddingTop, padding: 0, border: 0 }} />
                </tr>
              )}
              {renderedPurchases.map((p) => {
                const enriched = enrichedById.get(p.id) ?? p;
                const holdingMeta = holdingsSnapshot.byTransactionId.get(p.id);
                return (
                  <SpotDesktopRow
                    key={p.id}
                    purchase={enriched}
                    transferLookup={transferLookup}
                    transferLabel={transferBadgeLabel}
                    movedToHint={buyMovedHints.get(p.id)}
                    currentPrice={getAssetPrice(prices, p.asset)}
                    holdingMeta={holdingMeta}
                    holdingTooltip={buildHoldingTooltip(p, holdingMeta)}
                    onEdit={onEdit}
                    onDelete={onDelete}
                    detailMode={detailMode}
                  />
                );
              })}
              {virtualWindow.enabled && virtualWindow.paddingBottom > 0 && (
                <tr aria-hidden="true">
                  <td
                    colSpan={tableColSpan}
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
          {renderedPurchases.map((p) => {
            const enriched = enrichedById.get(p.id) ?? p;
            const holdingMeta = holdingsSnapshot.byTransactionId.get(p.id);
            return (
              <SpotMobileRow
                key={p.id}
                purchase={enriched}
                transferLookup={transferLookup}
                transferLabel={transferBadgeLabel}
                movedToHint={buyMovedHints.get(p.id)}
                currentPrice={getAssetPrice(prices, p.asset)}
                holdingMeta={holdingMeta}
                holdingTooltip={buildHoldingTooltip(p, holdingMeta)}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            );
          })}
          {virtualWindow.enabled && virtualWindow.paddingBottom > 0 && (
            <div aria-hidden="true" style={{ height: virtualWindow.paddingBottom }} />
          )}
        </div>
      )}
    </div>
  );
});
