import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  hl: vi.fn(),
  aster: vi.fn(),
  collect: vi.fn(),
  freshCache: vi.fn(),
  cached24h: vi.fn(),
}));

vi.mock('./hyperliquidWhaleFeed.ts', () => ({ fetchHyperliquidOpenPositions: mocks.hl }));
vi.mock('./asterPublicBalance.ts', () => ({ fetchAsterTapiBalance: mocks.aster }));
vi.mock('./journalDigestWalletSources.ts', () => ({
  collectJournalDigestWalletAddresses: mocks.collect,
}));
vi.mock('./journalDigestLiveCache.ts', () => ({
  readFreshCachedOpenTrades: mocks.freshCache,
  readCachedOpenTradesWithin24Hours: mocks.cached24h,
}));

import { fetchLiveExchangeOpenDigestTrades } from './journalDigestLivePositions.ts';

beforeEach(() => {
  mocks.hl.mockReset();
  mocks.aster.mockReset();
  mocks.collect.mockReset();
  mocks.freshCache.mockReset();
  mocks.cached24h.mockReset();
  mocks.collect.mockResolvedValue({
    addresses: ['0x1111111111111111111111111111111111111111'],
    walletsResolved: true,
  });
  mocks.aster.mockResolvedValue({ positions: [] });
  mocks.freshCache.mockReturnValue([]);
  mocks.cached24h.mockReturnValue([]);
});

describe('live digest cache guard', () => {
  it('marks cached fallback positions stale and incomplete', async () => {
    mocks.hl.mockRejectedValue(new Error('network'));
    mocks.cached24h.mockReturnValue([{
      id: 'cached',
      asset: 'BTC',
      side: 'long',
      entryDate: '',
      entryPrice: 100,
      size: 1,
      exchangeUnrealizedPnl: -1,
      venue: 'Hyperliquid',
      walletAddress: '0x1111111111111111111111111111111111111111',
    }]);
    const result = await fetchLiveExchangeOpenDigestTrades([]);
    expect(result.incomplete).toBe(true);
    expect(result.trades[0]?.staleCache).toBe(true);
  });

  it('does not use stale fallback after cache is older than 24 hours', async () => {
    mocks.hl.mockRejectedValue(new Error('network'));
    mocks.cached24h.mockReturnValue([]);
    const result = await fetchLiveExchangeOpenDigestTrades([]);
    expect(result.trades).toEqual([]);
  });
});
