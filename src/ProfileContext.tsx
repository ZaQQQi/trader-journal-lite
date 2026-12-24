import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { buildAppDataBackup, type AppDataBackup } from '@/appDataBackup';
import { usePreferences } from '@/PreferencesContext';
import { flushPreferencesAsync, getAutoLockMs } from '@/preferencesStorage';
import { isMultiChartsPopupOpen } from '@/multiChartsWindow';
import {
  getSessionProfileId,
  getSessionUsername,
  hasProfile,
  isProfileUnlocked,
  lockProfileAsync,
  scheduleProfileVaultPersist,
} from '@/profileVault';

let lockBackupProvider: (() => AppDataBackup) | null = null;

export function setLockBackupProvider(provider: (() => AppDataBackup) | null): void {
  lockBackupProvider = provider;
}

type ProfileContextValue = {
  username: string;
  profileId: string | null;
  isUnlocked: boolean;
  lock: (backup?: AppDataBackup, options?: ProfileLockOptions) => void;
  persistVault: (backup: AppDataBackup) => void;
  touchActivity: () => void;
};

export const ProfileContext = createContext<ProfileContextValue | null>(null);

export function useProfile(): ProfileContextValue {
  const ctx = useContext(ProfileContext);
  if (!ctx) throw new Error('useProfile must be used within ProfileProvider');
  return ctx;
}

export type ProfileLockOptions = {
  /** false — не вытаскивать окно на экран (автоблокировка в трее). */
  revealWindow?: boolean;
};

type ProviderProps = {
  children: ReactNode;
  onLock: (options?: ProfileLockOptions) => void;
};

export function ProfileProvider({ children, onLock }: ProviderProps) {
  const { preferences } = usePreferences();
  const autoLockMs = getAutoLockMs(preferences.autoLockMinutes);
  const lastActivityRef = useRef(Date.now());
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;

  const touchActivity = useCallback(() => {
    lastActivityRef.current = Date.now();
  }, []);

  const lock = useCallback(
    (backup?: AppDataBackup, options?: ProfileLockOptions) => {
      window.traderJournalDesktop?.tradesWidget?.setUnlocked?.(false);
      // Mosaic prefs are outside the vault — await disk flush before lock wipe.
      void flushPreferencesAsync(preferencesRef.current).then(() =>
        lockProfileAsync(backup).then(() => onLock(options)),
      );
    },
    [onLock],
  );

  const persistVault = useCallback((backup: AppDataBackup) => {
    scheduleProfileVaultPersist(backup);
  }, []);

  useEffect(() => {
    touchActivity();
    if (autoLockMs == null) return;

    const onActivity = () => touchActivity();
    const activityEvents: Array<keyof WindowEventMap> = [
      'mousedown',
      'mousemove',
      'pointerdown',
      'keydown',
      'touchstart',
      'wheel',
      'scroll',
      'focus',
    ];
    for (const eventName of activityEvents) {
      window.addEventListener(eventName, onActivity, { passive: true });
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible') touchActivity();
    };
    document.addEventListener('visibilitychange', onVisibility);

    const timer = window.setInterval(() => {
      // Журнал на экране или отдельное окно графиков — это работа, не простой.
      if (document.visibilityState === 'visible' || isMultiChartsPopupOpen()) {
        touchActivity();
        return;
      }
      if (Date.now() - lastActivityRef.current >= autoLockMs) {
        const backup = lockBackupProvider?.() ?? buildAppDataBackup([], []);
        lock(backup, { revealWindow: false });
      }
    }, 30_000);

    return () => {
      for (const eventName of activityEvents) {
        window.removeEventListener(eventName, onActivity);
      }
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(timer);
    };
  }, [autoLockMs, lock, touchActivity]);

  const value = useMemo(
    () => ({
      username: getSessionUsername(),
      profileId: getSessionProfileId(),
      isUnlocked: isProfileUnlocked(),
      lock,
      persistVault,
      touchActivity,
    }),
    [lock, persistVault, touchActivity],
  );

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export { flushPendingProfileVault } from '@/profileVault';

export function useProfileGateState() {
  return {
    hasProfile: hasProfile(),
    isUnlocked: isProfileUnlocked(),
  };
}
