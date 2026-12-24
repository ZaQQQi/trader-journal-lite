import { apiMutate } from '@/apiClient';
import type { PortfolioRiskTelemetry } from '@/portfolioRisk/portfolioRiskTypes';

export async function postPortfolioRiskTelemetry(payload: PortfolioRiskTelemetry): Promise<void> {
  try {
    await apiMutate('/api/portfolio-risk/telemetry', JSON.stringify(payload), 'POST');
  } catch {
    /* offline */
  }
}