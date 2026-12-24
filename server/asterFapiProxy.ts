const ASTER_FAPI_BASE = 'https://fapi.asterdex.com';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Endpoint path only — never log query (user/signer/signature/addresses). */
export function asterFapiEndpoint(pathWithSearch: string): string {
  const q = pathWithSearch.indexOf('?');
  return q >= 0 ? pathWithSearch.slice(0, q) : pathWithSearch;
}

/** Parse Aster/Binance-style error JSON without leaking secrets. */
export function summarizeAsterFapiBody(text: string): { code?: number | string; msg?: string } {
  try {
    const parsed = JSON.parse(text) as { code?: unknown; msg?: unknown; message?: unknown };
    const code =
      typeof parsed.code === 'number' || typeof parsed.code === 'string' ? parsed.code : undefined;
    const rawMsg =
      typeof parsed.msg === 'string'
        ? parsed.msg
        : typeof parsed.message === 'string'
          ? parsed.message
          : undefined;
    const msg = rawMsg
      ? rawMsg
          .replace(/0x[a-fA-F0-9]{40,}/g, '0x…')
          .replace(/signature[=:]?\s*\S+/gi, 'signature=…')
          .slice(0, 160)
      : undefined;
    return { code, msg };
  } catch {
    return {};
  }
}

export function logAsterFapiResult(
  pathWithSearch: string,
  status: number,
  text: string,
): void {
  const endpoint = asterFapiEndpoint(pathWithSearch);
  const isPositionRisk = /positionRisk/i.test(endpoint);
  if (!isPositionRisk && status < 400) return;

  if (status >= 200 && status < 300) {
    let rows: number | undefined;
    try {
      const parsed = JSON.parse(text) as unknown;
      if (Array.isArray(parsed)) rows = parsed.length;
    } catch {
      /* ignore */
    }
    const rowsPart = rows != null ? ` rows=${rows}` : '';
    console.log(`[aster] signed ${endpoint}: ok status=${status}${rowsPart}`);
    return;
  }

  const { code, msg } = summarizeAsterFapiBody(text);
  const codePart = code != null ? ` code=${code}` : '';
  const msgPart = msg ? ` msg=${msg}` : text.trim() ? ` body=${text.trim().slice(0, 120)}` : '';
  console.warn(`[aster] signed ${endpoint}: error status=${status}${codePart}${msgPart}`);
}

/** path + query, e.g. /fapi/v3/positionRisk?user=...&signature=... */
export async function forwardAsterFapi(
  pathWithSearch: string,
  options?: { method?: 'GET' | 'POST' },
): Promise<{ status: number; text: string }> {
  if (!pathWithSearch.startsWith('/')) {
    throw new Error('Invalid Aster fapi path');
  }
  const method = options?.method ?? 'GET';
  const url = `${ASTER_FAPI_BASE}${pathWithSearch}`;
  let lastError: unknown;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch(url, {
        method,
        headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
        body: method === 'POST' ? '{}' : undefined,
      });
      const text = await res.text();
      if (!res.ok && res.status >= 500 && attempt < 2) {
        await sleep(400 * (attempt + 1));
        continue;
      }
      return { status: res.status, text };
    } catch (err) {
      lastError = err;
      if (attempt < 2) await sleep(400 * (attempt + 1));
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Aster fapi unavailable');
}
