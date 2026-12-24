import {
  type Trade,
  type TradeInput,
  type Market,
  type QuoteUnit,
  type TradeSide,
  type InstrumentType,
  migrateTrade,
  roundSize,
} from '@/types';
import { inferMarketFromAsset, cleanHlAsset } from '@/inferAssetMarket';

export const HYPERLIQUID_VENUE = 'Hyperliquid · Hyperliquid';

export type HyperliquidFill = {
  time: string;
  asset: string;
  market: Market;
  side: TradeSide;
  isClose: boolean;
  isSpot: boolean;
  price: number;
  size: number;
  quoteVolume?: number;
  fee: number;
  closedPnl?: number;
  quoteUnit: QuoteUnit;
  venue: string;
};

export type HyperliquidSpotTransfer = {
  time: string;
  asset: string;
  /** Positive for tokens entering spot, negative for tokens leaving spot. */
  amount: number;
  /** USD value at transfer time when supplied by the ledger. */
  usdValue?: number;
};

type HlLedgerSpotTransferUpdate = {
  time?: unknown;
  delta?: {
    type?: unknown;
    token?: unknown;
    amount?: unknown;
    usdc?: unknown;
    usdcValue?: unknown;
    user?: unknown;
    destination?: unknown;
    sourceDex?: unknown;
    destinationDex?: unknown;
  };
};

export function spotTransfersFromLedgerUpdates(
  updates: unknown[],
  wallet: string,
): HyperliquidSpotTransfer[] {
  const owner = wallet.trim().toLowerCase();
  const out: HyperliquidSpotTransfer[] = [];
  for (const raw of updates) {
    if (!raw || typeof raw !== 'object') continue;
    const update = raw as HlLedgerSpotTransferUpdate;
    const delta = update.delta;
    if (!delta || typeof delta !== 'object') continue;
    const type = typeof delta.type === 'string' ? delta.type.toLowerCase() : '';
    if (!['send', 'spottransfer', 'internaltransfer'].includes(type)) continue;

    const from = typeof delta.user === 'string' ? delta.user.toLowerCase() : '';
    const to = typeof delta.destination === 'string' ? delta.destination.toLowerCase() : '';
    const incoming = to === owner && from !== owner;
    const outgoing = from === owner && to !== owner;
    const isSpotTransfer =
      type === 'spottransfer' ||
      type === 'send' ||
      delta.sourceDex === 'spot' ||
      delta.destinationDex === 'spot';
    if ((!incoming && !outgoing) || !isSpotTransfer) continue;

    const token = typeof delta.token === 'string' ? cleanAsset(delta.token) : '';
    const amount = Math.abs(Number(delta.amount ?? delta.usdc ?? 0));
    const time = Number(update.time);
    const timeDate = new Date(time);
    if (
      !token ||
      ['USDC', 'USDT', 'USDH', 'USDE', 'DAI'].includes(token) ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      !Number.isFinite(timeDate.getTime())
    ) {
      continue;
    }
    const timeIso = timeDate.toISOString();
    const rawUsdValue = Number(delta.usdcValue);
    out.push({
      time: timeIso,
      asset: token,
      amount: incoming ? amount : -amount,
      ...(Number.isFinite(rawUsdValue) && rawUsdValue > 0 ? { usdValue: rawUsdValue } : {}),
    });
  }
  return out;
}

type PositionBook = {
  size: number;
  avgEntry: number;
  entryTime: string;
  openClosedPnl: number;
  openFees: number;
  quoteVolume: number;
};

const SIZE_EPS = 1e-10;

function emptyBook(): PositionBook {
  return { size: 0, avgEntry: 0, entryTime: '', openClosedPnl: 0, openFees: 0, quoteVolume: 0 };
}

function openClosedPnlFromFill(fill: HyperliquidFill): number {
  // Carry entry costs separately; exchange closedPnl is the close fill's gross PnL.
  return -Math.abs(fill.fee);
}

function addToBook(book: PositionBook, fill: HyperliquidFill): void {
  const quote = fill.quoteVolume ?? fill.price * fill.size;
  if (book.size <= SIZE_EPS) {
    book.size = fill.size;
    book.avgEntry = fill.price;
    book.entryTime = fill.time;
    book.openClosedPnl = openClosedPnlFromFill(fill);
    book.openFees = fill.fee;
    book.quoteVolume = quote;
    return;
  }

  book.avgEntry = (book.avgEntry * book.size + fill.price * fill.size) / (book.size + fill.size);
  book.size += fill.size;
  book.openClosedPnl += openClosedPnlFromFill(fill);
  book.openFees += fill.fee;
  book.quoteVolume += quote;
}

