import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRightLeft, Coins, DollarSign, MinusCircle, PlusCircle, TrendingUp } from 'lucide-react';
import { type CryptoHolding } from '@/portfolioTypes';
import { type SpotTransferInput } from '@/spotTypes';
import { getAssetPrice } from '@/cryptoPrices';
import { useSymbolPrices } from '@/useHoldingsPrices';
import {
  type SpotPurchase,
  type SpotPurchaseInput,
  formatSpotAmount,
  formatSpotPnl,
  formatSpotPct,
  formatMoney,
  formatPrice,
  groupSpotByAsset,
  filterSpotDetailPurchases,
  SPOT_DUST_EPS,
  pnlToneClass,
  spotCurrentValue,
  spotPriceChangePct,
  summarizeSpotPurchases,
} from '@/spotTypes';
import { canonicalPortfolioAsset, storageNameClass } from '@/portfolioTypes';
import SpotAssetPositionsTable from '@/SpotAssetPositionsTable';
import SpotPurchasesTable from '@/SpotPurchasesTable';
import { usePreferences } from '@/PreferencesContext';
import { formatLocaleTime } from '@/i18n/localeFormat';

type Props = {
  purchases: SpotPurchase[];
  holdings: CryptoHolding[];
  onEdit: (purchase: SpotPurchase) => void;
  onDelete: (id: string) => void;
  onAddSale: (defaults: SpotPurchaseInput, maxAmount?: number) => void;
  onAddPurchase: (defaults: SpotPurchaseInput) => void;
  onAddTransfer: (asset: string) => void;
  onDraftTransfer: (draft: SpotTransferInput) => void;
};

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function assetDefaults(asset: string, side: 'buy' | 'sell'): SpotPurchaseInput {
  return {
    asset,
    storageType: 'exchange',
    storageLabel: '',
    side,
    purchaseDate: todayIsoDate(),
    purchasePrice: 0,
    amount: 0,
  };
}

