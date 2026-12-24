import type { WhaleFeedEvent, WhaleFeedSnapshot } from '../src/whaleFeedTypes.ts';
import { cleanHlAsset } from '../src/cleanHlAsset.ts';

const HL_INFO = 'https://api.hyperliquid.xyz/info';
const FETCH_TIMEOUT_MS = 12_000;
/** Shared by UI `/api/whale-feed` and Telegram whale engine — avoid double HL polls. */
const CACHE_TTL_MS = 40_000;

/** Seed whales for a global-ish feed when the user has few watches. */
const SEED_ADDRESSES = [
  // Public high-activity HL traders (read-only); list is small to respect rate limits.
  '0x5b5d51203a0f9079f8aeb098a6523a91ccd5b1fc',
  '0xecb63caa47c7c4e77f60f1ce858cf28dc2b221b7',
];

type ClearinghouseAssetPos = {
  position?: {
    coin?: string;
    szi?: string;
    entryPx?: string;
    unrealizedPnl?: string;
    marginUsed?: string;
    positionValue?: string;
  };
};

type ClearinghouseState = {
  assetPositions?: ClearinghouseAssetPos[];
  marginSummary?: { accountValue?: string };
};

type PosRow = {
  coin: string;
  side: 'long' | 'short';
  size: number;
  entry: number;
  upnl: number;
  dex: string;
  margin?: number;
  positionValue?: number;
};

type CacheEntry = {
  at: number;
  key: string;
  snapshot: WhaleFeedSnapshot;
};

let cache: CacheEntry | null = null;
let inflight: { key: string; promise: Promise<WhaleFeedSnapshot> } | null = null;
const prevByAddress = new Map<string, Map<string, PosRow>>();

function feedCacheKey(addresses: string[], minUsd: number, includeSeeds: boolean): string {
  return `${minUsd}|${includeSeeds ? 1 : 0}|${addresses.join(',')}`;
}

