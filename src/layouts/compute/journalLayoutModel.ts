import { rMultipleForTrade } from '@/analytics/risk';
import { estimateLiquidationFromLeverage } from '@/calculatorsDomain';
import {
  dateKeyInTimeZone,
  monthKeyInTimeZone,
  resolveDailyLossLimitUsd,
  tradeCloseDateKey,
  tradeEntryDateKey,
} from '@/goalsLimits';
import { GOALS_LIMITS_TZ, type GoalsLimitsConfig } from '@/goalsLimitsTypes';
import { buildPositionRows, type PositionRow } from '@/JournalOpenPositions';
import type { JournalLiveData } from '@/useJournalLivePositions';
import type { MyWalletEntry } from '@/myWalletTypes';
import type { JournalGroupBy } from '@/preferencesStorageTypes';
import {
  formatMoney,
  getTradePnl,
  isTradeClosed,
  isTradeOpen,
  type Trade,
  type TradeSide,
} from '@/types';
import type { RiskLevel } from '@/layouts/types';

export type LayoutOpenPosition = PositionRow & {
  trade?: Trade;
  liqDistancePct: number | null;
  liqEstimated: boolean;
  riskLevel: RiskLevel;
  upnlPct: number;
};

export type DayFeedItem = {
  trade: Trade;
  pnl: number;
  pnlPct: number;
  rMultiple: number | null;
  dateKey: string;
};

export type DayFeedGroup = {
  dateKey: string;
  pnl: number;
  wins: number;
  losses: number;
  items: DayFeedItem[];
};

export type TradeGroupSummary = {
  id: string;
  title: string;
  trades: Trade[];
  count: number;
  winrate: number;
  pnl: number;
};

export type PultPeriodStats = {
  todayPnl: number;
  weekPnl: number;
  monthPnl: number;
  todayPctOfDeposit: number | null;
  weekPctOfDeposit: number | null;
  monthPctOfDeposit: number | null;
};

export type LossLimitCard = {
  usedUsd: number;
  limitUsd: number | null;
  remainingUsd: number | null;
  usedPct: number | null;
};

export type RiskPanelModel = {
  totalAtRisk: number;
  atRiskPctOfDeposit: number | null;
  weightedLeverage: number | null;
  fundingSum: number;
  distances: Array<{
    id: string;
    label: string;
    pct: number | null;
    level: RiskLevel;
    estimated: boolean;
  }>;
};

export type PeriodSummary = {
  total: number;
  wins: number;
  losses: number;
  winrate: number;
  netPnl: number;
  avgR: number | null;
  profitFactor: number | null;
};

export type JournalLayoutModel = {
  openPositions: LayoutOpenPosition[];
  closedTrades: Trade[];
  pult: PultPeriodStats;
  upnl: number;
  winrate: number;
  winCount: number;
  lossCount: number;
  lossLimit: LossLimitCard;
  riskPanel: RiskPanelModel;
  dayFeed: DayFeedGroup[];
  period: PeriodSummary;
};

const CRITICAL_LIQ_PCT = 10;
const HIGH_LIQ_PCT = 15;
const MEDIUM_LIQ_PCT = 25;

/** Distance to liquidation as % of mark. Long: (mark − liq) / mark; short: (liq − mark) / mark. */
/** Isolated liq ≈ entry × (1 ± 1/leverage). Returns null if leverage is missing or ≤ 1. */
export function estimateIsolatedLiquidationPrice(
  side: TradeSide,
  entry: number | undefined,
  leverage: number | undefined,
): number | null {
  if (entry == null || leverage == null || !(entry > 0) || !(leverage > 1)) return null;
  return estimateLiquidationFromLeverage({ side, entry, leverage });
}

export function resolvePositionLiquidation(row: {
  side: TradeSide;
  entryPrice: number;
  liquidationPrice?: number;
  leverage?: number;
}): { price: number | undefined; estimated: boolean } {
  if (row.liquidationPrice != null && row.liquidationPrice > 0 && Number.isFinite(row.liquidationPrice)) {
    return { price: row.liquidationPrice, estimated: false };
  }
  const estimated = estimateIsolatedLiquidationPrice(row.side, row.entryPrice, row.leverage);
  if (estimated != null) return { price: estimated, estimated: true };
  return { price: undefined, estimated: false };
}

