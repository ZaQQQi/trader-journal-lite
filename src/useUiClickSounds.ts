import { useEffect } from 'react';
import { playUiClick, primeUiSounds } from '@/uiSounds';

const CLICK_SELECTOR =
  'button:not([disabled]), [role="button"]:not([aria-disabled="true"]), input[type="submit"]:not([disabled]), input[type="button"]:not([disabled])';

export function useUiClickSounds(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const el = target.closest(CLICK_SELECTOR);
      if (!el) return;
      if (el.closest('[data-ui-sound="off"]')) return;
      primeUiSounds();
      playUiClick();
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [enabled]);
}