function reduceBook(
  book: PositionBook,
  closeSize: number,
): {
  avgEntry: number;
  entryTime: string;
  openClosedPnl: number;
  openFees: number;
} {
  const ratio = closeSize / book.size;
  const slice = {
    avgEntry: book.avgEntry,
    entryTime: book.entryTime,
    openClosedPnl: book.openClosedPnl * ratio,
    openFees: book.openFees * ratio,
  };
  book.size -= closeSize;
  book.openClosedPnl *= 1 - ratio;
  book.openFees *= 1 - ratio;
  book.quoteVolume *= 1 - ratio;
  if (book.size <= SIZE_EPS) {
    Object.assign(book, emptyBook());
  }
  return slice;
}

export function cleanAsset(raw: string): string {
  return cleanHlAsset(raw);
}

export function inferMarket(rawCoin: string): Market {
  return inferMarketFromAsset(rawCoin, { rawCoin });
}

export function parseHyperliquidDir(
  raw: string,
  startPosition = 0,
): { side: TradeSide | null; isClose: boolean; reversalTo?: TradeSide } {
  const v = raw.trim().toLowerCase();
  if (v === 'long > short') return { side: 'long', isClose: true, reversalTo: 'short' };
  if (v === 'short > long') return { side: 'short', isClose: true, reversalTo: 'long' };
  if (v.startsWith('liquidated')) {
    if (/\blong\b/.test(v)) return { side: 'long', isClose: true };
    if (/\bshort\b/.test(v)) return { side: 'short', isClose: true };
    return {
      side: startPosition > 0 ? 'long' : startPosition < 0 ? 'short' : null,
      isClose: true,
    };
  }
  if (v.startsWith('settlement')) {
    return {
      side: startPosition > 0 ? 'long' : startPosition < 0 ? 'short' : null,
      isClose: true,
    };
  }
  if (v.startsWith('open long') || v === 'buy') return { side: 'long', isClose: false };
  if (v.startsWith('close long') || v === 'sell') return { side: 'long', isClose: true };
  if (v.startsWith('open short')) return { side: 'short', isClose: false };
  if (v.startsWith('close short')) return { side: 'short', isClose: true };
  return { side: 'long', isClose: false };
}

export type HyperliquidFillLeg = {
  side: TradeSide;
  isClose: boolean;
  size: number;
  fee: number;
  closedPnl: number | null;
};

export function splitHyperliquidFill(
  dir: string,
  size: number,
  fee: number,
  closedPnl: number | null,
  startPosition: number,
): HyperliquidFillLeg[] {
  const parsed = parseHyperliquidDir(dir, startPosition);
  if (!parsed.side) return [];
  if (!parsed.reversalTo) {
    return [{ side: parsed.side, isClose: parsed.isClose, size, fee, closedPnl }];
  }

  const closeSize = Math.min(size, Math.abs(startPosition));
  if (closeSize <= SIZE_EPS) {
    return [{ side: parsed.reversalTo, isClose: false, size, fee, closedPnl: null }];
  }

  const openSize = size - closeSize;
  const closeFee = fee * (closeSize / size);
  const closeLeg: HyperliquidFillLeg = {
    side: parsed.side,
    isClose: true,
    size: closeSize,
    fee: openSize > SIZE_EPS ? closeFee : fee,
    closedPnl,
  };
  if (openSize <= SIZE_EPS) return [closeLeg];

  return [
    closeLeg,
    {
      side: parsed.reversalTo,
      isClose: false,
      size: openSize,
      fee: fee - closeFee,
      closedPnl: null,
    },
  ];
}

export function deriveEntryFromClose(
  side: TradeSide,
  exitPrice: number,
  size: number,
  closedPnl: number,
  fee = 0,
): number {
  if (size <= 0) return exitPrice;
  const pnlPerUnit = (closedPnl + fee) / size;
  return side === 'long' ? exitPrice - pnlPerUnit : exitPrice + pnlPerUnit;
}

