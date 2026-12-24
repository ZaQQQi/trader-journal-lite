import { describe, expect, it } from 'vitest';
import {
  buildJournalDigestTelegramMessage,
  mergeDigestTradesWithLiveOpens,
  type DigestTrade,
} from './journalDigestMessage.ts';

describe('mergeDigestTradesWithLiveOpens', () => {
  it('adds live HL opens when journal has none', () => {
    const file: DigestTrade[] = [];
    const live: DigestTrade[] = [
      {
        id: 'live:hl:0xabc:BTC:long',
        asset: 'BTC',
        side: 'long',
        entryDate: '',
        entryPrice: 90_000,
        size: 1,
        exchangeUnrealizedPnl: 500,
        venue: 'Hyperliquid',
      },
    ];
    const merged = mergeDigestTradesWithLiveOpens(file, live);
    expect(merged.filter((t) => t.exitPrice == null)).toHaveLength(1);
    expect(merged[0]?.exchangeUnrealizedPnl).toBe(500);
  });

  it('overlays exchange uPnL on matching journal Hyper trade', () => {
    const file: DigestTrade[] = [
      {
        id: 't1',
        asset: 'ETH',
        side: 'short',
        entryDate: '2026-01-01',
        entryPrice: 3000,
        size: 2,
        venue: 'Hyper',
      },
    ];
    const live: DigestTrade[] = [
      {
        id: 'live:hl:0x1:ETH:short',
        asset: 'ETH',
        side: 'short',
        entryDate: '',
        entryPrice: 3000,
        size: 2,
        exchangeUnrealizedPnl: -120,
        venue: 'Hyperliquid',
      },
    ];
    const merged = mergeDigestTradesWithLiveOpens(file, live);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.id).toBe('t1');
    expect(merged[0]?.exchangeUnrealizedPnl).toBe(-120);
  });

  it('keeps journal open trades when live list is empty', () => {
    const file: DigestTrade[] = [
      {
        id: 'j1',
        asset: 'SOL',
        side: 'long',
        entryDate: '2026-01-01',
        entryPrice: 100,
        size: 2,
        venue: 'Hyper',
      },
    ];
    const merged = mergeDigestTradesWithLiveOpens(file, []);
    expect(merged.filter((t) => t.exitPrice == null)).toHaveLength(1);
    expect(merged[0]?.id).toBe('j1');
  });
});

describe('buildJournalDigestTelegramMessage walletsUnknown', () => {
  const opts = {
    includeOpenPositions: true,
    includeSummary: true,
    includeClosedPeriod: false,
    closedPeriodDays: 7,
    messageLocale: 'ru' as const,
  };

  it('shows «Нет открытых позиций» when wallets resolved and opens empty', () => {
    const text = buildJournalDigestTelegramMessage(opts, [], new Date('2026-11-01T20:00:00Z'));
    expect(text).toContain('Нет открытых позиций');
    expect(text).not.toContain('Не удалось определить кошельки');
  });

  it('shows «Не удалось определить кошельки» when wallets unknown and opens empty', () => {
    const text = buildJournalDigestTelegramMessage(opts, [], new Date('2026-11-01T20:00:00Z'), {
      walletsUnknown: true,
    });
    expect(text).toContain('Не удалось определить кошельки');
    expect(text).not.toContain('Нет открытых позиций');
  });
});

