import { normalizeHlAssetKey } from '@/tradeFeeFunding';
import { lookupMarkPrice } from '@/goldDashboard/goldDashboardModel';
import type { HlWalletPosition } from '@/hyperliquidApi';
import type { AsterWalletPosition } from '@/asterApi';

/** Build a price map from live DEX positions (HL mark / Aster mark). */
export function pricesFromLivePositions(
  hlPositions: HlWalletPosition[] | undefined,
  asterPositions: AsterWalletPosition[] | undefined,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const pos of hlPositions ?? []) {
    const asset = normalizeHlAssetKey(pos.asset || '');
    const mark = pos.markPrice;
    if (!asset || mark == null || !(mark > 0)) continue;
    out.set(asset, mark);
    out.set(`hyperliquid:${asset}`, mark);
  }
  for (const pos of asterPositions ?? []) {
    const asset = (pos.asset || '').trim().toUpperCase();
    const mark = pos.markPrice;
    if (!asset || mark == null || !(mark > 0)) continue;
    out.set(asset, mark);
    out.set(`aster:${asset}`, mark);
  }
  return out;
}

/** Merge journal feed prices with live position marks (live wins on conflict). */
export function mergeDashboardPrices(
  journalPrices: Map<string, number> | undefined,
  hlPositions: HlWalletPosition[] | undefined,
  asterPositions: AsterWalletPosition[] | undefined,
): Map<string, number> {
  const out = new Map<string, number>();
  if (journalPrices) {
    for (const [k, v] of journalPrices) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) out.set(k, v);
    }
  }
  const live = pricesFromLivePositions(hlPositions, asterPositions);
  for (const [k, v] of live) out.set(k, v);
  return out;
}

export function resolveDashMark(
  prices: Map<string, number>,
  asset: string,
  venue?: string,
): number | null {
  return lookupMarkPrice(prices, asset, venue || 'Hyperliquid');
}
