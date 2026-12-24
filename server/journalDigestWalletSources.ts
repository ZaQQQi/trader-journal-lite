/**
 * Lite edition: journal digest does not sync connected DEX / wallet addresses (Pro-only).
 */
export const HL_SAVED_WALLETS_KEY = 'hyperliquid-saved-wallets:v1';

export const JOURNAL_DIGEST_OWN_WALLET_STORAGE_KEYS = [] as const;

export type JournalDigestWalletSourcesCounts = {
  fromTrades: number;
  fromPending: number;
  fromElectron: number;
  fromLiveCache: number;
  fromLastKnown: number;
};

export type JournalDigestWalletCollectResult = {
  addresses: string[];
  walletsResolved: boolean;
  sources: JournalDigestWalletSourcesCounts;
};

const EMPTY_SOURCES: JournalDigestWalletSourcesCounts = {
  fromTrades: 0,
  fromPending: 0,
  fromElectron: 0,
  fromLiveCache: 0,
  fromLastKnown: 0,
};

export function ingestOwnWalletBrowserSnapshot(
  _snapshot: Record<string, string>,
  _set: Set<string>,
): void {
  /* Lite — no wallet ingest */
}

export function collectJournalDigestWalletAddresses(
  _trades?: unknown,
): JournalDigestWalletCollectResult {
  return { addresses: [], walletsResolved: false, sources: { ...EMPTY_SOURCES } };
}