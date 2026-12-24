import type { MyWalletEntry } from '@/myWalletTypes';
import type { CryptoHolding } from '@/portfolioTypes';

/** Lite: on-chain wallet matching is Pro-only. */
export function evmAddressFromWallet(_wallet: MyWalletEntry): string | null {
  return null;
}

export function matchHoldingToEvmWallet(
  _holding: Pick<CryptoHolding, 'storageLabel'>,
  _wallets: MyWalletEntry[],
): { wallet: MyWalletEntry; address: string } | null {
  return null;
}

export function uniqueEvmAddressesForHoldings(
  _holdings: CryptoHolding[],
  _wallets: MyWalletEntry[],
): string[] {
  return [];
}