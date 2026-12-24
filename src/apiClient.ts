const TOKEN_SESSION_KEY = 'trade-journal:api-token:v1';

let bootstrapPromise: Promise<void> | null = null;

function readBootstrapSecret(): string | null {
  const value = window.__JOURNAL_BOOTSTRAP__;
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export async function bootstrapApiToken(): Promise<void> {
  if (sessionStorage.getItem(TOKEN_SESSION_KEY)) return;
  if (bootstrapPromise) return bootstrapPromise;

  bootstrapPromise = (async () => {
    try {
      const bootstrap = readBootstrapSecret();
      if (!bootstrap) return;

      const res = await fetch('/api/client-token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Journal-Bootstrap': bootstrap,
        },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { token?: string };
      if (data.token) sessionStorage.setItem(TOKEN_SESSION_KEY, data.token);
    } catch {
      /* dev server offline */
    }
  })();

  return bootstrapPromise;
}

export function getApiToken(): string | null {
  return sessionStorage.getItem(TOKEN_SESSION_KEY);
}

/** Headers for local API routes that require X-Journal-Token. */
export async function apiAuthHeaders(
  extra?: Record<string, string>,
): Promise<Record<string, string>> {
  await bootstrapApiToken();
  const headers: Record<string, string> = { ...(extra ?? {}) };
  const token = getApiToken();
  if (token) headers['X-Journal-Token'] = token;
  return headers;
}

export async function apiGet(url: string): Promise<Response> {
  async function send(): Promise<Response> {
    await bootstrapApiToken();
    const headers: Record<string, string> = {};
    const token = getApiToken();
    if (token) headers['X-Journal-Token'] = token;
    return fetch(url, { headers });
  }

  let res = await send();
  if (res.status === 401) {
    // Token missing (Vite bootstrap race) or rotated — clear and re-bootstrap once.
    sessionStorage.removeItem(TOKEN_SESSION_KEY);
    bootstrapPromise = null;
    res = await send();
  }
  return res;
}

export type ApiMutateOptions = {
  /** Confirm intentional wipe of a non-empty JSON store (`[]` / `{}`). */
  allowEmpty?: boolean;
};

export async function apiMutate(
  url: string,
  body?: BodyInit | null,
  method: 'POST' | 'DELETE' = 'POST',
  options?: ApiMutateOptions,
): Promise<Response> {
  async function send(): Promise<Response> {
    await bootstrapApiToken();
    const headers: Record<string, string> = {};
    const token = getApiToken();
    if (token) headers['X-Journal-Token'] = token;
    if (typeof body === 'string') headers['Content-Type'] = 'application/json';
    if (options?.allowEmpty) headers['X-Journal-Allow-Empty'] = '1';
    return fetch(url, { method, headers, body: body ?? undefined });
  }

  let res = await send();
  if (res.status === 401) {
    sessionStorage.removeItem(TOKEN_SESSION_KEY);
    bootstrapPromise = null;
    res = await send();
  }
  return res;
}

export function apiMutateKeepalive(
  url: string,
  body: string,
  options?: ApiMutateOptions,
): void {
  void bootstrapApiToken().then(() => {
    const token = getApiToken();
    fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'X-Journal-Token': token } : {}),
        ...(options?.allowEmpty ? { 'X-Journal-Allow-Empty': '1' } : {}),
      },
      body,
      keepalive: true,
    }).catch(() => {});
  });
}
