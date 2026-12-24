import { formatUnits, getAddress, isAddress } from 'viem';
import {
  EVM_CHAIN_CONFIG,
  EVM_ONCHAIN_CHAINS,
  type EvmOnChainChain,
  type EvmOnChainTokenBalance,
  type EvmWalletBalanceError,
  type EvmWalletBalancesSnapshot,
} from '../src/evmChains.ts';
import { filterScamTokens } from '../src/evmScamTokenFilter.ts';
import { KNOWN_ERC20_BY_CHAIN, type KnownErc20Token } from './evmKnownErc20.ts';

const PAGE_SIZE = 50;
const MAX_PAGES = 3;
const FETCH_TIMEOUT_MS = 12_000;
const RPC_ATTEMPT_TIMEOUT_MS = 4_500;
const RPC_NETWORK_BUDGET_MS = 12_000;
/** Total budget for one network (RPC attempts + indexer pages): 6-8s max, then the pool slot is released. */
const CHAIN_BUDGET_MS = 7_000;
const RPC_COOLDOWN_MS = 5 * 60_000;
const INDEXER_COOLDOWN_MS = 10 * 60_000;
export const EVM_WALLET_BALANCE_PARTIAL_BUDGET_MS = 4_500;
const PARTIAL_CACHE_TTL_MS = 1_750;
const CHAIN_CONCURRENCY = 6;
const MIN_USD = 0.000_001;
export const EVM_WALLET_BALANCE_CACHE_TTL_MS = 20_000;
const NATIVE_USD_RATES_TTL_MS = 30_000;
const PRIORITY_CHAINS: EvmOnChainChain[] = [
  'ethereum',
  'base',
  'arbitrum',
  'bsc',
  'polygon',
  'optimism',
];

type WalletBalanceCacheEntry = {
  expiresAt: number;
  snapshot: EvmWalletBalancesSnapshot;
};

type ChainBalanceResult = {
  tokens: EvmOnChainTokenBalance[];
  error?: EvmWalletBalanceError;
  degraded?: boolean;
  loaded: boolean;
};

type WalletChainCacheEntry = {
  expiresAt: number;
  result: ChainBalanceResult;
};

const walletBalanceCache = new Map<string, WalletBalanceCacheEntry>();
const walletChainCache = new Map<string, WalletChainCacheEntry>();

function walletChainCacheKey(address: `0x${string}`, chain: EvmOnChainChain): string {
  return `${address.toLowerCase()}|${chain}`;
}
const walletBalanceInFlight = new Map<string, {
  initial: Promise<EvmWalletBalancesSnapshot>;
  complete: Promise<void>;
}>();
const nativeRatesCache = new Map<string, { expiresAt: number; rates: Map<string, number> }>();
const nativeRatesInFlight = new Map<string, Promise<Map<string, number>>>();
const stickyRpcByChain = new Map<EvmOnChainChain, string>();
const rpcCooldownByChain = new Map<EvmOnChainChain, { until: number; error: EvmWalletBalanceError }>();
const indexerCooldownByHost = new Map<string, number>();

class RpcRequestError extends Error {
  readonly issue: EvmWalletBalanceError;

  constructor(issue: EvmWalletBalanceError) {
    super(issue.message);
    this.name = 'RpcRequestError';
    this.issue = issue;
  }
}

class IndexerUnavailableError extends Error {
  constructor() {
    super('indexer unavailable');
    this.name = 'IndexerUnavailableError';
  }
}

type BlockscoutTokenRow = {
  value: string;
  token: {
    address_hash: string;
    symbol: string;
    name: string;
    decimals: string;
    exchange_rate: string | null;
    icon_url: string | null;
  };
};

type BlockscoutTokensPage = {
  items: BlockscoutTokenRow[];
  next_page_params: Record<string, unknown> | null;
};

type BlockscoutAddressInfo = {
  coin_balance: string | null;
  exchange_rate: string | null;
};

async function mapPool<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      out[index] = await fn(items[index]!);
    }
  }
  const workers = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return out;
}

