import type { PortfolioRiskViolation } from './portfolioRiskTypes.ts';

const ETH_RE = /0x[0-9a-fA-F]{40}\b/g;

function sanitize(text: string): string {
  return text.replace(ETH_RE, '').trim();
}

export function formatPortfolioRiskTelegramAlert(violation: PortfolioRiskViolation): string {
  const d = violation.detail;
  switch (violation.kind) {
    case 'leverage':
      return sanitize(
        `⚠️ Контроль риска — плечо ${d.leverage}x выше лимита ${d.max}x`,
      );
    case 'concentration':
      return sanitize(
        `⚠️ Контроль риска — ${d.asset}: концентрация ${d.pct}% (лимит ${d.max}%)`,
      );
    case 'liquidationDistance':
      return sanitize(
        `⚠️ Контроль риска — до ликвидации ${d.distance}% (мин. ${d.min}%)`,
      );
    case 'dailyDrawdown':
      return sanitize(
        `⚠️ Контроль риска — дневной PnL ${d.pnl}$ (лимит просадки −${d.limit}$)`,
      );
    default:
      return '⚠️ Контроль риска — нарушение порога';
  }
}