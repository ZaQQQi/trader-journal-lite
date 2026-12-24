import { getAddress, isAddress } from 'viem';
import {
  EVM_CHAIN_CONFIG,
  EVM_ONCHAIN_CHAINS,
  type EvmOnChainChain,
} from '../src/evmChains.ts';
import {
  classifyTransferGroup,
  type EvmWalletActivitySnapshot,
  type WalletMoveEvent,
  type WalletMoveLeg,
} from '../src/walletMoveTypes.ts';
import { resolveDexProtocol } from './evmDexRouters.ts';

const PAGE_SIZE = 50;
const MAX_PAGES = 2;
const FETCH_TIMEOUT_MS = 12_000;
const CHAIN_CONCURRENCY = 4;
const CACHE_TTL_MS = 60_000;
const DEFAULT_LIMIT = 40;

type BlockscoutAddressRef = {
  hash: string;
  is_contract?: boolean;
  name?: string | null;
  metadata?: {
    tags?: Array<{ name?: string; meta?: { projectName?: string } }>;
  } | null;
};

type BlockscoutTokenTransfer = {
  transaction_hash: string;
  timestamp: string | null;
  from: BlockscoutAddressRef;
  to: BlockscoutAddressRef;
  token: {
    symbol: string | null;
    name: string | null;
    decimals: string | null;
    exchange_rate: string | null;
    address_hash?: string;
  };
  total: { value: string; decimals?: string | null };
  type?: string;
  method?: string | null;
};

type BlockscoutTransfersPage = {
  items: BlockscoutTokenTransfer[];
  next_page_params: Record<string, unknown> | null;
};

type CacheEntry = {
  expiresAt: number;
  snapshot: EvmWalletActivitySnapshot;
};

const cache = new Map<string, CacheEntry>();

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

async function fetchJson<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function parseAmount(raw: string, decimals: number): number {
  try {
    const neg = raw.startsWith('-');
    const digits = neg ? raw.slice(1) : raw;
    if (!/^\d+$/.test(digits)) return 0;
    const wholeLen = Math.max(0, digits.length - decimals);
    const whole = digits.slice(0, wholeLen) || '0';
    const frac = digits.slice(wholeLen).padStart(decimals, '0').slice(0, 18);
    const n = Number(`${whole}.${frac}`);
    if (!Number.isFinite(n)) return 0;
    return neg ? -n : n;
  } catch {
    return 0;
  }
}

function parseRate(value: string | null | undefined): number | null {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function explorerTxUrl(chain: EvmOnChainChain, txHash: string): string {
  const base = EVM_CHAIN_CONFIG[chain].blockscoutBase;
  if (!base) return `https://etherscan.io/tx/${txHash}`;
  return `${base.replace(/\/api\/v2\/?$/, '')}/tx/${txHash}`;
}

function protocolFromAddress(ref: BlockscoutAddressRef | undefined): string | null {
  if (!ref) return null;
  const tags = ref.metadata?.tags ?? [];
  for (const tag of tags) {
    const project = tag.meta?.projectName?.trim();
    if (project) {
      if (/cow/i.test(project)) return 'CoWSwap';
      return project;
    }
    if (tag.name && /cow/i.test(tag.name)) return 'CoWSwap';
  }
  if (ref.name) {
    if (/cow/i.test(ref.name)) return 'CoWSwap';
    if (/uniswap/i.test(ref.name)) return 'Uniswap';
    if (/1inch/i.test(ref.name)) return '1inch';
  }
  return null;
}

function blockscoutChains(): EvmOnChainChain[] {
  return EVM_ONCHAIN_CHAINS.filter((id) => EVM_CHAIN_CONFIG[id].blockscoutBase != null);
}

async function fetchTokenTransfers(
  chain: EvmOnChainChain,
  address: `0x${string}`,
): Promise<BlockscoutTokenTransfer[]> {
  const baseUrl = EVM_CHAIN_CONFIG[chain].blockscoutBase;
  if (!baseUrl) return [];

  const out: BlockscoutTokenTransfer[] = [];
  let nextParams: Record<string, unknown> | null = null;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const qs = new URLSearchParams({ type: 'ERC-20', items_count: String(PAGE_SIZE) });
    if (nextParams) {
      for (const [key, value] of Object.entries(nextParams)) {
        if (value != null) qs.set(key, String(value));
      }
    }
    const data = await fetchJson<BlockscoutTransfersPage>(
      `${baseUrl}/addresses/${address}/token-transfers?${qs.toString()}`,
    );
    out.push(...(data.items ?? []));
    nextParams = data.next_page_params;
    if (!nextParams) break;
  }
  return out;
}

