import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import JournalOpenPositions from '@/JournalOpenPositions';
import type { Trade } from '@/types';

vi.mock('@/PreferencesContext', () => ({
  usePreferences: () => ({
    t: (key: string) => key,
    preferences: { locale: 'en' },
  }),
}));

describe('open positions break-even column', () => {
  it('renders the price after entry with a calculation tooltip and no duplicate BE label', () => {
    const trade: Trade = {
      id: 'one', market: 'crypto', instrumentType: 'perp', asset: 'BTC',
      venue: 'Hyperliquid', dex: 'main', side: 'long', entryDate: '2026-01-01',
      entryPrice: 100, size: 2, quoteUnit: 'usd', funding: 1, feesOpen: 0.1,
    };
    const html = renderToStaticMarkup(
      <JournalOpenPositions
        trades={[trade]} prices={new Map()} hlPositions={[]} asterPositions={[]} myWallets={[]}
        loading={false} lastUpdated={null} error={null} refresh={() => {}}
        hasHl={false} hasAster={false} hasSource={false}
      />,
    );
    expect(html).toMatch(/positions\.entry<\/th><th[^>]*>positions\.breakEven<\/th><th[^>]*>positions\.current/);
    expect(html).toContain('positions.breakEvenFundingKnown');
    expect(html).toContain('positions.breakEvenOpenActual');
    expect(html).toContain('positions.breakEvenCloseEstimated');
    expect(html).not.toContain('BE $');
  });
});
