import { describe, it, expect } from 'vitest';
import {
  applySpotPortfolioSync,
  spotTransferPortfolioAlreadyCounted,
  SPOT_SALE_PROCEEDS_ASSET,
} from './spotPortfolioSync';
import { type CryptoHolding } from '@/portfolioTypes';

describe('spotPortfolioSync', () => {
  const baseHoldings: CryptoHolding[] = [
    {
      id: 'h1',
      asset: 'BTC',
      amount: 0.5,
      storageType: 'exchange',
      storageLabel: 'Dzengi.com',
    },
  ];

  it('adds amount on buy apply', () => {
    const result = applySpotPortfolioSync(
      baseHoldings,
      {
        asset: 'BTC',
        amount: 0.1,
        purchasePrice: 50000,
        storageType: 'exchange',
        storageLabel: 'Dzengi.com',
        side: 'buy',
      },
      'apply',
    );
    expect(result.error).toBeUndefined();
    expect(result.holdings[0].amount).toBeCloseTo(0.6);
  });

  it('creates holding on buy apply when location is new', () => {
    const result = applySpotPortfolioSync(
      baseHoldings,
      {
        asset: 'ETH',
        amount: 2,
        purchasePrice: 2000,
        storageType: 'exchange',
        storageLabel: 'Binance',
        side: 'buy',
      },
      'apply',
    );
    expect(result.holdings).toHaveLength(2);
    expect(result.holdings[0].asset).toBe('ETH');
  });

  it('subtracts on sell apply, removes empty row, and credits USDT at sale place', () => {
    const result = applySpotPortfolioSync(
      baseHoldings,
      {
        asset: 'BTC',
        amount: 0.5,
        purchasePrice: 60000,
        storageType: 'exchange',
        storageLabel: 'Dzengi.com',
        side: 'sell',
      },
      'apply',
    );
    expect(result.error).toBeUndefined();
    expect(result.holdings).toHaveLength(1);
    expect(result.holdings[0].asset).toBe(SPOT_SALE_PROCEEDS_ASSET);
    expect(result.holdings[0].storageLabel).toBe('Dzengi.com');
    expect(result.holdings[0].amount).toBeCloseTo(30000);
  });

  it('debits purchase location and credits USDT at a different sale place', () => {
    const result = applySpotPortfolioSync(
      baseHoldings,
      {
        asset: 'BTC',
        amount: 0.2,
        purchasePrice: 65000,
        storageType: 'cold_wallet',
        storageLabel: 'KeyStone_ETH',
        side: 'sell',
        sourceStorageType: 'exchange',
        sourceStorageLabel: 'Dzengi.com',
      },
      'apply',
    );
    expect(result.error).toBeUndefined();
    expect(result.holdings).toHaveLength(2);

    const btc = result.holdings.find((h) => h.asset === 'BTC');
    const usdt = result.holdings.find((h) => h.asset === SPOT_SALE_PROCEEDS_ASSET);
    expect(btc?.storageLabel).toBe('Dzengi.com');
    expect(btc?.amount).toBeCloseTo(0.3);
    expect(usdt?.storageLabel).toBe('KeyStone_ETH');
    expect(usdt?.amount).toBeCloseTo(13000);
  });

  it('reverses prior buy on delete', () => {
    const result = applySpotPortfolioSync(
      baseHoldings,
      {
        asset: 'BTC',
        amount: 0.1,
        purchasePrice: 50000,
        storageType: 'exchange',
        storageLabel: 'Dzengi.com',
        side: 'buy',
      },
      'reverse',
    );
    expect(result.holdings[0].amount).toBeCloseTo(0.4);
  });

  it('reverses sell by restoring asset and removing USDT proceeds', () => {
    const afterSell = applySpotPortfolioSync(
      baseHoldings,
      {
        asset: 'BTC',
        amount: 0.2,
        purchasePrice: 100,
        storageType: 'cold_wallet',
        storageLabel: 'KeyStone_ETH',
        side: 'sell',
        sourceStorageType: 'exchange',
        sourceStorageLabel: 'Dzengi.com',
      },
      'apply',
    ).holdings;

    const reversed = applySpotPortfolioSync(
      afterSell,
      {
        asset: 'BTC',
        amount: 0.2,
        purchasePrice: 100,
        storageType: 'cold_wallet',
        storageLabel: 'KeyStone_ETH',
        side: 'sell',
        sourceStorageType: 'exchange',
        sourceStorageLabel: 'Dzengi.com',
      },
      'reverse',
    );

    expect(reversed.error).toBeUndefined();
    expect(reversed.holdings).toHaveLength(1);
    expect(reversed.holdings[0].asset).toBe('BTC');
    expect(reversed.holdings[0].amount).toBeCloseTo(0.5);
  });

  it('spotTransferPortfolioAlreadyCounted when destination has at least transfer amount', () => {
    const holdings: CryptoHolding[] = [
      {
        id: 'h1',
        asset: 'BTC',
        amount: 0.00205128,
        storageType: 'cold_wallet',
        storageLabel: 'AAVE_Trezor_2',
      },
    ];
    expect(
      spotTransferPortfolioAlreadyCounted(
        holdings,
        'BTC',
        'cold_wallet',
        'AAVE_Trezor_2',
        0.0004664,
      ),
    ).toBe(true);
    expect(
      spotTransferPortfolioAlreadyCounted(
        holdings,
        'BTC',
        'cold_wallet',
        'AAVE_Trezor_2',
        0.01,
      ),
    ).toBe(false);
    expect(
      spotTransferPortfolioAlreadyCounted(holdings, 'BTC', 'cold_wallet', 'Ledger', 0.1),
    ).toBe(false);
  });
});