function positionKey(fill: HyperliquidFill): string {
  const kind = fill.isSpot ? 'spot' : 'perp';
  const quoteUnit = fill.isSpot ? 'usd' : fill.quoteUnit;
  return `${fill.asset}|${fill.side}|${quoteUnit}|${fill.market}|${kind}`;
}

function spotTransferKey(transfer: HyperliquidSpotTransfer): string {
  return `${cleanAsset(transfer.asset)}|long|usd|crypto|spot`;
}

function applySpotTransfer(book: PositionBook, transfer: HyperliquidSpotTransfer): void {
  const amount = Math.abs(transfer.amount);
  if (amount <= SIZE_EPS) return;

  if (transfer.amount > 0) {
    if (
      book.size <= SIZE_EPS &&
      !(transfer.usdValue != null && Number.isFinite(transfer.usdValue) && transfer.usdValue > 0)
    ) {
      return;
    }
    const transferEntry = transfer.usdValue != null && transfer.usdValue > 0
      ? transfer.usdValue / amount
      : book.avgEntry;
    if (book.size <= SIZE_EPS) {
      book.size = amount;
      book.avgEntry = transferEntry;
      book.entryTime = transfer.time;
      book.openClosedPnl = 0;
      book.openFees = 0;
      book.quoteVolume = transfer.usdValue ?? 0;
      return;
    }

    book.avgEntry =
      (book.avgEntry * book.size + transferEntry * amount) / (book.size + amount);
    book.size += amount;
    book.quoteVolume += transfer.usdValue ?? transferEntry * amount;
    return;
  }

  const closeSize = Math.min(amount, book.size);
  if (closeSize > SIZE_EPS) reduceBook(book, closeSize);
}

function createClosedTradeFromFill(
  fill: HyperliquidFill,
  entryTime: string,
  entryPrice: number,
  openFee: number,
  realizedPnl?: number,
  closeFillPnl?: number,
): Trade {
  const fees = openFee + fill.fee;
  const input: TradeInput = {
    market: fill.market,
    instrumentType: fill.isSpot ? 'spot' : 'perp',
    asset: fill.asset,
    venue: fill.venue,
    dex: fill.venue,
    side: fill.side,
    entryDate: entryTime.slice(0, 10),
    entryAt: entryTime,
    entryPrice,
    exitDate: fill.time.slice(0, 10),
    exitAt: fill.time,
    exitPrice: fill.price,
    size: fill.size,
    quoteVolume: fill.quoteVolume ?? fill.price * fill.size,
    quoteUnit: fill.quoteUnit,
    fee: fees,
    fees,
    feesOpen: openFee,
    feesClose: fill.fee,
    funding: fill.isSpot ? 0 : undefined,
    realizedPnl,
    closeFillPnl,
  };
  return migrateTrade({ ...input, id: crypto.randomUUID() });
}

function createOpenTradeFromBook(
  book: PositionBook,
  side: TradeSide,
  asset: string,
  market: Market,
  venue: string,
  quoteUnit: QuoteUnit,
  instrumentType: InstrumentType,
): Trade | null {
  if (book.size <= SIZE_EPS) return null;

  return migrateTrade({
    id: crypto.randomUUID(),
    market,
    instrumentType,
    asset,
    venue,
    dex: venue,
    side,
    entryDate: book.entryTime.slice(0, 10),
    entryAt: book.entryTime,
    entryPrice: book.avgEntry,
    size: roundSize(book.size),
    quoteVolume: book.quoteVolume,
    quoteUnit,
    fee: book.openFees,
    fees: book.openFees,
    feesOpen: book.openFees,
    feesClose: 0,
    funding: instrumentType === 'spot' ? 0 : undefined,
  });
}

