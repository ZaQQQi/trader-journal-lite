import type { HlWalletPosition } from '@/hyperliquidApi';

export type TradingRiskLevel = 'low' | 'medium' | 'high';
export type GoPlusAmlFlag =
  | 'blacklist_doubt'
  | 'gas_abuse'
  | 'fake_kyc'
  | 'fake_standard_interface'
  | 'reinit'
  | 'sanctioned'
  | 'money_laundering'
  | 'mixer'
  | 'phishing_activities'
  | 'stealing_attack'
  | 'darkweb_transactions'
  | 'cybercrime'
  | 'financial_crime'
  | 'blackmail_activities'
  | 'honeypot_related_address'
  | 'fake_token'
  | 'malicious_mining_activities';

export type GoPlusAmlAssessment = {
  status: 'clean' | 'suspicious' | 'dirty' | 'unavailable';
  flags: GoPlusAmlFlag[];
};

const SUSPICIOUS_FLAGS = [
  'blacklist_doubt',
  'gas_abuse',
  'fake_kyc',
  'fake_standard_interface',
  'reinit',
] as const satisfies readonly GoPlusAmlFlag[];

const DIRTY_FLAGS = [
  'sanctioned',
  'money_laundering',
  'mixer',
  'phishing_activities',
  'stealing_attack',
  'darkweb_transactions',
  'cybercrime',
  'financial_crime',
  'blackmail_activities',
  'honeypot_related_address',
  'fake_token',
  'malicious_mining_activities',
] as const satisfies readonly GoPlusAmlFlag[];

const GO_PLUS_TIMEOUT_MS = 8_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isFlagged(value: unknown): boolean {
  return value === '1' || value === 1 || value === true;
}

export function mapGoPlusAmlFlags(payload: unknown, address: string): GoPlusAmlAssessment {
  if (!isRecord(payload) || (payload.code !== 1 && payload.code !== '1')) {
    return { status: 'unavailable', flags: [] };
  }
  if (!isRecord(payload.result)) return { status: 'unavailable', flags: [] };

  const knownFlags = [...DIRTY_FLAGS, ...SUSPICIOUS_FLAGS];
  const hasKnownFlag = (data: Record<string, unknown>) =>
    knownFlags.some((flag) => Object.prototype.hasOwnProperty.call(data, flag));
  const entry = Object.entries(payload.result).find(
    ([key]) => key.toLowerCase() === address.toLowerCase(),
  );
  const data = hasKnownFlag(payload.result)
    ? payload.result
    : entry && isRecord(entry[1]) ? entry[1] : null;
  if (!data || !hasKnownFlag(data)) return { status: 'unavailable', flags: [] };

  const flags = knownFlags.filter((flag) => isFlagged(data[flag]));
  if (flags.some((flag) => (DIRTY_FLAGS as readonly string[]).includes(flag))) {
    return { status: 'dirty', flags };
  }
  if (flags.length > 0) return { status: 'suspicious', flags };
  return { status: 'clean', flags: [] };
}

export async function fetchGoPlusAddressSecurity(
  address: string,
  signal?: AbortSignal,
): Promise<GoPlusAmlAssessment> {
  const controller = new AbortController();
  const abortWithParent = () => controller.abort();
  if (signal?.aborted) throw new Error('GoPlus request aborted');
  signal?.addEventListener('abort', abortWithParent, { once: true });
  const timer = setTimeout(() => controller.abort(), GO_PLUS_TIMEOUT_MS);

  try {
    const response = await fetch(
      `https://api.gopluslabs.io/api/v1/address_security/${encodeURIComponent(address)}?chain_id=1`,
      { signal: controller.signal, headers: { Accept: 'application/json' } },
    );
    if (!response.ok) return { status: 'unavailable', flags: [] };
    const payload: unknown = await response.json();
    return mapGoPlusAmlFlags(payload, address);
  } catch (error) {
    if (signal?.aborted) throw error;
    return { status: 'unavailable', flags: [] };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abortWithParent);
  }
}

type LiquidationPosition = Pick<
  HlWalletPosition,
  'side' | 'size' | 'entryPrice' | 'markPrice' | 'unrealizedPnl' | 'liquidationPrice'
>;

export function getLiquidationDistancePercent(position: LiquidationPosition): number | null {
  const liquidationPrice = position.liquidationPrice;
  if (!(liquidationPrice != null && Number.isFinite(liquidationPrice) && liquidationPrice > 0)) {
    return null;
  }

  let markPrice = position.markPrice;
  if (!(markPrice != null && Number.isFinite(markPrice) && markPrice > 0)) {
    if (
      !(position.entryPrice > 0) ||
      !(position.size > 0) ||
      !Number.isFinite(position.unrealizedPnl)
    ) {
      return null;
    }
    markPrice =
      position.entryPrice +
      (position.side === 'long' ? 1 : -1) * (position.unrealizedPnl / position.size);
  }
  if (!(markPrice > 0) || !Number.isFinite(markPrice)) return null;

  const distance =
    position.side === 'long'
      ? ((markPrice - liquidationPrice) / markPrice) * 100
      : ((liquidationPrice - markPrice) / markPrice) * 100;
  return Number.isFinite(distance) ? distance : null;
}

export function getMinimumLiquidationDistancePercent(
  positions: LiquidationPosition[],
): number | null {
  const distances = positions
    .map(getLiquidationDistancePercent)
    .filter((distance): distance is number => distance != null);
  return distances.length > 0 ? Math.min(...distances) : null;
}

export function resolveTradingRisk(
  marginLoadPercent: number,
  minimumLiquidationDistancePercent: number | null,
): TradingRiskLevel {
  const margin = Number.isFinite(marginLoadPercent) ? marginLoadPercent : 0;
  const distance = minimumLiquidationDistancePercent;
  if (margin >= 75 || (distance != null && distance <= 5)) return 'high';
  if (margin >= 50 || (distance != null && distance <= 10)) return 'medium';
  return 'low';
}
