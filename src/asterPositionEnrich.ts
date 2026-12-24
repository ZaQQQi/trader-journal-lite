import {
  fetchAsterFundingSince,
  fetchAsterPositionRisk,
  isValidAsterCredentials,
  parseAsterWalletPositions,
  type AsterCredentials,
  type AsterWalletPosition,
} from '@/asterApi';
import { fetchAsterPublicBalance, finalizeAsterWalletPosition } from '@/asterTapi';
import type { StoredAsterCredentials } from '@/asterSync';

const FUNDING_LOOKBACK_MS = 90 * 24 * 60 * 60 * 1000;

function positionKey(pos: AsterWalletPosition): string {
  return `${pos.symbol.toUpperCase()}|${pos.side}`;
}

/** Strip secrets from Aster API errors before UI / console. */
export function sanitizeAsterApiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const cleaned = raw
    .replace(/0x[a-fA-F0-9]{64}/g, '0x…')
    .replace(/0x[a-fA-F0-9]{40}/g, '0x…')
    .replace(/signature=[^&\s]+/gi, 'signature=…')
    .replace(/privateKey[^,\s]*/gi, 'privateKey=…')
    .trim();
  if (!cleaned) return 'Aster API: запрос не выполнен';
  if (cleaned.includes('Failed to fetch') || cleaned.includes('NetworkError')) {
    return 'Aster API: биржа временно недоступна';
  }
  if (cleaned.includes('401') || cleaned.includes('403')) {
    return 'Aster API: отказ в доступе — проверьте User / Signer / Private key';
  }
  if (cleaned.length > 180) return `${cleaned.slice(0, 180)}…`;
  return cleaned.startsWith('Aster') ? cleaned : `Aster API: ${cleaned}`;
}

function mergePublicMarkIntoSigned(
  signed: AsterWalletPosition,
  pub: AsterWalletPosition | undefined,
): AsterWalletPosition {
  if (!pub) return finalizeAsterWalletPosition(signed);
  return finalizeAsterWalletPosition({
    ...signed,
    // Signed positionRisk is authoritative for entry / margin / lev / liq / BE / size.
    markPrice: pub.markPrice ?? signed.markPrice,
    unrealizedPnl: Number.isFinite(pub.unrealizedPnl) ? pub.unrealizedPnl : signed.unrealizedPnl,
  });
}

async function attachFunding(
  creds: AsterCredentials,
  positions: AsterWalletPosition[],
): Promise<AsterWalletPosition[]> {
  return Promise.all(
    positions.map(async (pos) => {
      if (pos.fundingKnown) return pos;
      try {
        const sinceMs = Date.now() - FUNDING_LOOKBACK_MS;
        const funding = await fetchAsterFundingSince(creds, pos.symbol, sinceMs);
        return { ...pos, fundingSinceOpen: funding, fundingKnown: true };
      } catch {
        return pos;
      }
    }),
  );
}

export type AsterLiveLoadResult = {
  positions: AsterWalletPosition[];
  /** Set when signed V3 was required/attempted and failed. */
  signedError: string | null;
  source: 'signed' | 'public' | 'none';
};

/**
 * Prefer signed V3 `/fapi/v3/positionRisk` (+ FUNDING_FEE income) when API keys match the wallet.
 * Public tapi is only a mark/uPnL overlay or a last-resort fallback without keys.
 */
export async function loadAsterLivePositions(options: {
  walletAddress: string;
  creds: StoredAsterCredentials | null;
}): Promise<AsterLiveLoadResult> {
  const addr = options.walletAddress.trim().toLowerCase();
  const creds = options.creds;

  if (creds && isValidAsterCredentials(creds) && creds.user.trim().toLowerCase() === addr) {
    const apiCreds: AsterCredentials = {
      user: creds.user,
      signer: creds.signer,
      privateKey: creds.privateKey,
    };
    try {
      const signed = parseAsterWalletPositions(await fetchAsterPositionRisk(apiCreds)).map((p) =>
        finalizeAsterWalletPosition({ ...p, walletAddress: addr }),
      );

      let pubByKey = new Map<string, AsterWalletPosition>();
      try {
        const snap = await fetchAsterPublicBalance(addr);
        pubByKey = new Map(
          snap.positions.map((p) => [positionKey(finalizeAsterWalletPosition(p)), p]),
        );
      } catch {
        /* mark overlay optional */
      }

      const merged = signed.map((s) => mergePublicMarkIntoSigned(s, pubByKey.get(positionKey(s))));
      const withFunding = await attachFunding(apiCreds, merged);
      return { positions: withFunding, signedError: null, source: 'signed' };
    } catch (err) {
      const signedError = sanitizeAsterApiError(err);
      console.warn('[aster] positionRisk signed failed:', signedError);
      return { positions: [], signedError, source: 'none' };
    }
  }

  try {
    const snap = await fetchAsterPublicBalance(addr);
    const positions = snap.positions.map((p) =>
      finalizeAsterWalletPosition({ ...p, walletAddress: addr }),
    );
    return { positions, signedError: null, source: 'public' };
  } catch (err) {
    return {
      positions: [],
      signedError: sanitizeAsterApiError(err),
      source: 'none',
    };
  }
}

/**
 * @deprecated Prefer loadAsterLivePositions (signed-first). Kept for callers that already
 * have public rows and only need a signed merge overlay.
 */
export async function enrichAsterLivePositions(
  positions: AsterWalletPosition[],
  creds: StoredAsterCredentials | null,
  walletAddress?: string,
): Promise<AsterWalletPosition[]> {
  const addr = (walletAddress ?? creds?.user ?? '').trim().toLowerCase();
  if (!addr) return positions.map((p) => finalizeAsterWalletPosition(p));
  const loaded = await loadAsterLivePositions({ walletAddress: addr, creds });
  if (loaded.source === 'signed') return loaded.positions;
  if (loaded.signedError) {
    // Do not return public entry=0 rows when signed keys were expected but failed.
    if (creds && isValidAsterCredentials(creds)) return [];
  }
  return loaded.positions.length > 0
    ? loaded.positions
    : positions.map((p) => finalizeAsterWalletPosition(p));
}
