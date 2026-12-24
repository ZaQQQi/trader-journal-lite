import { apiGet, apiMutate } from '@/apiClient';

export type PaperBotsGithubTokenStatus = {
  hasDedicatedToken: boolean;
  hasObservationToken: boolean;
  canFetchWithObservation: boolean;
};

export async function fetchPaperBotsGithubTokenStatus(): Promise<PaperBotsGithubTokenStatus> {
  const res = await apiGet('/api/paper-bots/github-token');
  if (!res.ok) throw new Error(`paper-bots github-token ${res.status}`);
  return (await res.json()) as PaperBotsGithubTokenStatus;
}

export async function savePaperBotsGithubTokenApi(
  token: string,
): Promise<{ hasDedicatedToken: boolean }> {
  const res = await apiMutate(
    '/api/paper-bots/github-token',
    JSON.stringify({ token }),
    'POST',
  );
  if (!res.ok) throw new Error(`paper-bots github-token save ${res.status}`);
  return (await res.json()) as { hasDedicatedToken: boolean };
}

export async function clearPaperBotsGithubTokenApi(): Promise<{ hasDedicatedToken: boolean }> {
  const res = await apiMutate(
    '/api/paper-bots/github-token',
    JSON.stringify({ clear: true }),
    'POST',
  );
  if (!res.ok) throw new Error(`paper-bots github-token clear ${res.status}`);
  return (await res.json()) as { hasDedicatedToken: boolean };
}

export async function fetchPaperBotsFromGithubApi(body: {
  owner: string;
  repo: string;
  branch: string;
  filePath: string;
  useObservationToken: boolean;
}): Promise<{ ok: true; content: string; sha: string } | { ok: false; error: string }> {
  const res = await apiMutate('/api/paper-bots/github/fetch', JSON.stringify(body), 'POST');
  const json = (await res.json()) as {
    ok?: boolean;
    content?: string;
    sha?: string;
    error?: string;
  };
  if (!res.ok || json.ok !== true || typeof json.content !== 'string') {
    return { ok: false, error: typeof json.error === 'string' ? json.error : 'fetch_failed' };
  }
  return { ok: true, content: json.content, sha: typeof json.sha === 'string' ? json.sha : '' };
}