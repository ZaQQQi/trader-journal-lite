import { describe, expect, it } from 'vitest';
import {
  mergeDashboardPrices,
  pricesFromLivePositions,
} from '@/goldDashboard/goldDashboardPrices';
import type { HlWalletPosition } from '@/hyperliquidApi';

function hlPos(partial: Partial<HlWalletPosition> & { asset: string }): HlWalletPosition {
  return {
    side: 'long',
    size: 1,
    signedSize: 1,
    entryPrice: 100,
    positionValue: 110,
    unrealizedPnl: 10,
    fundingSinceOpen: 0,
    dex: '',
    markPrice: 110,
    ...partial,
  };
}

describe('goldDashboardPrices', () => {
  it('prefers live HL mark over journal feed', () => {
    const journal = new Map([['BTC', 100], ['hyperliquid:BTC', 100]]);
    const merged = mergeDashboardPrices(journal, [hlPos({ asset: 'BTC', markPrice: 105 })], []);
    expect(merged.get('BTC')).toBe(105);
    expect(merged.get('hyperliquid:BTC')).toBe(105);
  });

  it('maps WTIOIL from xyz live row', () => {
    const map = pricesFromLivePositions(
      [hlPos({ asset: 'WTIOIL', markPrice: 71.2, dex: 'xyz' })],
      [],
    );
    expect(map.get('WTIOIL')).toBe(71.2);
  });
});
