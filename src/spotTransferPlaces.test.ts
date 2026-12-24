import { describe, expect, it } from 'vitest';
import { type CryptoHolding } from '@/portfolioTypes';
import {
  buildSpotTransferPlaceSelectGroups,
  listSpotTransferPlaceOptions,
} from '@/spotTransferPlaces';
import { type SpotPurchase } from '@/spotTypes';

function holding(overrides: Partial<CryptoHolding> = {}): CryptoHolding {
  return {
    id: overrides.id ?? 'h1',
    asset: 'BTC',
    amount: 1,
    storageType: 'cold_wallet',
    storageLabel: 'AAVE_Trezor_2',
    ...overrides,
  };
}

function buy(overrides: Partial<SpotPurchase> = {}): SpotPurchase {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    asset: 'BTC',
    purchaseDate: '2026-01-01',
    storageType: 'cold_wallet',
    storageLabel: 'Trezor',
    purchasePrice: 100,
    amount: 1,
    side: 'buy',
    ...overrides,
  };
}

describe('listSpotTransferPlaceOptions', () => {
  it('lists portfolio cold_wallet label above presets without duplicates', () => {
    const opts = listSpotTransferPlaceOptions({
      storageType: 'cold_wallet',
      holdings: [holding()],
      purchases: [buy({ storageLabel: 'My Cold' })],
    });
    const labels = opts.map((o) => o.label);
    expect(labels[0]).toBe('AAVE_Trezor_2');
    expect(opts[0]?.source).toBe('portfolio');
    expect(labels).toContain('Ledger');
    expect(labels).toContain('My Cold');
    expect(labels.filter((l) => l.toLowerCase() === 'trezor')).toHaveLength(1);
    expect(labels.find((l) => l.toLowerCase() === 'trezor')).toBe('Trezor');
  });

  it('preserves portfolio spelling when spot has same label different case', () => {
    const opts = listSpotTransferPlaceOptions({
      storageType: 'cold_wallet',
      holdings: [holding({ storageLabel: 'AAVE_Trezor_2' })],
      purchases: [buy({ storageLabel: 'aave_trezor_2' })],
    });
    const row = opts.find((o) => o.label.toLowerCase() === 'aave_trezor_2');
    expect(row?.label).toBe('AAVE_Trezor_2');
    expect(row?.source).toBe('portfolio');
  });
});

describe('buildSpotTransferPlaceSelectGroups', () => {
  it('groups portfolio and others by type for cold_wallet', () => {
    const groups = buildSpotTransferPlaceSelectGroups({
      storageType: 'cold_wallet',
      holdings: [holding()],
      purchases: [buy({ storageLabel: 'Trezor' })],
      role: 'to',
    });
    expect(groups.portfolio.map((o) => o.label)).toContain('AAVE_Trezor_2');
    expect(groups.others.map((o) => o.label)).toContain('Ledger');
    expect(groups.others.map((o) => o.label)).toContain('Trezor');
    expect(groups.portfolio.map((o) => o.label)).not.toContain('Ledger');
  });

  it('puts exchange cold wallet into neither group when type is exchange', () => {
    const groups = buildSpotTransferPlaceSelectGroups({
      storageType: 'exchange',
      holdings: [holding()],
      purchases: [],
      role: 'to',
    });
    expect(groups.portfolio).toHaveLength(0);
    expect(groups.others.map((o) => o.label)).not.toContain('AAVE_Trezor_2');
  });

  it('from list shows only places with asset balance; WhiteBird hidden by default', () => {
    const purchases: SpotPurchase[] = [
      buy({
        asset: 'BTC',
        storageType: 'exchange',
        storageLabel: 'OKX',
        amount: 0.001591,
      }),
      buy({
        asset: 'BTC',
        storageType: 'exchange',
        storageLabel: 'WhiteBird',
        amount: 0.00000001,
      }),
    ];
    const holdings: CryptoHolding[] = [
      {
        id: 'h-okx',
        asset: 'BTC',
        amount: 1,
        storageType: 'exchange',
        storageLabel: 'OKX',
      },
      {
        id: 'h-wb',
        asset: 'BTC',
        amount: 1,
        storageType: 'exchange',
        storageLabel: 'WhiteBird',
      },
    ];
    const groups = buildSpotTransferPlaceSelectGroups({
      storageType: 'exchange',
      holdings,
      purchases,
      role: 'from',
      asset: 'BTC',
    });
    const balanceLabels = groups.withBalance.map((o) => o.label);
    expect(balanceLabels).toContain('OKX');
    const okx = groups.withBalance.find((o) => o.label === 'OKX');
    expect(okx?.availableAmount).toBeCloseTo(0.001591, 8);
    expect(balanceLabels).not.toContain('WhiteBird');
    expect(groups.others.map((o) => o.label)).toContain('WhiteBird');
  });

  it('dedupes spot and portfolio to AAVE_Trezor_2 in portfolio group', () => {
    const groups = buildSpotTransferPlaceSelectGroups({
      storageType: 'cold_wallet',
      holdings: [holding({ storageLabel: 'AAVE_Trezor_2' })],
      purchases: [buy({ storageLabel: 'aave_trezor_2' })],
      role: 'to',
    });
    const row = groups.portfolio.find((o) => o.label.toLowerCase() === 'aave_trezor_2');
    expect(row?.label).toBe('AAVE_Trezor_2');
    expect(row?.source).toBe('portfolio');
    expect(
      groups.others.filter((o) => o.label.toLowerCase() === 'aave_trezor_2'),
    ).toHaveLength(0);
  });

  it('injects selected draft label into others when no balance', () => {
    const groups = buildSpotTransferPlaceSelectGroups({
      storageType: 'exchange',
      holdings: [],
      purchases: [],
      role: 'from',
      asset: 'BTC',
      selectedLabel: 'DraftPlace',
    });
    expect(groups.withBalance).toHaveLength(0);
    expect(groups.others.map((o) => o.label)).toContain('DraftPlace');
  });

  it('injects selected label with balance into withBalance for draft', () => {
    const purchases = [
      buy({
        asset: 'BTC',
        storageType: 'exchange',
        storageLabel: 'Binance CEO',
        amount: 0.5,
      }),
    ];
    const groups = buildSpotTransferPlaceSelectGroups({
      storageType: 'exchange',
      holdings: [],
      purchases,
      role: 'from',
      asset: 'BTC',
      selectedLabel: 'Binance CEO',
    });
    expect(groups.withBalance.map((o) => o.label)).toContain('Binance CEO');
    expect(groups.withBalance[0]?.availableAmount).toBeCloseTo(0.5, 8);
  });
});