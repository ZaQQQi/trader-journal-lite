import type { WeeklyReviewSummary } from '@/analytics/weeklyReview';
import { formatWeeklyReviewWeekLabel } from '@/analytics/weeklyReview';

const ADDRESS_RE = /0x[a-fA-F0-9]{40}/g;

function stripSecrets(text: string): string {
  return text.replace(ADDRESS_RE, '0x…');
}

function money(value: number): string {
  return value.toFixed(2);
}

function pct(value: number | null): string {
  return value == null ? '—' : `${value.toFixed(1)}%`;
}

function signedMoney(value: number | null): string {
  if (value == null) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${money(value)}`;
}

export function buildWeeklyReviewMarkdown(
  summary: WeeklyReviewSummary,
  locale: string,
  labels: {
    title: string;
    weekCurrent: string;
    weekPrevious: string;
    trades: string;
    winRate: string;
    totalPnl: string;
    profitFactor: string;
    best: string;
    worst: string;
    byCoin: string;
    byDay: string;
    delta: string;
    dow: Record<string, string>;
  },
): string {
  const weekLabel = summary.week === 'current' ? labels.weekCurrent : labels.weekPrevious;
  const range = formatWeeklyReviewWeekLabel(summary, locale);
  const lines: string[] = [
    `## ${stripSecrets(labels.title)} — ${weekLabel}`,
    `_${range} (${summary.timeZone})_`,
    '',
    `- **${labels.trades}:** ${summary.closedCount}`,
    `- **${labels.winRate}:** ${pct(summary.winRate)}`,
    `- **${labels.totalPnl}:** ${signedMoney(summary.totalPnl)}`,
    `- **${labels.profitFactor}:** ${
      summary.profitFactor == null ? '—' : summary.profitFactor.toFixed(2)
    }`,
  ];

  if (summary.bestTrade) {
    lines.push(
      `- **${labels.best}:** ${summary.bestTrade.asset} ${signedMoney(summary.bestTrade.pnl)}`,
    );
  }
  if (summary.worstTrade) {
    lines.push(
      `- **${labels.worst}:** ${summary.worstTrade.asset} ${signedMoney(summary.worstTrade.pnl)}`,
    );
  }

  lines.push('', `### ${labels.delta}`, '');
  lines.push(
    `- ${labels.trades}: ${
      summary.deltaVsPrevious.closedCount == null
        ? '—'
        : `${summary.deltaVsPrevious.closedCount >= 0 ? '+' : ''}${summary.deltaVsPrevious.closedCount}`
    }`,
    `- ${labels.winRate}: ${
      summary.deltaVsPrevious.winRate == null
        ? '—'
        : `${summary.deltaVsPrevious.winRate >= 0 ? '+' : ''}${summary.deltaVsPrevious.winRate.toFixed(1)} pp`
    }`,
    `- ${labels.totalPnl}: ${signedMoney(summary.deltaVsPrevious.totalPnl)}`,
    `- ${labels.profitFactor}: ${
      summary.deltaVsPrevious.profitFactor == null
        ? '—'
        : `${summary.deltaVsPrevious.profitFactor >= 0 ? '+' : ''}${summary.deltaVsPrevious.profitFactor.toFixed(2)}`
    }`,
  );

  if (summary.byCoin.length > 0) {
    lines.push('', `### ${labels.byCoin}`, '');
    for (const row of summary.byCoin.slice(0, 12)) {
      lines.push(`- ${row.asset}: ${row.trades} · ${signedMoney(row.pnl)}`);
    }
  }

  lines.push('', `### ${labels.byDay}`, '');
  for (const row of summary.byDay) {
    if (row.trades === 0 && row.pnl === 0) continue;
    const day = labels.dow[row.key] ?? row.key;
    lines.push(`- ${day}: ${row.trades} · ${signedMoney(row.pnl)}`);
  }

  return stripSecrets(lines.join('\n'));
}