type TxBucket = {
  time: number;
  outbound: WalletMoveLeg[];
  inbound: WalletMoveLeg[];
  counterparties: string[];
  protocolHints: Array<string | null>;
};

function addLeg(list: WalletMoveLeg[], leg: WalletMoveLeg) {
  const key = leg.symbol.toUpperCase();
  const existing = list.find((l) => l.symbol.toUpperCase() === key);
  if (!existing) {
    list.push(leg);
    return;
  }
  existing.amount += leg.amount;
  if (existing.usd != null && leg.usd != null) existing.usd += leg.usd;
  else if (existing.usd == null) existing.usd = leg.usd;
}

function isStableSymbol(symbol: string): boolean {
  return /^(USD[CT]?|DAI|USDS|USDE|FRAX|GUSD|LUSD|EURC|EUROC|SUSDS|SDAI|USDT0)$/i.test(
    symbol.trim(),
  );
}

function isLikelyBaseAsset(symbol: string): boolean {
  return /^(W?ETH|BTC|WBTC|CBBTC|TBTC|WSTETH|STETH|RETH|WEETH|ARB|OP|BNB|SOL)$/i.test(
    symbol.trim(),
  );
}

function transferToLeg(row: BlockscoutTokenTransfer): WalletMoveLeg | null {
  const decimals = Number.parseInt(row.total.decimals ?? row.token.decimals ?? '18', 10) || 18;
  const amount = Math.abs(parseAmount(row.total.value, decimals));
  if (!(amount > 0)) return null;
  const symbol = (row.token.symbol || row.token.name || '?').trim() || '?';
  const rate = parseRate(row.token.exchange_rate);
  return { symbol, amount, usd: rate != null ? amount * rate : null };
}

const COW_SETTLEMENT = '0x9008d19f58aabd9ed0d60971565aa8510560ab41';

/**
 * CoW (and similar batch DEX) often only shows the proceeds into the wallet in
 * address token-transfers. The sold asset appears elsewhere in the same tx
 * (into the settlement contract). Infer that missing sold/bought leg.
 */
export function inferMissingSwapLeg(
  walletAddress: string,
  known: { outbound: WalletMoveLeg[]; inbound: WalletMoveLeg[]; protocol: string | null },
  txTransfers: BlockscoutTokenTransfer[],
): { outbound: WalletMoveLeg[]; inbound: WalletMoveLeg[] } {
  const wallet = walletAddress.toLowerCase();
  let outbound = [...known.outbound];
  let inbound = [...known.inbound];

  const needsSold = outbound.length === 0 && inbound.length > 0;
  const needsBought = inbound.length === 0 && outbound.length > 0;
  if (!needsSold && !needsBought) return { outbound, inbound };

  const settlementAddrs = new Set<string>([COW_SETTLEMENT]);
  for (const row of txTransfers) {
    const proto =
      protocolFromAddress(row.to) ??
      protocolFromAddress(row.from) ??
      resolveDexProtocol('ethereum', [row.to?.hash, row.from?.hash]);
    if (proto) {
      if (row.to?.hash) settlementAddrs.add(row.to.hash.toLowerCase());
      if (row.from?.hash) settlementAddrs.add(row.from.hash.toLowerCase());
    }
  }

  if (needsSold) {
    const targetUsd = inbound[0]?.usd ?? 0;
    const candidates: WalletMoveLeg[] = [];
    for (const row of txTransfers) {
      const to = row.to?.hash?.toLowerCase() ?? '';
      const from = row.from?.hash?.toLowerCase() ?? '';
      if (from === wallet) continue;
      if (!settlementAddrs.has(to) && to !== COW_SETTLEMENT) continue;
      const leg = transferToLeg(row);
      if (!leg) continue;
      if (isStableSymbol(leg.symbol) && isStableSymbol(inbound[0]?.symbol ?? '')) continue;
      candidates.push(leg);
    }
    const pick = pickMatchingLeg(candidates, targetUsd);
    if (pick) outbound = [pick];
  }

  if (needsBought) {
    const targetUsd = outbound[0]?.usd ?? 0;
    const candidates: WalletMoveLeg[] = [];
    for (const row of txTransfers) {
      const from = row.from?.hash?.toLowerCase() ?? '';
      const to = row.to?.hash?.toLowerCase() ?? '';
      if (to === wallet) continue;
      if (!settlementAddrs.has(from) && from !== COW_SETTLEMENT) continue;
      const leg = transferToLeg(row);
      if (!leg) continue;
      if (isStableSymbol(leg.symbol) && isStableSymbol(outbound[0]?.symbol ?? '')) continue;
      candidates.push(leg);
    }
    const pick = pickMatchingLeg(candidates, targetUsd);
    if (pick) inbound = [pick];
  }

  return { outbound, inbound };
}

