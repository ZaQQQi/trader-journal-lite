import { describe, expect, it } from 'vitest';
import { buildJournalOpenPositionSet } from './journalOpenPositionSet';

describe('buildJournalOpenPositionSet', () => {
  it('keeps same-side positions on different wallets and matches canonical HL assets', () => {
    const set = buildJournalOpenPositionSet(
      [
        {
          id: 'journal-oil',
          asset: 'WTIOIL',
          side: 'long',
          venue: 'Hyper',
          dex: 'xyz',
          walletAddress: '0x111',
        },
      ],
      [
        {
          source: 'hyperliquid',
          asset: 'xyz:CL',
          side: 'long',
          dex: 'xyz',
          walletAddress: '0x111',
          unrealizedPnl: 5,
        },
        {
          source: 'hyperliquid',
          asset: 'WTIOIL',
          side: 'long',
          dex: 'xyz',
          walletAddress: '0x222',
          unrealizedPnl: 7,
        },
      ],
    );

    expect(set.count).toBe(2);
    expect(set.livePositions).toHaveLength(2);
    expect(set.livePositions[0]?.matchedTrades.map((trade) => trade.id)).toEqual([
      'journal-oil',
    ]);
    expect(set.unrealizedPnl).toBe(12);
  });
});
