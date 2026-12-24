export type EvmChainConfig = {
  id: string;
  label: string;
  /** Public JSON-RPC for the native balance. */
  rpcUrl: string;
  /** Ordered public RPC fallbacks; rpcUrl remains the primary for older consumers. */
  rpcUrls?: readonly string[];
  /** Blockscout v2 API. Null when the chain has no public token index. */
  blockscoutBase: string | null;
  nativeSymbol: string;
  nativeDecimals: number;
  /** CoinGecko id of the native coin. */
  geckoId: string | null;
  /** Used when the native coin is a stablecoin and has no matching gecko id. */
  fixedUsd: number | null;
};

export const EVM_CHAIN_LIST = [
  { id: 'ethereum', label: 'Ethereum', rpcUrl: 'https://ethereum-rpc.publicnode.com', blockscoutBase: 'https://eth.blockscout.com/api/v2', nativeSymbol: 'ETH', nativeDecimals: 18, geckoId: 'ethereum', fixedUsd: null },
  { id: 'base', label: 'Base', rpcUrl: 'https://mainnet.base.org', rpcUrls: ['https://mainnet.base.org', 'https://base-rpc.publicnode.com', 'https://base.drpc.org', 'https://1rpc.io/base'], blockscoutBase: 'https://base.blockscout.com/api/v2', nativeSymbol: 'ETH', nativeDecimals: 18, geckoId: 'ethereum', fixedUsd: null },
  { id: 'bsc', label: 'BSC', rpcUrl: 'https://bsc-dataseed1.bnbchain.org', blockscoutBase: null, nativeSymbol: 'BNB', nativeDecimals: 18, geckoId: 'binancecoin', fixedUsd: null },
  { id: 'arbitrum', label: 'Arbitrum', rpcUrl: 'https://arbitrum-one-rpc.publicnode.com', rpcUrls: ['https://arbitrum-one-rpc.publicnode.com', 'https://arb1.arbitrum.io/rpc', 'https://arbitrum.drpc.org', 'https://1rpc.io/arb'], blockscoutBase: 'https://arbitrum.blockscout.com/api/v2', nativeSymbol: 'ETH', nativeDecimals: 18, geckoId: 'ethereum', fixedUsd: null },
  { id: 'monad', label: 'Monad', rpcUrl: 'https://rpc.monad.xyz', blockscoutBase: null, nativeSymbol: 'MON', nativeDecimals: 18, geckoId: 'monad', fixedUsd: null },
  { id: 'robinhood', label: 'Robinhood Chain', rpcUrl: 'https://rpc.mainnet.chain.robinhood.com', blockscoutBase: null, nativeSymbol: 'ETH', nativeDecimals: 18, geckoId: 'ethereum', fixedUsd: null },
  { id: 'polygon', label: 'Polygon', rpcUrl: 'https://polygon.drpc.org', rpcUrls: ['https://polygon.drpc.org', 'https://polygon-bor-rpc.publicnode.com', 'https://1rpc.io/matic'], blockscoutBase: 'https://polygon.blockscout.com/api/v2', nativeSymbol: 'POL', nativeDecimals: 18, geckoId: 'polygon-ecosystem-token', fixedUsd: null },
  { id: 'avalanche', label: 'Avalanche', rpcUrl: 'https://api.avax.network/ext/bc/C/rpc', blockscoutBase: null, nativeSymbol: 'AVAX', nativeDecimals: 18, geckoId: 'avalanche-2', fixedUsd: null },
  { id: 'plasma', label: 'Plasma', rpcUrl: 'https://rpc.plasma.to', blockscoutBase: null, nativeSymbol: 'XPL', nativeDecimals: 18, geckoId: 'plasma', fixedUsd: null },
  { id: 'optimism', label: 'Optimism', rpcUrl: 'https://mainnet.optimism.io', rpcUrls: ['https://mainnet.optimism.io', 'https://optimism-rpc.publicnode.com'], blockscoutBase: 'https://optimism.blockscout.com/api/v2', nativeSymbol: 'ETH', nativeDecimals: 18, geckoId: 'ethereum', fixedUsd: null },
  { id: 'arc', label: 'Arc', rpcUrl: 'https://rpc.mainnet.arc.io', blockscoutBase: null, nativeSymbol: 'USDC', nativeDecimals: 18, geckoId: null, fixedUsd: 1 },
  { id: 'ink', label: 'Ink', rpcUrl: 'https://rpc-gel.inkonchain.com', blockscoutBase: null, nativeSymbol: 'ETH', nativeDecimals: 18, geckoId: 'ethereum', fixedUsd: null },
  { id: 'cronos', label: 'Cronos', rpcUrl: 'https://evm.cronos.org', blockscoutBase: null, nativeSymbol: 'CRO', nativeDecimals: 18, geckoId: 'crypto-com-chain', fixedUsd: null },
  { id: 'gnosis', label: 'Gnosis', rpcUrl: 'https://rpc.gnosischain.com', rpcUrls: ['https://rpc.gnosischain.com', 'https://gnosis-rpc.publicnode.com', 'https://rpc.gnosis.gateway.fm', 'https://gnosis.drpc.org'], blockscoutBase: 'https://gnosis.blockscout.com/api/v2', nativeSymbol: 'XDAI', nativeDecimals: 18, geckoId: null, fixedUsd: 1 },
  { id: 'mantle', label: 'Mantle', rpcUrl: 'https://rpc.mantle.xyz', blockscoutBase: null, nativeSymbol: 'MNT', nativeDecimals: 18, geckoId: 'mantle', fixedUsd: null },
  { id: 'rootstock', label: 'Rootstock', rpcUrl: 'https://public-node.rsk.co', blockscoutBase: 'https://rootstock.blockscout.com/api/v2', nativeSymbol: 'RBTC', nativeDecimals: 18, geckoId: 'bitcoin', fixedUsd: null },
  { id: 'mezo', label: 'Mezo', rpcUrl: 'https://mezo-mainnet.boar.network', blockscoutBase: null, nativeSymbol: 'BTC', nativeDecimals: 18, geckoId: 'bitcoin', fixedUsd: null },
  { id: 'pharos', label: 'Pharos', rpcUrl: 'https://rpc.pharos.xyz', blockscoutBase: null, nativeSymbol: 'PROS', nativeDecimals: 18, geckoId: 'pharos-network', fixedUsd: null },
  { id: 'tempo', label: 'Tempo', rpcUrl: 'https://rpc.mainnet.tempo.xyz', blockscoutBase: null, nativeSymbol: 'USD', nativeDecimals: 18, geckoId: null, fixedUsd: 1 },
  { id: 'katana', label: 'Katana', rpcUrl: 'https://rpc.katana.network', blockscoutBase: null, nativeSymbol: 'ETH', nativeDecimals: 18, geckoId: 'ethereum', fixedUsd: null },
  { id: 'worldchain', label: 'World Chain', rpcUrl: 'https://480.rpc.thirdweb.com', rpcUrls: ['https://480.rpc.thirdweb.com', 'https://worldchain-mainnet.g.alchemy.com/public'], blockscoutBase: null, nativeSymbol: 'ETH', nativeDecimals: 18, geckoId: 'ethereum', fixedUsd: null },
  { id: 'hedera', label: 'Hedera', rpcUrl: 'https://mainnet.hashio.io/api', blockscoutBase: null, nativeSymbol: 'HBAR', nativeDecimals: 18, geckoId: 'hedera-hashgraph', fixedUsd: null },
  { id: 'berachain', label: 'Berachain', rpcUrl: 'https://rpc.berachain.com', blockscoutBase: null, nativeSymbol: 'BERA', nativeDecimals: 18, geckoId: 'berachain-bera', fixedUsd: null },
  { id: 'blast', label: 'Blast', rpcUrl: 'https://rpc.blast.io', blockscoutBase: null, nativeSymbol: 'ETH', nativeDecimals: 18, geckoId: 'ethereum', fixedUsd: null },
  { id: 'unichain', label: 'Unichain', rpcUrl: 'https://mainnet.unichain.org', blockscoutBase: 'https://unichain.blockscout.com/api/v2', nativeSymbol: 'ETH', nativeDecimals: 18, geckoId: 'ethereum', fixedUsd: null },
  { id: 'stable', label: 'Stable', rpcUrl: 'https://rpc.stable.xyz', blockscoutBase: null, nativeSymbol: 'USDT0', nativeDecimals: 18, geckoId: null, fixedUsd: 1 },
  { id: 'linea', label: 'Linea', rpcUrl: 'https://rpc.linea.build', blockscoutBase: null, nativeSymbol: 'ETH', nativeDecimals: 18, geckoId: 'ethereum', fixedUsd: null },
  { id: 'megaeth', label: 'MegaETH', rpcUrl: 'https://mainnet.megaeth.com/rpc', blockscoutBase: 'https://megaeth.blockscout.com/api/v2', nativeSymbol: 'ETH', nativeDecimals: 18, geckoId: 'ethereum', fixedUsd: null },
  { id: 'fraxtal', label: 'Fraxtal', rpcUrl: 'https://rpc.frax.com', blockscoutBase: null, nativeSymbol: 'FRAX', nativeDecimals: 18, geckoId: 'frax', fixedUsd: null },
  { id: 'sonic', label: 'Sonic', rpcUrl: 'https://rpc.soniclabs.com', blockscoutBase: null, nativeSymbol: 'S', nativeDecimals: 18, geckoId: 'sonic-3', fixedUsd: null },
] as const satisfies readonly EvmChainConfig[];

