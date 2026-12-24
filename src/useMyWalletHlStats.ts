import { useEffect, useState } from 'react';
import { fetchWalletSnapshot } from '@/hyperliquidApi';
import { buildWalletCardModel, type WalletCardModel } from '@/walletCardStats';

const CONCURRENCY = 3;

/** One Hyperliquid snapshot per address. Missing key means still loading; null means the fetch failed. */
export function useMyWalletHlStats(addresses: string[]): Map<string, WalletCardModel | null> {
  const key = [...new Set(addresses.map((item) => item.toLowerCase()))].sort().join(',');
  const [stats, setStats] = useState<Map<string, WalletCardModel | null>>(new Map());

  useEffect(() => {
    const list = key ? key.split(',') : [];
    if (list.length === 0) {
      setStats(new Map());
      return;
    }
    let cancelled = false;
    const next = new Map<string, WalletCardModel | null>();
    let cursor = 0;

    async function worker() {
      while (!cancelled) {
        const address = list[cursor];
        cursor += 1;
        if (!address) return;
        try {
          const snapshot = await fetchWalletSnapshot(address);
          next.set(address, buildWalletCardModel(snapshot));
        } catch {
          next.set(address, null);
        }
        if (!cancelled) setStats(new Map(next));
      }
    }

    void Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
    return () => {
      cancelled = true;
    };
  }, [key]);

  return stats;
}
