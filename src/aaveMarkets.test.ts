import { describe, expect, it } from 'vitest';
import { formatAaveLoadError } from '@/aaveApi';
import { AAVE_MARKETS } from '@/aaveMarkets';

describe('AAVE_MARKETS rpcUrls', () => {
  it('lists https fallbacks for every market', () => {
    for (const market of Object.values(AAVE_MARKETS)) {
      expect(market.rpcUrls.length).toBeGreaterThanOrEqual(2);
      for (const url of market.rpcUrls) {
        expect(url.startsWith('https://')).toBe(true);
      }
    }
  });

  it('prefers publicnode over official arb1 for Arbitrum', () => {
    expect(AAVE_MARKETS.arbitrum.rpcUrls[0]).toContain('publicnode');
    expect(AAVE_MARKETS.arbitrum.rpcUrls).toContain('https://arb1.arbitrum.io/rpc');
  });
});

describe('formatAaveLoadError', () => {
  it('collapses verbose viem HTTP failures', () => {
    const msg = formatAaveLoadError(
      new Error(
        'HTTP request failed.\n\nURL: https://arb1.arbitrum.io/rpc\nRequest body: {"method":"eth_call"}',
      ),
    );
    expect(msg).toMatch(/RPC/i);
    expect(msg.length).toBeLessThan(160);
    expect(msg).not.toContain('Request body');
  });
});
