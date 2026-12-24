import { CalendarDays } from 'lucide-react';
import { calendarCountryLabel, calendarEventTitle } from '@/calendarDisplay';
import { formatCalendarWhen } from '@/calendarTime';
import { navigateAppView } from '@/appNavigation';
import { isMultiChartsWindow, openFullJournalFromCharts } from '@/multiChartsWindow';
import { upcomingTodayEvents } from '../server/economicCalendar.ts';
import { useEconomicCalendar } from '@/useEconomicCalendar';
import { usePreferences } from '@/PreferencesContext';

function kindLabel(kind: string, t: (key: string) => string): string {
  if (kind === 'rate') return t('calendar.kindRate');
  if (kind === 'cpi') return t('calendar.kindCpi');
  if (kind === 'nfp') return t('calendar.kindNfp');
  return t('calendar.kindHigh');
}

export default function TodayEventsStrip() {
  const { t, preferences } = usePreferences();
  const { events } = useEconomicCalendar(true);
  const upcoming = upcomingTodayEvents(events, new Date(), 5);
  const locale = preferences.locale;

  function handleOpen() {
    if (isMultiChartsWindow()) {
      void openFullJournalFromCharts();
      return;
    }
    navigateAppView('calendar');
  }

  return (
    <button
      type="button"
      onClick={handleOpen}
      className="today-events-strip flex w-full shrink-0 items-center gap-2 overflow-x-auto border-b border-ink-800 bg-ink-950 px-3 py-1.5 text-left transition hover:bg-ink-900"
      aria-label={t('calendar.stripLabel')}
    >
      <CalendarDays size={14} className="shrink-0 text-accent" />
      <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-ink-400">
        {t('calendar.today')}
      </span>
      {upcoming.length === 0 ? (
        <span className="text-[11px] text-ink-500">{t('calendar.stripEmpty')}</span>
      ) : (
        upcoming.map((event) => {
          const when = formatCalendarWhen(event.at, preferences.locale);
          return (
          <span
            key={event.id}
            className={`flex shrink-0 items-center gap-1.5 rounded border border-ink-800 bg-ink-900 px-2 py-0.5 ${when.past ? 'opacity-50' : ''}`}
          >
            <span className="font-mono text-[11px] tabular-nums text-ink-200">
              {when.localTime}
            </span>
            <span className="text-[10px] text-ink-500">{when.offset}</span>
            <span className="text-[10px] font-semibold uppercase text-accent">
              {kindLabel(event.kind, t)}
            </span>
            <span className="max-w-[10rem] truncate text-[11px] text-ink-100">
              {calendarCountryLabel(event.country, locale)} ·{' '}
              {calendarEventTitle(event.title, locale)}
            </span>
          </span>
          );
        })
      )}
    </button>
  );
}