/** Next Hyperliquid-style 8h funding slot: 00:00, 08:00 or 16:00 UTC. */
export function nextFundingSettlementUtc(now: Date): Date {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  const nowMs = now.getTime();
  for (const hour of [0, 8, 16]) {
    const slot = Date.UTC(y, m, d, hour, 0, 0, 0);
    if (slot > nowMs) return new Date(slot);
  }
  return new Date(Date.UTC(y, m, d + 1, 0, 0, 0, 0));
}

export function formatHmsCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hh = Math.floor(total / 3600);
  const mm = Math.floor((total % 3600) / 60);
  const ss = total % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export function resolveCapitalUsd(
  depositUsd: number | null | undefined,
  liveEquityUsd: number | null | undefined,
): number | null {
  if (liveEquityUsd != null && liveEquityUsd > 0 && Number.isFinite(liveEquityUsd)) return liveEquityUsd;
  if (depositUsd != null && depositUsd > 0 && Number.isFinite(depositUsd)) return depositUsd;
  return null;
}

export function distanceToLiquidationPct(
  side: TradeSide,
  mark: number | undefined,
  liq: number | undefined,
): number | null {
  if (mark == null || liq == null || !(mark > 0) || !(liq > 0) || !Number.isFinite(mark) || !Number.isFinite(liq)) {
    return null;
  }
  const raw = side === 'long' ? ((mark - liq) / mark) * 100 : ((liq - mark) / mark) * 100;
  if (!Number.isFinite(raw)) return null;
  return Math.max(0, raw);
}

/** Display remaining distance; values above 100% become «>100%». */
export function formatLiqDistancePct(pct: number | null, estimated = false): string {
  if (pct == null || !Number.isFinite(pct)) return '—';
  const prefix = estimated ? '≈ ' : '';
  if (pct > 100) return `${prefix}>100%`;
  return `${prefix}${pct.toFixed(2)}%`;
}

export function riskLevelFromLiqPct(pct: number | null): RiskLevel {
  if (pct == null || !Number.isFinite(pct)) return 'unknown';
  if (pct < CRITICAL_LIQ_PCT) return 'critical';
  if (pct < HIGH_LIQ_PCT) return 'high';
  if (pct < MEDIUM_LIQ_PCT) return 'medium';
  return 'low';
}

/** Remaining-distance bar: closer to liq → more fill. Critical (<10%) uses danger styling. */
export function riskBarFillPct(liqDistancePct: number | null, cap = 40): number {
  if (liqDistancePct == null || !Number.isFinite(liqDistancePct)) return 0;
  const remaining = Math.max(0, liqDistancePct);
  return Math.max(0, Math.min(100, (remaining / cap) * 100));
}

export function upnlPercent(upnl: number, margin: number | undefined, notional: number | undefined): number {
  const base = margin != null && margin > 0 ? margin : notional != null && notional > 0 ? notional : 0;
  if (!(base > 0) || !Number.isFinite(upnl)) return 0;
  return (upnl / base) * 100;
}

export function isoWeekStartDateKey(now: Date, timeZone: string = GOALS_LIMITS_TZ): string {
  const today = dateKeyInTimeZone(now, timeZone);
  const [y, m, d] = today.split('-').map(Number);
  const utc = Date.UTC(y, (m ?? 1) - 1, d ?? 1, 12);
  const dow = new Date(utc).getUTCDay();
  const offset = dow === 0 ? 6 : dow - 1;
  return new Date(utc - offset * 86_400_000).toISOString().slice(0, 10);
}

function depositPct(value: number, deposit: number | null | undefined): number | null {
  if (deposit == null || !(deposit > 0) || !Number.isFinite(value)) return null;
  return (value / deposit) * 100;
}

function closedPnlInRange(
  trades: Trade[],
  timeZone: string,
  predicate: (closeKey: string) => boolean,
): number {
  let sum = 0;
  for (const trade of trades) {
    if (!isTradeClosed(trade)) continue;
    const closeKey = tradeCloseDateKey(trade, timeZone);
    if (!closeKey || !predicate(closeKey)) continue;
    sum += getTradePnl(trade).pnl;
  }
  return sum;
}

