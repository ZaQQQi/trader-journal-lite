import { describe, expect, it, vi, afterEach } from 'vitest';
import { fetchBitcoinWalletSnapshot } from './bitcoinWallet.ts';

describe('fetchBitcoinWalletSnapshot', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects invalid addresses', async () => {
    await expect(fetchBitcoinWalletSnapshot('0xabc')).rejects.toThrow(/Invalid Bitcoin/);
  });

  it('computes balance and maps txs from mempool payloads', async () => {
    const address = 'bc1qszp0kxgzhm4cmpd03ugerp8lw6syrgvklgjr2g';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.includes('/v1/prices')) {
          return new Response(JSON.stringify({ USD: 80_000 }), { status: 200 });
        }
        if (url.endsWith(`/address/${address}`)) {
          return new Response(
            JSON.stringify({
              address,
              chain_stats: {
                funded_txo_sum: 200_000_000,
                spent_txo_sum: 50_000_000,
                tx_count: 2,
              },
              mempool_stats: {
                funded_txo_sum: 0,
                spent_txo_sum: 0,
                tx_count: 0,
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes('/txs')) {
          return new Response(
            JSON.stringify([
              {
                txid: 'aaa111',
                fee: 250,
                vin: [
                  {
                    prevout: {
                      scriptpubkey_address: address,
                      value: 50_000_000,
                    },
                  },
                ],
                vout: [
                  {
                    scriptpubkey_address: '15KX28iWFxkGRhqaNsZgPRCbs1599Jtp3H',
                    value: 49_999_750,
                  },
                ],
                status: { confirmed: true, block_height: 100, block_time: 1_700_000_000 },
              },
            ]),
            { status: 200 },
          );
        }
        return new Response('not found', { status: 404 });
      }),
    );

    const snap = await fetchBitcoinWalletSnapshot(address);
    expect(snap.balanceSats).toBe(150_000_000);
    expect(snap.balanceBtc).toBe(1.5);
    expect(snap.usdValue).toBe(120_000);
    expect(snap.transactions).toHaveLength(1);
    expect(snap.transactions[0]?.direction).toBe('out');
    expect(snap.transactions[0]?.netBtc).toBeCloseTo(-0.5, 8);
  });
});
