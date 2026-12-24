import { describe, expect, it } from 'vitest';
import { formatPrice } from '@/types';

describe('formatPrice', () => {
  it('formats mid-range and float-artifact values without excess decimals', () => {
    expect(formatPrice(609.72803)).toBe('$609,728');
    expect(formatPrice(2.0694860200000003)).toBe('$2,0695');
    expect(formatPrice(0.741921586)).toBe('$0,74192');
    expect(formatPrice(0.000456789)).toBe('$0,00046');
  });

  it('returns dash for nullish values', () => {
    expect(formatPrice(null)).toBe('—');
    expect(formatPrice(undefined)).toBe('—');
  });
});