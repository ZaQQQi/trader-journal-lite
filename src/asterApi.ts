import type { TradeSide } from '@/types';
import { finalizeAsterWalletPosition } from '@/asterTapi';
import {
  asterAccountQueueKey,
  nextAsterNonce,
  withAsterAccountQueue,
} from '@/asterNonce';

export { nextAsterNonce } from '@/asterNonce';

const ASTER_BASE = 'https://fapi.asterdex.com';

const ASTER_DOMAIN = {
  name: 'AsterSignTransaction',
  version: '1',
  chainId: 1666,
  verifyingContract: '0x0000000000000000000000000000000000000000' as const,
} as const;

const ASTER_TYPES = {
  Message: [{ name: 'msg', type: 'string' }],
} as const;

export type AsterCredentials = {
  user: string;
  signer: string;
  privateKey: string;
};

export type AsterUserTrade = {
  id: number;
  symbol: string;
  side: 'BUY' | 'SELL';
  positionSide: 'BOTH' | 'LONG' | 'SHORT';
  price: string;
  qty: string;
  quoteQty: string;
  commission: string;
  commissionAsset: string;
  realizedPnl: string;
  time: number;
};

export type AsterPositionRisk = {
  symbol: string;
  positionAmt: string;
  entryPrice: string;
  markPrice: string;
  unRealizedProfit: string;
  liquidationPrice: string;
  leverage: string;
  isolatedMargin: string;
  /** cross | isolated (Aster / Binance-style). */
  marginType: string;
  positionSide: 'BOTH' | 'LONG' | 'SHORT';
  updateTime: number;
  /** Present on newer Aster/Binance futures payloads. */
  breakEvenPrice?: string;
  positionInitialMargin?: string;
  notional?: string;
};

export type AsterIncomeRow = {
  symbol: string;
  incomeType: string;
  income: string;
  asset: string;
  time: number;
};

export type AsterMarginType = 'cross' | 'isolated';

export type AsterWalletPosition = {
  asset: string;
  side: TradeSide;
  size: number;
  /** Average entry from positionRisk.entryPrice — never invent from mark. */
  entryPrice: number;
  unrealizedPnl: number;
  liquidationPrice?: number;
  /** Set when funding was loaded (API); omit when unknown (public tapi only). */
  fundingSinceOpen?: number;
  fundingKnown?: boolean;
  marginUsed?: number;
  marginType?: AsterMarginType;
  leverage?: number;
  markPrice?: number;
  notionalValue?: number;
  breakEvenPrice?: number;
  positionUpdatedMs?: number;
  symbol: string;
  /** Кошелёк (публичный tapi или API user). */
  walletAddress?: string;
};

export function parseAsterMarginType(raw: string | undefined | null): AsterMarginType | undefined {
  const t = (raw ?? '').trim().toLowerCase();
  if (t === 'isolated' || t === 'isolate') return 'isolated';
  if (t === 'cross' || t === 'crossed') return 'cross';
  return undefined;
}

/** Prefer API entry; never substitute mark/notional÷size (those equal mark on Aster tapi). */
export function resolveAsterEntryPrice(entryFromApi: number): number {
  return Number.isFinite(entryFromApi) && entryFromApi > 0 ? entryFromApi : 0;
}

export function resolveAsterMarginUsed(input: {
  isolatedMargin?: number;
  positionInitialMargin?: number;
  notional?: number;
  leverage?: number;
  marginType?: AsterMarginType;
}): number | undefined {
  const isolated = input.isolatedMargin;
  if (isolated != null && Number.isFinite(isolated) && isolated > 0) return isolated;
  const initial = input.positionInitialMargin;
  if (initial != null && Number.isFinite(initial) && initial > 0) return initial;
  const notional = input.notional;
  const lev = input.leverage;
  if (
    notional != null &&
    Number.isFinite(notional) &&
    notional > 0 &&
    lev != null &&
    Number.isFinite(lev) &&
    lev > 0
  ) {
    return notional / lev;
  }
  return undefined;
}

