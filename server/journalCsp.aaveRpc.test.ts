/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import { AAVE_MARKETS, type AaveMarketConfig } from '../src/aaveMarkets.ts';
import { JOURNAL_CSP_AAVE_RPC_HOSTS, JOURNAL_CSP_CONNECT_HOSTS } from './journalCsp.ts';

describe('CSP allows AAVE RPC origins', () => {
  it('every aaveMarkets rpcUrl origin is in connect-src allowlist', () => {
    const allowed = new Set<string>([
      ...JOURNAL_CSP_CONNECT_HOSTS,
      ...JOURNAL_CSP_AAVE_RPC_HOSTS,
    ]);
    const markets = Object.values(AAVE_MARKETS) as AaveMarketConfig[];
    for (const market of markets) {
      for (const url of market.rpcUrls) {
        const origin = new URL(url).origin;
        expect(allowed.has(origin), `${market.id} missing CSP for ${origin}`).toBe(true);
      }
    }
  });
});
