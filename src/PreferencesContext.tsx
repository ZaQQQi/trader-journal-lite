import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { applyPreferences } from '@/applyPreferences';
import {
  createTranslator,
  getCachedMessages,
  loadLocaleMessages,
  type MessageKey,
  type Messages,
} from '@/i18n';
import {
  DEFAULT_PREFERENCES,
  flushPreferencesAsync,
  hydratePreferencesFromDisk,
  isPreferencesHydrated,
  loadPreferences,
  savePreferences,
  type AppLocale,
  type AppPreferences,
  type AppTheme,
} from '@/preferencesStorage';
import { useUiClickSounds } from '@/useUiClickSounds';
import { useCalendarAlerts } from '@/useCalendarAlerts';

/** Plain patch or updater from the latest committed preferences (avoids stale-closure races). */
export type PreferencesPatch =
  | Partial<AppPreferences>
  | ((prev: AppPreferences) => Partial<AppPreferences>);

type PreferencesContextValue = {
  preferences: AppPreferences;
  preferencesReady: boolean;
  t: (key: MessageKey, params?: Record<string, string | number>) => string;
  setTheme: (theme: AppTheme) => void;
  setLocale: (locale: AppLocale) => void;
  setAutoLockMinutes: (minutes: number) => void;
  updatePreferences: (patch: PreferencesPatch) => void;
};

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<AppPreferences>(() => loadPreferences());
  const [preferencesReady, setPreferencesReady] = useState(() => isPreferencesHydrated());
  const [messages, setMessages] = useState<Messages | null>(() =>
    getCachedMessages(loadPreferences().locale),
  );
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;
  const readyRef = useRef(preferencesReady);
  readyRef.current = preferencesReady;

  useEffect(() => {
    let cancelled = false;
    void hydratePreferencesFromDisk().then((prefs) => {
      if (cancelled) return;
      setPreferences(prefs);
      setPreferencesReady(true);
      applyPreferences(prefs);
      window.__tjPreferencesHydrated = true;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const reload = () => {
      void hydratePreferencesFromDisk().then((prefs) => {
        setPreferences(prefs);
        setPreferencesReady(true);
        applyPreferences(prefs);
        window.__tjPreferencesHydrated = true;
      });
    };
    window.addEventListener('app-data-restored', reload);
    return () => window.removeEventListener('app-data-restored', reload);
  }, []);

  useEffect(() => {
    window.__tjFlushPreferences = async () => {
      await flushPreferencesAsync(preferencesRef.current);
    };
    return () => {
      delete window.__tjFlushPreferences;
    };
  }, []);

  useEffect(() => {
    const flushNow = () => {
      if (!readyRef.current) return;
      void flushPreferencesAsync(preferencesRef.current);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('pagehide', flushNow);
    window.addEventListener('beforeunload', flushNow);
    window.addEventListener('blur', flushNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushNow);
      window.removeEventListener('beforeunload', flushNow);
      window.removeEventListener('blur', flushNow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const cached = getCachedMessages(preferences.locale);
    if (cached) {
      setMessages(cached);
      return;
    }
    void loadLocaleMessages(preferences.locale).then((next) => {
      if (!cancelled) setMessages(next);
    });
    return () => {
      cancelled = true;
    };
  }, [preferences.locale]);

  useUiClickSounds(preferences.uiSoundsEnabled);
  useCalendarAlerts(preferences);

  const updatePreferences = useCallback((patch: PreferencesPatch) => {
    setPreferences((prev) => {
      const partial = typeof patch === 'function' ? patch(prev) : patch;
      const keys = Object.keys(partial) as (keyof AppPreferences)[];
      if (keys.length === 0) return prev;
      let changed = false;
      for (const key of keys) {
        if (partial[key] !== prev[key]) {
          changed = true;
          break;
        }
      }
      if (!changed) return prev;
      const next = { ...prev, ...partial };
      // Do not persist until disk hydrate finished — avoids writing factory mosaic over file.
      if (readyRef.current) {
        savePreferences(next);
      }
      applyPreferences(next);
      return next;
    });
  }, []);

  const setTheme = useCallback(
    (theme: AppTheme) => updatePreferences({ theme }),
    [updatePreferences],
  );
  const setLocale = useCallback(
    (locale: AppLocale) => updatePreferences({ locale }),
    [updatePreferences],
  );
  const setAutoLockMinutes = useCallback(
    (autoLockMinutes: number) => updatePreferences({ autoLockMinutes }),
    [updatePreferences],
  );

  const t = useMemo(() => createTranslator(messages), [messages]);

  const value = useMemo<PreferencesContextValue>(
    () => ({
      preferences,
      preferencesReady,
      t,
      setTheme,
      setLocale,
      setAutoLockMinutes,
      updatePreferences,
    }),
    [preferences, preferencesReady, t, setAutoLockMinutes, setLocale, setTheme, updatePreferences],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error('usePreferences must be used within PreferencesProvider');
  return ctx;
}

export { DEFAULT_PREFERENCES };
