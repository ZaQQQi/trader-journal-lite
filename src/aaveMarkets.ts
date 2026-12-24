import { getAddress, type Address } from 'viem';
import { arbitrum, base, mainnet, type Chain } from 'viem/chains';

export type AaveMarketId = 'ethereum' | 'arbitrum' | 'base';

export type AaveMarketConfig = {
  id: AaveMarketId;
  labelKey:
    'landingMarkets.marketEthereum' | 'landingMarkets.marketArbitrum' | 'landingMarkets.marketBase';
  chain: Chain;
  /** Public HTTPS RPCs (first = preferred). Used with viem `fallback`. */
  rpcUrls: readonly string[];
  pool: Address;
  poolAddressesProvider: Address;
  protocolDataProvider: Address;
  explorerAddressUrl: (address: string) => string;
  appUrl: string;
};

export const AAVE_MARKETS: Record<AaveMarketId, AaveMarketConfig> = {
  ethereum: {
    id: 'ethereum',
    labelKey: 'landingMarkets.marketEthereum',
    chain: mainnet,
    rpcUrls: [
      'https://ethereum-rpc.publicnode.com',
      'https://cloudflare-eth.com',
      'https://rpc.ankr.com/eth',
    ],
    pool: getAddress('0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2'),
    poolAddressesProvider: getAddress('0x2f39d218133AFaB8F2B819B1066c7E434Ad94E9e'),
    protocolDataProvider: getAddress('0x0a16f2FCC0D44FaE41cc54e079281D84A363bECD'),
    explorerAddressUrl: (address) => `https://etherscan.io/address/${address}`,
    appUrl: 'https://app.aave.com/?marketName=proto_mainnet_v3',
  },
  arbitrum: {
    id: 'arbitrum',
    labelKey: 'landingMarkets.marketArbitrum',
    chain: arbitrum,
    // Official arb1 often rate-limits / flakes; publicnode + 1rpc as backups.
    rpcUrls: [
      'https://arbitrum-one-rpc.publicnode.com',
      'https://1rpc.io/arb',
      'https://arb1.arbitrum.io/rpc',
    ],
    pool: getAddress('0x794a61358D6845594F94dc1DB02A252b5b4814aD'),
    poolAddressesProvider: getAddress('0xa97684ead0e402dC232d5A977953DF7ECBaB3CDb'),
    protocolDataProvider: getAddress('0x243Aa95cAC2a25651eda86e80bEe66114413c43b'),
    explorerAddressUrl: (address) => `https://arbiscan.io/address/${address}`,
    appUrl: 'https://app.aave.com/?marketName=proto_arbitrum_v3',
  },
  base: {
    id: 'base',
    labelKey: 'landingMarkets.marketBase',
    chain: base,
    rpcUrls: [
      'https://mainnet.base.org',
      'https://base-rpc.publicnode.com',
      'https://1rpc.io/base',
    ],
    pool: getAddress('0xA238Dd80C259a72e81d7e4664a9801593F98d1c5'),
    poolAddressesProvider: getAddress('0xe20fCBdBfFC4Dd138cE8b2E6FBb6CB49777ad64D'),
    protocolDataProvider: getAddress('0x0F43731EB8d45A581f4a36DD74F5f358bc90C73A'),
    explorerAddressUrl: (address) => `https://basescan.org/address/${address}`,
    appUrl: 'https://app.aave.com/?marketName=proto_base_v3',
  },
};

export const DEFAULT_AAVE_MARKET: AaveMarketId = 'ethereum';

export function isAaveMarketId(value: string): value is AaveMarketId {
  return value === 'ethereum' || value === 'arbitrum' || value === 'base';
}

export function normalizeAaveMarketId(value: string | null | undefined): AaveMarketId {
  if (value && isAaveMarketId(value)) return value;
  return DEFAULT_AAVE_MARKET;
}
