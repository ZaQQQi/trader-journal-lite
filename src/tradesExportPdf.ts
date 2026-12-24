import {
  buildEquityCurve,
  collectClosedPoints,
  sliceByEmotion,
  sliceByMistakes,
  sliceByTags,
  summarizePerformance,
  type SliceRow,
} from '@/analytics';
import { getTradePnl, type Trade } from '@/types';
import { filterTradesForCsvExport, type TradesCsvExportFilters } from '@/tradesExportCsv';

export type TradesPdfExportOptions = {
  filters?: TradesCsvExportFilters;
  /** Include trade attachment screenshots (default false — never embedded here). */
  includeAttachments?: boolean;
  title?: string;
  generatedAt?: Date;
};

function pdfEscape(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function formatMoney(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(n).toFixed(2)}`;
}

function topLabels(rows: SliceRow[], limit = 5): string[] {
  return [...rows]
    .sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl) || b.count - a.count)
    .slice(0, limit)
    .map((r) => `${r.key}: ${formatMoney(r.pnl)} (n=${r.count})`);
}

/** Build plain-text report lines (also embedded in PDF). */
export function buildTradesPdfReportLines(
  trades: Trade[],
  options: TradesPdfExportOptions = {},
): string[] {
  const filters = options.filters ?? {};
  const filtered = filterTradesForCsvExport(trades, filters);
  const summary = summarizePerformance(filtered);
  const closed = collectClosedPoints(filtered);
  const equity = buildEquityCurve(closed);
  const tags = topLabels(sliceByTags(closed));
  const mistakes = topLabels(sliceByMistakes(closed));
  const emotions = topLabels(sliceByEmotion(closed));
  const from = filters.from || '…';
  const to = filters.to || '…';
  const generated = (options.generatedAt ?? new Date()).toISOString();

  const lines: string[] = [
    options.title ?? 'Trader Journal — report',
    `Period: ${from} … ${to}`,
    `Generated: ${generated}`,
    '',
    '=== Summary ===',
    `Closed trades: ${summary.closedCount}`,
    `Open trades: ${summary.openCount}`,
    `Total PnL: ${formatMoney(summary.totalPnl)}`,
    `Winrate: ${summary.winRate == null ? 'n/a' : `${summary.winRate.toFixed(1)}%`}`,
    `Avg R: ${summary.avgR == null ? 'n/a' : summary.avgR.toFixed(2)}`,
    `Profit factor: ${summary.profitFactor == null ? 'n/a' : summary.profitFactor.toFixed(2)}`,
    `Expectancy: ${summary.expectancy == null ? 'n/a' : formatMoney(summary.expectancy)}`,
    `Equity points: ${equity.length}`,
    `Equity end: ${equity.length ? formatMoney(equity[equity.length - 1]!.equity) : formatMoney(0)}`,
    '',
    '=== Top tags ===',
    ...(tags.length ? tags : ['(none)']),
    '',
    '=== Top mistakes ===',
    ...(mistakes.length ? mistakes : ['(none)']),
    '',
    '=== Top emotions ===',
    ...(emotions.length ? emotions : ['(none)']),
    '',
    '=== Trades ===',
  ];

  for (const trade of filtered.slice(0, 200)) {
    const { pnl } = getTradePnl(trade);
    lines.push(
      `${trade.entryDate} ${trade.side.toUpperCase()} ${trade.asset} entry=${trade.entryPrice} exit=${trade.exitPrice ?? '—'} pnl=${formatMoney(pnl)}`,
    );
  }
  if (filtered.length > 200) lines.push(`… and ${filtered.length - 200} more`);
  if (!options.includeAttachments) {
    lines.push('', '(Attachments omitted by default)');
  }
  return lines;
}

/**
 * Minimal PDF 1.4 with Helvetica text. Screenshots are never embedded
 * (includeAttachments reserved for future; default false).
 */
export function buildTradesPdfBytes(
  trades: Trade[],
  options: TradesPdfExportOptions = {},
): Uint8Array {
  const reportLines = buildTradesPdfReportLines(trades, options);
  const contentLines: string[] = ['BT', '/F1 10 Tf', '50 800 Td', '12 TL'];
  let first = true;
  for (const line of reportLines) {
    const safe = pdfEscape(line.slice(0, 110));
    if (first) {
      contentLines.push(`(${safe}) Tj`);
      first = false;
    } else {
      contentLines.push(`T* (${safe}) Tj`);
    }
  }
  contentLines.push('ET');
  const stream = contentLines.join('\n');
  const streamBytes = new TextEncoder().encode(stream);

  const objects: string[] = [];
  objects.push('1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n');
  objects.push('2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n');
  objects.push(
    '3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>endobj\n',
  );
  objects.push(
    `4 0 obj<< /Length ${streamBytes.length} >>stream\n${stream}\nendstream\nendobj\n`,
  );
  objects.push('5 0 obj<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>endobj\n');

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(new TextEncoder().encode(pdf).length);
    pdf += obj;
  }
  const xrefStart = new TextEncoder().encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}

export function downloadTradesPdf(
  trades: Trade[],
  options: TradesPdfExportOptions = {},
  filename = 'trades-report.pdf',
): void {
  const bytes = buildTradesPdfBytes(trades, options);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