function normalizePrivateKey(key: string): `0x${string}` {
  // Strip whitespace / newlines from paste; allow with or without 0x.
  const trimmed = key.trim().replace(/\s+/g, '');
  return (trimmed.startsWith('0x') || trimmed.startsWith('0X')
    ? `0x${trimmed.slice(2)}`
    : `0x${trimmed}`) as `0x${string}`;
}

/** True when value is a 32-byte hex private key (with or without 0x). */
export function isValidAsterPrivateKey(key: string): boolean {
  if (!key || typeof key !== 'string') return false;
  return /^0x[a-fA-F0-9]{64}$/.test(normalizePrivateKey(key));
}

/** ASCII-sorted `key=value&…` — must equal the final querystring excluding `signature`. */
export function buildAsterParamString(params: Record<string, string>): string {
  return Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
}

/**
 * EIP-712 Message.msg signing for USER_DATA / TRADE (API wallet / signer key).
 * Returns 0x-prefixed hex (Aster accepts with or without 0x).
 */
export async function signAsterParams(
  params: Record<string, string>,
  privateKey: string,
): Promise<{ msg: string; signature: string; signerAddress: string }> {
  const { privateKeyToAccount } = await import('viem/accounts');
  const pk = normalizePrivateKey(privateKey);
  const account = privateKeyToAccount(pk);
  const msg = buildAsterParamString(params);
  const signature = await account.signTypedData({
    domain: ASTER_DOMAIN,
    types: ASTER_TYPES,
    primaryType: 'Message',
    message: { msg },
  });
  return { msg, signature, signerAddress: account.address };
}

export function isValidAsterAddress(address: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(address.trim());
}

export function isValidAsterCredentials(creds: AsterCredentials): boolean {
  return (
    isValidAsterAddress(creds.user) &&
    isValidAsterAddress(creds.signer) &&
    // Was: regex required "0x" but tested slice(2) (hex only) → always false → Save disabled + public preview.
    isValidAsterPrivateKey(creds.privateKey)
  );
}

export function symbolToAsset(symbol: string): string {
  return symbol.replace(/USDT$/i, '').toUpperCase();
}

export function assetToSymbol(asset: string): string {
  return `${asset.replace(/USDT$/i, '').toUpperCase()}USDT`;
}

