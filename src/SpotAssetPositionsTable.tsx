import { memo, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from 'lucide-react';
import { getAssetPrice } from '@/cryptoPrices';
import { useMediaQuery } from '@/useMediaQuery';
import { storageNameClass } from '@/portfolioTypes';
import { assetHasPortfolioReconcileMismatch } from '@/spotPortfolioReconcile';
import { type CryptoHolding } from '@/portfolioTypes';
import {
  type SpotAssetGroup,
  type SpotPurchase,
  formatSpotAmount,
  formatSpotPct,
  formatSpotPnl,
  formatMoney,
  formatPrice,
  pnlToneClass,
  spotCurrentValue,
  spotPriceChangePct,
} from '@/spotTypes';
import { usePreferences } from '@/PreferencesContext';

type Props = {
  assets: SpotAssetGroup[];
  prices: Map<string, number>;
  purchases: SpotPurchase[];
  holdings: CryptoHolding[];
  onSelect: (asset: string) => void;
  hideZeroBalance: boolean;
  onHideZeroBalanceChange: (hide: boolean) => void;
};

type SortKey =
  | 'asset'
  | 'places'
  | 'totalAmount'
  | 'avgPurchasePrice'
  | 'totalCost'
  | 'currentPrice'
  | 'value'
  | 'changePct'
  | 'pnl'
  | 'purchaseCount';

type SortDir = 'asc' | 'desc';

function assetTotalPnl(group: SpotAssetGroup, currentPrice?: number): number {
  const unrealized =
    group.totalAmount > 1e-10 && currentPrice != null
      ? group.totalAmount * currentPrice - group.totalCost
      : 0;
  return group.realizedPnl + unrealized;
}

function formatPlaceLabels(labels: string[]): string {
  return labels.length > 0 ? labels.join(', ') : '—';
}

function renderPlaceBadges(labels: string[]) {
  if (labels.length === 0) return <span className="text-ink-500">—</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {labels.map((label) => (
        <span key={label} className={storageNameClass('exchange', label)}>
          {label}
        </span>
      ))}
    </div>
  );
}

