import { describe, expect, it } from 'vitest';
import {
  LITE_MAX_NOTEPAD_ENTRIES,
  LITE_MAX_PRICE_ALERT_RULES,
  LITE_MAX_SPOT_PURCHASES,
  LITE_MAX_TRADES,
} from '@/lite/liteConfig';
import { generateLiteDemoTrades } from '@/lite/generateDemoTrades';

describe('lite limits config', () => {
  it('exports expected caps', () => {
    expect(LITE_MAX_TRADES).toBe(10);
    expect(LITE_MAX_SPOT_PURCHASES).toBe(10);
    expect(LITE_MAX_PRICE_ALERT_RULES).toBe(2);
    expect(LITE_MAX_NOTEPAD_ENTRIES).toBe(3);
  });

  it('demo trades fit under trade cap and omit 0x addresses', () => {
    const demo = generateLiteDemoTrades();
    expect(demo.length).toBeGreaterThanOrEqual(8);
    expect(demo.length).toBeLessThanOrEqual(LITE_MAX_TRADES);
    const blob = JSON.stringify(demo);
    expect(blob).not.toMatch(/0x[a-fA-F0-9]{40}/);
  });
});