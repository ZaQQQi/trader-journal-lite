import { fetchAsterTapiBalance } from './asterPublicBalance.ts';
import { parseAsterTapiOpenPositions } from './asterTapiPositions.ts';
import { fetchHyperliquidOpenPositions } from './hyperliquidWhaleFeed.ts';
import type { DigestTrade } from './journalDigestMessage.ts';
import {
  readCachedOpenTradesWithin24Hours,
  readFreshCachedOpenTrades,
} from './journalDigestLiveCache.ts';
import { collectJournalDigestWalletAddresses } from './journalDigestWalletSources.ts';
import { cleanHlAsset } from '../src/cleanHlAsset.ts';

function dedupeLiveOpens(rows: DigestTrade[]): DigestTrade[] {
  const map = new Map<string, DigestTrade>();
  for (const row of rows) {
    const venue = (row.venue ?? '').toLowerCase().includes('aster') ? 'aster' : 'hl';
    const asset = venue === 'hl' ? cleanHlAsset(row.asset) : row.asset.trim().toUpperCase();
    const dex = venue === 'hl' ? (row.dex ?? row.hlDex ?? 'main') : 'aster';
    const wallet = row.walletAddress?.trim().toLowerCase() ?? '*';
    map.set(`${venue}:${wallet}:${dex}:${asset}:${row.side}`, row);
  }
  return [...map.values()];
}

function hlLiveToDigest(address: string, row: {
  coin: string;
  side: 'long' | 'short';
  size: number;
  entry: number;
  upnl: number;
  dex: string;
  margin?: number;
  positionValue?: number;
}): DigestTrade {
  const asset = cleanHlAsset(row.coin);
  return {
    id: `live:hl:${address}:${row.dex}:${asset}:${row.side}`,
    asset,
    side: row.side,
    entryDate: '',
    entryPrice: row.entry,
    size: row.size,
    exchangeUnrealizedPnl: row.upnl,
    venue: 'Hyperliquid',
    dex: row.dex,
    margin: row.margin,
    positionValue: row.positionValue,
    walletAddress: address,
  };
}

function asterLiveToDigest(address: string, row: ReturnType<typeof parseAsterTapiOpenPositions>[number]): DigestTrade {
  return {
    id: `live:aster:${address}:${row.asset}:${row.side}`,
    asset: row.asset,
    side: row.side,
    entryDate: '',
    entryPrice: row.entryPrice,
    size: row.size,
    exchangeUnrealizedPnl: row.unrealizedPnl,
    margin: row.margin,
    positionValue: row.markPrice != null && row.markPrice > 0
      ? row.markPrice * row.size
      : undefined,
    venue: 'Aster',
    walletAddress: address,
  };
}

export type LiveExchangeOpenDigestResult = {
  trades: DigestTrade[];
  walletsResolved: boolean;
  incomplete: boolean;
  sources: Array<{ source: string; status: 'ok' | 'failed'; rows: number }>;
};

export async function fetchLiveExchangeOpenDigestTrades(
  trades: DigestTrade[],
): Promise<LiveExchangeOpenDigestResult> {
  const collected = await collectJournalDigestWalletAddresses(trades);
  const addresses = collected.addresses;

  if (addresses.length === 0) {
    // Still surface fresh UI/journal live-cache opens; do not report "0 opens" solely
    // because Electron LS / pending snapshot were empty on a scheduled tick.
    return {
      trades: readFreshCachedOpenTrades(),
      walletsResolved: false,
      incomplete: false,
      sources: [],
    };
  }

  const out: DigestTrade[] = [];
  const sources: Array<{ source: string; status: 'ok' | 'failed'; rows: number }> = [];
  const cached24h = readCachedOpenTradesWithin24Hours();

  for (let i = 0; i < addresses.length; i += 1) {
    const address = addresses[i]!;
    let hlOk = false;
    let hlRowsCount = 0;
    try {
      const hlRows = await fetchHyperliquidOpenPositions(address);
      hlOk = true;
      hlRowsCount = hlRows.length;
      for (const row of hlRows) out.push(hlLiveToDigest(address, row));
    } catch {
      const fallback = cached24h
        .filter((row) => row.walletAddress?.trim().toLowerCase() === address.trim().toLowerCase())
        .filter((row) => (row.venue ?? '').toLowerCase().includes('hyper'));
      for (const row of fallback) out.push({ ...row, staleCache: true });
    }
    sources.push({
      source: `w${i + 1}:hl`,
      status: hlOk ? 'ok' : 'failed',
      rows: hlRowsCount,
    });

    let asterOk = false;
    let asterRowsCount = 0;
    try {
      const snap = await fetchAsterTapiBalance(address);
      const asterRows = parseAsterTapiOpenPositions(snap);
      asterOk = true;
      asterRowsCount = asterRows.length;
      for (const row of asterRows) out.push(asterLiveToDigest(address, row));
    } catch {
      const fallback = cached24h
        .filter((row) => row.walletAddress?.trim().toLowerCase() === address.trim().toLowerCase())
        .filter((row) => (row.venue ?? '').toLowerCase().includes('aster'));
      for (const row of fallback) out.push({ ...row, staleCache: true });
    }
    sources.push({
      source: `w${i + 1}:aster`,
      status: asterOk ? 'ok' : 'failed',
      rows: asterRowsCount,
    });

    if (i + 1 < addresses.length) {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  const cached = readFreshCachedOpenTrades();
  return {
    trades: dedupeLiveOpens([...cached, ...out]),
    walletsResolved: collected.walletsResolved,
    incomplete: sources.some((source) => source.status === 'failed'),
    sources,
  };
}
