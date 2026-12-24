import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';

/** Full-screen overlays from the sidebar must portal to body (main pane is z-50). */
export function ModalPortal({ children }: { children: ReactNode }) {
  if (typeof document === 'undefined') return children;
  return createPortal(children, document.body);
}
