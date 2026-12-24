import { memo, useCallback, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { usePreferences } from '@/PreferencesContext';
import { buildPositionMetaMap } from '@/dexPositionMeta';
import type { HlWalletPosition } from '@/hyperliquidApi';
import type { AsterWalletPosition } from '@/asterApi';
import {
  computeSummaryStats,
  filterTradesForSummaryScope,
  formatProfitFactor,
  type SummaryInstrumentScope,
} from '@/journalTradeStats';
import type { JournalPeriodRange } from '@/journalPeriodFilter';
import { formatMoney, formatPct, getTradePnl, type Trade } from '@/types';
import type { TradeStatusFilter } from '@/TradeTable';

const COLLAPSED_KEY = 'tj-journal-stats-summary-collapsed';
const SCOPE_KEY = 'tj-journal-stats-summary-scope';

function readScope(): SummaryInstrumentScope {
  try {
    const v = localStorage.getItem(SCOPE_KEY);
    if (v === 'perps' || v === 'perps_spot') return v;
  } catch {
    /* ignore */
  }
  return 'perps_spot';
}

function writeScope(scope: SummaryInstrumentScope): void {
  try {
    localStorage.setItem(SCOPE_KEY, scope);
  } catch {
    /* ignore */
  }
}

type Props = {
  /** Trades already scoped by table selection filters. */
  trades: Trade[];
  prices: Map<string, number>;
  hlPositions: HlWalletPosition[];
  asterPositions: AsterWalletPosition[];
  statusFilter: TradeStatusFilter;
  walletLabel?: string | null;
  /** When set, fees/funding clipped to window; trades already period-filtered preferred. */
  periodRange?: JournalPeriodRange | null;
};

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

function writeCollapsed(collapsed: boolean): void {
  try {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    /* ignore quota / private mode */
  }
}

function pnlClass(value: number): string {
  if (value > 0) return 'text-success';
  if (value < 0) return 'text-danger';
  return 'text-ink-200';
}

function StatRow({
  label,
  value,
  valueClass = 'text-ink-100',
}: {
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-0.5">
      <span className="text-xs text-ink-500 shrink-0">{label}</span>
      <span className={`text-sm font-medium tabular-nums text-right ${valueClass}`}>{value}</span>
    </div>
  );
}

function ExtremeRow({
  label,
  asset,
  pnl,
  pnlPct,
  emptyLabel,
}: {
  label: string;
  asset: string | null;
  pnl: number | null;
  pnlPct: number | null;
  emptyLabel: string;
}) {
  const value =
    asset != null && pnl != null && pnlPct != null
      ? `${asset} · ${formatMoney(pnl)} · ${formatPct(pnlPct)}`
      : emptyLabel;
  return (
    <StatRow
      label={label}
      value={value}
      valueClass={pnl == null ? 'text-ink-500' : pnlClass(pnl)}
    />
  );
}

export default memo(function JournalStatsSummary({
  trades,
  prices,
  hlPositions,
  asterPositions,
  statusFilter,
  walletLabel = null,
  periodRange = null,
}: Props) {
  const { t } = usePreferences();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [scope, setScope] = useState<SummaryInstrumentScope>(readScope);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      writeCollapsed(next);
      return next;
    });
  }, []);

  const onScopeChange = useCallback((next: SummaryInstrumentScope) => {
    setScope(next);
    writeScope(next);
  }, []);

  const scopedTrades = useMemo(
    () => filterTradesForSummaryScope(trades, scope),
    [trades, scope],
  );
  const metaMap = useMemo(
    () => buildPositionMetaMap(scopedTrades, hlPositions, asterPositions),
    [scopedTrades, hlPositions, asterPositions],
  );
  const summary = useMemo(
    () => computeSummaryStats(trades, prices, metaMap, scope, periodRange),
    [trades, prices, metaMap, scope, periodRange],
  );

  const openDimmed = statusFilter === 'closed';
  const closedDimmed = statusFilter === 'open';
  const wallet = walletLabel?.trim() || '';

  const openBest = summary.open.best
    ? getTradePnl(summary.open.best, prices, {
        marginUsed: metaMap.get(summary.open.best.id)?.marginUsed,
        unrealizedPnl: metaMap.get(summary.open.best.id)?.unrealizedPnl,
      })
    : null;
  const openWorst = summary.open.worst
    ? getTradePnl(summary.open.worst, prices, {
        marginUsed: metaMap.get(summary.open.worst.id)?.marginUsed,
        unrealizedPnl: metaMap.get(summary.open.worst.id)?.unrealizedPnl,
      })
    : null;
  const closedBest = summary.closed.best ? getTradePnl(summary.closed.best) : null;
  const closedWorst = summary.closed.worst ? getTradePnl(summary.closed.worst) : null;

  const totals = [
    {
      key: 'netPnl',
      label: t('summaryStats.netPnl'),
      value: formatMoney(summary.totalNetPnl),
      sub: `${t('summaryStats.grossPnl')} ${formatMoney(summary.totalPnl)}`,
      className: pnlClass(summary.totalNetPnl),
    },
    {
      key: 'trades',
      label: t('summaryStats.trades'),
      value: String(summary.totalCount),
      sub: null as string | null,
      className: 'text-ink-100',
    },
    {
      key: 'plus',
      label: t('summaryStats.plus'),
      value: `${summary.plusCount} · ${formatMoney(summary.plusSum)}`,
      sub: null as string | null,
      className: 'text-success',
    },
    {
      key: 'minus',
      label: t('summaryStats.minus'),
      value: `${summary.minusCount} · ${formatMoney(summary.minusSum)}`,
      sub: null as string | null,
      className: 'text-danger',
    },
    {
      key: 'winrate',
      label: t('summaryStats.winrate'),
      value:
        summary.closed.count > 0
          ? `${summary.closed.winrate.toFixed(1)}%`
          : '—',
      sub: null as string | null,
      className:
        summary.closed.count === 0
          ? 'text-ink-400'
          : summary.closed.winrate >= 50
            ? 'text-success'
            : 'text-warning',
    },
  ] as const;

  return (
    <section
      className="mb-5 rounded-xl border border-accent/20 bg-ink-900"
      data-testid="summary-stats"
    >
      <div className="flex items-start justify-between gap-3 border-b border-ink-800 px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-ink-100">{t('summaryStats.title')}</h2>
          <p className="app-hint" data-testid="summary-stats-subtitle">
            {wallet
              ? t('summaryStats.subtitleWallet', { wallet, n: summary.totalCount })
              : t('summaryStats.subtitle', { n: summary.totalCount })}
          </p>
        </div>
        <div className="flex flex-shrink-0 flex-wrap items-center justify-end gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-ink-400">
            <span className="sr-only">{t('summaryStats.scopeLabel')}</span>
            <select
              value={scope}
              onChange={(e) => onScopeChange(e.target.value as SummaryInstrumentScope)}
              className="rounded-lg border border-ink-700 bg-ink-850 px-2 py-1 text-xs font-medium text-ink-200 outline-none transition focus:border-accent"
              data-testid="summary-stats-scope"
              aria-label={t('summaryStats.scopeLabel')}
            >
              <option value="perps_spot">{t('summaryStats.scopePerpsSpot')}</option>
              <option value="perps">{t('summaryStats.scopePerps')}</option>
            </select>
          </label>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-lg border border-ink-700 px-2 py-1 text-xs text-ink-300 hover:bg-ink-850 hover:text-ink-100"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            data-testid="summary-stats-toggle"
          >
            {collapsed ? t('summaryStats.expand') : t('summaryStats.collapse')}
            {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>
        </div>
      </div>

      <div className="px-4 py-3 sm:px-5" data-testid="summary-stats-totals">
        <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-ink-500">
          {t('summaryStats.totals')}
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-5">
          {totals.map((item) => (
            <div key={item.key} className="min-w-0">
              <div className="text-[11px] text-ink-500">{item.label}</div>
              <div
                className={`mt-0.5 text-base font-semibold tracking-tight tabular-nums sm:text-lg ${item.className}`}
              >
                {item.value}
              </div>
              {item.sub ? <div className="mt-0.5 text-[11px] text-ink-500">{item.sub}</div> : null}
            </div>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-500">
          <span>
            {t('summaryStats.fees')}:{' '}
            <span className="text-danger">{formatMoney(summary.totalFees)}</span>
          </span>
          <span>
            {t('summaryStats.funding')}:{' '}
            <span className={pnlClass(summary.totalFunding)}>
              {formatMoney(summary.totalFunding)}
            </span>
          </span>
          <span>
            {t('summaryStats.profitFactor')}:{' '}
            <span
              className={
                summary.closed.profitFactor == null
                  ? 'text-ink-400'
                  : summary.closed.profitFactor >= 1
                    ? 'text-success'
                    : 'text-danger'
              }
            >
              {formatProfitFactor(summary.closed.profitFactor)}
            </span>
          </span>
          <span>
            {t('summaryStats.realized')}:{' '}
            <span className={pnlClass(summary.closed.totalPnl)}>
              {formatMoney(summary.closed.totalPnl)}
            </span>
          </span>
          <span>
            {t('summaryStats.unrealized')}:{' '}
            <span className={pnlClass(summary.open.totalUnrealizedPnl)}>
              {formatMoney(summary.open.totalUnrealizedPnl)}
            </span>
          </span>
        </div>
      </div>

      {!collapsed ? (
        <div className="grid grid-cols-1 gap-3 border-t border-ink-800 p-4 md:grid-cols-2 sm:p-5">
          <div
            className={`rounded-xl border border-cyan-500/20 bg-ink-850/40 px-3 py-2.5 transition ${
              openDimmed ? 'opacity-40' : ''
            }`}
            data-testid="summary-stats-open"
            aria-disabled={openDimmed || undefined}
          >
            <div className="mb-1.5 text-xs font-semibold text-cyan-300">
              {t('summaryStats.open')}
              <span className="ml-2 font-normal text-ink-500">({summary.open.count})</span>
            </div>
            {summary.open.count === 0 ? (
              <p className="app-hint-sm">
                {wallet ? t('openStats.emptyHintFiltered') : t('openStats.emptyHint')}
              </p>
            ) : (
              <div className="space-y-0.5">
                <StatRow
                  label={t('openStats.unrealizedPnl')}
                  value={formatMoney(summary.open.totalUnrealizedPnl)}
                  valueClass={pnlClass(summary.open.totalUnrealizedPnl)}
                />
                <StatRow
                  label={t('summaryStats.fees')}
                  value={formatMoney(summary.open.totalFees)}
                  valueClass="text-danger"
                />
                <StatRow
                  label={t('summaryStats.funding')}
                  value={formatMoney(summary.open.totalFunding)}
                  valueClass={pnlClass(summary.open.totalFunding)}
                />
                <StatRow
                  label={t('summaryStats.netPnl')}
                  value={formatMoney(summary.open.totalNetPnl)}
                  valueClass={pnlClass(summary.open.totalNetPnl)}
                />
                <StatRow
                  label={t('openStats.winners')}
                  value={`${summary.open.wins} · ${formatMoney(summary.open.grossProfit)}`}
                  valueClass="text-success"
                />
                <StatRow
                  label={t('openStats.losers')}
                  value={`${summary.open.losses} · ${formatMoney(summary.open.grossLoss)}`}
                  valueClass="text-danger"
                />
                <StatRow
                  label={t('openStats.breakeven')}
                  value={String(summary.open.breakeven)}
                />
                <ExtremeRow
                  label={t('openStats.bestTrade')}
                  asset={summary.open.best?.asset ?? null}
                  pnl={openBest?.pnl ?? null}
                  pnlPct={openBest?.pnlPct ?? null}
                  emptyLabel={t('openStats.noData')}
                />
                <ExtremeRow
                  label={t('openStats.worstTrade')}
                  asset={summary.open.worst?.asset ?? null}
                  pnl={openWorst?.pnl ?? null}
                  pnlPct={openWorst?.pnlPct ?? null}
                  emptyLabel={t('openStats.noData')}
                />
              </div>
            )}
          </div>

          <div
            className={`rounded-xl border border-accent/20 bg-ink-850/40 px-3 py-2.5 transition ${
              closedDimmed ? 'opacity-40' : ''
            }`}
            data-testid="summary-stats-closed"
            aria-disabled={closedDimmed || undefined}
          >
            <div className="mb-1.5 text-xs font-semibold text-accent">
              {t('summaryStats.closed')}
              <span className="ml-2 font-normal text-ink-500">({summary.closed.count})</span>
            </div>
            {summary.closed.count === 0 ? (
              <p className="app-hint-sm">
                {wallet ? t('closedStats.emptyHintFiltered') : t('closedStats.emptyHint')}
              </p>
            ) : (
              <div className="space-y-0.5">
                <StatRow
                  label={t('closedStats.realizedPnl')}
                  value={formatMoney(summary.closed.totalPnl)}
                  valueClass={pnlClass(summary.closed.totalPnl)}
                />
                <StatRow
                  label={t('summaryStats.fees')}
                  value={formatMoney(summary.closed.totalFees)}
                  valueClass="text-danger"
                />
                <StatRow
                  label={t('summaryStats.funding')}
                  value={formatMoney(summary.closed.totalFunding)}
                  valueClass={pnlClass(summary.closed.totalFunding)}
                />
                <StatRow
                  label={t('summaryStats.netPnl')}
                  value={formatMoney(summary.closed.totalNetPnl)}
                  valueClass={pnlClass(summary.closed.totalNetPnl)}
                />
                <StatRow
                  label={t('closedStats.winrate')}
                  value={`${summary.closed.winrate.toFixed(1)}%`}
                  valueClass={
                    summary.closed.winrate >= 50 ? 'text-success' : 'text-warning'
                  }
                />
                <StatRow
                  label={t('closedStats.profitFactor')}
                  value={formatProfitFactor(summary.closed.profitFactor)}
                  valueClass={
                    summary.closed.profitFactor == null
                      ? 'text-ink-400'
                      : summary.closed.profitFactor >= 1
                        ? 'text-success'
                        : 'text-danger'
                  }
                />
                <StatRow
                  label={t('closedStats.winners')}
                  value={`${summary.closed.wins} · ${formatMoney(summary.closed.grossProfit)}`}
                  valueClass="text-success"
                />
                <StatRow
                  label={t('closedStats.losers')}
                  value={`${summary.closed.losses} · ${formatMoney(summary.closed.grossLoss)}`}
                  valueClass="text-danger"
                />
                <ExtremeRow
                  label={t('closedStats.bestTrade')}
                  asset={summary.closed.best?.asset ?? null}
                  pnl={closedBest?.pnl ?? null}
                  pnlPct={closedBest?.pnlPct ?? null}
                  emptyLabel={t('closedStats.noData')}
                />
                <ExtremeRow
                  label={t('closedStats.worstTrade')}
                  asset={summary.closed.worst?.asset ?? null}
                  pnl={closedWorst?.pnl ?? null}
                  pnlPct={closedWorst?.pnlPct ?? null}
                  emptyLabel={t('closedStats.noData')}
                />
              </div>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
});
