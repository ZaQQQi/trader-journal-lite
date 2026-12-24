import { useEffect, useRef } from 'react';
import { GOALS_LIMITS_TZ } from '@/goalsLimitsTypes';
import { buildPortfolioRiskAggregate } from '@/portfolioRisk/portfolioRiskAggregate';
import type { PortfolioRiskTelemetry } from '@/portfolioRisk/portfolioRiskTypes';
import { postPortfolioRiskTelemetry } from '@/portfolioRiskTelemetryApi';
import type { Trade } from '@/types';
import type { JournalLiveData } from '@/useJournalLivePositions';

export function usePortfolioRiskTelemetrySync(
  enabled: boolean,
  live: JournalLiveData,
  trades: readonly Trade[],
): void {
  const lastRef = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled || !live.hasSource) return;
    if (live.hlError && live.asterError) return;
    const aggregate = buildPortfolioRiskAggregate({
      hlPositions: live.hlPositions,
      asterPositions: live.asterPositions,
      hlBalances: live.hlBalances,
      asterBalances: live.asterBalances,
      trades,
      timeZone: GOALS_LIMITS_TZ,
      now: live.lastUpdated ?? new Date(),
    });
    const payload: PortfolioRiskTelemetry = {
      ...aggregate,
      updatedAt: new Date().toISOString(),
    };
    const serialized = JSON.stringify(payload);
    if (lastRef.current === serialized) return;
    lastRef.current = serialized;
    void postPortfolioRiskTelemetry(payload);
  }, [
    enabled,
    live.hasSource,
    live.hlError,
    live.asterError,
    live.hlPositions,
    live.asterPositions,
    live.hlBalances,
    live.asterBalances,
    live.lastUpdated,
    trades,
  ]);
}