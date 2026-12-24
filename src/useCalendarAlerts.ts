import { useEffect, useRef } from 'react';
import { calendarCountryLabel, calendarEventTitle } from '@/calendarDisplay';
import { playCalendarAlertChime } from '@/calendarAlertSound';
import { DEFAULT_PREFERENCES, type AppPreferences } from '@/preferencesStorageTypes';
import { useEconomicCalendar } from '@/useEconomicCalendar';
import { usePageVisible } from '@/usePageVisible';

const POLL_MS = 30_000;
const ALERT_PREFIX = 'tj-cal-alert:';

function alreadyFired(id: string): boolean {
  try {
    return sessionStorage.getItem(`${ALERT_PREFIX}${id}`) === '1';
  } catch {
    return false;
  }
}

function markFired(id: string): void {
  try {
    sessionStorage.setItem(`${ALERT_PREFIX}${id}`, '1');
  } catch {
    /* ignore quota */
  }
}

function shouldAlert(
  impact: string,
  kind: string,
): boolean {
  return impact === 'high' || kind === 'rate';
}

async function notify(title: string, body: string): Promise<void> {
  if (typeof Notification === 'undefined') return;
  if (Notification.permission === 'default') {
    try {
      await Notification.requestPermission();
    } catch {
      return;
    }
  }
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, { body, silent: false });
  } catch {
    /* Electron/browser may reject */
  }
}

export function useCalendarAlerts(preferences: AppPreferences): void {
  const enabled = preferences.calendarAlertsEnabled !== false;
  const minutes = preferences.calendarAlertMinutes ?? DEFAULT_PREFERENCES.calendarAlertMinutes;
  const { events } = useEconomicCalendar(enabled);
  const eventsRef = useRef(events);
  eventsRef.current = events;
  const pageVisible = usePageVisible();

  useEffect(() => {
    if (!enabled || !pageVisible) return;

    const tick = () => {
      const now = Date.now();
      const windowMs = Math.max(1, minutes) * 60_000;
      for (const event of eventsRef.current) {
        if (!shouldAlert(event.impact, event.kind)) continue;
        const at = new Date(event.at).getTime();
        if (!Number.isFinite(at)) continue;
        const remaining = at - now;
        if (remaining <= 0 || remaining > windowMs) continue;
        if (alreadyFired(event.id)) continue;
        markFired(event.id);
        const locale = preferences.locale;
        const minsLeft = Math.max(1, Math.round(remaining / 60_000));
        const title = `${calendarCountryLabel(event.country, locale)} · ${calendarEventTitle(event.title, locale)}`;
        const body = locale === 'ru' ? `${minsLeft} мин` : `${minsLeft} min`;
        playCalendarAlertChime();
        void notify(title, body);
      }
    };

    tick();
    const id = window.setInterval(tick, POLL_MS);
    return () => window.clearInterval(id);
  }, [enabled, minutes, events, preferences.locale, pageVisible]);
}
