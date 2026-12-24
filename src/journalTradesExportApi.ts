import { apiMutate } from '@/apiClient';

export async function sendJournalTradesExportTestApi(): Promise<{
  ok: boolean;
  error?: string;
}> {
  const res = await apiMutate('/api/journal-telegram-trades-export/send-test', '{}', 'POST');
  if (!res.ok) {
    try {
      const body = (await res.json()) as { error?: string };
      return { ok: false, error: body.error ?? `HTTP ${res.status}` };
    } catch {
      return { ok: false, error: `HTTP ${res.status}` };
    }
  }
  return { ok: true };
}
