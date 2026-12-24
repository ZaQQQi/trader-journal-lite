import { normalizeChartAsset } from '@/chartTvSymbol';
import { loadMarketsWatchlist } from '@/marketsWatchlist';
import { isTradeOpen, type Trade } from '@/types';

export function earningsSymbolsFromJournal(trades: Trade[]): string[] {
  const symbols = new Set<string>();
  for (const entry of loadMarketsWatchlist()) {
    if (entry.kind === 'stock' || entry.kind === 'etf') symbols.add(entry.symbol);
  }
  for (const trade of trades) {
    if (!isTradeOpen(trade) || trade.market !== 'stocks') continue;
    const asset = normalizeChartAsset(trade.asset);
    if (asset) symbols.add(asset);
  }
  return [...symbols];
}
