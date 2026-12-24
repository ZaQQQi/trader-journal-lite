import { isTradeClosed, isTradeOpen, type Trade, type TradePnlOptions } from '@/types';
import { tradeFees, tradeFunding, tradeGrossPnl } from '@/tradeFeeFunding';

export type JournalPeriodPreset = '24h' | '7d' | '30d' | '1y' | 'all' | 'custom';

export type JournalPeriodRange = {
  /** Inclusive start, ms UTC. null = unbounded (all-time). */
  fromMs: number | null;
  /** Inclusive end, ms UTC. null = now / unbounded. */
  toMs: number | null;
};

export type JournalPeriodSelection = {
  preset: JournalPeriodPreset;
  /** YYYY-MM-DD for custom From (local calendar day). */
  customFrom?: string;
  /** YYYY-MM-DD for custom To (local calendar day). */
  customTo?: string;
};

const STORAGE_KEY = 'tj-journal-period-filter';

const DAY_MS = 24 * 60 * 60 * 1000;

export function tradeEntryMs(trade: Trade): number {
  if (trade.entryAt) {
    const t = Date.parse(trade.entryAt);
    if (Number.isFinite(t)) return t;
  }
  const d = Date.parse(`${trade.entryDate}T00:00:00.000Z`);
  return Number.isFinite(d) ? d : 0;
}

export function tradeExitMs(trade: Trade, nowMs = Date.now()): number {
  if (isTradeClosed(trade)) {
    if (trade.exitAt) {
      const t = Date.parse(trade.exitAt);
      if (Number.isFinite(t)) return t;
    }
    if (trade.exitDate) {
      const t = Date.parse(`${trade.exitDate}T23:59:59.999Z`);
      if (Number.isFinite(t)) return t;
    }
  }
  return nowMs;
}

function parseDayStartLocal(ymd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
  return d.getTime();
}

function parseDayEndLocal(ymd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59, 999);
  return d.getTime();
}

export function resolveJournalPeriodRange(
  selection: JournalPeriodSelection,
  nowMs = Date.now(),
): JournalPeriodRange {
  const preset = selection.preset;
  if (preset === 'all') return { fromMs: null, toMs: null };
  if (preset === '24h') return { fromMs: nowMs - DAY_MS, toMs: nowMs };
  if (preset === '7d') return { fromMs: nowMs - 7 * DAY_MS, toMs: nowMs };
  if (preset === '30d') return { fromMs: nowMs - 30 * DAY_MS, toMs: nowMs };
  if (preset === '1y') return { fromMs: nowMs - 365 * DAY_MS, toMs: nowMs };
  const fromMs = selection.customFrom ? parseDayStartLocal(selection.customFrom) : null;
  const toMs = selection.customTo ? parseDayEndLocal(selection.customTo) : nowMs;
  return { fromMs, toMs };
}

export function isAllTimePeriod(range: JournalPeriodRange): boolean {
  return range.fromMs == null && range.toMs == null;
}

function inRange(ms: number, range: JournalPeriodRange): boolean {
  if (range.fromMs != null && ms < range.fromMs) return false;
  if (range.toMs != null && ms > range.toMs) return false;
  return true;
}

/**
 * Closed → by exit time; open → by entry time.
 */
export function tradeMatchesPeriod(
  trade: Trade,
  range: JournalPeriodRange,
  nowMs = Date.now(),
): boolean {
  if (isAllTimePeriod(range)) return true;
  if (isTradeClosed(trade)) return inRange(tradeExitMs(trade, nowMs), range);
  if (isTradeOpen(trade)) return inRange(tradeEntryMs(trade), range);
  return false;
}

export function filterTradesByPeriod(
  trades: Trade[],
  range: JournalPeriodRange,
  nowMs = Date.now(),
): Trade[] {
  if (isAllTimePeriod(range)) return trades;
  return trades.filter((t) => tradeMatchesPeriod(t, range, nowMs));
}

