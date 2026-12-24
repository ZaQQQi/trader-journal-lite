import { useMemo, useState } from 'react';
import { ClipboardCopy } from 'lucide-react';
import { useAppData } from '@/AppDataContext';
import { usePreferences } from '@/PreferencesContext';
import { aggregateWeeklyReview, formatWeeklyReviewWeekLabel } from '@/analytics/weeklyReview';
import { buildWeeklyReviewMarkdown } from '@/analytics/weeklyReviewMarkdown';
import type { WeeklyReviewWeekId } from '@/analytics/weeklyReviewTime';
import { formatMoney } from '@/types';

const DOW_I18N: Record<string, string> = {
  Sun: 'analyticsScreen.dowSun',
  Mon: 'analyticsScreen.dowMon',
  Tue: 'analyticsScreen.dowTue',
  Wed: 'analyticsScreen.dowWed',
  Thu: 'analyticsScreen.dowThu',
  Fri: 'analyticsScreen.dowFri',
  Sat: 'analyticsScreen.dowSat',
};

export default function WeeklyReviewPanel() {
  const { trades, journalPrices } = useAppData();
  const { t, preferences } = usePreferences();
  const [week, setWeek] = useState<WeeklyReviewWeekId>('current');
  const [copied, setCopied] = useState(false);

  const summary = useMemo(
    () => aggregateWeeklyReview(trades, week, Date.now(), journalPrices),
    [trades, week, journalPrices],
  );

  const rangeLabel = formatWeeklyReviewWeekLabel(summary, preferences.locale);

  const copyMarkdown = async () => {
    const markdown = buildWeeklyReviewMarkdown(summary, preferences.locale, {
      title: t('weeklyReview.title'),
      weekCurrent: t('weeklyReview.weekCurrent'),
      weekPrevious: t('weeklyReview.weekPrevious'),
      trades: t('weeklyReview.trades'),
      winRate: t('weeklyReview.winRate'),
      totalPnl: t('weeklyReview.totalPnl'),
      profitFactor: t('weeklyReview.profitFactor'),
      best: t('weeklyReview.best'),
      worst: t('weeklyReview.worst'),
      byCoin: t('weeklyReview.byCoin'),
      byDay: t('weeklyReview.byDay'),
      delta: t('weeklyReview.delta'),
      dow: Object.fromEntries(
        Object.entries(DOW_I18N).map(([key, value]) => [key, t(value)]),
      ),
    });
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="rounded-xl border border-ink-800 bg-ink-900 p-4" data-testid="weekly-review-panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-ink-100">{t('weeklyReview.title')}</h2>
          <p className="mt-0.5 text-xs text-ink-500">{rangeLabel}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-ink-700 p-0.5">
            {(['current', 'previous'] as const).map((id) => (
              <button
                key={id}
                type="button"
                className={`rounded-md px-2.5 py-1 text-xs ${
                  week === id ? 'bg-accent/15 text-accent' : 'text-ink-400'
                }`}
                onClick={() => setWeek(id)}
              >
                {t(id === 'current' ? 'weeklyReview.weekCurrent' : 'weeklyReview.weekPrevious')}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="fluent-focus inline-flex items-center gap-1 rounded-lg border border-ink-700 px-2.5 py-1.5 text-xs text-ink-200"
            onClick={() => void copyMarkdown()}
          >
            <ClipboardCopy size={13} />
            {copied ? t('weeklyReview.copied') : t('weeklyReview.copyMarkdown')}
          </button>
        </div>
      </div>
      <h3 className="mt-1 text-xs text-ink-500">{t('weeklyReview.sectionSummary')}</h3>
      <WeeklyReviewStats summary={summary} t={t} />
      {summary.byCoin.length > 0 && (
        <div className="mt-3">
          <h3 className="mb-1 text-xs font-medium text-ink-400">{t('weeklyReview.byCoin')}</h3>
          <ul className="space-y-1 text-xs text-ink-300">
            {summary.byCoin.slice(0, 6).map((row) => (
              <li key={row.asset} className="flex justify-between gap-2">
                <span>{row.asset} · {row.trades}</span>
                <span>{formatMoney(row.pnl)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function WeeklyReviewStats({
  summary,
  t,
}: {
  summary: ReturnType<typeof aggregateWeeklyReview>;
  t: (key: string, vars?: Record<string, string | number>) => string;
}) {
  return (
    <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
      <div>
        <dt className="text-ink-500">{t('weeklyReview.trades')}</dt>
        <dd className="font-semibold text-ink-100">{summary.closedCount}</dd>
      </div>
      <div>
        <dt className="text-ink-500">{t('weeklyReview.winRate')}</dt>
        <dd className="font-semibold text-ink-100">
          {summary.winRate == null ? '—' : `${summary.winRate.toFixed(1)}%`}
        </dd>
      </div>
      <div>
        <dt className="text-ink-500">{t('weeklyReview.totalPnl')}</dt>
        <dd className="font-semibold text-ink-100">{formatMoney(summary.totalPnl)}</dd>
      </div>
      <div>
        <dt className="text-ink-500">{t('weeklyReview.profitFactor')}</dt>
        <dd className="font-semibold text-ink-100">
          {summary.profitFactor == null ? '—' : summary.profitFactor.toFixed(2)}
        </dd>
      </div>
    </dl>
  );
}