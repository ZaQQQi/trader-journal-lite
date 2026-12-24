import { cleanHlAsset } from './cleanHlAsset.ts';

export type OpenPositionSide = 'long' | 'short';
export type LivePositionSource = 'hyperliquid' | 'aster';

export type JournalOpenTradeLike = {
  id: string;
  asset: string;
  side: OpenPositionSide;
  exitPrice?: number;
  venue?: string;
  dex?: string;
  hlDex?: string;
  market?: string;
  walletAddress?: string;
  exchangeUnrealizedPnl?: number;
};

export type LivePositionLike = {
  asset: string;
  side: OpenPositionSide;
  source: LivePositionSource;
  dex?: string;
  walletAddress?: string;
  unrealizedPnl: number;
};

export type JournalOpenPositionSet<
  TTrade extends JournalOpenTradeLike,
  TLive extends LivePositionLike,
> = {
  livePositions: Array<{
    key: string;
    position: TLive;
    matchedTrades: TTrade[];
  }>;
  journalTrades: TTrade[];
  count: number;
  unrealizedPnl: number;
};

function normalizedWallet(address?: string): string {
  return address?.trim().toLowerCase() ?? '';
}

function normalizedAsset(asset: string, source: LivePositionSource): string {
  return source === 'hyperliquid' ? cleanHlAsset(asset) : asset.trim().toUpperCase();
}

function sourceFromTrade(trade: JournalOpenTradeLike): LivePositionSource | null {
  const venue = `${trade.venue ?? ''} ${trade.dex ?? ''}`.toLowerCase();
  if (venue.includes('aster')) return 'aster';
  if (venue.includes('hyper') || trade.hlDex != null) return 'hyperliquid';
  return null;
}

function dexFromTrade(trade: JournalOpenTradeLike, source: LivePositionSource): string {
  if (source === 'aster') return 'aster';
  const specified = trade.hlDex ?? trade.dex;
  if (specified === 'main' || specified === 'xyz') return specified;
  if (/xyz/i.test(`${trade.venue ?? ''} ${trade.dex ?? ''}`)) return 'xyz';
  return trade.market === 'crypto' || !trade.market ? 'main' : 'xyz';
}

function liveKey(position: LivePositionLike): string {
  const dex = position.source === 'aster' ? 'aster' : (position.dex || 'main').toLowerCase();
  return [
    position.source,
    normalizedWallet(position.walletAddress) || '*',
    dex,
    normalizedAsset(position.asset, position.source),
    position.side,
  ].join('|');
}

function tradeKey(trade: JournalOpenTradeLike, source: LivePositionSource): string {
  return [
    source,
    normalizedWallet(trade.walletAddress) || '*',
    dexFromTrade(trade, source),
    normalizedAsset(trade.asset, source),
    trade.side,
  ].join('|');
}

function samePositionWithoutWallet(
  trade: JournalOpenTradeLike,
  source: LivePositionSource,
  live: LivePositionLike,
): boolean {
  return live.source === source &&
    (source === 'aster' || (live.dex || 'main').toLowerCase() === dexFromTrade(trade, source)) &&
    normalizedAsset(live.asset, source) === normalizedAsset(trade.asset, source) &&
    live.side === trade.side;
}

export function buildJournalOpenPositionSet<
  TTrade extends JournalOpenTradeLike,
  TLive extends LivePositionLike,
>(
  trades: readonly TTrade[],
  livePositions: readonly TLive[],
  journalPnl: (trade: TTrade) => number = (trade) => trade.exchangeUnrealizedPnl ?? 0,
): JournalOpenPositionSet<TTrade, TLive> {
  const liveByKey = new Map<string, TLive>();
  for (const position of livePositions) {
    liveByKey.set(liveKey(position), position);
  }

  const rows = [...liveByKey.entries()].map(([key, position]) => ({
    key,
    position,
    matchedTrades: [] as TTrade[],
  }));
  const unmatched = new Set(
    trades.filter((trade) => trade.exitPrice == null),
  );

  for (const trade of unmatched) {
    const source = sourceFromTrade(trade);
    if (!source) continue;
    const key = tradeKey(trade, source);
    let candidates = rows.filter((row) => row.key === key);
    if (candidates.length === 0) {
      candidates = rows.filter((row) => {
        if (!samePositionWithoutWallet(trade, source, row.position)) return false;
        const tradeWallet = normalizedWallet(trade.walletAddress);
        const liveWallet = normalizedWallet(row.position.walletAddress);
        return !tradeWallet || !liveWallet || tradeWallet === liveWallet;
      });
    }
    if (candidates.length !== 1) continue;
    candidates[0]!.matchedTrades.push(trade);
    unmatched.delete(trade);
  }

  const journalTrades = [...unmatched];
  return {
    livePositions: rows,
    journalTrades,
    count: rows.length + journalTrades.length,
    unrealizedPnl:
      rows.reduce((sum, row) => sum + row.position.unrealizedPnl, 0) +
      journalTrades.reduce((sum, trade) => sum + journalPnl(trade), 0),
  };
}
