import { afterEach, describe, expect, it } from 'vitest';
import { readChartAccentColors } from '@/chartThemeColors';

describe('readChartAccentColors', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.style.removeProperty('--color-accent');
    document.documentElement.style.removeProperty('--color-ink-400');
    document.documentElement.style.removeProperty('--color-ink-100');
    document.documentElement.style.removeProperty('--color-danger');
    document.documentElement.style.removeProperty('--color-success');
  });

  it('uses CSS accent tokens when present', () => {
    document.documentElement.style.setProperty('--color-accent', '#e8b644');
    document.documentElement.style.setProperty('--color-ink-400', '#acacac');
    document.documentElement.style.setProperty('--color-ink-100', '#ffffff');
    document.documentElement.style.setProperty('--color-danger', '#f07178');
    document.documentElement.style.setProperty('--color-success', '#22c55e');
    document.documentElement.dataset.theme = 'gold-dark';
    const colors = readChartAccentColors();
    expect(colors.line).toBe('#e8b644');
    expect(colors.text).toBe('#acacac');
    expect(colors.grid).toBe('rgba(255, 255, 255, 0.06)');
    expect(colors.top).toContain('232, 182, 68');
    expect(colors.danger).toBe('#f07178');
    expect(colors.success).toBe('#22c55e');
  });

  it('derives grid/danger from theme tokens for any palette', () => {
    document.documentElement.style.setProperty('--color-accent', '#22d3ee');
    document.documentElement.style.setProperty('--color-ink-100', '#f8fafc');
    document.documentElement.style.setProperty('--color-danger', '#f43f5e');
    document.documentElement.dataset.theme = 'slate';
    const colors = readChartAccentColors();
    expect(colors.line).toBe('#22d3ee');
    expect(colors.grid).toBe('rgba(248, 250, 252, 0.06)');
    expect(colors.danger).toBe('#f43f5e');
  });
});
