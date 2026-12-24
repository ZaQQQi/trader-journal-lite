import { describe, it, expect } from 'vitest';
import { parseTrades, prepareTradesBeforeSave } from './tradeDomain';
import { type Trade } from '@/types';

describe('tradeDomain', () => {
  describe('parseTrades', () => {
    it('should parse valid trades and apply migrations', () => {
      const raw = JSON.stringify([
        { id: '1', asset: 'BTC' },
        { id: '2', asset: 'ETH' },
      ]);
      const result = parseTrades(raw);
      expect(result).toHaveLength(2);
      expect(result[0].asset).toBe('BTC');
      expect(result[0].id).toBe('1');
    });

    it('should return empty array for invalid JSON', () => {
      expect(parseTrades('invalid')).toEqual([]);
    });

    it('should return empty array if input is not an array', () => {
      expect(parseTrades('{}')).toEqual([]);
    });
  });

  describe('prepareTradesBeforeSave', () => {
    it('should return trades as is (current implementation)', () => {
      const trades: Trade[] = [{ id: '1', asset: 'BTC' } as Trade];
      expect(prepareTradesBeforeSave(trades)).toEqual(trades);
    });
  });
});
