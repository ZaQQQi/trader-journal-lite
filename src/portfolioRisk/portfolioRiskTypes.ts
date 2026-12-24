import type { TelegramBotConfig } from '../priceAlertTypes.ts';

export type PortfolioRiskStatusLevel = 'ok' | 'warning' | 'violation';

export type PortfolioRiskViolationKind =
  | 'leverage'
  | 'concentration'
  | 'liquidationDistance'
  | 'dailyDrawdown';

export type PortfolioRiskDailyDrawdownMode = 'usd' | 'percent';

export type PortfolioRiskThresholds = {
  maxTotalLeverage: number | null;
  maxCoinConcentrationPct: number | null;
  minLiquidationDistancePct: number | null;
  dailyDrawdownValue: number | null;
  dailyDrawdownMode: PortfolioRiskDailyDrawdownMode;
};

export type PortfolioRiskTelegramConfig = {
  enabled: boolean;
  botId: string;
  cooldownMinutes: number;
  /** ISO until per cooldown key — persisted server-side. */
  cooldownUntil: Record<string, string>;
};

export type PortfolioRiskConfig = PortfolioRiskThresholds & PortfolioRiskTelegramConfig;

export type PortfolioRiskCoinConcentration = {
  asset: string;
  notionalUsd: number;
  pct: number;
};

export type PortfolioRiskAggregate = {
  totalEquityUsd: number;
  totalNotionalUsd: number;
  effectiveLeverage: number | null;
  totalUnrealizedPnlUsd: number;
  dailyPnlUsd: number;
  minLiquidationDistancePct: number | null;
  coinConcentration: PortfolioRiskCoinConcentration[];
  positionsCount: number;
  walletCount: number;
};

export type PortfolioRiskViolation = {
  kind: PortfolioRiskViolationKind;
  level: 'warning' | 'violation';
  asset?: string;
  messageKey: string;
  detail: Record<string, string | number>;
};

export type PortfolioRiskEvaluation = {
  status: PortfolioRiskStatusLevel;
  violations: PortfolioRiskViolation[];
  aggregate: PortfolioRiskAggregate;
};

export type PortfolioRiskTelemetry = PortfolioRiskAggregate & {
  updatedAt: string;
};

export const DEFAULT_PORTFOLIO_RISK_CONFIG: PortfolioRiskConfig = {
  maxTotalLeverage: 5,
  maxCoinConcentrationPct: 40,
  minLiquidationDistancePct: 10,
  dailyDrawdownValue: 500,
  dailyDrawdownMode: 'usd',
  enabled: false,
  botId: '',
  cooldownMinutes: 30,
  cooldownUntil: {},
};

const ETH_RE = /0x[0-9a-fA-F]{40}\b/g;

function stripEth(text: string): string {
  return text.replace(ETH_RE, '').trim();
}

function normalizeOptionalPositive(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = typeof value === 'number' ? value : parseFloat(String(value));
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

export function parsePortfolioRiskConfig(raw: string): PortfolioRiskConfig {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ...DEFAULT_PORTFOLIO_RISK_CONFIG, cooldownUntil: {} };
  }
  const o = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  const mode = o.dailyDrawdownMode === 'percent' ? 'percent' : 'usd';
  const cooldownUntil: Record<string, string> = {};
  if (o.cooldownUntil && typeof o.cooldownUntil === 'object') {
    for (const [key, until] of Object.entries(o.cooldownUntil as Record<string, unknown>)) {
      if (typeof until === 'string' && until.trim()) cooldownUntil[stripEth(key)] = until;
    }
  }
  return {
    maxTotalLeverage: normalizeOptionalPositive(o.maxTotalLeverage),
    maxCoinConcentrationPct: normalizeOptionalPositive(o.maxCoinConcentrationPct),
    minLiquidationDistancePct: normalizeOptionalPositive(o.minLiquidationDistancePct),
    dailyDrawdownValue: normalizeOptionalPositive(o.dailyDrawdownValue),
    dailyDrawdownMode: mode,
    enabled: o.enabled === true,
    botId: typeof o.botId === 'string' ? o.botId.trim() : '',
    cooldownMinutes:
      typeof o.cooldownMinutes === 'number' && o.cooldownMinutes >= 0
        ? Math.min(24 * 60, Math.floor(o.cooldownMinutes))
        : DEFAULT_PORTFOLIO_RISK_CONFIG.cooldownMinutes,
    cooldownUntil,
  };
}

