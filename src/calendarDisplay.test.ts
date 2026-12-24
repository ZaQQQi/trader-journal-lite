import { describe, expect, it } from 'vitest';
import { calendarCountryLabel, calendarEventTitle } from './calendarDisplay.ts';

describe('calendarDisplay', () => {
  it('translates BoJ and CPI titles', () => {
    expect(calendarEventTitle('BOJ Policy Rate', 'ru')).toBe('Ставка Банка Японии');
    expect(calendarEventTitle('National Core CPI y/y', 'ru')).toBe('Базовый ИПЦ г/г');
    expect(calendarEventTitle('Monetary Policy Statement', 'ru')).toBe('Заявление по ДКП');
    expect(calendarEventTitle('BOJ Press Conference', 'ru')).toBe('Пресс-конференция Банка Японии');
  });

  it('leaves english locale unchanged', () => {
    expect(calendarEventTitle('BOJ Policy Rate', 'en')).toBe('BOJ Policy Rate');
    expect(calendarCountryLabel('JPY', 'en')).toBe('JPY');
  });

  it('maps country codes', () => {
    expect(calendarCountryLabel('JPY', 'ru')).toBe('Япония');
    expect(calendarCountryLabel('USD', 'ru')).toBe('США');
  });
});
