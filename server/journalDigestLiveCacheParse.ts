import type { DigestTrade } from './journalDigestMessage.ts';

export function migrateDigestTradeForCache(raw: unknown): DigestTrade | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const id = typeof row.id === 'string' ? row.id : '';
  const asset = typeof row.asset === 'string' ? row.asset : '';
  const side = row.side === 'short' ? 'short' : 'long';
  if (!id || !asset) return null;
  const entryPrice = typeof row.entryPrice === 'number' ? row.entryPrice : 0;
  const size = typeof row.size === 'number' ? row.size : 0;
  const exchangeUnrealizedPnl =
    typeof row.exchangeUnrealizedPnl === 'number' ? row.exchangeUnrealizedPnl : 0;
  const margin = typeof row.margin === 'number' ? row.margin : undefined;
  const positionValue = typeof row.positionValue === 'number' ? row.positionValue : undefined;
  const venue = typeof row.venue === 'string' ? row.venue : undefined;
  const dex = typeof row.dex === 'string' ? row.dex : undefined;
  const hlDex = typeof row.hlDex === 'string' ? row.hlDex : undefined;
  const walletAddress =
    typeof row.walletAddress === 'string' ? row.walletAddress.trim().toLowerCase() : undefined;
  return {
    id,
    asset,
    side,
    entryDate: '',
    entryPrice,
    size,
    exchangeUnrealizedPnl,
    margin,
    positionValue,
    venue,
    dex,
    hlDex,
    walletAddress,
  };
}