export function preparePortfolioRiskConfigBeforeSave(config: PortfolioRiskConfig): PortfolioRiskConfig {
  return {
    ...config,
    botId: config.botId.trim(),
    cooldownUntil: { ...config.cooldownUntil },
  };
}

/** Client → API: never overwrite server-side TG cooldown state. */
export function preparePortfolioRiskConfigForApiSync(
  config: PortfolioRiskConfig,
): PortfolioRiskConfig {
  const prepared = preparePortfolioRiskConfigBeforeSave(config);
  return { ...prepared, cooldownUntil: {} };
}

export function portfolioRiskCooldownUntilEqual(
  a: Record<string, string>,
  b: Record<string, string>,
): boolean {
  const keysA = Object.keys(a).sort();
  const keysB = Object.keys(b).sort();
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i += 1) {
    if (keysA[i] !== keysB[i]) return false;
    if (a[keysA[i]!] !== b[keysB[i]!]) return false;
  }
  return true;
}

/** Keep cooldownUntil from durable server file when UI saves thresholds. */
export function mergePortfolioRiskPreserveServerCooldown(
  server: PortfolioRiskConfig,
  client: PortfolioRiskConfig,
): PortfolioRiskConfig {
  return preparePortfolioRiskConfigBeforeSave({
    ...client,
    cooldownUntil: { ...server.cooldownUntil },
  });
}

export function parsePortfolioRiskTelemetry(raw: string): PortfolioRiskTelemetry | null {
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (!o || typeof o.updatedAt !== 'string') return null;
    const coinConcentration = Array.isArray(o.coinConcentration)
      ? o.coinConcentration
          .map((row) => {
            if (!row || typeof row !== 'object') return null;
            const r = row as Record<string, unknown>;
            const asset = typeof r.asset === 'string' ? stripEth(r.asset) : '';
            const notionalUsd = typeof r.notionalUsd === 'number' ? r.notionalUsd : 0;
            const pct = typeof r.pct === 'number' ? r.pct : 0;
            if (!asset) return null;
            return { asset, notionalUsd, pct };
          })
          .filter((x): x is PortfolioRiskCoinConcentration => x != null)
      : [];
    return {
      updatedAt: o.updatedAt,
      totalEquityUsd: typeof o.totalEquityUsd === 'number' ? o.totalEquityUsd : 0,
      totalNotionalUsd: typeof o.totalNotionalUsd === 'number' ? o.totalNotionalUsd : 0,
      effectiveLeverage:
        typeof o.effectiveLeverage === 'number' && Number.isFinite(o.effectiveLeverage)
          ? o.effectiveLeverage
          : null,
      totalUnrealizedPnlUsd:
        typeof o.totalUnrealizedPnlUsd === 'number' ? o.totalUnrealizedPnlUsd : 0,
      dailyPnlUsd: typeof o.dailyPnlUsd === 'number' ? o.dailyPnlUsd : 0,
      minLiquidationDistancePct:
        typeof o.minLiquidationDistancePct === 'number' ? o.minLiquidationDistancePct : null,
      coinConcentration,
      positionsCount: typeof o.positionsCount === 'number' ? o.positionsCount : 0,
      walletCount: typeof o.walletCount === 'number' ? o.walletCount : 0,
    };
  } catch {
    return null;
  }
}

export function portfolioRiskCooldownKey(violation: PortfolioRiskViolation): string {
  if (violation.kind === 'concentration' && violation.asset) {
    return `concentration:${violation.asset.toUpperCase()}`;
  }
  return violation.kind;
}

export function portfolioRiskAlertBot(
  config: PortfolioRiskConfig,
  bots: TelegramBotConfig[],
): TelegramBotConfig | null {
  if (!config.enabled || !config.botId) return null;
  return bots.find((b) => b.id === config.botId) ?? null;
}