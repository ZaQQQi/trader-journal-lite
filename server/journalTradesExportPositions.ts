import { mergeAsterPublicAndSignedForExport } from './asterExportMerge.ts';
import { loadAsterCredentialsFromDisk } from './asterCredentialsDisk.ts';
import { fetchAsterTapiBalance } from './asterPublicBalance.ts';
import {
  fetchAsterPositionRiskSigned,
  parseAsterPositionRiskForExport,
} from './asterPositionRiskSigned.ts';
import { parseAsterTapiOpenPositions } from './asterTapiPositions.ts';
import { collectJournalDigestWalletAddresses } from './journalDigestWalletSources.ts';
import type { TradesExportLiveRow } from './journalTradesExportBuild.ts';

const HL_INFO = 'https://api.hyperliquid.xyz/info';
const FETCH_TIMEOUT_MS = 12_000;

type ClearinghouseAssetPos = {
  position?: {
    coin?: string;
    szi?: string;
    entryPx?: string;
    unrealizedPnl?: string;
    positionValue?: string;
    leverage?: { value?: number };
  };
};

type ClearinghouseState = {
  assetPositions?: ClearinghouseAssetPos[];
};

async function postHlInfo<T>(body: object, timeoutMs = FETCH_TIMEOUT_MS, externalSignal?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer?.unref?.();
  let combined: AbortSignal = controller.signal;
  if (externalSignal) {
    if (typeof AbortSignal.any === 'function') combined = AbortSignal.any([controller.signal, externalSignal]);
    else {
      const outer = new AbortController();
      const abort = () => outer.abort();
      externalSignal.addEventListener('abort', abort, { once: true });
      controller.signal.addEventListener('abort', abort, { once: true });
      combined = outer.signal;
    }
  }
  try {
    const res = await fetch(HL_INFO, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'TraderJournal/3.4 (local)',
      },
      body: JSON.stringify(body),
      signal: combined,
    });
    if (!res.ok) throw new Error(`Hyperliquid HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function parseHlRows(state: ClearinghouseState, address: string): TradesExportLiveRow[] {
  const out: TradesExportLiveRow[] = [];
  for (const item of state.assetPositions ?? []) {
    const pos = item.position;
    if (!pos?.coin) continue;
    const szi = Number.parseFloat(pos.szi ?? '0');
    if (!Number.isFinite(szi) || Math.abs(szi) <= 1e-10) continue;
    const size = Math.abs(szi);
    const asset = pos.coin.replace(/^xyz:/i, '').toUpperCase();
    const entry = Number.parseFloat(pos.entryPx ?? '0') || 0;
    const upnl = Number.parseFloat(pos.unrealizedPnl ?? '0') || 0;
    const rawPosValue = Number.parseFloat(pos.positionValue ?? '0');
    const positionValue =
      Number.isFinite(rawPosValue) && Math.abs(rawPosValue) > 0 ? Math.abs(rawPosValue) : 0;
    const mark = positionValue > 0 && size > 0 ? positionValue / size : null;
    const leverage = pos.leverage?.value;
    out.push({
      asset: asset === 'CL' ? 'WTIOIL' : asset,
      side: szi > 0 ? 'long' : 'short',
      size,
      entry,
      mark,
      upnl,
      leverage: leverage != null && leverage > 0 ? leverage : null,
      venue: 'Hyperliquid',
      walletAddress: address,
    });
  }
  return out;
}

function parseHlResult(
  result: PromiseSettledResult<ClearinghouseState>,
  address: string,
): { status: 'ok' | 'failed'; rows: TradesExportLiveRow[] } {
  if (result.status === 'rejected') return { status: 'failed', rows: [] };
  if (
    !result.value ||
    typeof result.value !== 'object' ||
    !Array.isArray(result.value.assetPositions)
  ) {
    return { status: 'failed', rows: [] };
  }
  return { status: 'ok', rows: parseHlRows(result.value, address) };
}

function dedupeRows(rows: TradesExportLiveRow[]): TradesExportLiveRow[] {
  const map = new Map<string, TradesExportLiveRow>();
  for (const row of rows) {
    const venue = (row.venue ?? '').toLowerCase().includes('aster') ? 'aster' : 'hl';
    map.set(`${venue}:${row.asset}:${row.side}:${row.walletAddress ?? ''}`, row);
  }
  return [...map.values()];
}

export type TradesExportFetchResult =
  | {
      ok: true;
      rows: TradesExportLiveRow[];
      walletsResolved: boolean;
      walletCount: number;
      incomplete: boolean;
      sources: TradesExportSourceStatus[];
    }
  | {
      ok: false;
      error: string;
      walletsResolved: boolean;
      walletCount: number;
      incomplete: boolean;
      sources: TradesExportSourceStatus[];
    };

export type TradesExportSourceStatus = {
  source: string;
  status: 'ok' | 'failed' | 'optional_failed';
  rows: number;
};

/**
 * Fresh open positions for Telegram JSON export — same own-wallet set as digest
 * (Connected DEX + last-known; never hyperliquid-saved-wallets).
 */
export async function fetchTradesExportLivePositions(options?: {
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<TradesExportFetchResult> {
  const timeoutMs =
    typeof options?.timeoutMs === 'number' && options.timeoutMs >= 1000
      ? options.timeoutMs
      : FETCH_TIMEOUT_MS;
  const collected = await collectJournalDigestWalletAddresses([]);
  const addresses = collected.addresses;
  console.info(
    `[journal-trades-export] wallets total=${addresses.length}` +
      ` trades=${collected.sources.fromTrades}` +
      ` pending=${collected.sources.fromPending}` +
      ` electron=${collected.sources.fromElectron}` +
      ` lastKnown=${collected.sources.fromLastKnown}`,
  );

  if (addresses.length === 0) {
    return {
      ok: false,
      error: 'wallets_unresolved',
      walletsResolved: false,
      walletCount: 0,
      incomplete: true,
      sources: [],
    };
  }

  const out: TradesExportLiveRow[] = [];
  const sources: TradesExportSourceStatus[] = [];

  for (let i = 0; i < addresses.length; i += 1) {
    options?.signal?.throwIfAborted();
    const address = addresses[i]!;
    const walletSource = `w${i + 1}`;

    const hlSettled = await Promise.allSettled([
      postHlInfo<ClearinghouseState>(
        { type: 'clearinghouseState', user: address },
        timeoutMs,
        options?.signal,
      ),
      postHlInfo<ClearinghouseState>(
        { type: 'clearinghouseState', user: address, dex: 'xyz' },
        timeoutMs,
        options?.signal,
      ),
    ]);
    if (options?.signal?.aborted) options.signal.throwIfAborted();
    const main = parseHlResult(hlSettled[0]!, address);
    const xyz = parseHlResult(hlSettled[1]!, address);
    out.push(...main.rows, ...xyz.rows);
    sources.push({ source: `${walletSource}:hl`, status: main.status, rows: main.rows.length });
    sources.push({
      source: `${walletSource}:hl-xyz`,
      status: xyz.status,
      rows: xyz.rows.length,
    });
    options?.signal?.throwIfAborted();

    const publicRows: TradesExportLiveRow[] = [];
    let publicAsterOk = false;
    try {
      const snap = await fetchAsterTapiBalance(address, { timeoutMs });
      for (const row of parseAsterTapiOpenPositions(snap)) {
        publicRows.push({
          asset: row.asset,
          side: row.side,
          size: row.size,
          entry: row.entryPrice,
          mark: row.markPrice ?? null,
          upnl: row.unrealizedPnl,
          leverage: row.leverage ?? null,
          venue: 'Aster',
          walletAddress: address,
        });
      }
      publicAsterOk = true;
    } catch {
      /* public Aster status is handled below */
    }

    const creds = loadAsterCredentialsFromDisk();
    const addrLc = address.trim().toLowerCase();
    const hasKeys =
      Boolean(creds) &&
      creds!.user.trim().toLowerCase() === addrLc &&
      Boolean(creds!.signer) &&
      Boolean(creds!.privateKey);
    if (hasKeys) {
      try {
        const signedRaw = await fetchAsterPositionRiskSigned(creds!);
        const signed = parseAsterPositionRiskForExport(signedRaw);
        const merged = mergeAsterPublicAndSignedForExport(publicRows, signed, address);
        out.push(...merged);
        sources.push({ source: `${walletSource}:aster`, status: 'ok', rows: merged.length });
      } catch (err) {
        if (options?.signal?.aborted) throw err;
        const fallback =
          publicRows.length > 0 && publicRows.every((r) => r.entry > 0) ? publicRows : [];
        out.push(...fallback);
        sources.push({
          source: `${walletSource}:aster`,
          status: 'failed',
          rows: fallback.length,
        });
      }
    } else {
      out.push(...publicRows);
      sources.push({
        source: `${walletSource}:aster`,
        status: publicAsterOk ? 'ok' : 'optional_failed',
        rows: publicRows.length,
      });
    }

    if (i + 1 < addresses.length) {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  const allSourcesFailed =
    sources.length > 0 &&
    sources.every((source) => source.status !== 'ok');
  if (allSourcesFailed) {
    return {
      ok: false,
      error: 'all_sources_failed',
      walletsResolved: true,
      walletCount: addresses.length,
      incomplete: true,
      sources,
    };
  }

  const rows = dedupeRows(out);
  return {
    ok: true,
    rows,
    walletsResolved: collected.walletsResolved,
    walletCount: addresses.length,
    incomplete: sources.some((source) => source.status === 'failed'),
    sources,
  };
}