function parseRate(value: string | null | undefined): number | null {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function parseAmount(raw: string, decimals: number): number {
  try {
    return Number(formatUnits(BigInt(raw), decimals));
  } catch {
    return 0;
  }
}

async function fetchJson<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

const ERC20_BALANCE_OF = '0x70a08231';

function rpcIssue(error: unknown): EvmWalletBalanceError {
  if (error instanceof RpcRequestError) return error.issue;
  const message = error instanceof Error ? error.message : '';
  if (/abort|timeout/i.test(message)) {
    return { kind: 'timeout', message: 'RPC timeout' };
  }
  const status = message.match(/\bHTTP\s+(\d{3})\b/i)?.[1];
  if (status) return { kind: 'http', status: Number(status), message: `HTTP ${status}` };
  if (/method.{0,80}(does not exist|not available|not found)/i.test(message)) {
    return { kind: 'rpc_method', message: 'RPC method unavailable' };
  }
  return { kind: 'network', message: 'RPC request failed' };
}

function rpcUrlsForChain(chain: EvmOnChainChain): string[] {
  const config = EVM_CHAIN_CONFIG[chain];
  const urls = [...new Set(config.rpcUrls ?? [config.rpcUrl])];
  const sticky = stickyRpcByChain.get(chain);
  return sticky ? [sticky, ...urls.filter((url) => url !== sticky)] : urls;
}

async function rpcRequest(
  chain: EvmOnChainChain,
  method: 'eth_getBalance' | 'eth_call',
  params: unknown[],
  networkDeadline: number,
): Promise<string> {
  const now = Date.now();
  const cooldown = rpcCooldownByChain.get(chain);
  if (cooldown && cooldown.until > now) {
    throw new RpcRequestError({
      kind: 'unavailable',
      message: 'network unavailable (cooldown)',
    });
  }
  if (cooldown) rpcCooldownByChain.delete(chain);

  const deadline = Math.min(now + RPC_NETWORK_BUDGET_MS, networkDeadline);
  let lastIssue: EvmWalletBalanceError = { kind: 'network', message: 'RPC request failed' };
  for (const rpcUrl of rpcUrlsForChain(chain)) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      lastIssue = { kind: 'timeout', message: 'RPC network timeout' };
      break;
    }
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      Math.min(RPC_ATTEMPT_TIMEOUT_MS, remaining),
    );
    try {
      const res = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new RpcRequestError({
          kind: 'http',
          status: res.status,
          message: `HTTP ${res.status}`,
        });
      }
      let body: { result?: unknown; error?: { message?: string } };
      try {
        body = (await res.json()) as typeof body;
      } catch {
        throw new RpcRequestError({ kind: 'network', message: 'invalid RPC response' });
      }
      if (body.error) {
        const issue = /method.{0,80}(does not exist|not available|not found)/i.test(
          body.error.message ?? '',
        )
          ? { kind: 'rpc_method' as const, message: 'RPC method unavailable' }
          : { kind: 'network' as const, message: 'RPC error' };
        throw new RpcRequestError(issue);
      }
      if (typeof body.result !== 'string') {
        throw new RpcRequestError({ kind: 'network', message: 'empty RPC response' });
      }
      stickyRpcByChain.set(chain, rpcUrl);
      rpcCooldownByChain.delete(chain);
      return body.result;
    } catch (error) {
      lastIssue = rpcIssue(error);
    } finally {
      clearTimeout(timer);
    }
  }

  if (method === 'eth_getBalance') {
    rpcCooldownByChain.set(chain, {
      until: Date.now() + RPC_COOLDOWN_MS,
      error: lastIssue,
    });
  }
  throw new RpcRequestError(lastIssue);
}

async function fetchErc20BalanceRaw(
  chain: EvmOnChainChain,
  token: `0x${string}`,
  holder: `0x${string}`,
  deadline: number,
): Promise<bigint> {
  const data = `${ERC20_BALANCE_OF}${holder.slice(2).padStart(64, '0')}`;
  const result = await rpcRequest(chain, 'eth_call', [{ to: token, data }, 'latest'], deadline);
  if (result === '0x' || result.length < 3) return 0n;
  return BigInt(result);
}

