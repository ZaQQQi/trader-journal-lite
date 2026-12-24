import { fixLegacyTvSymbol, normalizeChartAsset, toTradingViewSymbol } from '@/chartTvSymbol';
import type { AsterWalletPosition } from '@/asterApi';
import type { HlWalletPosition } from '@/hyperliquidApi';
import type { TradeSide } from '@/types';

function stripQuoteSuffix(ticker: string): string {
  return ticker
    .replace(/\.P$/i, '')
    .replace(/PERP$/i, '')
    .replace(/USDT$/i, '')
    .replace(/USDC$/i, '')
    .replace(/USD$/i, '');
}

export function chartTickerCore(tvSymbol: string): string {
  const raw = fixLegacyTvSymbol(tvSymbol.trim());
  const ticker = (raw.includes(':') ? raw.slice(raw.lastIndexOf(':') + 1) : raw).toUpperCase();
  return stripQuoteSuffix(ticker);
}

export function chartSymbolMatchesAsset(tvSymbol: string, asset: string): boolean {
  const base = normalizeChartAsset(asset);
  if (!base) return false;
  const assetCore = stripQuoteSuffix(base);
  const chartCore = chartTickerCore(tvSymbol);
  if (!chartCore) return false;
  if (chartCore === assetCore || chartCore === base) return true;
  const mapped = fixLegacyTvSymbol(toTradingViewSymbol(asset));
  const mappedCore = chartTickerCore(mapped);
  return mappedCore === chartCore;
}

export type ChartPositionSnapshot = {
  id: string;
  asset: string;
  side: TradeSide;
  size: number;
  entryPrice: number;
  pnl: number;
  pnlPct: number;
  live: boolean;
  leverage?: number;
  liquidationPrice?: number;
};

function roePct(pnl: number, marginUsed?: number): number {
  if (marginUsed != null && marginUsed > 0) return (pnl / marginUsed) * 100;
  return 0;
}

function fromLive(
  id: string,
  asset: string,
  side: TradeSide,
  size: number,
  entryPrice: number,
  unrealizedPnl: number,
  marginUsed?: number,
  leverage?: number,
  liquidationPrice?: number,
): ChartPositionSnapshot {
  return {
    id,
    asset,
    side,
    size,
    entryPrice,
    pnl: unrealizedPnl,
    pnlPct: roePct(unrealizedPnl, marginUsed),
    live: true,
    leverage,
    liquidationPrice,
  };
}

/** Только живые позиции с биржи. Журнальные сделки на график не попадают. */
export function snapshotsForChart(
  tvSymbol: string,
  hlPositions: HlWalletPosition[],
  asterPositions: AsterWalletPosition[],
): ChartPositionSnapshot[] {
  const rows: ChartPositionSnapshot[] = [];
  const seen = new Set<string>();

  for (const pos of hlPositions) {
    if (pos.size <= 0) continue;
    if (!chartSymbolMatchesAsset(tvSymbol, pos.asset)) continue;
    const key = `${pos.walletAddress ?? ''}|${pos.dex}|${pos.asset.toUpperCase()}|${pos.side}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(
      fromLive(
        `hl:${key}`,
        pos.asset,
        pos.side,
        pos.size,
        pos.entryPrice,
        pos.unrealizedPnl,
        pos.marginUsed,
        pos.leverage,
        pos.liquidationPrice,
      ),
    );
  }

  for (const pos of asterPositions) {
    if (pos.size <= 0) continue;
    if (!chartSymbolMatchesAsset(tvSymbol, pos.asset)) continue;
    const key = `aster|${pos.symbol}|${pos.asset.toUpperCase()}|${pos.side}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(
      fromLive(
        key,
        pos.asset,
        pos.side,
        pos.size,
        pos.entryPrice,
        pos.unrealizedPnl,
        pos.marginUsed,
        pos.leverage,
        pos.liquidationPrice,
      ),
    );
  }

  return rows;
}
