import { memo, useMemo, useState } from 'react';
import { Briefcase, MapPin, Coins, PieChart, Warehouse } from 'lucide-react';
import {
  type CryptoHolding,
  type CryptoHoldingInput,
  STORAGE_TYPE_LABELS,
  storageTypeClass,
  compareStorageLocationTypes,
  sumHoldingsUsd,
  countUniquePortfolioAssets,
  filterHoldingsByStoragePlace,
  storageLocationKey,
  type StorageLocationType,
} from '@/portfolioTypes';
import { formatMoney } from '@/types';
import { getAssetPrice } from '@/cryptoPrices';
import { useHoldingsPrices } from '@/useHoldingsPrices';
import HoldingsTable from '@/HoldingsTable';
import PortfolioAssetsSummaryModal from '@/PortfolioAssetsSummaryModal';
import PortfolioStorageSummaryModal from '@/PortfolioStorageSummaryModal';
import PortfolioOnchainPanel from '@/PortfolioOnchainPanel';
import { usePreferences } from '@/PreferencesContext';
import { formatLocaleTime } from '@/i18n/localeFormat';
import type { MyWalletEntry } from '@/myWalletTypes';

type Props = {
  holdings: CryptoHolding[];
  wallets: MyWalletEntry[];
  onEdit: (holding: CryptoHolding) => void;
  onDelete: (id: string) => void;
  onSaveHolding: (data: CryptoHoldingInput, id?: string) => void;
};

