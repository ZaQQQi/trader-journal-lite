import { isValidAsterAddress } from '@/asterApi';
import { loadAsterConnectedUserAddress } from '@/asterSync';
import { isValidHyperliquidWallet } from '@/hyperliquidApi';
import { loadHyperliquidWallet } from '@/hyperliquidSync';
import { loadHyperliquidSyncWallets } from '@/hyperliquidSyncWallets';

function uniqueWalletAddresses(addresses: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of addresses) {
    const addr = raw.trim().toLowerCase();
    if (!isValidHyperliquidWallet(addr) || seen.has(addr)) continue;
    seen.add(addr);
    out.push(addr);
  }
  return out;
}

export type JournalLiveSourceInput = {
  /** Hyper DEX wallets from My Wallet → Connected DEX. */
  syncWallets: Array<{ address: string; name?: string }>;
  /** Legacy single Hyper wallet key, used only when sync list is empty. */
  legacyHlWallet: string;
  /**
   * Aster DEX «User (main wallet)» from Connected DEX.
   * Public address is enough — signer/API key not required for live poll.
   */
  asterUser: string | null;
};

export type JournalLiveResolvedSources = {
  hlWallets: string[];
  hlWalletNames: Map<string, string>;
  /** Aster public poll targets — ONLY the Aster DEX User address (never Hyper wallets). */
  asterWatchAddresses: string[];
  hasHl: boolean;
  hasAster: boolean;
};

/**
 * Journal live DEX sources — Connected DEX only:
 * Hyperliquid sync wallets (or legacy HL wallet) and the Aster User address.
 * Does not include My Wallet «Слежение», Hyper watch-page wallets, or other «Свои».
 * Hyper addresses are never used as Aster poll targets.
 */
export function resolveJournalLiveSources(input: JournalLiveSourceInput): JournalLiveResolvedSources {
  const syncAddresses = uniqueWalletAddresses(input.syncWallets.map((w) => w.address));
  const legacy = input.legacyHlWallet.trim().toLowerCase();
  const hlWallets =
    syncAddresses.length > 0 ? syncAddresses : isValidHyperliquidWallet(legacy) ? [legacy] : [];
  const names = new Map<string, string>();
  for (const w of input.syncWallets) {
    const addr = w.address.trim().toLowerCase();
    if (isValidHyperliquidWallet(addr) && w.name?.trim()) names.set(addr, w.name.trim());
  }
  const asterUser = input.asterUser?.trim().toLowerCase() || '';
  const asterWatchAddresses =
    asterUser && isValidAsterAddress(asterUser) ? [asterUser] : [];
  return {
    hlWallets,
    hlWalletNames: names,
    asterWatchAddresses,
    hasHl: hlWallets.length > 0,
    hasAster: asterWatchAddresses.length > 0,
  };
}

export function readJournalLiveSourcesFromStorage(): JournalLiveResolvedSources {
  const syncWallets = loadHyperliquidSyncWallets();
  return resolveJournalLiveSources({
    syncWallets,
    legacyHlWallet: loadHyperliquidWallet(),
    asterUser: loadAsterConnectedUserAddress(),
  });
}

/**
 * Keep the previous live snapshot when the refresh/poll failed.
 * Prevents «Обновить» from wiping Aster rows on timeout/error.
 */
export function keepLiveSnapshotOnError<T>(input: {
  error: string | null;
  next: T[];
  prev: T[];
}): T[] {
  if (input.error) return input.prev.length > 0 ? input.prev : input.next;
  return input.next;
}

/** Same wallet list as «Актуальные позиции» (for Telegram digest cache). */
export function listJournalLiveWalletAddresses(): string[] {
  const sources = readJournalLiveSourcesFromStorage();
  return uniqueWalletAddresses([...sources.hlWallets, ...sources.asterWatchAddresses]);
}

export function filterJournalLiveByConnectedDex<T extends { walletAddress?: string }>(
  rows: T[],
  connectedAddresses: string[],
): T[] {
  const allowed = new Set(
    connectedAddresses.map((addr) => addr.trim().toLowerCase()).filter((addr) => addr.length > 0),
  );
  return rows.filter((row) => {
    const addr = row.walletAddress?.trim().toLowerCase();
    if (!addr) return true;
    return allowed.has(addr);
  });
}
