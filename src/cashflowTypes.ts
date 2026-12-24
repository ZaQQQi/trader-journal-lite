export type CashflowVenue = 'hyperliquid' | 'aster';

export type CashflowKind =
  | 'deposit'
  | 'withdraw'
  | 'transfer'
  | 'internal'
  | 'realizedPnl'
  | 'other';

export type CashflowDirection = 'in' | 'out' | 'pnl' | 'move';

export type CashflowRow = {
  id: string;
  time: number;
  venue: CashflowVenue;
  wallet: string;
  walletLabel: string;
  kind: CashflowKind;
  direction: CashflowDirection;
  title: string;
  asset: string;
  /** Absolute amount for deposit/withdraw; signed for realized PnL. */
  amount: number;
  detail?: string;
  txHash?: string;
};

export type CashflowWalletRef = {
  venue: CashflowVenue;
  address: string;
  label: string;
};

export type CashflowKindFilter =
  | 'all'
  | 'deposit'
  | 'withdraw'
  | 'transfer'
  | 'realizedPnl'
  | 'profits'
  | 'losses';

export type CashflowRangeId = '7d' | '30d' | '90d' | '180d' | 'all';

export type CashflowTokenFlow = {
  asset: string;
  inAmount: number;
  outAmount: number;
};

export type CashflowSummary = {
  /** USD-stable deposits only (USDC/USDT/…). */
  deposits: number;
  /** USD-stable withdrawals only. */
  withdrawals: number;
  netCapital: number;
  realizedPnl: number;
  /** netCapital + realizedPnl */
  netTotal: number;
  lossCount: number;
  profitCount: number;
  /** Non-stable token in/out — not mixed into $ cards. */
  otherTokens: CashflowTokenFlow[];
};

const USD_STABLES = new Set(['USDC', 'USDT', 'USD', 'USDE', 'USDH', 'USDC.E', 'USDT0']);

export function isCashflowUsdStable(asset: string): boolean {
  const a = asset.trim().toUpperCase();
  if (!a) return false;
  if (USD_STABLES.has(a)) return true;
  return a.includes('USDC') || a.includes('USDT');
}

export function rangeStartMs(range: CashflowRangeId, now = Date.now()): number | null {
  if (range === 'all') return null;
  const days = range === '7d' ? 7 : range === '30d' ? 30 : range === '90d' ? 90 : 180;
  return now - days * 24 * 60 * 60 * 1000;
}

export function summarizeCashflow(rows: CashflowRow[]): CashflowSummary {
  let deposits = 0;
  let withdrawals = 0;
  let realizedPnl = 0;
  let lossCount = 0;
  let profitCount = 0;
  const other = new Map<string, CashflowTokenFlow>();

  const bumpOther = (asset: string, direction: 'in' | 'out', amount: number) => {
    const key = asset.trim().toUpperCase() || '?';
    const prev = other.get(key) ?? { asset: key, inAmount: 0, outAmount: 0 };
    if (direction === 'in') prev.inAmount += amount;
    else prev.outAmount += amount;
    other.set(key, prev);
  };

  for (const row of rows) {
    if (row.kind === 'realizedPnl') {
      realizedPnl += row.amount;
      if (row.amount < 0) lossCount += 1;
      else if (row.amount > 0) profitCount += 1;
      continue;
    }

    const stable = isCashflowUsdStable(row.asset);
    if (row.direction === 'in' && (row.kind === 'deposit' || row.kind === 'transfer')) {
      if (stable && row.kind === 'deposit') deposits += row.amount;
      else if (!stable) bumpOther(row.asset, 'in', row.amount);
    } else if (row.direction === 'out' && (row.kind === 'withdraw' || row.kind === 'transfer')) {
      if (stable && row.kind === 'withdraw') withdrawals += row.amount;
      else if (!stable) bumpOther(row.asset, 'out', row.amount);
    } else if (!stable && (row.direction === 'in' || row.direction === 'out')) {
      bumpOther(row.asset, row.direction, row.amount);
    }
  }

  const netCapital = deposits - withdrawals;
  return {
    deposits,
    withdrawals,
    netCapital,
    realizedPnl,
    netTotal: netCapital + realizedPnl,
    lossCount,
    profitCount,
    otherTokens: [...other.values()].sort((a, b) => a.asset.localeCompare(b.asset)),
  };
}

/** Live equity − net deposits = total account PnL (closed + open + fees baked into equity). */
export function accountResultPnl(liveEquity: number, netCapital: number): number {
  if (!Number.isFinite(liveEquity) || !Number.isFinite(netCapital)) return 0;
  return liveEquity - netCapital;
}

export function filterCashflowRows(
  rows: CashflowRow[],
  options: {
    venue?: CashflowVenue | 'all';
    wallet?: string | 'all';
    kind?: CashflowKindFilter;
    sinceMs?: number | null;
  },
): CashflowRow[] {
  const venue = options.venue ?? 'all';
  const wallet = (options.wallet ?? 'all').toLowerCase();
  const kind = options.kind ?? 'all';
  const since = options.sinceMs ?? null;

  return rows.filter((row) => {
    if (venue !== 'all' && row.venue !== venue) return false;
    if (wallet !== 'all' && row.wallet.toLowerCase() !== wallet) return false;
    if (since != null && row.time < since) return false;
    if (kind === 'deposit') return row.kind === 'deposit';
    if (kind === 'withdraw') return row.kind === 'withdraw';
    if (kind === 'transfer') return row.kind === 'transfer' || row.kind === 'internal';
    if (kind === 'realizedPnl') return row.kind === 'realizedPnl';
    if (kind === 'profits') return row.kind === 'realizedPnl' && row.amount > 0;
    if (kind === 'losses') return row.kind === 'realizedPnl' && row.amount < 0;
    return true;
  });
}
