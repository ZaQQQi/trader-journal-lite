import type { BitcoinWalletSnapshot, BitcoinWalletTx } from '../src/bitcoinWalletTypes.ts';

const MEMPOOL_BASE = 'https://mempool.space/api';
const FETCH_TIMEOUT_MS = 15_000;
const MAX_TXS = 25;

/** Bech32 / legacy mainnet — same bounds as myWalletDomain. */
const BTC_ADDRESS_RE =
  /^(?:bc1[a-z0-9]{25,90}|[13][a-km-zA-HJ-NP-Z1-9]{24,33})$/i;

type MempoolStats = {
  funded_txo_sum: number;
  spent_txo_sum: number;
  tx_count: number;
};

type MempoolAddressInfo = {
  address: string;
  chain_stats: MempoolStats;
  mempool_stats: MempoolStats;
};

type MempoolVout = {
  scriptpubkey_address?: string;
  value: number;
};

type MempoolVin = {
  prevout?: MempoolVout | null;
};

type MempoolTx = {
  txid: string;
  fee?: number;
  vin: MempoolVin[];
  vout: MempoolVout[];
  status?: {
    confirmed?: boolean;
    block_height?: number;
    block_time?: number;
  };
};

type MempoolPrices = {
  USD?: number;
};

function isValidBitcoinAddress(address: string): boolean {
  return BTC_ADDRESS_RE.test(address.trim());
}

async function fetchJson<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'TraderJournal/3.1 (local)',
      },
    });
    if (!res.ok) {
      throw new Error(`mempool.space HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function satsToBtc(sats: number): number {
  return sats / 1e8;
}

function balanceSatsFromStats(info: MempoolAddressInfo): number {
  const chain =
    (info.chain_stats?.funded_txo_sum ?? 0) - (info.chain_stats?.spent_txo_sum ?? 0);
  const mem =
    (info.mempool_stats?.funded_txo_sum ?? 0) - (info.mempool_stats?.spent_txo_sum ?? 0);
  return chain + mem;
}

function summarizeTx(tx: MempoolTx, address: string): BitcoinWalletTx {
  const addr = address.toLowerCase();
  let received = 0;
  let sent = 0;
  for (const vin of tx.vin ?? []) {
    const prev = vin.prevout;
    if (prev?.scriptpubkey_address?.toLowerCase() === addr) {
      sent += prev.value ?? 0;
    }
  }
  for (const vout of tx.vout ?? []) {
    if (vout.scriptpubkey_address?.toLowerCase() === addr) {
      received += vout.value ?? 0;
    }
  }
  const netSats = received - sent;
  let direction: BitcoinWalletTx['direction'] = 'self';
  if (netSats > 0) direction = 'in';
  else if (netSats < 0) direction = 'out';

  return {
    txid: tx.txid,
    netBtc: satsToBtc(netSats),
    direction,
    feeBtc: tx.fee != null ? satsToBtc(tx.fee) : null,
    confirmed: Boolean(tx.status?.confirmed),
    blockHeight: tx.status?.block_height ?? null,
    blockTime: tx.status?.block_time ?? null,
  };
}

export async function fetchBitcoinWalletSnapshot(
  rawAddress: string,
): Promise<BitcoinWalletSnapshot> {
  const address = rawAddress.trim();
  if (!isValidBitcoinAddress(address)) {
    throw new Error('Invalid Bitcoin address');
  }

  const [info, txs, prices] = await Promise.all([
    fetchJson<MempoolAddressInfo>(`${MEMPOOL_BASE}/address/${encodeURIComponent(address)}`),
    fetchJson<MempoolTx[]>(
      `${MEMPOOL_BASE}/address/${encodeURIComponent(address)}/txs`,
    ).catch(() => [] as MempoolTx[]),
    fetchJson<MempoolPrices>(`${MEMPOOL_BASE}/v1/prices`).catch(() => ({}) as MempoolPrices),
  ]);

  const balanceSats = balanceSatsFromStats(info);
  const balanceBtc = satsToBtc(balanceSats);
  const usdPrice =
    typeof prices.USD === 'number' && Number.isFinite(prices.USD) ? prices.USD : null;
  const usdValue = usdPrice != null ? balanceBtc * usdPrice : null;
  const txCount =
    (info.chain_stats?.tx_count ?? 0) + (info.mempool_stats?.tx_count ?? 0);

  const transactions = (Array.isArray(txs) ? txs : [])
    .slice(0, MAX_TXS)
    .map((tx) => summarizeTx(tx, address));

  return {
    address,
    balanceBtc,
    balanceSats,
    usdPrice,
    usdValue,
    txCount,
    transactions,
    fetchedAt: new Date().toISOString(),
    explorerUrl: `https://mempool.space/address/${encodeURIComponent(address)}`,
  };
}
