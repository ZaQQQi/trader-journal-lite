import { useCallback, useEffect, useMemo, useState } from 'react';
import { Target } from 'lucide-react';
import { usePreferences } from '@/PreferencesContext';
import { optionalNumberFromInput } from '@/goalsLimits';
import type { GoalsLimitsConfig, GoalsTelegramConfig } from '@/goalsLimitsTypes';
import {
  ensureTelegramBotsFileSynced,
  loadTelegramBots,
} from '@/telegramBotStorage';
import type { TelegramBotConfig } from '@/priceAlertTypes';

function NumField({
  label,
  hint,
  value,
  onCommit,
  testId,
}: {
  label: string;
  hint?: string;
  value: number | null;
  onCommit: (n: number | null) => void;
  testId?: string;
}) {
  const [text, setText] = useState(value == null ? '' : String(value));
  useEffect(() => {
    setText(value == null ? '' : String(value));
  }, [value]);
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-ink-400">{label}</span>
      <input
        data-testid={testId}
        type="text"
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => onCommit(optionalNumberFromInput(text))}
        placeholder="—"
        className="w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent"
      />
      {hint && <p className="mt-1 text-[11px] text-ink-500">{hint}</p>}
    </label>
  );
}

export default function GoalsLimitsSettingsTab() {
  const { t, preferences, updatePreferences } = usePreferences();
  const goals = preferences.goalsLimits;
  const tg = preferences.goalsTelegram;
  const [bots, setBots] = useState<TelegramBotConfig[]>([]);

  useEffect(() => {
    void (async () => {
      await ensureTelegramBotsFileSynced();
      setBots(await loadTelegramBots());
    })();
  }, []);

  const botOptions = useMemo(
    () => bots.map((b) => ({ id: b.id, label: b.name })),
    [bots],
  );

  const patchGoals = useCallback(
    (partial: Partial<GoalsLimitsConfig>) => {
      updatePreferences({ goalsLimits: { ...goals, ...partial } });
    },
    [goals, updatePreferences],
  );

  const patchTg = useCallback(
    (partial: Partial<GoalsTelegramConfig>) => {
      updatePreferences({ goalsTelegram: { ...tg, ...partial } });
    },
    [tg, updatePreferences],
  );

  return (
    <div className="space-y-4" data-testid="settings-goals-tab">
      <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
        <div className="mb-1 flex items-center gap-2 text-ink-300">
          <Target size={15} />
          <h3 className="text-sm font-medium">{t('settings.goalsTitle')}</h3>
        </div>
        <p className="mb-3 text-xs text-ink-500">{t('settings.goalsHint')}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <NumField
            label={t('settings.goalsMonthlyProfit')}
            hint={t('settings.goalsMonthlyProfitHint')}
            value={goals.monthlyProfitGoalUsd}
            testId="goals-monthly-profit"
            onCommit={(n) => patchGoals({ monthlyProfitGoalUsd: n })}
          />
          <NumField
            label={t('settings.goalsDeposit')}
            hint={t('settings.goalsDepositHint')}
            value={goals.depositUsd}
            testId="goals-deposit"
            onCommit={(n) => patchGoals({ depositUsd: n })}
          />
          <NumField
            label={t('settings.goalsDailyLoss')}
            hint={t('settings.goalsDailyLossHint')}
            value={goals.dailyLossLimitValue}
            testId="goals-daily-loss"
            onCommit={(n) => patchGoals({ dailyLossLimitValue: n })}
          />
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-ink-400">
              {t('settings.goalsDailyLossMode')}
            </span>
            <select
              data-testid="goals-daily-loss-mode"
              value={goals.dailyLossLimitMode}
              onChange={(e) =>
                patchGoals({
                  dailyLossLimitMode: e.target.value === 'percent' ? 'percent' : 'usd',
                })
              }
              className="w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent"
            >
              <option value="usd">$</option>
              <option value="percent">% {t('settings.goalsOfDeposit')}</option>
            </select>
          </label>
          <NumField
            label={t('settings.goalsMaxTrades')}
            value={goals.maxTradesPerDay}
            testId="goals-max-trades"
            onCommit={(n) =>
              patchGoals({ maxTradesPerDay: n == null ? null : Math.floor(n) })
            }
          />
          <NumField
            label={t('settings.goalsMaxLosingStreak')}
            value={goals.maxLosingStreak}
            testId="goals-max-losing-streak"
            onCommit={(n) =>
              patchGoals({ maxLosingStreak: n == null ? null : Math.floor(n) })
            }
          />
        </div>
      </section>

      <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
        <h3 className="mb-1 text-sm font-medium text-ink-300">{t('settings.goalsTelegramTitle')}</h3>
        <p className="mb-3 text-xs text-ink-500">{t('settings.goalsTelegramHint')}</p>
        <label className="mb-3 flex items-center gap-2 text-sm text-ink-200">
          <input
            type="checkbox"
            data-testid="goals-tg-notify-limits"
            checked={tg.notifyLimits}
            onChange={(e) => patchTg({ notifyLimits: e.target.checked })}
          />
          {t('settings.goalsTgNotifyLimits')}
        </label>
        <label className="mb-3 flex items-center gap-2 text-sm text-ink-200">
          <input
            type="checkbox"
            data-testid="goals-tg-notify-day"
            checked={tg.notifyDaySummary}
            onChange={(e) => patchTg({ notifyDaySummary: e.target.checked })}
          />
          {t('settings.goalsTgNotifyDay')}
        </label>
        <label className="mb-3 block">
          <span className="mb-1.5 block text-xs font-medium text-ink-400">
            {t('settings.goalsTgDayTime')}
          </span>
          <input
            type="time"
            data-testid="goals-tg-day-time"
            value={tg.daySummaryTime}
            onChange={(e) => patchTg({ daySummaryTime: e.target.value || '21:00' })}
            className="rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-ink-400">
            {t('settings.goalsTgBot')}
          </span>
          <select
            data-testid="goals-tg-bot"
            value={tg.botId}
            onChange={(e) => patchTg({ botId: e.target.value })}
            className="w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent"
          >
            <option value="">{t('settings.goalsTgBotNone')}</option>
            {botOptions.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </label>
      </section>
    </div>
  );
}
