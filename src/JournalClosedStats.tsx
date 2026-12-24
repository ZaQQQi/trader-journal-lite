import { memo, useMemo } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Divide,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { usePreferences } from '@/PreferencesContext';
import {
  closedTradesFromSelection,
  computeClosedStats,
  formatProfitFactor,
} from '@/journalTradeStats';
import { formatMoney, formatPct, getTradePnl, type Trade } from '@/types';

type Props = {
  /** Trades already scoped by table selection filters (wallet/market/asset/venue/perp-spot). */
  trades: Trade[];
  /** Selected wallet label; null/empty → subtitle stays «N закрытых сделок». */
  walletLabel?: string | null;
};

export { computeClosedStats } from '@/journalTradeStats';

type StatCard = {
  label: string;
  value: string;
  sub: string;
  icon: typeof TrendingUp;
  color: string;
  ring: string;
};

export default memo(function JournalClosedStats({ trades, walletLabel = null }: Props) {
  const { t } = usePreferences();
  const closed = useMemo(() => closedTradesFromSelection(trades), [trades]);
  const stats = useMemo(() => computeClosedStats(closed), [closed]);
  const wallet = walletLabel?.trim() || '';

  if (stats.count === 0) {
    return (
      <section
        className="mb-5 rounded-xl border border-ink-800 bg-ink-900 px-4 py-4 sm:px-5"
        data-testid="closed-stats"
      >
        <div className="flex items-center gap-2">
          <BarChart3 size={18} className="text-accent" />
          <div>
            <h2 className="text-sm font-semibold text-ink-100">{t('closedStats.title')}</h2>
            {wallet ? <p className="app-hint">{wallet}</p> : null}
          </div>
        </div>
        <p className="mt-2 app-hint-sm">
          {wallet ? t('closedStats.emptyHintFiltered') : t('closedStats.emptyHint')}
        </p>
      </section>
    );
  }

  const cards: StatCard[] = [
    {
      label: t('closedStats.realizedPnl'),
      value: formatMoney(stats.totalPnl),
      sub: t('closedStats.realizedPnlSub', { n: stats.count }),
      icon: stats.totalPnl >= 0 ? TrendingUp : TrendingDown,
      color: stats.totalPnl >= 0 ? 'text-success' : 'text-danger',
      ring: stats.totalPnl >= 0 ? 'border-success/20' : 'border-danger/20',
    },
    {
      label: t('closedStats.winrate'),
      value: `${stats.winrate.toFixed(1)}%`,
      sub: t('closedStats.winLoss', {
        wins: stats.wins,
        losses: stats.losses,
        breakeven: stats.breakeven,
      }),
      icon: Target,
      color: stats.winrate >= 50 ? 'text-success' : 'text-warning',
      ring: 'border-warning/20',
    },
    {
      label: t('closedStats.winners'),
      value: formatMoney(stats.grossProfit),
      sub: t('closedStats.winnersSub', {
        n: stats.wins,
        avg: formatMoney(stats.avgWin),
      }),
      icon: TrendingUp,
      color: 'text-success',
      ring: 'border-success/20',
    },
    {
      label: t('closedStats.losers'),
      value: formatMoney(stats.grossLoss),
      sub: t('closedStats.losersSub', {
        n: stats.losses,
        avg: formatMoney(stats.avgLoss),
      }),
      icon: TrendingDown,
      color: 'text-danger',
      ring: 'border-danger/20',
    },
    {
      label: t('closedStats.profitFactor'),
      value: formatProfitFactor(stats.profitFactor),
      sub: t('closedStats.profitFactorSub'),
      icon: Divide,
      color:
        stats.profitFactor == null
          ? 'text-ink-300'
          : stats.profitFactor >= 1
            ? 'text-success'
            : 'text-danger',
      ring: 'border-accent/20',
    },
    {
      label: t('closedStats.breakeven'),
      value: String(stats.breakeven),
      sub: t('closedStats.breakevenSub'),
      icon: Activity,
      color: 'text-ink-300',
      ring: 'border-ink-700',
    },
    {
      label: t('closedStats.bestTrade'),
      value: stats.best ? formatMoney(getTradePnl(stats.best).pnl) : '—',
      sub: stats.best
        ? `${stats.best.asset} · ${formatPct(getTradePnl(stats.best).pnlPct)}`
        : t('closedStats.noData'),
      icon: Award,
      color: 'text-success',
      ring: 'border-success/20',
    },
    {
      label: t('closedStats.worstTrade'),
      value: stats.worst ? formatMoney(getTradePnl(stats.worst).pnl) : '—',
      sub: stats.worst
        ? `${stats.worst.asset} · ${formatPct(getTradePnl(stats.worst).pnlPct)}`
        : t('closedStats.noData'),
      icon: TrendingDown,
      color: 'text-danger',
      ring: 'border-danger/20',
    },
  ];

  const subtitle = wallet
    ? t('closedStats.closedCountWallet', { wallet, n: stats.count })
    : t('closedStats.closedCount', { n: stats.count });

  return (
    <section className="mb-5 rounded-xl border border-accent/20 bg-ink-900" data-testid="closed-stats">
      <div className="border-b border-ink-800 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2">
          <BarChart3 size={18} className="text-accent" />
          <div>
            <h2 className="text-sm font-semibold text-ink-100">{t('closedStats.title')}</h2>
            <p className="app-hint" data-testid="closed-stats-subtitle">
              {subtitle}
            </p>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5 p-4 sm:grid-cols-3 lg:grid-cols-4 sm:p-5">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className={`rounded-xl border ${card.ring} bg-ink-850/60 p-3.5 transition hover:bg-ink-850`}
            >
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-xs text-ink-500">{card.label}</span>
                <Icon size={14} className={card.color} />
              </div>
              <div className={`text-lg font-semibold tracking-tight ${card.color}`}>
                {card.value}
              </div>
              <div className="mt-0.5 app-hint">{card.sub}</div>
            </div>
          );
        })}
      </div>
    </section>
  );
});
