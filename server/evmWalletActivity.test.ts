import { describe, expect, it } from 'vitest';
import { buildEventsFromTransfers, inferMissingSwapLeg } from './evmWalletActivity.ts';

const WALLET = '0x5CBC6299faB3320E7758ac97fd4CA45E5B722059';
const COW = '0x9008D19f58AAbD9eD0D60971565AA8510560ab41';

describe('buildEventsFromTransfers', () => {
  it('groups CoW-like ETH out + USDS in into a swap with protocol', () => {
    const events = buildEventsFromTransfers(
      'ethereum',
      WALLET,
      [
        {
          transaction_hash: '0xabc123',
          timestamp: '2026-10-26T12:00:00.000000Z',
          from: { hash: WALLET },
          to: {
            hash: COW,
            is_contract: true,
            name: 'GPv2Settlement',
            metadata: { tags: [{ meta: { projectName: 'CoW Protocol' }, name: 'CoW' }] },
          },
          token: {
            symbol: 'WETH',
            name: 'Wrapped Ether',
            decimals: '18',
            exchange_rate: '2305',
          },
          total: { value: '2785000000000000000000', decimals: '18' },
        },
        {
          transaction_hash: '0xabc123',
          timestamp: '2026-10-26T12:00:00.000000Z',
          from: { hash: COW, is_contract: true },
          to: { hash: WALLET },
          token: {
            symbol: 'USDS',
            name: 'USDS',
            decimals: '18',
            exchange_rate: '1',
          },
          total: { value: '6420000000000000000000000', decimals: '18' },
        },
      ],
      100,
    );

    expect(events).toHaveLength(1);
    const event = events[0]!;
    expect(event.kind).toBe('swap');
    expect(event.sold?.symbol).toBe('WETH');
    expect(event.bought?.symbol).toBe('USDS');
    expect(event.protocol).toBe('CoWSwap');
    expect(event.usdNotional).toBeGreaterThan(1_000_000);
  });

  it('infers sold WETH from CoW batch when address feed only shows USDS in', () => {
    const inferred = inferMissingSwapLeg(
      WALLET,
      {
        outbound: [],
        inbound: [{ symbol: 'USDS', amount: 1_151_954, usd: 1_151_954 }],
        protocol: 'CoWSwap',
      },
      [
        {
          transaction_hash: '0xcow',
          timestamp: null,
          from: { hash: '0xba3cb44900000000000000000000000000000000' },
          to: { hash: COW, name: 'GPv2Settlement', metadata: { tags: [{ meta: { projectName: 'CoW Protocol' } }] } },
          token: { symbol: 'WETH', name: 'WETH', decimals: '18', exchange_rate: '2305' },
          total: { value: '500000000000000000000', decimals: '18' },
        },
        {
          transaction_hash: '0xcow',
          timestamp: null,
          from: { hash: COW },
          to: { hash: WALLET },
          token: { symbol: 'USDS', name: 'USDS', decimals: '18', exchange_rate: '1' },
          total: { value: '1151954301012176846127104', decimals: '18' },
        },
      ],
    );
    expect(inferred.outbound[0]?.symbol).toBe('WETH');
    expect(inferred.outbound[0]?.amount).toBeCloseTo(500, 0);
    expect(inferred.inbound[0]?.symbol).toBe('USDS');
  });

  it('drops events below minUsd', () => {
    const events = buildEventsFromTransfers(
      'ethereum',
      WALLET,
      [
        {
          transaction_hash: '0xsmall',
          timestamp: '2026-10-26T12:00:00.000000Z',
          from: { hash: WALLET },
          to: { hash: '0x1111111111111111111111111111111111111111' },
          token: { symbol: 'USDC', name: 'USDC', decimals: '6', exchange_rate: '1' },
          total: { value: '5000000', decimals: '6' },
        },
      ],
      100,
    );
    expect(events).toHaveLength(0);
  });
});
