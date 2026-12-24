import type { ReactNode } from 'react';

export type StatCardTone = 'success' | 'danger' | 'neutral' | 'warning';

const TONE: Record<StatCardTone, string> = {
  success: 'text-success',
  danger: 'text-danger',
  warning: 'text-warning',
  neutral: 'text-ink-100',
};

type Props = {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  hint?: ReactNode;
  extra?: ReactNode;
  progress?: number | null;
  tone?: StatCardTone;
  testId?: string;
};

export default function StatCard({
  label,
  value,
  sub,
  hint,
  extra,
  progress,
  tone = 'neutral',
  testId,
}: Props) {
  const bar =
    progress != null && Number.isFinite(progress) ? Math.max(0, Math.min(100, progress)) : null;
  return (
    <div
      data-testid={testId}
      className="flex min-w-0 flex-col rounded-xl border border-ink-800 bg-ink-900 p-3.5 sm:p-4"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs text-ink-500">{label}</p>
        {hint}
      </div>
      <p className={`mt-1.5 text-xl font-semibold tracking-tight sm:text-2xl ${TONE[tone]}`}>
        {value}
      </p>
      {sub ? <p className="mt-1 text-xs text-ink-500">{sub}</p> : null}
      {bar != null ? (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-800">
          <div
            className={`h-full rounded-full ${bar >= 80 ? 'bg-danger' : 'bg-warning'}`}
            style={{ width: `${bar}%` }}
          />
        </div>
      ) : null}
      {extra ? <div className="mt-2">{extra}</div> : null}
    </div>
  );
}
