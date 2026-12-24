import {
  createPublicClient,
  erc20Abi,
  formatUnits,
  http,
  isAddress,
  type Address,
  type Chain,
} from 'viem';
import { arbitrum, base, bsc, mainnet, polygon } from 'viem/chains';
import {
  ONCHAIN_CACHE_TTL_MS,
  OnchainTtlCache,
} from '../src/onchain/onchainCache.ts';
import {
  ONCHAIN_CHAIN_META,
  ONCHAIN_READ_CHAINS,
  isOnchainReadChain,
  type OnchainReadChain,
} from '../src/onchain/onchainChains.ts';
import { resolveOnchainRpcUrls } from './onchainRpcConfig.ts';

const FETCH_TIMEOUT_MS = 12_000;
const RETRIES = 2;

const VIEM_CHAIN: Record<OnchainReadChain, Chain> = {
  ethereum: mainnet,
  arbitrum,
  base,
  bsc,
  polygon,
};

export type OnchainTokenQuery =
  | { kind: 'native'; chain: OnchainReadChain; symbol?: string; decimals?: number }
  | {
      kind: 'erc20';
      chain: OnchainReadChain;
      address: string;
      symbol?: string;
      decimals: number;
    };

export type OnchainBalanceRow = {
  chain: OnchainReadChain;
  kind: 'native' | 'erc20';
  tokenAddress: string | null;
  symbol: string;
  decimals: number;
  amount: number | null;
  error: string | null;
};

export type OnchainBalancesResponse = {
  address: string;
  balances: OnchainBalanceRow[];
  fetchedAt: string;
  cached: boolean;
};

type CachePayload = Omit<OnchainBalancesResponse, 'cached'>;

const responseCache = new OnchainTtlCache<CachePayload>(ONCHAIN_CACHE_TTL_MS);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cacheKey(address: string, tokens: OnchainTokenQuery[]): string {
  const parts = tokens
    .map((t) =>
      t.kind === 'native'
        ? `${t.chain}:native`
        : `${t.chain}:${t.address.toLowerCase()}:${t.decimals}`,
    )
    .sort();
  return `${address.toLowerCase()}|${parts.join(',')}`;
}

function makeClient(chain: OnchainReadChain, rpcUrl: string) {
  return createPublicClient({
    chain: VIEM_CHAIN[chain],
    transport: http(rpcUrl, {
      timeout: FETCH_TIMEOUT_MS,
      retryCount: 0,
    }),
  });
}

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      if (attempt < RETRIES) await sleep(300 * (attempt + 1));
    }
  }
  throw last instanceof Error ? last : new Error('RPC failed');
}

function normalizeQueries(raw: unknown): OnchainTokenQuery[] {
  if (!Array.isArray(raw)) return [];
  const out: OnchainTokenQuery[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const chain = typeof row.chain === 'string' ? row.chain : '';
    if (!isOnchainReadChain(chain)) continue;
    if (row.kind === 'native') {
      out.push({
        kind: 'native',
        chain,
        symbol: typeof row.symbol === 'string' ? row.symbol : ONCHAIN_CHAIN_META[chain].nativeSymbol,
        decimals:
          typeof row.decimals === 'number' ? row.decimals : ONCHAIN_CHAIN_META[chain].nativeDecimals,
      });
      continue;
    }
    if (row.kind === 'erc20' && typeof row.address === 'string' && isAddress(row.address)) {
      const decimals = typeof row.decimals === 'number' ? row.decimals : 18;
      out.push({
        kind: 'erc20',
        chain,
        address: row.address,
        symbol: typeof row.symbol === 'string' ? row.symbol : 'TOKEN',
        decimals,
      });
    }
  }
  return out;
}

async function fetchNative(
  chain: OnchainReadChain,
  rpcUrl: string,
  address: Address,
  symbol: string,
  decimals: number,
): Promise<OnchainBalanceRow> {
  try {
    const client = makeClient(chain, rpcUrl);
    const raw = await withRetry(() => client.getBalance({ address }));
    return {
      chain,
      kind: 'native',
      tokenAddress: null,
      symbol,
      decimals,
      amount: Number(formatUnits(raw, decimals)),
      error: null,
    };
  } catch (err) {
    return {
      chain,
      kind: 'native',
      tokenAddress: null,
      symbol,
      decimals,
      amount: null,
      error: err instanceof Error ? err.message : 'native balance failed',
    };
  }
}

