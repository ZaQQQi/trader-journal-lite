import { describe, expect, it } from 'vitest';
import { mergeSpotPurchases, parseSpotCsv } from '@/spotImport';
import { type SpotPurchase } from '@/spotTypes';

function makePurchase(overrides: Partial<SpotPurchase> = {}): SpotPurchase {
  return {
    id: 'p1',
    asset: 'BTC',
    purchaseDate: '2026-01-15',
    storageType: 'exchange',
    storageLabel: 'Binance',
    purchasePrice: 95000,
    amount: 0.01,
    ...overrides,
  };
}

describe('parseSpotCsv', () => {
  it('parses headered CSV row', () => {
    const csv = `asset,purchaseDate,storageType,storageLabel,purchasePrice,amount
BTC,2026-01-15,exchange,Binance,95000,0.01`;
    const result = parseSpotCsv(csv);
    expect(result.errors).toEqual([]);
    expect(result.purchases).toHaveLength(1);
    expect(result.purchases[0]?.asset).toBe('BTC');
    expect(result.purchases[0]?.amount).toBe(0.01);
  });

  it('accepts Russian date format', () => {
    const csv = `asset,purchaseDate,storageType,storageLabel,purchasePrice,amount
ETH,15.02.2026,dex,Hyperliquid,3200,1.5`;
    const result = parseSpotCsv(csv);
    expect(result.purchases).toHaveLength(1);
    expect(result.purchases[0]?.purchaseDate).toBe('2026-02-15');
  });

  it('reports unknown storage type', () => {
    const csv = `asset,purchaseDate,storageType,storageLabel,purchasePrice,amount
SOL,2026-01-01,unknown,Nowhere,100,1`;
    const result = parseSpotCsv(csv);
    expect(result.purchases).toHaveLength(1);
    expect(result.purchases[0]?.storageLabel).toBe('Nowhere');
    expect(result.purchases[0]?.storageType).toBe('exchange');
  });

  it('returns error for empty file', () => {
    const result = parseSpotCsv('');
    expect(result.errors).toContain('Файл пуст');
  });

  it('parses date-first rows without header', () => {
    const csv = `15.01.2025,MARSCOIN,dex,Dexscreener,0.12,5000
20.02.2025,MARSCOIN,exchange,OKX,0.15,2000`;
    const result = parseSpotCsv(csv);
    expect(result.errors).toEqual([]);
    expect(result.purchases).toHaveLength(2);
    expect(result.purchases[0]?.asset).toBe('MARSCOIN');
    expect(result.purchases[0]?.purchaseDate).toBe('2025-01-15');
  });

  it('parses grouped asset blocks', () => {
    const csv = `MARSCOIN
2025-03-01,dex,Dexscreener,0.12,5000
GRAM
2025-04-01,exchange,Bybit,0.02,1000`;
    const result = parseSpotCsv(csv);
    expect(result.errors).toEqual([]);
    expect(result.purchases).toHaveLength(2);
    expect(result.purchases.map((p) => p.asset)).toEqual(['MARSCOIN', 'GRAM']);
  });

  it('parses CoinMarketCap transaction export', () => {
    const csv = `Date (UTC+0:00),Token,Type,Price (USD),Amount,Notes
2025-01-10 12:00:00,BTC,buy,92000,0.001,Binance`;
    const result = parseSpotCsv(csv);
    expect(result.purchases).toHaveLength(1);
    expect(result.purchases[0]?.asset).toBe('BTC');
    expect(result.purchases[0]?.storageLabel).toBe('Binance');
    expect(result.purchases[0]?.side).toBe('buy');
  });
});

describe('mergeSpotPurchases', () => {
  it('replaces all purchases in replace mode', () => {
    const existing = [makePurchase({ id: 'old' })];
    const imported = [makePurchase({ id: 'new', asset: 'ETH' })];
    const merged = mergeSpotPurchases(existing, imported, 'replace');
    expect(merged).toHaveLength(1);
    expect(merged[0]?.asset).toBe('ETH');
  });

  it('appends only non-duplicate purchases', () => {
    const existing = [makePurchase()];
    const duplicate = makePurchase({ id: 'p2' });
    const fresh = makePurchase({ id: 'p3', asset: 'ETH', purchaseDate: '2026-02-01' });
    const merged = mergeSpotPurchases(existing, [duplicate, fresh], 'append');
    expect(merged).toHaveLength(2);
    expect(merged.some((p) => p.asset === 'ETH')).toBe(true);
  });

  it('sorts merged list by purchaseDate descending', () => {
    const older = makePurchase({ id: 'a', purchaseDate: '2026-01-01' });
    const newer = makePurchase({ id: 'b', purchaseDate: '2026-03-01', asset: 'ETH' });
    const merged = mergeSpotPurchases([older], [newer], 'append');
    expect(merged[0]?.purchaseDate).toBe('2026-03-01');
  });
});
