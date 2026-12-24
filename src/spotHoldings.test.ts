import { describe, expect, it } from 'vitest';
import {
  computeSpotHoldings,
  spotHoldingGroupCurrentAmount,
  spotHoldingLocationKey,
} from '@/spotHoldings';
import {
  enrichSpotTransactions,
  computeSpotLotState,
  spotInventoryGroupKey,
  type SpotPurchase,
} from '@/spotTypes';
import { SPOT_DUST_EPS } from '@/spotTypes';

function makePurchase(overrides: Partial<SpotPurchase> = {}): SpotPurchase {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    asset: 'BTC',
    purchaseDate: '2026-01-01',
    storageType: 'exchange',
    storageLabel: 'Dzengi.com',
    purchasePrice: 100,
    amount: 1,
    side: 'buy',
    ...overrides,
  };
}

describe('computeSpotHoldings', () => {
  it('partial sell on one place leaves correct remainder', () => {
    const purchases: SpotPurchase[] = [
      makePurchase({ id: 'b1', amount: 2, purchasePrice: 50 }),
      makePurchase({
        id: 's1',
        amount: 0.5,
        purchasePrice: 60,
        side: 'sell',
        purchaseDate: '2026-01-02',
      }),
    ];
    const snap = computeSpotHoldings(purchases, undefined, 'BTC');
    const locKey = spotHoldingLocationKey(purchases[0]!);
    expect(snap.byGroupKey.get(locKey)?.amount).toBeCloseTo(1.5, 8);
    expect(snap.byTransactionId.get('s1')?.holdingAfter).toBeCloseTo(1.5, 8);
  });

  it('keeps separate places for one asset', () => {
    const purchases: SpotPurchase[] = [
      makePurchase({ id: 'a', storageLabel: 'OKX', amount: 1 }),
      makePurchase({
        id: 'b',
        storageLabel: 'WhiteBird',
        amount: 2,
        purchaseDate: '2026-01-02',
      }),
    ];
    const snap = computeSpotHoldings(purchases, undefined, 'BTC');
    const okx = snap.groups.find((g) => g.storageLabel === 'OKX');
    const wb = snap.groups.find((g) => g.storageLabel === 'WhiteBird');
    expect(okx?.amount).toBe(1);
    expect(wb?.amount).toBe(2);
    expect(snap.assetTotal?.amount).toBe(3);
  });

  it('orders same-day buys by journal creation index for holdingAfter', () => {
    const purchases: SpotPurchase[] = [
      makePurchase({
        id: '58262',
        purchaseDate: '2026-11-30',
        amount: 0.00042,
        storageLabel: 'Hyperliquid',
      }),
      makePurchase({
        id: '59018',
        purchaseDate: '2026-11-30',
        amount: 0.00042,
        storageLabel: 'Hyperliquid',
      }),
      makePurchase({
        id: 'base',
        purchaseDate: '2026-11-29',
        amount: 0.00096,
        storageLabel: 'Hyperliquid',
      }),
    ];
    const snap = computeSpotHoldings(purchases, undefined, 'BTC');
    expect(snap.byTransactionId.get('base')?.holdingAfter).toBeCloseTo(0.00096, 8);
    expect(snap.byTransactionId.get('59018')?.holdingAfter).toBeCloseTo(0.00138, 8);
    expect(snap.byTransactionId.get('58262')?.holdingAfter).toBeCloseTo(0.0018, 8);
    const group = snap.groups.find((g) => g.storageLabel === 'Hyperliquid');
    expect(group?.amount).toBeCloseTo(0.0018, 8);
  });

  it('same-day buy reorder does not change final group balance', () => {
    const base = makePurchase({
      id: 'base',
      purchaseDate: '2026-11-29',
      amount: 0.00096,
      storageLabel: 'Hyperliquid',
    });
    const older = makePurchase({
      id: '59018',
      purchaseDate: '2026-11-30',
      amount: 0.00042,
      storageLabel: 'Hyperliquid',
    });
    const newer = makePurchase({
      id: '58262',
      purchaseDate: '2026-11-30',
      amount: 0.00042,
      storageLabel: 'Hyperliquid',
    });
    const chrono = [base, older, newer];
    const journal = [newer, older, base];
    const chronoAmt = computeSpotHoldings(chrono, undefined, 'BTC').groups[0]?.amount ?? 0;
    const journalAmt = computeSpotHoldings(journal, undefined, 'BTC').groups[0]?.amount ?? 0;
    expect(chronoAmt).toBeCloseTo(journalAmt, 8);
    expect(journalAmt).toBeCloseTo(0.0018, 8);
  });

  it('flags oversell without negative balance', () => {
    const purchases: SpotPurchase[] = [
      makePurchase({
        id: 'sell',
        amount: 2,
        purchasePrice: 110,
        side: 'sell',
      }),
    ];
    const snap = computeSpotHoldings(purchases, undefined, 'BTC');
    const locKey = spotHoldingLocationKey(purchases[0]!);
    expect(snap.byGroupKey.get(locKey)?.amount).toBe(0);
    expect(snap.byTransactionId.get('sell')?.overSold).toBe(true);
    expect(snap.byTransactionId.get('sell')?.overSoldShortfall).toBeCloseTo(2, 8);
  });

  it('treats dust at SPOT_DUST_EPS as zero', () => {
    const purchases: SpotPurchase[] = [
      makePurchase({ id: 'b', amount: 1 }),
      makePurchase({
        id: 's',
        amount: 1 - SPOT_DUST_EPS / 2,
        side: 'sell',
        purchasePrice: 100,
        purchaseDate: '2026-01-02',
      }),
    ];
    const snap = computeSpotHoldings(purchases, undefined, 'BTC');
    const locKey = spotHoldingLocationKey(purchases[0]!);
    expect(snap.byGroupKey.get(locKey)?.amount).toBe(0);
    expect(snap.byTransactionId.get('s')?.holdingAfter).toBe(0);
  });

  it('transfers move balance without realizing', () => {
    const pairId = 'pair-1';
    const purchases: SpotPurchase[] = [
      makePurchase({ id: 'buy', amount: 1, purchasePrice: 40 }),
      makePurchase({
        id: 'out',
        amount: 1,
        side: 'transfer_out',
        purchasePrice: 40,
        transferPairId: pairId,
        purchaseDate: '2026-01-02',
      }),
      makePurchase({
        id: 'in',
        amount: 1,
        side: 'transfer_in',
        purchasePrice: 40,
        transferPairId: pairId,
        storageLabel: 'Hyperliquid',
        purchaseDate: '2026-01-02',
      }),
    ];
    const snap = computeSpotHoldings(purchases, undefined, 'BTC');
    const fromKey = spotHoldingLocationKey(purchases[1]!);
    const toKey = spotHoldingLocationKey(purchases[2]!);
    expect(snap.byGroupKey.get(fromKey)?.amount).toBe(0);
    expect(snap.byGroupKey.get(toKey)?.amount).toBe(1);
  });

  it('current holdings require full history, not a year slice', () => {
    const all: SpotPurchase[] = [
      makePurchase({ id: 'old', purchaseDate: '2024-06-01', amount: 1 }),
      makePurchase({ id: 'new', purchaseDate: '2026-06-01', amount: 0.5 }),
    ];
    const snap = computeSpotHoldings(all, undefined, 'BTC');
    expect(snap.assetTotal?.amount).toBeCloseTo(1.5, 8);
    const only2026 = all.filter((p) => p.purchaseDate.startsWith('2026'));
    const partialSnap = computeSpotHoldings(only2026, undefined, 'BTC');
    expect(partialSnap.assetTotal?.amount).toBeCloseTo(0.5, 8);
    expect(snap.assetTotal?.amount).toBeCloseTo(1.5, 8);
  });

  it('splits dex wallets on the same label', () => {
    const purchases: SpotPurchase[] = [
      makePurchase({
        id: 'w1',
        storageType: 'dex',
        storageLabel: 'Hyperliquid',
        dexWalletAddress: '0xaaa',
        amount: 1,
      }),
      makePurchase({
        id: 'w2',
        storageType: 'dex',
        storageLabel: 'Hyperliquid',
        dexWalletAddress: '0xbbb',
        amount: 2,
        purchaseDate: '2026-01-02',
      }),
    ];
    const snap = computeSpotHoldings(purchases, undefined, 'BTC');
    const walletGroups = snap.groups.filter((g) => g.dexWalletAddress);
    expect(walletGroups).toHaveLength(2);
    expect(walletGroups.map((g) => g.amount).sort()).toEqual([1, 2]);
  });

  it('matches realized and position pnl fixtures with enrichSpotTransactions', () => {
    const purchases: SpotPurchase[] = [
      makePurchase({
        id: 'buy-1',
        asset: 'BTC',
        storageLabel: 'Dzengi.com',
        purchaseDate: '2026-06-03',
        purchasePrice: 67816,
        amount: 0.0022,
      }),
      makePurchase({
        id: 'sell-1',
        asset: 'BTC',
        storageLabel: 'Dzengi.com',
        purchaseDate: '2026-08-19',
        purchasePrice: 68850,
        amount: 0.0022,
        side: 'sell',
      }),
    ];
    const enriched = enrichSpotTransactions(purchases);
    const groupKey = spotInventoryGroupKey(purchases[0]!);
    const lotState = computeSpotLotState(
      purchases.filter((p) => spotInventoryGroupKey(p) === groupKey),
    );
    expect(enriched.find((tx) => tx.id === 'sell-1')?.realizedPnl).toBeCloseTo(
      0.0022 * (68850 - 67816),
      6,
    );
    expect(lotState.realizedPnl).toBeCloseTo(0.0022 * (68850 - 67816), 6);
    expect(enriched.find((tx) => tx.id === 'sell-1')?.positionPnl).toBeCloseTo(
      0.0022 * (68850 - 67816),
      6,
    );

    const snap = computeSpotHoldings(purchases, undefined, 'BTC');
    expect(spotHoldingGroupCurrentAmount(snap, groupKey)).toBe(0);
  });
});