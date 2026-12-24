import { useCallback, useEffect, useMemo, useState } from 'react';
import type { TelegramPost } from '@/telegramTypes';
import { useVisibleInterval } from '@/useVisibleInterval';

const REFRESH_MS = 2 * 60 * 1000;

export function useTelegramFeed(channels: string[], enabled = true) {
  const channelKey = useMemo(
    () =>
      channels
        .map((c) => c.trim().toLowerCase())
        .filter(Boolean)
        .sort()
        .join(','),
    [channels],
  );

  const [items, setItems] = useState<TelegramPost[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    async (force = false, initial = false) => {
      if (!enabled || !channelKey) {
        setItems([]);
        setError(null);
        return;
      }

      if (initial) setLoading(true);
      try {
        const params = new URLSearchParams({ channels: channelKey });
        if (force) params.set('refresh', '1');
        const res = await fetch(`/api/telegram-news?${params}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          items: TelegramPost[];
          error?: string;
          errors?: string[];
        };
        setItems(data.items ?? []);
        setError(data.error ?? data.errors?.join(' · ') ?? null);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Не удалось загрузить Telegram');
        setItems([]);
      } finally {
        if (initial) setLoading(false);
      }
    },
    [channelKey, enabled],
  );

  useEffect(() => {
    if (!enabled || !channelKey) {
      setItems([]);
      setError(null);
      return;
    }

    void refresh(false, true);
  }, [channelKey, enabled, refresh]);

  useVisibleInterval(() => void refresh(false, false), REFRESH_MS, enabled && !!channelKey);

  return { items, loading, error, refresh: () => refresh(true, false) };
}

export function formatTelegramAge(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return '';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'сейчас';
  if (mins < 60) return `${mins} мин`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} ч`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return '1 д';
  return `${days} д`;
}
