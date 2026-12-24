import { describe, expect, it } from 'vitest';
import {
  appContentPaneClassName,
  appMainScrollClassName,
  isAppShellFillHeightView,
} from '@/appShellContentLayout';

describe('appShellContentLayout', () => {
  it('treats analysis like other fill-height views', () => {
    expect(isAppShellFillHeightView('analysis')).toBe(true);
    expect(isAppShellFillHeightView('journal')).toBe(false);
  });

  it('uses flex column overflow-hidden on main scroll for analysis', () => {
    const cls = appMainScrollClassName('analysis');
    expect(cls).toContain('flex');
    expect(cls).toContain('flex-col');
    expect(cls).toContain('overflow-hidden');
    expect(cls).not.toContain('overflow-y-auto');
  });

  it('stretch content pane for analysis', () => {
    const cls = appContentPaneClassName('analysis');
    expect(cls).toContain('flex');
    expect(cls).toContain('flex-1');
    expect(cls).toContain('min-h-0');
    expect(cls).toContain('flex-col');
  });

  it('journal keeps scrollable main and capped width pane', () => {
    expect(appMainScrollClassName('journal')).toContain('overflow-y-auto');
    expect(appContentPaneClassName('journal')).toContain('max-w-[2400px]');
  });
});