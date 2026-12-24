import {
  lazy,
  Suspense,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  Activity,
  BarChart3,
  Info,
  Percent,
  Scale,
  Target,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAppData } from '@/AppDataContext';
import { usePreferences } from '@/PreferencesContext';
import { loadAsterConnectedUserAddress } from '@/asterSync';
import { formatVenueDisplay } from '@/exchangePrices';
import { loadHyperliquidSyncWallets } from '@/hyperliquidSyncWallets';
import {
  fetchUserFunding,
  fetchWalletSnapshot,
  isValidHyperliquidWallet,
  type HlWalletSnapshot,
} from '@/hyperliquidApi';
import { isHyperliquidTrade } from '@/hyperliquidFills';
import { attributeFundingEventsToTrades } from '@/tradeFeeFunding';
import {
  bestWorstAssetsForTrades,
  buildCalendarHeatmap,
  buildDowHourHeatmap,
  buildEquityCurve,
  buildWalletComparisonRows,
  buildWalletEquityLines,
  calendarTradePnl,
  closedTradesForDateKey,
  collectClosedPoints,
  computeMaxDrawdown,
  computeStreaks,
  denseDowHourGrid,
  filterTradesForAnalytics,
  formatCalendarTradeTime,
  listAssetOptions,
  listHyperliquidAnalyticsWallets,
  listVenueFilterOptions,
  summarizeFeesFunding,
  summarizeOpenPositionPnl,
  summarizeHyperliquidNetPnl,
  summarizeHoldingDuration,
  summarizePerformance,
  sortWalletComparisonRows,
  sliceByChecklist,
  sliceByAsset,
  sliceByEmotion,
  sliceByMistakes,
  sliceByMonth,
  sliceBySetup,
  sliceBySide,
  sliceByTags,
  sliceByVenue,
  WALLET_EQUITY_COLORS,
  CHECKLIST_COMPLETE_KEY,
  CHECKLIST_INCOMPLETE_KEY,
  CHECKLIST_MISSING_KEY,
  type AnalyticsRangeId,
  type SliceRow,
  type WalletComparisonSortKey,
} from '@/analytics';
import { formatMoney, type Trade } from '@/types';
import GoalsProgressPanel from '@/GoalsProgressPanel';
import WeeklyReviewPanel from '@/analytics/WeeklyReviewPanel';
import {
  formatTradeWalletLabelForTrade,
  listTradeWalletFilterOptions,
  sanitizeWalletFilter,
  WALLET_FILTER_ALL,
  WALLET_FILTER_NONE,
  type TradeWalletResolveContext,
} from '@/tradeTableWalletFilter';

const AnalyticsEquityChart = lazy(() => import('@/analytics/AnalyticsEquityChart'));

const RANGES: Array<{ id: AnalyticsRangeId; labelKey: string }> = [
  { id: '7d', labelKey: 'analyticsScreen.range7d' },
  { id: '30d', labelKey: 'analyticsScreen.range30d' },
  { id: '90d', labelKey: 'analyticsScreen.range90d' },
  { id: '180d', labelKey: 'analyticsScreen.range180d' },
  { id: 'ytd', labelKey: 'analyticsScreen.rangeYtd' },
  { id: 'all', labelKey: 'analyticsScreen.rangeAll' },
];

const DOW_KEYS = [
  'analyticsScreen.dowSun',
  'analyticsScreen.dowMon',
  'analyticsScreen.dowTue',
  'analyticsScreen.dowWed',
  'analyticsScreen.dowThu',
  'analyticsScreen.dowFri',
  'analyticsScreen.dowSat',
] as const;

const WALLET_SORT_DEFAULT: WalletComparisonSortKey = 'totalPnl';

