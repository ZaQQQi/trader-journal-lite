import { useMemo } from 'react';
import { useAppData } from '@/AppDataContext';
import { usePreferences } from '@/PreferencesContext';
import { computeGoalsLimitsSnapshot } from '@/goalsLimits';

function Bar({
  label,
  ratio,
  display,
  warn,
  testId,
}: {
  label: string;
  ratio: number;
  display: string;
  warn?: boolean;
  testId?: string;
}) {
  const pct = Math.max(0, Math.min(100, ratio * 100));
  return (
    <div data-testid={testId} className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-ink-400">{label}</span>
        <span className={warn ? 'font-medium text-amber-400' : 'text-ink-200'}>{display}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-ink-800">
        <div
          className={`h-full rounded-full transition-all ${warn ? 'bg-amber-400' : 'bg-accent'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

/** Progress bars for monthly goal / daily loss / trades — shown on Analytics (and optionally home). */
export default function GoalsProgressPanel() {
  const { trades } = useAppData();
  const { preferences, t } = usePreferences();
  const snap = useMemo(
    () => computeGoalsLimitsSnapshot(trades, preferences.goalsLimits),
    [trades, preferences.goalsLimits],
  );

  const hasAny =
    snap.monthlyProfitGoalUsd != null ||
    snap.dailyLossLimitUsd != null ||
    snap.maxTradesPerDay != null ||
    snap.maxLosingStreak != null;

  if (!hasAny) return null;

  return (
    <section
      data-testid="goals-progress-panel"
      className="rounded-xl border border-ink-800 bg-ink-900/40 p-4"
    >
      <h3 className="mb-3 text-sm font-semibold text-ink-100">{t('settings.goalsTitle')}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {snap.monthlyProfitGoalUsd != null && (
          <Bar
            testId="goals-bar-monthly"
            label={t('settings.goalsMonthlyProfit')}
            ratio={Math.max(0, snap.monthRealizedPnl) / snap.monthlyProfitGoalUsd}
            display={`${snap.monthRealizedPnl.toFixed(0)}$ / ${snap.monthlyProfitGoalUsd.toFixed(0)}$`}
            warn={snap.monthlyGoalReached}
          />
        )}
        {snap.dailyLossLimitUsd != null && (
          <Bar
            testId="goals-bar-daily-loss"
            label={t('settings.goalsDailyLoss')}
            ratio={Math.min(1, Math.abs(Math.min(0, snap.dayRealizedPnl)) / snap.dailyLossLimitUsd)}
            display={`${snap.dayRealizedPnl.toFixed(0)}$ / −${snap.dailyLossLimitUsd.toFixed(0)}$`}
            warn={snap.dailyLossBreached}
          />
        )}
        {snap.maxTradesPerDay != null && (
          <Bar
            testId="goals-bar-trades"
            label={t('settings.goalsMaxTrades')}
            ratio={snap.tradesOpenedToday / snap.maxTradesPerDay}
            display={`${snap.tradesOpenedToday} / ${snap.maxTradesPerDay}`}
            warn={snap.maxTradesBreached}
          />
        )}
        {snap.maxLosingStreak != null && (
          <Bar
            testId="goals-bar-streak"
            label={t('settings.goalsMaxLosingStreak')}
            ratio={snap.losingStreak / snap.maxLosingStreak}
            display={`${snap.losingStreak} / ${snap.maxLosingStreak}`}
            warn={snap.losingStreakBreached}
          />
        )}
      </div>
    </section>
  );
}
