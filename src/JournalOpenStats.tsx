import { memo, useMemo } from 'react';
import { Activity, Award, BarChart3, TrendingDown, TrendingUp } from 'lucide-react';
import { usePreferences } from '@/PreferencesContext';
import { buildPositionMetaMap, type DexPositionMeta } from '@/dexPositionMeta';
import type { HlWalletPosition } from '@/hyperliquidApi';
import type { AsterWalletPosition } from '@/asterApi';
import {
  computeOpenStats,
  openTradesFromSelection,
} from '@/journalTradeStats';
import { formatMoney, formatPct, getTradePnl, type Trade } from '@/types';

type Props = {
  /** Trades already scoped by table selection filters. */
  trades: Trade[];
  prices: Map<string, number>;
  hlPositions: HlWalletPosition[];
  asterPositions: AsterWalletPosition[];
  walletLabel?: string | null;
};

type StatCard = {
  label: string;
  value: string;
  sub: string;
  icon: typeof TrendingUp;
  color: string;
  ring: string;
};

function pnlOf(
  trade: Trade,
  prices: Map<string, number>,
  metaMap: Map<string, DexPositionMeta>,
): { pnl: number; pnlPct: number } {
  const meta = metaMap.get(trade.id);
  return getTradePnl(trade, prices, {
    marginUsed: meta?.marginUsed,
    unrealizedPnl: meta?.unrealizedPnl,
  });
}

export default memo(function JournalOpenStats({
  trades,
  prices,
  hlPositions,
  asterPositions,
  walletLabel = null,
}: Props) {
  const { t } = usePreferences();
  const open = useMemo(() => openTradesFromSelection(trades), [trades]);
  const metaMap = useMemo(
    () => buildPositionMetaMap(trades, hlPositions, asterPositions),
    [trades, hlPositions, asterPositions],
  );
  const stats = useMemo(() => computeOpenStats(open, prices, metaMap), [open, prices, metaMap]);
  const wallet = walletLabel?.trim() || '';

  if (stats.count === 0) {
    return (
      <section
        className="mb-5 rounded-xl border border-ink-800 bg-ink-900 px-4 py-4 sm:px-5"
        data-testid="open-stats"
      >
        <div className="flex items-center gap-2">
          <BarChart3 size={18} className="text-accent" />
          <div>
            <h2 className="text-sm font-semibold text-ink-100">{t('openStats.title')}</h2>
            {wallet ? <p className="app-hint">{wallet}</p> : null}
          </div>
        </div>
        <p className="mt-2 app-hint-sm">
          {wallet ? t('openStats.emptyHintFiltered') : t('openStats.emptyHint')}
        </p>
      </section>
    );
  }

  const bestPnl = stats.best ? pnlOf(stats.best, prices, metaMap) : null;
  const worstPnl = stats.worst ? pnlOf(stats.worst, prices, metaMap) : null;

  const cards: StatCard[] = [
    {
      label: t('openStats.unrealizedPnl'),
      value: formatMoney(stats.totalUnrealizedPnl),
      sub: t('openStats.unrealizedPnlSub', { n: stats.count }),
      icon: stats.totalUnrealizedPnl >= 0 ? TrendingUp : TrendingDown,
      color: stats.totalUnrealizedPnl >= 0 ? 'text-success' : 'text-danger',
      ring: stats.totalUnrealizedPnl >= 0 ? 'border-success/20' : 'border-danger/20',
    },
    {
      label: t('openStats.winners'),
      value: formatMoney(stats.grossProfit),
      sub: t('openStats.winnersSub', { n: stats.wins }),
      icon: TrendingUp,
      color: 'text-success',
      ring: 'border-success/20',
    },
    {
      label: t('openStats.losers'),
      value: formatMoney(stats.grossLoss),
      sub: t('openStats.losersSub', { n: stats.losses }),
      icon: TrendingDown,
      color: 'text-danger',
      ring: 'border-danger/20',
    },
    {
      label: t('openStats.breakeven'),
      value: String(stats.breakeven),
      sub: t('openStats.breakevenSub'),
      icon: Activity,
      color: 'text-ink-300',
      ring: 'border-ink-700',
    },
    {
      label: t('openStats.bestTrade'),
      value: bestPnl ? formatMoney(bestPnl.pnl) : '—',
      sub: stats.best
        ? `${stats.best.asset} · ${formatPct(bestPnl!.pnlPct)}`
        : t('openStats.noData'),
      icon: Award,
      color: 'text-success',
      ring: 'border-success/20',
    },
    {
      label: t('openStats.worstTrade'),
      value: worstPnl ? formatMoney(worstPnl.pnl) : '—',
      sub: stats.worst
        ? `${stats.worst.asset} · ${formatPct(worstPnl!.pnlPct)}`
        : t('openStats.noData'),
      icon: TrendingDown,
      color: 'text-danger',
      ring: 'border-danger/20',
    },
  ];

  const subtitle = wallet
    ? t('openStats.openCountWallet', { wallet, n: stats.count })
    : t('openStats.openCount', { n: stats.count });

  return (
    <section className="mb-5 rounded-xl border border-cyan-500/20 bg-ink-900" data-testid="open-stats">
      <div className="border-b border-ink-800 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2">
          <BarChart3 size={18} className="text-cyan-400" />
          <div>
            <h2 className="text-sm font-semibold text-ink-100">{t('openStats.title')}</h2>
            <p className="app-hint" data-testid="open-stats-subtitle">
              {subtitle}
            </p>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5 p-4 sm:grid-cols-3 lg:grid-cols-3 sm:p-5">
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
