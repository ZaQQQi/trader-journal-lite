const ASTER_TAPI_URL = 'https://tapi.asterdex.com/info';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function forwardAsterTapi(body: string): Promise<{ status: number; text: string }> {
  let lastError: unknown;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch(ASTER_TAPI_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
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

  throw lastError instanceof Error ? lastError : new Error('Aster tapi unavailable');
}
