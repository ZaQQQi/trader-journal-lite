import { describe, expect, it } from 'vitest';
import { EVM_CHAIN_LIST, EVM_ONCHAIN_CHAINS } from '@/evmChains';

describe('top EVM chains', () => {
  it('tracks 30 networks', () => {
    expect(EVM_ONCHAIN_CHAINS).toHaveLength(30);
    expect(new Set(EVM_ONCHAIN_CHAINS).size).toBe(30);
  });

  it('keeps a public https rpc on every chain', () => {
    for (const chain of EVM_CHAIN_LIST) {
      expect(chain.rpcUrl.startsWith('https://')).toBe(true);
      expect(chain.nativeSymbol.length).toBeGreaterThan(0);
      expect(chain.nativeDecimals).toBeGreaterThan(0);
    }
  });
});
