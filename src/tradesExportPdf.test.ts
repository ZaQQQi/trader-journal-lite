import { describe, expect, it } from 'vitest';
import type { Trade } from '@/types';
import { buildTradesPdfBytes, buildTradesPdfReportLines } from '@/tradesExportPdf';

function trade(partial: Partial<Trade> & Pick<Trade, 'id'>): Trade {
  return {
    market: 'crypto',
    instrumentType: 'perp',
    asset: 'ETH',
    venue: 'bybit',
    dex: '',
    side: 'long',
    entryDate: '2026-06-01',
    entryPrice: 100,
    size: 2,
    quoteUnit: 'usd',
    margin: 50,
    leverage: 4,
    exitDate: '2026-06-02',
    exitPrice: 110,
    realizedPnl: 20,
    tags: ['trend'],
    mistakes: ['late'],
    emotion: 'calm',
    ...partial,
  };
}

describe('trades PDF report', () => {
  it('includes summary totals and is a non-empty PDF', () => {
    const lines = buildTradesPdfReportLines([trade({ id: '1' })], {
      filters: { from: '2026-06-01', to: '2026-06-30' },
      generatedAt: new Date('2026-06-30T12:00:00Z'),
    });
    const text = lines.join('\n');
    expect(text).toMatch(/Total PnL/i);
    expect(text).toMatch(/Winrate/i);
    expect(text).toMatch(/Closed trades:\s*1/);
    expect(text).toMatch(/trend/);

    const pdf = buildTradesPdfBytes([trade({ id: '1' })]);
    expect(pdf.byteLength).toBeGreaterThan(100);
    const head = new TextDecoder().decode(pdf.slice(0, 8));
    expect(head.startsWith('%PDF-')).toBe(true);
  });

  it('omits attachments by default', () => {
    const text = buildTradesPdfReportLines([trade({ id: '1' })]).join('\n');
    expect(text).toMatch(/Attachments omitted/i);
  });
});
