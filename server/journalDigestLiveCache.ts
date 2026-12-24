import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from './atomicFile.ts';
import { getProjectDataDir } from './appDataPaths.ts';
import { writeJournalDigestOwnWallets } from './journalDigestOwnWalletsDisk.ts';
import type { DigestTrade } from './journalDigestMessage.ts';

const CACHE_FILE = path.join(getProjectDataDir(), 'journal-digest-live-cache.json');
const MAX_AGE_MS = 20 * 60_000;

export type JournalDigestLiveCache = {
  updatedAt: string;
  walletAddresses: string[];
  openTrades: DigestTrade[];
};

function normalizeAddresses(raw: string[]): string[] {
  const set = new Set<string>();
  for (const item of raw) {
    const addr = item.trim().toLowerCase();
    if (/^0x[a-f0-9]{40}$/.test(addr)) set.add(addr);
  }
  return [...set];
}

export function readJournalDigestLiveCache(): JournalDigestLiveCache | null {
  try {
    if (!fs.existsSync(CACHE_FILE)) return null;
    const parsed = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')) as JournalDigestLiveCache;
    if (!parsed || typeof parsed.updatedAt !== 'string') return null;
    return {
      updatedAt: parsed.updatedAt,
      walletAddresses: normalizeAddresses(parsed.walletAddresses ?? []),
      openTrades: Array.isArray(parsed.openTrades) ? parsed.openTrades : [],
    };
  } catch {
    return null;
  }
}

export function writeJournalDigestLiveCache(input: {
  walletAddresses: string[];
  openTrades?: DigestTrade[];
  /**
   * When true, an empty `walletAddresses` list replaces the previous set
   * (used by retain-after-own-filter). Default keeps previous addresses on empty
   * so a scheduled tick / LS miss cannot wipe a good cache to zero.
   */
  replaceAddressesEvenIfEmpty?: boolean;
}): JournalDigestLiveCache {
  const prev = readJournalDigestLiveCache();
  const incoming = normalizeAddresses(input.walletAddresses);
  const walletAddresses =
    incoming.length > 0 || input.replaceAddressesEvenIfEmpty
      ? incoming
      : (prev?.walletAddresses ?? []);
  if (incoming.length > 0) {
    writeJournalDigestOwnWallets(incoming);
  }
  const allow = new Set(walletAddresses);
  const rawTrades = input.openTrades ?? prev?.openTrades ?? [];
  const openTrades =
    allow.size === 0
      ? rawTrades
      : rawTrades.filter((t) => {
          const w = typeof t.walletAddress === 'string' ? t.walletAddress.trim().toLowerCase() : '';
          if (!w) return true;
          return allow.has(w);
        });
  const next: JournalDigestLiveCache = {
    updatedAt: new Date().toISOString(),
    walletAddresses,
    openTrades,
  };
  fs.mkdirSync(getProjectDataDir(), { recursive: true });
  writeFileAtomic(CACHE_FILE, `${JSON.stringify(next, null, 2)}\n`);
  return next;
}

export function cachedWalletAddresses(): string[] {
  return readJournalDigestLiveCache()?.walletAddresses ?? [];
}

export function readFreshCachedOpenTrades(now = new Date()): DigestTrade[] {
  const cache = readJournalDigestLiveCache();
  if (!cache?.openTrades.length) return [];
  const age = now.getTime() - Date.parse(cache.updatedAt);
  if (!Number.isFinite(age) || age < 0 || age > MAX_AGE_MS) return [];
  return cache.openTrades.filter((t) => t.exitPrice == null);
}

export function readCachedOpenTradesWithin24Hours(now = new Date()): DigestTrade[] {
  const cache = readJournalDigestLiveCache();
  if (!cache?.openTrades.length) return [];
  const age = now.getTime() - Date.parse(cache.updatedAt);
  if (!Number.isFinite(age) || age < 0 || age > 24 * 60 * 60 * 1000) return [];
  return cache.openTrades.filter((t) => t.exitPrice == null);
}
