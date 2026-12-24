import { describe, expect, it } from 'vitest';
import { isLiteProView, LITE_PRO_VIEWS } from '@/lite/liteConfig';
import { proViewMeta } from '@/lite/proViewMeta';

describe('ProFeatureGate meta', () => {
  it('marks cashflow and wallet sections as Pro views', () => {
    expect(isLiteProView('cashflow')).toBe(true);
    expect(isLiteProView('journal')).toBe(false);
    expect(LITE_PRO_VIEWS).toContain('myWallet');
  });

  it('provides i18n keys for each Pro view', () => {
    expect(proViewMeta('paperBots').titleKey).toMatch(/^lite\.pro\./);
    expect(proViewMeta('unknown' as 'dashboard').titleKey).toBe('lite.pro.generic.title');
  });
});