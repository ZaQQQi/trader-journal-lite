import type { MyWalletEntry } from '@/myWalletTypes';

/** Lite: no DEX wallet linking (Pro). */
export function formatDexWalletAddress(address: string): string {
  return address.trim();
}

export function dexLabelSupportsConnectedWallets(_dexLabel: string): boolean {
  return false;
}

export function connectedWalletsForDex(
  _dexLabel: string,
  _myWallets: MyWalletEntry[] = [],
): Array<{ id: string; walletId: string; label: string; address: string }> {
  return [];
}