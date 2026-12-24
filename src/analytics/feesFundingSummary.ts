import { getTradePnl, isTradeClosed, type Trade } from '@/types';
import { tradeFees, tradeFunding } from '@/tradeFeeFunding';
import type { FeesFundingSummary } from '@/analytics/types';

function tradeHasFeeField(trade: Trade): boolean {
  return trade.fees != null || trade.fee != null;
}

function tradeHasFundingField(trade: Trade): boolean {
  return trade.funding != null || trade.fundingSinceOpen != null;
}

export function summarizeFeesFunding(
  trades: Trade[],
  options?: { unattributedFunding?: number },
): FeesFundingSummary {
  let totalFees = 0;
  let totalFunding = 0;
  let realizedPnl = 0;
  let hasData = false;

  for (const trade of trades) {
    if (isTradeClosed(trade)) realizedPnl += getTradePnl(trade).pnl;
    const feeField = tradeHasFeeField(trade);
    const fundingField = tradeHasFundingField(trade);
    if (feeField) totalFees += tradeFees(trade);
    if (fundingField) totalFunding += tradeFunding(trade);
    if (feeField || fundingField) hasData = true;
  }

  const unattributedFunding = options?.unattributedFunding ?? 0;
  if (Number.isFinite(unattributedFunding)) {
    totalFunding += unattributedFunding;
    if (unattributedFunding !== 0) hasData = true;
  }

  return { totalFees, totalFunding, realizedPnl, hasData };
}