async function fetchKnownErc20ViaRpc(
  chain: EvmOnChainChain,
  address: `0x${string}`,
  deadline: number,
): Promise<EvmOnChainTokenBalance[]> {
  const list = KNOWN_ERC20_BY_CHAIN[chain];
  if (!list?.length) return [];
  const out: EvmOnChainTokenBalance[] = [];

  await Promise.all(
    list.map(async (token: KnownErc20Token) => {
      let raw: bigint;
      try {
        raw = await fetchErc20BalanceRaw(chain, token.address, address, deadline);
      } catch {
        return;
      }
      if (raw <= 0n) return;
      const amount = parseAmount(raw.toString(), token.decimals);
      if (!(amount > 0)) return;
      const usdValue = token.fixedUsd != null ? amount * token.fixedUsd : null;
      if (usdValue != null && usdValue < MIN_USD) return;
      out.push({
        chain,
        symbol: token.symbol,
        name: token.name,
        amount,
        usdValue,
        contractAddress: token.address.toLowerCase(),
        iconUrl: null,
      });
    }),
  );

  return out;
}

function mergeTokenRows(...groups: EvmOnChainTokenBalance[][]): EvmOnChainTokenBalance[] {
  const byKey = new Map<string, EvmOnChainTokenBalance>();
  for (const row of groups.flat()) {
    const key = `${row.chain}:${(row.contractAddress ?? 'native').toLowerCase()}:${row.symbol}`;
    const prev = byKey.get(key);
    if (!prev || (row.usdValue ?? 0) > (prev.usdValue ?? 0)) {
      byKey.set(key, row);
    }
  }
  return [...byKey.values()];
}

async function fetchNativeWei(
  chain: EvmOnChainChain,
  address: `0x${string}`,
  deadline: number,
): Promise<bigint> {
  const result = await rpcRequest(chain, 'eth_getBalance', [address, 'latest'], deadline);
  return BigInt(result);
}

