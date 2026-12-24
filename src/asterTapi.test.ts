import { describe, expect, it } from 'vitest';
import { finalizeAsterWalletPosition, parseTapiBalancePositions } from '@/asterTapi';

describe('parseTapiBalancePositions', () => {
  it('parses BOTH perp row', () => {
    const positions = parseTapiBalancePositions(
      {
        address: '0xabc',
        accountPrivacy: 'disabled',
        positions: [
          {
            tradingProduct: 'perps',
            positions: [
              {
                symbol: 'ASTERUSDT',
                positionAmount: '-120',
                entryPrice: '1.25',
                unrealizedProfit: '3.5',
                positionSide: 'BOTH',
                leverage: 5,
              },
            ],
          },
        ],
      },
      '0xabc',
    );
    expect(positions).toHaveLength(1);
    expect(positions[0]?.asset).toBe('ASTER');
    expect(positions[0]?.side).toBe('short');
    expect(positions[0]?.size).toBe(120);
    expect(positions[0]?.walletAddress).toBe('0xabc');
  });
});

describe('finalizeAsterWalletPosition', () => {
  it('derives leverage from notional and margin without inventing entry from mark', () => {
    const pos = finalizeAsterWalletPosition({
      asset: 'BTC',
      side: 'long',
      size: 0.01,
      entryPrice: 0,
      unrealizedPnl: 1,
      symbol: 'BTCUSDT',
      notionalValue: 1000,
      marginUsed: 100,
      markPrice: 100_000,
    });
    expect(pos.leverage).toBe(10);
    expect(pos.entryPrice).toBe(0);
    expect(pos.markPrice).toBe(100_000);
  });

  it('preserves API entry distinct from mark', () => {
    const pos = finalizeAsterWalletPosition({
      asset: 'INTC',
      side: 'long',
      size: 3.12,
      entryPrice: 90.67349,
      unrealizedPnl: -76.98,
      symbol: 'INTCUSDT',
      markPrice: 65.99873,
      notionalValue: 3.12 * 65.99873,
      marginUsed: 102.96,
      leverage: 2,
      marginType: 'cross',
    });
    expect(pos.entryPrice).toBeCloseTo(90.67349);
    expect(pos.markPrice).toBeCloseTo(65.99873);
  });
});
