import type { PortfolioRiskConfig, PortfolioRiskViolation } from './portfolioRiskTypes.ts';
import { portfolioRiskCooldownKey } from './portfolioRiskTypes.ts';

export function portfolioRiskIsOnCooldown(
  config: PortfolioRiskConfig,
  violation: PortfolioRiskViolation,
  now: Date,
): boolean {
  if (config.cooldownMinutes <= 0) return false;
  const key = portfolioRiskCooldownKey(violation);
  const until = config.cooldownUntil[key];
  if (!until) return false;
  const ms = Date.parse(until);
  return Number.isFinite(ms) && ms > now.getTime();
}

export function portfolioRiskApplyCooldown(
  config: PortfolioRiskConfig,
  violation: PortfolioRiskViolation,
  now: Date,
): PortfolioRiskConfig {
  if (config.cooldownMinutes <= 0) return config;
  const key = portfolioRiskCooldownKey(violation);
  const until = new Date(now.getTime() + config.cooldownMinutes * 60_000);
  return {
    ...config,
    cooldownUntil: {
      ...config.cooldownUntil,
      [key]: until.toISOString(),
    },
  };
}

export function prunePortfolioRiskCooldowns(
  config: PortfolioRiskConfig,
  now: Date = new Date(),
): PortfolioRiskConfig {
  const nowMs = now.getTime();
  const next: Record<string, string> = {};
  for (const [key, until] of Object.entries(config.cooldownUntil) as Array<[string, string]>) {
    const ms = Date.parse(until);
    if (Number.isFinite(ms) && ms > nowMs) next[key] = until;
  }
  return { ...config, cooldownUntil: next };
}