async function fetchErc20Batch(
  chain: OnchainReadChain,
  rpcUrl: string,
  holder: Address,
  tokens: Extract<OnchainTokenQuery, { kind: 'erc20' }>[],
): Promise<OnchainBalanceRow[]> {
  if (tokens.length === 0) return [];
  try {
    const client = makeClient(chain, rpcUrl);
    const contracts = tokens.map((token) => ({
      address: token.address as Address,
      abi: erc20Abi,
      functionName: 'balanceOf' as const,
      args: [holder] as const,
    }));
    const results = await withRetry(() =>
      client.multicall({ contracts, allowFailure: true }),
    );
    return tokens.map((token, index) => {
      const result = results[index];
      if (!result || result.status !== 'success') {
        return {
          chain,
          kind: 'erc20' as const,
          tokenAddress: token.address.toLowerCase(),
          symbol: token.symbol ?? 'TOKEN',
          decimals: token.decimals,
          amount: null,
          error:
            result && result.status === 'failure'
              ? String(result.error?.message ?? result.error ?? 'multicall failed')
              : 'multicall failed',
        };
      }
      return {
        chain,
        kind: 'erc20' as const,
        tokenAddress: token.address.toLowerCase(),
        symbol: token.symbol ?? 'TOKEN',
        decimals: token.decimals,
        amount: Number(formatUnits(result.result as bigint, token.decimals)),
        error: null,
      };
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'ERC-20 multicall failed';
    return tokens.map((token) => ({
      chain,
      kind: 'erc20' as const,
      tokenAddress: token.address.toLowerCase(),
      symbol: token.symbol ?? 'TOKEN',
      decimals: token.decimals,
      amount: null,
      error: message,
    }));
  }
}

/**
 * Read-only balances via viem (native getBalance + ERC-20 multicall).
 * No signing / private keys. 60s TTL cache; RPC errors become row.error.
 */
export async function fetchOnchainBalances(input: {
  address: string;
  tokens: unknown;
  bypassCache?: boolean;
}): Promise<OnchainBalancesResponse> {
  const addressRaw = input.address.trim();
  if (!isAddress(addressRaw)) {
    throw new Error('Invalid EVM address');
  }
  const address = addressRaw.toLowerCase() as Address;
  const tokens = normalizeQueries(input.tokens);
  if (tokens.length === 0) {
    return {
      address,
      balances: [],
      fetchedAt: new Date().toISOString(),
      cached: false,
    };
  }

  const key = cacheKey(address, tokens);
  if (!input.bypassCache) {
    const hit = responseCache.get(key);
    if (hit) return { ...hit, cached: true };
  }

  const rpcUrls = resolveOnchainRpcUrls();
  const balances: OnchainBalanceRow[] = [];

  for (const chain of ONCHAIN_READ_CHAINS) {
    const chainTokens = tokens.filter((t) => t.chain === chain);
    if (chainTokens.length === 0) continue;
    const rpcUrl = rpcUrls[chain];
    const natives = chainTokens.filter((t): t is Extract<OnchainTokenQuery, { kind: 'native' }> => t.kind === 'native');
    const erc20s = chainTokens.filter((t): t is Extract<OnchainTokenQuery, { kind: 'erc20' }> => t.kind === 'erc20');

    for (const native of natives) {
      balances.push(
        await fetchNative(
          chain,
          rpcUrl,
          address,
          native.symbol ?? ONCHAIN_CHAIN_META[chain].nativeSymbol,
          native.decimals ?? ONCHAIN_CHAIN_META[chain].nativeDecimals,
        ),
      );
    }
    balances.push(...(await fetchErc20Batch(chain, rpcUrl, address, erc20s)));
  }

  const payload: CachePayload = {
    address,
    balances,
    fetchedAt: new Date().toISOString(),
  };
  responseCache.set(key, payload);
  return { ...payload, cached: false };
}

export function clearOnchainBalancesCache(): void {
  responseCache.clear();
}
