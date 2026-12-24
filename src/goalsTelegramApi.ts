import { apiAuthHeaders } from '@/apiClient';

export type GoalsTelegramSendResult = { ok: true } | { ok: false; error: string };

/**
 * Send a text message via an existing bot id (server reads telegram-bots.json only).
 * No-op friendly: callers must check prefs.enabled before invoking.
 */
export async function sendGoalsTelegramMessage(
  botId: string,
  text: string,
): Promise<GoalsTelegramSendResult> {
  const id = botId.trim();
  if (!id) return { ok: false, error: 'No bot selected' };
  if (!text.trim()) return { ok: false, error: 'Empty message' };
  try {
    const res = await fetch('/api/telegram-send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(await apiAuthHeaders()),
      },
      body: JSON.stringify({ botId: id, text }),
    });
    const data = (await res.json().catch(() => null)) as
      | { ok?: boolean; error?: string }
      | null;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error ?? `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Send failed' };
  }
}
