import type { TradeSide } from '@/types';
import type { Trade } from '@/types';

const HL_INFO_URL = 'https://api.hyperliquid.xyz/info';

export type HlUserFill = {
  coin: string;
  px: string;
  sz: string;
  startPosition?: string;
  side: string;
  time: number;
  dir: string;
  closedPnl: string;
  fee: string;
  feeToken?: string;
  hash?: string;
  tid?: number;
};

export type HlWalletPosition = {
  asset: string;
  side: TradeSide;
  size: number;
  /** Signed size from API `szi` (short < 0). */
  signedSize: number;
  entryPrice: number;
  /** Absolute notional USD from API `positionValue`. */
  positionValue: number;
  /** Mark ≈ |positionValue| / size when available. */
  markPrice?: number;
  unrealizedPnl: number;
  liquidationPrice?: number;
  /** cumFunding.sinceOpen from API (sign is inverted vs the HL app UI). */
  fundingSinceOpen: number;
  marginUsed?: number;
  leverage?: number;
  dex: string;
  /** Кошелёк, с которого получена позиция (при нескольких HL-кошельках). */
  walletAddress?: string;
};

/** Hyperliquid UI funding: + received, − paid. API sinceOpen sign is inverted vs the app. */
export function resolveHlFundingDisplay(
  raw: number,
  _side: TradeSide,
  _dex: string = 'main',
): number {
  if (!Number.isFinite(raw)) return 0;
  return -raw;
}

/** @deprecated use resolveHlFundingDisplay */
export function displayHlFundingSinceOpen(
  raw: number,
  side: TradeSide,
  dex: string = 'main',
): number {
  return resolveHlFundingDisplay(raw, side, dex);
}

export function inferHlDex(trade: Pick<Trade, 'market' | 'hlDex'>): string {
  if (trade.hlDex) return trade.hlDex;
  return trade.market === 'crypto' ? 'main' : 'xyz';
}

/** Normalize raw trade.fundingSinceOpen (API frame) for UI. */
export function displayHlFundingForTrade(
  trade: Pick<Trade, 'fundingSinceOpen' | 'side' | 'market' | 'hlDex'>,
): number | undefined {
  if (trade.fundingSinceOpen == null || !Number.isFinite(trade.fundingSinceOpen)) return undefined;
  return resolveHlFundingDisplay(trade.fundingSinceOpen, trade.side, inferHlDex(trade));
}

type SpotMeta = {
  byIndex: Map<number, string>;
  byAtName: Map<string, string>;
};

let spotMetaCache: SpotMeta | null = null;
let xyzAssetsCache: Set<string> | null = null;

const HL_PROXY_URL = '/api/hyperliquid/info';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** POST info API via local proxy (preferred) with direct fallback + retries. */
export async function postHyperliquidInfo<T>(body: object, signal?: AbortSignal): Promise<T> {
  const payload = JSON.stringify(body);
  const targets = [HL_PROXY_URL, HL_INFO_URL];
  let lastError: unknown;
  const { apiAuthHeaders } = await import('@/apiClient');

  for (const url of targets) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const headers =
          url === HL_PROXY_URL
            ? await apiAuthHeaders({ 'Content-Type': 'application/json' })
            : { 'Content-Type': 'application/json' };
        const res = await fetch(url, {
          method: 'POST',
          headers,
          body: payload,
          signal,
        });
        if (url === HL_PROXY_URL && (res.status === 404 || res.status === 401)) break;
        if (!res.ok) throw new Error(`Hyperliquid API: ${res.status}`);
        return (await res.json()) as T;
      } catch (err) {
        lastError = err;
        if (signal?.aborted) throw err;
        if (attempt < 2) await sleep(350 * (attempt + 1));
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Hyperliquid API unavailable');
}

