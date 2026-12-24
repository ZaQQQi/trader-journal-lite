import { AlertTriangle } from 'lucide-react';
import type { RiskLevel } from '@/layouts/types';
import { formatLiqDistancePct } from '@/layouts/compute/journalLayoutModel';

type Props = {
  level: RiskLevel;
  pct: number | null;
  estimated?: boolean;
  highLabel: string;
  mediumLabel: string;
  lowLabel: string;
};

export default function RiskBadge({
  level,
  pct,
  estimated,
  highLabel,
  mediumLabel,
  lowLabel,
}: Props) {
  if (pct == null) {
    return (
      <span className="text-ink-500" data-testid="risk-badge">
        —
      </span>
    );
  }
  const high = level === 'critical' || level === 'high';
  const med = level === 'medium';
  const low = level === 'low';
  const label = high ? highLabel : med ? mediumLabel : low ? lowLabel : null;
  const color = high ? 'text-danger' : med ? 'text-warning' : low ? 'text-success' : 'text-ink-400';
  return (
    <div className="flex items-center justify-end gap-1.5" data-testid="risk-badge">
      {high ? (
        <AlertTriangle size={14} className="fill-danger text-danger" aria-hidden />
      ) : med ? (
        <AlertTriangle size={14} className="fill-none text-warning" aria-hidden />
      ) : low ? (
        <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden />
      ) : null}
      <div className="text-right">
        <div className={`text-sm font-normal tabular-nums ${color}`}>
          {formatLiqDistancePct(pct, estimated)}
        </div>
        {label ? <div className={`text-[9px] font-normal leading-tight ${color}`}>{label}</div> : null}
      </div>
    </div>
  );
}
