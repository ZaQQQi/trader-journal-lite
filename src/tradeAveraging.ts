import {
  type Trade,
  type TradeInput,
  type EntryLeg,
  isTradeOpen,
  roundSize,
  calcPositionValue,
} from '@/types';

export function openPositionKey(
  t: Pick<Trade, 'market' | 'instrumentType' | 'asset' | 'venue' | 'dex' | 'side'>,
): string {
  const venue = (t.venue || t.dex || '').trim().toLowerCase();
  return `${t.market}|${t.instrumentType}|${t.asset.trim().toUpperCase()}|${t.side}|${venue}`;
}

export function findMatchingOpenTrade(trades: Trade[], input: TradeInput): Trade | undefined {
  if (input.exitPrice != null || input.size <= 0 || input.entryPrice <= 0) return undefined;
  const key = openPositionKey(input);
  return trades.find((t) => isTradeOpen(t) && openPositionKey(t) === key);
}

function roundPrice(price: number): number {
  if (price >= 1000) return Math.round(price * 100) / 100;
  if (price >= 1) return Math.round(price * 1e4) / 1e4;
  return Math.round(price * 1e6) / 1e6;
}

function bootstrapLegs(trade: Trade): EntryLeg[] {
  if (trade.entryLegs != null && trade.entryLegs.length > 0) {
    return trade.entryLegs.map((leg) => ({ ...leg }));
  }
  return [
    {
      date: trade.entryDate,
      price: trade.entryPrice,
      size: trade.size,
      fee: trade.fee,
    },
  ];
}

function formatLegsNote(legs: EntryLeg[]): string {
  const lines = legs.map(
    (leg) => `${leg.date} @ ${roundPrice(leg.price)} (+${formatSizeInput(leg.size)})`,
  );
  return `Усреднения: ${lines.join('; ')}`;
}

function formatSizeInput(size: number): string {
  const s = String(roundSize(size));
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

function resolveIncomingNotional(input: TradeInput): number {
  const fromMargin = calcPositionValue(input.margin, input.leverage);
  if (fromMargin != null && fromMargin > 0) return fromMargin;
  if (input.quoteVolume != null && input.quoteVolume > 0) return input.quoteVolume;
  return input.size * input.entryPrice;
}

function resolveExistingNotional(trade: Trade): number {
  const fromMargin = calcPositionValue(trade.margin, trade.leverage);
  if (fromMargin != null && fromMargin > 0) return fromMargin;
  if (trade.quoteVolume != null && trade.quoteVolume > 0) return trade.quoteVolume;
  return trade.size * trade.entryPrice;
}

export function averageIntoOpenTrade(existing: Trade, incoming: TradeInput): Trade {
  const totalSize = existing.size + incoming.size;
  const avgEntry =
    (existing.entryPrice * existing.size + incoming.entryPrice * incoming.size) / totalSize;

  const legs = bootstrapLegs(existing);
  legs.push({
    date: incoming.entryDate,
    price: incoming.entryPrice,
    size: incoming.size,
    fee: incoming.fee,
  });

  const fee = (existing.fee ?? 0) + (incoming.fee ?? 0);

  let margin = existing.margin;
  let leverage = existing.leverage;
  const m1 = existing.margin ?? 0;
  const m2 = incoming.margin ?? 0;
  if (m1 > 0 || m2 > 0) {
    margin = m1 + m2;
    const l1 = existing.leverage ?? 0;
    const l2 = incoming.leverage ?? 0;
    if (m1 > 0 && m2 > 0 && l1 > 0 && l2 > 0) {
      leverage = Math.round(((m1 * l1 + m2 * l2) / margin) * 10) / 10;
    } else if (l2 > 0) {
      leverage = l2;
    } else if (l1 > 0) {
      leverage = l1;
    }
  } else if (incoming.leverage != null) {
    leverage = incoming.leverage;
  }

  const quoteVolume = resolveExistingNotional(existing) + resolveIncomingNotional(incoming);
  const legsNote = formatLegsNote(legs);
  const baseNote = existing.note
    ?.split('\n')
    .filter((line) => !line.startsWith('Усреднения:'))
    .join('\n')
    .trim();

  return {
    ...existing,
    entryDate: existing.entryDate,
    entryPrice: roundPrice(avgEntry),
    size: roundSize(totalSize),
    margin: margin != null && margin > 0 ? margin : undefined,
    leverage,
    quoteVolume: quoteVolume > 0 ? Math.round(quoteVolume * 100) / 100 : undefined,
    fee: fee > 0 ? Math.round(fee * 100) / 100 : undefined,
    entryLegs: legs,
    note: [baseNote, legsNote].filter(Boolean).join('\n') || undefined,
  };
}

export function legCount(trade: Trade): number {
  return trade.entryLegs?.length ?? 1;
}
