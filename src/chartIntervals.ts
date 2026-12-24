export const DEFAULT_CHART_INTERVAL = '60';

export type ChartIntervalOption = { value: string; label: string };

export const CHART_INTERVAL_OPTIONS: ChartIntervalOption[] = [
  { value: '1', label: '1м' },
  { value: '3', label: '3м' },
  { value: '5', label: '5м' },
  { value: '15', label: '15м' },
  { value: '30', label: '30м' },
  { value: '60', label: '1ч' },
  { value: '120', label: '2ч' },
  { value: '240', label: '4ч' },
  { value: '480', label: '8ч' },
  { value: '720', label: '12ч' },
  { value: 'D', label: '1Д' },
  { value: 'W', label: '1Н' },
  { value: 'M', label: '1М' },
];

const VALID = new Set(CHART_INTERVAL_OPTIONS.map((o) => o.value));

export function normalizeChartInterval(value: unknown, fallback = DEFAULT_CHART_INTERVAL): string {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  const v = value.trim();
  return VALID.has(v) ? v : fallback;
}

export function chartIntervalLabel(value: string): string {
  return CHART_INTERVAL_OPTIONS.find((o) => o.value === value)?.label ?? value;
}

export function normalizeIntervalList(
  raw: unknown,
  count: number,
  fallback = DEFAULT_CHART_INTERVAL,
): string[] {
  if (typeof raw === 'string' && raw.trim()) {
    const shared = normalizeChartInterval(raw, fallback);
    return Array.from({ length: count }, () => shared);
  }
  const list = Array.isArray(raw) ? raw : [];
  return Array.from({ length: count }, (_, i) =>
    normalizeChartInterval(list[i] ?? fallback, fallback),
  );
}
