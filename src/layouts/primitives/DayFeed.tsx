import type { ReactNode } from 'react';
import type { DayFeedGroup } from '@/layouts/compute/journalLayoutModel';
import { formatSignedMoney } from '@/layouts/compute/journalLayoutModel';

type Props = {
  days: DayFeedGroup[];
  formatDay: (dateKey: string) => string;
  empty: ReactNode;
  renderItem: (group: DayFeedGroup, index: number) => ReactNode;
};

export default function DayFeed({ days, formatDay, empty, renderItem }: Props) {
  if (days.length === 0) {
    return (
      <div
        data-testid="day-feed"
        className="rounded-xl border border-ink-800 bg-ink-900 p-6 text-center text-sm text-ink-500"
      >
        {empty}
      </div>
    );
  }

  return (
    <div data-testid="day-feed" className="space-y-4">
      {days.map((day) => (
        <section key={day.dateKey} className="overflow-hidden rounded-xl border border-ink-800 bg-ink-900">
          <header className="flex items-center justify-between gap-3 border-b border-ink-800 px-3 py-2.5 sm:px-4">
            <h3 className="text-sm font-semibold text-ink-100">{formatDay(day.dateKey)}</h3>
            <span
              className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                day.pnl >= 0 ? 'bg-success/15 text-success' : 'bg-danger/15 text-danger'
              }`}
            >
              {formatSignedMoney(day.pnl)}
            </span>
          </header>
          <div className="divide-y divide-ink-850">{day.items.map((_, i) => renderItem(day, i))}</div>
        </section>
      ))}
    </div>
  );
}
