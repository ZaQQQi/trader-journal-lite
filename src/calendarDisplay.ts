const TITLE_RU: Record<string, string> = {
  'boj policy rate': 'Ставка Банка Японии',
  'boj interest rate decision': 'Ставка Банка Японии',
  'boj press conference': 'Пресс-конференция Банка Японии',
  'boj monetary policy statement': 'Заявление по ДКП',
  'monetary policy statement': 'Заявление по ДКП',
  'monetary policy summary': 'Обзор ДКП',
  'national core cpi y/y': 'Базовый ИПЦ г/г',
  'national core cpi (yoy)': 'Базовый ИПЦ г/г',
  'core cpi y/y': 'Базовый ИПЦ г/г',
  'core cpi m/m': 'Базовый ИПЦ м/м',
  'cpi y/y': 'ИПЦ г/г',
  'cpi m/m': 'ИПЦ м/м',
  'federal funds rate': 'Ставка ФРС',
  'fomc statement': 'Заявление FOMC',
  'fomc press conference': 'Пресс-конференция FOMC',
  'interest rate decision': 'Решение по ставке',
  'official bank rate': 'Ключевая ставка',
  'bank rate': 'Ставка центробанка',
  'non-farm employment change': 'Занятость nonfarm',
  'nonfarm payrolls': 'Занятость nonfarm',
  'unemployment rate': 'Безработица',
  'average hourly earnings m/m': 'Средняя зарплата м/м',
};

const COUNTRY_RU: Record<string, string> = {
  USD: 'США',
  JPY: 'Япония',
  EUR: 'еврозона',
  GBP: 'Британия',
  CHF: 'Швейцария',
  CAD: 'Канада',
  AUD: 'Австралия',
  NZD: 'Н. Зеландия',
  CNY: 'Китай',
};

const PHRASE_RU: Array<[RegExp, string]> = [
  [/non-farm employment change/gi, 'занятость nonfarm'],
  [/nonfarm payrolls/gi, 'занятость nonfarm'],
  [/interest rate decision/gi, 'решение по ставке'],
  [/monetary policy statement/gi, 'заявление по ДКП'],
  [/press conference/gi, 'пресс-конференция'],
  [/policy rate/gi, 'ставка'],
  [/federal funds rate/gi, 'ставка ФРС'],
  [/unemployment rate/gi, 'безработица'],
  [/national core cpi/gi, 'базовый ИПЦ'],
  [/core retail sales/gi, 'розничные продажи без топлива'],
  [/retail sales/gi, 'розничные продажи'],
  [/industrial production/gi, 'промпроизводство'],
  [/capacity utilization/gi, 'загрузка мощностей'],
  [/current account/gi, 'платёжный баланс'],
  [/leading index/gi, 'опережающий индекс'],
  [/core cpi/gi, 'базовый ИПЦ'],
  [/\bcpi\b/gi, 'ИПЦ'],
  [/\bppi\b/gi, 'ИЦП'],
  [/\bfdi\b/gi, 'ПИИ'],
  [/\(yoy\)/gi, 'г/г'],
  [/\(mom\)/gi, 'м/м'],
  [/\byoy\b/gi, 'г/г'],
  [/\by\/y\b/gi, 'г/г'],
  [/\bmom\b/gi, 'м/м'],
  [/\bm\/m\b/gi, 'м/м'],
  [/\bq\/q\b/gi, 'кв/кв'],
  [/\bboj\b/gi, 'Банк Японии'],
  [/\becb\b/gi, 'ЕЦБ'],
  [/\bfomc\b/gi, 'FOMC'],
  [/\bgerman\b/gi, 'Германия'],
];

function capitalizeRu(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

export function calendarCountryLabel(country: string, locale: string): string {
  if (locale !== 'ru') return country;
  return COUNTRY_RU[country.toUpperCase()] ?? country;
}

export function calendarEventTitle(title: string, locale: string): string {
  const trimmed = title.trim();
  if (!trimmed || locale !== 'ru') return trimmed;
  const mapped = TITLE_RU[trimmed.toLowerCase()];
  if (mapped) return mapped;
  // Strip trailing month tags like "(Aug)" before phrase replace.
  let out = trimmed.replace(/\((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[^)]*\)/gi, '').trim();
  for (const [pattern, replacement] of PHRASE_RU) {
    out = out.replace(pattern, replacement);
  }
  return out === trimmed ? trimmed : capitalizeRu(out.replace(/\s+/g, ' ').trim());
}
