import { Pencil, Trash2 } from 'lucide-react';
import {
  formatMoney,
  formatPct,
  formatPrice,
  getTradePnl,
  isTradeClosed,
} from '@/types';
import { usePreferences } from '@/PreferencesContext';
import { useJournalLayoutModel } from '@/layouts/useJournalLayoutModel';
import type { JournalLayoutProps } from '@/layouts/journal/journalLayoutProps';
import StatCard from '@/layouts/primitives/StatCard';
import PositionCard from '@/layouts/primitives/PositionCard';
import Sparkline from '@/layouts/primitives/Sparkline';
import JournalFilterBar from '@/layouts/journal/JournalFilterBar';
import {
  closedEquitySeries,
  formatSignedMoney,
} from '@/layouts/compute/journalLayoutModel';

export default function JournalPultLayout(props: JournalLayoutProps) {
  const { t } = usePreferences();
  const model = useJournalLayoutModel(props);
  const { trades, onEdit, onDelete } = props;

  const spark = closedEquitySeries(trades);
  const closedRows = model.closedTrades;
  const todayTone = model.pult.todayPnl >= 0 ? 'success' : 'danger';
  const weekTone = model.pult.weekPnl >= 0 ? 'success' : 'danger';
  const upnlTone = model.upnl >= 0 ? 'success' : 'danger';

  return (
    <div className="journal-view space-y-4" data-testid="journal-layout" data-layout="pult">
      <JournalFilterBar
        trades={trades}
        statusFilter={props.statusFilter}
        onStatusFilterChange={props.onStatusFilterChange}
      />

      <div className="grid grid-cols-2 gap-2 xl:grid-cols-5">
        <StatCard
          testId="pult-pnl-today"
          label={t('layouts.pnlToday')}
          value={formatSignedMoney(model.pult.todayPnl)}
          sub={
            model.pult.todayPctOfDeposit != null
              ? formatPct(model.pult.todayPctOfDeposit)
              : undefined
          }
          tone={todayTone}
        />
        <StatCard
          testId="pult-pnl-week"
          label={t('layouts.pnlWeek')}
          value={formatSignedMoney(model.pult.weekPnl)}
          sub={
            model.pult.weekPctOfDeposit != null ? formatPct(model.pult.weekPctOfDeposit) : undefined
          }
          tone={weekTone}
        />
        <StatCard
          testId="pult-upnl"
          label={t('layouts.upnl')}
          value={formatSignedMoney(model.upnl)}
          tone={upnlTone}
        />
        <StatCard
          testId="pult-loss-limit"
          label={t('layouts.lossLimit')}
          value={
            model.lossLimit.limitUsd != null
              ? `${formatMoney(model.lossLimit.usedUsd)} / ${formatMoney(model.lossLimit.limitUsd)}`
              : t('layouts.lossLimitOff')
          }
          sub={
            model.lossLimit.remainingUsd != null
              ? t('layouts.lossLimitLeft', { n: formatMoney(model.lossLimit.remainingUsd) })
              : undefined
          }
          progress={model.lossLimit.usedPct}
          tone={
            model.lossLimit.usedPct != null && model.lossLimit.usedPct >= 80 ? 'danger' : 'warning'
          }
        />
        <StatCard
          testId="pult-winrate"
          label={t('layouts.winrate')}
          value={`${model.winrate.toFixed(0)}%`}
          sub={t('layouts.winrateSub', { wins: model.winCount, losses: model.lossCount })}
          tone={model.winrate >= 50 ? 'success' : 'warning'}
          extra={
            <Sparkline values={spark} positive={model.period.netPnl >= 0} className="h-7 w-full" />
          }
        />
      </div>

      {model.openPositions.length > 0 ? (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-ink-100">{t('layouts.openPositions')}</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {model.openPositions.map((p) => (
              <PositionCard
                key={p.id}
                position={p}
                longLabel={t('tradeTable.long')}
                shortLabel={t('tradeTable.short')}
                entryLabel={t('positions.entry')}
                currentLabel={t('positions.current')}
                liqLabel={t('layouts.toLiq')}
                sizeLabel={t('positions.size')}
                marginLabel={t('positions.margin')}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            ))}
          </div>
        </section>
      ) : (
        <p className="app-hint-sm">{t('positions.none')}</p>
      )}

      <section className="overflow-x-auto rounded-xl border border-ink-800 bg-ink-900">
        <h2 className="border-b border-ink-800 px-3 py-2.5 text-sm font-semibold text-ink-100">
          {t('layouts.closedTrades')}
        </h2>
        {closedRows.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-ink-500">{t('layouts.tableEmpty')}</p>
        ) : (
          <table className="min-w-full text-left text-xs">
            <thead>
              <tr className="text-[10px] uppercase tracking-wide text-ink-500">
                <th className="px-3 py-2">{t('layouts.colTime')}</th>
                <th className="px-3 py-2">{t('layouts.colPair')}</th>
                <th className="px-3 py-2">{t('layouts.colSide')}</th>
                <th className="px-3 py-2 text-right">{t('positions.size')}</th>
                <th className="px-3 py-2 text-right">{t('tradeTable.entry')}</th>
                <th className="px-3 py-2 text-right">{t('tradeTable.exit')}</th>
                <th className="px-3 py-2 text-right">{t('tradeTable.pnl')}</th>
                <th className="px-3 py-2 text-right">{t('tradeTable.pnlPct')}</th>
                <th className="px-3 py-2 text-right">{t('layouts.colFee')}</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {closedRows.filter(isTradeClosed).map((trade) => {
                const { pnl, pnlPct } = getTradePnl(trade);
                const when = (trade.exitDate || trade.entryDate).replace('T', ' ').slice(0, 16);
                return (
                  <tr
                    key={trade.id}
                    data-testid={`trade-row-${trade.asset}`}
                    className="border-t border-ink-850 hover:bg-ink-850"
                  >
                    <td className="whitespace-nowrap px-3 py-2 text-ink-400">{when}</td>
                    <td className="px-3 py-2 font-medium text-ink-100">{trade.asset}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          trade.side === 'long'
                            ? 'bg-success/15 text-success'
                            : 'bg-danger/15 text-danger'
                        }`}
                      >
                        {trade.side === 'long' ? t('tradeTable.long') : t('tradeTable.short')}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right text-ink-300">{trade.size}</td>
                    <td className="px-3 py-2 text-right text-ink-300">
                      {formatPrice(trade.entryPrice)}
                    </td>
                    <td className="px-3 py-2 text-right text-ink-300">
                      {trade.exitPrice != null ? formatPrice(trade.exitPrice) : '—'}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-semibold ${
                        pnl >= 0 ? 'text-success' : 'text-danger'
                      }`}
                    >
                      {formatSignedMoney(pnl)}
                    </td>
                    <td
                      className={`px-3 py-2 text-right ${pnl >= 0 ? 'text-success' : 'text-danger'}`}
                    >
                      {formatPct(pnlPct)}
                    </td>
                    <td className="px-3 py-2 text-right text-ink-500">
                      {trade.fee != null ? formatMoney(trade.fee) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        data-testid={`trade-edit-${trade.asset}`}
                        onClick={() => onEdit(trade)}
                        className="rounded p-1 text-ink-500 hover:text-ink-200"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        data-testid={`trade-delete-${trade.asset}`}
                        onClick={() => onDelete(trade.id)}
                        className="rounded p-1 text-ink-500 hover:text-danger"
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
