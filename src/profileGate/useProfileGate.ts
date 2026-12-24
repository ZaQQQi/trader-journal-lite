import { useEffect, useState, useCallback, useRef } from 'react';
import {
  findProfileByUsername,
  getLastProfileId,
  getPinLockStatus,
  getProfileMeta,
  hasPinEnabled,
  hasProfile,
  isProfileUnlocked,
} from '@/profileVault';
import { hydrateProfileVaultFromDisk } from '@/profileVaultSync';
import type { AppDataBackup } from '@/appDataBackup';
import { hideAppSplash } from '@/splashScreen';
import {
  armLauncherChartsOnlyHide,
  disarmLauncherChartsOnlyHide,
  hideLauncherMainWindowAsync,
  isElectronDesktop,
  isLauncherAppWindow,
  restoreMainLauncherWindow,
  showLauncherMainWindow,
  showLauncherMainWindowAsync,
  tuckMainLauncherWindow,
} from '@/windowControls';
import { subscribeEnterAppRequest } from '@/journalCrossWindow';
import {
  clearChartsOnlyLaunchRequest,
  clearChartsOnlyUrlParam,
  ensureChartsOnlyUrlParam,
  getAuthEntryCompleted,
  isChartsOnlyLaunchRequested,
  isMultiChartsPopupOpen,
  markAuthEntryCompleted,
  openMultiChartsWindow,
  requestChartsOnlyAfterLogin,
  resetAuthEntryCompleted,
  runAuthEntryGuarded,
  subscribeMultiChartsPopup,
} from '@/multiChartsWindow';
import { usePreferences } from '@/PreferencesContext';
import {
  loadJournalCharts,
  notifyAppDataRestored,
  resetJournalChartsCache,
} from '@/journalChartsStorage';
import { loadMultiCharts, resetMultiChartsCache } from '@/multiChartsStorage';
import { formatPinLockTime, type AuthTab, type GateMode } from '@/profileGate/ProfileGateShell';
import {
  clearPendingRecovery,
  readPendingRecovery,
} from '@/profileGate/pendingRecovery';
import { resolvePinTarget, useProfileGateAuth } from '@/profileGate/useProfileGateAuth';

export type { GateMode } from '@/profileGate/ProfileGateShell';

