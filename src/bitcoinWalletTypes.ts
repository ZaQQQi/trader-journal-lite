/** Shared client/server types for Bitcoin on-chain wallet reads (mempool.space). */

export type BitcoinWalletTxDirection = 'in' | 'out' | 'self';

export type BitcoinWalletTx = {
  txid: string;
  /** Net BTC change for this address (positive = received). */
  netBtc: number;
  direction: BitcoinWalletTxDirection;
  feeBtc: number | null;
  confirmed: boolean;
  blockHeight: number | null;
  /** Unix seconds; null if unconfirmed. */
  blockTime: number | null;
};

export type BitcoinWalletSnapshot = {
  address: string;
  /** Confirmed + mempool balance in BTC. */
  balanceBtc: number;
  balanceSats: number;
  usdPrice: number | null;
  usdValue: number | null;
  txCount: number;
  transactions: BitcoinWalletTx[];
  fetchedAt: string;
  explorerUrl: string;
};
