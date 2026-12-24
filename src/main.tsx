import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { AppErrorBoundary } from '@/AppErrorBoundary';
import { bootstrapApiToken } from '@/apiClient';
import { applyPreferences } from '@/applyPreferences';
import { PreferencesProvider } from '@/PreferencesContext';
import { loadPreferences } from '@/preferencesStorage';
import { loadLocaleMessages } from '@/i18n';
import { setupLauncherLifecycle } from '@/launcherLifecycle';
import {
  isElectronDesktop,
  isLauncherAppWindow,
  setupWindowBoundsPersistence,
  requestWindowBoundsRestore,
} from '@/windowControls';
import { isMultiChartsWindow } from '@/multiChartsWindow';
import { hideAppSplash } from '@/splashScreen';

const ProfileGate = lazy(() => import('./ProfileGate.tsx'));
const MultiChartsWindowApp = lazy(() => import('@/MultiChartsWindowApp'));

const initialPreferences = loadPreferences();
applyPreferences(initialPreferences);
setupLauncherLifecycle();
void bootstrapApiToken().then(() => {
  // Electron: размер пишет main process. Chrome launcher: restore + capture через WinAPI.
  if (isElectronDesktop()) return;
  if (!isLauncherAppWindow()) return;
  setupWindowBoundsPersistence();
  requestWindowBoundsRestore();
});

void loadLocaleMessages(initialPreferences.locale)
  .then(() => {
    createRoot(document.getElementById('root')!).render(
      <AppErrorBoundary>
        <PreferencesProvider>
          <Suspense
            fallback={
              <div className="flex min-h-screen items-center justify-center bg-ink-950 text-sm text-ink-400">
                Загрузка…
              </div>
            }
          >
            {isMultiChartsWindow() ? <MultiChartsWindowApp /> : <ProfileGate />}
          </Suspense>
        </PreferencesProvider>
      </AppErrorBoundary>,
    );
    if (isMultiChartsWindow()) hideAppSplash();
  })
  .catch((err) => {
    console.error('Failed to start Trader Journal', err);
    hideAppSplash();
  });

window.setTimeout(() => hideAppSplash(), 8000);
