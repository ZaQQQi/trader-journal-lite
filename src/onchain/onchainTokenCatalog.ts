import { canonicalPortfolioAsset } from '@/portfolioTypes';
import {
  ONCHAIN_CHAIN_META,
  type OnchainReadChain,
} from '@/onchain/onchainChains';

export type OnchainErc20Spec = {
  address: `0x${string}`;
  symbol: string;
  decimals: number;
};

/** Well-known ERC-20 contracts for holdings → multicall (P2-4 chains only). */
export const ONCHAIN_ERC20_CATALOG: Record<OnchainReadChain, OnchainErc20Spec[]> = {
  ethereum: [
    { address: '0xdAC17F958D2ee523a2206206994597C13D831ec7', symbol: 'USDT', decimals: 6 },
    { address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', symbol: 'USDC', decimals: 6 },
    { address: '0x6B175474E89094C44Da98b954EedeAC495271d0F', symbol: 'DAI', decimals: 18 },
    { address: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599', symbol: 'WBTC', decimals: 8 },
    { address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', symbol: 'WETH', decimals: 18 },
  ],
  arbitrum: [
    { address: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9', symbol: 'USDT', decimals: 6 },
    { address: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', symbol: 'USDC', decimals: 6 },
    { address: '0xFF970A61A04d4cE4618C5bBFf63cF64bC4ADf32e', symbol: 'USDC.e', decimals: 6 },
    { address: '0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1', symbol: 'DAI', decimals: 18 },
    { address: '0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f', symbol: 'WBTC', decimals: 8 },
    { address: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1', symbol: 'WETH', decimals: 18 },
  ],
  base: [
    { address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', symbol: 'USDC', decimals: 6 },
    { address: '0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2', symbol: 'USDT', decimals: 6 },
    { address: '0x4200000000000000000000000000000000000006', symbol: 'WETH', decimals: 18 },
  ],
  bsc: [
    { address: '0x55d398326f99059fF775485246999027B3197955', symbol: 'USDT', decimals: 18 },
    { address: '0x8AC76a51cc950d9822ED1124e09c65e0E220b674', symbol: 'USDC', decimals: 18 },
    { address: '0xe9e7CEA3DedcA5984780Bafc599bD9ADe09d65A7', symbol: 'BUSD', decimals: 18 },
    { address: '0x2170Ed0880ac9A755fd29B2688956BD959F933F8', symbol: 'ETH', decimals: 18 },
    { address: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', symbol: 'WBNB', decimals: 18 },
  ],
  polygon: [
    { address: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F', symbol: 'USDT', decimals: 6 },
    { address: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', symbol: 'USDC', decimals: 6 },
    { address: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174', symbol: 'USDC.e', decimals: 6 },
    { address: '0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063', symbol: 'DAI', decimals: 18 },
    { address: '0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6', symbol: 'WBTC', decimals: 8 },
    { address: '0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619', symbol: 'WETH', decimals: 18 },
  ],
};

export type OnchainTokenRequest =
  | { kind: 'native'; chain: OnchainReadChain; symbol: string; decimals: number }
  | {
      kind: 'erc20';
      chain: OnchainReadChain;
      address: `0x${string}`;
      symbol: string;
      decimals: number;
    };

/** Tokens to query for a holdings asset symbol across P2-4 chains. */
export function tokenRequestsForAsset(assetRaw: string): OnchainTokenRequest[] {
  const asset = canonicalPortfolioAsset(assetRaw).toUpperCase();
  const out: OnchainTokenRequest[] = [];

  for (const chain of Object.keys(ONCHAIN_CHAIN_META) as OnchainReadChain[]) {
    const meta = ONCHAIN_CHAIN_META[chain];
    const nativeAliases = nativeAliasesFor(meta.nativeSymbol);
    if (nativeAliases.has(asset)) {
      out.push({
        kind: 'native',
        chain,
        symbol: meta.nativeSymbol,
        decimals: meta.nativeDecimals,
      });
    }
    for (const token of ONCHAIN_ERC20_CATALOG[chain]) {
      if (canonicalPortfolioAsset(token.symbol).toUpperCase() === asset) {
        out.push({
          kind: 'erc20',
          chain,
          address: token.address,
          symbol: token.symbol,
          decimals: token.decimals,
        });
      }
    }
  }
  return out;
}

function nativeAliasesFor(nativeSymbol: string): Set<string> {
  const sym = nativeSymbol.toUpperCase();
  const set = new Set<string>([sym]);
  if (sym === 'POL') set.add('MATIC');
  if (sym === 'ETH') set.add('ETH');
  if (sym === 'BNB') {
    set.add('BNB');
    set.add('WBNB');
  }
  return set;
}

/** Unique ERC-20 + native specs to ask the server for a set of holding assets. */
export function collectTokenRequestsForAssets(assets: string[]): OnchainTokenRequest[] {
  const seen = new Set<string>();
  const out: OnchainTokenRequest[] = [];
  for (const asset of assets) {
    for (const req of tokenRequestsForAsset(asset)) {
      const key =
        req.kind === 'native'
          ? `${req.chain}:native`
          : `${req.chain}:${req.address.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(req);
    }
  }
  return out;
}
