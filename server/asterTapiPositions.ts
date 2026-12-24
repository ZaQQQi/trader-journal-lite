import type { AsterTapiBalanceResult, AsterTapiPositionRow } from './asterPublicBalance.ts';

function symbolToAsset(symbol: string): string {
  return symbol.replace(/USDT$/i, '').toUpperCase();
}

function parseNumericField(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function parsePositionSide(row: AsterTapiPositionRow): { side: 'long' | 'short'; size: number } | null {
  const amt = parseFloat(row.positionAmount ?? '0');
  if (!Number.isFinite(amt) || Math.abs(amt) <= 1e-10) return null;

  if (row.positionSide === 'LONG') return { side: 'long', size: Math.abs(amt) };
  if (row.positionSide === 'SHORT') return { side: 'short', size: Math.abs(amt) };
  return { side: amt > 0 ? 'long' : 'short', size: Math.abs(amt) };
}

export type AsterDigestPosition = {
  asset: string;
  side: 'long' | 'short';
  size: number;
  entryPrice: number;
  unrealizedPnl: number;
  margin?: number;
  markPrice?: number;
  leverage?: number;
};

export function parseAsterTapiOpenPositions(result: AsterTapiBalanceResult): AsterDigestPosition[] {
  const out: AsterDigestPosition[] = [];
  for (const group of result.positions ?? []) {
    for (const row of group.positions ?? []) {
      const parsed = parsePositionSide(row);
      if (!parsed) continue;

      const entryFromApi = parseFloat(row.entryPrice ?? '0');
      // Do not invent entry from mark/notional (Aster notional is mark×size).
      const entryPrice =
        Number.isFinite(entryFromApi) && entryFromApi > 0 ? entryFromApi : 0;

      const margin = parseNumericField(row.marginValue);
      const markRaw = parseFloat(row.markPrice ?? '0');
      const markPrice = Number.isFinite(markRaw) && markRaw > 0 ? markRaw : undefined;
      const lev = typeof row.leverage === 'number' ? row.leverage : parseFloat(String(row.leverage ?? ''));
      const leverage = Number.isFinite(lev) && lev > 0 ? lev : undefined;

      out.push({
        asset: symbolToAsset(row.symbol),
        side: parsed.side,
        size: parsed.size,
        entryPrice,
        unrealizedPnl: parseFloat(row.unrealizedProfit ?? '0') || 0,
        margin: margin > 0 ? margin : undefined,
        markPrice,
        leverage,
      });
    }
  }
  return out;
}
