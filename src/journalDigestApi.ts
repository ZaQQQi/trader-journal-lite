import { apiMutate } from '@/apiClient';

export async function sendJournalDigestTestApi(): Promise<{ ok: boolean; error?: string }> {
  const res = await apiMutate('/api/journal-telegram-digest/send-test', '{}', 'POST');
  const data = (await res.json()) as { ok?: boolean; error?: string };
  if (!res.ok) {
    return { ok: false, error: data.error ?? `HTTP ${res.status}` };
  }
  return { ok: data.ok === true, error: data.error };
}

export async function sendJournalDigestNowApi(): Promise<{ ok: boolean; error?: string }> {
  const res = await apiMutate('/api/journal-telegram-digest/send-now', '{}', 'POST');
  const data = (await res.json()) as { ok?: boolean; error?: string };
  if (!res.ok) {
    return { ok: false, error: data.error ?? `HTTP ${res.status}` };
  }
  return { ok: data.ok === true, error: data.error };
}