export default memo(function PortfolioView({
  holdings,
  wallets,
  onEdit,
  onDelete,
  onSaveHolding,
}: Props) {
  const [showSummary, setShowSummary] = useState(false);
  const [showStorageSummary, setShowStorageSummary] = useState(false);
  const [storageTypeFilter, setStorageTypeFilter] = useState<StorageLocationType | null>(null);
  const [locationFilter, setLocationFilter] = useState('');
  const { t, preferences } = usePreferences();
  const { prices, changes24h, lastUpdated, loading: priceLoading } = useHoldingsPrices(holdings);
  const stats = useMemo(() => {
    const assets = countUniquePortfolioAssets(holdings);
    const locations = new Set(holdings.map((h) => storageLocationKey(h)));
    const { totalUsd, pricedCount } = sumHoldingsUsd(holdings, (asset) =>
      getAssetPrice(prices, asset),
    );
    return { assets, locations: locations.size, totalUsd, pricedCount, entries: holdings.length };
  }, [holdings, prices]);

  const hasPlaceFilter = storageTypeFilter != null || locationFilter !== '';

  const placeStats = useMemo(() => {
    const scoped = filterHoldingsByStoragePlace(holdings, {
      storageType: storageTypeFilter,
      locationKey: locationFilter,
    });
    const assets = countUniquePortfolioAssets(scoped);
    const locations = new Set(scoped.map((h) => storageLocationKey(h)));
    const { totalUsd, pricedCount } = sumHoldingsUsd(scoped, (asset) =>
      getAssetPrice(prices, asset),
    );
    return { assets, locations: locations.size, totalUsd, pricedCount, entries: scoped.length };
  }, [holdings, prices, storageTypeFilter, locationFilter]);

  const headline = hasPlaceFilter ? placeStats : stats;

  const typeCounts = useMemo(() => {
    const counts = {} as Record<StorageLocationType, number>;
    for (const h of holdings) {
      counts[h.storageType] = (counts[h.storageType] ?? 0) + 1;
    }
    return counts;
  }, [holdings]);

  return (
    <div className="portfolio-view space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="reveal rounded-xl border border-ink-800 bg-gradient-to-br from-ink-900 to-ink-950 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-ink-500">
              <Coins size={15} className="text-accent" />
              <span className="text-[11px] font-medium uppercase tracking-wider">
                {t('portfolioScreen.assets')}
              </span>
            </div>
          </div>
          <p className="mt-3 text-3xl font-semibold tabular-nums text-ink-100">{headline.assets}</p>
          <p className="mt-1 app-hint">
            {t('portfolioScreen.entries', { n: headline.entries })}
            {hasPlaceFilter && (
              <>
                {' · '}
                <span className="text-ink-500">{t('portfolioScreen.ofTotal', { n: stats.assets })}</span>
              </>
            )}
          </p>
        </div>

        <div className="reveal rounded-xl border border-ink-800 bg-gradient-to-br from-ink-900 to-ink-950 p-4">
          <div className="flex items-center gap-2 text-ink-500">
            <MapPin size={15} className="text-warning" />
            <span className="text-[11px] font-medium uppercase tracking-wider">
              {t('portfolioScreen.locations')}
            </span>
          </div>
          <p className="mt-3 text-3xl font-semibold tabular-nums text-ink-100">{headline.locations}</p>
          <p className="mt-1 app-hint">{t('portfolioScreen.locationsHint')}</p>
        </div>

        <div className="reveal rounded-xl border border-accent/25 bg-gradient-to-br from-accent/10 to-ink-950 p-4">
          <div className="flex items-center gap-2 text-accent">
            <Briefcase size={15} />
            <span className="text-[11px] font-medium uppercase tracking-wider">
              {t('portfolioScreen.valuation')}
            </span>
          </div>
          <p className="mt-3 text-3xl font-semibold tabular-nums text-accent">
            {headline.pricedCount > 0 ? formatMoney(headline.totalUsd) : '—'}
          </p>
          <p className="mt-1 app-hint">
            {priceLoading
              ? t('portfolioScreen.priceUpdating')
              : hasPlaceFilter
                ? t('portfolioScreen.valuationWhole', { total: formatMoney(stats.totalUsd) })
                : lastUpdated
                  ? `CoinGecko · ${formatLocaleTime(lastUpdated, preferences.locale)}`
                  : stats.pricedCount > 0
                    ? t('portfolioScreen.pricedLive', {
                        n: stats.pricedCount,
                        total: holdings.length,
                      })
                    : t('portfolioScreen.addAssets')}
          </p>
          {hasPlaceFilter && !priceLoading && lastUpdated && (
            <p className="mt-0.5 text-[11px] text-ink-600">
              {t('portfolioScreen.valuationFiltered')} · CoinGecko ·{' '}
              {formatLocaleTime(lastUpdated, preferences.locale)}
            </p>
          )}
        </div>
      </div>

      {holdings.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setShowSummary(true)}
            className="fluent-focus group reveal flex items-start gap-3 rounded-xl border border-ink-800 bg-ink-900 p-4 text-left transition hover:border-accent/30 hover:bg-ink-850"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent transition group-hover:bg-accent/15">
              <PieChart size={18} />
            </div>
            <div>
              <p className="text-sm font-semibold text-ink-100">
                {t('portfolioScreen.summaryAssets')}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-500">
                Сколько каждой монеты и на каких площадках
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setShowStorageSummary(true)}
            className="fluent-focus group reveal flex items-start gap-3 rounded-xl border border-ink-800 bg-ink-900 p-4 text-left transition hover:border-accent/30 hover:bg-ink-850"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-warning/10 text-warning transition group-hover:bg-warning/15">
              <Warehouse size={18} />
            </div>
            <div>
              <p className="text-sm font-semibold text-ink-100">
                {t('portfolioScreen.summaryStorage')}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-500">
                Что лежит на Binance, Ledger и других местах
              </p>
            </div>
          </button>
        </div>
      )}

      {holdings.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] font-medium uppercase tracking-wider text-ink-500">
            Фильтр по типу хранения
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStorageTypeFilter(null)}
              className={`fluent-focus rounded-full px-3 py-1.5 text-xs font-medium transition ${
                storageTypeFilter == null
                  ? 'bg-accent/15 text-accent ring-1 ring-accent/30'
                  : 'border border-ink-700 text-ink-400 hover:bg-ink-850 hover:text-ink-200'
              }`}
            >
              {t('portfolioScreen.filterAll')} · {holdings.length}
            </button>
            {(Object.keys(STORAGE_TYPE_LABELS) as StorageLocationType[])
              .filter((type) => (typeCounts[type] ?? 0) > 0)
              .sort(compareStorageLocationTypes)
              .map((type) => {
                const count = typeCounts[type] ?? 0;
                const active = storageTypeFilter === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setStorageTypeFilter((prev) => (prev === type ? null : type))}
                    className={`fluent-focus storage-type-pill ${storageTypeClass(type)} rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? 'ring-2 ring-accent/50 ring-offset-1 ring-offset-ink-950'
                        : 'opacity-90 hover:opacity-100'
                    }`}
                  >
                    {STORAGE_TYPE_LABELS[type]} · {count}
                  </button>
                );
              })}
          </div>
          {storageTypeFilter != null && (
            <p className="app-hint">
              Показаны только:{' '}
              <strong className="text-ink-300">{STORAGE_TYPE_LABELS[storageTypeFilter]}</strong>
              {' · '}
              <button
                type="button"
                onClick={() => setStorageTypeFilter(null)}
                className="text-accent underline-offset-2 hover:underline"
              >
                сбросить
              </button>
            </p>
          )}
        </div>
      )}

      <PortfolioOnchainPanel
        holdings={holdings}
        wallets={wallets}
        onAcceptAmount={(holdingId, amount) => {
          const current = holdings.find((h) => h.id === holdingId);
          if (!current) return;
          onSaveHolding(
            {
              asset: current.asset,
              amount,
              storageType: current.storageType,
              storageLabel: current.storageLabel,
              note: current.note,
            },
            holdingId,
          );
        }}
      />

      <HoldingsTable
        holdings={holdings}
        prices={prices}
        onEdit={onEdit}
        onDelete={onDelete}
        storageTypeFilter={storageTypeFilter}
        onStorageTypeFilterChange={setStorageTypeFilter}
        locationFilter={locationFilter}
        onLocationFilterChange={setLocationFilter}
      />

      {showSummary && (
        <PortfolioAssetsSummaryModal
          holdings={holdings}
          prices={prices}
          changes24h={changes24h}
          lastUpdated={lastUpdated}
          onClose={() => setShowSummary(false)}
        />
      )}

      {showStorageSummary && (
        <PortfolioStorageSummaryModal
          holdings={holdings}
          prices={prices}
          changes24h={changes24h}
          lastUpdated={lastUpdated}
          onClose={() => setShowStorageSummary(false)}
        />
      )}
    </div>
  );
});