export function rewardRiskRatio(trade: Trade): number | null {
  const stop = trade.stopLoss;
  const take = trade.takeProfit;
  const entry = trade.entryPrice;
  if (stop == null || take == null || !(entry > 0)) return null;
  const risk = Math.abs(entry - stop);
  const reward = Math.abs(take - entry);
  if (!(risk > 0) || !Number.isFinite(reward)) return null;
  return reward / risk;
}

export function groupTrades(
  trades: Trade[],
  groupBy: JournalGroupBy,
  prices?: Map<string, number>,
): TradeGroupSummary[] {
  if (groupBy === 'none') {
    return [summarizeGroup('all', '', trades, prices)];
  }
  const buckets = new Map<string, Trade[]>();
  for (const trade of trades) {
    const key =
      groupBy === 'wallet'
        ? (trade.walletAddress || trade.venue || trade.dex || '—').trim() || '—'
        : groupBy === 'venue'
          ? (trade.venue || trade.dex || '—').trim() || '—'
          : (trade.asset || '—').trim() || '—';
    const list = buckets.get(key);
    if (list) list.push(trade);
    else buckets.set(key, [trade]);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, list]) => summarizeGroup(id, id, list, prices));
}

function summarizeGroup(
  id: string,
  title: string,
  trades: Trade[],
  prices?: Map<string, number>,
): TradeGroupSummary {
  let wins = 0;
  let closed = 0;
  let pnl = 0;
  for (const trade of trades) {
    const { pnl: p, closed: isClosed } = getTradePnl(trade, prices);
    pnl += p;
    if (isClosed || isTradeClosed(trade)) {
      closed += 1;
      if (p > 0) wins += 1;
    }
  }
  return {
    id,
    title,
    trades,
    count: trades.length,
    winrate: closed > 0 ? (wins / closed) * 100 : 0,
    pnl,
  };
}

export function buildDayFeed(trades: Trade[], timeZone: string = GOALS_LIMITS_TZ): DayFeedGroup[] {
  const byDay = new Map<string, DayFeedItem[]>();
  for (const trade of trades) {
    const dateKey = isTradeClosed(trade)
      ? tradeCloseDateKey(trade, timeZone) ?? tradeEntryDateKey(trade)
      : tradeEntryDateKey(trade);
    if (!dateKey) continue;
    const { pnl, pnlPct } = getTradePnl(trade);
    const item: DayFeedItem = {
      trade,
      pnl,
      pnlPct,
      rMultiple: rMultipleForTrade(trade, pnl).r,
      dateKey,
    };
    const list = byDay.get(dateKey);
    if (list) list.push(item);
    else byDay.set(dateKey, [item]);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([dateKey, items]) => {
      items.sort((a, b) => (b.trade.exitDate || b.trade.entryDate).localeCompare(a.trade.exitDate || a.trade.entryDate));
      let pnl = 0;
      let wins = 0;
      let losses = 0;
      for (const item of items) {
        pnl += item.pnl;
        if (item.pnl > 0) wins += 1;
        else if (item.pnl < 0) losses += 1;
      }
      return { dateKey, pnl, wins, losses, items };
    });
}

export function computePeriodSummary(trades: Trade[]): PeriodSummary {
  const closed = trades.filter(isTradeClosed);
  let wins = 0;
  let losses = 0;
  let netPnl = 0;
  let rSum = 0;
  let rCount = 0;
  let grossWin = 0;
  let grossLoss = 0;
  for (const trade of closed) {
    const { pnl } = getTradePnl(trade);
    netPnl += pnl;
    if (pnl > 0) {
      wins += 1;
      grossWin += pnl;
    } else if (pnl < 0) {
      losses += 1;
      grossLoss += Math.abs(pnl);
    }
    const r = rMultipleForTrade(trade, pnl).r;
    if (r != null) {
      rSum += r;
      rCount += 1;
    }
  }
  return {
    total: closed.length,
    wins,
    losses,
    winrate: closed.length > 0 ? (wins / closed.length) * 100 : 0,
    netPnl,
    avgR: rCount > 0 ? rSum / rCount : null,
    profitFactor: grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : null,
  };
}

export function weightedLeverage(positions: Array<{ margin?: number; leverage?: number; positionValue?: number }>): number | null {
  let marginSum = 0;
  let notionalSum = 0;
  for (const p of positions) {
    const margin = p.margin;
    const lev = p.leverage;
    const notional =
      p.positionValue != null && p.positionValue > 0
        ? p.positionValue
        : margin != null && lev != null && margin > 0 && lev > 0
          ? margin * lev
          : 0;
    if (margin != null && margin > 0) marginSum += margin;
    if (notional > 0) notionalSum += notional;
  }
  if (marginSum > 0 && notionalSum > 0) return notionalSum / marginSum;
  return null;
}