export function useProfileGate() {
  const { t } = usePreferences();
  const [mode, setMode] = useState<GateMode>('loading');
  const [authTab, setAuthTab] = useState<AuthTab>('login');
  const [loginUsername, setLoginUsername] = useState('');
  const [registerUsername, setRegisterUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoveryInput, setRecoveryInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [loginWithPin, setLoginWithPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [showBackupRestore, setShowBackupRestore] = useState(false);
  const [showEmergencyRestore, setShowEmergencyRestore] = useState(false);
  const [backupPreview, setBackupPreview] = useState<AppDataBackup | null>(null);
  const [backupFileError, setBackupFileError] = useState<string | null>(null);
  const [backupRestoreBusy, setBackupRestoreBusy] = useState(false);
  const [chartsOnlyHint, setChartsOnlyHint] = useState(false);
  const [detachedChartsOpen, setDetachedChartsOpen] = useState(() => isMultiChartsPopupOpen());
  const pendingChartsOnlyRef = useRef(false);
  const enteringAppRef = useRef(false);
  const finishAuthEntryRef = useRef<() => Promise<void>>(async () => {});
  const bootHandledRef = useRef(false);

  const pinProfile = resolvePinTarget(loginUsername);
  const pinLockStatus = pinProfile ? getPinLockStatus(pinProfile.id) : null;
  const pinLockMessage = pinLockStatus?.locked
    ? t('auth.pinLocked', { time: formatPinLockTime(pinLockStatus.lockedUntil) })
    : null;

  const refreshLoginHint = useCallback(() => {
    const lastId = getLastProfileId();
    if (!lastId) return;
    const meta = getProfileMeta(lastId);
    if (meta) {
      setLoginUsername(meta.username);
      const lockStatus = getPinLockStatus(lastId);
      setLoginWithPin(hasPinEnabled(lastId) && !lockStatus.locked);
      if (lockStatus.locked) {
        const msg = t('auth.pinLocked', { time: formatPinLockTime(lockStatus.lockedUntil) });
        setPinError(msg);
        setError(msg);
      } else {
        setPinError(null);
      }
    }
  }, [t]);

  const enterChartsOnly = useCallback(async () => {
    clearPendingRecovery();
    if (isLauncherAppWindow()) ensureChartsOnlyUrlParam();
    resetJournalChartsCache();
    resetMultiChartsCache();
    hideAppSplash();
    try {
      await loadJournalCharts();
      loadMultiCharts();
    } catch (err) {
      console.error('Failed to open charts', err);
    }
    if (isElectronDesktop()) {
      ensureChartsOnlyUrlParam();
      armLauncherChartsOnlyHide();
      await hideLauncherMainWindowAsync();
    }
    const opened = openMultiChartsWindow();
    if (!opened) {
      disarmLauncherChartsOnlyHide();
      setError(t('auth.chartsOnlyBlocked'));
      setMode('auth');
      return;
    }
    if (isElectronDesktop()) {
      await hideLauncherMainWindowAsync();
    }
    pendingChartsOnlyRef.current = false;
    clearChartsOnlyLaunchRequest();
    markAuthEntryCompleted('charts-only');
    setChartsOnlyHint(false);
    notifyAppDataRestored();
    setMode('charts-only');
    if (!isElectronDesktop()) {
      window.setTimeout(() => tuckMainLauncherWindow(), 400);
    }
  }, [t]);

  const enterAppInPlace = useCallback(async () => {
    if (enteringAppRef.current) return;
    enteringAppRef.current = true;
    try {
      clearPendingRecovery();
      pendingChartsOnlyRef.current = false;
      clearChartsOnlyLaunchRequest();
      clearChartsOnlyUrlParam();
      disarmLauncherChartsOnlyHide();
      restoreMainLauncherWindow();
      resetJournalChartsCache();
      resetMultiChartsCache();
      hideAppSplash();
      if (isElectronDesktop()) {
        await showLauncherMainWindowAsync();
      }
      markAuthEntryCompleted('app');
      setMode('app');
      window.focus();
      try {
        await loadJournalCharts();
        loadMultiCharts();
        notifyAppDataRestored();
      } catch (err) {
        console.error('Failed to open Trader Journal', err);
      }
    } finally {
      enteringAppRef.current = false;
    }
  }, []);

  const enterApp = enterAppInPlace;

  useEffect(() => {
    return subscribeEnterAppRequest(() => {
      void enterAppInPlace();
    });
  }, [enterAppInPlace]);

  useEffect(() => {
    if (mode !== 'charts-only') return;
    const sync = () => setDetachedChartsOpen(isMultiChartsPopupOpen());
    sync();
    return subscribeMultiChartsPopup(sync);
  }, [mode]);

  useEffect(() => {
    if (mode !== 'charts-only' || !detachedChartsOpen) return;
    if (isElectronDesktop()) {
      void hideLauncherMainWindowAsync();
      return;
    }
    tuckMainLauncherWindow();
  }, [mode, detachedChartsOpen]);

  const finishAuthEntry = useCallback(async () => {
    await runAuthEntryGuarded(async () => {
      const completed = getAuthEntryCompleted();
      if (completed !== 'none') return;

      const chartsOnly =
        pendingChartsOnlyRef.current || isChartsOnlyLaunchRequested();
      if (chartsOnly) {
        await enterChartsOnly();
        return;
      }
      await enterApp();
    });
  }, [enterApp, enterChartsOnly]);

  finishAuthEntryRef.current = finishAuthEntry;

  const {
    switchAuthTab,
    handleSetup,
    handlePinLogin,
    handleBackupFileSelect,
    handleBackupRestore,
    handleLogin,
    handleRecoveryReset,
  } = useProfileGateAuth({
    t,
    loginUsername,
    registerUsername,
    email,
    password,
    confirmPassword,
    recoveryInput,
    newPassword,
    confirmNewPassword,
    backupPreview,
    setLoginUsername,
    setRegisterUsername,
    setEmail,
    setPassword,
    setConfirmPassword,
    setRecoveryCode,
    setRecoveryInput,
    setNewPassword,
    setConfirmNewPassword,
    setError,
    setBusy,
    setPinError,
    setPinBusy,
    setLoginWithPin,
    setShowBackupRestore,
    setBackupPreview,
    setBackupFileError,
    setBackupRestoreBusy,
    setMode,
    setAuthTab,
    pinBusy,
    finishAuthEntry,
    refreshLoginHint,
  });

  useEffect(() => {
    if (bootHandledRef.current) return;
    bootHandledRef.current = true;

    void (async () => {
      try {
        await hydrateProfileVaultFromDisk();
      } catch (err) {
        console.warn('[profileVault] hydrate failed', err);
      }

      refreshLoginHint();

      const pendingRecovery = readPendingRecovery();
      if (pendingRecovery) {
        setLoginUsername(pendingRecovery.username);
        setRecoveryCode(pendingRecovery.code);
        setMode('recovery-code');
        return;
      }

      if (isProfileUnlocked()) {
        void finishAuthEntryRef.current();
        return;
      }

      setAuthTab(hasProfile() ? 'login' : 'register');
      setMode('auth');
    })();
  }, [refreshLoginHint]);

  useEffect(() => {
    if (mode === 'auth' || mode === 'loading') {
      refreshLoginHint();
    }
  }, [mode, refreshLoginHint]);

  useEffect(() => {
    if (mode !== 'loading') hideAppSplash();
  }, [mode]);

  function handleLock(options?: { revealWindow?: boolean }) {
    setPassword('');
    setError(null);
    setAuthTab('login');
    resetAuthEntryCompleted();
    clearChartsOnlyUrlParam();
    disarmLauncherChartsOnlyHide();
    if (options?.revealWindow !== false) {
      showLauncherMainWindow();
    }
    setMode('auth');
    refreshLoginHint();
  }

  async function copyRecoveryCode() {
    try {
      await navigator.clipboard.writeText(recoveryCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const recoveryProfile = loginUsername.trim() ? findProfileByUsername(loginUsername) : null;

  function handleChartsOnlyLaunch() {
    setError(null);
    if (isProfileUnlocked()) {
      void enterChartsOnly();
      return;
    }
    pendingChartsOnlyRef.current = true;
    requestChartsOnlyAfterLogin();
    setChartsOnlyHint(true);
  }

  return {
    mode,
    setMode,
    authTab,
    setAuthTab,
    loginUsername,
    registerUsername,
    email,
    setEmail,
    password,
    setPassword,
    confirmPassword,
    setConfirmPassword,
    recoveryCode,
    recoveryInput,
    newPassword,
    confirmNewPassword,
    error,
    setError,
    busy,
    copied,
    showSettings,
    setShowSettings,
    loginWithPin,
    setLoginWithPin,
    pinError,
    setPinError,
    pinBusy,
    showBackupRestore,
    setShowBackupRestore,
    showEmergencyRestore,
    setShowEmergencyRestore,
    backupPreview,
    backupFileError,
    backupRestoreBusy,
    chartsOnlyHint,
    detachedChartsOpen,
    pinProfile,
    pinLockStatus,
    pinLockMessage,
    recoveryProfile,
    enterApp,
    enterChartsOnly,
    finishAuthEntry,
    handleLock,
    handleChartsOnlyLaunch,
    switchAuthTab,
    handleSetup,
    handlePinLogin,
    handleBackupFileSelect,
    handleBackupRestore,
    handleLogin,
    handleRecoveryReset,
    copyRecoveryCode,
    setLoginUsername,
    setRegisterUsername,
    setRecoveryCode,
    setRecoveryInput,
    setNewPassword,
    setConfirmNewPassword,
    setBackupFileError,
  };
}
