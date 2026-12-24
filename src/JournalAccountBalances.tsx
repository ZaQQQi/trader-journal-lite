import { memo, useMemo } from 'react';
import { Loader2, RefreshCw, Wallet } from 'lucide-react';
import { formatLocaleTime } from '@/i18n/localeFormat';
import { usePreferences } from '@/PreferencesContext';
import { formatMoney } from '@/types';
import { shortHyperWalletAddress } from '@/hyperliquidSyncWallets';
import {
  mergeHyperAndAsterBalances,
  sumJournalAccountBalances,
  type JournalAccountBalanceRow,
} from '@/journalAccountBalanceModel';

type Props = {
  /** Hyper Connected DEX balances. */
  balances: JournalAccountBalanceRow[];
  /** Aster Connected DEX balances (public API). */
  asterBalances?: JournalAccountBalanceRow[];
  loading: boolean;
  lastUpdated: Date | null;
  hasHl: boolean;
  hasAster?: boolean;
  error?: string | null;
  onRefresh: () => void;
};

function BalanceCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'success' | 'danger' | 'default';
}) {
  const color =
    tone === 'success' ? 'text-success' : tone === 'danger' ? 'text-danger' : 'text-ink-100';
  return (
    <div className="rounded-lg border border-ink-800 bg-ink-850/60 px-3 py-2.5">
      <p className="text-[11px] font-medium uppercase tracking-wide text-ink-500">{label}</p>
      <p className={`mt-1 text-base font-semibold tabular-nums ${color}`}>{value}</p>
    </div>
  );
}

function VenueBadge({ venue }: { venue: 'hyperliquid' | 'aster' }) {
  const { t } = usePreferences();
  const label = venue === 'aster' ? t('positions.venueAster') : t('positions.venueHyper');
  return (
    <span
      data-testid={`balance-venue-${venue}`}
      className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
        venue === 'aster'
          ? 'bg-amber-500/15 text-amber-200'
          : 'bg-accent/15 text-accent'
      }`}
    >
      {label}
    </span>
  );
}

export default memo(function JournalAccountBalances({
  balances,
  asterBalances = [],
  loading,
  lastUpdated,
  hasHl,
  hasAster = false,
  error,
  onRefresh,
}: Props) {
  const { t, preferences } = usePreferences();
  const rows = useMemo(
    () => mergeHyperAndAsterBalances(balances, asterBalances),
    [balances, asterBalances],
  );
  const totals = useMemo(() => sumJournalAccountBalances(rows), [rows]);
  const hasSource = hasHl || hasAster || rows.length > 0;

  if (!hasSource) {
    return (
      <section className="mb-5 rounded-xl border border-ink-800 bg-ink-900 px-4 py-4 sm:px-5">
        <div className="flex items-center gap-2">
          <Wallet size={18} className="text-accent" />
          <h2 className="text-sm font-semibold text-ink-100">{t('positions.balancesTitle')}</h2>
        </div>
        <p className="mt-2 app-hint-sm">{t('positions.balancesHint')}</p>
      </section>
    );
  }

  return (
    <section
      className="mb-5 rounded-xl border border-accent/20 bg-ink-900"
      data-testid="journal-account-balances"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-800 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2">
          <Wallet size={18} className="text-accent" />
          <div>
            <h2 className="text-sm font-semibold text-ink-100">{t('positions.balancesTitle')}</h2>
            <p className="app-hint">
              {rows.length > 0
                ? t('positions.balancesWallets', { n: totals.walletCount })
                : t('positions.balancesLoading')}
              {lastUpdated && (
                <>
                  {' '}
                  ·{' '}
                  {formatLocaleTime(lastUpdated, preferences.locale, {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </>
              )}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          disabled={loading}
          title={t('common.refresh')}
          className="fluent-focus flex items-center gap-1.5 rounded-lg border border-ink-700 px-2.5 py-1.5 text-xs text-ink-300 transition hover:bg-ink-800 disabled:opacity-50"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          {t('common.refresh')}
        </button>
      </div>

      <div className="px-4 py-3 sm:px-5">
        {loading && rows.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-6 app-hint-sm">
            <Loader2 size={18} className="animate-spin text-accent" />
            {t('wallets.loading')}
          </div>
        ) : rows.length === 0 ? (
          <p className="py-4 text-center app-hint-sm text-warning">
            {error?.trim() || t('positions.balancesEmpty')}
          </p>
        ) : (
          <div className="space-y-4">
            {rows.length > 1 && (
              <div data-testid="journal-balances-total">
                <p className="mb-2 text-xs font-medium text-ink-400">
                  {t('positions.balancesTotal')}
                </p>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  <BalanceCard
                    label={t('positions.balancesTotalValue')}
                    value={formatMoney(totals.accountValue)}
                  />
                  <BalanceCard
                    label={t('wallets.spotBalance')}
                    value={formatMoney(totals.spotUsd)}
                  />
                  <BalanceCard
                    label={t('wallets.perpUpnl')}
                    value={formatMoney(totals.perpUpnl)}
                    tone={totals.perpUpnl >= 0 ? 'success' : 'danger'}
                  />
                  <BalanceCard
                    label={t('wallets.marginUsed')}
                    value={formatMoney(totals.marginUsed)}
                  />
                  <BalanceCard
                    label={t('wallets.withdrawable')}
                    value={formatMoney(totals.withdrawable)}
                  />
                </div>
              </div>
            )}

            {rows.map((row) => (
              <div
                key={`${row.venue}-${row.address}`}
                data-testid={`balance-card-${row.venue}-${row.address.slice(0, 8)}`}
              >
                <p className="mb-2 flex flex-wrap items-center text-xs font-medium text-ink-400">
                  <span>{row.name}</span>
                  <VenueBadge venue={row.venue} />
                  <span className="ml-2 font-mono text-ink-600">
                    {shortHyperWalletAddress(row.address)}
                  </span>
                </p>
                {row.unavailable ? (
                  <p className="rounded-lg border border-ink-800 bg-ink-850/40 px-3 py-3 app-hint-sm text-warning">
                    {t('positions.balancesNoData')}
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                    <BalanceCard
                      label={t('wallets.totalValue')}
                      value={formatMoney(row.summary.totalEquity)}
                    />
                    <BalanceCard
                      label={t('wallets.spotBalance')}
                      value={formatMoney(row.spotUsd)}
                    />
                    <BalanceCard
                      label={t('wallets.perpUpnl')}
                      value={formatMoney(row.summary.perpUpnl)}
                      tone={row.summary.perpUpnl >= 0 ? 'success' : 'danger'}
                    />
                    <BalanceCard
                      label={t('wallets.marginUsed')}
                      value={formatMoney(row.summary.marginUsed)}
                    />
                    <BalanceCard
                      label={t('wallets.withdrawable')}
                      value={formatMoney(row.summary.withdrawable)}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
});
