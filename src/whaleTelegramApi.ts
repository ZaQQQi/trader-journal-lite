import { apiMutate } from '@/apiClient';

export async function sendWhaleTelegramTestApi(): Promise<{ ok: boolean; error?: string }> {
  const res = await apiMutate('/api/whale-telegram/send-test', '{}', 'POST');
  const data = (await res.json()) as { ok?: boolean; error?: string };
  if (!res.ok) return { ok: false, error: data.error ?? `HTTP ${res.status}` };
  return { ok: data.ok === true, error: data.error };
}

export async function sendWhaleTelegramSummaryNowApi(): Promise<{ ok: boolean; error?: string }> {
  const res = await apiMutate('/api/whale-telegram/send-summary-now', '{}', 'POST');
  const data = (await res.json()) as { ok?: boolean; error?: string };
  if (!res.ok) return { ok: false, error: data.error ?? `HTTP ${res.status}` };
  return { ok: data.ok === true, error: data.error };
}
