import { describe, expect, it } from 'vitest';
import { collectClosedPoints } from '@/analytics/performance';
import {
  CHECKLIST_COMPLETE_KEY,
  CHECKLIST_INCOMPLETE_KEY,
  CHECKLIST_MISSING_KEY,
  sliceByAsset,
  sliceByChecklist,
  sliceByEmotion,
  sliceByMistakes,
  sliceByMonth,
  sliceBySetup,
  sliceBySide,
  sliceByTags,
  sliceByVenue,
} from '@/analytics/slices';
import { makeTrade } from '@/analytics/testFixtures';

describe('slices', () => {
  const trades = [
    makeTrade({
      id: '1',
      asset: 'BTC',
      side: 'long',
      venue: 'Binance',
      dex: '',
      entryPrice: 100,
      exitPrice: 110,
      exitDate: '2026-01-15',
      size: 1,
      fee: 0,
    }),
    makeTrade({
      id: '2',
      asset: 'ETH',
      side: 'short',
      venue: 'Hyperliquid',
      dex: 'Hyperliquid',
      entryPrice: 100,
      exitPrice: 90,
      exitDate: '2026-02-01',
      size: 1,
      fee: 0,
    }),
    makeTrade({
      id: '3',
      asset: 'BTC',
      side: 'long',
      venue: 'Binance',
      dex: '',
      entryPrice: 100,
      exitPrice: 95,
      exitDate: '2026-01-20',
      size: 1,
      fee: 0,
    }),
  ];

  const points = collectClosedPoints(trades);

  it('slices by venue', () => {
    const rows = sliceByVenue(points);
    const bin = rows.find((r) => r.key === 'Binance');
    expect(bin?.count).toBe(2);
    expect(bin?.pnl).toBeCloseTo(5); // +10 -5
  });

  it('slices by side', () => {
    const rows = sliceBySide(points);
    expect(rows.find((r) => r.key === 'long')?.count).toBe(2);
    expect(rows.find((r) => r.key === 'short')?.pnl).toBeCloseTo(10);
  });

  it('slices by asset', () => {
    const rows = sliceByAsset(points);
    expect(rows.find((r) => r.key === 'BTC')?.count).toBe(2);
  });

  it('slices by month', () => {
    const rows = sliceByMonth(points);
    expect(rows.some((r) => r.key.endsWith('01') || r.key.includes('-01'))).toBe(true);
    expect(rows.some((r) => r.key.includes('-02'))).toBe(true);
  });

  it('setup slice falls back to venue · type · asset', () => {
    const rows = sliceBySetup(points);
    expect(rows.some((r) => r.key.includes('Binance') && r.key.includes('BTC'))).toBe(true);
  });

  it('empty points → empty rows', () => {
    expect(sliceByVenue([])).toEqual([]);
  });

  it('slices by tags (multi) and mistakes', () => {
    const pts = collectClosedPoints([
      makeTrade({
        id: 't1',
        entryPrice: 100,
        exitPrice: 110,
        exitDate: '2026-01-15',
        size: 1,
        fee: 0,
        tags: ['breakout', 'BTC'],
        mistakes: ['FOMO'],
      }),
      makeTrade({
        id: 't2',
        entryPrice: 100,
        exitPrice: 90,
        exitDate: '2026-01-16',
        size: 1,
        fee: 0,
        tags: ['breakout'],
      }),
    ]);
    const tags = sliceByTags(pts);
    expect(tags.find((r) => r.key === 'breakout')?.count).toBe(2);
    expect(tags.find((r) => r.key === 'BTC')?.count).toBe(1);
    const mistakes = sliceByMistakes(pts);
    expect(mistakes.find((r) => r.key === 'FOMO')?.count).toBe(1);
    expect(mistakes.find((r) => r.key === '—')?.count).toBe(1);
  });

  it('slices by emotion and checklist completeness', () => {
    const pts = collectClosedPoints([
      makeTrade({
        id: 'e1',
        entryPrice: 100,
        exitPrice: 110,
        exitDate: '2026-01-15',
        size: 1,
        fee: 0,
        emotion: 'fear',
        checklist: [
          { id: 'a', done: true },
          { id: 'b', done: true },
        ],
      }),
      makeTrade({
        id: 'e2',
        entryPrice: 100,
        exitPrice: 90,
        exitDate: '2026-01-16',
        size: 1,
        fee: 0,
        emotion: 'fear',
        checklist: [{ id: 'a', done: false }],
      }),
      makeTrade({
        id: 'e3',
        entryPrice: 100,
        exitPrice: 105,
        exitDate: '2026-01-17',
        size: 1,
        fee: 0,
      }),
    ]);
    const emotions = sliceByEmotion(pts);
    expect(emotions.find((r) => r.key === 'fear')?.count).toBe(2);
    expect(emotions.find((r) => r.key === '—')?.count).toBe(1);
    const checklist = sliceByChecklist(pts);
    expect(checklist.find((r) => r.key === CHECKLIST_COMPLETE_KEY)?.count).toBe(1);
    expect(checklist.find((r) => r.key === CHECKLIST_INCOMPLETE_KEY)?.count).toBe(1);
    expect(checklist.find((r) => r.key === CHECKLIST_MISSING_KEY)?.count).toBe(1);
  });

  it('setup slice prefers first tag', () => {
    const pts = collectClosedPoints([
      makeTrade({
        id: 's1',
        venue: 'Binance',
        dex: '',
        entryPrice: 100,
        exitPrice: 110,
        exitDate: '2026-01-15',
        size: 1,
        fee: 0,
        tags: ['my-setup'],
      }),
    ]);
    expect(sliceBySetup(pts)[0]?.key).toBe('my-setup');
  });
});
