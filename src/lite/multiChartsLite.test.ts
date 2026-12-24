import { describe, expect, it } from 'vitest';
import { isLiteFreeMultiChartCount } from '@/lite/liteConfig';

describe('multiCharts lite', () => {
  it('allows 1 and 2 only', () => {
    expect(isLiteFreeMultiChartCount(1)).toBe(true);
    expect(isLiteFreeMultiChartCount(2)).toBe(true);
    expect(isLiteFreeMultiChartCount(4)).toBe(false);
    expect(isLiteFreeMultiChartCount(10)).toBe(false);
  });
});