/** Mid-цены всех перпов HL — запасной источник, когда CoinGecko недоступен. */
export async function fetchHyperliquidSpotMids(signal?: AbortSignal): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const [main, xyz] = await Promise.all([
    postHyperliquidInfo<Record<string, string>>({ type: 'allMids' }, signal).catch(() => ({})),
    postHyperliquidInfo<Record<string, string>>({ type: 'allMids', dex: 'xyz' }, signal).catch(() => ({})),
  ]);

  for (const [coin, px] of Object.entries(main)) {
    const price = parseFloat(px);
    if (!Number.isFinite(price) || price <= 0) continue;
    const asset = coin.replace(/^xyz:/i, '').toUpperCase();
    out.set(asset === 'CL' ? 'WTIOIL' : asset, price);
  }
  for (const [coin, px] of Object.entries(xyz)) {
    const price = parseFloat(px);
    if (!Number.isFinite(price) || price <= 0) continue;
    const asset = coin.replace(/^xyz:/i, '').toUpperCase();
    const key = asset === 'CL' ? 'WTIOIL' : asset;
    if (!out.has(key)) out.set(key, price);
  }
  return out;
}

/** Fetches the default-dex allMids once for a shared wallet-board refresh. */
export async function fetchHyperliquidAllMids(signal?: AbortSignal): Promise<Map<string, number>> {
  const raw = await postHyperliquidInfo<Record<string, string>>({ type: 'allMids' }, signal);
  const out = new Map<string, number>();
  for (const [coin, value] of Object.entries(raw)) {
    const price = parseFloat(value);
    if (!Number.isFinite(price) || price <= 0) continue;
    const asset = coin.replace(/^xyz:/i, '').toUpperCase();
    out.set(asset === 'CL' ? 'WTIOIL' : asset, price);
  }
  return out;
}

async function postInfo<T>(body: object, signal?: AbortSignal): Promise<T> {
  return postHyperliquidInfo<T>(body, signal);
}

async function loadSpotMeta(signal?: AbortSignal): Promise<SpotMeta> {
  if (spotMetaCache) return spotMetaCache;

  const data = await postInfo<{
    universe?: { name: string; index: number; tokens: number[] }[];
    tokens?: { name: string; index: number }[];
  }>({ type: 'spotMeta' }, signal);

  const tokenNames = new Map<number, string>();
  for (const token of data.tokens ?? []) {
    tokenNames.set(token.index, token.name);
  }

  const byIndex = new Map<number, string>();
  const byAtName = new Map<string, string>();

  for (const pair of data.universe ?? []) {
    let name = pair.name;
    if (name.startsWith('@') && pair.tokens.length >= 2) {
      const base = tokenNames.get(pair.tokens[0]);
      const quote = tokenNames.get(pair.tokens[1]);
      if (base && quote) name = `${base}/${quote}`;
    }
    byIndex.set(pair.index, name);
    byAtName.set(`@${pair.index}`, name);
    if (pair.name.startsWith('@')) byAtName.set(pair.name, name);
  }

  spotMetaCache = { byIndex, byAtName };
  return spotMetaCache;
}

async function loadXyzAssets(signal?: AbortSignal): Promise<Set<string>> {
  if (xyzAssetsCache) return xyzAssetsCache;
  const data = await postInfo<{ universe?: { name: string }[] }>({ type: 'meta', dex: 'xyz' }, signal);
  xyzAssetsCache = new Set(
    (data.universe ?? []).map((u) => u.name.replace(/^xyz:/i, '').toUpperCase()),
  );
  return xyzAssetsCache;
}

export function resolveHlCoinName(
  coin: string,
  spotMeta: SpotMeta,
  xyzAssets: Set<string>,
): string {
  if (coin.includes('/')) return coin;
  if (coin.startsWith('@')) return spotMeta.byAtName.get(coin) ?? coin;
  if (/^@\d+$/.test(coin)) return spotMeta.byAtName.get(coin) ?? coin;
  if (/^\d+$/.test(coin)) {
    const idx = Number(coin);
    return spotMeta.byIndex.get(idx) ?? coin;
  }
  if (xyzAssets.has(coin.toUpperCase())) return `${coin} (xyz)`;
  if (coin.startsWith('xyz:')) return `${coin.slice(4)} (xyz)`;
  return coin;
}