function mapOpenPositions(
  rows: PositionRow[],
  trades: Trade[],
): LayoutOpenPosition[] {
  const byJournalId = new Map(trades.filter(isTradeOpen).map((t) => [`journal-${t.id}`, t]));
  return rows.map((row) => {
    const liq = resolvePositionLiquidation(row);
    const liqDistancePct = distanceToLiquidationPct(
      row.side,
      row.currentPrice ?? row.entryPrice,
      liq.price,
    );
    return {
      ...row,
      trade: byJournalId.get(row.id),
      liqDistancePct,
      liqEstimated: liq.estimated,
      riskLevel: riskLevelFromLiqPct(liqDistancePct),
      upnlPct: upnlPercent(row.unrealizedPnl, row.margin, row.positionValue),
    };
  });
}

export function buildJournalLayoutModel(input: {
  trades: Trade[];
  prices: Map<string, number>;
  live: Pick<JournalLiveData, 'hlPositions' | 'asterPositions' | 'hlBalances' | 'asterBalances'>;
  myWallets: MyWalletEntry[];
  goalsLimits: GoalsLimitsConfig;
  journalVenueLabel?: string;
  now?: Date;
  timeZone?: string;
}): JournalLayoutModel {
  const now = input.now ?? new Date();
  const timeZone = input.timeZone ?? GOALS_LIMITS_TZ;
  const today = dateKeyInTimeZone(now, timeZone);
  const monthKey = monthKeyInTimeZone(now, timeZone);
  const weekStart = isoWeekStartDateKey(now, timeZone);
  const liveEquity = [
    ...(input.live.hlBalances ?? []),
    ...(input.live.asterBalances ?? []),
  ].reduce((sum, row) => {
    if (row.unavailable) return sum;
    return sum + (row.summary.totalEquity || 0);
  }, 0);
  const capital = resolveCapitalUsd(input.goalsLimits.depositUsd, liveEquity);
  const deposit = capital;
  const todayPnl = closedPnlInRange(input.trades, timeZone, (k) => k === today);
  const weekPnl = closedPnlInRange(input.trades, timeZone, (k) => k >= weekStart && k <= today);
  const monthPnl = closedPnlInRange(input.trades, timeZone, (k) => k.startsWith(monthKey));

  const rows = buildPositionRows(
    input.trades,
    input.prices,
    input.live.hlPositions,
    input.live.asterPositions,
    input.journalVenueLabel ?? 'journal',
    input.myWallets,
  );
  const openPositions = mapOpenPositions(rows, input.trades);
  const upnl = openPositions.reduce((s, p) => s + p.unrealizedPnl, 0);
  const closedTrades = input.trades.filter(isTradeClosed);
  const period = computePeriodSummary(input.trades);
  const limitUsd = resolveDailyLossLimitUsd(input.goalsLimits);
  const usedUsd = todayPnl < 0 ? Math.abs(todayPnl) : 0;
  const remainingUsd = limitUsd != null ? Math.max(0, limitUsd - usedUsd) : null;

  const totalAtRisk = openPositions.reduce((s, p) => s + (p.margin ?? 0), 0);
  const fundingSum = openPositions.reduce((s, p) => s + (p.funding ?? 0), 0);

  return {
    openPositions,
    closedTrades,
    pult: {
      todayPnl,
      weekPnl,
      monthPnl,
      todayPctOfDeposit: depositPct(todayPnl, deposit),
      weekPctOfDeposit: depositPct(weekPnl, deposit),
      monthPctOfDeposit: depositPct(monthPnl, deposit),
    },
    upnl,
    winrate: period.winrate,
    winCount: period.wins,
    lossCount: period.losses,
    lossLimit: {
      usedUsd,
      limitUsd,
      remainingUsd,
      usedPct: limitUsd != null && limitUsd > 0 ? Math.min(100, (usedUsd / limitUsd) * 100) : null,
    },
    riskPanel: {
      totalAtRisk,
      atRiskPctOfDeposit: depositPct(totalAtRisk, deposit),
      weightedLeverage: weightedLeverage(openPositions),
      fundingSum,
      distances: openPositions
        .map((p) => ({
          id: p.id,
          label: p.asset,
          pct: p.liqDistancePct,
          level: p.riskLevel,
          estimated: p.liqEstimated,
        }))
        .sort((a, b) => (a.pct ?? 999) - (b.pct ?? 999)),
    },
    dayFeed: buildDayFeed(input.trades, timeZone),
    period,
  };
}

