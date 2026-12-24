import { useEffect, useRef } from 'react';
import { registerPollTask } from '@/pollScheduler';

type Options = {
  /**
   * Не дёргать callback сразу при возврате на экран (Win virtual desktop
   * шлёт visibility/focus пачкой и тяжёлый синк вешает UI).
   * 0 = сразу; по умолчанию небольшая задержка.
   */
  showDebounceMs?: number;
};

/** Интервал через общий poll-scheduler; не тикает в скрытой вкладке. */
export function useVisibleInterval(
  callback: () => void,
  ms: number,
  enabled = true,
  options: Options = {},
) {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;
  const showDebounceMs = options.showDebounceMs ?? 1_500;

  useEffect(() => {
    if (!enabled) return;
    return registerPollTask({
      intervalMs: ms,
      enabled: true,
      showDebounceMs,
      callback: () => callbackRef.current(),
    });
  }, [enabled, ms, showDebounceMs]);
}
