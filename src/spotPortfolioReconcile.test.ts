import { describe, expect, it } from 'vitest';
import { type CryptoHolding } from '@/portfolioTypes';
import {
  buildReconcileTransferDraft,
  reconcileSpotWithPortfolio,
  spotPortfolioAmountsMatch,
} from '@/spotPortfolioReconcile';
import { type SpotPurchase } from '@/spotTypes';

function holding(overrides: Partial<CryptoHolding> = {}): CryptoHolding {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    asset: 'BTC',
    amount: 1,
    storageType: 'exchange',
    storageLabel: 'OKX',
    ...overrides,
  };
}

function buy(overrides: Partial<SpotPurchase> = {}): SpotPurchase {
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

describe('spotPortfolioReconcile', () => {
  it('match when amounts agree within dust', () => {
    expect(spotPortfolioAmountsMatch(1, 1)).toBe(true);
    expect(spotPortfolioAmountsMatch(1, 1 + 1e-9)).toBe(true);
  });

  it('reports mismatch', () => {
    const rows = reconcileSpotWithPortfolio([buy({ amount: 1 })], [holding({ amount: 0.5 })], 'BTC');
    expect(rows.some((r) => r.status === 'mismatch')).toBe(true);
  });

  it('spot only and portfolio only', () => {
    const rows = reconcileSpotWithPortfolio(
      [buy({ amount: 1, storageLabel: 'OKX' })],
      [holding({ amount: 1, storageLabel: 'WhiteBird' })],
      'BTC',
    );
    expect(rows.filter((r) => r.status === 'spotOnly')).toHaveLength(1);
    expect(rows.filter((r) => r.status === 'portfolioOnly')).toHaveLength(1);
  });

  it('buildReconcileTransferDraft never sets identical from and to', () => {
    const rows = reconcileSpotWithPortfolio(
      [buy({ amount: 1, storageLabel: 'OKX' })],
      [holding({ amount: 0.5, storageLabel: 'OKX' })],
      'BTC',
    );
    const rec = rows.find((r) => r.storageLabel === 'OKX' && r.status === 'mismatch');
    expect(rec).toBeDefined();
    const draft = buildReconcileTransferDraft(
      { asset: 'BTC', storageType: 'exchange', storageLabel: 'OKX', key: rec!.key },
      rec!,
      rows,
      '2026-04-01',
    );
    expect(draft).not.toBeNull();
    expect(draft!.fromStorageLabel).toBe('OKX');
    expect(
      draft!.toStorageLabel === '' ||
        draft!.toStorageLabel !== draft!.fromStorageLabel ||
        draft!.toStorageType !== draft!.fromStorageType,
    ).toBe(true);
  });

  it('buildReconcileTransferDraft picks unique portfolio excess target', () => {
    const rows = reconcileSpotWithPortfolio(
      [buy({ amount: 1, storageLabel: 'OKX' })],
      [
        holding({ amount: 0.5, storageLabel: 'OKX' }),
        holding({ amount: 0.3, storageLabel: 'WhiteBird' }),
      ],
      'BTC',
    );
    const okx = rows.find((r) => r.storageLabel === 'OKX' && r.delta > 0);
    const draft = buildReconcileTransferDraft(
      { asset: 'BTC', storageType: 'exchange', storageLabel: 'OKX', key: okx!.key },
      okx!,
      rows,
      '2026-04-02',
    );
    expect(draft?.toStorageLabel).toBe('WhiteBird');
  });

  it('buildReconcileTransferDraft leaves empty to when multiple portfolio targets', () => {
    const rows = reconcileSpotWithPortfolio(
      [buy({ amount: 2, storageLabel: 'OKX' })],
      [
        holding({ amount: 0.5, storageLabel: 'WB1' }),
        holding({ amount: 0.5, storageLabel: 'WB2' }),
      ],
      'BTC',
    );
    const okx = rows.find((r) => r.storageLabel === 'OKX');
    const draft = buildReconcileTransferDraft(
      { asset: 'BTC', storageType: 'exchange', storageLabel: 'OKX', key: okx!.key },
      okx!,
      rows,
      '2026-04-03',
    );
    expect(draft?.fromStorageLabel).toBe('OKX');
    expect(draft?.toStorageLabel).toBe('');
  });
});