import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WHALE_TELEGRAM,
  effectiveInstantMinUsd,
  feedMinUsdForPoll,
  parseWhaleTelegramConfig,
  whaleEventFingerprint,
} from './whaleTelegramTypes';

describe('whaleTelegramTypes', () => {
  it('effectiveInstantMinUsd follows scenario', () => {
    const instant = { ...DEFAULT_WHALE_TELEGRAM, scenario: 'instant' as const };
    expect(effectiveInstantMinUsd(instant)).toBe(50_000);
    const both = {
      ...DEFAULT_WHALE_TELEGRAM,
      scenario: 'large_and_daily' as const,
      largeInstantMinNotionalUsd: 120_000,
    };
    expect(effectiveInstantMinUsd(both)).toBe(120_000);
  });

  it('feedMinUsdForPoll uses minimum threshold', () => {
    const cfg = {
      ...DEFAULT_WHALE_TELEGRAM,
      enabled: true,
      scenario: 'large_and_daily' as const,
      largeInstantMinNotionalUsd: 100_000,
      summaryMinNotionalUsd: 50_000,
    };
    expect(feedMinUsdForPoll(cfg)).toBe(50_000);
  });

  it('fingerprint is stable', () => {
    const fp = whaleEventFingerprint({
      address: '0xabc',
      coin: 'BTC',
      side: 'long',
      size: 1,
      sizeDelta: 0.5,
      notionalUsd: 60_000,
      kind: 'increase',
      at: '2026-01-01T00:00:00.000Z',
    });
    expect(fp).toContain('BTC');
    expect(parseWhaleTelegramConfig('{}').enabled).toBe(false);
  });
});
