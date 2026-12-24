import type { EvmOnChainChain } from '../src/evmChains.ts';

export type KnownErc20Token = {
  address: `0x${string}`;
  symbol: string;
  name: string;
  decimals: number;
  /** Stable ≈ $1 when Blockscout / price feed is unavailable. */
  fixedUsd?: number;
};

/**
 * Major stables via RPC balanceOf (supplements Blockscout where missing or slow).
 */
export const KNOWN_ERC20_BY_CHAIN: Partial<Record<EvmOnChainChain, KnownErc20Token[]>> = {
  arbitrum: [
    {
      address: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9',
      symbol: 'USDT',
      name: 'Tether USD',
      decimals: 6,
      fixedUsd: 1,
    },
    {
      address: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
      symbol: 'USDC',
      name: 'USD Coin',
      decimals: 6,
      fixedUsd: 1,
    },
    {
      address: '0xFF970A61A0b01C1B781fBA3fDe0B0E69F4e0e1',
      symbol: 'USDC.e',
      name: 'Bridged USDC',
      decimals: 6,
      fixedUsd: 1,
    },
    {
      address: '0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1',
      symbol: 'DAI',
      name: 'Dai Stablecoin',
      decimals: 18,
      fixedUsd: 1,
    },
  ],
  bsc: [
    {
      address: '0x55d398326f99059fF775485246999027B3197955',
      symbol: 'USDT',
      name: 'Tether USD',
      decimals: 18,
      fixedUsd: 1,
    },
    {
      address: '0x8AC76a51cc950d9822ED1124e09c65e0E220b674',
      symbol: 'USDC',
      name: 'USD Coin',
      decimals: 18,
      fixedUsd: 1,
    },
    {
      address: '0xe9e7CEA3DedcA5984780Bafc599bD9ADe09d65A7',
      symbol: 'BUSD',
      name: 'Binance USD',
      decimals: 18,
      fixedUsd: 1,
    },
  ],
  avalanche: [
    {
      address: '0x9702230A8Ea53601f5cD2dc0f403c7ffb4e3ec1F',
      symbol: 'USDT',
      name: 'Tether USD',
      decimals: 6,
      fixedUsd: 1,
    },
    {
      address: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E',
      symbol: 'USDC',
      name: 'USD Coin',
      decimals: 6,
      fixedUsd: 1,
    },
  ],
};