async function fetchIndexerJson<T>(
  chain: EvmOnChainChain,
  url: string,
  deadline: number,
): Promise<T> {
  const baseUrl = EVM_CHAIN_CONFIG[chain].blockscoutBase;
  if (!baseUrl) throw new IndexerUnavailableError();
  const baseHost = new URL(baseUrl).hostname;
  if ((indexerCooldownByHost.get(baseHost) ?? 0) > Date.now()) {
    throw new IndexerUnavailableError();
  }
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    Math.max(0, Math.min(FETCH_TIMEOUT_MS, deadline - Date.now())),
  );
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    const finalHost = res.url ? new URL(res.url).hostname : baseHost;
    const allowedRedirect =
      chain === 'optimism' && finalHost === 'explorer.optimism.io';
    if (finalHost !== baseHost && !allowedRedirect) {
      throw new IndexerUnavailableError();
    }
    if (res.status === 403 || res.status === 429 || !res.ok) {
      throw new IndexerUnavailableError();
    }
    if (/text\/html/i.test(res.headers.get('content-type') ?? '')) {
      throw new IndexerUnavailableError();
    }
    try {
      return (await res.json()) as T;
    } catch {
      throw new IndexerUnavailableError();
    }
  } catch {
    indexerCooldownByHost.set(baseHost, Date.now() + INDEXER_COOLDOWN_MS);
    throw new IndexerUnavailableError();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchNativeViaRpc(
  chain: EvmOnChainChain,
  address: `0x${string}`,
  deadline: number,
): Promise<{ token: EvmOnChainTokenBalance | null; degraded: boolean }> {
  const config = EVM_CHAIN_CONFIG[chain];
  const wei = await fetchNativeWei(chain, address, deadline);
  if (wei <= 0n) return { token: null, degraded: false };

  const amount = parseAmount(wei.toString(), config.nativeDecimals);
  if (!(amount > 0) || amount > 1e12) return { token: null, degraded: false };

  let usdValue: number | null = null;
  let degraded = false;
  const baseUrl = config.blockscoutBase;
  if (baseUrl) {
    try {
      const info = await fetchIndexerJson<BlockscoutAddressInfo>(
        chain,
        `${baseUrl}/addresses/${address}`,
        deadline,
      );
      const rate = parseRate(info.exchange_rate);
      if (rate != null) usdValue = amount * rate;
    } catch {
      degraded = true;
    }
  }

  return {
    token: {
      chain,
      symbol: config.nativeSymbol,
      name: config.nativeSymbol,
      amount,
      usdValue,
      contractAddress: null,
      iconUrl: null,
    },
    degraded,
  };
}

async function fetchErc20ViaBlockscout(
  chain: EvmOnChainChain,
  address: `0x${string}`,
  deadline: number,
): Promise<EvmOnChainTokenBalance[]> {
  const baseUrl = EVM_CHAIN_CONFIG[chain].blockscoutBase;
  if (!baseUrl) return [];

  const out: EvmOnChainTokenBalance[] = [];
  let nextParams: Record<string, unknown> | null = null;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    if (Date.now() >= deadline) break;
    const qs = new URLSearchParams({ type: 'ERC-20', items_count: String(PAGE_SIZE) });
    if (nextParams) {
      for (const [key, value] of Object.entries(nextParams)) {
        if (value != null) qs.set(key, String(value));
      }
    }

    const data = await fetchIndexerJson<BlockscoutTokensPage>(
      chain,
      `${baseUrl}/addresses/${address}/tokens?${qs.toString()}`,
      deadline,
    );

    for (const row of data.items ?? []) {
      const decimals = Number.parseInt(row.token.decimals, 10) || 18;
      const amount = parseAmount(row.value, decimals);
      if (amount <= 0) continue;
      const rate = parseRate(row.token.exchange_rate);
      const usdValue = rate != null ? amount * rate : null;
      if (usdValue != null && usdValue < MIN_USD) continue;

      out.push({
        chain,
        symbol: row.token.symbol || '?',
        name: row.token.name || row.token.symbol || 'Token',
        amount,
        usdValue,
        contractAddress: row.token.address_hash,
        iconUrl: row.token.icon_url,
      });
    }

    nextParams = data.next_page_params;
    if (!nextParams) break;
  }

  return out;
}

async function fetchNativeUsdRates(geckoIds: string[]): Promise<Map<string, number>> {
  const ids = [...new Set(geckoIds)].sort();
  if (ids.length === 0) return new Map();
  const key = ids.join(',');
  const cached = nativeRatesCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return new Map(cached.rates);
  const pending = nativeRatesInFlight.get(key);
  if (pending) return pending;

  const request = (async () => {
    const rates = new Map<string, number>();
    try {
      const coins = ids.map((id) => `coingecko:${id}`).join(',');
      const data = await fetchJson<{ coins?: Record<string, { price?: number }> }>(
        `https://coins.llama.fi/prices/current/${coins}`,
      );
      for (const id of ids) {
        const price = data.coins?.[`coingecko:${id}`]?.price;
        if (price != null && Number.isFinite(price)) rates.set(id, price);
      }
      nativeRatesCache.set(key, {
        rates,
        expiresAt: Date.now() + NATIVE_USD_RATES_TTL_MS,
      });
      return rates;
    } catch {
      return cached ? new Map(cached.rates) : rates;
    } finally {
      nativeRatesInFlight.delete(key);
    }
  })();
  nativeRatesInFlight.set(key, request);
  return request;
}

function applyNativeUsd(tokens: EvmOnChainTokenBalance[], rates: Map<string, number>) {
  for (const token of tokens) {
    if (token.contractAddress != null || token.usdValue != null) continue;
    const config = EVM_CHAIN_CONFIG[token.chain];
    const price = config.fixedUsd ?? (config.geckoId ? rates.get(config.geckoId) : null);
    if (price != null) token.usdValue = token.amount * price;
  }
}

