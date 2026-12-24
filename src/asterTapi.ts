import { apiGet } from '@/apiClient';
import type { TradeSide } from '@/types';
import {
  symbolToAsset,
  type AsterUserTrade,
  type AsterWalletPosition,
} from '@/asterApi';

const ASTER_TAPI_PROXY = '/api/aster/tapi';
/** Direct URL kept for docs/tests only — renderer must not hit it (CORS spam in Desktop). */
export const ASTER_TAPI_DIRECT_URL = 'https://tapi.asterdex.com/info';

const GENESIS_MS = 1_772_678_119_418;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_HISTORY_MS = 180 * 24 * 60 * 60 * 1000;

let tapiErrorLogged = false;

type TapiPositionRow = {
  symbol: string;
  positionAmount?: string;
  entryPrice?: string;
  unrealizedProfit?: string;
  notionalValue?: string;
  markPrice?: string;
  leverage?: number;
  liquidationPrice?: string;
  positionSide?: 'BOTH' | 'LONG' | 'SHORT';
  marginValue?: string;
};

type TapiBalanceResult = {
  address: string;
  accountPrivacy?: string;
  perpAssets?: Array<{ asset: string; walletBalance: number | string }>;
  positions?: Array<{ tradingProduct: string; positions: TapiPositionRow[] }>;
};

type TapiFillRow = {
  symbol: string;
  side: 'BUY' | 'SELL';
  price: string;
  qty: string;
  time: number;
};

type TapiFillsResult = {
  address: string;
  accountPrivacy?: string;
  startTime?: number;
  endTime?: number;
  fills?: TapiFillRow[];
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postTapi<T>(method: string, params: unknown[]): Promise<T> {
  // Always go through local proxy — direct tapi.asterdex.com is blocked by CORS in Desktop.
  const payload = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
  let lastError: unknown;
  const { apiAuthHeaders } = await import('@/apiClient');
  const proxyHeaders = await apiAuthHeaders({ 'Content-Type': 'application/json' });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(ASTER_TAPI_PROXY, {
        method: 'POST',
        headers: proxyHeaders,
        body: payload,
      });
      if (!res.ok) throw new Error(`Aster tapi proxy: ${res.status}`);
      const json = (await res.json()) as { result?: T; error?: { message?: string } };
      if (json.error?.message) throw new Error(json.error.message);
      if (json.result == null) throw new Error('Aster tapi: empty result');
      return json.result;
    } catch (err) {
      lastError = err;
      if (attempt < 1) await sleep(300);
    }
  }

  if (!tapiErrorLogged) {
    tapiErrorLogged = true;
    console.warn(
      '[asterTapi] proxy /api/aster/tapi failed (logged once):',
      lastError instanceof Error ? lastError.message : lastError,
    );
  }

  throw lastError instanceof Error ? lastError : new Error('Aster tapi unavailable');
}

