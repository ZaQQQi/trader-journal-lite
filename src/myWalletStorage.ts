import type { MyWalletEntry } from '@/myWalletTypes';

export const MY_WALLETS_STORAGE_KEY = 'trade-journal:my-wallets:v1';

export function parseMyWalletsRaw(raw: unknown): MyWalletEntry[] {
  if (raw == null) return [];
  if (Array.isArray(raw)) return [];
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? [] : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function loadMyWalletsLocal(): MyWalletEntry[] {
  return [];
}

export async function saveMyWalletsLocal(_wallets: MyWalletEntry[]): Promise<void> {
  /* Lite — no-op */
}

export function mergeMyWalletLists(a: MyWalletEntry[], b: MyWalletEntry[]): MyWalletEntry[] {
  const map = new Map<string, MyWalletEntry>();
  for (const w of [...a, ...b]) map.set(w.id, w);
  return [...map.values()];
}