import { describe, expect, it } from 'vitest';
import { cryptoQuotesDiverge, pickCryptoUsdQuote } from './priceAlertQuotes.ts';

describe('pickCryptoUsdQuote', () => {
  it('prefers Yahoo when CoinGecko diverges (CASHCAT)', () => {
    expect(pickCryptoUsdQuote(0.00313, 0.10974)).toBe(0.10974);
  });

  it('keeps CoinGecko when prices agree', () => {
    expect(pickCryptoUsdQuote(50.1, 50.2)).toBe(50.1);
  });

  it('uses Yahoo when CoinGecko missing', () => {
    expect(pickCryptoUsdQuote(null, 1.05)).toBe(1.05);
  });
});

describe('cryptoQuotesDiverge', () => {
  it('detects large ratio mismatch', () => {
    expect(cryptoQuotesDiverge(0.003, 0.11)).toBe(true);
    expect(cryptoQuotesDiverge(100, 101)).toBe(false);
  });
});
