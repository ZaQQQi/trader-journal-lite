import { useMemo, useState } from 'react';
import { CalendarDays, RefreshCw } from 'lucide-react';
import { calendarCountryLabel, calendarEventTitle } from '@/calendarDisplay';
import { formatCalendarWhen } from '@/calendarTime';
import { eventsForLocalDay } from '../server/economicCalendar.ts';
import { earningsSymbolsFromJournal } from '@/calendarSymbols';
import { useAppData } from '@/AppDataContext';
import { useEconomicCalendar } from '@/useEconomicCalendar';
import { useEarningsCalendar } from '@/useEarningsCalendar';
import { usePreferences } from '@/PreferencesContext';

type Tab = 'today' | 'week' | 'earnings';

function kindLabel(kind: string, t: (key: string) => string): string {
  if (kind === 'rate') return t('calendar.kindRate');
  if (kind === 'cpi') return t('calendar.kindCpi');
  if (kind === 'nfp') return t('calendar.kindNfp');
  return t('calendar.kindHigh');
}

export default function CalendarView() {
  const { t, preferences } = usePreferences();
  const { trades } = useAppData();
  const [tab, setTab] = useState<Tab>('today');
  const { events, loading, error, stale, cachedAt, refresh } = useEconomicCalendar(true);
  const symbols = useMemo(() => earningsSymbolsFromJournal(trades), [trades]);
  const earnings = useEarningsCalendar(symbols, tab === 'earnings' || symbols.length > 0);

  const today = useMemo(() => eventsForLocalDay(events), [events]);
  const rows = tab === 'today' ? today : events;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['today', t('calendar.today')],
            ['week', t('calendar.week')],
            ['earnings', t('calendar.earnings')],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`fluent-focus rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              tab === id
                ? 'border-accent/40 bg-accent/10 text-accent'
                : 'border-ink-800 text-ink-400 hover:border-ink-600 hover:text-ink-200'
            }`}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            void refresh();
            void earnings.refresh();
          }}
          className="fluent-focus ml-auto inline-flex items-center gap-1.5 rounded-lg border border-ink-800 px-3 py-1.5 text-xs text-ink-300 hover:border-accent/30"
        >
          <RefreshCw size={13} className={loading || earnings.loading ? 'animate-spin' : ''} />
          {t('calendar.refresh')}
        </button>
      </div>

      <p className="text-xs text-ink-500">{t('calendar.hint')}</p>
      {stale && cachedAt ? (
        <p className="text-xs text-ink-500">
          {t('calendar.stale', {
            time: new Date(cachedAt).toLocaleString(preferences.locale === 'ru' ? 'ru-RU' : 'en-US'),
          })}
        </p>
      ) : null}

      {tab !== 'earnings' ? (
        <>
          {error ? <p className="text-xs text-danger">{error}</p> : null}
          {loading && rows.length === 0 ? (
            <p className="app-hint-sm">{t('calendar.loading')}</p>
          ) : rows.length === 0 ? (
            <p className="app-hint-sm">{t('calendar.empty')}</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-ink-800">
              <table className="w-full min-w-[40rem] text-left text-sm">
                <thead className="bg-ink-900 text-[11px] uppercase tracking-wide text-ink-500">
                  <tr>
                    <th className="px-3 py-2">{t('calendar.colWhen')}</th>
                    <th className="px-3 py-2">{t('calendar.colKind')}</th>
                    <th className="px-3 py-2">{t('calendar.colEvent')}</th>
                    <th className="px-3 py-2">{t('calendar.colActual')}</th>
                    <th className="px-3 py-2">{t('calendar.colForecast')}</th>
                    <th className="px-3 py-2">{t('calendar.colPrevious')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((event) => {
                    const when = formatCalendarWhen(event.at, preferences.locale);
                    return (
                    <tr
                      key={event.id}
                      className={`border-t border-ink-800 ${when.past ? 'opacity-50' : ''}`}
                    >
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-ink-200">
                        <div>
                          {when.localDate} {when.localTime}{' '}
                          <span className="text-ink-500">{when.offset}</span>
                          {when.past ? (
                            <span className="ml-1 text-[10px] uppercase text-ink-500">
                              {t('calendar.past')}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[10px] text-ink-500">{when.utcTime} UTC</div>
                      </td>
                      <td className="px-3 py-2">
                        <span className="rounded bg-accent/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-accent">
                          {kindLabel(event.kind, t)}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-ink-100">
                        <span className="mr-2 text-ink-500">
                          {calendarCountryLabel(event.country, preferences.locale)}
                        </span>
                        {calendarEventTitle(event.title, preferences.locale)}
                      </td>
                      <td className="px-3 py-2 font-mono text-xs">{event.actual || '—'}</td>
                      <td className="px-3 py-2 font-mono text-xs text-ink-400">
                        {event.forecast || '—'}
                      </td>
                      <td className="px-3 py-2 font-mono text-xs text-ink-500">
                        {event.previous || '—'}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <>
          {earnings.error ? <p className="text-xs text-danger">{earnings.error}</p> : null}
          {symbols.length === 0 ? (
            <p className="app-hint-sm">{t('calendar.earningsEmptySymbols')}</p>
          ) : earnings.loading && earnings.events.length === 0 ? (
            <p className="app-hint-sm">{t('calendar.loading')}</p>
          ) : earnings.events.length === 0 ? (
            <p className="app-hint-sm">{t('calendar.earningsEmpty')}</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-ink-800">
              <table className="w-full min-w-[28rem] text-left text-sm">
                <thead className="bg-ink-900 text-[11px] uppercase tracking-wide text-ink-500">
                  <tr>
                    <th className="px-3 py-2">{t('calendar.colSymbol')}</th>
                    <th className="px-3 py-2">{t('calendar.colWhen')}</th>
                    <th className="px-3 py-2">{t('calendar.colEps')}</th>
                  </tr>
                </thead>
                <tbody>
                  {earnings.events.map((row) => (
                    <tr key={row.symbol} className="border-t border-ink-800">
                      <td className="px-3 py-2 font-medium text-ink-100">{row.symbol}</td>
                      <td className="px-3 py-2 font-mono text-xs">
                        {(() => {
                          const when = formatCalendarWhen(row.at, preferences.locale);
                          return (
                            <>
                              <div>
                                {when.localDate} {when.localTime}{' '}
                                <span className="text-ink-500">{when.offset}</span>
                              </div>
                              <div className="text-[10px] text-ink-500">{when.utcTime} UTC</div>
                            </>
                          );
                        })()}
                      </td>
                      <td className="px-3 py-2 font-mono text-xs">{row.epsEstimate || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <p className="flex items-center gap-1.5 text-[11px] text-ink-600">
        <CalendarDays size={12} />
        {t('calendar.source')}
      </p>
    </section>
  );
}