async function fetchChainBalances(
  chain: EvmOnChainChain,
  address: `0x${string}`,
  deadline: number = Date.now() + CHAIN_BUDGET_MS,
): Promise<ChainBalanceResult> {
  try {
    const [nativeResult, erc20Result, knownErc20Result] = await Promise.allSettled([
      fetchNativeViaRpc(chain, address, deadline),
      fetchErc20ViaBlockscout(chain, address, deadline),
      fetchKnownErc20ViaRpc(chain, address, deadline),
    ]);
    const tokens = mergeTokenRows(
      nativeResult.status === 'fulfilled' && nativeResult.value.token
        ? [nativeResult.value.token]
        : [],
      erc20Result.status === 'fulfilled' ? erc20Result.value : [],
      knownErc20Result.status === 'fulfilled' ? knownErc20Result.value : [],
    );
    tokens.sort((a, b) => (b.usdValue ?? 0) - (a.usdValue ?? 0));
    const nativeError =
      nativeResult.status === 'rejected' ? rpcIssue(nativeResult.reason) : undefined;
    const degraded =
      (nativeResult.status === 'fulfilled' && nativeResult.value.degraded) ||
      erc20Result.status === 'rejected';
    const loaded =
      nativeResult.status === 'fulfilled' ||
      tokens.length > 0;
    return {
      tokens,
      loaded,
      ...(nativeError ? { error: nativeError } : {}),
      ...(degraded ? { degraded: true } : {}),
    };
  } catch (e) {
    return { tokens: [], error: rpcIssue(e), loaded: false };
  }
}

export function prioritizeEvmWalletBalanceChains(
  chains: readonly EvmOnChainChain[],
): EvmOnChainChain[] {
  const unique = [...new Set(chains)];
  return unique.sort((left, right) => {
    const leftPriority = PRIORITY_CHAINS.indexOf(left);
    const rightPriority = PRIORITY_CHAINS.indexOf(right);
    if (leftPriority === -1) return rightPriority === -1 ? 0 : 1;
    if (rightPriority === -1) return -1;
    return leftPriority - rightPriority;
  });
}

export function clearEvmWalletBalancesCache(): void {
  walletBalanceCache.clear();
  walletChainCache.clear();
  walletBalanceInFlight.clear();
  nativeRatesCache.clear();
  nativeRatesInFlight.clear();
  stickyRpcByChain.clear();
  rpcCooldownByChain.clear();
  indexerCooldownByHost.clear();
}

export async function fetchEvmWalletBalances(
  rawAddress: string,
  chains: EvmOnChainChain[] = [...EVM_ONCHAIN_CHAINS],
  options: { force?: boolean } = {},
): Promise<EvmWalletBalancesSnapshot> {
  if (!isAddress(rawAddress)) {
    throw new Error('Invalid EVM address');
  }
  const address = getAddress(rawAddress);
  const requestedChains = prioritizeEvmWalletBalanceChains(chains);
  const cacheKey = `${address.toLowerCase()}|${requestedChains.join(',')}`;
  const cached = walletBalanceCache.get(cacheKey);
  const pending = walletBalanceInFlight.get(cacheKey);
  if (!options.force && cached && cached.expiresAt > Date.now()) return cached.snapshot;
  if (pending && cached) return cached.snapshot;
  if (pending) return pending.initial;

  const task = startEvmWalletBalancesRefresh(cacheKey, address, requestedChains, {
    reuseChainCache: !options.force,
  });
  walletBalanceInFlight.set(cacheKey, task);
  void task.complete.finally(() => {
    if (walletBalanceInFlight.get(cacheKey) === task) walletBalanceInFlight.delete(cacheKey);
  });
  return task.initial;
}