type HlAnalyticsState = {
  key: string;
  loading: boolean;
  snapshots: HlWalletSnapshot[];
  trades: Trade[];
  unattributedFunding: number;
  errors: string[];
  snapshotErrors: string[];
};

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
        active
          ? 'bg-accent/20 text-accent'
          : 'bg-ink-800/80 text-ink-300 hover:bg-ink-700 hover:text-ink-100'
      }`}
    >
      {children}
    </button>
  );
}

function MetricCard({
  label,
  value,
  sub,
  icon: Icon,
  color,
  tip,
  tipId,
}: {
  label: string;
  value: string;
  sub?: string;
  icon: typeof Activity;
  color: string;
  tip?: string;
  tipId?: string;
}) {
  return (
    <div
      className="rounded-xl border border-ink-800 bg-ink-900/80 px-3 py-3"
      aria-describedby={tipId}
    >
      <div className="flex items-center gap-2 text-ink-400">
        <Icon size={14} className={color} />
        <span className="text-[11px] font-medium uppercase tracking-wide">{label}</span>
        {tip ? (
          <span className="inline-flex text-ink-500" title={tip} aria-label={tip} role="img">
            <Info size={12} />
          </span>
        ) : null}
      </div>
      <div className={`mt-1.5 text-lg font-semibold tabular-nums ${color}`}>{value}</div>
      {sub ? <p className="mt-0.5 text-[11px] text-ink-500">{sub}</p> : null}
      {tip && tipId ? (
        <p id={tipId} className="sr-only">
          {tip}
        </p>
      ) : null}
    </div>
  );
}

function SliceTable({
  title,
  rows,
  empty,
  keyLabel,
  formatKey,
}: {
  title: string;
  rows: SliceRow[];
  empty: string;
  keyLabel: string;
  formatKey?: (key: string) => string;
}) {
  const { t } = usePreferences();
  return (
    <section className="rounded-xl border border-ink-800 bg-ink-900/60">
      <header className="border-b border-ink-800 px-3 py-2 text-sm font-semibold text-ink-100">
        {title}
      </header>
      {rows.length === 0 ? (
        <p className="px-3 py-4 text-xs text-ink-500">{empty}</p>
      ) : (
        <div className="max-h-64 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-ink-900 text-ink-500">
              <tr>
                <th className="px-3 py-1.5 font-medium">{keyLabel}</th>
                <th className="px-2 py-1.5 font-medium">{t('analyticsScreen.colCount')}</th>
                <th className="px-2 py-1.5 font-medium">{t('analyticsScreen.colPnl')}</th>
                <th className="px-2 py-1.5 font-medium">{t('analyticsScreen.colWinrate')}</th>
                <th className="px-3 py-1.5 font-medium">{t('analyticsScreen.colExpectancy')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 40).map((row) => (
                <tr key={row.key} className="border-t border-ink-800/80">
                  <td className="px-3 py-1.5 text-ink-200">
                    {formatKey ? formatKey(row.key) : row.key}
                  </td>
                  <td className="px-2 py-1.5 tabular-nums text-ink-400">{row.count}</td>
                  <td
                    className={`px-2 py-1.5 tabular-nums ${
                      row.pnl >= 0 ? 'text-success' : 'text-danger'
                    }`}
                  >
                    {formatMoney(row.pnl)}
                  </td>
                  <td className="px-2 py-1.5 tabular-nums text-ink-300">
                    {row.winRate == null ? '—' : `${row.winRate.toFixed(0)}%`}
                  </td>
                  <td className="px-3 py-1.5 tabular-nums text-ink-300">
                    {row.avgPnl == null ? '—' : formatMoney(row.avgPnl)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function heatColor(pnl: number, maxAbs: number): string {
  if (maxAbs <= 0 || pnl === 0) return 'bg-ink-800/40';
  const t = Math.min(1, Math.abs(pnl) / maxAbs);
  if (pnl > 0) return `rgba(34, 197, 94, ${0.15 + t * 0.75})`;
  return `rgba(239, 68, 68, ${0.15 + t * 0.75})`;
}

function formatDurationMs(
  ms: number | null,
  t: (k: string, p?: Record<string, string | number>) => string,
): string {
  if (ms == null || ms <= 0) return '—';
  const days = Math.round(ms / (24 * 60 * 60 * 1000));
  if (days >= 1) return t('analyticsScreen.durationDays', { n: days });
  const hours = Math.max(1, Math.round(ms / (60 * 60 * 1000)));
  return t('analyticsScreen.durationHours', { n: hours });
}

export default memo(function AnalyticsView() {
  const { t } = usePreferences();
  const { trades, myWallets, journalLive, journalPrices } = useAppData();
  const [range, setRange] = useState<AnalyticsRangeId>('all');
  const [venue, setVenue] = useState('all');
  const [asset, setAsset] = useState('all');
  const [wallet, setWallet] = useState('all');
  const [calendarDay, setCalendarDay] = useState<string | null>(null);
  const [walletLineOn, setWalletLineOn] = useState<Record<string, boolean>>({});
  const [walletSortKey, setWalletSortKey] = useState<WalletComparisonSortKey>(WALLET_SORT_DEFAULT);
  const [walletSortAsc, setWalletSortAsc] = useState(false);
  const [hlAnalyticsState, setHlAnalyticsState] = useState<HlAnalyticsState>({
    key: '',
    loading: false,
    snapshots: [],
    trades: [],
    unattributedFunding: 0,
    errors: [],
    snapshotErrors: [],
  });

  const walletCtx = useMemo<TradeWalletResolveContext>(
    () => ({
      asterUserAddress: loadAsterConnectedUserAddress(),
      myWallets,
      syncWallets: loadHyperliquidSyncWallets(),
    }),
    [myWallets],
  );

  const noWalletLabel = t('tradeTable.noWallet');

  const tradesForWalletOptions = useMemo(
    () => filterTradesForAnalytics(trades, { range, venue, asset, wallet: 'all' }, Date.now(), walletCtx),
    [trades, range, venue, asset, walletCtx],
  );

  const walletOptions = useMemo(
    () => listTradeWalletFilterOptions(tradesForWalletOptions, walletCtx, noWalletLabel),
    [tradesForWalletOptions, walletCtx, noWalletLabel],
  );

  const safeWallet = useMemo(() => {
    const raw = wallet === 'all' ? WALLET_FILTER_ALL : wallet;
    const s = sanitizeWalletFilter(raw, walletOptions);
    return s === WALLET_FILTER_ALL ? 'all' : s;
  }, [wallet, walletOptions]);

  useEffect(() => {
    if (safeWallet !== wallet) setWallet(safeWallet);
  }, [safeWallet, wallet]);

  const hlVenueSelected = venue.toLowerCase().includes('hyperliquid');
  const availableHlWalletAddresses = useMemo(
    () =>
      listHyperliquidAnalyticsWallets(
        trades,
        (walletCtx.syncWallets ?? []).map((item) => item.address),
      ),
    [trades, walletCtx],
  );
  const selectedHlWalletAddresses = useMemo(() => {
    if (venue !== 'all' && !hlVenueSelected) return [];
    if (safeWallet === 'all') return hlVenueSelected ? availableHlWalletAddresses : [];
    if (safeWallet === WALLET_FILTER_NONE) return [];
    const selected = safeWallet.toLowerCase();
    return availableHlWalletAddresses.includes(selected) ||
      (hlVenueSelected && isValidHyperliquidWallet(selected))
      ? [selected]
      : [];
  }, [availableHlWalletAddresses, venue, hlVenueSelected, safeWallet]);
  const selectedHlWalletsKey = selectedHlWalletAddresses.join(',');
  const hlNetPnlRequested =
    hlVenueSelected ||
    (safeWallet !== 'all' &&
      safeWallet !== WALLET_FILTER_NONE &&
      selectedHlWalletAddresses.length > 0);

  useEffect(() => {
    if (!selectedHlWalletsKey) {
      setHlAnalyticsState({
        key: '',
        loading: false,
        snapshots: [],
        trades: [],
        unattributedFunding: 0,
        errors: [],
        snapshotErrors: [],
      });
      return;
    }

    let cancelled = false;
    const addresses = selectedHlWalletsKey.split(',');
    setHlAnalyticsState({
      key: selectedHlWalletsKey,
      loading: true,
      snapshots: [],
      trades: [],
      unattributedFunding: 0,
      errors: [],
      snapshotErrors: [],
    });

    async function loadHyperliquidAnalytics() {
      const results = await Promise.all(
        addresses.map(async (address) => {
          const walletTrades = trades.filter(
            (trade) =>
              isHyperliquidTrade(trade) &&
              trade.walletAddress?.toLowerCase() === address,
          );
          const [snapshotResult, fundingResult] = await Promise.allSettled([
            fetchWalletSnapshot(address),
            fetchUserFunding(address, { startTime: 0, maxRows: 20_000 }),
          ]);
          const errors: string[] = [];
          const snapshotErrors: string[] = [];
          const snapshots: HlWalletSnapshot[] = [];
          let adjustedTrades = walletTrades;
          let unattributedFunding = 0;

          if (snapshotResult.status === 'fulfilled') {
            snapshots.push({
              ...snapshotResult.value,
              walletAddress: address,
              positions: snapshotResult.value.positions.map((position) => ({
                ...position,
                walletAddress: position.walletAddress ?? address,
              })),
            });
          } else {
            const message =
              snapshotResult.reason instanceof Error
                ? snapshotResult.reason.message
                : 'snapshot failed';
            errors.push(`${address.slice(0, 6)}…${address.slice(-4)}: ${message}`);
            snapshotErrors.push(message);
          }

          if (fundingResult.status === 'fulfilled') {
            const attributed = attributeFundingEventsToTrades(
              walletTrades,
              fundingResult.value,
            );
            adjustedTrades = attributed.trades;
            unattributedFunding = attributed.unattributedFunding;
          } else {
            const message =
              fundingResult.reason instanceof Error
                ? fundingResult.reason.message
                : 'funding history failed';
            errors.push(`${address.slice(0, 6)}…${address.slice(-4)}: ${message}`);
          }

          return { snapshots, trades: adjustedTrades, unattributedFunding, errors, snapshotErrors };
        }),
      );
      if (cancelled) return;
      setHlAnalyticsState({
        key: selectedHlWalletsKey,
        loading: false,
        snapshots: results.flatMap((result) => result.snapshots),
        trades: results.flatMap((result) => result.trades),
        unattributedFunding: results.reduce(
          (sum, result) => sum + result.unattributedFunding,
          0,
        ),
        errors: results.flatMap((result) => result.errors),
        snapshotErrors: results.flatMap((result) => result.snapshotErrors),
      });
    }

    void loadHyperliquidAnalytics();
    return () => {
      cancelled = true;
    };
  }, [selectedHlWalletsKey, trades]);

  const venueOptions = useMemo(() => listVenueFilterOptions(trades), [trades]);
  const assets = useMemo(() => listAssetOptions(trades), [trades]);

  const filtered = useMemo(
    () =>
      filterTradesForAnalytics(
        trades,
        { range, venue, asset, wallet: safeWallet },
        Date.now(),
        walletCtx,
      ),
    [trades, range, venue, asset, safeWallet, walletCtx],
  );

  const activeHlAnalyticsState =
    hlAnalyticsState.key === selectedHlWalletsKey ? hlAnalyticsState : null;
  const summary = useMemo(() => summarizePerformance(filtered), [filtered]);
  const openPositionPnl = useMemo(
    () =>
      summarizeOpenPositionPnl(
        filtered,
        journalPrices,
        [
          ...journalLive.hlPositions,
          ...(activeHlAnalyticsState?.snapshots.flatMap((snapshot) =>
            snapshot.positions.map((position) => ({
              ...position,
              walletAddress: position.walletAddress ?? snapshot.walletAddress,
            })),
          ) ?? []),
        ],
        journalLive.asterPositions,
      ),
    [
      activeHlAnalyticsState,
      filtered,
      journalLive.asterPositions,
      journalLive.hlPositions,
      journalPrices,
    ],
  );
  const currentPnl = summary.totalPnl + openPositionPnl.unrealizedPnl;
  const closedPoints = useMemo(() => collectClosedPoints(filtered), [filtered]);
  const curve = useMemo(() => buildEquityCurve(closedPoints), [closedPoints]);
  const drawdown = useMemo(() => computeMaxDrawdown(curve), [curve]);
  const dowHour = useMemo(() => buildDowHourHeatmap(closedPoints), [closedPoints]);
  const dowGrid = useMemo(() => denseDowHourGrid(dowHour), [dowHour]);
  const calendar = useMemo(() => buildCalendarHeatmap(closedPoints), [closedPoints]);
  const streaks = useMemo(() => computeStreaks(closedPoints), [closedPoints]);
  const holding = useMemo(() => summarizeHoldingDuration(filtered), [filtered]);
  const feesFunding = useMemo(() => summarizeFeesFunding(filtered), [filtered]);
  const hlNetPnl = useMemo(() => {
    if (!activeHlAnalyticsState || selectedHlWalletAddresses.length === 0) return null;
    return summarizeHyperliquidNetPnl(
      activeHlAnalyticsState.trades,
      activeHlAnalyticsState.snapshotErrors.length > 0
        ? []
        : activeHlAnalyticsState.snapshots,
      activeHlAnalyticsState.unattributedFunding,
    );
  }, [activeHlAnalyticsState, selectedHlWalletAddresses.length]);
  const hlNetPnlLoading =
    hlNetPnlRequested &&
    selectedHlWalletAddresses.length > 0 &&
    (activeHlAnalyticsState == null || activeHlAnalyticsState.loading);

  const walletEquityLines = useMemo(
    () => buildWalletEquityLines(closedPoints, walletCtx, noWalletLabel),
    [closedPoints, walletCtx, noWalletLabel],
  );

  const walletChartLines = useMemo(
    () =>
      walletEquityLines.map((line, index) => ({
        id: line.walletKey,
        label: line.label,
        curve: line.curve,
        color: WALLET_EQUITY_COLORS[index % WALLET_EQUITY_COLORS.length]!,
        visible: Boolean(walletLineOn[line.walletKey]),
      })),
    [walletEquityLines, walletLineOn],
  );

  const walletRows = useMemo(() => {
    const base = buildWalletComparisonRows(filtered, walletCtx, noWalletLabel);
    return sortWalletComparisonRows(base, walletSortKey, walletSortAsc);
  }, [filtered, walletCtx, noWalletLabel, walletSortKey, walletSortAsc]);

  const byVenue = useMemo(() => {
    const rows = sliceByVenue(closedPoints);
    return rows.map((row) => ({
      ...row,
      key: formatVenueDisplay(row.key) || row.key,
    }));
  }, [closedPoints]);

  const bySide = useMemo(() => {
    const rows = sliceBySide(closedPoints);
    return rows.map((row) => ({
      ...row,
      key:
        row.key === 'long'
          ? t('analyticsScreen.sideLong')
          : row.key === 'short'
            ? t('analyticsScreen.sideShort')
            : row.key,
    }));
  }, [closedPoints, t]);

  const assetExtremes = useMemo(
    () =>
      bestWorstAssetsForTrades(filtered, {
        spot: t('tradeForm.spot'),
        perp: t('tradeForm.perp'),
      }),
    [filtered, t],
  );
  const byAsset = useMemo(() => sliceByAsset(closedPoints), [closedPoints]);
  const byMonth = useMemo(() => sliceByMonth(closedPoints), [closedPoints]);
  const bySetup = useMemo(() => sliceBySetup(closedPoints), [closedPoints]);
  const byTags = useMemo(() => sliceByTags(closedPoints), [closedPoints]);
  const byMistakes = useMemo(() => sliceByMistakes(closedPoints), [closedPoints]);
  const byEmotion = useMemo(() => sliceByEmotion(closedPoints), [closedPoints]);
  const byChecklist = useMemo(() => {
    const rows = sliceByChecklist(closedPoints);
    return rows.map((row) => ({
      ...row,
      key:
        row.key === CHECKLIST_COMPLETE_KEY
          ? t('analyticsScreen.checklistComplete')
          : row.key === CHECKLIST_INCOMPLETE_KEY
            ? t('analyticsScreen.checklistIncomplete')
            : row.key === CHECKLIST_MISSING_KEY
              ? t('analyticsScreen.checklistMissing')
              : row.key,
    }));
  }, [closedPoints, t]);
  const byEmotionLabeled = useMemo(() => {
    const labels: Record<string, string> = {
      calm: t('tradeForm.emotion_calm'),
      fear: t('tradeForm.emotion_fear'),
      greed: t('tradeForm.emotion_greed'),
      fomo: t('tradeForm.emotion_fomo'),
      revenge: t('tradeForm.emotion_revenge'),
      fatigue: t('tradeForm.emotion_fatigue'),
      confidence: t('tradeForm.emotion_confidence'),
    };
    return byEmotion.map((row) => ({
      ...row,
      key: labels[row.key] ?? row.key,
    }));
  }, [byEmotion, t]);

  const calendarDayTrades = useMemo(() => {
    if (!calendarDay) return [];
    return closedTradesForDateKey(closedPoints, calendarDay);
  }, [calendarDay, closedPoints]);

  const heatMax = useMemo(() => {
    let m = 0;
    for (const row of dowGrid) for (const cell of row) m = Math.max(m, Math.abs(cell.pnl));
    return m;
  }, [dowGrid]);

  const calMax = useMemo(() => {
    let m = 0;
    for (const c of calendar) m = Math.max(m, Math.abs(c.pnl));
    return m;
  }, [calendar]);

  const moneyOrDash = (v: number | null) => (v == null ? '—' : formatMoney(v));
  const pctOrDash = (v: number | null) => (v == null ? '—' : `${v.toFixed(1)}%`);
  const pfOrDash = (v: number | null) => {
    if (v == null) return summary.wins > 0 && summary.losses === 0 ? '∞' : '—';
    return v.toFixed(2);
  };

  const toggleWalletSort = useCallback((key: WalletComparisonSortKey) => {
    setWalletSortKey((prev: WalletComparisonSortKey) => {
      if (prev === key) {
        setWalletSortAsc((a: boolean) => !a);
        return prev;
      }
      setWalletSortAsc(false);
      return key;
    });
  }, []);

  useEffect(() => {
    if (!calendarDay) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCalendarDay(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [calendarDay]);

  const avgRTip = t('analyticsScreen.tipAvgR', {
    risk: summary.rSampleCount,
    noRisk: summary.rNoRiskCount,
    explicit: summary.rRiskAmountCount,
    stop: summary.rStopLossCount,
    margin: summary.marginFallbackCount,
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 pb-8" data-testid="analytics-view">
      <GoalsProgressPanel />
      <WeeklyReviewPanel />
      <section className="rounded-xl border border-ink-800 bg-ink-900/50 px-4 py-3">
        <h2 className="text-sm font-semibold text-ink-100">{t('analyticsScreen.leadTitle')}</h2>
        <p className="mt-1 max-w-3xl text-xs text-ink-400">{t('analyticsScreen.leadBody')}</p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-[11px] uppercase tracking-wide text-ink-500">
            {t('analyticsScreen.filterPeriod')}
          </span>
          {RANGES.map((r) => (
            <Chip key={r.id} active={range === r.id} onClick={() => setRange(r.id)}>
              {t(r.labelKey)}
            </Chip>
          ))}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-ink-400">
            {t('analyticsScreen.filterVenue')}
            <select
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              className="rounded-lg border border-ink-700 bg-ink-950 px-2 py-1 text-ink-100"
            >
              <option value="all">{t('analyticsScreen.filterAll')}</option>
              {venueOptions.map((v) => (
                <option key={v.value} value={v.value}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs text-ink-400">
            {t('analyticsScreen.filterAsset')}
            <select
              value={asset}
              onChange={(e) => setAsset(e.target.value)}
              className="rounded-lg border border-ink-700 bg-ink-950 px-2 py-1 text-ink-100"
            >
              <option value="all">{t('analyticsScreen.filterAll')}</option>
              {assets.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs text-ink-400">
            {t('analyticsScreen.filterWallet')}
            <select
              value={safeWallet}
              onChange={(e) => setWallet(e.target.value)}
              className="rounded-lg border border-ink-700 bg-ink-950 px-2 py-1 text-ink-100"
            >
              <option value="all">{t('analyticsScreen.filterAll')}</option>
              {walletOptions.map((w) => (
                <option key={w.value} value={w.value}>
                  {w.label}
                </option>
              ))}
            </select>
          </label>
          <span className="text-[11px] text-ink-500">
            {t('analyticsScreen.sampleHint', {
              closed: summary.closedCount,
              open: summary.openCount,
            })}
          </span>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        <MetricCard
          label={t('analyticsScreen.metricPnl')}
          value={formatMoney(summary.totalPnl)}
          sub={t('analyticsScreen.metricPnlSub', { n: summary.closedCount })}
          icon={summary.totalPnl >= 0 ? TrendingUp : TrendingDown}
          color={summary.totalPnl >= 0 ? 'text-success' : 'text-danger'}
          tip={t('analyticsScreen.tipPnl')}
          tipId="tip-pnl"
        />
        <MetricCard
          label={t('analyticsScreen.metricCurrentPnl')}
          value={formatMoney(currentPnl)}
          sub={t('analyticsScreen.metricCurrentPnlSub', {
            n: openPositionPnl.openPositionsCount,
          })}
          icon={currentPnl >= 0 ? TrendingUp : TrendingDown}
          color={currentPnl >= 0 ? 'text-success' : 'text-danger'}
          tip={t('analyticsScreen.tipCurrentPnl', {
            n: openPositionPnl.openPositionsCount,
          })}
          tipId="tip-current-pnl"
        />
        <MetricCard
          label={t('analyticsScreen.metricWinrate')}
          value={pctOrDash(summary.winRate)}
          sub={t('analyticsScreen.metricWinLoss', {
            wins: summary.wins,
            losses: summary.losses,
          })}
          icon={Target}
          color="text-warning"
          tip={t('analyticsScreen.tipWinrate')}
          tipId="tip-wr"
        />
        <MetricCard
          label={t('analyticsScreen.metricExpectancy')}
          value={moneyOrDash(summary.expectancy)}
          sub={t('analyticsScreen.metricExpectancySub')}
          icon={Activity}
          color={
            summary.expectancy == null
              ? 'text-ink-300'
              : summary.expectancy >= 0
                ? 'text-success'
                : 'text-danger'
          }
          tip={t('analyticsScreen.tipExpectancy')}
          tipId="tip-exp"
        />
        <MetricCard
          label={t('analyticsScreen.metricProfitFactor')}
          value={pfOrDash(summary.profitFactor)}
          sub={t('analyticsScreen.metricProfitFactorSub')}
          icon={Scale}
          color="text-accent"
          tip={t('analyticsScreen.tipProfitFactor')}
          tipId="tip-pf"
        />
        <MetricCard
          label={t('analyticsScreen.metricAvgWin')}
          value={moneyOrDash(summary.avgWin)}
          sub={t('analyticsScreen.metricAvgLoss', {
            v: summary.avgLoss == null ? '—' : formatMoney(summary.avgLoss),
          })}
          icon={BarChart3}
          color="text-ink-200"
          tip={t('analyticsScreen.tipAvgWinLoss')}
          tipId="tip-awl"
        />
        <MetricCard
          label={t('analyticsScreen.metricAvgR')}
          value={
            summary.avgR == null ? '—' : `${summary.avgR >= 0 ? '+' : ''}${summary.avgR.toFixed(2)}R`
          }
          sub={t('analyticsScreen.metricAvgRSubDetail', {
            risk: summary.rSampleCount,
            closed: summary.closedCount,
            noRisk: summary.rNoRiskCount,
          })}
          icon={Percent}
          color="text-ink-200"
          tip={avgRTip}
          tipId="tip-avr"
        />
      </section>

      <section className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-ink-800 bg-ink-900/80 px-3 py-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-400">
            {t('analyticsScreen.streakMaxWin')}
          </p>
          <p className="mt-1 text-lg font-semibold text-success tabular-nums">{streaks.maxWinStreak}</p>
        </div>
        <div className="rounded-xl border border-ink-800 bg-ink-900/80 px-3 py-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-400">
            {t('analyticsScreen.streakMaxLoss')}
          </p>
          <p className="mt-1 text-lg font-semibold text-danger tabular-nums">{streaks.maxLossStreak}</p>
        </div>
        <div className="rounded-xl border border-ink-800 bg-ink-900/80 px-3 py-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-400">
            {t('analyticsScreen.streakCurrent')}
          </p>
          <p className="mt-1 text-lg font-semibold text-ink-100 tabular-nums">
            {streaks.currentKind == null
              ? '—'
              : t('analyticsScreen.streakCurrentFmt', {
                  n: streaks.currentStreak,
                  kind:
                    streaks.currentKind === 'win'
                      ? t('analyticsScreen.streakWin')
                      : t('analyticsScreen.streakLoss'),
                })}
          </p>
        </div>
        <div className="rounded-xl border border-ink-800 bg-ink-900/80 px-3 py-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-400">
            {t('analyticsScreen.holdingTitle')}
          </p>
          <p className="mt-1 text-xs text-ink-300">
            {t('analyticsScreen.holdingWin')}: {formatDurationMs(holding.avgWinMs, t)}
          </p>
          <p className="text-xs text-ink-300">
            {t('analyticsScreen.holdingLoss')}: {formatDurationMs(holding.avgLossMs, t)}
          </p>
        </div>
      </section>

      {hlNetPnlRequested ? (
        <section className="rounded-xl border border-ink-800 bg-ink-900/80 px-3 py-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-ink-100">
                {t('analyticsScreen.hlNetPnlTitle')}
              </p>
              <p className="mt-1 text-[11px] text-ink-500">
                {t('analyticsScreen.hlNetPnlScope')}
              </p>
            </div>
            {hlNetPnl ? (
              <div className="text-right">
                <p className="text-[11px] text-ink-500">
                  {t(
                    hlNetPnl.source === 'portfolio'
                      ? 'analyticsScreen.hlNetPnlPortfolioSource'
                      : 'analyticsScreen.hlNetPnlDerivedSource',
                  )}
                </p>
                <p
                  className={`text-xl font-semibold tabular-nums ${
                    hlNetPnl.netPnl >= 0 ? 'text-success' : 'text-danger'
                  }`}
                >
                  {formatMoney(hlNetPnl.netPnl)}
                </p>
              </div>
            ) : null}
          </div>
          {selectedHlWalletAddresses.length === 0 ? (
            <p className="mt-3 text-xs text-ink-500">
              {t('analyticsScreen.hlNetPnlNoWallet')}
            </p>
          ) : hlNetPnlLoading ? (
            <p className="mt-3 text-xs text-ink-500">
              {t('analyticsScreen.hlNetPnlLoading')}
            </p>
          ) : hlNetPnl ? (
            <>
              <div className="mt-3 grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
                <p className="text-ink-300">
                  {t('analyticsScreen.hlNetPnlRealized')}: {formatMoney(hlNetPnl.realizedPnl)}
                </p>
                <p className="text-ink-300">
                  {t('analyticsScreen.hlNetPnlFees')}: {formatMoney(hlNetPnl.fees)}
                </p>
                <p className="text-ink-300">
                  {t('analyticsScreen.hlNetPnlFunding')}: {formatMoney(hlNetPnl.funding)}
                </p>
                <p className="text-ink-300">
                  {t('analyticsScreen.hlNetPnlUnattributedFunding')}:{' '}
                  {formatMoney(hlNetPnl.unattributedFunding)}
                </p>
                <p className="text-ink-300">
                  {t('analyticsScreen.hlNetPnlUpnl')}: {formatMoney(hlNetPnl.openUpnl)}
                </p>
                <p className="text-ink-300">
                  {t('analyticsScreen.hlNetPnlSpotTransfers')}:{' '}
                  {hlNetPnl.spotTransfersPnl == null
                    ? '—'
                    : formatMoney(hlNetPnl.spotTransfersPnl)}
                </p>
              </div>
              {hlNetPnl.source === 'derived' ? (
                <p className="mt-2 text-[11px] text-amber-400/80">
                  {t('analyticsScreen.hlNetPnlNoPortfolio')}
                </p>
              ) : null}
            </>
          ) : null}
          {activeHlAnalyticsState?.errors.length ? (
            <p className="mt-2 text-[11px] text-amber-400/80">
              {activeHlAnalyticsState.errors.join('; ')}
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="grid gap-2 lg:grid-cols-2">
        <div className="rounded-xl border border-ink-800 bg-ink-900/80 px-3 py-3">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-ink-100">{t('analyticsScreen.feesFundingTitle')}</p>
            <span className="inline-flex text-ink-500" title={t('analyticsScreen.tipFeesFunding')} aria-label={t('analyticsScreen.tipFeesFunding')} role="img">
              <Info size={12} />
            </span>
          </div>
          {!feesFunding.hasData ? (
            <p className="mt-2 text-xs text-ink-500">{t('analyticsScreen.feesFundingEmpty')}</p>
          ) : (
            <div className="mt-2 space-y-1 text-xs text-ink-300">
              <p>
                {t('analyticsScreen.feesSum')}: {formatMoney(feesFunding.totalFees)}
              </p>
              <p>
                {t('analyticsScreen.fundingSum')}: {formatMoney(feesFunding.totalFunding)}
              </p>
              <p className="text-ink-500">{t('analyticsScreen.feesFundingVsPnl')}</p>
            </div>
          )}
        </div>
        <div className="rounded-xl border border-ink-800 bg-ink-900/80 px-3 py-3">
          <p className="text-sm font-semibold text-ink-100">{t('analyticsScreen.assetExtremesTitle')}</p>
          {!assetExtremes.best ? (
            <p className="mt-2 text-xs text-ink-500">{t('analyticsScreen.sliceEmpty')}</p>
          ) : (
            <div className="mt-2 space-y-2 text-xs">
              {assetExtremes.best ? (
                <p className="text-ink-300">
                  {t('analyticsScreen.assetBest')}: {assetExtremes.best.asset} ·{' '}
                  <span className="text-success tabular-nums">{formatMoney(assetExtremes.best.pnl)}</span> · n=
                  {assetExtremes.best.count}
                </p>
              ) : null}
              {assetExtremes.worst ? (
                <p className="text-ink-300">
                  {t('analyticsScreen.assetWorst')}: {assetExtremes.worst.asset} ·{' '}
                  <span className="text-danger tabular-nums">{formatMoney(assetExtremes.worst.pnl)}</span> · n=
                  {assetExtremes.worst.count}
                </p>
              ) : null}
            </div>
          )}
        </div>
      </section>

      <section className="rounded-xl border border-ink-800 bg-ink-900/60">
        <header className="border-b border-ink-800 px-3 py-2 text-sm font-semibold text-ink-100">
          {t('analyticsScreen.walletCompareTitle')}
        </header>
        {walletRows.length === 0 ? (
          <p className="px-3 py-4 text-xs text-ink-500">{t('analyticsScreen.sliceEmpty')}</p>
        ) : (
          <div className="max-h-72 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-ink-900 text-ink-500">
                <tr>
                  {(
                    [
                      ['label', t('analyticsScreen.colWallet')],
                      ['closedCount', t('analyticsScreen.colCount')],
                      ['totalPnl', t('analyticsScreen.colPnl')],
                      ['winRate', t('analyticsScreen.colWinrate')],
                      ['expectancy', t('analyticsScreen.colExpectancy')],
                      ['profitFactor', t('analyticsScreen.colProfitFactor')],
                      ['maxDrawdown', t('analyticsScreen.colMaxDd')],
                    ] as const
                  ).map(([key, label]) => (
                    <th key={key} className="px-2 py-1.5 font-medium">
                      <button
                        type="button"
                        className="hover:text-ink-200"
                        onClick={() => toggleWalletSort(key)}
                      >
                        {label}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {walletRows.map((row) => (
                  <tr key={row.walletKey} className="border-t border-ink-800/80">
                    <td className="px-2 py-1.5 text-ink-200">{row.label}</td>
                    <td className="px-2 py-1.5 tabular-nums text-ink-400">{row.closedCount}</td>
                    <td
                      className={`px-2 py-1.5 tabular-nums ${
                        row.totalPnl >= 0 ? 'text-success' : 'text-danger'
                      }`}
                    >
                      {formatMoney(row.totalPnl)}
                    </td>
                    <td className="px-2 py-1.5 tabular-nums text-ink-300">
                      {row.winRate == null ? '—' : `${row.winRate.toFixed(0)}%`}
                    </td>
                    <td className="px-2 py-1.5 tabular-nums text-ink-300">
                      {row.expectancy == null ? '—' : formatMoney(row.expectancy)}
                    </td>
                    <td className="px-2 py-1.5 tabular-nums text-ink-300">
                      {row.profitFactor == null
                        ? row.closedCount > 0 && row.totalPnl > 0
                          ? '∞'
                          : '—'
                        : row.profitFactor.toFixed(2)}
                    </td>
                    <td className="px-2 py-1.5 tabular-nums text-ink-300">
                      {formatMoney(row.maxDrawdown)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="grid gap-3 lg:grid-cols-3">
        <div className="rounded-xl border border-ink-800 bg-ink-900/60 p-3 lg:col-span-2">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink-100">
              {t('analyticsScreen.equityTitle')}
            </h3>
            <p className="text-[11px] text-ink-500">
              {t('analyticsScreen.drawdownHint', {
                dd: formatMoney(drawdown.maxDrawdown),
                pct: drawdown.maxDrawdownPct.toFixed(1),
                dur: formatDurationMs(drawdown.durationMs, t),
              })}
            </p>
          </div>
          {walletEquityLines.length > 0 ? (
            <div className="mb-2 flex flex-wrap gap-2">
              {walletEquityLines.map((line, index) => (
                <label
                  key={line.walletKey}
                  className="flex cursor-pointer items-center gap-1.5 text-[11px] text-ink-400"
                >
                  <input
                    type="checkbox"
                    className="rounded border-ink-600"
                    checked={Boolean(walletLineOn[line.walletKey])}
                    onChange={() =>
                      setWalletLineOn((prev) => ({
                        ...prev,
                        [line.walletKey]: !prev[line.walletKey],
                      }))
                    }
                  />
                  <span
                    className="inline-block h-2 w-2 rounded-full"
                    style={{
                      background: WALLET_EQUITY_COLORS[index % WALLET_EQUITY_COLORS.length],
                    }}
                  />
                  {line.label}
                </label>
              ))}
            </div>
          ) : null}
          {curve.length < 2 ? (
            <p className="py-10 text-center text-xs text-ink-500">{t('analyticsScreen.equityEmpty')}</p>
          ) : (
            <Suspense
              fallback={
                <div className="py-16 text-center text-xs text-ink-500">
                  {t('analyticsScreen.chartLoading')}
                </div>
              }
            >
              <AnalyticsEquityChart curve={curve} walletLines={walletChartLines} />
            </Suspense>
          )}
        </div>

        <div className="rounded-xl border border-ink-800 bg-ink-900/60 p-3">
          <h3 className="mb-2 text-sm font-semibold text-ink-100">
            {t('analyticsScreen.heatmapDowTitle')}
          </h3>
          {closedPoints.length === 0 ? (
            <p className="py-8 text-center text-xs text-ink-500">{t('analyticsScreen.heatmapEmpty')}</p>
          ) : (
            <div className="overflow-x-auto">
              <div
                className="grid gap-0.5"
                style={{ gridTemplateColumns: `2rem repeat(24, minmax(0.5rem, 1fr))` }}
              >
                <div />
                {Array.from({ length: 24 }, (_, h) => (
                  <div key={h} className="text-center text-[9px] text-ink-600">
                    {h % 3 === 0 ? h : ''}
                  </div>
                ))}
                {DOW_KEYS.map((key, dow) => (
                  <div key={key} className="contents">
                    <div className="pr-1 text-right text-[10px] text-ink-500">{t(key)}</div>
                    {dowGrid[dow]!.map((cell, hour) => {
                      const tip = t('analyticsScreen.heatmapCellTip', {
                        dow: t(key),
                        hour,
                        pnl: formatMoney(cell.pnl),
                        count: cell.count,
                      });
                      return (
                        <div
                          key={`${dow}-${hour}`}
                          title={tip}
                          aria-label={tip}
                          className={`aspect-square min-h-[0.55rem] rounded-[2px] ${
                            cell.pnl === 0 ? 'bg-ink-800/40' : ''
                          }`}
                          style={
                            cell.pnl === 0 ? undefined : { background: heatColor(cell.pnl, heatMax) }
                          }
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[10px] text-ink-500">
                {t('analyticsScreen.heatmapDowHint')}
              </p>
            </div>
          )}
        </div>
      </section>

      <section className="rounded-xl border border-ink-800 bg-ink-900/60 p-3">
        <h3 className="mb-2 text-sm font-semibold text-ink-100">
          {t('analyticsScreen.heatmapCalTitle')}
        </h3>
        {calendar.length === 0 ? (
          <p className="py-6 text-center text-xs text-ink-500">{t('analyticsScreen.heatmapEmpty')}</p>
        ) : (
          <div className="flex flex-wrap gap-1">
            {calendar.slice(-120).map((cell) => {
              const tip = t('analyticsScreen.calendarCellTip', {
                date: cell.dateKey,
                pnl: formatMoney(cell.pnl),
                count: cell.count,
              });
              const active = calendarDay === cell.dateKey;
              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  title={tip}
                  aria-label={tip}
                  aria-pressed={active}
                  onClick={() => setCalendarDay(active ? null : cell.dateKey)}
                  className="flex h-8 w-8 flex-col items-center justify-center rounded text-[9px] text-ink-200 ring-accent focus:outline-none focus-visible:ring-2"
                  style={{
                    background: heatColor(cell.pnl, calMax),
                    boxShadow: active ? '0 0 0 1px var(--color-accent)' : undefined,
                  }}
                >
                  {cell.dateKey.slice(8)}
                </button>
              );
            })}
          </div>
        )}
        {calendarDay && calendarDayTrades.length > 0 ? (
          <div className="mt-3 rounded-lg border border-ink-700 bg-ink-950/80 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink-100">
                {t('analyticsScreen.calendarDayTitle', { date: calendarDay })}
              </p>
              <button
                type="button"
                className="rounded p-1 text-ink-400 hover:bg-ink-800"
                aria-label={t('analyticsScreen.calendarDayClose')}
                onClick={() => setCalendarDay(null)}
              >
                <X size={14} />
              </button>
            </div>
            <ul className="max-h-48 space-y-1 overflow-auto text-xs">
              {calendarDayTrades.map((p) => (
                <li
                  key={p.trade.id}
                  className="flex flex-wrap items-baseline justify-between gap-2 border-t border-ink-800/60 py-1 first:border-0"
                >
                  <span className="text-ink-300">
                    {formatCalendarTradeTime(p.trade)} · {p.trade.asset} ·{' '}
                    {p.trade.side === 'long' ? t('analyticsScreen.sideLong') : t('analyticsScreen.sideShort')}{' '}
                    · {formatVenueDisplay(p.trade.venue || p.trade.dex || '—')} ·{' '}
                    {formatTradeWalletLabelForTrade(p.trade, walletCtx, noWalletLabel)}
                  </span>
                  <span
                    className={`tabular-nums ${p.pnl >= 0 ? 'text-success' : 'text-danger'}`}
                  >
                    {formatMoney(calendarTradePnl(p.trade))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <div className="grid gap-3 lg:grid-cols-2">
        <SliceTable
          title={t('analyticsScreen.sliceVenue')}
          rows={byVenue}
          empty={t('analyticsScreen.sliceEmpty')}
          keyLabel={t('analyticsScreen.colVenue')}
        />
        <SliceTable
          title={t('analyticsScreen.sliceSideHint')}
          rows={bySide}
          empty={t('analyticsScreen.sliceEmpty')}
          keyLabel={t('analyticsScreen.colSide')}
        />
        <SliceTable
          title={t('analyticsScreen.sliceAsset')}
          rows={byAsset}
          empty={t('analyticsScreen.sliceEmpty')}
          keyLabel={t('analyticsScreen.colAsset')}
        />
        <SliceTable
          title={t('analyticsScreen.sliceMonth')}
          rows={byMonth}
          empty={t('analyticsScreen.sliceEmpty')}
          keyLabel={t('analyticsScreen.colMonth')}
        />
        <div className="lg:col-span-2">
          <SliceTable
            title={t('analyticsScreen.sliceSetup')}
            rows={bySetup}
            empty={t('analyticsScreen.sliceEmpty')}
            keyLabel={t('analyticsScreen.colSetup')}
          />
        </div>
        <SliceTable
          title={t('analyticsScreen.sliceTags')}
          rows={byTags}
          empty={t('analyticsScreen.sliceEmpty')}
          keyLabel={t('analyticsScreen.colTag')}
        />
        <SliceTable
          title={t('analyticsScreen.sliceMistakes')}
          rows={byMistakes}
          empty={t('analyticsScreen.sliceEmpty')}
          keyLabel={t('analyticsScreen.colMistake')}
        />
        <SliceTable
          title={t('analyticsScreen.sliceEmotion')}
          rows={byEmotionLabeled}
          empty={t('analyticsScreen.sliceEmpty')}
          keyLabel={t('analyticsScreen.colEmotion')}
        />
        <SliceTable
          title={t('analyticsScreen.sliceChecklist')}
          rows={byChecklist}
          empty={t('analyticsScreen.sliceEmpty')}
          keyLabel={t('analyticsScreen.colChecklist')}
        />
      </div>
    </div>
  );
});