function parseNumericField(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

export function finalizeAsterWalletPosition(pos: AsterWalletPosition): AsterWalletPosition {
  // Mark from markPrice only — never treat notional÷size as entry (Aster notional is mark-based).
  const markPrice =
    pos.markPrice != null && pos.markPrice > 0
      ? pos.markPrice
      : pos.notionalValue != null && pos.size > 0
        ? pos.notionalValue / pos.size
        : undefined;

  let notionalValue = pos.notionalValue;
  if ((notionalValue == null || notionalValue <= 0) && markPrice != null && pos.size > 0) {
    notionalValue = markPrice * pos.size;
  }

  let marginUsed = pos.marginUsed;
  let leverage = pos.leverage;

  if ((leverage == null || leverage <= 0) && marginUsed != null && marginUsed > 0 && notionalValue != null && notionalValue > 0) {
    leverage = Math.max(1, Math.round(notionalValue / marginUsed));
  }
  if ((marginUsed == null || marginUsed <= 0) && leverage != null && leverage > 0 && notionalValue != null && notionalValue > 0) {
    marginUsed = notionalValue / leverage;
  }

  // Keep API entry as-is. Do NOT invent entry from mark / notional÷size
  // (that made journal show entry = mark when sizes are inconsistent).
  const entryPrice =
    Number.isFinite(pos.entryPrice) && pos.entryPrice > 0 ? pos.entryPrice : 0;

  const breakEvenPrice =
    pos.breakEvenPrice != null && pos.breakEvenPrice > 0 ? pos.breakEvenPrice : undefined;

  return {
    ...pos,
    entryPrice,
    markPrice,
    notionalValue,
    marginUsed,
    leverage,
    breakEvenPrice,
    marginType: pos.marginType,
    liquidationPrice:
      pos.liquidationPrice != null && pos.liquidationPrice > 0
        ? pos.liquidationPrice
        : undefined,
  };
}

function parsePositionSide(row: TapiPositionRow): { side: TradeSide; size: number } | null {
  const amt = parseFloat(row.positionAmount ?? '0');
  if (!Number.isFinite(amt) || Math.abs(amt) <= 1e-10) return null;

  if (row.positionSide === 'LONG') return { side: 'long', size: Math.abs(amt) };
  if (row.positionSide === 'SHORT') return { side: 'short', size: Math.abs(amt) };
  return { side: amt > 0 ? 'long' : 'short', size: Math.abs(amt) };
}

export function parseTapiBalancePositions(
  result: TapiBalanceResult,
  walletAddress?: string,
): AsterWalletPosition[] {
  const out: AsterWalletPosition[] = [];
  const groups = result.positions ?? [];

  for (const group of groups) {
    for (const row of group.positions ?? []) {
      const parsed = parsePositionSide(row);
      if (!parsed) continue;

      const entryFromApi = parseFloat(row.entryPrice ?? '0');
      const notional = parseFloat(row.notionalValue ?? '0');
      const mark = parseFloat(row.markPrice ?? '0');
      // Prefer true entryPrice only — mark/notional fallbacks are applied later via signed positionRisk.
      const entryPrice =
        Number.isFinite(entryFromApi) && entryFromApi > 0 ? entryFromApi : 0;

      const liq = parseNumericField(row.liquidationPrice);
      const margin = parseNumericField(row.marginValue);
      const levRaw = parseNumericField(row.leverage);

      out.push(
        finalizeAsterWalletPosition({
          asset: symbolToAsset(row.symbol),
          side: parsed.side,
          size: parsed.size,
          entryPrice,
          unrealizedPnl: parseFloat(row.unrealizedProfit ?? '0'),
          liquidationPrice: liq > 0 ? liq : undefined,
          marginUsed: margin > 0 ? margin : undefined,
          leverage: levRaw > 0 ? Math.round(levRaw) : undefined,
          markPrice: mark > 0 ? mark : undefined,
          notionalValue: notional > 0 ? notional : undefined,
          symbol: row.symbol,
          walletAddress,
        }),
      );
    }
  }

  return out;
}

export type AsterPublicBalance = {
  address: string;
  accountPrivacy: string;
  perpWalletUsd: number;
  positions: AsterWalletPosition[];
};

async function fetchBalanceViaLocalApi(normalized: string): Promise<TapiBalanceResult | null> {
  try {
    const res = await apiGet(`/api/aster/balance?address=${encodeURIComponent(normalized)}`);
    if (res.status === 404) return null;
    if (!res.ok) {
      if (res.status >= 500) return null;
      const body = await res.text().catch(() => '');
      throw new Error(body || `Aster balance API: ${res.status}`);
    }
    return (await res.json()) as TapiBalanceResult;
  } catch (err) {
    if (err instanceof Error && err.message.includes('Aster balance API')) throw err;
    return null;
  }
}

export async function fetchAsterPublicBalance(address: string): Promise<AsterPublicBalance> {
  const normalized = address.trim().toLowerCase();
  const viaApi = await fetchBalanceViaLocalApi(normalized);
  const result =
    viaApi ?? (await postTapi<TapiBalanceResult>('aster_getBalance', [normalized, 'latest']));

  if (result.accountPrivacy === 'enabled') {
    return {
      address: normalized,
      accountPrivacy: 'enabled',
      perpWalletUsd: 0,
      positions: [],
    };
  }

  let perpWalletUsd = 0;
  for (const row of result.perpAssets ?? []) {
    const v = parseFloat(String(row.walletBalance ?? '0'));
    if (Number.isFinite(v)) perpWalletUsd += v;
  }

  return {
    address: normalized,
    accountPrivacy: result.accountPrivacy ?? 'disabled',
    perpWalletUsd,
    positions: parseTapiBalancePositions(result, normalized),
  };
}

export function tapiFillsToUserTrades(fills: TapiFillRow[]): AsterUserTrade[] {
  return fills.map((fill, idx) => {
    const price = fill.price;
    const qty = fill.qty;
    const px = parseFloat(price);
    const q = parseFloat(qty);
    return {
      id: fill.time * 10_000 + idx,
      symbol: fill.symbol,
      side: fill.side,
      positionSide: 'BOTH',
      price,
      qty,
      quoteQty: String(Number.isFinite(px) && Number.isFinite(q) ? px * q : 0),
      commission: '0',
      commissionAsset: 'USDT',
      realizedPnl: '0',
      time: fill.time,
    };
  });
}

export async function fetchAsterPublicUserFillsWindow(
  address: string,
  fromMs: number,
  toMs: number,
): Promise<TapiFillRow[]> {
  const normalized = address.trim().toLowerCase();
  const result = await postTapi<TapiFillsResult>('aster_userFills', [
    normalized,
    null,
    fromMs,
    toMs,
    'latest',
  ]);
  if (result.accountPrivacy === 'enabled') return [];
  return result.fills ?? [];
}

export async function fetchAllAsterPublicUserTrades(
  address: string,
  historyMs = DEFAULT_HISTORY_MS,
): Promise<AsterUserTrade[]> {
  const endMs = Date.now();
  const startMs = Math.max(GENESIS_MS, endMs - historyMs);
  const all: TapiFillRow[] = [];

  let windowStart = startMs;
  while (windowStart < endMs) {
    const windowEnd = Math.min(windowStart + WEEK_MS - 1, endMs);
    const batch = await fetchAsterPublicUserFillsWindow(address, windowStart, windowEnd);
    all.push(...batch);
    windowStart = windowEnd + 1;
  }

  const byKey = new Map<string, TapiFillRow>();
  for (const fill of all) {
    byKey.set(`${fill.time}-${fill.symbol}-${fill.side}-${fill.qty}-${fill.price}`, fill);
  }
  return tapiFillsToUserTrades([...byKey.values()].sort((a, b) => a.time - b.time));
}
