import {
  riskBarFillPct,
  riskLevelFromLiqPct,
} from '@/layouts/compute/journalLayoutModel';
import type { RiskLevel } from '@/layouts/types';

type Props = {
  remainingPct: number | null;
  criticalBelow?: number;
  label?: string;
  className?: string;
};

function barColor(level: RiskLevel): string {
  if (level === 'critical' || level === 'high') return 'bg-danger';
  if (level === 'medium') return 'bg-warning';
  if (level === 'low') return 'bg-success';
  return 'bg-ink-600';
}

export default function RiskBar({ remainingPct, criticalBelow = 10, label, className }: Props) {
  const level = riskLevelFromLiqPct(remainingPct);
  const fill = riskBarFillPct(remainingPct);
  const critical = remainingPct != null && remainingPct < criticalBelow;
  const text =
    remainingPct == null || !Number.isFinite(remainingPct)
      ? '—'
      : `${remainingPct.toFixed(2)}%`;

  return (
    <div className={className} data-testid="risk-bar" data-critical={critical ? '1' : '0'}>
      <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-ink-500">
        {label ? <span>{label}</span> : <span />}
        <span className={critical ? 'font-medium text-danger' : 'text-ink-400'}>{text}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-ink-800">
        <div
          className={`h-full rounded-full transition-[width] ${barColor(level)}`}
          style={{ width: `${fill}%` }}
        />
      </div>
    </div>
  );
}
