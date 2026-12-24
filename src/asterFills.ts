import {
  type Trade,
  type TradeInput,
  type Market,
  type QuoteUnit,
  type TradeSide,
  migrateTrade,
  roundSize,
} from '@/types';
import type { AsterUserTrade } from '@/asterApi';
import { symbolToAsset, msToIsoTime } from '@/asterApi';

export const ASTER_VENUE = 'Aster · Aster';

export type AsterFill = {
  time: string;
  asset: string;
  market: Market;
  side: TradeSide;
  isClose: boolean;
  price: number;
  size: number;
  quoteVolume: number;
  fee: number;
  closedPnl?: number;
  quoteUnit: QuoteUnit;
  venue: string;
};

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

function openClosedPnlFromFee(fee: number): number {
  return -Math.abs(fee);
}

function addToBook(book: PositionBook, fill: AsterFill): void {
  const quote = fill.quoteVolume;
  if (book.size <= SIZE_EPS) {
    book.size = fill.size;
    book.avgEntry = fill.price;
    book.entryTime = fill.time;
    book.openClosedPnl = openClosedPnlFromFee(fill.fee);
    book.openFees = fill.fee;
    book.quoteVolume = quote;
    return;
  }
  book.avgEntry = (book.avgEntry * book.size + fill.price * fill.size) / (book.size + fill.size);
  book.size += fill.size;
  book.openClosedPnl += openClosedPnlFromFee(fill.fee);
  book.openFees += fill.fee;
  book.quoteVolume += quote;
}

function reduceBook(book: PositionBook, closeSize: number) {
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
  if (book.size <= SIZE_EPS) Object.assign(book, emptyBook());
  return slice;
}

function positionKey(fill: AsterFill): string {
  return `${fill.asset}|${fill.side}|${fill.quoteUnit}|${fill.market}`;
}

function createClosedTrade(
  fill: AsterFill,
  entryTime: string,
  entryPrice: number,
  openFee: number,
  realizedPnl?: number,
  closeFillPnl?: number,
): Trade {
  const input: TradeInput = {
    market: fill.market,
    instrumentType: 'perp',
    asset: fill.asset,
    venue: fill.venue,
    dex: fill.venue,
    side: fill.side,
    entryDate: entryTime.slice(0, 10),
    entryPrice,
    exitDate: fill.time.slice(0, 10),
    exitPrice: fill.price,
    size: fill.size,
    quoteVolume: fill.quoteVolume,
    quoteUnit: fill.quoteUnit,
    fee: openFee + fill.fee,
    realizedPnl,
    closeFillPnl,
  };
  return migrateTrade({ ...input, id: crypto.randomUUID() });
}

function createOpenTrade(
  book: PositionBook,
  side: TradeSide,
  asset: string,
  market: Market,
): Trade | null {
  if (book.size <= SIZE_EPS) return null;
  return migrateTrade({
    id: crypto.randomUUID(),
    market,
    instrumentType: 'perp',
    asset,
    venue: ASTER_VENUE,
    dex: ASTER_VENUE,
    side,
    entryDate: book.entryTime.slice(0, 10),
    entryPrice: book.avgEntry,
    size: roundSize(book.size),
    quoteVolume: book.quoteVolume,
    quoteUnit: 'usdt',
    fee: book.openFees,
  });
}

