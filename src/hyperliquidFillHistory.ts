import type { Market, TradeSide } from '@/types';
import {
  fetchAllUserFills,
  loadHyperliquidMeta,
  msToIsoTime,
  resolveHlCoinName,
  type HlUserFill,
} from '@/hyperliquidApi';
import {
  cleanAsset,
  deriveEntryFromClose,
  inferMarket,
  splitHyperliquidFill,
} from '@/hyperliquidFills';

export type HlFillHistoryRow = {
  id: string;
  time: number;
  timeIso: string;
  asset: string;
  market: Market;
  dir: string;
  side: TradeSide;
  isClose: boolean;
  isSpot: boolean;
  price: number;
  entryPrice: number;
  size: number;
  notional: number;
  fee: number;
  closedPnl: number | null;
  hash?: string;
  startPosition?: number;
  dex?: string;
  walletAddress: string;
};

const SIZE_EPS = 1e-10;

type PositionBook = { size: number; avgEntry: number };

function positionBookKey(row: Pick<HlFillHistoryRow, 'walletAddress' | 'asset' | 'side' | 'isSpot'>): string {
  return `${row.walletAddress}|${row.asset}|${row.side}|${row.isSpot ? 'spot' : 'perp'}`;
}

function attachEntryPrices(rows: HlFillHistoryRow[]): HlFillHistoryRow[] {
  const books = new Map<string, PositionBook>();
  const chronological = [...rows].sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));

  return chronological.map((row) => {
    const key = positionBookKey(row);
    if (!books.has(key)) books.set(key, { size: 0, avgEntry: 0 });
    const book = books.get(key)!;

    let entryPrice: number;
    if (!row.isClose) {
      entryPrice = row.price;
      if (book.size <= SIZE_EPS) {
        book.size = row.size;
        book.avgEntry = row.price;
      } else {
        book.avgEntry = (book.avgEntry * book.size + row.price * row.size) / (book.size + row.size);
        book.size += row.size;
      }
    } else {
      entryPrice =
        book.size > SIZE_EPS
          ? book.avgEntry
          : deriveEntryFromClose(row.side, row.price, row.size, row.closedPnl ?? 0, row.fee);
      const closeSize = Math.min(row.size, book.size);
      if (closeSize > SIZE_EPS) {
        book.size -= closeSize;
        if (book.size <= SIZE_EPS) {
          book.size = 0;
          book.avgEntry = 0;
        }
      }
    }

    return { ...row, entryPrice };
  });
}

function parseFee(raw: string | undefined): number {
  const fee = Math.abs(parseFloat(raw ?? '0'));
  return Number.isFinite(fee) ? fee : 0;
}

export function rowsFromApiFill(
  fill: HlUserFill,
  rawCoin: string,
  wallet: string,
): HlFillHistoryRow[] {
  const price = parseFloat(fill.px);
  const size = parseFloat(fill.sz);
  if (!Number.isFinite(price) || !Number.isFinite(size) || price <= 0 || size <= 0) return [];
  if (!fill.dir?.trim()) return [];

  const rawStartPosition = parseFloat(fill.startPosition ?? '');
  const startPosition = Number.isFinite(rawStartPosition) ? rawStartPosition : 0;
  const closedRaw = parseFloat(fill.closedPnl ?? '');
  const closedPnl = Number.isFinite(closedRaw) ? closedRaw : null;

  const row: HlFillHistoryRow = {
    id: `${wallet}-${fill.tid ?? fill.time}-${fill.hash ?? fill.coin}`,
    time: fill.time,
    timeIso: msToIsoTime(fill.time),
    asset: cleanAsset(rawCoin),
    market: inferMarket(rawCoin),
    dir: fill.dir.trim(),
    side: 'long',
    isClose: false,
    isSpot: rawCoin.includes('/'),
    price,
    entryPrice: price,
    size,
    notional: price * size,
    fee: parseFee(fill.fee),
    closedPnl,
    hash: fill.hash,
    startPosition: Number.isFinite(rawStartPosition) ? rawStartPosition : undefined,
    dex: /\(xyz\)$/i.test(rawCoin) || /^xyz:/i.test(rawCoin) ? 'xyz' : 'main',
    walletAddress: wallet.toLowerCase(),
  };

  const legs = splitHyperliquidFill(fill.dir, size, row.fee, closedPnl, startPosition);
  return legs.map((leg) => ({
    ...row,
    id: legs.length === 1 ? row.id : `${row.id}-${leg.isClose ? 'close' : 'open'}`,
    side: leg.side,
    isClose: leg.isClose,
    size: leg.size,
    notional: price * leg.size,
    fee: leg.fee,
    closedPnl: leg.closedPnl,
  }));
}

export async function fetchHyperliquidFillHistory(
  wallet: string,
  options?: { maxFills?: number },
): Promise<HlFillHistoryRow[]> {
  const normalized = wallet.trim().toLowerCase();
  const [{ spotMeta, xyzAssets }, fills] = await Promise.all([
    loadHyperliquidMeta(),
    fetchAllUserFills(normalized, options?.maxFills ?? 2_000),
  ]);

  const rows: HlFillHistoryRow[] = [];
  for (const fill of fills) {
    const rawCoin = resolveHlCoinName(fill.coin, spotMeta, xyzAssets);
    rows.push(...rowsFromApiFill(fill, rawCoin, normalized));
  }
  return attachEntryPrices(rows).sort((a, b) => b.time - a.time);
}

export async function fetchHyperliquidFillHistoryMulti(
  wallets: string[],
  options?: { maxFills?: number },
): Promise<HlFillHistoryRow[]> {
  const normalized = [...new Set(wallets.map((w) => w.trim().toLowerCase()).filter(Boolean))];
  if (normalized.length === 0) return [];

  const batches = await Promise.all(
    normalized.map((wallet) => fetchHyperliquidFillHistory(wallet, options)),
  );
  return batches.flat().sort((a, b) => b.time - a.time);
}
