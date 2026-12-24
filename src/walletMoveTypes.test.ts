import { describe, expect, it } from 'vitest';
import {
  buildWalletMoveHeadline,
  classifyTransferGroup,
  resolveWalletMoveTone,
} from '@/walletMoveTypes';

describe('walletMoveTypes', () => {
  it('classifies outbound+inbound as swap', () => {
    const event = classifyTransferGroup({
      chain: 'ethereum',
      txHash: '0xabc',
      time: 1,
      walletAddress: '0x5cbc6299fab3320e7758ac97fd4ca45e5b722059',
      outbound: [{ symbol: 'ETH', amount: 2785, usd: 6_420_000 }],
      inbound: [{ symbol: 'USDS', amount: 6_420_000, usd: 6_420_000 }],
      protocol: 'CoWSwap',
      counterparty: '0x9008d19f58aabd9ed0d60971565aa8510560ab41',
      explorerUrl: 'https://eth.blockscout.com/tx/0xabc',
    });
    expect(event.kind).toBe('swap');
    expect(event.usdNotional).toBe(6_420_000);
    expect(event.protocol).toBe('CoWSwap');
  });

  it('builds Russian CoWSwap-style headline', () => {
    const event = classifyTransferGroup({
      chain: 'ethereum',
      txHash: '0xabc',
      time: 1,
      walletAddress: '0x5cbc6299fab3320e7758ac97fd4ca45e5b722059',
      outbound: [{ symbol: 'ETH', amount: 2785, usd: 6_420_000 }],
      inbound: [{ symbol: 'USDS', amount: 6_420_000, usd: 6_420_000 }],
      protocol: 'CoWSwap',
      counterparty: null,
      explorerUrl: 'https://eth.blockscout.com/tx/0xabc',
    });
    const headline = buildWalletMoveHeadline(event, 'ФОНД ЭФИРИУМА', 'ru');
    expect(headline).toContain('продал');
    expect(headline).toContain('ETH');
    expect(headline).toContain('USDS');
    expect(headline).toContain('CoWSwap');
    expect(headline).toMatch(/6[,.]42/);
  });

  it('frames stable→asset as buy (yellow tone) and asset→stable as sell', () => {
    const buy = classifyTransferGroup({
      chain: 'ethereum',
      txHash: '0xbuy',
      time: 1,
      walletAddress: '0xabc',
      outbound: [{ symbol: 'USDC', amount: 1000, usd: 1000 }],
      inbound: [{ symbol: 'ETH', amount: 0.4, usd: 1000 }],
      protocol: 'Uniswap',
      counterparty: null,
      explorerUrl: 'https://eth.blockscout.com/tx/0xbuy',
    });
    expect(resolveWalletMoveTone(buy)).toBe('buy');
    expect(buildWalletMoveHeadline(buy, 'W', 'ru')).toMatch(/купил/);

    const sell = classifyTransferGroup({
      chain: 'ethereum',
      txHash: '0xsell',
      time: 1,
      walletAddress: '0xabc',
      outbound: [{ symbol: 'ETH', amount: 1, usd: 2500 }],
      inbound: [{ symbol: 'USDC', amount: 2500, usd: 2500 }],
      protocol: 'CoWSwap',
      counterparty: null,
      explorerUrl: 'https://eth.blockscout.com/tx/0xsell',
    });
    expect(resolveWalletMoveTone(sell)).toBe('sell');
    expect(buildWalletMoveHeadline(sell, 'W', 'ru')).toMatch(/продал/);
  });

  it('classifies one-way outbound as send', () => {
    const event = classifyTransferGroup({
      chain: 'ethereum',
      txHash: '0xdef',
      time: 2,
      walletAddress: '0xabc',
      outbound: [{ symbol: 'USDC', amount: 1000, usd: 1000 }],
      inbound: [],
      protocol: null,
      counterparty: '0x111',
      explorerUrl: 'https://eth.blockscout.com/tx/0xdef',
    });
    expect(event.kind).toBe('send');
    expect(buildWalletMoveHeadline(event, 'Wallet', 'en')).toMatch(/sent/i);
  });

  it('filters conceptually via usdNotional for minUsd callers', () => {
    const small = classifyTransferGroup({
      chain: 'base',
      txHash: '0x1',
      time: 3,
      walletAddress: '0xabc',
      outbound: [{ symbol: 'USDC', amount: 5, usd: 5 }],
      inbound: [],
      protocol: null,
      counterparty: null,
      explorerUrl: 'https://base.blockscout.com/tx/0x1',
    });
    expect(small.usdNotional).toBe(5);
  });
});
