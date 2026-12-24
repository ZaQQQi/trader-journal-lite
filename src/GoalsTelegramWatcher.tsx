import { useEffect, useRef } from 'react';
import { useAppData } from '@/AppDataContext';
import { usePreferences } from '@/PreferencesContext';
import { computeGoalsLimitsSnapshot, timeHmInTimeZone } from '@/goalsLimits';
import { GOALS_LIMITS_TZ } from '@/goalsLimitsTypes';
import { sendGoalsTelegramMessage } from '@/goalsTelegramApi';
import {
  formatDaySummaryTelegram,
  formatLimitBreachTelegram,
} from '@/goalsTelegramMessages';

const LIMIT_SENT_KEY = 'trade-journal:goals-tg-limit-sent:v1';
const DAY_SENT_KEY = 'trade-journal:goals-tg-day-sent:v1';

function readSentMap(key: string): Record<string, string> {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSentMap(key: string, map: Record<string, string>) {
  sessionStorage.setItem(key, JSON.stringify(map));
}

/**
 * Client-side Telegram notifications for goals/limits.
 * Sends only when prefs enable it; bots are read server-side (no telegram-bots.json writes).
 */
export default function GoalsTelegramWatcher() {
  const { trades } = useAppData();
  const { preferences } = usePreferences();
  const goals = preferences.goalsLimits;
  const tg = preferences.goalsTelegram;
  const lastSig = useRef('');

  useEffect(() => {
    if (!tg.notifyLimits && !tg.notifyDaySummary) return;
    if (!tg.botId.trim()) return;

    const tick = () => {
      const now = new Date();
      const snap = computeGoalsLimitsSnapshot(trades, goals, now, GOALS_LIMITS_TZ);
      const sig = `${snap.dateKey}|${snap.activeLimitKinds.join(',')}|${snap.dayRealizedPnl}`;
      if (sig === lastSig.current && !tg.notifyDaySummary) return;
      lastSig.current = sig;

      if (tg.notifyLimits) {
        const hard = snap.activeLimitKinds.filter((k) => k !== 'monthlyGoalReached');
        const softGoal = snap.monthlyGoalReached;
        if (hard.length > 0 || softGoal) {
          const map = readSentMap(LIMIT_SENT_KEY);
          const token = `${snap.dateKey}:${[...snap.activeLimitKinds].sort().join(',')}`;
          if (map.last !== token) {
            map.last = token;
            writeSentMap(LIMIT_SENT_KEY, map);
            void sendGoalsTelegramMessage(tg.botId, formatLimitBreachTelegram(snap));
          }
        }
      }

      if (tg.notifyDaySummary) {
        const hm = timeHmInTimeZone(now, GOALS_LIMITS_TZ);
        if (hm === tg.daySummaryTime) {
          const map = readSentMap(DAY_SENT_KEY);
          if (map.date !== snap.dateKey) {
            map.date = snap.dateKey;
            writeSentMap(DAY_SENT_KEY, map);
            void sendGoalsTelegramMessage(tg.botId, formatDaySummaryTelegram(snap, trades));
          }
        }
      }
    };

    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, [trades, goals, tg]);

  return null;
}