async function signedRequestImpl<T>(
  creds: AsterCredentials,
  path: string,
  query: Record<string, string | number | undefined> = {},
  method: 'GET' | 'POST' = 'GET',
  nonceRetry = false,
): Promise<T> {
  const params: Record<string, string> = {
    user: creds.user.trim().toLowerCase(),
    signer: creds.signer.trim().toLowerCase(),
    nonce: nextAsterNonce(),
  };
  for (const [k, v] of Object.entries(query)) {
    if (v != null && v !== '') params[k] = String(v);
  }

  const pk = normalizePrivateKey(creds.privateKey);
  const { signature, msg, signerAddress } = await signAsterParams(params, pk);
  const signerParam = params.signer!;
  if (signerAddress.toLowerCase() !== signerParam.toLowerCase()) {
    throw new Error(
      'Aster API: Private key не соответствует Signer (нужен ключ API wallet, не main User)',
    );
  }
  // msg must equal querystring without signature (same builder, same order).
  const qs = `${msg}&signature=${signature}`;
  const pathWithQs = `${path}?${qs}`;
  const urls = [`/api/aster/fapi${pathWithQs}`, `${ASTER_BASE}${pathWithQs}`];
  let lastError: unknown;
  const { apiAuthHeaders } = await import('@/apiClient');
  const proxyHeaders = await apiAuthHeaders();

  for (const url of urls) {
    try {
      const res = await fetch(url, {
        method,
        cache: 'no-store',
        headers: url.startsWith('/api/aster/fapi')
          ? {
              ...proxyHeaders,
              ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
            }
          : method === 'POST'
            ? { 'Content-Type': 'application/json' }
            : undefined,
        body: method === 'POST' ? '{}' : undefined,
      });
      // Only fall through when the local proxy route is missing (old server).
      // Do NOT treat Aster 401/403 (bad signature / unauthorized signer) as "try direct".
      if (url.startsWith('/api/aster/fapi') && res.status === 404) continue;
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        if (
          res.status === 400 &&
          !nonceRetry &&
          /Nonce used/i.test(text) &&
          /-1000/.test(text)
        ) {
          console.warn('[aster] nonce retry=nonce');
          await new Promise((resolve) => setTimeout(resolve, 100));
          return signedRequestImpl<T>(creds, path, query, method, true);
        }
        if (
          url.startsWith('/api/aster/fapi') &&
          res.status === 401 &&
          /Unauthorized/i.test(text)
        ) {
          throw new Error(
            `Aster API ${path}: локальная авторизация не прошла — перезагрузите страницу`,
          );
        }
        throw new Error(
          `Aster API ${path}: ${res.status}${text ? ` — ${text.slice(0, 200)}` : ''}`,
        );
      }
      return (await res.json()) as T;
    } catch (err) {
      lastError = err;
      // Proxy returned a real Aster/auth error — do not hide it behind a CORS direct retry.
      if (
        url.startsWith('/api/aster/fapi') &&
        err instanceof Error &&
        /Aster API /.test(err.message) &&
        !/404/.test(err.message)
      ) {
        throw err;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error(`Aster API ${path}: unavailable`);
}

async function signedRequest<T>(
  creds: AsterCredentials,
  path: string,
  query: Record<string, string | number | undefined> = {},
  method: 'GET' | 'POST' = 'GET',
): Promise<T> {
  const key = asterAccountQueueKey(creds.user, creds.signer);
  return withAsterAccountQueue(key, () => signedRequestImpl<T>(creds, path, query, method));
}

async function signedGet<T>(
  creds: AsterCredentials,
  path: string,
  query: Record<string, string | number | undefined> = {},
): Promise<T> {
  return signedRequest<T>(creds, path, query, 'GET');
}

export type AsterDepositWithdrawRow = {
  id?: string;
  type: string;
  asset: string;
  amount: string;
  state?: string;
  txHash?: string;
  time: number;
  chainId?: number;
  accountType?: string;
};

/** On-chain / platform deposit & withdraw history (signed V3). */
export async function fetchAsterDepositWithdrawHistory(
  creds: AsterCredentials,
): Promise<AsterDepositWithdrawRow[]> {
  try {
    const rows = await signedRequest<AsterDepositWithdrawRow[]>(
      creds,
      '/fapi/v3/aster/deposit-withdraw-history',
      {},
      'POST',
    );
    return Array.isArray(rows) ? rows : [];
  } catch {
    // Some builds accept GET with the same signed query.
    const rows = await signedGet<AsterDepositWithdrawRow[]>(
      creds,
      '/fapi/v3/aster/deposit-withdraw-history',
    );
    return Array.isArray(rows) ? rows : [];
  }
}

export async function fetchAsterPositionRisk(
  creds: AsterCredentials,
): Promise<AsterPositionRisk[]> {
  return signedGet<AsterPositionRisk[]>(creds, '/fapi/v3/positionRisk');
}

export async function fetchAsterUserTrades(
  creds: AsterCredentials,
  symbol: string,
  startTime: number,
  endTime: number,
  fromId?: number,
): Promise<AsterUserTrade[]> {
  const query: Record<string, string | number> = {
    symbol,
    startTime,
    endTime,
    limit: 1000,
  };
  if (fromId != null && Number.isFinite(fromId)) query.fromId = fromId;
  return signedGet<AsterUserTrade[]>(creds, '/fapi/v3/userTrades', query);
}

export async function fetchAsterIncome(
  creds: AsterCredentials,
  query: {
    symbol?: string;
    incomeType?: string;
    startTime?: number;
    endTime?: number;
    limit?: number;
  },
): Promise<AsterIncomeRow[]> {
  return signedGet<AsterIncomeRow[]>(creds, '/fapi/v3/income', query);
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_HISTORY_MS = 180 * 24 * 60 * 60 * 1000;

export async function discoverAsterSymbols(creds: AsterCredentials): Promise<string[]> {
  const symbols = new Set<string>();
  const since = Date.now() - DEFAULT_HISTORY_MS;

  const [positions, income] = await Promise.all([
    fetchAsterPositionRisk(creds),
    fetchAsterIncome(creds, { startTime: since, limit: 1000 }),
  ]);

  for (const pos of positions) {
    if (Math.abs(parseFloat(pos.positionAmt ?? '0')) > 1e-10) {
      symbols.add(pos.symbol);
    }
  }
  for (const row of income) {
    if (row.symbol) symbols.add(row.symbol);
  }

  return [...symbols].sort();
}

export async function fetchAllAsterUserTrades(
  creds: AsterCredentials,
  symbols: string[],
  historyMs = DEFAULT_HISTORY_MS,
): Promise<AsterUserTrade[]> {
  const startMs = Date.now() - historyMs;
  const endMs = Date.now();
  const all: AsterUserTrade[] = [];

  for (const symbol of symbols) {
    let windowStart = startMs;
    while (windowStart <= endMs) {
      const windowEnd = Math.min(windowStart + WEEK_MS - 1, endMs);
      // Paginate inside the window — a dense symbol can exceed the 1000-row cap
      // and drop scale-ins (доборы), leaving journal size below exchange size.
      let fromId: number | undefined;
      for (;;) {
        const batch = await fetchAsterUserTrades(
          creds,
          symbol,
          windowStart,
          windowEnd,
          fromId,
        );
        all.push(...batch);
        if (batch.length < 1000) break;
        const lastId = batch[batch.length - 1]?.id;
        if (lastId == null || !Number.isFinite(lastId)) break;
        fromId = lastId + 1;
      }
      if (windowEnd >= endMs) break;
      windowStart = windowEnd + 1;
    }
  }

  const byId = new Map<number, AsterUserTrade>();
  for (const t of all) byId.set(t.id, t);
  return [...byId.values()].sort((a, b) => a.time - b.time);
}

export async function fetchAsterFundingSince(
  creds: AsterCredentials,
  symbol: string,
  sinceMs: number,
): Promise<number> {
  const rows = await fetchAsterIncome(creds, {
    symbol,
    incomeType: 'FUNDING_FEE',
    startTime: sinceMs,
    limit: 1000,
  });
  return rows.reduce((sum, row) => {
    const v = parseFloat(row.income ?? '0');
    return Number.isFinite(v) ? sum + v : sum;
  }, 0);
}

function parsePositionSide(pos: AsterPositionRisk): { side: TradeSide; size: number } | null {
  const amt = parseFloat(pos.positionAmt ?? '0');
  if (!Number.isFinite(amt) || Math.abs(amt) <= 1e-10) return null;

  if (pos.positionSide === 'LONG') return { side: 'long', size: Math.abs(amt) };
  if (pos.positionSide === 'SHORT') return { side: 'short', size: Math.abs(amt) };
  return { side: amt > 0 ? 'long' : 'short', size: Math.abs(amt) };
}

export function parseAsterWalletPositions(positions: AsterPositionRisk[]): AsterWalletPosition[] {
  const out: AsterWalletPosition[] = [];
  for (const pos of positions) {
    const parsed = parsePositionSide(pos);
    if (!parsed) continue;

    const entryPrice = resolveAsterEntryPrice(parseFloat(pos.entryPrice ?? '0'));
    const liq = parseFloat(pos.liquidationPrice ?? '0');
    const isolatedMargin = parseFloat(pos.isolatedMargin ?? '0');
    const positionInitialMargin = parseFloat(pos.positionInitialMargin ?? '0');
    const lev = parseInt(pos.leverage ?? '0', 10);
    const marginType = parseAsterMarginType(pos.marginType);

    const mark = parseFloat(pos.markPrice ?? '0');
    const amt = Math.abs(parsed.size);
    const notionalFromApi = parseFloat(pos.notional ?? '0');
    const notionalFromMark = mark > 0 && amt > 0 ? mark * amt : 0;
    const notional =
      Number.isFinite(notionalFromApi) && Math.abs(notionalFromApi) > 0
        ? Math.abs(notionalFromApi)
        : notionalFromMark;
    const breakEven = parseFloat(pos.breakEvenPrice ?? '0');
    const leverage = Number.isFinite(lev) && lev > 0 ? lev : undefined;
    const marginUsed = resolveAsterMarginUsed({
      isolatedMargin: Number.isFinite(isolatedMargin) ? isolatedMargin : undefined,
      positionInitialMargin: Number.isFinite(positionInitialMargin)
        ? positionInitialMargin
        : undefined,
      notional: notional > 0 ? notional : undefined,
      leverage,
      marginType,
    });

    out.push(
      finalizeAsterWalletPosition({
        asset: symbolToAsset(pos.symbol),
        side: parsed.side,
        size: parsed.size,
        entryPrice,
        unrealizedPnl: parseFloat(pos.unRealizedProfit ?? '0'),
        liquidationPrice: Number.isFinite(liq) && liq > 0 ? liq : undefined,
        marginUsed,
        marginType,
        leverage,
        markPrice: Number.isFinite(mark) && mark > 0 ? mark : undefined,
        notionalValue: notional > 0 ? notional : undefined,
        breakEvenPrice:
          Number.isFinite(breakEven) && breakEven > 0 ? breakEven : undefined,
        positionUpdatedMs: pos.updateTime > 0 ? pos.updateTime : undefined,
        symbol: pos.symbol,
      }),
    );
  }
  return out;
}

type AsterOpenOrderRaw = {
  orderId: number;
  symbol: string;
  status: string;
  price: string;
  origQty: string;
  executedQty: string;
  type: string;
  reduceOnly: boolean;
  side: 'BUY' | 'SELL';
  stopPrice: string;
  time: number;
};

export type AsterOpenOrder = {
  orderId: number;
  symbol: string;
  status: string;
  price: number;
  origQty: number;
  executedQty: number;
  type: string;
  reduceOnly: boolean;
  side: 'BUY' | 'SELL';
  stopPrice?: number;
  time: number;
};

function parseAsterOpenOrder(raw: AsterOpenOrderRaw): AsterOpenOrder {
  const price = parseFloat(raw.price);
  const origQty = parseFloat(raw.origQty);
  const executedQty = parseFloat(raw.executedQty);
  const stop = parseFloat(raw.stopPrice);
  return {
    orderId: raw.orderId,
    symbol: raw.symbol,
    status: raw.status,
    price: Number.isFinite(price) ? price : 0,
    origQty: Number.isFinite(origQty) ? origQty : 0,
    executedQty: Number.isFinite(executedQty) ? executedQty : 0,
    type: raw.type,
    reduceOnly: raw.reduceOnly,
    side: raw.side,
    stopPrice: Number.isFinite(stop) && stop > 0 ? stop : undefined,
    time: raw.time,
  };
}

export async function fetchAsterOpenOrders(creds: AsterCredentials): Promise<AsterOpenOrder[]> {
  const rows = await signedGet<AsterOpenOrderRaw[]>(creds, '/fapi/v3/openOrders');
  return rows.map(parseAsterOpenOrder);
}

export function msToIsoTime(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}
