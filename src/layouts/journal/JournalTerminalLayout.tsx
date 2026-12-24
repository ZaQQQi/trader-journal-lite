import { formatPrice, getTradePnl, type Trade } from '@/types';
import { rMultipleForTrade } from '@/analytics/risk';
import { usePreferences } from '@/PreferencesContext';
import { useJournalLayoutModel } from '@/layouts/useJournalLayoutModel';
import type { JournalLayoutProps } from '@/layouts/journal/journalLayoutProps';
import JournalFilterBar from '@/layouts/journal/JournalFilterBar';
import GroupedTable, { type GroupedTableColumn } from '@/layouts/primitives/GroupedTable';
import MiniChartThumb from '@/layouts/primitives/MiniChartThumb';
import RBar from '@/layouts/primitives/RBar';
import {
  formatSignedMoney,
  groupTrades,
  rewardRiskRatio,
  shortDealId,
} from '@/layouts/compute/journalLayoutModel';
import { isTradeClosed, isTradeOpen } from '@/types';
import { Pencil, Trash2 } from 'lucide-react';
import type { JournalGroupBy, JournalTableColumnId } from '@/preferencesStorageTypes';

export default function JournalTerminalLayout(props: JournalLayoutProps) {
  const { t, preferences, updatePreferences } = usePreferences();
  useJournalLayoutModel(props);

  const filtered = props.trades.filter((trade) => {
    if (props.statusFilter === 'open') return isTradeOpen(trade);
    if (props.statusFilter === 'closed') return isTradeClosed(trade);
    return true;
  });

  const groups = groupTrades(filtered, preferences.journalGroupBy, props.prices).map((g) =>
    preferences.journalGroupBy === 'none' ? { ...g, title: t('layouts.groupNone') } : g,
  );

  const columns: GroupedTableColumn<Trade>[] = [
    {
      id: 'deal',
      label: t('layouts.colDeal'),
      render: (trade) => (
        <span className="font-mono text-[11px] text-ink-400">#{shortDealId(trade.id)}</span>
      ),
    },
    {
      id: 'side',
      label: t('layouts.colSide'),
      render: (trade) => (
        <span
          className={`text-[11px] font-bold ${trade.side === 'long' ? 'text-success' : 'text-danger'}`}
        >
          {trade.side === 'long' ? t('tradeTable.long') : t('tradeTable.short')}
        </span>
      ),
    },
    {
      id: 'instrument',
      label: t('layouts.colInstrument'),
      render: (trade) => (
        <span className="inline-flex items-center gap-1 font-medium text-ink-100">
          {trade.asset}
          <span className="text-[10px] text-ink-500">{trade.instrumentType}</span>
          <button
            type="button"
            data-testid={`trade-edit-${trade.asset}`}
            onClick={(e) => {
              e.stopPropagation();
              props.onEdit(trade);
            }}
            className="rounded p-0.5 text-ink-500 hover:text-ink-200"
          >
            <Pencil size={12} />
          </button>
          <button
            type="button"
            data-testid={`trade-delete-${trade.asset}`}
            onClick={(e) => {
              e.stopPropagation();
              props.onDelete(trade.id);
            }}
            className="rounded p-0.5 text-ink-500 hover:text-danger"
          >
            <Trash2 size={12} />
          </button>
        </span>
      ),
    },
    {
      id: 'size',
      label: t('positions.size'),
      align: 'right',
      render: (trade) => String(trade.size),
    },
    {
      id: 'entry',
      label: t('tradeTable.entry'),
      align: 'right',
      render: (trade) => formatPrice(trade.entryPrice),
    },
    {
      id: 'exit',
      label: t('tradeTable.exit'),
      align: 'right',
      render: (trade) => (trade.exitPrice != null ? formatPrice(trade.exitPrice) : '—'),
    },
    {
      id: 'stop',
      label: t('layouts.colStop'),
      align: 'right',
      render: (trade) => (trade.stopLoss != null ? formatPrice(trade.stopLoss) : '—'),
    },
    {
      id: 'take',
      label: t('layouts.colTake'),
      align: 'right',
      render: (trade) => (trade.takeProfit != null ? formatPrice(trade.takeProfit) : '—'),
    },
    {
      id: 'pnl',
      label: t('layouts.colPnlUsd'),
      align: 'right',
      render: (trade) => {
        const { pnl } = getTradePnl(trade, props.prices);
        return (
          <span className={pnl >= 0 ? 'text-success' : 'text-danger'}>{formatSignedMoney(pnl)}</span>
        );
      },
    },
    {
      id: 'pnlPct',
      label: t('tradeTable.pnlPct'),
      align: 'right',
      render: (trade) => {
        const { pnlPct } = getTradePnl(trade, props.prices);
        return `${pnlPct.toFixed(2)}%`;
      },
    },
    {
      id: 'rr',
      label: t('layouts.colRr'),
      render: (trade) => {
        const { pnl } = getTradePnl(trade, props.prices);
        return <RBar r={rMultipleForTrade(trade, pnl).r} />;
      },
    },
    {
      id: 'time',
      label: t('layouts.colTime'),
      render: (trade) => (trade.exitDate || trade.entryDate).replace('T', ' ').slice(0, 16),
    },
    {
      id: 'venue',
      label: t('tradeTable.venue'),
      render: (trade) => trade.venue || trade.dex || '—',
    },
  ];

  return (
    <div className="journal-view" data-testid="journal-layout" data-layout="terminal">
      <JournalFilterBar
        trades={props.trades}
        statusFilter={props.statusFilter}
        onStatusFilterChange={props.onStatusFilterChange}
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-xs text-ink-500">{t('layouts.groupBy')}</span>
        {(
          [
            ['wallet', t('layouts.groupWallet')],
            ['venue', t('layouts.groupVenue')],
            ['asset', t('layouts.groupAsset')],
            ['none', t('layouts.groupNone')],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            data-testid={`journal-group-by-${id}`}
            onClick={() => updatePreferences({ journalGroupBy: id as JournalGroupBy })}
            className={`rounded-md border px-2 py-1 text-xs ${
              preferences.journalGroupBy === id
                ? 'border-accent/50 bg-accent/10 text-accent'
                : 'border-ink-700 text-ink-400 hover:bg-ink-850'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <GroupedTable
        groups={groups}
        columns={columns}
        visibleColumnIds={preferences.journalTableColumns}
        onVisibleColumnsChange={(ids) =>
          updatePreferences({ journalTableColumns: ids as JournalTableColumnId[] })
        }
        rowsOf={(g) => g.trades}
        rowKey={(trade) => trade.id}
        rowTestId={(trade) => `trade-row-${trade.asset}`}
        columnPickerLabel={t('layouts.columns')}
        tradesLabel={t('layouts.groupTrades')}
        winrateLabel={t('layouts.winrate')}
        empty={t('layouts.tableEmpty')}
        pageSizeLabel={t('layouts.rowsPerPage')}
        renderExpanded={(trade) => {
          const rr = rewardRiskRatio(trade);
          return (
            <div className="flex flex-col gap-3 text-xs text-ink-300 sm:flex-row">
              <MiniChartThumb trade={trade} />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap gap-4">
                  {trade.stopLoss != null ? (
                    <span>
                      {t('layouts.colStop')}: {formatPrice(trade.stopLoss)}
                    </span>
                  ) : null}
                  {trade.takeProfit != null ? (
                    <span>
                      {t('layouts.colTake')}: {formatPrice(trade.takeProfit)}
                    </span>
                  ) : null}
                  {rr != null ? (
                    <span>
                      {t('layouts.colRr')}: 1:{rr.toFixed(2)}
                    </span>
                  ) : null}
                </div>
                {(trade.tags ?? []).length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {(trade.tags ?? []).map((tag) => (
                      <span key={tag} className="rounded bg-ink-800 px-1.5 py-0.5 text-[10px]">
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : null}
                {trade.note ? <p>{trade.note}</p> : null}
              </div>
            </div>
          );
        }}
      />
    </div>
  );
}