function pickMatchingLeg(candidates: WalletMoveLeg[], targetUsd: number): WalletMoveLeg | null {
  if (candidates.length === 0) return null;
  const scored = candidates.map((leg) => {
    let score = 0;
    if (isLikelyBaseAsset(leg.symbol)) score += 50;
    if (leg.usd != null && targetUsd > 0) {
      const rel = Math.abs(leg.usd - targetUsd) / targetUsd;
      score += Math.max(0, 40 - rel * 100);
    } else if (leg.usd != null) {
      score += Math.min(20, leg.usd / 100_000);
    }
    return { leg, score };
  });
  scored.sort((a, b) => b.score - a.score || (b.leg.usd ?? 0) - (a.leg.usd ?? 0));
  const best = scored[0]!;
  if (targetUsd > 0 && best.leg.usd != null) {
    const rel = Math.abs(best.leg.usd - targetUsd) / targetUsd;
    if (rel > 0.45 && !isLikelyBaseAsset(best.leg.symbol)) return null;
  }
  return best.leg;
}

async function fetchTxTokenTransfers(
  chain: EvmOnChainChain,
  txHash: string,
): Promise<BlockscoutTokenTransfer[]> {
  const baseUrl = EVM_CHAIN_CONFIG[chain].blockscoutBase;
  if (!baseUrl) return [];
  try {
    const data = await fetchJson<BlockscoutTransfersPage>(
      `${baseUrl}/transactions/${txHash}/token-transfers`,
    );
    return data.items ?? [];
  } catch {
    return [];
  }
}

export function buildEventsFromTransfers(
  chain: EvmOnChainChain,
  walletAddress: string,
  transfers: BlockscoutTokenTransfer[],
  minUsd: number,
): WalletMoveEvent[] {
  const wallet = walletAddress.toLowerCase();
  const buckets = new Map<string, TxBucket>();

  for (const row of transfers) {
    const txHash = row.transaction_hash?.toLowerCase();
    if (!txHash) continue;
    const from = row.from?.hash?.toLowerCase() ?? '';
    const to = row.to?.hash?.toLowerCase() ?? '';
    const isOut = from === wallet;
    const isIn = to === wallet;
    if (!isOut && !isIn) continue;

    const decimals = Number.parseInt(row.total.decimals ?? row.token.decimals ?? '18', 10) || 18;
    const amount = Math.abs(parseAmount(row.total.value, decimals));
    if (!(amount > 0)) continue;
    const symbol = (row.token.symbol || row.token.name || '?').trim() || '?';
    const rate = parseRate(row.token.exchange_rate);
    const usd = rate != null ? amount * rate : null;
    const leg: WalletMoveLeg = { symbol, amount, usd };

    let bucket = buckets.get(txHash);
    if (!bucket) {
      const time = row.timestamp ? Date.parse(row.timestamp) : 0;
      bucket = {
        time: Number.isFinite(time) ? time : 0,
        outbound: [],
        inbound: [],
        counterparties: [],
        protocolHints: [],
      };
      buckets.set(txHash, bucket);
    }

    if (isOut) {
      addLeg(bucket.outbound, leg);
      if (to) bucket.counterparties.push(to);
      bucket.protocolHints.push(protocolFromAddress(row.to));
      bucket.protocolHints.push(resolveDexProtocol(chain, [to]));
    }
    if (isIn) {
      addLeg(bucket.inbound, leg);
      if (from) bucket.counterparties.push(from);
      bucket.protocolHints.push(protocolFromAddress(row.from));
      bucket.protocolHints.push(resolveDexProtocol(chain, [from]));
    }
  }

  const events: WalletMoveEvent[] = [];
  for (const [txHash, bucket] of buckets) {
    const protocol =
      bucket.protocolHints.find((p) => p != null && p.length > 0) ??
      resolveDexProtocol(chain, bucket.counterparties);
    const counterparty = bucket.counterparties.find((c) => c && c !== wallet) ?? null;
    const event = classifyTransferGroup({
      chain,
      txHash,
      time: bucket.time,
      walletAddress: wallet,
      outbound: bucket.outbound,
      inbound: bucket.inbound,
      protocol,
      counterparty,
      explorerUrl: explorerTxUrl(chain, txHash),
    });
    if (minUsd > 0 && event.usdNotional < minUsd) continue;
    events.push(event);
  }

  return events.sort((a, b) => b.time - a.time);
}

