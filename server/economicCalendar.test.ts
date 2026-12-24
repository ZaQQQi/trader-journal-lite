import { describe, expect, it } from 'vitest';
import {
  classifyCalendarEvent,
  isPriorityCalendarEvent,
  parseFfCalendar,
  eventsForLocalDay,
  mergeInvestingActuals,
  eventsFromInvestingRows,
} from './economicCalendar.ts';
import { parseInvestingCalendarHtml } from './investingCalendar.ts';

describe('economic calendar filters', () => {
  it('always keeps BoJ / FOMC rate decisions', () => {
    expect(classifyCalendarEvent('BOJ Policy Rate')).toBe('rate');
    expect(
      isPriorityCalendarEvent({ title: 'BOJ Policy Rate', country: 'JPY', impact: 'medium' }),
    ).toBe(true);
    expect(
      isPriorityCalendarEvent({ title: 'Federal Funds Rate', country: 'USD', impact: 'high' }),
    ).toBe(true);
  });

  it('keeps medium speeches but does not classify them as rate decisions', () => {
    expect(classifyCalendarEvent('FOMC Member Bowman Speaks')).toBe('other');
    expect(
      isPriorityCalendarEvent({ title: 'FOMC Member Bowman Speaks', country: 'USD', impact: 'medium' }),
    ).toBe(true);
    expect(
      isPriorityCalendarEvent({ title: 'FOMC Member Bowman Speaks', country: 'USD', impact: 'low' }),
    ).toBe(false);
  });

  it('keeps major CPI and NFP even if not tagged high', () => {
    expect(isPriorityCalendarEvent({ title: 'CPI y/y', country: 'GBP', impact: 'medium' })).toBe(true);
    expect(isPriorityCalendarEvent({ title: 'Non-Farm Employment Change', country: 'USD', impact: 'medium' })).toBe(
      true,
    );
  });

  it('drops low-impact filler and CFTC noise', () => {
    expect(
      isPriorityCalendarEvent({ title: 'Building Permits', country: 'USD', impact: 'low' }),
    ).toBe(false);
    expect(
      isPriorityCalendarEvent({
        title: 'CFTC JPY speculative net positions',
        country: 'JPY',
        impact: 'medium',
      }),
    ).toBe(false);
  });

  it('parses FF rows and keeps BoJ', () => {
    const events = parseFfCalendar([
      {
        title: 'BOJ Policy Rate',
        country: 'JPY',
        date: '2026-09-17T22:30:00-04:00',
        impact: 'High',
        forecast: '<1.25%',
        previous: '<1.00%',
        actual: '',
      },
      {
        title: 'German PPI m/m',
        country: 'EUR',
        date: '2026-09-18T02:00:00-04:00',
        impact: 'Low',
        forecast: '0.6%',
        previous: '1.1%',
      },
    ]);
    expect(events).toHaveLength(1);
    expect(events[0]?.title).toBe('BOJ Policy Rate');
    expect(events[0]?.kind).toBe('rate');
  });

  it('filters local day', () => {
    const now = new Date();
    const events = parseFfCalendar([
      {
        title: 'Federal Funds Rate',
        country: 'USD',
        date: now.toISOString(),
        impact: 'High',
        forecast: '4.00%',
        previous: '3.75%',
      },
    ]);
    expect(eventsForLocalDay(events, now)).toHaveLength(1);
  });

  it('fills CPI actual from Investing without mixing other CPI prints', () => {
    const events = parseFfCalendar([
      {
        title: 'National Core CPI y/y',
        country: 'JPY',
        date: '2026-09-17T23:30:00.000Z',
        impact: 'Low',
        forecast: '1.8%',
        previous: '1.8%',
        actual: '',
      },
    ]);
    const html = `
      <tr id="eventRowId_1" class="js-event-item" data-event-datetime="2026/09/17 23:30:00">
        <td></td><td><span></span> JPY</td><td></td>
        <td class="left event"><a href="/economic-calendar/tokyo-cpi-1">Tokyo CPI (YoY) (Aug)</a></td>
        <td id="eventActual_1">1.9%</td>
        <td id="eventForecast_1"></td>
        <td id="eventPrevious_1">1.9%</td>
      </tr>
      <tr id="eventRowId_2" class="js-event-item" data-event-datetime="2026/09/17 23:30:00">
        <td></td><td><span></span> JPY</td><td></td>
        <td class="left event"><a href="/economic-calendar/national-core-cpi-344">National Core CPI (YoY) (Aug)</a></td>
        <td id="eventActual_2">1.7%</td>
        <td id="eventForecast_2">1.8%</td>
        <td id="eventPrevious_2">1.8%</td>
      </tr>`;
    const merged = mergeInvestingActuals(events, parseInvestingCalendarHtml(html));
    expect(merged[0]?.actual).toBe('1.7%');
  });

  it('builds priority events from Investing when FF is empty', () => {
    const events = eventsFromInvestingRows([
      {
        title: 'National Core CPI (YoY) (Aug)',
        country: 'JPY',
        at: '2026-09-17T23:30:00.000Z',
        impact: 'medium',
        actual: '1.7%',
        forecast: '1.8%',
        previous: '1.8%',
      },
      {
        title: 'Retail Sales (MoM) (Aug)',
        country: 'GBP',
        at: '2026-09-18T06:00:00.000Z',
        impact: 'medium',
        actual: '0.5%',
        forecast: '-0.2%',
        previous: '-0.5%',
      },
      {
        title: 'Building Permits',
        country: 'USD',
        at: '2026-09-18T12:00:00.000Z',
        impact: 'low',
        actual: '',
        forecast: '',
        previous: '',
      },
    ]);
    expect(events).toHaveLength(2);
    expect(events.map((e) => e.title)).toEqual([
      'National Core CPI (YoY) (Aug)',
      'Retail Sales (MoM) (Aug)',
    ]);
  });

  it('maps BOJ Policy Rate to Interest Rate Decision actual, not statement', () => {
    const events = parseFfCalendar([
      {
        title: 'BOJ Policy Rate',
        country: 'JPY',
        date: '2026-09-18T02:54:00.000Z',
        impact: 'High',
        forecast: '<1.25%',
        previous: '<1.00%',
        actual: '',
      },
      {
        title: 'Monetary Policy Statement',
        country: 'JPY',
        date: '2026-09-18T02:54:00.000Z',
        impact: 'High',
        forecast: '',
        previous: '',
        actual: '',
      },
    ]);
    const html = `
      <tr id="eventRowId_1" class="js-event-item" data-event-datetime="2026/09/18 02:30:00">
        <td></td><td><span></span> JPY</td><td></td>
        <td class="left event"><a href="/economic-calendar/boj-monetary-policy-statement-1669">BoJ Monetary Policy Statement</a></td>
        <td id="eventActual_1">&nbsp;</td>
        <td id="eventForecast_1">&nbsp;</td>
        <td id="eventPrevious_1">&nbsp;</td>
      </tr>
      <tr id="eventRowId_2" class="js-event-item" data-event-datetime="2026/09/18 03:00:00">
        <td></td><td><span></span> JPY</td><td></td>
        <td class="left event"><a href="/economic-calendar/interest-rate-decision-165">BoJ Interest Rate Decision</a></td>
        <td id="eventActual_2">1.25%</td>
        <td id="eventForecast_2">1.25%</td>
        <td id="eventPrevious_2">1.00%</td>
      </tr>`;
    const merged = mergeInvestingActuals(events, parseInvestingCalendarHtml(html));
    expect(merged.find((e) => e.title === 'BOJ Policy Rate')?.actual).toBe('1.25%');
    expect(merged.find((e) => e.title === 'Monetary Policy Statement')?.actual).toBe('');
  });
});
