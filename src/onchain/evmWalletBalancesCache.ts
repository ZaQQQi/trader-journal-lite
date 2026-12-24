export type StaleCacheEntry<T> = {
  value: T;
  fetchedAt: number;
  stale: boolean;
};

export class StaleWhileRevalidateCache<T> {
  private readonly entries = new Map<string, { value: T; fetchedAt: number }>();
  private readonly inFlight = new Map<string, Promise<T>>();

  constructor(
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  read(key: string): StaleCacheEntry<T> | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    return {
      ...entry,
      stale: this.now() - entry.fetchedAt >= this.ttlMs,
    };
  }

  load(key: string, fetcher: () => Promise<T>, force = false): Promise<T> {
    const cached = this.entries.get(key);
    if (!force && cached && this.now() - cached.fetchedAt < this.ttlMs) {
      return Promise.resolve(cached.value);
    }
    const pending = this.inFlight.get(key);
    if (pending) return pending;

    const request = fetcher()
      .then((value) => {
        this.entries.set(key, { value, fetchedAt: this.now() });
        return value;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });
    this.inFlight.set(key, request);
    return request;
  }

  set(key: string, value: T): void {
    this.entries.set(key, { value, fetchedAt: this.now() });
  }

  clear(): void {
    this.entries.clear();
    this.inFlight.clear();
  }
}

export async function loadAddressesIndependently<T>(
  addresses: readonly string[],
  fetcher: (address: string) => Promise<T>,
  onValue: (address: string, value: T) => void,
  onError: (address: string, error: unknown) => void,
  limit = Number.POSITIVE_INFINITY,
): Promise<void> {
  const unique = [...new Set(addresses)];
  let cursor = 0;
  async function worker() {
    while (cursor < unique.length) {
      const address = unique[cursor]!;
      cursor += 1;
      try {
        onValue(address, await fetcher(address));
      } catch (error) {
        onError(address, error);
      }
    }
  }
  const concurrency = Math.min(unique.length, Math.max(1, Math.floor(limit)));
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
}
