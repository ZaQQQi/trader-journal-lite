import { Pencil, StickyNote, Trash2 } from 'lucide-react';
import { formatPct, isTradeClosed, isTradeOpen } from '@/types';
import { dateKeyInTimeZone } from '@/goalsLimits';
import { GOALS_LIMITS_TZ } from '@/goalsLimitsTypes';
import { usePreferences } from '@/PreferencesContext';
import { useJournalLayoutModel } from '@/layouts/useJournalLayoutModel';
import type { JournalLayoutProps } from '@/layouts/journal/journalLayoutProps';
import JournalFilterBar from '@/layouts/journal/JournalFilterBar';
import DayFeed from '@/layouts/primitives/DayFeed';
import MiniChartThumb from '@/layouts/primitives/MiniChartThumb';
import {
  formatSignedMoney,
  relativeDayKind,
} from '@/layouts/compute/journalLayoutModel';
import type { MessageKey } from '@/i18n';

export default function JournalFeedLayout(props: JournalLayoutProps) {
  const { t, preferences } = usePreferences();
  const model = useJournalLayoutModel(props);
  const todayKey = dateKeyInTimeZone(new Date(), GOALS_LIMITS_TZ);

  const visibleDays = model.dayFeed
    .map((day) => ({
      ...day,
      items: day.items.filter((item) => {
        if (props.statusFilter === 'open') return isTradeOpen(item.trade);
        if (props.statusFilter === 'closed') return isTradeClosed(item.trade);
        return true;
      }),
    }))
    .filter((day) => day.items.length > 0)
    .map((day) => ({
      ...day,
      pnl: day.items.reduce((s, i) => s + i.pnl, 0),
    }));

  const period = model.period;
  const locale = preferences.locale === 'en' ? 'en-GB' : 'ru-RU';

  function dayTitle(key: string): string {
    const kind = relativeDayKind(key, todayKey);
    if (kind === 'today') return t('layouts.dayToday');
    if (kind === 'yesterday') return t('layouts.dayYesterday');
    const [y, m, d] = key.split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1, 12));
    return dt.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
  }

  return (
    <div className="journal-view" data-testid="journal-layout" data-layout="feed">
      <JournalFilterBar
        trades={props.trades}
        statusFilter={props.statusFilter}
        onStatusFilterChange={props.onStatusFilterChange}
      />
      <div className="flex flex-col gap-4 lg:flex-row">
        <aside className="w-full shrink-0 space-y-3 rounded-xl border border-ink-800 bg-ink-900 p-4 lg:w-56">
          <h2 className="text-sm font-semibold text-ink-100">{t('layouts.periodSummary')}</h2>
          <Row label={t('layouts.periodTotal')} value={String(period.total)} />
          <Row
            label={t('layouts.periodWins')}
            value={`${period.wins} (${period.winrate.toFixed(0)}%)`}
            tone="success"
          />
          <Row label={t('layouts.periodLosses')} value={String(period.losses)} tone="danger" />
          <Row
            label={t('layouts.periodNet')}
            value={formatSignedMoney(period.netPnl)}
            tone={period.netPnl >= 0 ? 'success' : 'danger'}
          />
          <Row
            label={t('layouts.periodAvgR')}
            value={period.avgR != null ? `${period.avgR >= 0 ? '+' : ''}${period.avgR.toFixed(2)}R` : '—'}
          />
          <Row
            label={t('layouts.periodPf')}
            value={
              period.profitFactor == null
                ? '—'
                : Number.isFinite(period.profitFactor)
                  ? period.profitFactor.toFixed(2)
                  : '∞'
            }
          />
        </aside>

        <div className="min-w-0 flex-1">
          <DayFeed
            days={visibleDays}
            formatDay={dayTitle}
            empty={t('layouts.feedEmpty')}
            renderItem={(group, index) => {
              const item = group.items[index]!;
              const trade = item.trade;
              const emotionKey = trade.emotion
                ? (`tradeForm.emotion_${trade.emotion}` as MessageKey)
                : null;
              const win = item.pnl > 0;
              const loss = item.pnl < 0;
              const venue = trade.venue || trade.dex;
              return (
                <article
                  key={trade.id}
                  data-testid={`trade-row-${trade.asset}`}
                  className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-start sm:px-4"
                >
                  <MiniChartThumb trade={trade} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink-100">{trade.asset}</span>
                      <span className={trade.side === 'long' ? 'text-success' : 'text-danger'}>
                        {trade.side === 'long' ? t('tradeTable.long') : t('tradeTable.short')}
                      </span>
                      {item.rMultiple != null ? (
                        <span className="text-xs text-ink-400">
                          {item.rMultiple >= 0 ? '+' : ''}
                          {item.rMultiple.toFixed(2)}R
                        </span>
                      ) : null}
                      <span className="text-[11px] text-ink-500">{formatPct(item.pnlPct)}</span>
                      {win || loss ? (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                            win ? 'bg-success/15 text-success' : 'bg-danger/15 text-danger'
                          }`}
                        >
                          {win ? t('layouts.resultWin') : t('layouts.resultLoss')}
                        </span>
                      ) : null}
                    </div>
                    {venue ? <p className="mt-0.5 text-[11px] text-ink-500">{venue}</p> : null}
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {(trade.tags ?? []).map((tag) => (
                        <span
                          key={tag}
                          className="rounded bg-ink-800 px-1.5 py-0.5 text-[10px] text-ink-300"
                        >
                          {tag}
                        </span>
                      ))}
                      {(trade.mistakes ?? []).map((m) => (
                        <span
                          key={m}
                          className="rounded bg-danger/15 px-1.5 py-0.5 text-[10px] text-danger"
                        >
                          {m}
                        </span>
                      ))}
                      {emotionKey ? (
                        <span className="rounded bg-accent/10 px-1.5 py-0.5 text-[10px] text-accent">
                          {t(emotionKey)}
                        </span>
                      ) : null}
                    </div>
                    {trade.note ? (
                      <p className="mt-1.5 flex items-start gap-1 text-xs text-ink-400">
                        <StickyNote size={12} className="mt-0.5 shrink-0" />
                        {trade.note}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span
                      className={`text-sm font-semibold ${item.pnl >= 0 ? 'text-success' : 'text-danger'}`}
                    >
                      {formatSignedMoney(item.pnl)}
                    </span>
                    {item.rMultiple != null ? (
                      <span className="text-[11px] text-ink-500">
                        {item.rMultiple >= 0 ? '+' : ''}
                        {item.rMultiple.toFixed(2)}R
                      </span>
                    ) : null}
                    <div className="mt-1 flex gap-1">
                      <button
                        type="button"
                        data-testid={`trade-edit-${trade.asset}`}
                        onClick={() => props.onEdit(trade)}
                        className="rounded p-1 text-ink-500 hover:text-ink-200"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        data-testid={`trade-delete-${trade.asset}`}
                        onClick={() => props.onDelete(trade.id)}
                        className="rounded p-1 text-ink-500 hover:text-danger"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            }}
          />
        </div>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'success' | 'danger';
}) {
  const color = tone === 'success' ? 'text-success' : tone === 'danger' ? 'text-danger' : 'text-ink-100';
  return (
    <div>
      <p className="text-[11px] text-ink-500">{label}</p>
      <p className={`text-sm font-medium ${color}`}>{value}</p>
    </div>
  );
}
