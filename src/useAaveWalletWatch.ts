import { useCallback, useEffect, useState } from 'react';
import {
  fetchAaveWalletSnapshot,
  formatAaveLoadError,
  isValidAaveWallet,
  type AaveWalletSnapshot,
} from '@/aaveApi';
import {
  DEFAULT_AAVE_MARKET,
  isAaveMarketId,
  normalizeAaveMarketId,
  type AaveMarketId,
} from '@/aaveMarkets';
import { useVisibleInterval } from '@/useVisibleInterval';

export const AAVE_WATCH_WALLET_KEY = 'aave-watch-wallet:v1';
export const AAVE_SAVED_WALLETS_KEY = 'aave-saved-wallets:v1';
export const AAVE_MARKET_KEY = 'aave-market:v1';
const POLL_MS = 45_000;

export type SavedAaveWallet = {
  id: string;
  name: string;
  address: string;
  createdAt: string;
};

export function loadAaveWatchWallet(): string {
  try {
    return localStorage.getItem(AAVE_WATCH_WALLET_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveAaveWatchWallet(wallet: string): void {
  localStorage.setItem(AAVE_WATCH_WALLET_KEY, wallet.trim().toLowerCase());
}

export function loadAaveMarketId(): AaveMarketId {
  try {
    return normalizeAaveMarketId(localStorage.getItem(AAVE_MARKET_KEY));
  } catch {
    return DEFAULT_AAVE_MARKET;
  }
}

export function saveAaveMarketId(marketId: AaveMarketId): void {
  localStorage.setItem(AAVE_MARKET_KEY, marketId);
}

export function loadSavedAaveWallets(): SavedAaveWallet[] {
  try {
    const raw = localStorage.getItem(AAVE_SAVED_WALLETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedAaveWallet[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistSavedAaveWallets(wallets: SavedAaveWallet[]): void {
  localStorage.setItem(AAVE_SAVED_WALLETS_KEY, JSON.stringify(wallets));
}

export function addSavedAaveWallet(name: string, address: string): SavedAaveWallet[] {
  const normalized = address.trim().toLowerCase();
  const trimmedName = name.trim() || shortWalletAddress(normalized);
  const existing = loadSavedAaveWallets();
  const idx = existing.findIndex((w) => w.address === normalized);
  if (idx >= 0) {
    existing[idx] = { ...existing[idx], name: trimmedName };
    persistSavedAaveWallets(existing);
    return existing;
  }
  const next = [
    {
      id: crypto.randomUUID(),
      name: trimmedName,
      address: normalized,
      createdAt: new Date().toISOString(),
    },
    ...existing,
  ];
  persistSavedAaveWallets(next);
  return next;
}

export function removeSavedAaveWallet(id: string): SavedAaveWallet[] {
  const next = loadSavedAaveWallets().filter((w) => w.id !== id);
  persistSavedAaveWallets(next);
  return next;
}

export function shortWalletAddress(wallet: string): string {
  if (wallet.length < 10) return wallet;
  return `${wallet.slice(0, 6)}…${wallet.slice(-4)}`;
}

export function useAaveWalletWatch(wallet: string, marketId: AaveMarketId) {
  const [snapshot, setSnapshot] = useState<AaveWalletSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastLoaded, setLastLoaded] = useState<Date | null>(null);

  const enabled = isValidAaveWallet(wallet.trim()) && isAaveMarketId(marketId);

  const refresh = useCallback(async () => {
    const normalized = wallet.trim().toLowerCase();
    if (!isValidAaveWallet(normalized) || !isAaveMarketId(marketId)) {
      setSnapshot(null);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const next = await fetchAaveWalletSnapshot(marketId, normalized);
      setSnapshot(next);
      setLastLoaded(new Date());
    } catch (err) {
      setError(formatAaveLoadError(err));
    } finally {
      setLoading(false);
    }
  }, [wallet, marketId]);

  useVisibleInterval(() => void refresh(), POLL_MS, enabled);

  useEffect(() => {
    if (enabled) void refresh();
    else {
      setSnapshot(null);
      setError(null);
    }
  }, [enabled, refresh]);

  return { snapshot, loading, error, lastLoaded, refresh };
}