/**
 * Non-funding ledger (deposits, withdrawals, transfers).
 * HL requires `startTime`; responses are capped (~500) — paginate forward.
 */
export async function fetchUserLedger(
  user: string,
  options?: { startTime?: number; endTime?: number; maxRows?: number },
): Promise<unknown[]> {
  const TWO_YEARS_MS = 730 * 24 * 60 * 60 * 1000;
  let cursor = options?.startTime ?? Date.now() - TWO_YEARS_MS;
  if (!Number.isFinite(cursor) || cursor < 0) cursor = 0;
  const endTime = options?.endTime;
  const maxRows = options?.maxRows ?? 2_000;
  const all: unknown[] = [];
  const address = user.toLowerCase();

  while (all.length < maxRows) {
    const body: Record<string, unknown> = {
      type: 'userNonFundingLedgerUpdates',
      user: address,
      startTime: cursor,
    };
    if (endTime != null && Number.isFinite(endTime)) body.endTime = endTime;

    const batch = await postInfo<unknown>(body);
    if (batch && typeof batch === 'object' && !Array.isArray(batch)) {
      const msg =
        typeof (batch as { error?: unknown }).error === 'string'
          ? (batch as { error: string }).error
          : JSON.stringify(batch).slice(0, 200);
      throw new Error(`Hyperliquid ledger: ${msg}`);
    }
    if (!Array.isArray(batch) || batch.length === 0) break;
    all.push(...batch);
    if (batch.length < 500) break;

    let maxTime = cursor;
    for (const row of batch) {
      if (!row || typeof row !== 'object') continue;
      const t = Number((row as { time?: unknown }).time);
      if (Number.isFinite(t) && t > maxTime) maxTime = t;
    }
    if (maxTime <= cursor) break;
    cursor = maxTime + 1;
    if (endTime != null && cursor > endTime) break;
  }

  return all;
}

export async function fetchUserFillsPage(
  user: string,
  startTime: number,
  endTime: number,
): Promise<HlUserFill[]> {
  return postInfo<HlUserFill[]>({
    type: 'userFillsByTime',
    user: user.toLowerCase(),
    startTime,
    endTime,
    aggregateByTime: true,
  });
}

/** One row from info `userFunding` (payment ≡ delta.usdc). */
export type HlUserFundingEvent = {
  time: number;
  hash?: string;
  /** Convenience: same as delta.usdc when present. */
  payment?: string;
  coin?: string;
  delta?: {
    type?: string;
    coin?: string;
    usdc?: string;
    szi?: string;
    fundingRate?: string;
    nSamples?: number | null;
  };
};

/**
 * Paginated user funding history. `usdc` > 0 received, < 0 paid (HL UI sign).
 */
export async function fetchUserFunding(
  user: string,
  options?: { startTime?: number; endTime?: number; maxRows?: number },
): Promise<HlUserFundingEvent[]> {
  const TWO_YEARS_MS = 730 * 24 * 60 * 60 * 1000;
  let cursor = options?.startTime ?? Date.now() - TWO_YEARS_MS;
  if (!Number.isFinite(cursor) || cursor < 0) cursor = 0;
  const endTime = options?.endTime;
  const maxRows = options?.maxRows ?? 20_000;
  const all: HlUserFundingEvent[] = [];
  const address = user.toLowerCase();

  while (all.length < maxRows) {
    const body: Record<string, unknown> = {
      type: 'userFunding',
      user: address,
      startTime: cursor,
    };
    if (endTime != null && Number.isFinite(endTime)) body.endTime = endTime;

    const batch = await postInfo<HlUserFundingEvent[] | { error?: string }>(body);
    if (batch && typeof batch === 'object' && !Array.isArray(batch)) {
      const msg =
        typeof batch.error === 'string' ? batch.error : JSON.stringify(batch).slice(0, 200);
      throw new Error(`Hyperliquid userFunding: ${msg}`);
    }
    if (!Array.isArray(batch) || batch.length === 0) break;
    all.push(...batch);
    if (batch.length < 500) break;

    let maxTime = cursor;
    for (const row of batch) {
      const t = Number(row?.time);
      if (Number.isFinite(t) && t > maxTime) maxTime = t;
    }
    if (maxTime <= cursor) break;
    cursor = maxTime + 1;
    if (endTime != null && cursor > endTime) break;
  }

  return all.slice(0, maxRows);
}

