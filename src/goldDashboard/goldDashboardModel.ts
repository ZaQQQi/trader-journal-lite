import { buildEquityCurve } from '@/analytics/equityCurve';
import { collectClosedPoints, summarizePerformance } from '@/analytics/performance';
import {
  filterTradesByPeriod,
  tradeEntryMs,
  tradeExitMs,
  tradeFeesInPeriod,
  tradeFundingInPeriod,
  type JournalPeriodRange,
  type JournalPeriodSelection,
} from '@/journalPeriodFilter';
import {
  computeClosedStats,
  computeOpenStats,
  computeSummaryStats,
  filterTradesForSummaryScope,
  type SummaryInstrumentScope,
  type SummaryTradeStats,
} from '@/journalTradeStats';
import {
  defaultWatchlistFromTrades,
  type GoldDashTradesMode,
} from '@/goldDashboard/goldDashboardLayout';
import type { JournalAccountBalanceRow } from '@/journalAccountBalanceModel';
import type { SpotPurchase } from '@/spotTypes';
import { lookupLivePrice } from '@/exchangePrices';
import {
  formatMoney,
  getTradePnl,
  isTradeClosed,
  isTradeOpen,
  type Trade,
  type TradeSide,
} from '@/types';
import { formatVenueDisplay } from '@/exchangePrices';
import { normalizeHlAssetKey, tradeFees, tradeFunding } from '@/tradeFeeFunding';

export type DashPoint = { timeMs: number; value: number; label: string };
export type DashBar = { id: string; label: string; value: number };

export type DashRecentRow = {
  id: string;
  asset: string;
  open: boolean;
  side: TradeSide;
  size: number;
  sizeLabel: string;
  atLabel: string;
  pnl: number;
  pnlLabel: string;
};

export type DashTradesRing = {
  mode: GoldDashTradesMode;
  wins: number;
  losses: number;
  breakeven: number;
  longCount: number;
  longPnl: number;
  shortCount: number;
  shortPnl: number;
  avgDurationMs: number | null;
  biggestWin: DashExtreme;
  biggestLoss: DashExtreme;
  totalPnl: number;
  openCount: number;
  closedCount: number;
};

export type DashWatchRow = {
  id: string;
  asset: string;
  kind: 'open' | 'closed-asset';
  side: TradeSide | null;
  size: number | null;
  price: number | null;
  pnl: number | null;
  pnlPct: number | null;
  changePct: number | null;
};

export type DashOpenRow = {
  id: string;
  asset: string;
  side: TradeSide;
  size: number;
  entry: number;
  mark: number | null;
  upnl: number;
  upnlPct: number;
  leverage: number | null;
};

export type DashSpotRow = {
  asset: string;
  qty: number;
  value: number;
  sharePct: number;
};

export type DashExtreme = { asset: string; pnl: number } | null;

export type GoldDashboardModel = {
  dailyPnl: DashPoint[];
  cumulative: DashPoint[];
  byAsset: DashBar[];
  byVenue: DashBar[];
  fundingByDay: DashPoint[];
  feesByDay: DashPoint[];
  wins: number;
  losses: number;
  breakeven: number;
  winrate: number | null;
  profitFactor: number | null;
  avgR: number | null;
  tradeCount: number;
  summary: SummaryTradeStats;
  periodNet: number;
  periodGross: number;
  periodFees: number;
  periodFunding: number;
  bestDay: DashPoint | null;
  worstDay: DashPoint | null;
  avgDayPnl: number | null;
  avgWin: number | null;
  avgLoss: number | null;
  streak: { kind: 'win' | 'loss' | 'none'; count: number };
  longCount: number;
  longPnl: number;
  shortCount: number;
  shortPnl: number;
  avgDurationMs: number | null;
  biggestWin: DashExtreme;
  biggestLoss: DashExtreme;
  gaugeWinrate: number;
  gaugePf: number;
  gaugeRr: number;
  recent: DashRecentRow[];
  watchlist: DashWatchRow[];
  openPositions: DashOpenRow[];
  account: {
    equity: number;
    spot: number;
    perps: number;
    upnl: number;
    marginUsed: number;
    withdrawable: number;
    wallets: number;
    /** Connected DEX wallets present (HL/Aster). */
    hasConnectedWallets: boolean;
    /** First connected address (for diagnostics). */
    primaryAddress: string | null;
  };
  spotRows: DashSpotRow[];
  calendarDays: Array<{ day: number; pnl: number | null; inMonth: boolean }>;
  calendarMonthLabel: string;
  calendarYear: number;
  calendarMonth: number;
  weekdayLabels: string[];
  periodLabel: string;
  tradesRing: DashTradesRing;
};