function needsSwapEnrichment(event: WalletMoveEvent): boolean {
  if (!event.protocol) return false;
  if (event.kind === 'swap') return false;
  return event.kind === 'receive' || event.kind === 'send';
}

export async function enrichEventsWithTxLegs(
  chain: EvmOnChainChain,
  walletAddress: string,
  events: WalletMoveEvent[],
  minUsd: number,
): Promise<WalletMoveEvent[]> {
  const wallet = walletAddress.toLowerCase();
  const incomplete = events.filter(needsSwapEnrichment).slice(0, 12);
  if (incomplete.length === 0) return events;

  const enrichedById = new Map<string, WalletMoveEvent>();
  await mapPool(incomplete, 3, async (event) => {
    const txTransfers = await fetchTxTokenTransfers(chain, event.txHash);
    if (txTransfers.length === 0) return;
    const inferred = inferMissingSwapLeg(
      wallet,
      {
        outbound: event.sold ? [event.sold] : [],
        inbound: event.bought ? [event.bought] : [],
        protocol: event.protocol,
      },
      txTransfers,
    );
    if (inferred.outbound.length === 0 || inferred.inbound.length === 0) return;
    const next = classifyTransferGroup({
      chain,
      txHash: event.txHash,
      time: event.time,
      walletAddress: wallet,
      outbound: inferred.outbound,
      inbound: inferred.inbound,
      protocol: event.protocol,
      counterparty: event.counterparty,
      explorerUrl: event.explorerUrl,
    });
    if (minUsd > 0 && next.usdNotional < minUsd) return;
    enrichedById.set(event.id, next);
  });

  if (enrichedById.size === 0) return events;
  return events.map((ev) => enrichedById.get(ev.id) ?? ev);
}

export async function fetchEvmWalletActivity(
  addressRaw: string,
  options?: {
    minUsd?: number;
    limit?: number;
    chains?: EvmOnChainChain[];
  },
): Promise<EvmWalletActivitySnapshot> {
  if (!isAddress(addressRaw)) {
    throw new Error('Invalid EVM address');
  }
  const address = getAddress(addressRaw).toLowerCase() as `0x${string}`;
  const minUsd = options?.minUsd ?? 100;
  const limit = options?.limit ?? DEFAULT_LIMIT;
  const chains = (options?.chains?.length ? options.chains : blockscoutChains()).filter(
    (id) => EVM_CHAIN_CONFIG[id].blockscoutBase != null,
  );

  const cacheKey = `v2|${address}|${minUsd}|${limit}|${chains.join(',')}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.snapshot;
  }

  const errors: Partial<Record<EvmOnChainChain, string>> = {};
  const loadedChains: EvmOnChainChain[] = [];
  const allEvents: WalletMoveEvent[] = [];

  await mapPool(chains, CHAIN_CONCURRENCY, async (chain) => {
    try {
      const transfers = await fetchTokenTransfers(chain, address);
      loadedChains.push(chain);
      const built = buildEventsFromTransfers(chain, address, transfers, minUsd);
      const enriched = await enrichEventsWithTxLegs(chain, address, built, minUsd);
      allEvents.push(...enriched);
    } catch (e) {
      errors[chain] = e instanceof Error ? e.message : 'fetch failed';
    }
  });

  allEvents.sort((a, b) => b.time - a.time || b.usdNotional - a.usdNotional);
  const snapshot: EvmWalletActivitySnapshot = {
    address,
    events: allEvents.slice(0, limit),
    loadedChains,
    errors,
    fetchedAt: new Date().toISOString(),
  };

  cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, snapshot });
  return snapshot;
}
