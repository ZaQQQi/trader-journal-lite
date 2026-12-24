/** @vitest-environment node */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('viem', async () => {
  const actual = await vi.importActual<typeof import('viem')>('viem');
  return {
    ...actual,
    createPublicClient: vi.fn(),
  };
});

import { createPublicClient } from 'viem';
import { clearOnchainBalancesCache, fetchOnchainBalances } from './onchainBalances.ts';

const createPublicClientMock = vi.mocked(createPublicClient);

afterEach(() => {
  clearOnchainBalancesCache();
  vi.clearAllMocks();
});

describe('fetchOnchainBalances', () => {
  it('returns native + erc20 amounts from mocked viem client', async () => {
    createPublicClientMock.mockReturnValue({
      getBalance: vi.fn().mockResolvedValue(2_000_000_000_000_000_000n),
      multicall: vi.fn().mockResolvedValue([
        { status: 'success', result: 1_500_000n },
      ]),
    } as never);

    const snap = await fetchOnchainBalances({
      address: '0x1111111111111111111111111111111111111111',
      tokens: [
        { kind: 'native', chain: 'ethereum', symbol: 'ETH', decimals: 18 },
        {
          kind: 'erc20',
          chain: 'ethereum',
          address: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
          symbol: 'USDT',
          decimals: 6,
        },
      ],
      bypassCache: true,
    });

    expect(snap.cached).toBe(false);
    expect(snap.balances).toHaveLength(2);
    expect(snap.balances[0]?.amount).toBeCloseTo(2);
    expect(snap.balances[1]?.amount).toBeCloseTo(1.5);
    expect(snap.balances.every((b) => b.error == null)).toBe(true);
  });

  it('serves cache within 60s and surfaces RPC errors without throwing', async () => {
    createPublicClientMock.mockReturnValue({
      getBalance: vi.fn().mockRejectedValue(new Error('rpc timeout')),
      multicall: vi.fn(),
    } as never);

    const first = await fetchOnchainBalances({
      address: '0x1111111111111111111111111111111111111111',
      tokens: [{ kind: 'native', chain: 'base', symbol: 'ETH', decimals: 18 }],
      bypassCache: true,
    });
    expect(first.balances[0]?.amount).toBeNull();
    expect(first.balances[0]?.error).toMatch(/rpc timeout/i);

    createPublicClientMock.mockClear();
    const second = await fetchOnchainBalances({
      address: '0x1111111111111111111111111111111111111111',
      tokens: [{ kind: 'native', chain: 'base', symbol: 'ETH', decimals: 18 }],
    });
    expect(second.cached).toBe(true);
    expect(createPublicClientMock).not.toHaveBeenCalled();
  });
});