function renderPlaceBadges(labels: string[]) {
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

export default function SpotTradingView({
  purchases,
  holdings,
  onEdit,
  onDelete,
  onAddSale,
  onAddPurchase,
  onAddTransfer,
  onDraftTransfer,
}: Props) {
  const { t, preferences } = usePreferences();
  const [selectedAsset, setSelectedAsset] = useState<string | null>(null);
  const [hideZeroBalance, setHideZeroBalance] = useState(true);
  const groupingOptions = useMemo(() => ({ hideZeroBalance }), [hideZeroBalance]);
  const symbols = useMemo(() => purchases.map((p) => p.asset), [purchases]);
  const { prices, lastUpdated, loading } = useSymbolPrices(symbols);

  const assetGroups = useMemo(
    () => groupSpotByAsset(purchases, groupingOptions),
    [purchases, groupingOptions],
  );

  const selectedAssetGroup = useMemo(() => {
    if (!selectedAsset) return null;
    return (
      groupSpotByAsset(purchases, { hideZeroBalance: false }).find(
        (group) => group.asset === selectedAsset,
      ) ?? null
    );
  }, [purchases, selectedAsset]);

  useEffect(() => {
    if (!selectedAsset || !hideZeroBalance) return;
    if (selectedAssetGroup && selectedAssetGroup.totalAmount <= SPOT_DUST_EPS) {
      setSelectedAsset(null);
    }
  }, [hideZeroBalance, selectedAsset, selectedAssetGroup]);

  const detailAssetPurchases = useMemo(() => {
    if (!selectedAsset) return [];
    return purchases.filter((p) => canonicalPortfolioAsset(p.asset) === selectedAsset);
  }, [purchases, selectedAsset]);

  const detailPurchases = useMemo(
    () => filterSpotDetailPurchases(detailAssetPurchases),
    [detailAssetPurchases],
  );

  const stats = useMemo(
    () => summarizeSpotPurchases(purchases, (asset) => getAssetPrice(prices, asset)),
    [purchases, prices],
  );

  const totalChangePct =
    stats.totalCost > 0 && stats.pricedCount > 0
      ? ((stats.totalValue - stats.totalCost) / stats.totalCost) * 100
      : null;

  const selectedCurrentPrice = selectedAssetGroup
    ? getAssetPrice(prices, selectedAssetGroup.asset)
    : undefined;
  const selectedValue = selectedAssetGroup
    ? spotCurrentValue(selectedAssetGroup.totalAmount, selectedCurrentPrice)
    : null;
  const selectedPnl = selectedAssetGroup
    ? selectedAssetGroup.realizedPnl +
      (selectedValue != null ? selectedValue - selectedAssetGroup.totalCost : 0)
    : null;
  const selectedChangePct = selectedAssetGroup
    ? spotPriceChangePct(selectedAssetGroup.avgPurchasePrice, selectedCurrentPrice)
    : null;

  return (
    <div className="spot-trading-view space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="reveal rounded-xl border border-ink-800 bg-ink-900 p-4">
          <div className="flex items-center gap-2 text-ink-500">
            <Coins size={14} />
            <span className="text-[11px] uppercase tracking-wider">
              {t('spotScreen.positions')}
            </span>
          </div>
          <p className="mt-2 text-2xl font-semibold text-ink-100">{stats.assetCount}</p>
          <p className="mt-0.5 app-hint">
            {t('spotScreen.purchasesTotal', { n: stats.entryCount })}
            {stats.realizedPnl !== 0 && (
              <>
                {' '}
                · {t('spotScreen.realized')}: {formatSpotPnl(stats.realizedPnl)}
              </>
            )}
          </p>
        </div>

        <div className="reveal rounded-xl border border-ink-800 bg-ink-900 p-4">
          <div className="flex items-center gap-2 text-ink-500">
            <DollarSign size={14} />
            <span className="text-[11px] uppercase tracking-wider">{t('spotScreen.invested')}</span>
          </div>
          <p className="mt-2 text-lg font-semibold text-ink-100">
            {formatMoney(stats.totalCost)}
            <span className="mx-1 text-ink-600">→</span>
            <span className="text-accent">
              {stats.pricedCount > 0 ? formatMoney(stats.totalValue) : '—'}
            </span>
          </p>
          <p className="mt-0.5 app-hint">
            {loading
              ? t('spotScreen.priceUpdating')
              : lastUpdated
                ? `${formatLocaleTime(lastUpdated, preferences.locale)}`
                : t('spotScreen.currentPrices')}
          </p>
        </div>

        <div className="reveal rounded-xl border border-ink-800 bg-ink-900 p-4">
          <div className="flex items-center gap-2 text-ink-500">
            <TrendingUp size={14} />
            <span className="text-[11px] uppercase tracking-wider">{t('spotScreen.result')}</span>
          </div>
          <p
            className={`mt-2 text-2xl font-semibold ${pnlToneClass(stats.pricedCount > 0 ? stats.totalPnl : null)}`}
          >
            {stats.pricedCount > 0 ? formatSpotPnl(stats.totalPnl) : '—'}
          </p>
          <p className={`mt-0.5 text-xs font-medium ${pnlToneClass(totalChangePct)}`}>
            {formatSpotPct(totalChangePct)} {t('spotScreen.fromCost')}
          </p>
        </div>
      </div>

      {selectedAssetGroup ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedAsset(null)}
              className="fluent-focus inline-flex items-center gap-1.5 rounded-lg border border-ink-700 px-3 py-1.5 text-sm text-ink-300 transition hover:bg-ink-850 hover:text-ink-100"
            >
              <ArrowLeft size={16} />
              {t('spotScreen.backToPositions')}
            </button>
            <button
              type="button"
              onClick={() => onAddPurchase(assetDefaults(selectedAssetGroup.asset, 'buy'))}
              className="fluent-focus inline-flex items-center gap-1.5 rounded-lg border border-success/30 bg-success/10 px-3 py-1.5 text-sm font-medium text-success transition hover:bg-success/15"
            >
              <PlusCircle size={16} />
              {t('spotScreen.addBuy')}
            </button>
            {selectedAssetGroup.totalAmount > SPOT_DUST_EPS && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onAddSale(
                      assetDefaults(selectedAssetGroup.asset, 'sell'),
                      selectedAssetGroup.totalAmount,
                    )
                  }
                  className="fluent-focus inline-flex items-center gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-3 py-1.5 text-sm font-medium text-danger transition hover:bg-danger/15"
                >
                  <MinusCircle size={16} />
                  {t('spotScreen.addSale')}
                </button>
                <button
                  type="button"
                  onClick={() => onAddTransfer(selectedAssetGroup.asset)}
                  className="fluent-focus inline-flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-sm font-medium text-sky-300 transition hover:bg-sky-500/15"
                >
                  <ArrowRightLeft size={16} />
                  {t('spotScreen.transferSubmit')}
                </button>
              </>
            )}
          </div>

          <section className="rounded-xl border border-accent/20 bg-ink-900 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-success">{selectedAssetGroup.asset}</h2>
                {selectedAssetGroup.placeLabels.length > 0 && (
                  <div className="mt-1 spot-places-cell">{renderPlaceBadges(selectedAssetGroup.placeLabels)}</div>
                )}
                <p className="mt-2 app-hint">
                  {t('spotScreen.detailTransactions', {
                    buys: selectedAssetGroup.purchaseCount,
                    sells: selectedAssetGroup.sellCount,
                  })}
                  {selectedAssetGroup.transferCount > 0 && (
                    <>
                      {' '}
                      · {t('spotScreen.transferCount', { n: selectedAssetGroup.transferCount })}
                    </>
                  )}
                  {selectedAssetGroup.realizedPnl !== 0 && (
                    <>
                      {' '}
                      · {t('spotScreen.realized')}: {formatSpotPnl(selectedAssetGroup.realizedPnl)}
                    </>
                  )}
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-ink-500">
                    {t('spotScreen.colTotalAmount')}
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold text-ink-100">
                    {formatSpotAmount(selectedAssetGroup.totalAmount)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-ink-500">
                    {t('spotScreen.colAvgPrice')}
                  </p>
                  <p className="mt-1 font-mono text-sm text-ink-200">
                    {formatPrice(selectedAssetGroup.avgPurchasePrice)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-ink-500">
                    {t('spotScreen.colInvested')}
                  </p>
                  <p className="mt-1 text-sm font-medium text-ink-100">
                    {formatMoney(selectedAssetGroup.totalCost)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-ink-500">PnL</p>
                  <p className={`mt-1 text-sm font-semibold ${pnlToneClass(selectedPnl)}`}>
                    {formatSpotPnl(selectedPnl)}
                    <span className={`ml-2 text-xs ${pnlToneClass(selectedChangePct)}`}>
                      {formatSpotPct(selectedChangePct)}
                    </span>
                  </p>
                </div>
              </div>
            </div>
          </section>

          <SpotPurchasesTable
            purchases={detailPurchases}
            holdingsSourcePurchases={detailAssetPurchases}
            transferLookupPurchases={detailAssetPurchases}
            holdings={holdings}
            prices={prices}
            onEdit={onEdit}
            onDelete={onDelete}
            onDraftTransfer={onDraftTransfer}
            detailMode
          />
        </div>
      ) : (
        <SpotAssetPositionsTable
          assets={assetGroups}
          prices={prices}
          purchases={purchases}
          holdings={holdings}
          onSelect={setSelectedAsset}
          hideZeroBalance={hideZeroBalance}
          onHideZeroBalanceChange={setHideZeroBalance}
        />
      )}
    </div>
  );
}
