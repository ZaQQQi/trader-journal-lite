import type { Trade } from '@/types';
import type { MyWalletEntry } from '@/myWalletTypes';
import type { JournalLiveData } from '@/useJournalLivePositions';
import type { TradeStatusFilter } from '@/TradeTable';

export type JournalLayoutProps = {
  trades: Trade[];
  myWallets: MyWalletEntry[];
  live: JournalLiveData;
  prices: Map<string, number>;
  pricesLastUpdated: Date | null;
  hasOpenLive: boolean;
  onEdit: (trade: Trade) => void;
  onDelete: (id: string) => void;
  onClearClosed: () => void;
  statusFilter: TradeStatusFilter;
  onStatusFilterChange: (filter: TradeStatusFilter) => void;
};