export default memo(function SpotAssetPositionsTable({
  assets,
  prices,
  purchases,
  holdings,
  onSelect,
  hideZeroBalance,
  onHideZeroBalanceChange,
}: Props) {
  const { t } = usePreferences();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const [sortKey, setSortKey] = useState<SortKey>('asset');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const displayed = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...assets].sort((a, b) => {
      const priceA = getAssetPrice(prices, a.asset);
      const priceB = getAssetPrice(prices, b.asset);
      let cmp = 0;
      switch (sortKey) {
        case 'asset':
          cmp = a.asset.localeCompare(b.asset, 'ru');
          break;
        case 'places':
          cmp = formatPlaceLabels(a.placeLabels).localeCompare(
            formatPlaceLabels(b.placeLabels),
            'ru',
          );
          break;
        case 'totalAmount':
          cmp = a.totalAmount - b.totalAmount;
          break;
        case 'avgPurchasePrice':
          cmp = a.avgPurchasePrice - b.avgPurchasePrice;
          break;
        case 'totalCost':
          cmp = a.totalCost - b.totalCost;
          break;
        case 'currentPrice':
          cmp = (priceA ?? -1) - (priceB ?? -1);
          break;
        case 'value':
          cmp =
            (spotCurrentValue(a.totalAmount, priceA) ?? -1) -
            (spotCurrentValue(b.totalAmount, priceB) ?? -1);
          break;
        case 'changePct':
          cmp =
            (spotPriceChangePct(a.avgPurchasePrice, priceA) ?? -999) -
            (spotPriceChangePct(b.avgPurchasePrice, priceB) ?? -999);
          break;
        case 'pnl':
          cmp = assetTotalPnl(a, priceA) - assetTotalPnl(b, priceB);
          break;
        case 'purchaseCount':
          cmp = a.purchaseCount - b.purchaseCount;
          break;
      }
      return cmp * dir;
    });
  }, [assets, sortKey, sortDir, prices]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(
        key === 'pnl' || key === 'changePct' || key === 'totalCost' || key === 'value'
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

  if (assets.length === 0) {
    return (
      <div className="overflow-hidden rounded-xl border border-ink-800 bg-ink-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-800 px-4 py-3">
          <div>
            <p className="text-sm font-medium text-ink-200">{t('spotScreen.positionsTitle')}</p>
            <p className="mt-0.5 app-hint">{t('spotScreen.positionsHint')}</p>
          </div>
          <div
            className="inline-flex items-center gap-1 rounded-lg border border-ink-700 bg-ink-900/50 p-0.5"
            role="group"
            aria-label={t('spotScreen.listFilterLabel')}
          >
            <button
              type="button"
              onClick={() => onHideZeroBalanceChange(true)}
              aria-pressed={hideZeroBalance}
              className={`fluent-focus rounded-md px-2.5 py-1 text-xs font-medium transition ${
                hideZeroBalance
                  ? 'bg-accent text-ink-950'
                  : 'text-ink-400 hover:bg-ink-850 hover:text-ink-100'
              }`}
            >
              {t('spotScreen.listFilterActive')}
            </button>
            <button
              type="button"
              onClick={() => onHideZeroBalanceChange(false)}
              aria-pressed={!hideZeroBalance}
              className={`fluent-focus rounded-md px-2.5 py-1 text-xs font-medium transition ${
                !hideZeroBalance
                  ? 'bg-accent text-ink-950'
                  : 'text-ink-400 hover:bg-ink-850 hover:text-ink-100'
              }`}
            >
              {t('spotScreen.listFilterAll')}
            </button>
          </div>
        </div>
        <div className="px-6 py-16 text-center">
          <p className="text-sm text-ink-400">{t('spotScreen.emptyTitle')}</p>
          <p className="mt-1 text-xs text-ink-600">
            {hideZeroBalance ? t('spotScreen.emptyActiveHint') : t('spotScreen.emptyHint')}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-ink-800 bg-ink-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-800 px-4 py-3">
        <div>
          <p className="text-sm font-medium text-ink-200">{t('spotScreen.positionsTitle')}</p>
          <p className="mt-0.5 app-hint">{t('spotScreen.positionsHint')}</p>
        </div>
        <div
          className="inline-flex items-center gap-1 rounded-lg border border-ink-700 bg-ink-900/50 p-0.5"
          role="group"
          aria-label={t('spotScreen.listFilterLabel')}
        >
          <button
            type="button"
            onClick={() => onHideZeroBalanceChange(true)}
            aria-pressed={hideZeroBalance}
            className={`fluent-focus rounded-md px-2.5 py-1 text-xs font-medium transition ${
              hideZeroBalance
                ? 'bg-accent text-ink-950'
                : 'text-ink-400 hover:bg-ink-850 hover:text-ink-100'
            }`}
          >
            {t('spotScreen.listFilterActive')}
          </button>
          <button
            type="button"
            onClick={() => onHideZeroBalanceChange(false)}
            aria-pressed={!hideZeroBalance}
            className={`fluent-focus rounded-md px-2.5 py-1 text-xs font-medium transition ${
              !hideZeroBalance
                ? 'bg-accent text-ink-950'
                : 'text-ink-400 hover:bg-ink-850 hover:text-ink-100'
            }`}
          >
            {t('spotScreen.listFilterAll')}
          </button>
        </div>
      </div>

      {isDesktop ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead>
              <tr className="border-b border-ink-800">
                <th className={th} onClick={() => toggleSort('asset')}>
                  <span className="inline-flex items-center gap-1">
                    {t('spotScreen.colAsset')} <SortIcon k="asset" />
                  </span>
                </th>
                <th className={th} onClick={() => toggleSort('places')}>
                  <span className="inline-flex items-center gap-1">
                    {t('spotScreen.colPlace')} <SortIcon k="places" />
                  </span>
                </th>
                <th className={thRight} onClick={() => toggleSort('totalAmount')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    {t('spotScreen.colTotalAmount')} <SortIcon k="totalAmount" />
                  </span>
                </th>
                <th className={thRight} onClick={() => toggleSort('avgPurchasePrice')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    {t('spotScreen.colAvgPrice')} <SortIcon k="avgPurchasePrice" />
                  </span>
                </th>
                <th className={thRight} onClick={() => toggleSort('totalCost')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    {t('spotScreen.colInvested')} <SortIcon k="totalCost" />
                  </span>
                </th>
                <th className={thRight} onClick={() => toggleSort('currentPrice')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    {t('spotScreen.colCurrentPrice')} <SortIcon k="currentPrice" />
                  </span>
                </th>
                <th className={thRight} onClick={() => toggleSort('value')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    {t('spotScreen.colValue')} <SortIcon k="value" />
                  </span>
                </th>
                <th className={thRight} onClick={() => toggleSort('changePct')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    {t('spotScreen.colChange')} <SortIcon k="changePct" />
                  </span>
                </th>
                <th className={thRight} onClick={() => toggleSort('pnl')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    PnL <SortIcon k="pnl" />
                  </span>
                </th>
                <th className={thRight} onClick={() => toggleSort('purchaseCount')}>
                  <span className="inline-flex items-center justify-end gap-1">
                    {t('spotScreen.colPurchases')} <SortIcon k="purchaseCount" />
                  </span>
                </th>
                <th className="w-10 px-2 py-3" />
              </tr>
            </thead>
            <tbody>
              {displayed.map((group) => {
                const currentPrice = getAssetPrice(prices, group.asset);
                const value = spotCurrentValue(group.totalAmount, currentPrice);
                const changePct = spotPriceChangePct(group.avgPurchasePrice, currentPrice);
                const pnl = assetTotalPnl(group, currentPrice);
                const mismatch = assetHasPortfolioReconcileMismatch(purchases, holdings, group.asset);
                return (
                  <tr
                    key={group.asset}
                    onClick={() => onSelect(group.asset)}
                    className="group cursor-pointer border-b border-ink-800/80 last:border-0 hover:bg-accent/5"
                  >
                    <td className="px-3 py-3 font-semibold text-success">
                      {group.asset}
                      {mismatch && (
                        <span
                          className="ml-1.5 text-warning"
                          title={t('spotScreen.reconcileAssetMismatch')}
                        >
                          ⚠
                        </span>
                      )}
                    </td>
                    <td className="max-w-[220px] px-3 py-3">
                      <div className="spot-places-cell">{renderPlaceBadges(group.placeLabels)}</div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-ink-100">
                      {formatSpotAmount(group.totalAmount)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-ink-200">
                      {formatPrice(group.avgPurchasePrice)}
                    </td>
                    <td className="px-3 py-3 text-right text-ink-300">
                      {formatMoney(group.totalCost)}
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
                    <td className="px-3 py-3 text-right text-ink-400">{group.purchaseCount}</td>
                    <td className="px-2 py-3 text-ink-500 group-hover:text-accent">
                      <ChevronRight size={16} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="divide-y divide-ink-800">
          {displayed.map((group) => {
            const currentPrice = getAssetPrice(prices, group.asset);
            const value = spotCurrentValue(group.totalAmount, currentPrice);
            const changePct = spotPriceChangePct(group.avgPurchasePrice, currentPrice);
            const pnl = assetTotalPnl(group, currentPrice);
            return (
              <button
                key={group.asset}
                type="button"
                onClick={() => onSelect(group.asset)}
                className="fluent-focus w-full p-4 text-left transition hover:bg-accent/5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="text-base font-semibold text-success">{group.asset}</span>
                    <div className="mt-1 spot-places-cell">{renderPlaceBadges(group.placeLabels)}</div>
                    <p className="mt-2 font-mono text-sm text-ink-200">
                      {formatSpotAmount(group.totalAmount)} · {t('spotScreen.colAvgPrice')}{' '}
                      {formatPrice(group.avgPurchasePrice)}
                    </p>
                    <p className="mt-1 text-xs text-ink-500">
                      {t('spotScreen.colPurchases')}: {group.purchaseCount}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-medium text-ink-100">
                      {value != null ? formatMoney(value) : '—'}
                    </p>
                    <p className={`mt-0.5 text-xs font-medium ${pnlToneClass(changePct)}`}>
                      {formatSpotPct(changePct)}
                    </p>
                    <p className={`text-xs ${pnlToneClass(pnl)}`}>{formatSpotPnl(pnl)}</p>
                    <ChevronRight size={16} className="ml-auto mt-2 text-ink-500" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
});