function processClose(book: PositionBook, fill: AsterFill): Trade[] {
  const trades: Trade[] = [];
  let remaining = fill.size;

  while (remaining > SIZE_EPS) {
    if (book.size <= SIZE_EPS) {
      const entryPrice =
        fill.side === 'long'
          ? fill.price - (fill.closedPnl ?? 0) / fill.size
          : fill.price + (fill.closedPnl ?? 0) / fill.size;
      trades.push(
        createClosedTrade(fill, fill.time, entryPrice, 0, fill.closedPnl, fill.closedPnl),
      );
      remaining = 0;
      break;
    }

    const closeSize = Math.min(remaining, book.size);
    const fillRatio = closeSize / fill.size;
    const slice = reduceBook(book, closeSize);
    const closeFillPnl = (fill.closedPnl ?? 0) * fillRatio;
    const realizedPnl = closeFillPnl + slice.openClosedPnl;
    trades.push(
      createClosedTrade(
        {
          ...fill,
          size: closeSize,
          fee: fill.fee * fillRatio,
          quoteVolume: fill.quoteVolume * fillRatio,
        },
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

type ParsedAsterFill = AsterFill & { symbol: string };

function parseAsterTrade(
  trade: AsterUserTrade,
  isClose: boolean,
  side: TradeSide,
): ParsedAsterFill | null {
  const price = parseFloat(trade.price);
  const size = parseFloat(trade.qty);
  const fee = Math.abs(parseFloat(trade.commission ?? '0'));
  const closedPnl = parseFloat(trade.realizedPnl ?? '0');
  if (!Number.isFinite(price) || !Number.isFinite(size) || price <= 0 || size <= 0) return null;

  const asset = symbolToAsset(trade.symbol);
  return {
    time: msToIsoTime(trade.time),
    asset,
    market: 'crypto',
    side,
    isClose,
    price,
    size,
    quoteVolume: parseFloat(trade.quoteQty ?? '0') || price * size,
    fee: Number.isFinite(fee) ? fee : 0,
    closedPnl: Number.isFinite(closedPnl) ? closedPnl : 0,
    quoteUnit: 'usdt',
    venue: ASTER_VENUE,
    symbol: trade.symbol,
  };
}

function classifyAsterTrade(
  trade: AsterUserTrade,
  signedQty: number,
): { side: TradeSide; isClose: boolean; newSignedQty: number } {
  const qty = parseFloat(trade.qty);
  const delta = trade.side === 'BUY' ? qty : -qty;

  if (trade.positionSide === 'LONG') {
    return { side: 'long', isClose: trade.side === 'SELL', newSignedQty: signedQty + delta };
  }
  if (trade.positionSide === 'SHORT') {
    return { side: 'short', isClose: trade.side === 'BUY', newSignedQty: signedQty - delta };
  }

  const newSignedQty = signedQty + delta;
  if (Math.abs(signedQty) <= SIZE_EPS) {
    return { side: delta >= 0 ? 'long' : 'short', isClose: false, newSignedQty };
  }
  if (signedQty > 0) {
    return { side: 'long', isClose: delta < 0, newSignedQty };
  }
  return { side: 'short', isClose: delta > 0, newSignedQty };
}

export function asterTradesToFills(trades: AsterUserTrade[]): AsterFill[] {
  const bySymbol = new Map<string, AsterUserTrade[]>();
  for (const t of trades) {
    if (!bySymbol.has(t.symbol)) bySymbol.set(t.symbol, []);
    bySymbol.get(t.symbol)!.push(t);
  }

  const fills: AsterFill[] = [];
  for (const [, symbolTrades] of bySymbol) {
    const sorted = [...symbolTrades].sort((a, b) => a.time - b.time);
    let signedQty = 0;

    for (const trade of sorted) {
      const { side, isClose, newSignedQty } = classifyAsterTrade(trade, signedQty);
      signedQty = newSignedQty;
      const fill = parseAsterTrade(trade, isClose, side);
      if (fill) fills.push(fill);
    }
  }

  return fills.sort((a, b) => a.time.localeCompare(b.time));
}

export function aggregateAsterFills(fills: AsterFill[]): Trade[] {
  const books = new Map<string, PositionBook>();
  const trades: Trade[] = [];

  for (const fill of fills) {
    const key = positionKey(fill);
    if (!books.has(key)) books.set(key, emptyBook());
    const book = books.get(key)!;

    if (!fill.isClose) {
      addToBook(book, fill);
      continue;
    }
    trades.push(...processClose(book, fill));
  }

  for (const [key, book] of books) {
    if (book.size <= SIZE_EPS) continue;
    const [asset, side] = key.split('|') as [string, TradeSide];
    const openTrade = createOpenTrade(book, side, asset, 'crypto');
    if (openTrade) trades.push(openTrade);
  }

  return trades;
}

export function isAsterTrade(trade: Trade): boolean {
  const venue = (trade.venue || trade.dex || '').toLowerCase();
  if (venue.includes('aster')) return true;
  return (trade.note ?? '').toLowerCase().includes('aster');
}
