import type { AppView } from '@/AppSidebar';

export const APP_NAVIGATE_EVENT = 'app-navigate-view';

export function navigateAppView(view: AppView): void {
  window.dispatchEvent(new CustomEvent(APP_NAVIGATE_EVENT, { detail: { view } }));
}