function startEvmWalletBalancesRefresh(
  cacheKey: string,
  address: `0x${string}`,
  chains: readonly EvmOnChainChain[],
  options: { reuseChainCache: boolean },
): { initial: Promise<EvmWalletBalancesSnapshot>; complete: Promise<void> } {
  const results = new Map<EvmOnChainChain, ChainBalanceResult>();
  const tokens: EvmOnChainTokenBalance[] = [];
  const geckoIds = [
    ...new Set(
      chains
        .map((chain) => EVM_CHAIN_CONFIG[chain].geckoId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  let rates = new Map<string, number>();
  const buildSnapshot = (): EvmWalletBalancesSnapshot => {
    tokens.length = 0;
    const errors: Partial<Record<EvmOnChainChain, EvmWalletBalanceError>> = {};
    const degraded: NonNullable<EvmWalletBalancesSnapshot['degraded']> = {};
    const loadedChains: EvmOnChainChain[] = [];
    for (const chain of chains) {
      const result = results.get(chain);
      if (!result) continue;
      if (result.loaded) loadedChains.push(chain);
      tokens.push(...result.tokens.map((token) => ({ ...token })));
      if (result.error) errors[chain] = result.error;
      if (result.degraded) degraded[chain] = 'indexer_unavailable';
    }
    applyNativeUsd(tokens, rates);
    tokens.sort((a, b) => (b.usdValue ?? 0) - (a.usdValue ?? 0));
    const filtered = filterScamTokens(tokens);
    const pendingChains = chains.filter((chain) => !results.has(chain));
    const snapshot: EvmWalletBalancesSnapshot = {
      address: address.toLowerCase(),
      tokens: filtered.visible,
      hiddenSpamCount: filtered.hiddenCount,
      totalUsd: filtered.visible.reduce((sum, row) => sum + (row.usdValue ?? 0), 0),
      loadedChains,
      errors,
      ...(Object.keys(degraded).length > 0 ? { degraded } : {}),
      complete: pendingChains.length === 0,
      pendingChains,
      fetchedAt: new Date().toISOString(),
    };
    walletBalanceCache.set(cacheKey, {
      snapshot,
      expiresAt: Date.now() + (
        snapshot.complete ? EVM_WALLET_BALANCE_CACHE_TTL_MS : PARTIAL_CACHE_TTL_MS
      ),
    });
    return snapshot;
  };

  if (options.reuseChainCache) {
    for (const chain of chains) {
      const cached = walletChainCache.get(walletChainCacheKey(address, chain));
      if (cached && cached.expiresAt > Date.now()) results.set(chain, cached.result);
    }
  }
  const chainsToFetch = chains.filter((chain) => !results.has(chain));

  let resolveInitial!: (snapshot: EvmWalletBalancesSnapshot) => void;
  const initial = new Promise<EvmWalletBalancesSnapshot>((resolve) => {
    resolveInitial = resolve;
  });
  let initialResolved = false;
  const flushInitial = () => {
    if (initialResolved) return;
    initialResolved = true;
    clearTimeout(initialBudgetTimer);
    resolveInitial(buildSnapshot());
  };
  const priorityChains = chains.filter((chain) => PRIORITY_CHAINS.includes(chain));
  const priorityClosed = () =>
    priorityChains.length > 0 && priorityChains.every((chain) => results.has(chain));
  const initialBudgetTimer = setTimeout(flushInitial, EVM_WALLET_BALANCE_PARTIAL_BUDGET_MS);

  const ratesPromise = fetchNativeUsdRates(geckoIds).then((value) => {
    rates = value;
    buildSnapshot();
  });
  const chainPromise = mapPool(chainsToFetch, CHAIN_CONCURRENCY, async (chain) => {
    const result = await fetchChainBalances(chain, address);
    results.set(chain, result);
    if (result.loaded) {
      walletChainCache.set(walletChainCacheKey(address, chain), {
        expiresAt: Date.now() + EVM_WALLET_BALANCE_CACHE_TTL_MS,
        result,
      });
    }
    buildSnapshot();
    if (priorityClosed()) flushInitial();
    return result;
  });
  const complete = Promise.all([chainPromise, ratesPromise]).then(() => {
    const snapshot = buildSnapshot();
    walletBalanceCache.set(cacheKey, {
      snapshot: { ...snapshot, complete: true, pendingChains: [] },
      expiresAt: Date.now() + EVM_WALLET_BALANCE_CACHE_TTL_MS,
    });
  });
  void chainPromise.then(() => flushInitial());
  if (results.size > 0) {
    buildSnapshot();
    if (priorityClosed()) flushInitial();
  }
  return { initial, complete };
}
