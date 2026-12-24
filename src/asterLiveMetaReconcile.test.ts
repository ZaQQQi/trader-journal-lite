import { describe, expect, it } from 'vitest';
import { applyAsterLiveMetaToOpenTrades } from '@/asterSync';
import type { AsterWalletPosition } from '@/asterApi';
import type { Trade } from '@/types';

const baseTrade = {
  id: 't1',
  asset: 'INTC',
  side: 'long' as const,
  entryDate: '2026-10-01',
  entryPrice: 88,
  size: 2.36,
  venue: 'Aster',
  instrumentType: 'perp' as const,
  margin: 80,
  leverage: 2,
};

describe('applyAsterLiveMetaToOpenTrades', () => {
  it('updates size/entry/margin from signed live rows (entry > 0)', () => {
    const live: AsterWalletPosition[] = [
      {
        asset: 'INTC',
        side: 'long',
        size: 3.12,
        entryPrice: 90.67349,
        unrealizedPnl: -77,
        symbol: 'INTCUSDT',
        marginUsed: 102.96,
        leverage: 2,
        marginType: 'cross',
        fundingSinceOpen: -1.2,
        fundingKnown: true,
      },
    ];
    const next = applyAsterLiveMetaToOpenTrades([baseTrade as Trade], live);
    expect(next[0]?.size).toBeCloseTo(3.12);
    expect(next[0]?.entryPrice).toBeCloseTo(90.67349, 4);
    expect(next[0]?.margin).toBeCloseTo(102.96, 1);
    expect(next[0]?.fundingSinceOpen).toBeCloseTo(-1.2);
  });

  it('ignores public rows with entry 0', () => {
    const live: AsterWalletPosition[] = [
      {
        asset: 'INTC',
        side: 'long',
        size: 3.12,
        entryPrice: 0,
        unrealizedPnl: -77,
        symbol: 'INTCUSDT',
      },
    ];
    const next = applyAsterLiveMetaToOpenTrades([baseTrade as Trade], live);
    expect(next[0]?.size).toBe(2.36);
    expect(next[0]?.entryPrice).toBe(88);
  });
});
