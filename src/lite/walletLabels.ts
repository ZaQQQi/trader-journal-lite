import type { MyWalletEntry } from '@/myWalletTypes';

export function normalizeAddress(raw?: string | null): string {
  const a = (raw ?? '').trim().toLowerCase();
  return a;
}

export function findMyWalletNameByAddress(
  _wallets: MyWalletEntry[],
  _address: string,
): string | undefined {
  return undefined;
}

export function formatExchangeVenueWithWallet(
  venue: string,
  _walletAddress?: string,
  _wallets?: MyWalletEntry[],
  _opts?: { short?: boolean; fallbackShortAddress?: string | boolean },
): string {
  return venue;
}