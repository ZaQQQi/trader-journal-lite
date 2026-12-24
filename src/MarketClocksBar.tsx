import { memo, useMemo, useState, type ReactNode } from 'react';
import { getAllMarketClockStates, type MarketClockState } from '@/marketClocks';
import { useVisibleInterval } from '@/useVisibleInterval';

function StatusBadge({ state }: { state: MarketClockState }) {
  if (state.kind === 'utc' || state.kind === 'local') {
    return (
      <span className="rounded bg-ink-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
        {state.statusLabel}
      </span>
    );
  }

  if (state.isOpen == null) return null;

  return (
    <span
      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
        state.isOpen ? 'bg-success/15 text-success' : 'bg-danger/15 text-danger'
      }`}
    >
      {state.statusLabel}
    </span>
  );
}

const MarketClockItem = memo(function MarketClockItem({ state }: { state: MarketClockState }) {
  const isReference = state.kind === 'utc' || state.kind === 'local';

  return (
    <div
      className={`flex shrink-0 items-center gap-2 border-r border-ink-800 px-3 py-1.5 last:border-r-0 ${
        isReference ? 'bg-ink-850/60' : ''
      }`}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span
            className={`text-[11px] font-semibold ${isReference ? 'text-accent' : 'text-ink-200'}`}
          >
            {state.label}
          </span>
          <StatusBadge state={state} />
        </div>
        <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0">
          <span className="text-[10px] capitalize text-ink-500">{state.dateLabel}</span>
          <span className="font-mono text-xs tabular-nums text-ink-100">{state.timeLabel}</span>
        </div>
        {state.countdownLabel && (
          <p
            className={`mt-0.5 text-[10px] ${
              state.isOpen === true
                ? 'text-success/90'
                : state.isOpen === false
                  ? 'text-danger/90'
                  : 'text-ink-500'
            }`}
          >
            {state.countdownLabel}
          </p>
        )}
      </div>
    </div>
  );
});

type Props = {
  /** Слот справа (например, кнопки числа графиков в Multi-окне). */
  trailing?: ReactNode;
};

export default memo(function MarketClocksBar({ trailing }: Props) {
  const [now, setNow] = useState(() => new Date());

  useVisibleInterval(() => setNow(new Date()), 30_000);

  const states = useMemo(() => getAllMarketClockStates(now), [now]);

  return (
    <div
      className="market-clocks-bar relative z-30 shrink-0 border-b border-ink-800 bg-ink-900"
      aria-label="Время торговых площадок"
      style={{ minHeight: 56, flexShrink: 0 }}
    >
      <div className="flex min-h-[3.25rem] items-stretch">
        <div className="flex min-w-0 flex-1 items-stretch overflow-x-auto">
          {states.map((state) => (
            <MarketClockItem key={state.id} state={state} />
          ))}
        </div>
        {trailing ? (
          <div className="flex shrink-0 items-center gap-1 border-l border-ink-800 px-1.5 py-0.5">
            {trailing}
          </div>
        ) : (
          <div
            data-multi-charts-toolbar-slot
            className="flex shrink-0 items-center gap-1 border-l border-ink-800 px-1.5 py-0.5 empty:hidden"
          />
        )}
      </div>
    </div>
  );
});
