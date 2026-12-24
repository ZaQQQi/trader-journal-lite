import { describe, expect, it } from 'vitest';
import type { Trade } from '@/types';
import { tradesToCsv } from '@/tradesExportCsv';

function trade(partial: Partial<Trade> & Pick<Trade, 'id' | 'asset'>): Trade {
  return {
    market: 'crypto',
    instrumentType: 'perp',
    venue: 'binance',
    dex: '',
    side: 'long',
    entryDate: '2026-06-01',
    entryPrice: 100,
    size: 1,
    quoteUnit: 'usd',
    ...partial,
  };
}

describe('tradesToCsv', () => {
  it('uses UTF-8 BOM and semicolon separator', () => {
    const csv = tradesToCsv([
      trade({
        id: '1',
        asset: 'BTC',
        exitDate: '2026-06-02',
        exitPrice: 110,
        realizedPnl: 10,
        tags: ['breakout'],
        note: 'hello;world',
      }),
    ]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('asset;market;instrumentType');
    expect(csv).toContain('BTC;crypto;perp;binance;long');
    expect(csv).toContain('"hello;world"');
  });

  it('filters by period and status', () => {
    const csv = tradesToCsv(
      [
        trade({ id: '1', asset: 'AAA', entryDate: '2026-05-01', exitDate: '2026-05-02', exitPrice: 1 }),
        trade({ id: '2', asset: 'BBB', entryDate: '2026-06-10' }),
      ],
      { from: '2026-06-01', to: '2026-06-30', status: 'open' },
    );
    expect(csv).toContain('BBB');
    expect(csv).not.toContain('AAA');
  });
});
