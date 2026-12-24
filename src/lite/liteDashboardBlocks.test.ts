import { describe, expect, it } from 'vitest';
import { GOLD_DASH_BLOCK_IDS } from '@/goldDashboard/goldDashboardLayout';
import {
  LITE_FREE_DASHBOARD_BLOCKS,
  isLiteFreeDashboardBlock,
} from '@/lite/liteConfig';

describe('liteDashboardBlocks', () => {
  it('marks configured blocks as free', () => {
    for (const id of LITE_FREE_DASHBOARD_BLOCKS) {
      expect(isLiteFreeDashboardBlock(id)).toBe(true);
    }
  });

  it('keeps most mosaic blocks behind Pro preview', () => {
    const locked = GOLD_DASH_BLOCK_IDS.filter((id) => !isLiteFreeDashboardBlock(id));
    expect(locked.length).toBeGreaterThan(LITE_FREE_DASHBOARD_BLOCKS.length);
    expect(locked).toContain('accountBalance');
    expect(locked).toContain('openPositions');
  });
});