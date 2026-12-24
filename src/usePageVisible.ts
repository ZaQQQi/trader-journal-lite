import { useEffect, useState } from 'react';

type Options = {
  /**
   * Сколько ждать после document.hidden, прежде чем считать страницу скрытой.
   * Нужно, чтобы смена рабочего стола Windows не сразу гасила тяжёлые виджеты
   * (иначе графики пересоздаются), но при долгом фоне — всё же выгружала их.
   */
  hideDelayMs?: number;
};

/** false, когда вкладка/окно скрыто — для выгрузки тяжёлых виджетов. */
export function usePageVisible(options: Options = {}): boolean {
  const hideDelayMs = options.hideDelayMs ?? 0;
  const [visible, setVisible] = useState(() => !document.hidden);

  useEffect(() => {
    let timer: number | undefined;

    const clearTimer = () => {
      if (timer != null) {
        window.clearTimeout(timer);
        timer = undefined;
      }
    };

    const sync = () => {
      if (!document.hidden) {
        clearTimer();
        setVisible(true);
        return;
      }

      if (hideDelayMs <= 0) {
        setVisible(false);
        return;
      }

      clearTimer();
      timer = window.setTimeout(() => {
        if (document.hidden) setVisible(false);
      }, hideDelayMs);
    };

    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearTimer();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [hideDelayMs]);

  return visible;
}
