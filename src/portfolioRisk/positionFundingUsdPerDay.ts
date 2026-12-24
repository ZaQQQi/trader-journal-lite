import type { AsterWalletPosition } from '@/asterApi';
import type { HlWalletPosition } from '@/hyperliquidApi';
import {
  fundingUsdPerDayForPosition,
  lookupPerpFundingRate,
  type PerpFundingRatesMap,
} from './portfolioFundingUsdPerDay';
export function fundingUsdPerDayForHlPosition(
  position: HlWalletPosition,
  rates: PerpFundingRatesMap,
): number | null {
  const notional =
    position.positionValue > 0
      ? Math.abs(position.positionValue)
      : position.markPrice != null && position.size > 0
        ? position.markPrice * position.size
        : 0;
  const funding = lookupPerpFundingRate(rates, 'hyperliquid', position.asset, position.dex);
  return fundingUsdPerDayForPosition({ side: position.side, notionalUsd: notional, funding });
}

export function fundingUsdPerDayForAsterPosition(
  position: AsterWalletPosition,
  rates: PerpFundingRatesMap,
): number | null {
  const notional =
    position.notionalValue != null && position.notionalValue > 0
      ? Math.abs(position.notionalValue)
      : position.markPrice != null && position.size > 0
        ? position.markPrice * position.size
        : 0;
  const funding = lookupPerpFundingRate(rates, 'aster', position.asset);
  return fundingUsdPerDayForPosition({ side: position.side, notionalUsd: notional, funding });
}

export function fundingUsdPerDayForPositionRow(
  row: {
    venue: string;
    asset: string;
    side: 'long' | 'short';
    size: number;
    positionValue?: number;
    currentPrice?: number;
  },
  rates: PerpFundingRatesMap,
): number | null {
  const notional =
    row.positionValue != null && row.positionValue > 0
      ? Math.abs(row.positionValue)
      : row.currentPrice != null && row.size > 0
        ? row.currentPrice * row.size
        : 0;
  const venue = row.venue.toLowerCase();
  const funding = venue.includes('aster')
    ? lookupPerpFundingRate(rates, 'aster', row.asset)
  : lookupPerpFundingRate(rates, 'hyperliquid', row.asset);
  return fundingUsdPerDayForPosition({ side: row.side, notionalUsd: notional, funding });
}