export async function fetchAllUserFills(user: string, maxFills = 50_000): Promise<HlUserFill[]> {
  const all: HlUserFill[] = [];
  let startTime = 0;
  let endTime = Date.now();

  while (all.length < maxFills) {
    const batch = await fetchUserFillsPage(user, startTime, endTime);
    if (batch.length === 0) break;
    all.push(...batch);
    if (batch.length < 2000) break;
    if (all.length >= maxFills) break;

    const times = batch.map((fill) => fill.time);
    const ascending = times.length <= 1 || times[0] <= times[times.length - 1];
    if (ascending) {
      startTime = Math.max(...times) + 1;
    } else {
      endTime = Math.min(...times) - 1;
    }
  }

  const byTid = new Map<number, HlUserFill>();
  for (const fill of all.slice(0, maxFills)) {
    const key = fill.tid ?? fill.time;
    byTid.set(key, fill);
  }
  return [...byTid.values()].sort((a, b) => a.time - b.time);
}

export function isValidHyperliquidWallet(address: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(address.trim());
}

export async function loadHyperliquidMeta(signal?: AbortSignal) {
  const [spotMeta, xyzAssets] = await Promise.all([loadSpotMeta(signal), loadXyzAssets(signal)]);
  return { spotMeta, xyzAssets };
}

