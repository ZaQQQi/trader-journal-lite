import { describe, expect, it } from 'vitest';
import {
  enrichSpotTransactions,
  filterSpotDetailPurchases,
  groupSpotByAsset,
  groupSpotPurchases,
  spotAvailableAmount,
  spotGroupKey,
  type SpotPurchase,
} from '@/spotTypes';

function makePurchase(overrides: Partial<SpotPurchase> = {}): SpotPurchase {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    asset: 'BTC',
    purchaseDate: '2026-01-01',
    storageType: 'exchange',
    storageLabel: 'Binance',
    purchasePrice: 100,
    amount: 1,
    side: 'buy',
    ...overrides,
  };
}

describe('spot grouping', () => {
  it('hides assets and locations with zero balance', () => {
    const purchases: SpotPurchase[] = [
      makePurchase({ id: 'buy', asset: 'ETH', amount: 2, purchasePrice: 10 }),
      makePurchase({
        id: 'sell',
        asset: 'ETH',
        amount: 2,
        purchasePrice: 12,
        side: 'sell',
        purchaseDate: '2026-01-02',
      }),
      makePurchase({ id: 'btc', asset: 'BTC', amount: 0.5, purchasePrice: 50000 }),
    ];

    const assets = groupSpotByAsset(purchases);
    const locations = groupSpotPurchases(purchases);

    expect(assets.map((group) => group.asset)).toEqual(['BTC']);
    expect(locations.map((group) => group.asset)).toEqual(['BTC']);
  });

  it('hides fully sold buy rows in spot detail view', () => {
    const purchases: SpotPurchase[] = [
      makePurchase({ id: 'buy', asset: 'RLC', amount: 100, purchasePrice: 1 }),
      makePurchase({
        id: 'sell',
        asset: 'RLC',
        amount: 100,
        purchasePrice: 1.2,
        side: 'sell',
        purchaseDate: '2026-01-02',
      }),
    ];
    const visible = filterSpotDetailPurchases(purchases);
    expect(visible.map((row) => row.id)).toEqual(['sell']);
  });

  it('shows sold-out assets in full list mode', () => {
    const purchases: SpotPurchase[] = [
      makePurchase({ id: 'buy', asset: 'ETH', amount: 2, purchasePrice: 10 }),
      makePurchase({
        id: 'sell',
        asset: 'ETH',
        amount: 2,
        purchasePrice: 12,
        side: 'sell',
        purchaseDate: '2026-01-02',
      }),
      makePurchase({ id: 'btc', asset: 'BTC', amount: 0.5, purchasePrice: 50000 }),
    ];

    const assets = groupSpotByAsset(purchases, { hideZeroBalance: false });

    expect(assets.map((group) => group.asset)).toEqual(['BTC', 'ETH']);
    expect(assets.find((group) => group.asset === 'ETH')?.totalAmount).toBe(0);
  });

  it('calculates per-position sell pnl separately from averaged pnl', () => {
    const purchases: SpotPurchase[] = [
      makePurchase({
        id: 'buy-1',
        asset: 'BTC',
        storageType: 'exchange',
        storageLabel: 'Dzengi.com',
        purchaseDate: '2026-06-03',
        purchasePrice: 67816,
        amount: 0.0022,
        side: 'buy',
      }),
      makePurchase({
        id: 'sell-1',
        asset: 'BTC',
        storageType: 'exchange',
        storageLabel: 'Dzengi.com',
        purchaseDate: '2026-08-19',
        purchasePrice: 68850,
        amount: 0.0022,
        side: 'sell',
      }),
    ];

    const enriched = enrichSpotTransactions(purchases);
    expect(enriched.find((tx) => tx.id === 'sell-1')?.realizedPnl).toBeCloseTo(
      0.0022 * (68850 - 67816),
      6,
    );
  });

  it('moves available balance between locations without realizing pnl', () => {
    const pairId = 'pair-1';
    const purchases: SpotPurchase[] = [
      makePurchase({
        id: 'buy',
        asset: 'LIT',
        storageType: 'exchange',
        storageLabel: 'Binance',
        amount: 7.6,
        purchasePrice: 3,
        side: 'buy',
      }),
      makePurchase({
        id: 'out',
        asset: 'LIT',
        storageType: 'exchange',
        storageLabel: 'Binance',
        amount: 7.6,
        purchasePrice: 3,
        side: 'transfer_out',
        purchaseDate: '2026-01-02',
        transferPairId: pairId,
      }),
      makePurchase({
        id: 'in',
        asset: 'LIT',
        storageType: 'cold_wallet',
        storageLabel: 'KeyStone_ETH',
        amount: 7.6,
        purchasePrice: 3,
        side: 'transfer_in',
        purchaseDate: '2026-01-02',
        transferPairId: pairId,
      }),
    ];

    const fromKey = spotGroupKey({
      asset: 'LIT',
      storageType: 'exchange',
      storageLabel: 'Binance',
    });
    const toKey = spotGroupKey({
      asset: 'LIT',
      storageType: 'cold_wallet',
      storageLabel: 'KeyStone_ETH',
    });

    expect(spotAvailableAmount(purchases, fromKey)).toBe(0);
    expect(spotAvailableAmount(purchases, toKey)).toBeCloseTo(7.6, 8);

    const enriched = enrichSpotTransactions(purchases);
    expect(enriched.find((tx) => tx.id === 'out')?.realizedPnl).toBeUndefined();
    expect(enriched.find((tx) => tx.id === 'in')?.realizedPnl).toBeUndefined();
  });

  it('sells from purchase location while recording a different sale place', () => {
    const purchases: SpotPurchase[] = [
      makePurchase({
        id: 'buy',
        asset: 'ETH',
        storageLabel: 'Binance',
        amount: 2,
        purchasePrice: 2000,
      }),
      makePurchase({
        id: 'sell',
        asset: 'ETH',
        storageType: 'cold_wallet',
        storageLabel: 'KeyStone_ETH',
        amount: 1,
        purchasePrice: 2500,
        side: 'sell',
        purchaseDate: '2026-01-03',
        sourceStorageType: 'exchange',
        sourceStorageLabel: 'Binance',
      }),
    ];

    const binanceKey = spotGroupKey({
      asset: 'ETH',
      storageType: 'exchange',
      storageLabel: 'Binance',
    });
    expect(spotAvailableAmount(purchases, binanceKey)).toBeCloseTo(1, 8);

    const locations = groupSpotPurchases(purchases);
    expect(locations).toHaveLength(1);
    expect(locations[0].storageLabel).toBe('Binance');
    expect(locations[0].totalAmount).toBeCloseTo(1, 8);

    const enriched = enrichSpotTransactions(purchases);
    expect(enriched.find((tx) => tx.id === 'sell')?.realizedPnl).toBeCloseTo(500, 6);
  });
});
