import type { Trade } from '@/types';
import { getTradePnl, isTradeClosed } from '@/types';

const BOM = '\uFEFF';
const SEP = ';';

export type TradesCsvExportFilters = {
  /** Inclusive YYYY-MM-DD on entryDate (or exitDate for closed-only views). */
  from?: string | null;
  to?: string | null;
  status?: 'all' | 'open' | 'closed';
  market?: string | null;
  asset?: string | null;
  venue?: string | null;
  /** Use exitDate for closed range when status is closed; else entryDate. */
  dateField?: 'entry' | 'exit' | 'auto';
};

const HEADERS = [
  'asset',
  'market',
  'instrumentType',
  'venue',
  'side',
  'entryDate',
  'entryPrice',
  'size',
  'margin',
  'leverage',
  'exitDate',
  'exitPrice',
  'fee',
  'pnl',
  'tags',
  'mistakes',
  'emotion',
  'note',
] as const;

function csvEscape(value: string): string {
  if (/[;"\n\r]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
  return value;
}

function cell(value: string | number | null | undefined): string {
  if (value == null) return '';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    return String(value);
  }
  return csvEscape(String(value));
}

function tradeDateForFilter(trade: Trade, filters: TradesCsvExportFilters): string {
  const mode = filters.dateField ?? 'auto';
  if (mode === 'exit' || (mode === 'auto' && filters.status === 'closed')) {
    return (trade.exitDate || trade.entryDate || '').slice(0, 10);
  }
  return (trade.entryDate || '').slice(0, 10);
}

export function filterTradesForCsvExport(
  trades: Trade[],
  filters: TradesCsvExportFilters = {},
): Trade[] {
  const from = filters.from?.slice(0, 10) || null;
  const to = filters.to?.slice(0, 10) || null;
  return trades.filter((trade) => {
    if (filters.status === 'open' && isTradeClosed(trade)) return false;
    if (filters.status === 'closed' && !isTradeClosed(trade)) return false;
    if (filters.market && trade.market !== filters.market) return false;
    if (filters.asset && trade.asset.toUpperCase() !== filters.asset.toUpperCase()) return false;
    if (filters.venue && (trade.venue || '') !== filters.venue) return false;
    const d = tradeDateForFilter(trade, filters);
    if (from && d && d < from) return false;
    if (to && d && d > to) return false;
    return true;
  });
}

export function tradesToCsv(
  trades: Trade[],
  filters: TradesCsvExportFilters = {},
): string {
  const rows = filterTradesForCsvExport(trades, filters);
  const lines = [HEADERS.join(SEP)];
  for (const trade of rows) {
    const { pnl } = getTradePnl(trade);
    lines.push(
      [
        cell(trade.asset),
        cell(trade.market),
        cell(trade.instrumentType),
        cell(trade.venue),
        cell(trade.side),
        cell(trade.entryDate),
        cell(trade.entryPrice),
        cell(trade.size),
        cell(trade.margin),
        cell(trade.leverage),
        cell(trade.exitDate),
        cell(trade.exitPrice),
        cell(trade.fee),
        cell(isTradeClosed(trade) ? Number(pnl.toFixed(4)) : ''),
        cell((trade.tags ?? []).join('|')),
        cell((trade.mistakes ?? []).join('|')),
        cell(trade.emotion),
        cell(trade.note),
      ].join(SEP),
    );
  }
  return BOM + lines.join('\r\n') + '\r\n';
}

export function downloadTradesCsv(
  trades: Trade[],
  filters: TradesCsvExportFilters = {},
  filename = 'trades-export.csv',
): void {
  const csv = tradesToCsv(trades, filters);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
