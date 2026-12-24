/** P2-4 read-only on-chain networks (subset of full EVM list). */
export const ONCHAIN_READ_CHAINS = ['ethereum', 'arbitrum', 'base', 'bsc', 'polygon'] as const;

export type OnchainReadChain = (typeof ONCHAIN_READ_CHAINS)[number];

export type OnchainChainMeta = {
  id: OnchainReadChain;
  label: string;
  chainId: number;
  nativeSymbol: string;
  nativeDecimals: number;
  /** Default public RPC (no API key). Overridable via server settings. */
  defaultRpcUrl: string;
};

export const ONCHAIN_CHAIN_META: Record<OnchainReadChain, OnchainChainMeta> = {
  ethereum: {
    id: 'ethereum',
    label: 'Ethereum',
    chainId: 1,
    nativeSymbol: 'ETH',
    nativeDecimals: 18,
    defaultRpcUrl: 'https://ethereum-rpc.publicnode.com',
  },
  arbitrum: {
    id: 'arbitrum',
    label: 'Arbitrum',
    chainId: 42161,
    nativeSymbol: 'ETH',
    nativeDecimals: 18,
    defaultRpcUrl: 'https://arbitrum-one-rpc.publicnode.com',
  },
  base: {
    id: 'base',
    label: 'Base',
    chainId: 8453,
    nativeSymbol: 'ETH',
    nativeDecimals: 18,
    defaultRpcUrl: 'https://mainnet.base.org',
  },
  bsc: {
    id: 'bsc',
    label: 'BSC',
    chainId: 56,
    nativeSymbol: 'BNB',
    nativeDecimals: 18,
    defaultRpcUrl: 'https://bsc-dataseed1.bnbchain.org',
  },
  polygon: {
    id: 'polygon',
    label: 'Polygon',
    chainId: 137,
    nativeSymbol: 'POL',
    nativeDecimals: 18,
    defaultRpcUrl: 'https://polygon.drpc.org',
  },
};

export function isOnchainReadChain(value: string): value is OnchainReadChain {
  return (ONCHAIN_READ_CHAINS as readonly string[]).includes(value);
}

export function defaultRpcMap(): Record<OnchainReadChain, string> {
  return Object.fromEntries(
    ONCHAIN_READ_CHAINS.map((id) => [id, ONCHAIN_CHAIN_META[id].defaultRpcUrl]),
  ) as Record<OnchainReadChain, string>;
}