function overlapMs(a0: number, a1: number, b0: number, b1: number): number {
  const from = Math.max(a0, b0);
  const to = Math.min(a1, b1);
  return Math.max(0, to - from);
}

/**
 * Fees accrued inside the period:
 * - open fee if entry in range
 * - close fee if exit in range
 * - fallback: prorate total fees by lifetime overlap when open/close split missing
 */
export function tradeFeesInPeriod(
  trade: Trade,
  range: JournalPeriodRange,
  nowMs = Date.now(),
): number {
  const total = tradeFees(trade);
  if (isAllTimePeriod(range)) return total;

  const openPart =
    trade.feesOpen != null && Number.isFinite(trade.feesOpen)
      ? Math.abs(trade.feesOpen)
      : null;
  const closePart =
    trade.feesClose != null && Number.isFinite(trade.feesClose)
      ? Math.abs(trade.feesClose)
      : null;

  if (openPart != null || closePart != null) {
    let sum = 0;
    if (openPart != null && inRange(tradeEntryMs(trade), range)) sum += openPart;
    if (closePart != null && isTradeClosed(trade) && inRange(tradeExitMs(trade, nowMs), range)) {
      sum += closePart;
    }
    // If only one side known, don't invent the other beyond total.
    if (openPart == null && closePart != null && inRange(tradeEntryMs(trade), range)) {
      sum += Math.max(0, total - closePart);
    }
    if (closePart == null && openPart != null && isTradeClosed(trade) && inRange(tradeExitMs(trade, nowMs), range)) {
      sum += Math.max(0, total - openPart);
    }
    return sum;
  }

  const life0 = tradeEntryMs(trade);
  const life1 = tradeExitMs(trade, nowMs);
  const life = Math.max(1, life1 - life0);
  const from = range.fromMs ?? Number.NEGATIVE_INFINITY;
  const to = range.toMs ?? nowMs;
  return total * (overlapMs(life0, life1, from, to) / life);
}

/**
 * Funding accrued inside the period (prorate stored total by lifetime overlap).
 * Spot → 0.
 */
export function tradeFundingInPeriod(
  trade: Trade,
  range: JournalPeriodRange,
  nowMs = Date.now(),
): number {
  const total = tradeFunding(trade);
  if (total === 0 || isAllTimePeriod(range)) return total;
  const life0 = tradeEntryMs(trade);
  const life1 = tradeExitMs(trade, nowMs);
  const life = Math.max(1, life1 - life0);
  const from = range.fromMs ?? Number.NEGATIVE_INFINITY;
  const to = range.toMs ?? nowMs;
  return total * (overlapMs(life0, life1, from, to) / life);
}

export function readJournalPeriodSelection(): JournalPeriodSelection {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { preset: 'all' };
    const parsed = JSON.parse(raw) as JournalPeriodSelection;
    if (
      parsed &&
      (parsed.preset === '24h' ||
        parsed.preset === '7d' ||
        parsed.preset === '30d' ||
        parsed.preset === '1y' ||
        parsed.preset === 'all' ||
        parsed.preset === 'custom')
    ) {
      return {
        preset: parsed.preset,
        customFrom: typeof parsed.customFrom === 'string' ? parsed.customFrom : undefined,
        customTo: typeof parsed.customTo === 'string' ? parsed.customTo : undefined,
      };
    }
  } catch {
    /* ignore */
  }
  return { preset: 'all' };
}

export function writeJournalPeriodSelection(selection: JournalPeriodSelection): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(selection));
  } catch {
    /* ignore */
  }
}

/** Gross − period fees + period funding. */
export function tradeNetPnlInPeriod(
  trade: Trade,
  range: JournalPeriodRange,
  prices?: Map<string, number>,
  options?: TradePnlOptions,
  nowMs = Date.now(),
): number {
  return (
    tradeGrossPnl(trade, prices, options) -
    tradeFeesInPeriod(trade, range, nowMs) +
    tradeFundingInPeriod(trade, range, nowMs)
  );
}
