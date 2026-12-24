import { describe, expect, it } from 'vitest';
import { collectClosedPoints } from '@/analytics/performance';
import { buildWalletEquityLines } from '@/analytics/walletEquity';
import { makeTrade } from '@/analytics/testFixtures';

const A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

describe('buildWalletEquityLines', () => {
  it('builds separate cumulative curves per wallet', () => {
    const trades = [
      makeTrade({
        id: '1',
        walletAddress: A,
        exitDate: '2026-01-01',
        entryPrice: 100,
        exitPrice: 110,
        size: 1,
        fee: 0,
      }),
      makeTrade({
        id: '2',
        walletAddress: B,
        exitDate: '2026-01-02',
        entryPrice: 100,
        exitPrice: 90,
        size: 1,
        fee: 0,
      }),
      makeTrade({
        id: '2b',
        walletAddress: B,
        exitDate: '2026-01-04',
        entryPrice: 100,
        exitPrice: 95,
        size: 1,
        fee: 0,
      }),
      makeTrade({
        id: '3',
        walletAddress: A,
        exitDate: '2026-01-03',
        entryPrice: 100,
        exitPrice: 105,
        size: 1,
        fee: 0,
      }),
    ];
    const points = collectClosedPoints(trades);
    const lines = buildWalletEquityLines(points, { myWallets: [] }, 'None');
    expect(lines).toHaveLength(2);
    const lineA = lines.find((l) => l.walletKey === A);
    expect(lineA?.curve.at(-1)?.equity).toBe(15);
  });
});