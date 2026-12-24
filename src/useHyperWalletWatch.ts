/** Lite: Hyper wallet watch UI removed; backup keys kept for restore compatibility. */
export const HYPERLIQUID_WATCH_WALLET_KEY = 'trade-journal:hyperliquid-watch-wallet:v1';
export const HYPERLIQUID_SAVED_WALLETS_KEY = 'trade-journal:hyperliquid-saved-wallets:v1';

export type SavedHyperWallet = {
  address: string;
  label?: string;
};