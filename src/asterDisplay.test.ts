import { describe, expect, it } from 'vitest';
import { formatAsterAssetSubtitle, inferAsterMarket } from '@/asterDisplay';

describe('asterDisplay', () => {
  it('maps WIN100 to stocks and human label', () => {
    expect(inferAsterMarket('WIN100', 'WIN100USDT')).toBe('stocks');
    expect(formatAsterAssetSubtitle('WIN100')).toContain('Nasdaq');
  });
});