export function msToIsoTime(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

type ClearinghouseState = {
  assetPositions?: {
    position?: {
      coin?: string;
      szi?: string;
      entryPx?: string;
      unrealizedPnl?: string;
      liquidationPx?: string | null;
      marginUsed?: string;
      positionValue?: string;
      leverage?: {
        type?: string;
        value?: number;
        rawUsd?: string;
      };
      cumFunding?: {
        sinceOpen?: string;
        sinceChange?: string;
        allTime?: string;
      };
    };
  }[];
};

function parseWalletPositions(state: ClearinghouseState, dex: string): HlWalletPosition[] {
  const out: HlWalletPosition[] = [];
  for (const item of state.assetPositions ?? []) {
    const pos = item.position;
    if (!pos?.coin) continue;
    const szi = parseFloat(pos.szi ?? '0');
    if (!Number.isFinite(szi) || Math.abs(szi) <= 1e-10) continue;
    const size = Math.abs(szi);
    const asset = pos.coin.replace(/^xyz:/i, '').toUpperCase();
    const liqRaw = pos.liquidationPx;
    const liq = liqRaw != null && liqRaw !== '' ? parseFloat(liqRaw) : undefined;
    const marginUsed = parseFloat(pos.marginUsed ?? '0');
    const leverage = pos.leverage?.value;
    const rawPosValue = parseFloat(pos.positionValue ?? '0');
    const positionValue =
      Number.isFinite(rawPosValue) && Math.abs(rawPosValue) > 0 ? Math.abs(rawPosValue) : 0;
    const markPrice = positionValue > 0 && size > 0 ? positionValue / size : undefined;
    out.push({
      asset: asset === 'CL' ? 'WTIOIL' : asset,
      side: szi > 0 ? 'long' : 'short',
      size,
      signedSize: szi,
      entryPrice: parseFloat(pos.entryPx ?? '0'),
      positionValue,
      markPrice,
      unrealizedPnl: parseFloat(pos.unrealizedPnl ?? '0'),
      liquidationPrice: liq != null && Number.isFinite(liq) && liq > 0 ? liq : undefined,
      fundingSinceOpen: parseFloat(pos.cumFunding?.sinceOpen ?? '0'),
      marginUsed: Number.isFinite(marginUsed) && marginUsed > 0 ? marginUsed : undefined,
      leverage: leverage != null && leverage > 0 ? leverage : undefined,
      dex,
    });
  }
  return out;
}

export async function fetchWalletPositions(user: string): Promise<HlWalletPosition[]> {
  const normalized = user.toLowerCase();
  const [main, xyz] = await Promise.all([
    postInfo<ClearinghouseState>({ type: 'clearinghouseState', user: normalized }),
    postInfo<ClearinghouseState>({ type: 'clearinghouseState', user: normalized, dex: 'xyz' }),
  ]);
  return [...parseWalletPositions(main, 'main'), ...parseWalletPositions(xyz, 'xyz')];
}

export type HlSpotBalance = {
  coin: string;
  total: number;
  hold: number;
  usdValue: number;
};

export type HlAccountSummary = {
  /**
   * Combined equity (spot + perp), matching Hyperbot "Total Capital".
   * Prefer HL `portfolio` history; fallback spotUsd + perpAccountValue.
   */
  totalEquity: number;
  /** Main dex perp clearinghouse `marginSummary.accountValue`. */
  accountValue: number;
  /** Builder / HIP-3 dex (e.g. xyz) perp `marginSummary.accountValue`. */
  dexAccountValue: number;
  marginUsed: number;
  withdrawable: number;
  spotUsd: number;
  perpUpnl: number;
};

export type HlHistoryPoint = { t: number; v: number };

export type HlPortfolioPeriodKey = 'day' | 'week' | 'month' | 'allTime';

export type HlPortfolioBucket = {
  accountValueHistory: HlHistoryPoint[];
  pnlHistory: HlHistoryPoint[];
  volume: number;
};

export type HlPortfolio = {
  all: Record<HlPortfolioPeriodKey, HlPortfolioBucket>;
  perp: Record<HlPortfolioPeriodKey, HlPortfolioBucket>;
};

export type HlWalletSnapshot = {
  walletAddress?: string;
  positions: HlWalletPosition[];
  spotBalances: HlSpotBalance[];
  summary: HlAccountSummary;
  portfolio: HlPortfolio | null;
};

type MarginSummary = {
  accountValue?: string;
  totalMarginUsed?: string;
};

type FullClearinghouseState = ClearinghouseState & {
  marginSummary?: MarginSummary;
  withdrawable?: string;
};

type SpotClearinghouseState = {
  balances?: {
    coin?: string;
    total?: string;
    hold?: string;
  }[];
};

const STABLE_COINS = new Set(['USDC', 'USDT', 'USDH', 'USDE', 'DAI']);

function parseUsd(raw: string | undefined): number {
  const n = parseFloat(raw ?? '0');
  return Number.isFinite(n) ? n : 0;
}

function spotMidKey(coin: string): string[] {
  const upper = coin.toUpperCase();
  if (STABLE_COINS.has(upper)) return [];
  return [upper, `${upper}/USDC`, `@${upper}`];
}

function resolveSpotUsdValue(coin: string, amount: number, mids: Record<string, string>): number {
  if (amount <= 0) return 0;
  const upper = coin.toUpperCase();
  if (STABLE_COINS.has(upper)) return amount;

  for (const key of spotMidKey(upper)) {
    const mid = mids[key];
    if (mid != null) {
      const px = parseFloat(mid);
      if (Number.isFinite(px) && px > 0) return amount * px;
    }
  }
  return 0;
}

function parseSpotBalances(
  state: SpotClearinghouseState,
  mids: Record<string, string>,
): HlSpotBalance[] {
  const out: HlSpotBalance[] = [];
  for (const row of state.balances ?? []) {
    const coin = (row.coin ?? '').trim();
    if (!coin) continue;
    const total = parseFloat(row.total ?? '0');
    if (!Number.isFinite(total) || total <= 1e-10) continue;
    const hold = parseFloat(row.hold ?? '0');
    out.push({
      coin: coin.toUpperCase(),
      total,
      hold: Number.isFinite(hold) ? hold : 0,
      usdValue: resolveSpotUsdValue(coin, total, mids),
    });
  }
  return out.sort((a, b) => b.usdValue - a.usdValue || b.total - a.total);
}

type PortfolioRawBucket = [
  string,
  {
    accountValueHistory?: [number, string][];
    pnlHistory?: [number, string][];
    vlm?: string;
  },
];

const EMPTY_PORTFOLIO_BUCKET: HlPortfolioBucket = {
  accountValueHistory: [],
  pnlHistory: [],
  volume: 0,
};

function parseHistory(raw: [number, string][] | undefined): HlHistoryPoint[] {
  if (!raw?.length) return [];
  const out: HlHistoryPoint[] = [];
  for (const row of raw) {
    const t = Number(row[0]);
    const v = parseFloat(row[1] ?? '');
    if (!Number.isFinite(t) || !Number.isFinite(v)) continue;
    out.push({ t, v });
  }
  return out;
}

function parsePortfolioBucket(
  rows: PortfolioRawBucket[],
  key: string,
): HlPortfolioBucket {
  const found = rows.find((row) => row[0] === key);
  if (!found) return EMPTY_PORTFOLIO_BUCKET;
  const data = found[1] ?? {};
  const volume = parseFloat(data.vlm ?? '0');
  return {
    accountValueHistory: parseHistory(data.accountValueHistory),
    pnlHistory: parseHistory(data.pnlHistory),
    volume: Number.isFinite(volume) ? volume : 0,
  };
}

function emptyPortfolio(): HlPortfolio {
  return {
    all: {
      day: EMPTY_PORTFOLIO_BUCKET,
      week: EMPTY_PORTFOLIO_BUCKET,
      month: EMPTY_PORTFOLIO_BUCKET,
      allTime: EMPTY_PORTFOLIO_BUCKET,
    },
    perp: {
      day: EMPTY_PORTFOLIO_BUCKET,
      week: EMPTY_PORTFOLIO_BUCKET,
      month: EMPTY_PORTFOLIO_BUCKET,
      allTime: EMPTY_PORTFOLIO_BUCKET,
    },
  };
}

/** Full HL portfolio series (combined + perp-only) — Hyperbot capital / PnL / volume source. */
export async function fetchHlPortfolio(user: string, signal?: AbortSignal): Promise<HlPortfolio | null> {
  try {
    const rows = await postInfo<PortfolioRawBucket[]>({ type: 'portfolio', user }, signal);
    if (!Array.isArray(rows)) return null;
    const portfolio = emptyPortfolio();
    for (const key of ['day', 'week', 'month', 'allTime'] as const) {
      portfolio.all[key] = parsePortfolioBucket(rows, key);
    }
    portfolio.perp.day = parsePortfolioBucket(rows, 'perpDay');
    portfolio.perp.week = parsePortfolioBucket(rows, 'perpWeek');
    portfolio.perp.month = parsePortfolioBucket(rows, 'perpMonth');
    portfolio.perp.allTime = parsePortfolioBucket(rows, 'perpAllTime');
    return portfolio;
  } catch {
    return null;
  }
}

const PORTFOLIO_CACHE_TTL_MS = 4 * 60_000;
const portfolioCache = new Map<string, { portfolio: HlPortfolio | null; loadedAt: number }>();

async function fetchCachedHlPortfolio(user: string, signal?: AbortSignal): Promise<HlPortfolio | null> {
  const key = user.toLowerCase();
  const cached = portfolioCache.get(key);
  if (cached && Date.now() - cached.loadedAt < PORTFOLIO_CACHE_TTL_MS) {
    return cached.portfolio;
  }
  const portfolio = await fetchHlPortfolio(key, signal);
  if (!signal?.aborted) portfolioCache.set(key, { portfolio, loadedAt: Date.now() });
  return portfolio;
}

function latestPortfolioEquity(portfolio: HlPortfolio | null): number | null {
  if (!portfolio) return null;
  for (const key of ['day', 'allTime', 'week', 'month'] as const) {
    const hist = portfolio.all[key].accountValueHistory;
    if (!hist.length) continue;
    const last = hist[hist.length - 1]?.v;
    if (last != null && Number.isFinite(last) && last >= 0) return last;
  }
  return null;
}

/** Combined account summary from main + xyz clearinghouse and spot (used in tests). */
export function buildHlAccountSummary(
  main: FullClearinghouseState,
  xyz: FullClearinghouseState,
  positions: HlWalletPosition[],
  spotBalances: HlSpotBalance[],
  portfolioEquity: number | null,
): HlAccountSummary {
  const perpUpnl = positions.reduce((sum, pos) => sum + pos.unrealizedPnl, 0);
  const spotUsd = spotBalances.reduce((sum, row) => sum + row.usdValue, 0);
  const mainPerpRaw = parseUsd(main.marginSummary?.accountValue);
  const dexPerp = parseUsd(xyz.marginSummary?.accountValue);
  const marginUsed = parseUsd(main.marginSummary?.totalMarginUsed);
  const withdrawable = parseUsd(main.withdrawable);
  const mainUpnl = positions
    .filter((pos) => pos.dex === 'main')
    .reduce((sum, pos) => sum + pos.unrealizedPnl, 0);
  const mainPerp =
    mainPerpRaw > 0
      ? mainPerpRaw
      : dexPerp > 0
        ? Math.max(0, marginUsed + mainUpnl)
        : Math.max(0, marginUsed + perpUpnl);
  const fallbackTotal = spotUsd + mainPerp + dexPerp;
  const totalEquity =
    portfolioEquity != null && portfolioEquity > 0
      ? portfolioEquity
      : fallbackTotal > 0
        ? fallbackTotal
        : mainPerp + dexPerp;

  return {
    totalEquity,
    accountValue: mainPerp,
    dexAccountValue: dexPerp,
    marginUsed,
    withdrawable,
    spotUsd,
    perpUpnl,
  };
}

/** View-only snapshot: perp positions, spot balances, account summary. */
export async function fetchWalletSnapshot(
  user: string,
  signal?: AbortSignal,
  options?: { mids?: Map<string, number> },
): Promise<HlWalletSnapshot> {
  const normalized = user.toLowerCase();
  const [main, xyz, spot, mids, portfolio] = await Promise.all([
    postInfo<FullClearinghouseState>({ type: 'clearinghouseState', user: normalized }, signal),
    postInfo<FullClearinghouseState>({ type: 'clearinghouseState', user: normalized, dex: 'xyz' }, signal),
    postInfo<SpotClearinghouseState>({ type: 'spotClearinghouseState', user: normalized }, signal),
    options?.mids
      ? Promise.resolve(
          Object.fromEntries([...options.mids].map(([coin, price]) => [coin, String(price)])),
        )
      : postInfo<Record<string, string>>({ type: 'allMids' }, signal),
    fetchCachedHlPortfolio(normalized, signal),
  ]);

  const positions = [...parseWalletPositions(main, 'main'), ...parseWalletPositions(xyz, 'xyz')];
  const spotBalances = parseSpotBalances(spot, mids);
  const summary = buildHlAccountSummary(
    main,
    xyz,
    positions,
    spotBalances,
    latestPortfolioEquity(portfolio),
  );

  return { positions, spotBalances, summary, portfolio };
}

/** Approximate break-even using entry ± funding / size (Hyperbot-style). */
export function estimateHlBreakEven(
  side: 'long' | 'short',
  entryPrice: number,
  size: number,
  fundingDisplay: number,
): number | null {
  if (!(entryPrice > 0) || !(size > 0) || !Number.isFinite(fundingDisplay)) return null;
  const perUnit = fundingDisplay / size;
  // Funding received (+) improves short BE (lower), hurts long BE (higher).
  return side === 'long' ? entryPrice + perUnit : entryPrice - perUnit;
}

type HlFrontendOrder = {
  coin: string;
  side: 'B' | 'A';
  limitPx: string;
  sz: string;
  oid: number;
  timestamp: number;
  origSz: string;
  orderType: string;
  reduceOnly: boolean;
  triggerPx?: string;
  isTrigger?: boolean;
};

export type HlOpenOrder = {
  oid: number;
  coin: string;
  side: 'buy' | 'sell';
  price: number;
  size: number;
  origSize: number;
  orderType: string;
  reduceOnly: boolean;
  triggerPrice?: number;
  timestamp: number;
  dex: string;
  walletAddress?: string;
};

function parseHlOpenOrder(raw: HlFrontendOrder, dex: string): HlOpenOrder {
  const price = parseFloat(raw.limitPx);
  const size = parseFloat(raw.sz);
  const origSize = parseFloat(raw.origSz);
  const trigger =
    raw.triggerPx != null && raw.triggerPx !== '' ? parseFloat(raw.triggerPx) : undefined;
  return {
    oid: raw.oid,
    coin: raw.coin,
    side: raw.side === 'B' ? 'buy' : 'sell',
    price: Number.isFinite(price) ? price : 0,
    size: Number.isFinite(size) ? size : 0,
    origSize: Number.isFinite(origSize) ? origSize : 0,
    orderType: raw.orderType,
    reduceOnly: raw.reduceOnly,
    triggerPrice: trigger != null && Number.isFinite(trigger) && trigger > 0 ? trigger : undefined,
    timestamp: raw.timestamp,
    dex,
  };
}

export type HlHistoricalOrderRow = {
  order: HlFrontendOrder;
  status: string;
  statusTimestamp: number;
};

/** Last ~2000 historical orders (any terminal status). */
export async function fetchHistoricalOrders(
  user: string,
  signal?: AbortSignal,
): Promise<HlHistoricalOrderRow[]> {
  const normalized = user.toLowerCase();
  const batch = await postInfo<HlHistoricalOrderRow[] | { error?: string }>(
    { type: 'historicalOrders', user: normalized },
    signal,
  );
  if (batch && typeof batch === 'object' && !Array.isArray(batch)) {
    const msg =
      typeof batch.error === 'string' ? batch.error : JSON.stringify(batch).slice(0, 200);
    throw new Error(`Hyperliquid historicalOrders: ${msg}`);
  }
  return Array.isArray(batch) ? batch : [];
}

export type HlTwapSliceFill = {
  twapId: number;
  fill: HlUserFill | null;
};

/** Recent TWAP slice fills (up to ~2000). */
export async function fetchUserTwapSliceFills(
  user: string,
  signal?: AbortSignal,
): Promise<HlTwapSliceFill[]> {
  const normalized = user.toLowerCase();
  const batch = await postInfo<HlTwapSliceFill[] | { error?: string }>(
    { type: 'userTwapSliceFills', user: normalized },
    signal,
  );
  if (batch && typeof batch === 'object' && !Array.isArray(batch)) {
    const msg =
      typeof batch.error === 'string' ? batch.error : JSON.stringify(batch).slice(0, 200);
    throw new Error(`Hyperliquid userTwapSliceFills: ${msg}`);
  }
  return Array.isArray(batch) ? batch : [];
}

export async function fetchOpenOrders(user: string, signal?: AbortSignal): Promise<HlOpenOrder[]> {
  const normalized = user.toLowerCase();
  const [{ spotMeta, xyzAssets }, main, xyz] = await Promise.all([
    loadHyperliquidMeta(signal),
    postInfo<HlFrontendOrder[]>({ type: 'frontendOpenOrders', user: normalized }, signal),
    postInfo<HlFrontendOrder[]>({ type: 'frontendOpenOrders', user: normalized, dex: 'xyz' }, signal),
  ]);

  const resolveCoin = (coin: string) => resolveHlCoinName(coin, spotMeta, xyzAssets);

  return [
    ...main.map((order) => parseHlOpenOrder({ ...order, coin: resolveCoin(order.coin) }, 'main')),
    ...xyz.map((order) => parseHlOpenOrder({ ...order, coin: resolveCoin(order.coin) }, 'xyz')),
  ];
}
