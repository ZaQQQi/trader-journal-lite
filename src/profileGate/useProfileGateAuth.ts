import { useCallback, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import type { AppDataBackup } from '@/appDataBackup';
import { parseAppDataBackup } from '@/appDataBackup';
import {
  findProfileByUsername,
  getLastProfileId,
  getPinLockStatus,
  getProfileMeta,
  hasPinEnabled,
  listProfiles,
  resealProfileVault,
  resetPasswordWithRecovery,
  setupProfile,
  unlockProfileDetailed,
  unlockProfileWithPinDetailed,
  verifyBackupIntegrityWithPassword,
  verifyRecoveryCode,
} from '@/profileVault';
import { formatPinLockTime, type AuthTab } from '@/profileGate/ProfileGateShell';
import { writePendingRecovery } from '@/profileGate/pendingRecovery';
import type { GateMode } from '@/profileGate/ProfileGateShell';

export function resolvePinTarget(username: string) {
  const lastId = getLastProfileId();
  if (lastId && hasPinEnabled(lastId)) {
    const meta = getProfileMeta(lastId);
    if (meta) return meta;
  }
  const trimmed = username.trim();
  if (!trimmed) return null;
  const profile = findProfileByUsername(trimmed);
  if (profile && hasPinEnabled(profile.id)) return profile;
  return null;
}

type AuthDeps = {
  t: (key: string, params?: Record<string, string | number>) => string;
  loginUsername: string;
  registerUsername: string;
  email: string;
  password: string;
  confirmPassword: string;
  recoveryInput: string;
  newPassword: string;
  confirmNewPassword: string;
  backupPreview: AppDataBackup | null;
  setLoginUsername: Dispatch<SetStateAction<string>>;
  setRegisterUsername: Dispatch<SetStateAction<string>>;
  setEmail: Dispatch<SetStateAction<string>>;
  setPassword: Dispatch<SetStateAction<string>>;
  setConfirmPassword: Dispatch<SetStateAction<string>>;
  setRecoveryCode: Dispatch<SetStateAction<string>>;
  setRecoveryInput: Dispatch<SetStateAction<string>>;
  setNewPassword: Dispatch<SetStateAction<string>>;
  setConfirmNewPassword: Dispatch<SetStateAction<string>>;
  setError: Dispatch<SetStateAction<string | null>>;
  setBusy: Dispatch<SetStateAction<boolean>>;
  setPinError: Dispatch<SetStateAction<string | null>>;
  setPinBusy: Dispatch<SetStateAction<boolean>>;
  setLoginWithPin: Dispatch<SetStateAction<boolean>>;
  setShowBackupRestore: Dispatch<SetStateAction<boolean>>;
  setBackupPreview: Dispatch<SetStateAction<AppDataBackup | null>>;
  setBackupFileError: Dispatch<SetStateAction<string | null>>;
  setBackupRestoreBusy: Dispatch<SetStateAction<boolean>>;
  setMode: Dispatch<SetStateAction<GateMode>>;
  setAuthTab: Dispatch<SetStateAction<AuthTab>>;
  pinBusy: boolean;
  finishAuthEntry: () => Promise<void>;
  refreshLoginHint: () => void;
};

export function useProfileGateAuth(deps: AuthDeps) {
  const {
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
  } = deps;

  const switchAuthTab = useCallback(
    (tab: AuthTab) => {
      setAuthTab(tab);
      setError(null);
      setPassword('');
      setConfirmPassword('');
      if (tab === 'register') {
        setRegisterUsername('');
        setEmail('');
      }
      if (tab === 'login') {
        refreshLoginHint();
      }
    },
    [
      refreshLoginHint,
      setAuthTab,
      setConfirmPassword,
      setEmail,
      setError,
      setPassword,
      setRegisterUsername,
    ],
  );

  const handleSetup = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      setError(null);
      if (!registerUsername.trim()) {
        setError('Укажите логин');
        return;
      }
      if (password.length < 8) {
        setError('Пароль должен быть не короче 8 символов');
        return;
      }
      if (password !== confirmPassword) {
        setError('Пароли не совпадают');
        return;
      }

      setBusy(true);
      try {
        const result = await setupProfile({
          username: registerUsername.trim(),
          password,
          email: email.trim(),
        });
        const username = registerUsername.trim();
        setLoginUsername(username);
        setRecoveryCode(result.recoveryCode);
        writePendingRecovery({ code: result.recoveryCode, username });
        setPassword('');
        setConfirmPassword('');
        setRegisterUsername('');
        setEmail('');
        setMode('recovery-code');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Не удалось создать профиль');
      } finally {
        setBusy(false);
      }
    },
    [
      confirmPassword,
      email,
      password,
      registerUsername,
      setBusy,
      setConfirmPassword,
      setEmail,
      setError,
      setLoginUsername,
      setMode,
      setPassword,
      setRecoveryCode,
      setRegisterUsername,
    ],
  );

  const handlePinLogin = useCallback(
    async (pin: string) => {
      if (pinBusy) return;
      const target = resolvePinTarget(loginUsername);
      if (!target) return;

      const lockStatus = getPinLockStatus(target.id);
      if (lockStatus.locked) {
        const msg = t('auth.pinLocked', { time: formatPinLockTime(lockStatus.lockedUntil) });
        setPinError(msg);
        setError(msg);
        setLoginWithPin(false);
        return;
      }

      setPinError(null);
      setPinBusy(true);
      try {
        const result = await unlockProfileWithPinDetailed(target.id, pin);
        if (!result.ok) {
          if (result.reason === 'vault_unreadable') {
            const msg = t('auth.vaultUnreadable');
            setPinError(msg);
            setError(msg);
            setShowBackupRestore(true);
            setLoginWithPin(false);
            return;
          }
          const nextStatus = getPinLockStatus(target.id);
          if (nextStatus.locked) {
            const msg = t('auth.pinLocked', { time: formatPinLockTime(nextStatus.lockedUntil) });
            setPinError(msg);
            setError(msg);
            setLoginWithPin(false);
          } else {
            setPinError(t('auth.pinAttemptsLeft', { count: nextStatus.remainingAttempts }));
          }
          return;
        }
        await finishAuthEntry();
      } finally {
        setPinBusy(false);
      }
    },
    [
      finishAuthEntry,
      loginUsername,
      pinBusy,
      setError,
      setLoginWithPin,
      setPinBusy,
      setPinError,
      setShowBackupRestore,
      t,
    ],
  );

  const handleBackupFileSelect = useCallback(
    (file: File | null) => {
      setBackupPreview(null);
      setBackupFileError(null);
      if (!file) return;

      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const result = parseAppDataBackup(text);
        if (result.error || !result.backup) {
          setBackupFileError(result.error ?? t('auth.backupFileInvalid'));
          return;
        }
        setBackupPreview(result.backup);
      };
      reader.onerror = () => setBackupFileError(t('auth.backupFileInvalid'));
      reader.readAsText(file, 'utf-8');
    },
    [setBackupFileError, setBackupPreview, t],
  );

  const handleBackupRestore = useCallback(async () => {
    setError(null);
    setBackupFileError(null);
    if (!loginUsername.trim()) {
      setError('Укажите логин');
      return;
    }
    if (!password) {
      setError('Укажите пароль');
      return;
    }
    if (!backupPreview) {
      setBackupFileError(t('auth.backupFileRequired'));
      return;
    }

    const profile = findProfileByUsername(loginUsername);
    if (!profile) {
      setError('Профиль с таким логином не найден');
      return;
    }

    setBackupRestoreBusy(true);
    try {
      const integrity = await verifyBackupIntegrityWithPassword(
        profile.id,
        password,
        backupPreview,
      );
      if (integrity === 'tampered') {
        const proceed = window.confirm(t('auth.backupIntegrityMismatchConfirm'));
        if (!proceed) {
          setBackupFileError(t('auth.backupIntegrityFailed'));
          return;
        }
      } else if (integrity === 'unsigned') {
        const proceed = window.confirm(t('auth.backupUnsignedConfirm'));
        if (!proceed) return;
      }

      const reseal = await resealProfileVault(profile.id, password, backupPreview);
      if (!reseal.ok) {
        if (reseal.reason === 'wrong_password') {
          setError(t('auth.wrongPassword'));
        } else {
          setError(t('auth.vaultResealFailed'));
        }
        return;
      }

      const unlock = await unlockProfileDetailed(profile.id, password);
      if (!unlock.ok) {
        setError(
          unlock.reason === 'vault_unreadable'
            ? t('auth.vaultResealFailed')
            : t('auth.wrongPassword'),
        );
        return;
      }

      setPassword('');
      setBackupPreview(null);
      setShowBackupRestore(false);
      await finishAuthEntry();
    } finally {
      setBackupRestoreBusy(false);
    }
  }, [
    backupPreview,
    finishAuthEntry,
    loginUsername,
    password,
    setBackupFileError,
    setBackupPreview,
    setBackupRestoreBusy,
    setError,
    setPassword,
    setShowBackupRestore,
    t,
  ]);

  const handleLogin = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      setError(null);
      if (!loginUsername.trim()) {
        setError('Укажите логин');
        return;
      }
      if (!password) {
        setError('Укажите пароль');
        return;
      }
      if (listProfiles().length === 0) {
        setError('Профиль не найден — создайте его на вкладке «Регистрация»');
        return;
      }

      const profile = findProfileByUsername(loginUsername);
      if (!profile) {
        setError('Профиль с таким логином не найден');
        return;
      }

      setBusy(true);
      try {
        const result = await unlockProfileDetailed(profile.id, password);
        if (!result.ok) {
          if (result.reason === 'vault_unreadable') {
            setError(t('auth.vaultUnreadable'));
            setShowBackupRestore(true);
          } else {
            setError(t('auth.wrongPassword'));
          }
          return;
        }
        setPassword('');
        await finishAuthEntry();
      } finally {
        setBusy(false);
      }
    },
    [
      finishAuthEntry,
      loginUsername,
      password,
      setBusy,
      setError,
      setPassword,
      setShowBackupRestore,
      t,
    ],
  );

  const handleRecoveryReset = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      setError(null);
      if (!loginUsername.trim()) {
        setError('Укажите логин');
        return;
      }
      const profile = findProfileByUsername(loginUsername);
      if (!profile) {
        setError('Профиль с таким логином не найден');
        return;
      }
      if (newPassword.length < 8) {
        setError('Новый пароль должен быть не короче 8 символов');
        return;
      }
      if (newPassword !== confirmNewPassword) {
        setError('Пароли не совпадают');
        return;
      }

      setBusy(true);
      try {
        const valid = await verifyRecoveryCode(profile.id, recoveryInput);
        if (!valid) {
          setError('Неверный код восстановления');
          return;
        }
        const ok = await resetPasswordWithRecovery(profile.id, recoveryInput, newPassword);
        if (!ok) {
          setError('Не удалось сменить пароль');
          return;
        }
        setRecoveryInput('');
        setNewPassword('');
        setConfirmNewPassword('');
        setConfirmNewPassword('');
        await finishAuthEntry();
      } finally {
        setBusy(false);
      }
    },
    [
      confirmNewPassword,
      finishAuthEntry,
      loginUsername,
      newPassword,
      recoveryInput,
      setBusy,
      setConfirmNewPassword,
      setError,
      setNewPassword,
      setRecoveryInput,
    ],
  );

  return {
    switchAuthTab,
    handleSetup,
    handlePinLogin,
    handleBackupFileSelect,
    handleBackupRestore,
    handleLogin,
    handleRecoveryReset,
  };
}
