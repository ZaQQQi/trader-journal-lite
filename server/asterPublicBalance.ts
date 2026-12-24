/** Override for isolated tests only (hanging local HTTP). Default: production Aster. */
const ASTER_TAPI_URL =
  process.env.TJ_ASTER_TAPI_URL?.trim() || 'https://tapi.asterdex.com/info';
const ASTER_TAPI_MAX_ATTEMPTS = process.env.TJ_ASTER_TAPI_URL?.trim() ? 1 : 3;

export type AsterTapiPositionRow = {
  symbol: string;
  positionAmount?: string;
  entryPrice?: string;
  unrealizedProfit?: string;
  notionalValue?: string;
  markPrice?: string;
  leverage?: number;
  liquidationPrice?: string;
  positionSide?: 'BOTH' | 'LONG' | 'SHORT';
  marginValue?: string;
};

export type AsterTapiBalanceResult = {
  address: string;
  accountPrivacy?: string;
  perpAssets?: Array<{ asset: string; walletBalance: number | string }>;
  positions?: Array<{ tradingProduct: string; positions: AsterTapiPositionRow[] }>;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postTapi<T>(
  method: string,
  params: unknown[],
  timeoutMs = 20_000,
): Promise<T> {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
  let lastError: unknown;

  for (let attempt = 0; attempt < ASTER_TAPI_MAX_ATTEMPTS; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(ASTER_TAPI_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: controller.signal,
      });
      if (!res.ok) {
        if (res.status >= 500 && attempt < ASTER_TAPI_MAX_ATTEMPTS - 1) {
          await sleep(400 * (attempt + 1));
          continue;
        }
        throw new Error(`Aster tapi: ${res.status}`);
      }
      const json = (await res.json()) as { result?: T; error?: { message?: string } };
      if (json.error?.message) throw new Error(json.error.message);
      if (json.result == null) throw new Error('Aster tapi: empty result');
      return json.result;
    } catch (err) {
      lastError = err;
      if (attempt < ASTER_TAPI_MAX_ATTEMPTS - 1) await sleep(400 * (attempt + 1));
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Aster tapi unavailable');
}

export async function fetchAsterTapiBalance(
  address: string,
  options?: { timeoutMs?: number },
): Promise<AsterTapiBalanceResult> {
  const normalized = address.trim().toLowerCase();
  if (!/^0x[a-f0-9]{40}$/.test(normalized)) {
    throw new Error('Invalid EVM address');
  }
  const timeoutMs =
    typeof options?.timeoutMs === 'number' && options.timeoutMs >= 1000
      ? options.timeoutMs
      : 20_000;
  return postTapi<AsterTapiBalanceResult>('aster_getBalance', [normalized, 'latest'], timeoutMs);
}
