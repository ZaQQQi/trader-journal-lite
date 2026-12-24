import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Clock3,
  Coins,
  Landmark,
  Percent,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Trophy,
  Wallet,
} from 'lucide-react';
import {
  resolveJournalPeriodRange,
  readJournalPeriodSelection,
  writeJournalPeriodSelection,
  type JournalPeriodPreset,
  type JournalPeriodSelection,
} from '@/journalPeriodFilter';
import type { SummaryInstrumentScope } from '@/journalTradeStats';
import {
  DashAreaChart,
  DashBarChart,
  DashDonut,
  DashGauge,
  DashLineChart,
} from '@/goldDashboard/goldDashboardCharts';
import { buildGoldDashboardModel } from '@/goldDashboard/goldDashboardModel';
import {
  applyChartGridToLayout,
  defaultGoldDashboardLayout,
  type GoldDashBlockId,
  type GoldDashChartGrid,
  type GoldDashPeriodId,
  type GoldDashTradesMode,
  type GoldDashboardLayoutPrefs,
} from '@/goldDashboard/goldDashboardLayout';
import { useVisibleInterval } from '@/useVisibleInterval';
import {
  LiveDotButton,
  PeriodSelect,
  SegmentedControl,
} from '@/goldDashboard/GoldDashboardControls';
import { mergeDashboardPrices } from '@/goldDashboard/goldDashboardPrices';
import GoldDashboardConfigureModal from '@/goldDashboard/GoldDashboardConfigureModal';
import GoldDashboardWatchlistEditor from '@/goldDashboard/GoldDashboardWatchlistEditor';
import GoldDashboardMosaic from '@/goldDashboard/GoldDashboardMosaic';
import GoldDashProPreviewCard from '@/goldDashboard/GoldDashProPreviewCard';
import { isLiteFreeDashboardBlock } from '@/lite/liteConfig';
import GoldDashboardChartBlock, {
  GoldDashChartGridSwitcher,
} from '@/goldDashboard/GoldDashboardChartBlock';
import GoldDashboardOrdersBlock from '@/goldDashboard/GoldDashboardOrdersBlock';
import {
  BtcDominanceBlock,
  FearGreedBlock,
  MarketFundingBlock,
  MarketSessionsBlock,
  MoversBlock,
  OpenInterestBlock,
} from '@/goldDashboard/GoldDashboardMarketBlocks';
import { navigateAppView } from '@/appNavigation';
import { useAppData } from '@/AppDataContext';
import { usePreferences } from '@/PreferencesContext';
import { useEconomicCalendar } from '@/useEconomicCalendar';
import { upcomingTodayEvents } from '../../server/economicCalendar.ts';
import { calendarCountryLabel, calendarEventTitle } from '@/calendarDisplay';
import { formatCalendarWhen } from '@/calendarTime';
import { formatVenueDisplay } from '@/exchangePrices';
import { formatMoney, formatPct, type Trade } from '@/types';
import { fetchHyperliquidTickerQuotes } from '@/tickerAssets';
import type { GoldDashboardModel } from '@/goldDashboard/goldDashboardModel';
import type { JournalAccountBalanceRow } from '@/journalAccountBalanceModel';
import { listJournalLiveWalletAddresses } from '@/journalLiveWalletSources';
import { fetchWalletSnapshot, isValidHyperliquidWallet } from '@/hyperliquidApi';
import { shortHyperWalletAddress } from '@/hyperliquidSyncWallets';

const SCOPE_KEY = 'tj-journal-stats-summary-scope';
const PERIODS: JournalPeriodPreset[] = ['24h', '7d', '30d', '1y', 'all'];
const BLOCKS_WITH_PERIOD: GoldDashBlockId[] = [
  'pnlByDays',
  'pnlByAssets',
  'tradesRing',
  'fundingFees',
  'pnlByVenue',
  'gauge',
];

function periodIdFromSelection(sel: JournalPeriodSelection): GoldDashPeriodId {
  if (sel.preset === 'custom') return 'all';
  if (sel.preset === '24h' || sel.preset === '7d' || sel.preset === '30d' || sel.preset === '1y' || sel.preset === 'all') {
    return sel.preset;
  }
  return 'all';
}

function selectionFromPeriodId(id: GoldDashPeriodId): JournalPeriodSelection {
  return { preset: id };
}

/** Same wallets as live positions: Connected DEX list, then trade.walletAddress fallback. */
function resolveDashWalletAddresses(trades: Trade[]): { addresses: string[]; source: string } {
  const live = listJournalLiveWalletAddresses().filter((a) => isValidHyperliquidWallet(a));
  if (live.length > 0) return { addresses: live, source: 'Connected DEX (journalLive / sync wallets)' };
  const fromTrades = new Set<string>();
  for (const tr of trades) {
    const a = tr.walletAddress?.trim().toLowerCase();
    if (a && isValidHyperliquidWallet(a)) fromTrades.add(a);
  }
  if (fromTrades.size > 0) {
    return { addresses: [...fromTrades], source: 'trade.walletAddress (synced HL fills)' };
  }
  return { addresses: [], source: 'none' };
}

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

function Pill({
  children,
  active,
  onClick,
}: {
  children: ReactNode;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`gold-dash-pill fluent-focus rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
        active
          ? 'border-accent text-accent'
          : 'border-accent/40 text-ink-300 hover:border-accent hover:text-accent'
      }`}
    >
      {children}
    </button>
  );
}

