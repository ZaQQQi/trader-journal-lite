import {
  loadJournalChartsLocal,
  type JournalChartSettings,
  type JournalChartSlot,
} from '@/journalChartsStorage';

export type { JournalChartSettings, JournalChartSlot };
export type ChartTvSlot = JournalChartSlot;

export {
  cryptoToTv,
  commodityToTv,
  equityToTv,
  etfToTv,
  indexToTv,
  normalizeChartAsset,
  toTradingViewSymbol,
  tradingViewChartUrl,
  tvSymbolLabel,
} from '@/chartTvSymbol';

export {
  flushJournalCharts,
  hasPersistedJournalCharts,
  loadJournalCharts,
  loadJournalChartsLocal,
  saveJournalCharts,
} from '@/journalChartsStorage';

export function getOpenTradingViewSymbol(): string {
  return loadJournalChartsLocal().left;
}
