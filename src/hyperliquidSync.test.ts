import { describe, expect, it } from 'vitest';
import { apiFillToHyperliquidFills, convertHyperliquidFeeToUsd } from '@/hyperliquidSync';
import type { HlUserFill } from '@/hyperliquidApi';

function fill(overrides: Partial<HlUserFill> = {}): HlUserFill {
  return {
    coin: 'BTC/USDC',
    px: '10000',
    sz: '2',
    startPosition: '1',
    side: 'B',
    time: 1,
    dir: 'long > short',
    closedPnl: '5',
    fee: '0.001',
    feeToken: 'BTC',
    ...overrides,
  };
}

describe('Hyperliquid fill normalization', () => {
  it('converts token-denominated spot fees to USD', () => {
    expect(convertHyperliquidFeeToUsd(0.001, 'BTC', 'BTC/USDC', 10000)).toBe(10);
    expect(convertHyperliquidFeeToUsd(0.1, 'USDC', 'BTC/USDC', 10000)).toBe(0.1);
  });

  it('keeps reversal close/open legs and apportions converted fees', () => {
    const legs = apiFillToHyperliquidFills(fill(), 'BTC/USDC');

    expect(legs).toHaveLength(2);
    expect(legs.map(({ isClose, size, fee }) => ({ isClose, size, fee }))).toEqual([
      { isClose: true, size: 1, fee: 5 },
      { isClose: false, size: 1, fee: 5 },
    ]);
  });

  it('keeps liquidations as a close leg', () => {
    const legs = apiFillToHyperliquidFills(
      fill({ dir: 'Liquidated Long', sz: '1', fee: '0.1', feeToken: 'USDC' }),
      'BTC',
    );

    expect(legs).toHaveLength(1);
    expect(legs[0]).toMatchObject({ isClose: true, size: 1, fee: 0.1 });
  });
});