export type EvmOnChainChain = (typeof EVM_CHAIN_LIST)[number]['id'];

export const EVM_ONCHAIN_CHAINS: readonly EvmOnChainChain[] = EVM_CHAIN_LIST.map((chain) => chain.id);

export const EVM_CHAIN_CONFIG: Record<EvmOnChainChain, EvmChainConfig> = Object.fromEntries(
  EVM_CHAIN_LIST.map((chain) => [chain.id, chain]),
) as Record<EvmOnChainChain, EvmChainConfig>;

export function isEvmOnChainChain(value: string): value is EvmOnChainChain {
  return Object.prototype.hasOwnProperty.call(EVM_CHAIN_CONFIG, value);
}

export type EvmOnChainTokenBalance = {
  chain: EvmOnChainChain;
  symbol: string;
  name: string;
  amount: number;
  usdValue: number | null;
  contractAddress: string | null;
  iconUrl: string | null;
};

export type EvmWalletBalancesSnapshot = {
  address: string;
  tokens: EvmOnChainTokenBalance[];
  totalUsd: number;
  hiddenSpamCount: number;
  loadedChains: EvmOnChainChain[];
  errors: Partial<Record<EvmOnChainChain, EvmWalletBalanceError | string>>;
  degraded?: Partial<Record<EvmOnChainChain, 'indexer_unavailable'>>;
  complete?: boolean;
  pendingChains?: EvmOnChainChain[];
  fetchedAt: string;
};

export type EvmWalletBalanceError = {
  kind: 'http' | 'network' | 'timeout' | 'rpc_method' | 'unavailable';
  status?: number;
  message: string;
};
