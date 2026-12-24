import { isValidHyperliquidWallet } from '@/hyperliquidApi';

export const HYPERLIQUID_SYNC_WALLETS_KEY = 'hyperliquid-sync-wallets:v1';
const LEGACY_HYPERLIQUID_WALLET_KEY = 'hyperliquid-wallet:v1';

export type HyperliquidSyncWallet = {
  id: string;
  name: string;
  address: string;
  createdAt: string;
};

function normalizeAddress(address: string): string {
  return address.trim().toLowerCase();
}

export function shortHyperWalletAddress(wallet: string): string {
  if (wallet.length < 10) return wallet;
  return `${wallet.slice(0, 6)}…${wallet.slice(-4)}`;
}

export function loadHyperliquidSyncWallets(): HyperliquidSyncWallet[] {
  try {
    const raw = localStorage.getItem(HYPERLIQUID_SYNC_WALLETS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as HyperliquidSyncWallet[];
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (item) =>
            item &&
            typeof item.id === 'string' &&
            typeof item.address === 'string' &&
            isValidHyperliquidWallet(item.address),
        );
      }
    }
  } catch {
    /* fall through to legacy migration */
  }

  try {
    const legacy = localStorage.getItem(LEGACY_HYPERLIQUID_WALLET_KEY) ?? '';
    if (isValidHyperliquidWallet(legacy)) {
      const migrated = [
        {
          id: crypto.randomUUID(),
          name: shortHyperWalletAddress(legacy),
          address: normalizeAddress(legacy),
          createdAt: new Date().toISOString(),
        },
      ];
      persistHyperliquidSyncWallets(migrated);
      return migrated;
    }
  } catch {
    /* ignore */
  }

  return [];
}

function persistHyperliquidSyncWallets(wallets: HyperliquidSyncWallet[]): void {
  localStorage.setItem(HYPERLIQUID_SYNC_WALLETS_KEY, JSON.stringify(wallets));
}

export function saveHyperliquidSyncWallets(
  wallets: HyperliquidSyncWallet[],
): HyperliquidSyncWallet[] {
  const next = wallets
    .filter((w) => isValidHyperliquidWallet(w.address))
    .map((w) => ({
      id: w.id,
      name: w.name.trim() || shortHyperWalletAddress(w.address),
      address: normalizeAddress(w.address),
      createdAt: w.createdAt,
    }));
  persistHyperliquidSyncWallets(next);
  return next;
}

export function loadHyperliquidSyncWalletAddresses(): string[] {
  return loadHyperliquidSyncWallets().map((w) => w.address);
}

export function addHyperliquidSyncWallet(name: string, address: string): HyperliquidSyncWallet[] {
  const normalized = normalizeAddress(address);
  if (!isValidHyperliquidWallet(normalized)) return loadHyperliquidSyncWallets();

  const trimmedName = name.trim() || shortHyperWalletAddress(normalized);
  const existing = loadHyperliquidSyncWallets();
  const idx = existing.findIndex((w) => w.address === normalized);
  if (idx >= 0) {
    existing[idx] = { ...existing[idx], name: trimmedName };
    return saveHyperliquidSyncWallets(existing);
  }

  return saveHyperliquidSyncWallets([
    ...existing,
    {
      id: crypto.randomUUID(),
      name: trimmedName,
      address: normalized,
      createdAt: new Date().toISOString(),
    },
  ]);
}

export function removeHyperliquidSyncWallet(id: string): HyperliquidSyncWallet[] {
  return saveHyperliquidSyncWallets(loadHyperliquidSyncWallets().filter((w) => w.id !== id));
}

export function hasHyperliquidSyncWallets(): boolean {
  return loadHyperliquidSyncWallets().length > 0;
}
