export type InvestingCalendarRow = {
  title: string;
  country: string;
  at: string;
  impact: 'high' | 'medium' | 'low';
  actual: string;
  forecast: string;
  previous: string;
};

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(value: string): string {
  return decodeEntities(value.replace(/<[^>]+>/g, ' '));
}

function cellById(row: string, prefix: string): string {
  const match = row.match(new RegExp(`id="${prefix}_\\d+">([\\s\\S]*?)</td>`));
  return match ? stripTags(match[1] ?? '') : '';
}

function parseGmtDate(raw: string): string | null {
  const match = raw.trim().match(/^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const iso = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6] ?? '00'}Z`;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  return at.toISOString();
}

export function calendarTitleFingerprint(title: string): string {
  return title
    .toLowerCase()
    .replace(/\((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[^)]*\)/gi, ' ')
    .replace(/\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\b/gi, ' ')
    .replace(/\bpolicy rate\b/g, 'interest rate decision')
    .replace(/\bofficial bank rate\b/g, 'interest rate decision')
    .replace(/\bfederal funds rate\b/g, 'interest rate decision')
    .replace(/\bbank rate\b/g, 'interest rate decision')
    .replace(/\by\/y\b/g, 'yoy')
    .replace(/\bm\/m\b/g, 'mom')
    .replace(/\bq\/q\b/g, 'qoq')
    .replace(/\(yoy\)/g, 'yoy')
    .replace(/\(mom\)/g, 'mom')
    .replace(/[()]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function calendarTitleScore(a: string, b: string): number {
  const left = calendarTitleFingerprint(a).split(' ').filter(Boolean);
  const rightTokens = calendarTitleFingerprint(b).split(' ').filter(Boolean);
  const right = new Set(rightTokens);
  if (left.length === 0 || right.size === 0) return 0;
  let hits = 0;
  for (const token of left) {
    if (right.has(token)) hits += 1;
  }
  // Prefer rate-decision ↔ rate-decision over rate ↔ policy-statement.
  const leftIsRate = left.includes('interest') || left.includes('rate');
  const rightIsRate = rightTokens.includes('interest') || rightTokens.includes('rate');
  const leftIsStatement = left.includes('statement');
  const rightIsStatement = rightTokens.includes('statement');
  if (leftIsRate && rightIsRate && !leftIsStatement && !rightIsStatement) hits += 2;
  if (leftIsStatement && rightIsStatement) hits += 2;
  if (leftIsRate && rightIsStatement && !leftIsStatement) hits -= 2;
  if (leftIsStatement && rightIsRate && !rightIsStatement) hits -= 2;
  return hits;
}

function parseImpact(row: string): 'high' | 'medium' | 'low' {
  if (/data-img_key="bull3"|High Volatility Expected/i.test(row)) return 'high';
  if (/data-img_key="bull2"|Moderate Volatility Expected/i.test(row)) return 'medium';
  return 'low';
}

export function parseInvestingCalendarHtml(html: string): InvestingCalendarRow[] {
  const rows = html.match(/<tr id="eventRowId_[^"]+"[\s\S]*?<\/tr>/g) ?? [];
  const events: InvestingCalendarRow[] = [];
  for (const row of rows) {
    const dt = (row.match(/data-event-datetime="([^"]+)"/) ?? [])[1];
    const at = dt ? parseGmtDate(dt) : null;
    const title = stripTags((row.match(/<a href="\/economic-calendar\/[^"]+"[^>]*>([\s\S]*?)<\/a>/) ?? [])[1] ?? '');
    const country = (row.match(/<\/span>\s*([A-Z]{3})\s*</) ?? [])[1] ?? '';
    if (!at || !title || !country) continue;
    events.push({
      title,
      country,
      at,
      impact: parseImpact(row),
      actual: cellById(row, 'eventActual'),
      forecast: cellById(row, 'eventForecast'),
      previous: cellById(row, 'eventPrevious'),
    });
  }
  return events;
}