function processPositionClose(book: PositionBook, fill: HyperliquidFill): Trade[] {
  const trades: Trade[] = [];
  let remaining = fill.size;

  while (remaining > SIZE_EPS) {
    if (book.size <= SIZE_EPS) {
      const entryPrice = deriveEntryFromClose(
        fill.side,
        fill.price,
        remaining,
        (fill.closedPnl ?? 0) * (remaining / fill.size),
        fill.fee * (remaining / fill.size),
      );
      const orphanFill: HyperliquidFill = {
        ...fill,
        size: remaining,
        fee: fill.fee * (remaining / fill.size),
        closedPnl: fill.closedPnl != null ? fill.closedPnl * (remaining / fill.size) : undefined,
        quoteVolume:
          fill.quoteVolume != null ? fill.quoteVolume * (remaining / fill.size) : undefined,
      };
      trades.push(
        createClosedTradeFromFill(orphanFill, fill.time, entryPrice, 0, orphanFill.closedPnl),
      );
      break;
    }

    const closeSize = Math.min(remaining, book.size);
    const fillRatio = closeSize / fill.size;
    const slice = reduceBook(book, closeSize);
    const closeFillPnl = (fill.closedPnl ?? 0) * fillRatio;
    const realizedPnl = closeFillPnl + slice.openClosedPnl;
    const matchedFill: HyperliquidFill = {
      ...fill,
      size: closeSize,
      fee: fill.fee * fillRatio,
      quoteVolume: fill.quoteVolume != null ? fill.quoteVolume * fillRatio : undefined,
    };
    trades.push(
      createClosedTradeFromFill(
        matchedFill,
        slice.entryTime,
        slice.avgEntry,
        slice.openFees,
        realizedPnl,
        closeFillPnl,
      ),
    );
    remaining -= closeSize;
  }

  return trades;
}

function processSpotClose(book: PositionBook, fill: HyperliquidFill): Trade {
  if (book.size <= SIZE_EPS) {
    const entryPrice = deriveEntryFromClose(
      fill.side,
      fill.price,
      fill.size,
      fill.closedPnl ?? 0,
      fill.fee,
    );
    return createClosedTradeFromFill(fill, fill.time, entryPrice, 0, fill.closedPnl);
  }

  const closeSize = Math.min(fill.size, book.size);
  const fillRatio = closeSize / fill.size;
  const slice = reduceBook(book, closeSize);
  const closeFillPnl = (fill.price - slice.avgEntry) * closeSize;
  const realizedPnl = closeFillPnl + slice.openClosedPnl;
  const matchedFill: HyperliquidFill = {
    ...fill,
    size: closeSize,
    fee: fill.fee * fillRatio,
    quoteVolume: fill.quoteVolume != null ? fill.quoteVolume * fillRatio : undefined,
  };
  return createClosedTradeFromFill(
    matchedFill,
    slice.entryTime,
    slice.avgEntry,
    slice.openFees,
    realizedPnl,
    closeFillPnl,
  );
}

export function aggregateHyperliquidFills(
  fills: HyperliquidFill[],
  spotTransfers: HyperliquidSpotTransfer[] = [],
): Trade[] {
  const books = new Map<string, PositionBook>();
  const trades: Trade[] = [];

  const sorted = [
    ...fills.map((fill) => ({ time: fill.time, fill })),
    ...spotTransfers.map((transfer) => ({ time: transfer.time, transfer })),
  ].sort((a, b) => a.time.localeCompare(b.time));

  for (const event of sorted) {
    if ('transfer' in event) {
      const key = spotTransferKey(event.transfer);
      if (!books.has(key)) books.set(key, emptyBook());
      applySpotTransfer(books.get(key)!, event.transfer);
      continue;
    }
    const fill = event.fill;
    const key = positionKey(fill);
    if (!books.has(key)) books.set(key, emptyBook());
    const book = books.get(key)!;

    if (fill.isSpot) {
      if (!fill.isClose) {
        addToBook(book, fill);
      } else {
        trades.push(processSpotClose(book, fill));
      }
      continue;
    }

    if (!fill.isClose) {
      addToBook(book, fill);
      continue;
    }

    trades.push(...processPositionClose(book, fill));
  }

  for (const [key, book] of books) {
    if (book.size <= SIZE_EPS) continue;
    const [asset, side, quoteUnit, market, kind] = key.split('|') as [
      string,
      TradeSide,
      QuoteUnit,
      Market,
      string,
    ];
    if (kind === 'spot') continue;
    const openTrade = createOpenTradeFromBook(
      book,
      side,
      asset,
      market,
      HYPERLIQUID_VENUE,
      quoteUnit,
      'perp',
    );
    if (openTrade) trades.push(openTrade);
  }

  return trades;
}

export function isHyperliquidTrade(trade: Trade): boolean {
  const venue = (trade.venue || trade.dex || '').toLowerCase();
  if (venue.includes('hyperliquid')) return true;
  if (venue === 'hyper' || venue.startsWith('hyper ·') || venue.startsWith('hyper ')) return true;
  return false;
}
