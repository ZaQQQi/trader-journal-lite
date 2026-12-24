import { useCallback, useEffect, useRef, useState } from 'react';

function parseRootMarginPx(rootMargin: string): number {
  const match = rootMargin.trim().match(/^(-?\d+(?:\.\d+)?)px$/);
  return match ? Number(match[1]) : 0;
}

function isElementInViewport(node: Element, rootMargin: string): boolean {
  const rect = node.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const margin = parseRootMarginPx(rootMargin);
  const vw = window.innerWidth || document.documentElement.clientWidth;
  const vh = window.innerHeight || document.documentElement.clientHeight;
  return (
    rect.bottom >= -margin &&
    rect.top <= vh + margin &&
    rect.right >= -margin &&
    rect.left <= vw + margin
  );
}

/** true, когда элемент попадает в viewport — для ленивого монтирования тяжёлых виджетов. */
export function useIntersectionMount(rootMargin = '120px'): {
  ref: (node: Element | null) => void;
  visible: boolean;
} {
  const [visible, setVisible] = useState(false);
  const observerRef = useRef<IntersectionObserver | null>(null);

  const ref = useCallback(
    (node: Element | null) => {
      observerRef.current?.disconnect();
      observerRef.current = null;
      if (!node) {
        setVisible(false);
        return;
      }

      const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
        rootMargin,
        threshold: 0.01,
      });
      observer.observe(node);
      observerRef.current = observer;

      // IO часто не срабатывает синхронно для уже видимых узлов
      requestAnimationFrame(() => {
        const records = observer.takeRecords();
        if (records.length > 0) {
          setVisible(records[records.length - 1].isIntersecting);
          return;
        }
        if (isElementInViewport(node, rootMargin)) {
          setVisible(true);
        }
      });
    },
    [rootMargin],
  );

  useEffect(() => () => observerRef.current?.disconnect(), []);

  return { ref, visible };
}
