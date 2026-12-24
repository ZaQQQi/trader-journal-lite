import { memo } from 'react';
import { CHART_INTERVAL_OPTIONS, normalizeChartInterval } from '@/chartIntervals';

type Props = {
  value: string;
  onChange: (interval: string) => void;
  className?: string;
};

export default memo(function ChartIntervalPicker({ value, onChange, className }: Props) {
  const normalized = normalizeChartInterval(value);

  return (
    <select
      value={normalized}
      onChange={(e) => onChange(e.target.value)}
      title="Таймфрейм"
      className={
        className ??
        'fluent-focus shrink-0 rounded border border-ink-700 bg-ink-900 px-1.5 py-1 font-mono text-[11px] text-ink-200 outline-none focus:border-accent'
      }
    >
      {CHART_INTERVAL_OPTIONS.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
});
