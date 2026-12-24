import { Filter } from 'lucide-react';
import { isTradeClosed, isTradeOpen, type Trade } from '@/types';
import type { TradeStatusFilter } from '@/TradeTable';
import { usePreferences } from '@/PreferencesContext';

type Props = {
  trades: Trade[];
  statusFilter: TradeStatusFilter;
  onStatusFilterChange: (filter: TradeStatusFilter) => void;
};

export default function JournalFilterBar({ trades, statusFilter, onStatusFilterChange }: Props) {
  const { t } = usePreferences();
  const openCount = trades.filter(isTradeOpen).length;
  const closedCount = trades.filter(isTradeClosed).length;

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <Filter size={15} className="text-ink-500" />
      <div className="flex rounded-lg border border-ink-700 bg-ink-850 p-0.5">
        {(
          [
            ['open', `${t('tradeTable.open')} (${openCount})`],
            ['closed', `${t('tradeTable.closed')} (${closedCount})`],
            ['all', `${t('tradeTable.all')} (${trades.length})`],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            data-testid={`journal-filter-${value}`}
            onClick={() => onStatusFilterChange(value)}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
              statusFilter === value ? 'bg-accent/15 text-accent' : 'text-ink-400 hover:text-ink-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
