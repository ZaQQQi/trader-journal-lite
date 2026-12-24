import { memo, useEffect, useState } from 'react';
import { type Trade, isTradeOpen } from '@/types';
import { type MyWalletEntry } from '@/myWalletTypes';
import type { JournalLiveData } from '@/useJournalLivePositions';
import { type TradeStatusFilter } from '@/TradeTable';
import JournalLayoutHost from '@/layouts/journal/JournalLayoutHost';

type Props = {
  trades: Trade[];
  myWallets: MyWalletEntry[];
  live: JournalLiveData;
  prices: Map<string, number>;
  pricesLastUpdated: Date | null;
  hasOpenLive: boolean;
  onEdit: (trade: Trade) => void;
  onDelete: (id: string) => void;
  onClearClosed: () => void;
};

export default memo(function JournalView({
  trades,
  myWallets,
  live,
  prices,
  pricesLastUpdated,
  hasOpenLive,
  onEdit,
  onDelete,
  onClearClosed,
}: Props) {
  const [statusFilter, setStatusFilter] = useState<TradeStatusFilter>('open');
  const [autoExpandedFilter, setAutoExpandedFilter] = useState(false);

  useEffect(() => {
    if (autoExpandedFilter) return;
    const openCount = trades.filter(isTradeOpen).length;
    if (openCount === 0 && trades.length > 0) {
      setStatusFilter('all');
      setAutoExpandedFilter(true);
    }
  }, [autoExpandedFilter, trades]);

  return (
    <JournalLayoutHost
      trades={trades}
      myWallets={myWallets}
      live={live}
      prices={prices}
      pricesLastUpdated={pricesLastUpdated}
      hasOpenLive={hasOpenLive}
      onEdit={onEdit}
      onDelete={onDelete}
      onClearClosed={onClearClosed}
      statusFilter={statusFilter}
      onStatusFilterChange={setStatusFilter}
    />
  );
});

export type { TradeStatusFilter };
