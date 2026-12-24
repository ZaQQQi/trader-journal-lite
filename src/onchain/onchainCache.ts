export type OnchainCacheEntry<T> = {
  value: T;
  expiresAt: number;
};

/** Simple in-memory TTL cache (client or server). */
export class OnchainTtlCache<T> {
  private readonly store = new Map<string, OnchainCacheEntry<T>>();
  private readonly ttlMs: number;

  constructor(ttlMs: number) {
    this.ttlMs = ttlMs;
  }

  get(key: string, now = Date.now()): T | undefined {
    const hit = this.store.get(key);
    if (!hit) return undefined;
    if (hit.expiresAt <= now) {
      this.store.delete(key);
      return undefined;
    }
    return hit.value;
  }

  set(key: string, value: T, now = Date.now()): void {
    this.store.set(key, { value, expiresAt: now + this.ttlMs });
  }

  clear(): void {
    this.store.clear();
  }

  get size(): number {
    return this.store.size;
  }
}

export const ONCHAIN_CACHE_TTL_MS = 60_000;
