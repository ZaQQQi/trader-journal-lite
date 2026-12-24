import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  type GoldDashPeriodId,
} from '@/goldDashboard/goldDashboardLayout';

export const PERIOD_PILL_LABEL: Record<GoldDashPeriodId, string> = {
  '24h': '1D',
  '7d': '7D',
  '30d': '30D',
  '1y': '1Y',
  all: 'All',
};

const PERIOD_OPTIONS: GoldDashPeriodId[] = ['24h', '7d', '30d', '1y', 'all'];

/** Compact period dropdown — one pill instead of five. */
export function PeriodSelect({
  value,
  onChange,
}: {
  value: GoldDashPeriodId;
  onChange: (id: GoldDashPeriodId) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
        className="gold-dash-pill fluent-focus inline-flex items-center gap-1 rounded-full border border-accent/40 px-2 py-0.5 text-[11px] font-medium text-ink-200 hover:border-accent hover:text-accent"
      >
        {PERIOD_PILL_LABEL[value]}
        <span className="text-[9px] text-ink-500" aria-hidden>
          ▾
        </span>
      </button>
      {open ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute right-0 top-full z-30 mt-1 min-w-[4.5rem] overflow-hidden rounded-lg border border-white/10 bg-ink-900 py-1 shadow-lg"
        >
          {PERIOD_OPTIONS.map((pid) => (
            <li key={pid} role="option" aria-selected={pid === value}>
              <button
                type="button"
                className={`block w-full px-3 py-1 text-left text-[11px] ${
                  pid === value ? 'bg-white/10 text-accent' : 'text-ink-200 hover:bg-white/5'
                }`}
                onClick={() => {
                  onChange(pid);
                  setOpen(false);
                }}
              >
                {PERIOD_PILL_LABEL[pid]}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Single-row segmented control (modes stay in one line). */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ id: T; label: ReactNode }>;
  onChange: (id: T) => void;
}) {
  return (
    <div className="gold-dash-segment inline-flex shrink-0 items-stretch overflow-hidden rounded-full border border-white/10">
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={`fluent-focus whitespace-nowrap px-2 py-0.5 text-[10px] font-medium transition ${
            value === opt.id
              ? 'bg-accent/20 text-accent'
              : 'text-ink-400 hover:bg-white/5 hover:text-ink-200'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

/** Tiny LIVE pulse toggle. */
export function LiveDotButton({
  active,
  available,
  onClick,
  title,
}: {
  active: boolean;
  available: boolean;
  onClick: () => void;
  title: string;
}) {
  const on = active && available;
  return (
    <button
      type="button"
      title={title}
      aria-pressed={on}
      onClick={onClick}
      className={`fluent-focus inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
        on
          ? 'border-success/50'
          : available
            ? 'border-ink-600'
            : 'border-ink-700 opacity-60'
      }`}
    >
      <span
        className={`block h-1.5 w-1.5 rounded-full ${
          on ? 'animate-pulse bg-success' : available ? 'bg-ink-500' : 'bg-ink-700'
        }`}
      />
    </button>
  );
}
