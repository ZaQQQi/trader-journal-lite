import { describe, expect, it } from 'vitest';
import { aggregateWeeklyReview } from '@/analytics/weeklyReview';
import { buildWeeklyReviewMarkdown } from '@/analytics/weeklyReviewMarkdown';

const labels = {
  title: 'Weekly',
  weekCurrent: 'Current',
  weekPrevious: 'Previous',
  trades: 'Trades',
  winRate: 'WR',
  totalPnl: 'PnL',
  profitFactor: 'PF',
  best: 'Best',
  worst: 'Worst',
  byCoin: 'Coins',
  byDay: 'Days',
  delta: 'Delta',
  dow: { Mon: 'Mon' },
};

describe('weeklyReviewMarkdown', () => {
  it('omits raw 0x addresses from markdown', () => {
    const addr = `0x${'f'.repeat(40)}`;
    const summary = aggregateWeeklyReview(
      [{
        id: 'x',
        asset: 'BTC',
        side: 'long',
        entryDate: '2026-03-01',
        exitDate: '2026-03-02T10:00:00+03:00',
        entryPrice: 1,
        exitPrice: 2,
        size: 1,
        venue: 'Hyperliquid',
        walletAddress: addr,
      } as never],
      'current',
      Date.parse('2026-03-03T12:00:00+03:00'),
    );
    const md = buildWeeklyReviewMarkdown(summary, 'en', labels);
    expect(md).not.toContain(addr);
    expect(md).toContain('BTC');
  });
});