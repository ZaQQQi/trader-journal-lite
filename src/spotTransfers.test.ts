import { describe, expect, it } from 'vitest';
import {
  applySpotTransferToPurchases,
  buildSpotTransferPair,
  buildTransferDraftFromPurchase,
  computeSpotLotState,
  enrichSpotTransactions,
  formatSpotAmountInput,
  parseSpotPurchase,
  spotAvailableAmount,
  spotAvgCostBasis,
  spotGroupKey,
  spotSide,
  spotTransferDebitAmount,
  type SpotPurchase,
} from '@/spotTypes';
import { computeSpotHoldings } from '@/spotHoldings';
import { applySpotPortfolioSync } from '@/spotPortfolioSync';
import { type CryptoHolding } from '@/portfolioTypes';

function makePurchase(overrides: Partial<SpotPurchase> = {}): SpotPurchase {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    asset: 'BTC',
    purchaseDate: '2026-01-01',
    storageType: 'exchange',
    storageLabel: 'OKX',
    purchasePrice: 100,
    amount: 1,
    side: 'buy',
    ...overrides,
  };
}

describe('spot transfers', () => {
  it('moves full amount between places without realized pnl', () => {
    const input = {
      asset: 'BTC',
      purchaseDate: '2026-01-02',
      amount: 0.4,
      fromStorageType: 'exchange' as const,
      fromStorageLabel: 'OKX',
      toStorageType: 'exchange' as const,
      toStorageLabel: 'WhiteBird',
    };
    const { out, inn } = buildSpotTransferPair(input, 100);
    const purchases: SpotPurchase[] = [
      makePurchase({ id: 'buy', amount: 1, purchasePrice: 100 }),
      { ...out, id: 'out' },
      { ...inn, id: 'in' },
    ];
    const state = computeSpotLotState(purchases);
    expect(state.realizedPnl).toBe(0);
    const snap = computeSpotHoldings(purchases, undefined, 'BTC');
    const okx = snap.groups.find((g) => g.storageLabel === 'OKX');
    const wb = snap.groups.find((g) => g.storageLabel === 'WhiteBird');
    expect(okx?.amount).toBeCloseTo(0.6, 8);
    expect(wb?.amount).toBeCloseTo(0.4, 8);
  });

  it('applies network fee: source debits amount+fee, destination gets amount with higher avg', () => {
    const input = {
      asset: 'BTC',
      purchaseDate: '2026-01-02',
      amount: 0.5,
      transferNetworkFee: 0.001,
      fromStorageType: 'exchange' as const,
      fromStorageLabel: 'OKX',
      toStorageType: 'exchange' as const,
      toStorageLabel: 'WhiteBird',
    };
    expect(spotTransferDebitAmount(input)).toBeCloseTo(0.501, 8);
    const { out, inn } = buildSpotTransferPair(input, 200);
    expect(out.amount).toBeCloseTo(0.501, 8);
    expect(inn.amount).toBeCloseTo(0.5, 8);
    expect(inn.purchasePrice).toBeCloseTo((0.501 * 200) / 0.5, 6);
    const purchases: SpotPurchase[] = [
      makePurchase({ id: 'buy', amount: 1, purchasePrice: 200 }),
      { ...out, id: 'out' },
      { ...inn, id: 'in' },
    ];
    const state = computeSpotLotState(purchases);
    expect(state.realizedPnl).toBe(0);
  });

  it('sell after transfer uses transferred cost basis', () => {
    const { out, inn } = buildSpotTransferPair(
      {
        asset: 'BTC',
        purchaseDate: '2026-01-02',
        amount: 1,
        fromStorageType: 'exchange',
        fromStorageLabel: 'OKX',
        toStorageType: 'exchange',
        toStorageLabel: 'WhiteBird',
      },
      50_000,
    );
    const purchases: SpotPurchase[] = [
      makePurchase({ id: 'buy', amount: 1, purchasePrice: 50_000 }),
      { ...out, id: 'out' },
      { ...inn, id: 'in' },
      makePurchase({
        id: 'sell',
        side: 'sell',
        storageLabel: 'WhiteBird',
        purchaseDate: '2026-03-01',
        purchasePrice: 60_000,
        amount: 1,
      }),
    ];
    const enriched = enrichSpotTransactions(purchases);
    expect(enriched.find((t) => t.id === 'sell')?.realizedPnl).toBeCloseTo(10_000, 2);
  });

  it('buildTransferDraftFromPurchase caps amount by purchase and group balance', () => {
    const buy = makePurchase({ id: 'buy', amount: 0.5, storageLabel: 'OKX' });
    const other = makePurchase({
      id: 'buy2',
      amount: 0.8,
      storageLabel: 'OKX',
      purchaseDate: '2026-01-02',
    });
    const draftHigh = buildTransferDraftFromPurchase(buy, [buy, other], '2026-03-01');
    expect(draftHigh.amount).toBeCloseTo(0.5, 8);
    const draftLow = buildTransferDraftFromPurchase(
      makePurchase({ id: 'x', amount: 1 }),
      [makePurchase({ id: 'y', amount: 0.2 })],
      '2026-03-01',
    );
    expect(draftLow.amount).toBeCloseTo(0.2, 8);
    expect(draftHigh.asset).toBe('BTC');
    expect(draftHigh.fromStorageLabel).toBe('OKX');
    expect(draftHigh.toStorageLabel).toBe('');
    expect(draftHigh.pairId).toBeUndefined();
    expect(draftHigh.purchaseDate).toBe('2026-03-01');
  });

  it('formatSpotAmountInput keeps 8-digit precision', () => {
    expect(formatSpotAmountInput(0.001591)).toBe('0.001591');
    expect(formatSpotAmountInput(0.00159)).toBe('0.00159');
  });

  it('buildTransferDraftFromPurchase preserves full amount precision', () => {
    const buy = makePurchase({ amount: 0.001591 });
    const draft = buildTransferDraftFromPurchase(buy, [buy], '2026-03-01');
    expect(draft.amount).toBeCloseTo(0.001591, 8);
    expect(formatSpotAmountInput(draft.amount)).toBe('0.001591');
  });

  it('parseSpotPurchase keeps optional time and createdAt', () => {
    const parsed = parseSpotPurchase({
      id: 'x',
      asset: 'BTC',
      purchaseDate: '2026-01-01',
      storageType: 'exchange',
      storageLabel: 'OKX',
      purchasePrice: 1,
      amount: 0.001591,
      purchaseTime: '18:15',
      createdAt: '2026-01-01T15:15:00.000Z',
    });
    expect(parsed?.purchaseTime).toBe('18:15');
    expect(parsed?.createdAt).toBe('2026-01-01T15:15:00.000Z');
  });

  it('buildTransferDraftFromPurchase does not mutate purchase', () => {
    const buy = Object.freeze(
      makePurchase({ dexWalletAddress: '0xAbC', amount: 1 }),
    );
    const before = JSON.stringify(buy);
    buildTransferDraftFromPurchase(buy, [buy], '2026-01-03');
    expect(JSON.stringify(buy)).toBe(before);
    expect(buy.dexWalletAddress).toBe('0xAbC');
  });

  it('edit transfer excludes current pair from source cost basis (WhiteBird scenario)', () => {
    const pairId = 'pair-di-whitebird';
    const fromKey = spotGroupKey({
      asset: 'BTC',
      storageType: 'exchange',
      storageLabel: 'WhiteBird',
    });
    const purchases: SpotPurchase[] = [
      makePurchase({
        id: 'b1',
        asset: 'BTC',
        purchaseDate: '2026-07-01',
        amount: 0.0004767,
        purchasePrice: 80_000,
        storageLabel: 'WhiteBird',
      }),
      makePurchase({
        id: 'b2',
        asset: 'BTC',
        purchaseDate: '2026-07-02',
        amount: 0.0004767,
        purchasePrice: 80_000,
        storageLabel: 'WhiteBird',
      }),
      makePurchase({
        id: 'sell1',
        side: 'sell',
        asset: 'BTC',
        purchaseDate: '2026-07-04',
        amount: 0.000487,
        purchasePrice: 82_000,
        storageLabel: 'WhiteBird',
        sourceStorageLabel: 'WhiteBird',
      }),
      makePurchase({
        id: 'out1',
        side: 'transfer_out',
        asset: 'BTC',
        purchaseDate: '2026-12-01',
        amount: 0.0004664,
        purchasePrice: 80_000,
        storageType: 'exchange',
        storageLabel: 'WhiteBird',
        transferPairId: pairId,
      }),
      makePurchase({
        id: 'in1',
        side: 'transfer_in',
        asset: 'BTC',
        purchaseDate: '2026-12-01',
        amount: 0.0004664,
        purchasePrice: 80_000,
        storageType: 'cold_wallet',
        storageLabel: 'AAVE_Trezor_2',
        transferPairId: pairId,
      }),
    ];
    expect(spotAvgCostBasis(purchases, fromKey)).toBe(0);
    expect(spotAvgCostBasis(purchases, fromKey, undefined, pairId)).toBeGreaterThan(0);
    expect(spotAvailableAmount(purchases, fromKey, undefined, pairId)).toBeCloseTo(0.0004664, 8);

    const editInput = {
      asset: 'BTC',
      purchaseDate: '2026-12-01',
      amount: 0.00046028,
      transferNetworkFee: 0.00000612,
      fromStorageType: 'exchange' as const,
      fromStorageLabel: 'WhiteBird',
      toStorageType: 'cold_wallet' as const,
      toStorageLabel: 'AAVE_Trezor_2',
      pairId,
    };
    const debit = spotTransferDebitAmount(editInput);
    expect(debit).toBeCloseTo(0.0004664, 8);
    expect(debit).toBeLessThanOrEqual(
      spotAvailableAmount(purchases, fromKey, undefined, pairId) + 1e-10,
    );

    const applied = applySpotTransferToPurchases(purchases, editInput, pairId);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    const out = applied.purchases.find((p) => p.transferPairId === pairId && spotSide(p) === 'transfer_out');
    const inn = applied.purchases.find((p) => p.transferPairId === pairId && spotSide(p) === 'transfer_in');
    expect(out?.amount).toBeCloseTo(0.0004664, 8);
    expect(inn?.amount).toBeCloseTo(0.00046028, 8);
    const movedCost = (out?.purchasePrice ?? 0) * (out?.amount ?? 0);
    expect(inn?.purchasePrice).toBeCloseTo(movedCost / 0.00046028, 4);
  });

  it('replace transfer sync: reverse then apply does not double destination holding', () => {
    const pairId = 'pair-sync';
    const buys: SpotPurchase[] = [
      makePurchase({
        id: 'b1',
        amount: 0.0004767,
        purchasePrice: 80_000,
        storageLabel: 'WhiteBird',
        purchaseDate: '2026-07-01',
      }),
      makePurchase({
        id: 'b2',
        amount: 0.0004767,
        purchasePrice: 80_000,
        storageLabel: 'WhiteBird',
        purchaseDate: '2026-07-02',
      }),
      makePurchase({
        id: 'sell1',
        side: 'sell',
        amount: 0.000487,
        purchasePrice: 82_000,
        storageLabel: 'WhiteBird',
        sourceStorageLabel: 'WhiteBird',
        purchaseDate: '2026-07-04',
      }),
    ];
    const oldOut = makePurchase({
      id: 'out-old',
      side: 'transfer_out',
      amount: 0.0004664,
      purchasePrice: 80_000,
      storageLabel: 'WhiteBird',
      transferPairId: pairId,
      portfolioSynced: true,
    });
    const oldIn = makePurchase({
      id: 'in-old',
      side: 'transfer_in',
      amount: 0.0004664,
      purchasePrice: 80_000,
      storageType: 'cold_wallet',
      storageLabel: 'AAVE_Trezor_2',
      transferPairId: pairId,
      portfolioSynced: true,
    });
    const holdings: CryptoHolding[] = [
      {
        id: 'h-trezor',
        asset: 'BTC',
        amount: 0.00205128 + 0.0004664,
        storageType: 'cold_wallet',
        storageLabel: 'AAVE_Trezor_2',
      },
    ];
    let nextHoldings = holdings;
    for (const leg of [oldOut, oldIn]) {
      nextHoldings = applySpotPortfolioSync(nextHoldings, leg, 'reverse').holdings;
    }
    const editInput = {
      asset: 'BTC',
      purchaseDate: '2026-12-01',
      amount: 0.00046028,
      transferNetworkFee: 0.00000612,
      fromStorageType: 'exchange' as const,
      fromStorageLabel: 'WhiteBird',
      toStorageType: 'cold_wallet' as const,
      toStorageLabel: 'AAVE_Trezor_2',
      pairId,
    };
    const applied = applySpotTransferToPurchases([...buys, oldOut, oldIn], editInput, pairId);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    nextHoldings = applySpotPortfolioSync(
      nextHoldings,
      { ...applied.out, side: 'transfer_out' },
      'apply',
    ).holdings;
    nextHoldings = applySpotPortfolioSync(
      nextHoldings,
      { ...applied.inn, side: 'transfer_in' },
      'apply',
    ).holdings;
    const trezor = nextHoldings.find((h) => h.storageLabel === 'AAVE_Trezor_2');
    expect(trezor?.amount).toBeCloseTo(0.00205128 + 0.00046028, 8);
  });

  it('buildSpotTransferPair without fee matches legacy amounts', () => {
    const input = {
      asset: 'BTC',
      purchaseDate: '2026-01-02',
      amount: 1,
      fromStorageType: 'exchange' as const,
      fromStorageLabel: 'A',
      toStorageType: 'exchange' as const,
      toStorageLabel: 'B',
    };
    const pair = buildSpotTransferPair(input, 100);
    expect(pair.out.amount).toBe(1);
    expect(pair.inn.amount).toBe(1);
    expect(pair.out.purchasePrice).toBe(100);
    expect(pair.inn.purchasePrice).toBe(100);
  });
});