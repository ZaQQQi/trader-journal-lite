import { apiMutate } from '@/apiClient';
import type { HlWalletPosition } from '@/hyperliquidApi';
import type { AsterWalletPosition } from '@/asterApi';
import { listJournalLiveWalletAddresses } from '@/journalLiveWalletSources';
import { loadMyWalletsLocal } from '@/myWalletStorage';
import { cleanHlAsset } from '@/cleanHlAsset';

export type DigestLiveCachePayload = {
  walletAddresses: string[];
  openTrades: Array<{
    id: string;
    asset: string;
    side: 'long' | 'short';
    entryPrice: number;
    size: number;
    exchangeUnrealizedPnl: number;
    venue: string;
    dex?: string;
    margin?: number;
    positionValue?: number;
    walletAddress?: string;
  }>;
  /** My Wallet display names by address — server-only; never logged or put in TG JSON. */
  walletLabels?: Record<string, string>;
};

/** Own My Wallet names for Telegram trades export (no watch-only). */
export function buildOwnWalletLabelMap(): Record<string, string> {
  void loadMyWalletsLocal();
  return {};
}

function hlToCacheRow(pos: HlWalletPosition): DigestLiveCachePayload['openTrades'][number] {
  const asset = cleanHlAsset(pos.asset);
  const address = pos.walletAddress?.toLowerCase();
  return {
    id: `live:hl:${address ?? 'x'}:${pos.dex ?? 'main'}-${asset}:${pos.side}`,
    asset,
    side: pos.side,
    entryPrice: pos.entryPrice,
    size: pos.size,
    exchangeUnrealizedPnl: pos.unrealizedPnl,
    venue: 'Hyperliquid',
    dex: pos.dex,
    margin: pos.marginUsed,
    positionValue: pos.positionValue,
    walletAddress: address,
  };
}

function asterToCacheRow(pos: AsterWalletPosition): DigestLiveCachePayload['openTrades'][number] {
  const address = pos.walletAddress?.toLowerCase();
  return {
    id: `live:aster:${address ?? 'x'}:${pos.asset}:${pos.side}`,
    asset: pos.asset,
    side: pos.side,
    entryPrice: pos.entryPrice,
    size: pos.size,
    exchangeUnrealizedPnl: pos.unrealizedPnl,
    venue: 'Aster',
    margin: pos.marginUsed,
    positionValue: pos.notionalValue,
    walletAddress: address,
  };
}

export function buildDigestLiveCachePayload(
  hlPositions: HlWalletPosition[],
  asterPositions: AsterWalletPosition[],
): DigestLiveCachePayload {
  return {
    walletAddresses: listJournalLiveWalletAddresses(),
    openTrades: [...hlPositions.map(hlToCacheRow), ...asterPositions.map(asterToCacheRow)],
    walletLabels: buildOwnWalletLabelMap(),
  };
}

export async function postJournalDigestLiveCache(payload: DigestLiveCachePayload): Promise<void> {
  try {
    await apiMutate('/api/journal-digest/live-cache', JSON.stringify(payload), 'POST');
  } catch {
    /* offline / no local API */
  }
}

export async function syncJournalDigestLiveCacheFromLocalStorage(): Promise<void> {
  await postJournalDigestLiveCache({
    walletAddresses: listJournalLiveWalletAddresses(),
    openTrades: [],
    walletLabels: buildOwnWalletLabelMap(),
  });
}