function Card({
  title,
  pill,
  glow,
  editing,
  children,
}: {
  title: string;
  pill?: ReactNode;
  glow?: boolean;
  editing?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={`gold-dash-card relative flex h-full flex-col rounded-[22px] border border-white/10 bg-ink-800 p-4 ${
        glow ? 'gold-dash-card--glow' : ''
      } ${editing ? 'gold-dash-card--editing' : ''}`}
    >
      {editing ? (
        <div
          className="gold-dash-drag-handle absolute right-3 top-2 z-10 flex h-5 w-7 cursor-grab items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-[11px] tracking-tighter text-accent active:cursor-grabbing"
          title="Drag"
          aria-hidden
        >
          ⋮⋮
        </div>
      ) : null}
      <header
        className={`gold-dash-card__header mb-2 flex min-h-[1.5rem] items-center justify-between gap-2 ${editing ? 'pr-9' : ''}`}
      >
        <h2 className="gold-dash-card__title text-[14px] font-semibold text-ink-100">{title}</h2>
        <div className="gold-dash-card__pills flex items-center justify-end gap-1.5">{pill}</div>
      </header>
      <div className="gold-dash-card__body min-h-0 flex-1 overflow-x-hidden overflow-y-auto">{children}</div>
    </section>
  );
}

function ruStreakNoun(n: number, kind: 'win' | 'loss'): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  const few = mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14);
  const one = mod10 === 1 && mod100 !== 11;
  if (kind === 'win') {
    if (one) return 'плюс';
    if (few) return 'плюса';
    return 'плюсов';
  }
  if (one) return 'минус';
  if (few) return 'минуса';
  return 'минусов';
}

function MiniStat({
  label,
  value,
  tone,
  icon: Icon,
  title: tip,
}: {
  label: string;
  value: string;
  tone?: string;
  icon?: LucideIcon;
  title?: string;
}) {
  return (
    <div className="gold-dash-mini-stat" title={tip ?? label}>
      {Icon ? <Icon size={15} className="gold-dash-mini-stat__icon" aria-hidden /> : null}
      <div className="min-w-0 flex-1">
        <p className="gold-dash-mini-stat__label">{label}</p>
        <p className={`gold-dash-mini-stat__value tabular-nums ${tone ?? 'text-ink-100'}`}>{value}</p>
      </div>
    </div>
  );
}

function MiniStatGrid({ children }: { children: ReactNode }) {
  return <div className="gold-dash-mini-stat-grid">{children}</div>;
}

function formatDuration(ms: number | null): string {
  if (ms == null || !Number.isFinite(ms) || ms <= 0) return '—';
  const h = ms / 3_600_000;
  if (h < 24) return `${h.toFixed(1)}h`;
  return `${(h / 24).toFixed(1)}d`;
}

function pnlTone(n: number): string {
  if (n > 0) return 'text-success';
  if (n < 0) return 'text-danger';
  return 'text-ink-300';
}