async function postInfo<T>(body: object): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(HL_INFO, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'TraderJournal/3.1 (local)',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Hyperliquid HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function parsePositions(state: ClearinghouseState, dex: string): PosRow[] {
  const out: PosRow[] = [];
  for (const item of state.assetPositions ?? []) {
    const pos = item.position;
    if (!pos?.coin) continue;
    const szi = Number.parseFloat(pos.szi ?? '0');
    if (!Number.isFinite(szi) || Math.abs(szi) <= 1e-10) continue;
    out.push({
      coin: cleanHlAsset(pos.coin),
      side: szi > 0 ? 'long' : 'short',
      size: Math.abs(szi),
      entry: Number.parseFloat(pos.entryPx ?? '0') || 0,
      upnl: Number.parseFloat(pos.unrealizedPnl ?? '0') || 0,
      dex,
      margin: Number.parseFloat(pos.marginUsed ?? '0') || undefined,
      positionValue: Math.abs(Number.parseFloat(pos.positionValue ?? '0')) || undefined,
    });
  }
  return out;
}

function posKey(p: PosRow): string {
  return `${p.dex}:${p.coin}:${p.side}`;
}

function toMap(rows: PosRow[]): Map<string, PosRow> {
  const map = new Map<string, PosRow>();
  for (const row of rows) map.set(posKey(row), row);
  return map;
}

function eventsFromDelta(
  address: string,
  prev: Map<string, PosRow> | undefined,
  nextRows: PosRow[],
  minUsd: number,
  at: string,
): WhaleFeedEvent[] {
  const next = toMap(nextRows);
  if (!prev) {
    // First sight: current opens for UI feed only (bootstrap — not real opens for Telegram).
    const opens: WhaleFeedEvent[] = [];
    for (const row of nextRows) {
      const notional = row.size * row.entry;
      if (notional < minUsd) continue;
      opens.push({
        address,
        coin: row.coin,
        side: row.side,
        size: row.size,
        sizeDelta: row.size,
        notionalUsd: notional,
        kind: 'open',
        at,
        bootstrap: true,
      });
    }
    return opens;
  }

  const events: WhaleFeedEvent[] = [];
  const keys = new Set([...prev.keys(), ...next.keys()]);
  for (const key of keys) {
    const a = prev.get(key);
    const b = next.get(key);
    const coin = (b?.coin ?? a?.coin ?? '').toUpperCase();
    const side = (b?.side ?? a?.side ?? 'long') as 'long' | 'short';
    const sizeBefore = a?.size ?? 0;
    const sizeAfter = b?.size ?? 0;
    const delta = sizeAfter - sizeBefore;
    if (Math.abs(delta) < 1e-10) continue;
    const px = b?.entry || a?.entry || 0;
    const notional = Math.abs(delta) * px;
    if (notional < minUsd) continue;
    let kind: WhaleFeedEvent['kind'];
    if (!a && b) kind = 'open';
    else if (a && !b) kind = 'close';
    else if (delta > 0) kind = 'increase';
    else kind = 'decrease';
    events.push({
      address,
      coin,
      side,
      size: sizeAfter,
      sizeDelta: delta,
      notionalUsd: notional,
      kind,
      at,
    });
  }
  return events;
}

async function fetchMainPositions(address: string): Promise<PosRow[]> {
  const [main, xyz] = await Promise.all([
    postInfo<ClearinghouseState>({ type: 'clearinghouseState', user: address }),
    postInfo<ClearinghouseState>({ type: 'clearinghouseState', user: address, dex: 'xyz' }).catch(
      () => ({}) as ClearinghouseState,
    ),
  ]);
  return [...parsePositions(main, 'main'), ...parsePositions(xyz, 'xyz')];
}

/** Open perp positions for journal digest / alerts (read-only). */
export async function fetchHyperliquidOpenPositions(address: string): Promise<PosRow[]> {
  const normalized = address.trim().toLowerCase();
  if (!/^0x[a-f0-9]{40}$/.test(normalized)) return [];
  return fetchMainPositions(normalized);
}

function normalizeAddresses(raw: string[]): string[] {
  const set = new Set<string>();
  for (const item of raw) {
    const a = item.trim().toLowerCase();
    if (/^0x[a-f0-9]{40}$/.test(a)) set.add(a);
  }
  return [...set];
}

export async function fetchWhaleFeedSnapshot(options: {
  addresses?: string[];
  minUsd?: number;
  includeSeeds?: boolean;
}): Promise<WhaleFeedSnapshot> {
  const minUsd = options.minUsd ?? 50_000;
  const includeSeeds = options.includeSeeds === true;
  const userAddrs = normalizeAddresses(options.addresses ?? []);
  const addresses = normalizeAddresses([
    ...userAddrs,
    ...(includeSeeds ? SEED_ADDRESSES : []),
  ]).slice(0, 24);
  const key = feedCacheKey(addresses, minUsd, includeSeeds);

  if (cache && cache.key === key && Date.now() - cache.at < CACHE_TTL_MS) {
    return cache.snapshot;
  }
  if (inflight && inflight.key === key) {
    return inflight.promise;
  }

  const promise = (async (): Promise<WhaleFeedSnapshot> => {
    const at = new Date().toISOString();
    const events: WhaleFeedEvent[] = [];
    const errors: Record<string, string> = {};

    // Sequential-ish batches of 3 to ease rate limits
    for (let i = 0; i < addresses.length; i += 3) {
      const batch = addresses.slice(i, i + 3);
      await Promise.all(
        batch.map(async (address) => {
          try {
            const rows = await fetchMainPositions(address);
            const prev = prevByAddress.get(address);
            events.push(...eventsFromDelta(address, prev, rows, minUsd, at));
            prevByAddress.set(address, toMap(rows));
          } catch (e) {
            errors[address] = e instanceof Error ? e.message : 'fetch failed';
          }
        }),
      );
    }

    events.sort((a, b) => b.notionalUsd - a.notionalUsd);

    const snapshot: WhaleFeedSnapshot = {
      events: events.slice(0, 80),
      addresses,
      minUsd,
      fetchedAt: at,
      errors,
    };
    cache = { at: Date.now(), key, snapshot };
    return snapshot;
  })();

  inflight = { key, promise };
  try {
    return await promise;
  } finally {
    if (inflight?.promise === promise) inflight = null;
  }
}