const PERIOD_LABELS: Record<JournalPeriodSelection['preset'], string> = {
  '24h': '1D',
  '7d': '7D',
  '30d': '30D',
  '1y': '1Y',
  all: 'All',
  custom: 'Custom',
};

/** Reverse of HL journal mapping (WTIOIL ← CL). */
function hlCoinCandidates(asset: string): string[] {
  const canonical = normalizeHlAssetKey(asset);
  const out = new Set<string>([asset.trim(), canonical]);
  if (canonical === 'WTIOIL') {
    out.add('CL');
    out.add('xyz:CL');
  }
  out.add(`xyz:${canonical}`);
  return [...out].filter(Boolean);
}

function dayKeyLocal(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function dayLabel(ms: number): string {
  return new Date(ms).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' });
}

export function lookupMarkPrice(
  prices: Map<string, number> | undefined,
  asset: string,
  venue = 'Hyperliquid',
): number | null {
  if (!prices || prices.size === 0) return null;
  for (const candidate of hlCoinCandidates(asset)) {
    const viaLive = lookupLivePrice(prices, venue, candidate);
    if (typeof viaLive === 'number' && Number.isFinite(viaLive) && viaLive > 0) return viaLive;
  }
  const want = new Set(hlCoinCandidates(asset).map((c) => normalizeHlAssetKey(c)));
  for (const [k, v] of prices) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) continue;
    const tail = k.includes(':') ? k.slice(k.lastIndexOf(':') + 1) : k;
    if (want.has(normalizeHlAssetKey(tail))) return v;
  }
  return null;
}

function clampScore(n: number): number {
  return Math.max(0, Math.min(100, n));
}

function computeStreak(closedSortedAsc: Array<{ pnl: number }>): {
  kind: 'win' | 'loss' | 'none';
  count: number;
} {
  if (closedSortedAsc.length === 0) return { kind: 'none', count: 0 };
  let i = closedSortedAsc.length - 1;
  while (i >= 0 && closedSortedAsc[i]!.pnl === 0) i -= 1;
  if (i < 0) return { kind: 'none', count: 0 };
  const kind = closedSortedAsc[i]!.pnl > 0 ? 'win' : 'loss';
  let count = 0;
  for (; i >= 0; i -= 1) {
    const pnl = closedSortedAsc[i]!.pnl;
    if (pnl === 0) continue;
    if ((kind === 'win' && pnl > 0) || (kind === 'loss' && pnl < 0)) count += 1;
    else break;
  }
  return { kind, count };
}

function sizeWithUnit(trade: Trade): string {
  const n = trade.size.toLocaleString('ru-RU', { maximumFractionDigits: 4 });
  const unit = (trade.quoteUnit || trade.asset || '').toString();
  return unit ? `${n} ${unit}` : n;
}