export default function GoldDashboardView() {
  const { t, preferences, preferencesReady, updatePreferences } = usePreferences();
  const { trades, journalPrices, journalLive, spotPurchases } = useAppData();
  const { events } = useEconomicCalendar(true);
  const upcoming = useMemo(() => upcomingTodayEvents(events, new Date(), 6), [events]);

  const [scope, setScope] = useState<SummaryInstrumentScope>(readScope);
  const [period, setPeriod] = useState<JournalPeriodSelection>(readJournalPeriodSelection);
  const [configureOpen, setConfigureOpen] = useState(false);
  const [watchEditOpen, setWatchEditOpen] = useState(false);
  const [editingLayout, setEditingLayout] = useState(false);
  const [pnlMode, setPnlMode] = useState<'days' | 'cum'>('days');
  const [gaugeMode, setGaugeMode] = useState<'winrate' | 'pf' | 'rr'>('winrate');
  const [tickerPrices, setTickerPrices] = useState<Map<string, number>>(() => new Map());
  const [liveTick, setLiveTick] = useState(0);
  const [fetchedBalances, setFetchedBalances] = useState<JournalAccountBalanceRow[]>([]);
  const [walletSourceLabel, setWalletSourceLabel] = useState('none');

  const layout = preferences.goldDashboardLayout;
  const watchOverride = preferences.goldDashboardWatchlist;
  const tradesMode: GoldDashTradesMode = layout.tradesMode ?? 'all';
  const tradesLive = layout.tradesLive !== false;
  const calendarMonthKey = layout.calendarMonth;

  const periodRange = useMemo(() => resolveJournalPeriodRange(period), [period]);
  const liveBalanceRows = useMemo(
    () => [...(journalLive.hlBalances ?? []), ...(journalLive.asterBalances ?? [])],
    [journalLive.hlBalances, journalLive.asterBalances],
  );

  const walletResolve = useMemo(() => resolveDashWalletAddresses(trades), [trades]);

  useEffect(() => {
    setWalletSourceLabel(walletResolve.source);
    const liveOk = liveBalanceRows.some((r) => !r.unavailable);
    if (liveOk) {
      setFetchedBalances([]);
      return;
    }
    const addresses = walletResolve.addresses;
    if (addresses.length === 0) {
      setFetchedBalances([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      const rows: JournalAccountBalanceRow[] = [];
      for (const wallet of addresses) {
        try {
          const snapshot = await fetchWalletSnapshot(wallet);
          rows.push({
            address: wallet,
            name: shortHyperWalletAddress(wallet),
            venue: 'hyperliquid',
            summary: snapshot.summary,
            spotUsd: snapshot.spotBalances.reduce((sum, row) => sum + row.usdValue, 0),
            spotBalances: snapshot.spotBalances
              .filter((row) => row.usdValue > 0 || Math.abs(row.total) > 0)
              .map((row) => ({
                asset: row.coin,
                qty: row.total,
                usdValue: row.usdValue,
              })),
          });
        } catch {
          /* skip failed wallet */
        }
      }
      if (!cancelled) setFetchedBalances(rows);
    })();
    return () => {
      cancelled = true;
    };
  }, [walletResolve, liveBalanceRows, liveTick]);

  const balanceRows = useMemo(() => {
    const liveOk = liveBalanceRows.some((r) => !r.unavailable);
    return liveOk ? liveBalanceRows : fetchedBalances.length > 0 ? fetchedBalances : liveBalanceRows;
  }, [liveBalanceRows, fetchedBalances]);

  const openAssetsKey = useMemo(() => {
    const assets = new Set<string>();
    for (const tr of trades) {
      const a = tr.asset.trim().toUpperCase();
      if (a) assets.add(a);
    }
    if (watchOverride) {
      for (const a of watchOverride) assets.add(a.toUpperCase());
    }
    return [...assets].sort().join(',');
  }, [trades, watchOverride]);

  const loadTickers = useCallback(async (assetsKey: string) => {
    if (!assetsKey) {
      setTickerPrices((prev) => (prev.size === 0 ? prev : new Map()));
      return;
    }
    const assets = assetsKey.split(',');
    try {
      const quotes = await fetchHyperliquidTickerQuotes(assets);
      const next = new Map<string, number>();
      for (const q of quotes) {
        if (q.price > 0) {
          next.set(q.asset.toUpperCase(), q.price);
          next.set(`hyperliquid:${q.asset.toUpperCase()}`, q.price);
        }
      }
      setTickerPrices(next);
    } catch {
      /* keep previous */
    }
  }, []);

  useEffect(() => {
    void loadTickers(openAssetsKey);
  }, [openAssetsKey, loadTickers, liveTick]);

  const liveQuotesTickEnabled = tradesLive && tradesMode !== 'closed' && Boolean(openAssetsKey);
  useVisibleInterval(() => setLiveTick((n) => n + 1), 5_000, liveQuotesTickEnabled);

  const prices = useMemo(() => {
    const merged = mergeDashboardPrices(
      journalPrices,
      journalLive.hlPositions,
      journalLive.asterPositions,
    );
    for (const [k, v] of tickerPrices) {
      if (!merged.has(k)) merged.set(k, v);
    }
    return merged;
  }, [journalPrices, journalLive.hlPositions, journalLive.asterPositions, tickerPrices]);

  const livePricesOk = tickerPrices.size > 0 || prices.size > 0;

  const model = useMemo(
    () =>
      buildGoldDashboardModel({
        trades,
        prices,
        scope,
        periodRange,
        periodSelection: period,
        watchlistOverride: watchOverride,
        balanceRows,
        spotPurchases,
        tradesMode,
        calendarMonth: calendarMonthKey,
      }),
    [
      trades,
      prices,
      scope,
      periodRange,
      period,
      watchOverride,
      balanceRows,
      spotPurchases,
      tradesMode,
      calendarMonthKey,
    ],
  );

  const blockModels = useMemo(() => {
    const out = new Map<GoldDashBlockId, GoldDashboardModel>();
    const overrides = layout.blockPeriods ?? {};
    const dashPid = periodIdFromSelection(period);
    for (const id of BLOCKS_WITH_PERIOD) {
      const pid = overrides[id];
      if (!pid || pid === dashPid) continue;
      const sel = selectionFromPeriodId(pid);
      const range = resolveJournalPeriodRange(sel);
      out.set(
        id,
        buildGoldDashboardModel({
          trades,
          prices,
          scope,
          periodRange: range,
          periodSelection: sel,
          watchlistOverride: watchOverride,
          balanceRows,
          spotPurchases,
          tradesMode,
          calendarMonth: calendarMonthKey,
        }),
      );
    }
    return out;
  }, [
    layout.blockPeriods,
    period,
    trades,
    prices,
    scope,
    watchOverride,
    balanceRows,
    spotPurchases,
    tradesMode,
    calendarMonthKey,
  ]);

  const modelFor = useCallback(
    (id: GoldDashBlockId): GoldDashboardModel => blockModels.get(id) ?? model,
    [blockModels, model],
  );

  const onPeriod = useCallback((preset: JournalPeriodPreset) => {
    const next = { preset };
    setPeriod(next);
    writeJournalPeriodSelection(next);
  }, []);

  const onScope = useCallback((next: SummaryInstrumentScope) => {
    setScope(next);
    writeScope(next);
  }, []);

  /** Always merge against the latest prefs — avoids races with mosaic / tradesMode / period. */
  const saveLayout = useCallback(
    (
      next:
        | GoldDashboardLayoutPrefs
        | ((prev: GoldDashboardLayoutPrefs) => GoldDashboardLayoutPrefs),
    ) => {
      // Never persist factory/default mosaic before disk hydrate finishes.
      if (!preferencesReady) return;
      updatePreferences((prev) => {
        const layoutNext = typeof next === 'function' ? next(prev.goldDashboardLayout) : next;
        if (layoutNext === prev.goldDashboardLayout) return {};
        return { goldDashboardLayout: layoutNext };
      });
    },
    [preferencesReady, updatePreferences],
  );

  const setTradesMode = useCallback(
    (mode: GoldDashTradesMode) => {
      saveLayout((prev) => ({ ...prev, tradesMode: mode }));
    },
    [saveLayout],
  );

  const setTradesLive = useCallback(
    (on: boolean) => {
      saveLayout((prev) => ({ ...prev, tradesLive: on }));
    },
    [saveLayout],
  );

  const setBlockPeriod = useCallback(
    (blockId: GoldDashBlockId, pid: GoldDashPeriodId) => {
      const dashPid = periodIdFromSelection(period);
      saveLayout((prev) => {
        const nextPeriods = { ...(prev.blockPeriods ?? {}) };
        if (pid === dashPid) delete nextPeriods[blockId];
        else nextPeriods[blockId] = pid;
        return { ...prev, blockPeriods: nextPeriods };
      });
    },
    [period, saveLayout],
  );

  const shiftCalendarMonth = useCallback(
    (delta: number) => {
      saveLayout((prev) => {
        const base =
          prev.calendarMonth && /^\d{4}-\d{2}$/.test(prev.calendarMonth)
            ? prev.calendarMonth
            : `${model.calendarYear}-${String(model.calendarMonth + 1).padStart(2, '0')}`;
        const [ys, ms] = base.split('-').map(Number);
        const d = new Date(ys!, (ms! - 1) + delta, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        return { ...prev, calendarMonth: key };
      });
    },
    [model.calendarMonth, model.calendarYear, saveLayout],
  );

  const periodSelect = useCallback(
    (blockId: GoldDashBlockId) => {
      const active = layout.blockPeriods?.[blockId] ?? periodIdFromSelection(period);
      return <PeriodSelect value={active} onChange={(pid) => setBlockPeriod(blockId, pid)} />;
    },
    [layout.blockPeriods, period, setBlockPeriod],
  );

  const walletConnected =
    journalLive.hasHl ||
    journalLive.hasAster ||
    balanceRows.some((r) => !r.unavailable) ||
    walletResolve.addresses.length > 0;

  const streakLabel = (() => {
    if (model.streak.kind === 'none' || model.streak.count <= 0) return '—';
    const n = model.streak.count;
    if (preferences.locale === 'ru') {
      return `${n} ${ruStreakNoun(n, model.streak.kind)} подряд`;
    }
    return model.streak.kind === 'win'
      ? t('layouts.dashStreakWins', { n })
      : t('layouts.dashStreakLosses', { n });
  })();

  const preferredAssets = useMemo(() => {
    const set = new Set<string>();
    for (const tr of trades) {
      const a = tr.asset?.trim().toUpperCase();
      if (a) set.add(a);
    }
    for (const pos of model.openPositions) {
      const a = pos.asset?.trim().toUpperCase();
      if (a) set.add(a);
    }
    for (const w of model.watchlist) set.add(w.asset.toUpperCase());
    return [...set];
  }, [trades, model.openPositions, model.watchlist]);

  const renderBlock = useCallback(
    (id: GoldDashBlockId) => {
      if (!isLiteFreeDashboardBlock(id)) {
        return <GoldDashProPreviewCard blockId={id} />;
      }
      const m = modelFor(id);
      switch (id) {
        case 'pnlByDays':
          return (
            <Card
              title={t('layouts.dashPnlByDays')}
              glow
              editing={editingLayout}
              pill={
                <>
                  <SegmentedControl
                    value={pnlMode}
                    onChange={setPnlMode}
                    options={[
                      { id: 'days', label: t('layouts.dashChartDays') },
                      { id: 'cum', label: t('layouts.dashChartCum') },
                    ]}
                  />
                  {periodSelect('pnlByDays')}
                </>
              }
            >
              <div className="flex h-full min-h-0 flex-col gap-1.5">
                {(pnlMode === 'days' ? m.dailyPnl : m.cumulative).length === 0 ? (
                  <p className="py-4 text-center text-sm text-ink-500">{t('layouts.dashEmpty')}</p>
                ) : pnlMode === 'days' ? (
                  <DashAreaChart points={m.dailyPnl} height={100} />
                ) : (
                  <DashLineChart points={m.cumulative} height={100} />
                )}
                <div className="min-h-0 overflow-y-auto">
                  <MiniStatGrid>
                    <MiniStat icon={TrendingUp} label={t('layouts.dashNetPnl')} value={formatMoney(m.periodNet)} tone={pnlTone(m.periodNet)} />
                    <MiniStat icon={Sparkles} label={t('layouts.dashGross')} value={formatMoney(m.periodGross)} tone={pnlTone(m.periodGross)} />
                    <MiniStat icon={Percent} label={t('layouts.dashFees')} value={formatMoney(m.periodFees)} tone="text-danger" />
                    <MiniStat icon={Coins} label={t('layouts.dashFunding')} value={formatMoney(m.periodFunding)} tone={pnlTone(m.periodFunding)} />
                    <MiniStat
                      icon={Trophy}
                      label={t('layouts.dashBestDay')}
                      value={m.bestDay ? formatMoney(m.bestDay.value) : '—'}
                      tone={m.bestDay ? pnlTone(m.bestDay.value) : undefined}
                    />
                    <MiniStat
                      icon={TrendingDown}
                      label={t('layouts.dashWorstDay')}
                      value={m.worstDay ? formatMoney(m.worstDay.value) : '—'}
                      tone={m.worstDay ? pnlTone(m.worstDay.value) : undefined}
                    />
                    <MiniStat
                      icon={Clock3}
                      label={t('layouts.dashAvgDay')}
                      value={m.avgDayPnl != null ? formatMoney(m.avgDayPnl) : '—'}
                      tone={m.avgDayPnl != null ? pnlTone(m.avgDayPnl) : undefined}
                    />
                  </MiniStatGrid>
                </div>
              </div>
            </Card>
          );
        case 'pnlByAssets':
          return (
            <Card
              title={t('layouts.dashPnlByAssets')}
              editing={editingLayout}
              pill={periodSelect('pnlByAssets')}
            >
              {m.byAsset.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-500">{t('layouts.dashEmpty')}</p>
              ) : (
                <DashBarChart bars={m.byAsset} height={140} />
              )}
            </Card>
          );
        case 'tradesRing': {
          const ring = m.tradesRing;
          const showLive = tradesMode !== 'closed';
          return (
            <Card
              title={t('layouts.dashTradesRing')}
              editing={editingLayout}
              pill={
                <>
                  <SegmentedControl
                    value={tradesMode}
                    onChange={setTradesMode}
                    options={[
                      { id: 'open', label: t('layouts.dashTradesOpen') },
                      { id: 'closed', label: t('layouts.dashTradesClosed') },
                      { id: 'all', label: t('layouts.dashTradesAll') },
                    ]}
                  />
                  {showLive ? (
                    <LiveDotButton
                      active={tradesLive}
                      available={livePricesOk}
                      onClick={() => setTradesLive(!tradesLive)}
                      title={
                        !livePricesOk
                          ? t('layouts.dashLiveNoPrices')
                          : tradesLive
                            ? t('layouts.dashLive')
                            : t('layouts.dashLiveOff')
                      }
                    />
                  ) : null}
                  {periodSelect('tradesRing')}
                </>
              }
            >
              <div className="flex h-auto min-h-0 flex-col gap-2">
                <DashDonut
                  wins={ring.wins}
                  losses={ring.losses}
                  breakeven={ring.breakeven}
                  winsLabel={
                    tradesMode === 'open' ? t('layouts.dashWins') : t('layouts.dashWins')
                  }
                  lossesLabel={t('layouts.dashLosses')}
                  beLabel={t('layouts.dashBreakeven')}
                />
                {tradesMode === 'all' ? (
                  <p className="text-[11px] text-ink-500">
                    {t('layouts.dashOpenCount', { n: ring.openCount })} ·{' '}
                    {formatMoney(ring.totalPnl)}
                  </p>
                ) : null}
                <MiniStatGrid>
                  <MiniStat
                    icon={ArrowUpRight}
                    label={`Long (${ring.longCount})`}
                    value={formatMoney(ring.longPnl)}
                    tone={pnlTone(ring.longPnl)}
                  />
                  <MiniStat
                    icon={ArrowDownRight}
                    label={`Short (${ring.shortCount})`}
                    value={formatMoney(ring.shortPnl)}
                    tone={pnlTone(ring.shortPnl)}
                  />
                  <MiniStat
                    icon={Clock3}
                    label={t('layouts.dashAvgDurShort')}
                    value={formatDuration(ring.avgDurationMs)}
                    title={t('layouts.dashAvgDuration')}
                  />
                  <MiniStat
                    icon={Trophy}
                    label={
                      tradesMode === 'open' ? t('layouts.dashBestPos') : t('layouts.dashBiggestWin')
                    }
                    value={
                      ring.biggestWin
                        ? `${ring.biggestWin.asset} ${formatMoney(ring.biggestWin.pnl)}`
                        : '—'
                    }
                    tone="text-success"
                  />
                  <MiniStat
                    icon={TrendingDown}
                    label={
                      tradesMode === 'open' ? t('layouts.dashWorstPos') : t('layouts.dashBiggestLoss')
                    }
                    value={
                      ring.biggestLoss
                        ? `${ring.biggestLoss.asset} ${formatMoney(ring.biggestLoss.pnl)}`
                        : '—'
                    }
                    tone="text-danger"
                  />
                  {tradesMode === 'open' || tradesMode === 'all' ? (
                    <MiniStat
                      icon={TrendingUp}
                      label={t('layouts.dashSumUpnl')}
                      value={formatMoney(
                        tradesMode === 'open'
                          ? ring.totalPnl
                          : m.openPositions.reduce((s, p) => s + p.upnl, 0),
                      )}
                      tone={pnlTone(
                        tradesMode === 'open'
                          ? ring.totalPnl
                          : m.openPositions.reduce((s, p) => s + p.upnl, 0),
                      )}
                    />
                  ) : null}
                </MiniStatGrid>
              </div>
            </Card>
          );
        }
        case 'gauge': {
          const gScore =
            gaugeMode === 'pf' ? m.gaugePf : gaugeMode === 'rr' ? m.gaugeRr : m.gaugeWinrate;
          return (
            <Card
              title={t('layouts.dashGauge')}
              editing={editingLayout}
              pill={
                <>
                  <SegmentedControl
                    value={gaugeMode}
                    onChange={setGaugeMode}
                    options={[
                      { id: 'winrate', label: 'WR' },
                      { id: 'pf', label: 'PF' },
                      { id: 'rr', label: 'R:R' },
                    ]}
                  />
                  {periodSelect('gauge')}
                </>
              }
            >
              <div className="flex min-h-0 flex-col gap-1.5">
                <div className="flex shrink-0 justify-center">
                  <DashGauge
                    score={gScore}
                    minusLabel={t('layouts.dashStrongMinus')}
                    plusLabel={t('layouts.dashStrongPlus')}
                  />
                </div>
                <div className="min-h-0 shrink-0">
                  <MiniStatGrid>
                    <MiniStat
                      icon={Percent}
                      label={t('layouts.dashWinrate')}
                      value={m.winrate == null ? '—' : `${m.winrate.toFixed(0)}%`}
                    />
                    <MiniStat
                      icon={Sparkles}
                      label={t('layouts.dashProfitFactor')}
                      value={
                        m.profitFactor == null
                          ? '—'
                          : Number.isFinite(m.profitFactor)
                            ? m.profitFactor.toFixed(2)
                            : '∞'
                      }
                    />
                    <MiniStat
                      icon={Trophy}
                      label={t('layouts.dashAvgWin')}
                      value={m.avgWin == null ? '—' : formatMoney(m.avgWin)}
                      tone="text-success"
                    />
                    <MiniStat
                      icon={TrendingDown}
                      label={t('layouts.dashAvgLoss')}
                      value={m.avgLoss == null ? '—' : formatMoney(m.avgLoss)}
                      tone="text-danger"
                    />
                    <MiniStat
                      icon={m.streak.kind === 'loss' ? ArrowDownRight : ArrowUpRight}
                      label={t('layouts.dashStreak')}
                      value={streakLabel}
                      tone={
                        m.streak.kind === 'win'
                          ? 'text-success'
                          : m.streak.kind === 'loss'
                            ? 'text-danger'
                            : undefined
                      }
                    />
                  </MiniStatGrid>
                </div>
              </div>
            </Card>
          );
        }
        case 'recent':
          return (
            <Card
              editing={editingLayout} title={t('layouts.dashRecent')}
              pill={<Pill onClick={() => navigateAppView('journal')}>{t('layouts.dashShowAll')}</Pill>}
            >
              {model.recent.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-500">{t('layouts.dashEmpty')}</p>
              ) : (
                <div className="h-full min-h-0 overflow-y-auto">
                  <table className="w-full text-left text-[12px]">
                    <thead>
                      <tr className="text-[10px] text-ink-500">
                        <th className="pb-1.5 font-medium">{t('layouts.dashAsset')}</th>
                        <th className="pb-1.5 font-medium">{t('layouts.dashSide')}</th>
                        <th className="pb-1.5 font-medium">{t('layouts.dashDate')}</th>
                        <th className="pb-1.5 text-right font-medium">{t('layouts.dashSize')}</th>
                        <th className="pb-1.5 text-right font-medium">{t('layouts.dashPnl')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {model.recent.map((row) => (
                        <tr key={row.id} className="border-t border-white/5">
                          <td className="py-1.5 font-medium text-ink-100">{row.asset}</td>
                          <td className={`py-1.5 ${row.side === 'long' ? 'text-success' : 'text-danger'}`}>
                            {row.side === 'long' ? 'Long' : 'Short'}
                          </td>
                          <td className="py-1.5 tabular-nums text-ink-400">{row.atLabel}</td>
                          <td className="py-1.5 text-right tabular-nums text-ink-300">{row.sizeLabel}</td>
                          <td className={`py-1.5 text-right tabular-nums font-medium ${pnlTone(row.pnl)}`}>
                            {row.pnlLabel}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          );
        case 'watchlist':
          return (
            <Card
              editing={editingLayout} title={t('layouts.dashWatchlist')}
              pill={
                <>
                  <Pill onClick={() => setWatchEditOpen(true)}>{t('layouts.dashWatchEdit')}</Pill>
                  <Pill onClick={() => void journalLive.refresh()}>{t('layouts.dashRefresh')}</Pill>
                </>
              }
            >
              <ul className="h-full min-h-0 space-y-1.5 overflow-y-auto pb-1 pr-0.5">
                {model.watchlist.map((row) => (
                  <li
                    key={row.id}
                    className="flex items-center justify-between gap-2 border-b border-white/5 py-1 last:border-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium leading-tight text-ink-100">
                        {row.asset}
                        <span className="ml-1.5 text-[10px] font-normal text-ink-500">
                          {row.kind === 'open'
                            ? `${row.side === 'long' ? 'L' : 'S'} · ${row.size ?? '—'}`
                            : t('layouts.dashFromTrades')}
                        </span>
                      </p>
                    </div>
                    <div className="shrink-0 text-right leading-tight">
                      <p className="text-[12px] tabular-nums text-ink-200">
                        {row.price != null
                          ? `$${row.price.toLocaleString('en-US', { maximumFractionDigits: 4 })}`
                          : '—'}
                      </p>
                      {row.kind === 'open' && row.pnl != null ? (
                        <p className={`text-[10px] tabular-nums ${pnlTone(row.pnl)}`}>
                          {formatMoney(row.pnl)}
                          {row.pnlPct != null ? ` · ${formatPct(row.pnlPct)}` : ''}
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
                {model.watchlist.length === 0 ? (
                  <li className="py-6 text-center text-sm text-ink-500">{t('layouts.dashEmpty')}</li>
                ) : null}
              </ul>
            </Card>
          );
        case 'accountBalance':
          return (
            <Card editing={editingLayout} title={t('layouts.dashAccountBalance')}>
              {!walletConnected ? (
                <p className="py-6 text-center text-sm text-ink-500">{t('layouts.dashConnectWallet')}</p>
              ) : (
                <>
                  <MiniStatGrid>
                    <MiniStat icon={Wallet} label={t('layouts.dashEquity')} value={formatMoney(model.account.equity)} />
                    <MiniStat icon={Landmark} label="Perps" value={formatMoney(model.account.perps)} />
                    <MiniStat icon={Coins} label="Spot" value={formatMoney(model.account.spot)} />
                    <MiniStat
                      icon={TrendingUp}
                      label="uPnL"
                      value={formatMoney(model.account.upnl)}
                      tone={pnlTone(model.account.upnl)}
                    />
                    <MiniStat icon={Percent} label={t('layouts.dashMargin')} value={formatMoney(model.account.marginUsed)} />
                    <MiniStat icon={Sparkles} label={t('layouts.dashFree')} value={formatMoney(model.account.withdrawable)} />
                  </MiniStatGrid>
                  <p className="mt-2 text-[11px] text-ink-500" title={walletSourceLabel}>
                    {t('layouts.dashWalletsCount', { n: Math.max(model.account.wallets, walletResolve.addresses.length) })}
                    {model.account.primaryAddress
                      ? ` · ${shortHyperWalletAddress(model.account.primaryAddress)}`
                      : walletResolve.addresses[0]
                        ? ` · ${shortHyperWalletAddress(walletResolve.addresses[0])}`
                        : ''}
                  </p>
                </>
              )}
            </Card>
          );
        case 'spotPortfolio':
          return (
            <Card editing={editingLayout} title={t('layouts.dashSpotPortfolio')}>
              {!walletConnected ? (
                <p className="py-6 text-center text-sm text-ink-500">{t('layouts.dashConnectWallet')}</p>
              ) : model.spotRows.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-500">{t('layouts.dashEmpty')}</p>
              ) : (
                <ul className="space-y-2">
                  {model.spotRows.map((row) => (
                    <li key={row.asset}>
                      <div className="mb-0.5 flex justify-between text-[12px]">
                        <span className="font-medium text-ink-100">{row.asset}</span>
                        <span className="tabular-nums text-ink-300">
                          {formatMoney(row.value)} · {row.sharePct.toFixed(0)}%
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-accent"
                          style={{ width: `${Math.min(100, row.sharePct)}%` }}
                        />
                      </div>
                      <p className="mt-0.5 text-[10px] text-ink-500">
                        {row.qty.toLocaleString('ru-RU', { maximumFractionDigits: 6 })}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          );
        case 'openPositions':
          return (
            <Card
              editing={editingLayout} title={t('layouts.dashOpenPositions')}
              pill={<Pill onClick={() => navigateAppView('journal')}>{t('layouts.dashShowAll')}</Pill>}
            >
              {model.openPositions.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-500">{t('layouts.dashEmpty')}</p>
              ) : (
                <div className="h-full min-h-0 overflow-x-auto overflow-y-auto">
                  <table className="w-full table-fixed text-left text-[12px]">
                    <colgroup>
                      <col style={{ width: '14%' }} />
                      <col style={{ width: '11%' }} />
                      <col style={{ width: '13%' }} />
                      <col style={{ width: '16%' }} />
                      <col style={{ width: '16%' }} />
                      <col style={{ width: '16%' }} />
                      <col style={{ width: '14%' }} />
                    </colgroup>
                    <thead>
                      <tr className="text-[10px] text-ink-500">
                        <th className="pb-1">{t('layouts.dashAsset')}</th>
                        <th className="pb-1">{t('layouts.dashSide')}</th>
                        <th className="pb-1 text-right">{t('layouts.dashSize')}</th>
                        <th className="pb-1 text-right">Entry</th>
                        <th className="pb-1 text-right">Mark</th>
                        <th className="pb-1 text-right">uPnL</th>
                        <th className="pb-1 pr-2 text-right">Lev</th>
                      </tr>
                    </thead>
                    <tbody>
                      {model.openPositions.map((row) => (
                        <tr key={row.id} className="border-t border-white/5">
                          <td className="truncate py-1.5 font-medium text-ink-100">{row.asset}</td>
                          <td className={row.side === 'long' ? 'text-success' : 'text-danger'}>
                            {row.side === 'long' ? 'Long' : 'Short'}
                          </td>
                          <td className="py-1.5 text-right tabular-nums">{row.size}</td>
                          <td className="py-1.5 text-right tabular-nums">{row.entry}</td>
                          <td className="py-1.5 text-right tabular-nums">
                            {row.mark != null
                              ? row.mark.toLocaleString('en-US', { maximumFractionDigits: 4 })
                              : '—'}
                          </td>
                          <td className={`py-1.5 text-right tabular-nums ${pnlTone(row.upnl)}`}>
                            {formatMoney(row.upnl)}
                          </td>
                          <td className="py-1.5 pr-2 text-right tabular-nums">
                            {row.leverage != null ? `${row.leverage}x` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          );
        case 'fundingFees':
          return (
            <Card
              editing={editingLayout}
              title={t('layouts.dashFundingFees')}
              pill={periodSelect('fundingFees')}
            >
              <div className="mb-2">
                <MiniStatGrid>
                  <MiniStat icon={Percent} label={t('layouts.dashFees')} value={formatMoney(m.periodFees)} tone="text-danger" />
                  <MiniStat
                    icon={Coins}
                    label={t('layouts.dashFunding')}
                    value={formatMoney(m.periodFunding)}
                    tone={pnlTone(m.periodFunding)}
                  />
                </MiniStatGrid>
              </div>
              {m.feesByDay.length === 0 && m.fundingByDay.length === 0 ? (
                <p className="py-4 text-center text-sm text-ink-500">{t('layouts.dashEmpty')}</p>
              ) : (
                <DashBarChart
                  bars={(m.feesByDay.length ? m.feesByDay : m.fundingByDay).map((d) => ({
                    id: String(d.timeMs),
                    label: d.label,
                    value: d.value,
                  }))}
                  height={100}
                />
              )}
            </Card>
          );
        case 'pnlCalendar':
          return (
            <Card editing={editingLayout} title={t('layouts.dashPnlCalendar')}>
              <div className="flex h-full min-h-0 flex-col gap-1">
                <div className="mb-1 flex shrink-0 items-center justify-between gap-2">
                  <Pill onClick={() => shiftCalendarMonth(-1)}>‹</Pill>
                  <p className="text-[11px] capitalize text-ink-300">{model.calendarMonthLabel}</p>
                  <Pill onClick={() => shiftCalendarMonth(1)}>›</Pill>
                </div>
                <div className="grid shrink-0 grid-cols-7 gap-1">
                  {model.weekdayLabels.map((w) => (
                    <div key={w} className="text-center text-[9px] font-medium text-ink-500">
                      {w}
                    </div>
                  ))}
                </div>
                <div className="grid min-h-0 flex-1 grid-cols-7 gap-1" style={{ gridAutoRows: 'minmax(0, 1fr)' }}>
                  {model.calendarDays.map((d, i) => (
                    <div
                      key={i}
                      className={`flex min-h-0 flex-col items-center justify-center rounded-md px-0.5 py-0.5 tabular-nums ${
                        !d.inMonth
                          ? 'opacity-0'
                          : d.pnl == null
                            ? 'bg-white/5 text-ink-600'
                            : d.pnl > 0
                              ? 'bg-success/25 text-success'
                              : d.pnl < 0
                                ? 'bg-danger/25 text-danger'
                                : 'bg-white/10 text-ink-400'
                      }`}
                      title={d.pnl != null ? formatMoney(d.pnl) : undefined}
                    >
                      {d.inMonth ? (
                        <>
                          <span className="text-[10px] leading-none text-ink-300">{d.day}</span>
                          <span className="mt-0.5 max-w-full truncate text-[8px] leading-none">
                            {d.pnl != null
                              ? formatMoney(d.pnl).replace(/\s/g, '').slice(0, 7)
                              : '·'}
                          </span>
                        </>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          );
        case 'pnlByVenue':
          return (
            <Card
              editing={editingLayout}
              title={t('layouts.dashPnlByVenue')}
              pill={periodSelect('pnlByVenue')}
            >
              {m.byVenue.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-500">{t('layouts.dashEmpty')}</p>
              ) : (
                <DashBarChart
                  showAllLabels
                  bars={m.byVenue.map((b) => ({
                    ...b,
                    label: formatVenueDisplay(b.label) || b.label,
                  }))}
                  height={120}
                />
              )}
            </Card>
          );
        case 'upcomingEvents':
          return (
            <Card
              editing={editingLayout} title={t('layouts.dashUpcomingEvents')}
              pill={<Pill onClick={() => navigateAppView('calendar')}>{t('layouts.dashShowAll')}</Pill>}
            >
              {upcoming.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-500">{t('layouts.dashEmpty')}</p>
              ) : (
                <ul className="h-full min-h-0 space-y-2 overflow-y-auto pr-0.5">
                  {upcoming.map((event) => {
                    const when = formatCalendarWhen(event.at, preferences.locale);
                    return (
                      <li key={event.id} className="border-b border-white/5 pb-2 text-[12px] last:border-0">
                        <p className="font-medium text-ink-100">
                          {calendarCountryLabel(event.country, preferences.locale)} ·{' '}
                          {calendarEventTitle(event.title, preferences.locale)}
                        </p>
                        <p className="text-[10px] text-ink-500">
                          {when.localTime} · {event.kind}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          );
        case 'orders':
          return (
            <Card editing={editingLayout} title={t('layouts.dashOrders')}>
              <GoldDashboardOrdersBlock prices={prices} />
            </Card>
          );
        case 'chart': {
          const chartGrid: GoldDashChartGrid =
            layout.chartGrid === 2 || layout.chartGrid === 4 ? layout.chartGrid : 1;
          return (
            <Card
              editing={editingLayout}
              title={t('layouts.dashChart')}
              pill={
                <GoldDashChartGridSwitcher
                  value={chartGrid}
                  onChange={(next) =>
                    saveLayout((prev) => applyChartGridToLayout(prev, next))
                  }
                />
              }
            >
              <GoldDashboardChartBlock
                trades={trades}
                defaultAsset={model.watchlist[0]?.asset}
                layout={layout}
                onLayoutChange={saveLayout}
                hideGridSwitcher
              />
            </Card>
          );
        }
        case 'movers':
          return (
            <Card editing={editingLayout} title={t('layouts.dashMovers')}>
              <MoversBlock />
            </Card>
          );
        case 'fearGreed':
          return (
            <Card editing={editingLayout} title={t('layouts.dashFearGreed')}>
              <FearGreedBlock />
            </Card>
          );
        case 'btcDominance':
          return (
            <Card editing={editingLayout} title={t('layouts.dashBtcDominance')}>
              <BtcDominanceBlock />
            </Card>
          );
        case 'marketFunding':
          return (
            <Card editing={editingLayout} title={t('layouts.dashMarketFunding')}>
              <MarketFundingBlock />
            </Card>
          );
        case 'openInterest':
          return (
            <Card editing={editingLayout} title={t('layouts.dashOpenInterest')}>
              <OpenInterestBlock
                defaultAsset={model.watchlist[0]?.asset || preferredAssets[0] || 'BTC'}
                preferredAssets={preferredAssets}
              />
            </Card>
          );
        case 'marketSessions':
          return (
            <Card editing={editingLayout} title={t('layouts.dashMarketSessions')}>
              <MarketSessionsBlock />
            </Card>
          );
        default:
          return null;
      }
    },
    [
      t,
      pnlMode,
      gaugeMode,
      streakLabel,
      preferredAssets,
      editingLayout,
      model,
      modelFor,
      periodSelect,
      tradesMode,
      tradesLive,
      livePricesOk,
      setTradesMode,
      setTradesLive,
      shiftCalendarMonth,
      walletConnected,
      walletResolve,
      walletSourceLabel,
      upcoming,
      preferences.locale,
      journalLive,
      prices,
      trades,
      layout,
      saveLayout,
    ],
  );

  return (
    <div className="gold-dashboard-view w-full min-w-0 space-y-4" data-testid="gold-dashboard-view">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] uppercase tracking-wide text-ink-500">{t('layouts.dashScope')}</span>
        <Pill active={scope === 'perps'} onClick={() => onScope('perps')}>
          {t('layouts.dashScopePerps')}
        </Pill>
        <Pill active={scope === 'perps_spot'} onClick={() => onScope('perps_spot')}>
          {t('layouts.dashScopePerpsSpot')}
        </Pill>
        <span className="mx-1 h-4 w-px bg-white/10" />
        {PERIODS.map((p) => (
          <Pill key={p} active={period.preset === p} onClick={() => onPeriod(p)}>
            {p === 'all'
              ? 'All'
              : p === '24h'
                ? '1D'
                : p === '1y'
                  ? '1Y'
                  : p.toUpperCase()}
          </Pill>
        ))}
        <div className="ml-auto flex flex-wrap gap-1.5">
          <Pill active={editingLayout} onClick={() => setEditingLayout((v) => !v)}>
            {editingLayout ? t('layouts.dashEditLayoutDone') : t('layouts.dashEditLayout')}
          </Pill>
          {editingLayout ? (
            <Pill onClick={() => saveLayout(() => defaultGoldDashboardLayout())}>
              {t('layouts.dashResetLayout')}
            </Pill>
          ) : null}
          <Pill onClick={() => setConfigureOpen(true)}>{t('layouts.dashConfigure')}</Pill>
        </div>
      </div>

      <GoldDashboardMosaic
        layout={layout}
        editing={editingLayout}
        onLayoutChange={saveLayout}
        renderBlock={renderBlock}
      />

      {configureOpen ? (
        <GoldDashboardConfigureModal
          value={layout}
          onChange={saveLayout}
          onClose={() => setConfigureOpen(false)}
        />
      ) : null}
      {watchEditOpen ? (
        <GoldDashboardWatchlistEditor
          trades={trades}
          value={watchOverride}
          onChange={(next) => updatePreferences({ goldDashboardWatchlist: next })}
          onClose={() => setWatchEditOpen(false)}
        />
      ) : null}
    </div>
  );
}
