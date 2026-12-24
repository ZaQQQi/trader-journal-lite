import { describe, expect, it } from 'vitest';
import { getAllMarketClockStates, MARKET_CLOCKS } from '@/marketClocks';

describe('getAllMarketClockStates', () => {
  it('always returns UTC, local, and every listed venue', () => {
    const states = getAllMarketClockStates(new Date('2026-09-15T15:00:00.000Z'));
    const ids = states.map((state) => state.id);

    expect(ids).toContain('utc');
    expect(ids).toContain('local');
    for (const market of MARKET_CLOCKS) {
      expect(ids).toContain(market.id);
    }
    expect(states.every((state) => state.timeLabel.length > 0)).toBe(true);
  });
});
