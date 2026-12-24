import { useCallback, useState } from 'react';
import { formatLocaleTime } from '@/i18n/localeFormat';
import { usePreferences } from '@/PreferencesContext';
import JournalAccountBalances from '@/JournalAccountBalances';
import JournalOpenPositions from '@/JournalOpenPositions';
import JournalStatsSummary from '@/JournalStatsSummary';
import GoalsProgressPanel from '@/GoalsProgressPanel';
import PortfolioRiskPanel from '@/PortfolioRiskPanel';
import TradeTable, { type TradeTableSelectionChange } from '@/TradeTable';
import type { JournalLayoutProps } from '@/layouts/journal/journalLayoutProps';

export default function JournalClassicLayout({
  trades,
  myWallets,
  live,
  prices,
  pricesLastUpdated,
  hasOpenLive,
  onEdit,
  onDelete,
  onClearClosed,
  statusFilter,
  onStatusFilterChange,
}: JournalLayoutProps) {
  const showAccountBalances = statusFilter === 'open';
  const showOpenPositions = statusFilter === 'open' || statusFilter === 'all';

  const [selection, setSelection] = useState<TradeTableSelectionChange | null>(null);
  const statsTrades = selection?.selectionTrades ?? trades;
  const statsWalletLabel = selection?.walletLabel ?? null;
  const statsPeriodRange = selection?.periodRange ?? null;

  const handleSelectionChange = useCallback((change: TradeTableSelectionChange) => {
    setSelection(change);
  }, []);

  return (
    <div className="journal-view" data-testid="journal-layout" data-layout="classic">
      <div className="mb-4">
        <GoalsProgressPanel />
      </div>
      {showOpenPositions && (
        <>
          {showAccountBalances && (
            <JournalAccountBalances
              balances={live.hlBalances}
              asterBalances={live.asterBalances}
              loading={live.loading}
              lastUpdated={live.lastUpdated}
              hasHl={live.hasHl}
              hasAster={live.hasAster}
              error={live.hlError ?? live.asterError}
              onRefresh={live.refresh}
            />
          )}
          <div className="mb-4">
            <PortfolioRiskPanel live={live} trades={trades} compact />
          </div>
          <JournalOpenPositions
            trades={trades}
            prices={prices}
            hlPositions={live.hlPositions}
            asterPositions={live.asterPositions}
            myWallets={myWallets}
            loading={live.loading}
            lastUpdated={live.lastUpdated}
            error={live.error ?? live.asterError}
            refresh={live.refresh}
            hasHl={live.hasHl}
            hasAster={live.hasAster}
            hasSource={live.hasSource}
          />
        </>
      )}
      <JournalStatsSummary
        trades={statsTrades}
        prices={prices}
        hlPositions={live.hlPositions}
        asterPositions={live.asterPositions}
        statusFilter={statusFilter}
        walletLabel={statsWalletLabel}
        periodRange={statsPeriodRange}
      />
      <TradeTable
        trades={trades}
        prices={prices}
        hlPositionMeta={live.hlPositions}
        asterPositionMeta={live.asterPositions}
        statusFilter={statusFilter}
        onStatusFilterChange={onStatusFilterChange}
        onSelectionChange={handleSelectionChange}
        onEdit={onEdit}
        onDelete={onDelete}
        onClearClosed={onClearClosed}
      />
      <JournalPriceNote
        hasOpenLive={hasOpenLive && showOpenPositions}
        lastUpdated={pricesLastUpdated}
      />
    </div>
  );
}

function JournalPriceNote({
  hasOpenLive,
  lastUpdated,
}: {
  hasOpenLive: boolean;
  lastUpdated: Date | null;
}) {
  const { t, preferences } = usePreferences();
  if (!hasOpenLive || !lastUpdated) return null;
  const time = formatLocaleTime(lastUpdated, preferences.locale, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  return <p className="mt-4 text-center app-hint">{t('positions.pricesUpdated', { time })}</p>;
}
