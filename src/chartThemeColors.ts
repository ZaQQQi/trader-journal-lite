/** Chart colors from live CSS theme tokens (no hardcoded theme branches in callers). */

export type ChartAccentColors = {
  line: string;
  top: string;
  bottom: string;
  grid: string;
  text: string;
  bar: string;
  danger: string;
  success: string;
};

function hexToRgba(hex: string, alpha: number): string {
  const raw = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{3}$|^[0-9a-fA-F]{6}$/.test(raw)) {
    return `rgba(56, 189, 248, ${alpha})`;
  }
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((c) => c + c)
          .join('')
      : raw;
  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const FALLBACK: ChartAccentColors = {
  line: '#38bdf8',
  top: 'rgba(56, 189, 248, 0.35)',
  bottom: 'rgba(56, 189, 248, 0.02)',
  grid: 'rgba(248, 250, 252, 0.06)',
  text: '#9ca3af',
  bar: '#38bdf8',
  danger: '#f43f5e',
  success: '#2dd4bf',
};

export function readChartAccentColors(): ChartAccentColors {
  if (typeof document === 'undefined') return { ...FALLBACK };
  const styles = getComputedStyle(document.documentElement);
  const accent = styles.getPropertyValue('--color-accent').trim() || FALLBACK.line;
  const text = styles.getPropertyValue('--color-ink-400').trim() || FALLBACK.text;
  const ink100 = styles.getPropertyValue('--color-ink-100').trim() || '#f8fafc';
  const danger = styles.getPropertyValue('--color-danger').trim() || FALLBACK.danger;
  const success = styles.getPropertyValue('--color-success').trim() || FALLBACK.success;
  return {
    line: accent,
    top: hexToRgba(accent, 0.35),
    bottom: hexToRgba(accent, 0.02),
    grid: hexToRgba(ink100, 0.06),
    text,
    bar: accent,
    danger,
    success,
  };
}
