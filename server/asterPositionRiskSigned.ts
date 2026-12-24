/**
 * Server-side Aster V3 `/fapi/v3/positionRisk` for Telegram trades JSON export.
 * Mirrors client `asterApi` / `asterPositionEnrich`: entry = average from positionRisk
 * (Aster already averages scale-ins); mark from markPrice. Never invents entry from mark.
 */
import { privateKeyToAccount } from 'viem/accounts';
import { forwardAsterFapi, logAsterFapiResult } from './asterFapiProxy.ts';
import type { AsterCredentialsDisk } from './asterCredentialsDisk.ts';
import {
  asterAccountQueueKey,
  isAsterNonceUsed,
  nextAsterNonce,
  withAsterAccountQueue,
} from '../src/asterNonce.ts';

const ASTER_DOMAIN = {
  name: 'AsterSignTransaction',
  version: '1',
  chainId: 1666,
  verifyingContract: '0x0000000000000000000000000000000000000000' as const,
} as const;

const ASTER_TYPES = {
  Message: [{ name: 'msg', type: 'string' }],
} as const;

export type AsterSignedPositionRiskRaw = {
  symbol: string;
  positionAmt?: string;
  entryPrice?: string;
  markPrice?: string;
  unRealizedProfit?: string;
  leverage?: string;
  positionSide?: 'BOTH' | 'LONG' | 'SHORT' | string;
  updateTime?: number;
};

export type AsterSignedExportPosition = {
  asset: string;
  side: 'long' | 'short';
  size: number;
  /** Average entry from positionRisk.entryPrice (Aster averages доборы). */
  entry: number;
  mark: number | null;
  upnl: number;
  leverage: number | null;
  symbol: string;
};

function normalizePrivateKey(key: string): `0x${string}` {
  const t = key.trim();
  return (t.startsWith('0x') ? t : `0x${t}`) as `0x${string}`;
}

function buildAsterParamString(params: Record<string, string>): string {
  return Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
}

export function symbolToAsterAsset(symbol: string): string {
  return symbol.replace(/USDT$/i, '').toUpperCase();
}

/** Prefer API entry; never substitute mark/notional÷size. */
export function resolveAsterExportEntryPrice(entryFromApi: number): number {
  return Number.isFinite(entryFromApi) && entryFromApi > 0 ? entryFromApi : 0;
}

function parsePositionSide(
  pos: AsterSignedPositionRiskRaw,
): { side: 'long' | 'short'; size: number } | null {
  const amt = Number.parseFloat(pos.positionAmt ?? '0');
  if (!Number.isFinite(amt) || Math.abs(amt) <= 1e-10) return null;
  if (pos.positionSide === 'LONG') return { side: 'long', size: Math.abs(amt) };
  if (pos.positionSide === 'SHORT') return { side: 'short', size: Math.abs(amt) };
  return { side: amt > 0 ? 'long' : 'short', size: Math.abs(amt) };
}

/**
 * Parse V3 positionRisk rows into export-shaped positions.
 * `entryPrice` from Aster is already the average after scale-ins (доборы).
 */
export function parseAsterPositionRiskForExport(
  positions: AsterSignedPositionRiskRaw[],
): AsterSignedExportPosition[] {
  const out: AsterSignedExportPosition[] = [];
  for (const pos of positions) {
    const parsed = parsePositionSide(pos);
    if (!parsed) continue;
    const entry = resolveAsterExportEntryPrice(Number.parseFloat(pos.entryPrice ?? '0'));
    const markRaw = Number.parseFloat(pos.markPrice ?? '0');
    const mark = Number.isFinite(markRaw) && markRaw > 0 ? markRaw : null;
    const upnl = Number.parseFloat(pos.unRealizedProfit ?? '0') || 0;
    const lev = Number.parseInt(pos.leverage ?? '0', 10);
    out.push({
      asset: symbolToAsterAsset(pos.symbol),
      side: parsed.side,
      size: parsed.size,
      entry,
      mark,
      upnl,
      leverage: Number.isFinite(lev) && lev > 0 ? lev : null,
      symbol: pos.symbol,
    });
  }
  return out;
}

async function fetchAsterPositionRiskSignedImpl(
  creds: AsterCredentialsDisk,
  nonceRetry = false,
): Promise<AsterSignedPositionRiskRaw[]> {
  const user = creds.user.trim().toLowerCase();
  const signer = creds.signer.trim().toLowerCase();
  const pk = normalizePrivateKey(creds.privateKey);
  const account = privateKeyToAccount(pk);
  if (account.address.toLowerCase() !== signer) {
    throw new Error('Aster API: Private key не соответствует Signer');
  }

  const params: Record<string, string> = {
    user,
    signer,
    nonce: nextAsterNonce(),
  };
  const msg = buildAsterParamString(params);
  const signature = await account.signTypedData({
    domain: ASTER_DOMAIN,
    types: ASTER_TYPES,
    primaryType: 'Message',
    message: { msg },
  });
  const pathWithQs = `/fapi/v3/positionRisk?${msg}&signature=${signature}`;
  const { status, text } = await forwardAsterFapi(pathWithQs);
  if (!nonceRetry && isAsterNonceUsed(status, text)) {
    console.warn('[aster] signed /fapi/v3/positionRisk retry=nonce');
    await new Promise((resolve) => setTimeout(resolve, 100));
    return fetchAsterPositionRiskSignedImpl(creds, true);
  }
  logAsterFapiResult(pathWithQs, status, text);
  if (status < 200 || status >= 300) {
    throw new Error(`Aster positionRisk HTTP ${status}`);
  }
  const parsed = JSON.parse(text) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error('Aster positionRisk: unexpected payload');
  }
  return parsed as AsterSignedPositionRiskRaw[];
}

export async function fetchAsterPositionRiskSigned(
  creds: AsterCredentialsDisk,
): Promise<AsterSignedPositionRiskRaw[]> {
  const key = asterAccountQueueKey(creds.user, creds.signer);
  return withAsterAccountQueue(key, () => fetchAsterPositionRiskSignedImpl(creds));
}
