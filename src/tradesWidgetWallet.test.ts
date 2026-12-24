import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchGoPlusAddressSecurity,
  getLiquidationDistancePercent,
  getMinimumLiquidationDistancePercent,
  mapGoPlusAmlFlags,
  resolveTradingRisk,
} from '@/tradesWidgetWallet';
import type { HlWalletPosition } from '@/hyperliquidApi';

const address = `0x${'a'.repeat(40)}`;

afterEach(() => {
  vi.unstubAllGlobals();
});

function position(partial: Partial<HlWalletPosition>): HlWalletPosition {
  return {
    asset: 'BTC',
    side: 'long',
    size: 2,
    signedSize: 2,
    entryPrice: 100,
    positionValue: 200,
    markPrice: 100,
    unrealizedPnl: 0,
    liquidationPrice: 90,
    fundingSinceOpen: 0,
    dex: 'main',
    ...partial,
  };
}

describe('trades widget wallet risk helpers', () => {
  it('calculates liquidation distance in the correct direction for long and short', () => {
    expect(getLiquidationDistancePercent(position({ side: 'long', markPrice: 100, liquidationPrice: 90 })))
      .toBeCloseTo(10);
    expect(getLiquidationDistancePercent(position({ side: 'short', markPrice: 100, liquidationPrice: 110 })))
      .toBeCloseTo(10);
    expect(getLiquidationDistancePercent(position({ side: 'long', markPrice: 100, liquidationPrice: 105 })))
      .toBeCloseTo(-5);
    expect(getLiquidationDistancePercent(position({ liquidationPrice: undefined }))).toBeNull();
  });

  it('chooses the nearest liquidation distance and classifies margin/liquidation risk', () => {
    const positions = [
      position({ markPrice: 100, liquidationPrice: 90 }),
      position({ side: 'short', markPrice: 100, liquidationPrice: 104 }),
    ];
    expect(getMinimumLiquidationDistancePercent(positions)).toBeCloseTo(4);
    expect(getMinimumLiquidationDistancePercent([])).toBeNull();
    expect(resolveTradingRisk(20, 20)).toBe('low');
    expect(resolveTradingRisk(50, 20)).toBe('medium');
    expect(resolveTradingRisk(20, 8)).toBe('medium');
    expect(resolveTradingRisk(75, 20)).toBe('high');
    expect(resolveTradingRisk(20, 5)).toBe('high');
  });
});

describe('mapGoPlusAmlFlags', () => {
  it('maps no risk flags, suspicious flags, and dirty flags', () => {
    expect(mapGoPlusAmlFlags({ code: 1, result: { sanctioned: '0', data_source: 'SlowMist' } }, address)).toEqual({
      status: 'clean',
      flags: [],
    });
    expect(
      mapGoPlusAmlFlags({ code: '1', result: { blacklist_doubt: '1', gas_abuse: '0' } }, address),
    ).toEqual({ status: 'suspicious', flags: ['blacklist_doubt'] });
    expect(
      mapGoPlusAmlFlags(
        { code: 1, message: 'ok', result: { sanctioned: '1', stealing_attack: '1', blacklist_doubt: '1', data_source: 'SlowMist,BlockSec' } },
        address,
      ),
    ).toEqual({ status: 'dirty', flags: ['sanctioned', 'stealing_attack', 'blacklist_doubt'] });
  });

  it('supports case-insensitive nested addresses, preferring flat flags when both exist', () => {
    expect(mapGoPlusAmlFlags(
      { code: 1, result: { [address]: { phishing_activities: '1', mixer: '1' } } },
      address.toUpperCase(),
    )).toEqual({ status: 'dirty', flags: ['mixer', 'phishing_activities'] });
    expect(mapGoPlusAmlFlags(
      { code: 1, result: { sanctioned: '0', [address]: { sanctioned: '1' } } },
      address,
    )).toEqual({ status: 'clean', flags: [] });
  });

  it('treats missing or unsuccessful API data as unavailable', () => {
    expect(mapGoPlusAmlFlags({ code: 0, result: {} }, address).status).toBe('unavailable');
    expect(mapGoPlusAmlFlags({ code: 1, result: {} }, address).status).toBe('unavailable');
    expect(mapGoPlusAmlFlags({ code: 1, result: { data_source: 'SlowMist' } }, address).status).toBe('unavailable');
    expect(mapGoPlusAmlFlags({ code: 1, result: { [address]: {} } }, address).status).toBe('unavailable');
  });

  it('soft-falls back when the GoPlus API is unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(fetchGoPlusAddressSecurity(address)).resolves.toEqual({
      status: 'unavailable',
      flags: [],
    });
  });
});
