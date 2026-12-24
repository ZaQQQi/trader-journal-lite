import { useMemo } from 'react';
import { useAppData } from '@/AppDataContext';
import { usePreferences } from '@/PreferencesContext';
import { computeGoalsLimitsSnapshot, primaryTradeFormLimitWarning } from '@/goalsLimits';

const WARNINGS: Record<string, { ru: string; en: string }> = {
  dailyLoss: {
    ru: 'Лимит убытка на сегодня достигнут',
    en: 'Daily loss limit reached',
  },
  maxTradesPerDay: {
    ru: 'Достигнут максимум сделок на сегодня',
    en: 'Daily trade count limit reached',
  },
  losingStreak: {
    ru: 'Достигнут лимит убыточных сделок подряд',
    en: 'Max consecutive losing trades reached',
  },
};

/** Non-blocking warning when a configured risk limit is already hit. */
export default function TradeGoalsLimitBanner() {
  const { trades } = useAppData();
  const { preferences } = usePreferences();
  const kind = useMemo(() => {
    const snap = computeGoalsLimitsSnapshot(trades, preferences.goalsLimits);
    return primaryTradeFormLimitWarning(snap);
  }, [trades, preferences.goalsLimits]);

  if (!kind) return null;
  const locale = preferences.locale === 'en' ? 'en' : 'ru';
  const text = WARNINGS[kind]?.[locale] ?? WARNINGS.dailyLoss.ru;

  return (
    <div
      role="status"
      data-testid="trade-limit-warning"
      className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-sm font-medium text-amber-300"
    >
      {text}
    </div>
  );
}