export function formatSignedMoney(n: number): string {
  if (n > 0) return `+${formatMoney(n)}`;
  if (n < 0) return formatMoney(n);
  return formatMoney(0);
}

/** Cumulative closed PnL series for KPI sparklines (starts at 0). */
export function closedEquitySeries(trades: Trade[]): number[] {
  const closed = trades
    .filter(isTradeClosed)
    .slice()
    .sort(
      (a, b) =>
        (a.exitDate || a.entryDate).localeCompare(b.exitDate || b.entryDate) ||
        a.id.localeCompare(b.id),
    );
  const out: number[] = [0];
  let acc = 0;
  for (const trade of closed) {
    acc += getTradePnl(trade).pnl;
    out.push(acc);
  }
  return out;
}

/** Synthetic price path for a trade card/row when no screenshot is attached. */
export function miniChartValues(trade: Trade): number[] {
  const e = trade.entryPrice;
  if (!(e > 0) || !Number.isFinite(e)) return [];
  const dir = trade.side === 'long' ? 1 : -1;
  const sl = trade.stopLoss;
  const tp = trade.takeProfit;
  const x = trade.exitPrice;
  const pull = sl != null && Number.isFinite(sl) ? e + (sl - e) * 0.35 : e - dir * e * 0.006;
  const push = tp != null && Number.isFinite(tp) ? e + (tp - e) * 0.55 : e + dir * e * 0.012;
  const end = x != null && Number.isFinite(x) && x > 0 ? x : push;
  return [e, e + dir * e * 0.003, pull, e * (1 + dir * 0.001), push, end].filter((n) =>
    Number.isFinite(n),
  );
}

export function paginateGroups(
  groups: TradeGroupSummary[],
  page: number,
  pageSize: number,
): { groups: TradeGroupSummary[]; total: number; pageCount: number; page: number } {
  const size = pageSize > 0 ? pageSize : 25;
  const flat: Array<{ groupId: string; trade: Trade }> = [];
  for (const group of groups) {
    for (const trade of group.trades) flat.push({ groupId: group.id, trade });
  }
  const total = flat.length;
  const pageCount = Math.max(1, Math.ceil(total / size) || 1);
  const safePage = Math.min(Math.max(1, page), pageCount);
  const slice = flat.slice((safePage - 1) * size, safePage * size);
  const rowsByGroup = new Map<string, Trade[]>();
  for (const row of slice) {
    const list = rowsByGroup.get(row.groupId);
    if (list) list.push(row.trade);
    else rowsByGroup.set(row.groupId, [row.trade]);
  }
  const paged = groups
    .filter((g) => rowsByGroup.has(g.id))
    .map((g) => ({ ...g, trades: rowsByGroup.get(g.id)! }));
  return { groups: paged, total, pageCount, page: safePage };
}

export function relativeDayKind(
  dateKey: string,
  todayKey: string,
): 'today' | 'yesterday' | 'other' {
  if (dateKey === todayKey) return 'today';
  const [y, m, d] = todayKey.split('-').map(Number);
  const yest = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) - 1)).toISOString().slice(0, 10);
  if (dateKey === yest) return 'yesterday';
  return 'other';
}

export function shortDealId(id: string): string {
  const compact = id.replace(/[^a-zA-Z0-9]/g, '');
  const slice = (compact || id).slice(0, 6).toUpperCase();
  return slice || id.slice(0, 6);
}

export function rBarWidthPct(r: number | null): number {
  if (r == null || !Number.isFinite(r)) return 0;
  return Math.max(4, Math.min(100, (Math.abs(r) / 3) * 100));
}

/** 0..1 for a 0–cap leverage gauge (default cap 20x). */
export function leverageGaugeRatio(lev: number | null, cap = 20): number {
  if (lev == null || !Number.isFinite(lev) || lev <= 0) return 0;
  return Math.min(1, lev / cap);
}