function atLabelFor(trade: Trade, nowMs: number): string {
  const ms = isTradeClosed(trade) ? tradeExitMs(trade, nowMs) : tradeEntryMs(trade);
  return new Date(ms).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildTradesRing(
  mode: GoldDashTradesMode,
  periodTrades: Trade[],
  prices: Map<string, number> | undefined,
  periodRange: JournalPeriodRange,
  nowMs: number,
): DashTradesRing {
  const open = periodTrades.filter(isTradeOpen);
  const closed = periodTrades.filter(isTradeClosed);
  const openStats = computeOpenStats(open, prices, undefined, periodRange);
  const closedStats = computeClosedStats(closed, periodRange);

  const source =
    mode === 'open' ? open : mode === 'closed' ? closed : periodTrades;
  let longCount = 0;
  let longPnl = 0;
  let shortCount = 0;
  let shortPnl = 0;
  let durationSum = 0;
  let durationN = 0;
  let biggestWin: DashExtreme = null;
  let biggestLoss: DashExtreme = null;

  for (const trade of source) {
    const { pnl } = getTradePnl(trade, prices);
    if (trade.side === 'long') {
      longCount += 1;
      longPnl += pnl;
    } else {
      shortCount += 1;
      shortPnl += pnl;
    }
    if (biggestWin == null || pnl > biggestWin.pnl) {
      biggestWin = { asset: trade.asset, pnl };
    }
    if (biggestLoss == null || pnl < biggestLoss.pnl) {
      biggestLoss = { asset: trade.asset, pnl };
    }
    const entry = tradeEntryMs(trade);
    const exit = isTradeClosed(trade) ? tradeExitMs(trade, nowMs) : nowMs;
    if (exit > entry) {
      durationSum += exit - entry;
      durationN += 1;
    }
  }

  const wins = mode === 'open' ? openStats.wins : mode === 'closed' ? closedStats.wins : openStats.wins + closedStats.wins;
  const losses =
    mode === 'open' ? openStats.losses : mode === 'closed' ? closedStats.losses : openStats.losses + closedStats.losses;
  const breakeven =
    mode === 'open'
      ? openStats.breakeven
      : mode === 'closed'
        ? closedStats.breakeven
        : openStats.breakeven + closedStats.breakeven;
  const totalPnl =
    mode === 'open'
      ? openStats.totalUnrealizedPnl
      : mode === 'closed'
        ? closedStats.totalPnl
        : closedStats.totalPnl + openStats.totalUnrealizedPnl;

  return {
    mode,
    wins,
    losses,
    breakeven,
    longCount,
    longPnl,
    shortCount,
    shortPnl,
    avgDurationMs: durationN > 0 ? durationSum / durationN : null,
    biggestWin,
    biggestLoss,
    totalPnl,
    openCount: open.length,
    closedCount: closed.length,
  };
}

export function buildGoldDashboardModel(input: {
  trades: Trade[];
  prices?: Map<string, number>;
  scope: SummaryInstrumentScope;
  periodRange: JournalPeriodRange;
  periodSelection: JournalPeriodSelection;
  watchlistOverride?: string[] | null;
  balanceRows?: JournalAccountBalanceRow[];
  spotPurchases?: SpotPurchase[];
  nowMs?: number;
  tradesMode?: GoldDashTradesMode;
  /** Calendar cursor YYYY-MM (local). */
  calendarMonth?: string | null;
}): GoldDashboardModel {
  const nowMs = input.nowMs ?? Date.now();
  const tradesMode = input.tradesMode ?? 'all';
  const scoped = filterTradesForSummaryScope(input.trades, input.scope);
  const periodTrades = filterTradesByPeriod(scoped, input.periodRange, nowMs);
  const openScoped = scoped.filter(isTradeOpen);
  const closedPoints = collectClosedPoints(periodTrades, input.prices);
  const perf = summarizePerformance(periodTrades, input.prices);
  const summary = computeSummaryStats(periodTrades, input.prices, undefined, input.scope, input.periodRange);
  const equityCurve = buildEquityCurve(closedPoints);

  const dailyMap = new Map<string, { timeMs: number; value: number }>();
  for (const point of closedPoints) {
    const key = dayKeyLocal(point.timeMs);
    const prev = dailyMap.get(key);
    if (prev) prev.value += point.pnl;
    else dailyMap.set(key, { timeMs: point.timeMs, value: point.pnl });
  }
  const dailyPnl = [...dailyMap.values()]
    .sort((a, b) => a.timeMs - b.timeMs)
    .map((p) => ({ timeMs: p.timeMs, value: p.value, label: dayLabel(p.timeMs) }));

  const bestDay =
    dailyPnl.length === 0
      ? null
      : dailyPnl.reduce((a, b) => (b.value > a.value ? b : a), dailyPnl[0]!);
  const worstDay =
    dailyPnl.length === 0
      ? null
      : dailyPnl.reduce((a, b) => (b.value < a.value ? b : a), dailyPnl[0]!);
  const avgDayPnl =
    dailyPnl.length > 0 ? dailyPnl.reduce((s, d) => s + d.value, 0) / dailyPnl.length : null;

  const assetMap = new Map<string, number>();
  const venueMap = new Map<string, number>();
  for (const point of closedPoints) {
    const asset = point.trade.asset || '—';
    assetMap.set(asset, (assetMap.get(asset) ?? 0) + point.pnl);
    const venue = formatVenueDisplay(point.trade.venue || point.trade.dex || '—') || '—';
    venueMap.set(venue, (venueMap.get(venue) ?? 0) + point.pnl);
  }
  const byAsset = [...assetMap.entries()]
    .map(([label, value]) => ({ id: label, label, value }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    .slice(0, 8);
  const byVenue = [...venueMap.entries()]
    .map(([label, value]) => ({ id: label, label, value }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    .slice(0, 8);

  const cumulative = equityCurve.map((p) => ({
    timeMs: p.timeMs,
    value: p.equity,
    label: dayLabel(p.timeMs),
  }));

  const feesMap = new Map<string, { timeMs: number; value: number }>();
  const fundMap = new Map<string, { timeMs: number; value: number }>();
  for (const trade of periodTrades) {
    const ms = isTradeClosed(trade) ? tradeExitMs(trade, nowMs) : tradeEntryMs(trade);
    const key = dayKeyLocal(ms);
    const fees = tradeFeesInPeriod(trade, input.periodRange, nowMs) || tradeFees(trade);
    const fund = tradeFundingInPeriod(trade, input.periodRange, nowMs) || tradeFunding(trade);
    const fPrev = feesMap.get(key);
    if (fPrev) fPrev.value += fees;
    else feesMap.set(key, { timeMs: ms, value: fees });
    const uPrev = fundMap.get(key);
    if (uPrev) uPrev.value += fund;
    else fundMap.set(key, { timeMs: ms, value: fund });
  }
  const feesByDay = [...feesMap.values()]
    .sort((a, b) => a.timeMs - b.timeMs)
    .map((p) => ({ timeMs: p.timeMs, value: p.value, label: dayLabel(p.timeMs) }));
  const fundingByDay = [...fundMap.values()]
    .sort((a, b) => a.timeMs - b.timeMs)
    .map((p) => ({ timeMs: p.timeMs, value: p.value, label: dayLabel(p.timeMs) }));

  let longCount = 0;
  let longPnl = 0;
  let shortCount = 0;
  let shortPnl = 0;
  let durationSum = 0;
  let durationN = 0;
  let biggestWin: DashExtreme = null;
  let biggestLoss: DashExtreme = null;
  for (const point of closedPoints) {
    if (point.trade.side === 'long') {
      longCount += 1;
      longPnl += point.pnl;
    } else {
      shortCount += 1;
      shortPnl += point.pnl;
    }
    if (biggestWin == null || point.pnl > biggestWin.pnl) {
      biggestWin = { asset: point.trade.asset, pnl: point.pnl };
    }
    if (biggestLoss == null || point.pnl < biggestLoss.pnl) {
      biggestLoss = { asset: point.trade.asset, pnl: point.pnl };
    }
    const entry = tradeEntryMs(point.trade);
    const exit = tradeExitMs(point.trade, nowMs);
    if (exit > entry) {
      durationSum += exit - entry;
      durationN += 1;
    }
  }

  const streak = computeStreak(closedPoints.map((p) => ({ pnl: p.pnl })));

  const recentSource = [...periodTrades].sort((a, b) => {
    const ta = isTradeClosed(a) ? tradeExitMs(a, nowMs) : tradeEntryMs(a);
    const tb = isTradeClosed(b) ? tradeExitMs(b, nowMs) : tradeEntryMs(b);
    return tb - ta;
  });
  const recent: DashRecentRow[] = recentSource.slice(0, 8).map((trade) => {
    const { pnl } = getTradePnl(trade, input.prices);
    return {
      id: trade.id,
      asset: trade.asset,
      open: isTradeOpen(trade),
      side: trade.side,
      size: trade.size,
      sizeLabel: sizeWithUnit(trade),
      atLabel: atLabelFor(trade, nowMs),
      pnl,
      pnlLabel: formatMoney(pnl),
    };
  });

  const tradesRing = buildTradesRing(
    tradesMode,
    periodTrades,
    input.prices,
    input.periodRange,
    nowMs,
  );

  const openPositions: DashOpenRow[] = openScoped.map((trade) => {
    const mark = lookupMarkPrice(input.prices, trade.asset, trade.venue || trade.dex || 'Hyperliquid');
    const { pnl, pnlPct } = getTradePnl(trade, input.prices);
    return {
      id: trade.id,
      asset: trade.asset,
      side: trade.side,
      size: trade.size,
      entry: trade.entryPrice,
      mark,
      upnl: pnl,
      upnlPct: pnlPct,
      leverage: trade.leverage ?? null,
    };
  });

  const autoWatch = defaultWatchlistFromTrades(
    scoped.map((t) => ({ asset: t.asset, open: isTradeOpen(t) })),
  );
  const watchAssets =
    input.watchlistOverride && input.watchlistOverride.length > 0
      ? input.watchlistOverride
      : autoWatch;

  const openByAsset = new Map<string, Trade>();
  for (const t of openScoped) {
    const key = t.asset.trim().toUpperCase();
    if (!openByAsset.has(key)) openByAsset.set(key, t);
  }

  const watchlist: DashWatchRow[] = watchAssets.map((asset) => {
    const key = asset.toUpperCase();
    const open = openByAsset.get(key);
    if (open) {
      const mark = lookupMarkPrice(
        input.prices,
        open.asset,
        open.venue || open.dex || 'Hyperliquid',
      );
      const { pnl, pnlPct, live } = getTradePnl(open, input.prices);
      const hasMark = mark != null;
      return {
        id: `open:${open.id}`,
        asset: open.asset,
        kind: 'open',
        side: open.side,
        size: open.size,
        price: mark,
        // Without a live mark, calcPnl falls back to 0 — hide fake zeros.
        pnl: hasMark || live ? pnl : null,
        pnlPct: hasMark || live ? pnlPct : null,
        changePct: null,
      };
    }
    const mark = lookupMarkPrice(input.prices, asset);
    return {
      id: `asset:${key}`,
      asset,
      kind: 'closed-asset',
      side: null,
      size: null,
      price: mark,
      pnl: null,
      pnlPct: null,
      changePct: null,
    };
  });

  const balanceRows = input.balanceRows ?? [];
  let accountEquity = 0;
  let spot = 0;
  let perps = 0;
  let upnl = 0;
  let marginUsed = 0;
  let withdrawable = 0;
  const connectedRows = balanceRows.filter((r) => !r.unavailable);
  for (const row of connectedRows) {
    accountEquity += row.summary.totalEquity || 0;
    const rowSpot = row.spotUsd || row.summary.spotUsd || 0;
    spot += rowSpot;
    perps += row.summary.accountValue || 0;
    upnl += row.summary.perpUpnl || 0;
    marginUsed += row.summary.marginUsed || 0;
    withdrawable += row.summary.withdrawable || 0;
  }
  if (perps <= 0 && accountEquity > 0) {
    perps = Math.max(0, accountEquity - spot);
  }

  const spotAgg = new Map<string, { qty: number; value: number }>();
  for (const row of connectedRows) {
    for (const sb of row.spotBalances ?? []) {
      const asset = String(sb.asset || '').toUpperCase();
      if (!asset || (sb.usdValue <= 0 && Math.abs(sb.qty) <= 0)) continue;
      const prev = spotAgg.get(asset) ?? { qty: 0, value: 0 };
      prev.qty += sb.qty;
      prev.value += sb.usdValue;
      spotAgg.set(asset, prev);
    }
  }
  if (spotAgg.size === 0) {
    for (const p of input.spotPurchases ?? []) {
      if (p.side === 'sell' || p.side === 'transfer_out') continue;
      const asset = String(p.asset || '').toUpperCase();
      if (!asset) continue;
      const qty = Number(p.amount) || 0;
      if (qty <= 0) continue;
      const price = lookupMarkPrice(input.prices, asset) ?? (Number(p.purchasePrice) || 0);
      const prev = spotAgg.get(asset) ?? { qty: 0, value: 0 };
      prev.qty += qty;
      prev.value += qty * price;
      spotAgg.set(asset, prev);
    }
  }
  const spotTotal = [...spotAgg.values()].reduce((s, r) => s + r.value, 0);
  const spotRows: DashSpotRow[] = [...spotAgg.entries()]
    .map(([asset, r]) => ({
      asset,
      qty: r.qty,
      value: r.value,
      sharePct: spotTotal > 0 ? (r.value / spotTotal) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);

  let calYear: number;
  let calMonthIdx: number;
  if (input.calendarMonth && /^\d{4}-\d{2}$/.test(input.calendarMonth)) {
    const [ys, ms] = input.calendarMonth.split('-');
    calYear = Number(ys);
    calMonthIdx = Number(ms) - 1;
  } else {
    const anchor = new Date(nowMs);
    calYear = anchor.getFullYear();
    calMonthIdx = anchor.getMonth();
  }
  const first = new Date(calYear, calMonthIdx, 1);
  const startPad = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(calYear, calMonthIdx + 1, 0).getDate();
  const pnlByDayKey = new Map(dailyPnl.map((d) => [dayKeyLocal(d.timeMs), d.value]));
  const calendarDays: GoldDashboardModel['calendarDays'] = [];
  for (let i = 0; i < startPad; i += 1) calendarDays.push({ day: 0, pnl: null, inMonth: false });
  for (let day = 1; day <= daysInMonth; day += 1) {
    const key = `${calYear}-${String(calMonthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    calendarDays.push({
      day,
      pnl: pnlByDayKey.has(key) ? pnlByDayKey.get(key)! : null,
      inMonth: true,
    });
  }
  while (calendarDays.length % 7 !== 0) {
    calendarDays.push({ day: 0, pnl: null, inMonth: false });
  }
  const calAnchor = new Date(calYear, calMonthIdx, 1);

  return {
    dailyPnl,
    cumulative,
    byAsset,
    byVenue,
    fundingByDay,
    feesByDay,
    wins: perf.wins,
    losses: perf.losses,
    breakeven: perf.breakeven,
    winrate: perf.winRate,
    profitFactor: perf.profitFactor,
    avgR: perf.avgR,
    tradeCount: perf.closedCount,
    summary,
    periodNet: summary.totalNetPnl,
    periodGross: summary.totalPnl,
    periodFees: summary.totalFees,
    periodFunding: summary.totalFunding,
    bestDay,
    worstDay,
    avgDayPnl,
    avgWin: perf.avgWin,
    avgLoss: perf.avgLoss,
    streak,
    longCount,
    longPnl,
    shortCount,
    shortPnl,
    avgDurationMs: durationN > 0 ? durationSum / durationN : null,
    biggestWin,
    biggestLoss,
    gaugeWinrate: clampScore(perf.winRate ?? 50),
    gaugePf: clampScore(perf.profitFactor != null ? (perf.profitFactor / 3) * 100 : 50),
    gaugeRr: clampScore(perf.avgR != null ? ((perf.avgR + 2) / 4) * 100 : 50),
    recent,
    watchlist,
    openPositions,
    account: {
      equity: accountEquity,
      spot,
      perps,
      upnl,
      marginUsed,
      withdrawable,
      wallets: connectedRows.length,
      hasConnectedWallets: connectedRows.length > 0,
      primaryAddress: connectedRows[0]?.address ?? null,
    },
    spotRows,
    calendarDays,
    calendarMonthLabel: calAnchor.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }),
    calendarYear: calYear,
    calendarMonth: calMonthIdx,
    weekdayLabels: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
    periodLabel: PERIOD_LABELS[input.periodSelection.preset] ?? 'All',
    tradesRing,
  };
}
