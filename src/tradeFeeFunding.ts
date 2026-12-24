import {
  displayHlFundingForTrade,
  type HlUserFundingEvent,
} from '@/hyperliquidApi';
import { cleanHlAsset } from '@/inferAssetMarket';
import {
  getTradePnl,
  isSpotTrade,
  isTradeClosed,
  type Trade,
  type TradePnlOptions,
} from '@/types';

/**
 * Canonical journal asset key for HL fill/funding coins and trade.asset.
 * `xyz:CL` / `CL (xyz)` / `CL` → `WTIOIL`; strips xyz: and (xyz) suffix.
 */
export function normalizeHlAssetKey(coinOrAsset: string): string {
  return cleanHlAsset(coinOrAsset);
}

/** Absolute fee cost for a trade (open+close). Prefers `fees`, falls back to legacy `fee`. */
export function tradeFees(trade: Pick<Trade, 'fees' | 'fee'>): number {
  const v = trade.fees ?? trade.fee ?? 0;
  return Number.isFinite(v) ? Math.abs(v) : 0;
}

/**
 * Signed funding for the trade (+ received, − paid).
 * Spot has no funding. Prefers stored `funding`, else open HL display from `fundingSinceOpen`.
 */
export function tradeFunding(
  trade: Pick<Trade, 'funding' | 'fundingSinceOpen' | 'side' | 'market' | 'hlDex' | 'instrumentType'>,
): number {
  if (isSpotTrade(trade as Trade)) return 0;
  if (trade.funding != null && Number.isFinite(trade.funding)) return trade.funding;
  const fromOpen = displayHlFundingForTrade(trade);
  return fromOpen != null && Number.isFinite(fromOpen) ? fromOpen : 0;
}

export function tradeGrossPnl(
  trade: Trade,
  prices?: Map<string, number>,
  options?: TradePnlOptions,
): number {
  return getTradePnl(trade, prices, options).pnl;
}

/** Net = Gross − fees + funding (Spot funding = 0). */
export function tradeNetPnl(
  trade: Trade,
  prices?: Map<string, number>,
  options?: TradePnlOptions,
): number {
  return tradeGrossPnl(trade, prices, options) - tradeFees(trade) + tradeFunding(trade);
}

export function ensureTradeFeesField(trade: Trade): Trade {
  const fees = tradeFees(trade);
  if (trade.fees === fees && (trade.fee == null || trade.fee === fees)) return trade;
  return { ...trade, fees, fee: trade.fee ?? fees };
}

function tradeStartMs(trade: Trade): number {
  if (trade.entryAt) {
    const t = Date.parse(trade.entryAt);
    if (Number.isFinite(t)) return t;
  }
  const d = Date.parse(`${trade.entryDate}T00:00:00.000Z`);
  return Number.isFinite(d) ? d : 0;
}

function tradeEndMs(trade: Trade, nowMs = Date.now()): number {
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

/**
 * Attribute funding events to perp trades by coin + lifetime window + side (szi).
 * Sets absolute `funding` (no incremental double-count on re-run). Spot → 0.
 */
export function applyFundingEventsToTrades(
  trades: Trade[],
  events: HlUserFundingEvent[],
  nowMs = Date.now(),
): Trade[] {
  return attributeFundingEventsToTrades(trades, events, nowMs).trades;
}

export type FundingAttributionResult = {
  trades: Trade[];
  /** Funding that could not be matched to a journal position, in Hyperliquid UI sign. */
  unattributedFunding: number;
  unattributedByAsset: Map<string, number>;
};

export function attributeFundingEventsToTrades(
  trades: Trade[],
  events: HlUserFundingEvent[],
  nowMs = Date.now(),
): FundingAttributionResult {
  const sums = new Map<string, number>();
  for (const trade of trades) {
    sums.set(trade.id, 0);
  }

  const perps = trades.filter((t) => !isSpotTrade(t));
  const unattributedByAsset = new Map<string, number>();
  let unattributedFunding = 0;
  for (const ev of events) {
    const payment = Number.parseFloat(ev.delta?.usdc ?? ev.payment ?? '0');
    if (!Number.isFinite(payment) || payment === 0) continue;
    const coin = normalizeHlAssetKey(ev.delta?.coin ?? ev.coin ?? '');
    const time = Number(ev.time);
    if (!coin || !Number.isFinite(time)) {
      unattributedFunding += payment;
      if (coin) {
        unattributedByAsset.set(coin, (unattributedByAsset.get(coin) ?? 0) + payment);
      }
      continue;
    }
    const szi = Number.parseFloat(ev.delta?.szi ?? '0');
    const sideWanted: 'long' | 'short' | null = Number.isFinite(szi) && szi !== 0
      ? szi > 0
        ? 'long'
        : 'short'
      : null;

    let best: Trade | null = null;
    let bestSpan = Number.POSITIVE_INFINITY;
    for (const trade of perps) {
      if (normalizeHlAssetKey(trade.asset) !== coin) continue;
      if (sideWanted && trade.side !== sideWanted) continue;
      const start = tradeStartMs(trade);
      const end = tradeEndMs(trade, nowMs);
      if (time < start || time > end) continue;
      const span = end - start;
      if (span < bestSpan) {
        best = trade;
        bestSpan = span;
      }
    }
    if (!best) {
      unattributedFunding += payment;
      unattributedByAsset.set(coin, (unattributedByAsset.get(coin) ?? 0) + payment);
      continue;
    }
    sums.set(best.id, (sums.get(best.id) ?? 0) + payment);
  }

  const updatedTrades = trades.map((trade) => {
    if (isSpotTrade(trade)) {
      if (trade.funding === 0) return ensureTradeFeesField(trade);
      return ensureTradeFeesField({ ...trade, funding: 0 });
    }
    const funding = sums.get(trade.id) ?? 0;
    // Open without history hits: keep display funding from cumFunding when history sum is 0.
    const nextFunding =
      funding !== 0
        ? funding
        : !isTradeClosed(trade)
          ? (displayHlFundingForTrade(trade) ?? 0)
          : 0;
    if (trade.funding === nextFunding) return ensureTradeFeesField(trade);
    return ensureTradeFeesField({ ...trade, funding: nextFunding });
  });
  return { trades: updatedTrades, unattributedFunding, unattributedByAsset };
}

/**
 * Backfill `fees`/`funding` on existing trades.
 * - fees: copy from legacy `fee` or overwrite from `feesByTradeId` map (absolute).
 * - funding: replace from events (idempotent, no double-add).
 */
export function backfillTradeFeesAndFunding(
  trades: Trade[],
  options?: {
    events?: HlUserFundingEvent[];
    /** Absolute fee totals by trade id (from re-aggregation). */
    feesByTradeId?: Map<string, number>;
    nowMs?: number;
  },
): Trade[] {
  const withFees = trades.map((trade) => {
    const fromMap = options?.feesByTradeId?.get(trade.id);
    if (fromMap != null && Number.isFinite(fromMap)) {
      const fees = Math.abs(fromMap);
      return { ...trade, fees, fee: fees };
    }
    return ensureTradeFeesField(trade);
  });
  if (!options?.events?.length) return withFees;
  return applyFundingEventsToTrades(withFees, options.events, options.nowMs);
}
