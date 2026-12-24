import type { FormEvent } from 'react';
import { KeyRound, LayoutGrid } from 'lucide-react';
import PinPad from '@/PinPad';
import { APP_ICON_URL, APP_VERSION_LABEL } from '@/appMeta';
import { summarizeBackup } from '@/appDataBackup';
import {
  getProfilePinLength,
  listProfiles,
  shouldSuggestLongerPin,
} from '@/profileVault';
import SettingsModal from '@/SettingsModal';
import EmergencyRestorePanel from '@/EmergencyRestorePanel';
import { usePreferences } from '@/PreferencesContext';
import { AuthTabs, Field, Shell, type AuthTab } from '@/profileGate/ProfileGateShell';
import type { GateMode } from '@/profileGate/ProfileGateShell';
import type { AppDataBackup } from '@/appDataBackup';
import { writePendingRecovery } from '@/profileGate/pendingRecovery';

type PinProfile = { id: string; username: string } | null;
type PinLockStatus = { locked: boolean; lockedUntil: Date | null } | null;

type Props = {
  authTab: AuthTab;
  switchAuthTab: (tab: AuthTab) => void;
  handleChartsOnlyLaunch: () => void;
  chartsOnlyHint: boolean;
  loginWithPin: boolean;
  pinProfile: PinProfile;
  showSettings: boolean;
  setShowSettings: (open: boolean) => void;
  pinLockMessage: string | null;
  pinLockStatus: PinLockStatus;
  loginUsername: string;
  setLoginUsername: (value: string) => void;
  password: string;
  setPassword: (value: string) => void;
  error: string | null;
  setError: (value: string | null) => void;
  busy: boolean;
  handleLogin: (e: FormEvent) => void | Promise<void>;
  setLoginWithPin: (value: boolean) => void;
  pinError: string | null;
  setPinError: (value: string | null) => void;
  handlePinLogin: (pin: string) => void | Promise<void>;
  pinBusy: boolean;
  setMode: (mode: GateMode) => void;
  showBackupRestore: boolean;
  setShowBackupRestore: (value: boolean | ((open: boolean) => boolean)) => void;
  handleBackupFileSelect: (file: File | null) => void;
  backupFileError: string | null;
  setBackupFileError: (value: string | null) => void;
  backupPreview: AppDataBackup | null;
  backupRestoreBusy: boolean;
  handleBackupRestore: () => void | Promise<void>;
  registerUsername: string;
  setRegisterUsername: (value: string) => void;
  email: string;
  setEmail: (value: string) => void;
  confirmPassword: string;
  setConfirmPassword: (value: string) => void;
  handleSetup: (e: FormEvent) => void | Promise<void>;
  showEmergencyRestore: boolean;
  setShowEmergencyRestore: (value: boolean | ((open: boolean) => boolean)) => void;
  finishAuthEntry: () => Promise<void>;
  setRecoveryCode: (value: string) => void;
};

export default function ProfileGateAuthScreen({
  authTab,
  switchAuthTab,
  handleChartsOnlyLaunch,
  chartsOnlyHint,
  loginWithPin,
  pinProfile,
  showSettings,
  setShowSettings,
  pinLockMessage,
  pinLockStatus,
  loginUsername,
  setLoginUsername,
  password,
  setPassword,
  error,
  setError,
  busy,
  handleLogin,
  setLoginWithPin,
  pinError,
  setPinError,
  handlePinLogin,
  pinBusy,
  setMode,
  showBackupRestore,
  setShowBackupRestore,
  handleBackupFileSelect,
  backupFileError,
  setBackupFileError,
  backupPreview,
  backupRestoreBusy,
  handleBackupRestore,
  registerUsername,
  setRegisterUsername,
  email,
  setEmail,
  confirmPassword,
  setConfirmPassword,
  handleSetup,
  showEmergencyRestore,
  setShowEmergencyRestore,
  finishAuthEntry,
  setRecoveryCode,
}: Props) {
  const { t } = usePreferences();

  return (
    <>
      <Shell onOpenSettings={() => setShowSettings(true)}>
        <div className="rounded-xl border border-ink-800 bg-ink-900 p-6 shadow-2xl">
          <div className="mb-1 flex items-center gap-3">
            <img
              src={APP_ICON_URL}
              alt=""
              className="h-10 w-10 shrink-0 rounded-[9px] shadow-md shadow-black/30"
              width={40}
              height={40}
            />
            <div>
              <h1 className="text-lg font-semibold">{t('app.title')}</h1>
              <p className="text-xs text-ink-500">{APP_VERSION_LABEL}</p>
            </div>
          </div>

          <AuthTabs active={authTab} onChange={switchAuthTab} />

          <button
            type="button"
            onClick={handleChartsOnlyLaunch}
            className="fluent-focus mb-4 flex w-full items-center justify-center gap-2 rounded-lg border border-ink-700 bg-ink-950 py-2.5 text-sm font-medium text-ink-200 transition hover:border-accent/40 hover:text-accent"
          >
            <LayoutGrid size={16} />
            {t('auth.chartsOnly')}
          </button>
          {chartsOnlyHint ? (
            <p className="mb-4 rounded-lg border border-accent/20 bg-accent/5 px-3 py-2 text-xs text-ink-400">
              {t('auth.chartsOnlyLoginFirst')}
            </p>
          ) : null}

          {authTab === 'login' ? (
            <>
              {!(loginWithPin && pinProfile) && listProfiles().length === 0 && (
                <div className="mb-4 rounded-lg border border-ink-800 bg-ink-950 px-3 py-2 text-xs text-ink-500">
                  <p>Профилей пока нет — старый логин не сработает, пока не создадите профиль заново.</p>
                  <button
                    type="button"
                    onClick={() => switchAuthTab('register')}
                    className="fluent-focus mt-2 text-xs font-medium text-accent transition hover:text-accent-strong"
                  >
                    Перейти к регистрации →
                  </button>
                </div>
              )}

              {loginWithPin && pinProfile && !showSettings ? (
                <div className="space-y-3">
                  <p className="rounded-lg border border-ink-800 bg-ink-950 px-3 py-2 text-xs text-ink-500">
                    {t('auth.pinSecurityNote')}
                  </p>
                  {shouldSuggestLongerPin(pinProfile.id) ? (
                    <p className="rounded-lg border border-accent/20 bg-accent/5 px-3 py-2 text-xs text-ink-400">
                      {t('auth.pinLegacyHint')}
                    </p>
                  ) : null}
                  <PinPad
                    title={t('auth.pinTitle')}
                    subtitle={t('auth.pinSubtitle', { name: pinProfile.username })}
                    pinLength={getProfilePinLength(pinProfile.id)}
                    error={pinError}
                    busy={pinBusy}
                    onComplete={(pin) => void handlePinLogin(pin)}
                    onUsePassword={() => {
                      setLoginWithPin(false);
                      setPinError(null);
                    }}
                    usePasswordLabel={t('auth.usePassword')}
                  />
                </div>
              ) : (
                <>
                  {pinLockMessage && (
                    <p className="mb-4 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
                      {pinLockMessage}
                    </p>
                  )}

                  <form
                    className="space-y-4"
                    data-testid="auth-login-form"
                    onSubmit={(e) => void handleLogin(e)}
                  >
                    <Field
                      label={t('auth.username')}
                      value={loginUsername}
                      onChange={setLoginUsername}
                      placeholder={t('auth.usernamePlaceholder')}
                      autoComplete="username"
                      testId="auth-login-username"
                    />
                    <Field
                      label={t('auth.password')}
                      type="password"
                      value={password}
                      onChange={setPassword}
                      autoComplete="current-password"
                      testId="auth-login-password"
                    />
                    {error && (
                      <p className="text-sm text-danger" data-testid="auth-error">
                        {error}
                      </p>
                    )}
                    <button
                      type="submit"
                      data-testid="auth-login-submit"
                      disabled={busy || !loginUsername.trim() || !password}
                      className="fluent-focus w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-ink-950 transition hover:bg-accent-strong disabled:opacity-50"
                    >
                      {busy ? t('auth.loading') : t('auth.signIn')}
                    </button>
                  </form>

                  {pinProfile && (
                    <button
                      type="button"
                      disabled={pinLockStatus?.locked}
                      onClick={() => {
                        if (pinLockStatus?.locked) {
                          setError(pinLockMessage);
                          setPinError(pinLockMessage);
                          return;
                        }
                        setLoginWithPin(true);
                        setError(null);
                        setPinError(null);
                      }}
                      className="fluent-focus mt-4 w-full text-center text-xs text-ink-500 transition hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {t('auth.usePin')}
                    </button>
                  )}

                  {listProfiles().length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setMode('recovery');
                      }}
                      className="fluent-focus mt-4 flex items-center gap-1.5 text-xs text-ink-500 transition hover:text-accent"
                    >
                      <KeyRound size={13} />
                      {t('auth.forgotPassword')}
                    </button>
                  )}

                  {listProfiles().length > 0 && (
                    <div className="mt-4 border-t border-ink-800 pt-4">
                      <button
                        type="button"
                        onClick={() => {
                          setShowBackupRestore((open) => !open);
                          setBackupFileError(null);
                        }}
                        className="fluent-focus text-xs text-ink-500 transition hover:text-accent"
                      >
                        {showBackupRestore
                          ? t('auth.hideBackupRestore')
                          : t('auth.restoreFromBackup')}
                      </button>

                      {showBackupRestore && (
                        <div className="mt-3 space-y-3 rounded-lg border border-amber-500/20 bg-ink-950 p-3">
                          <p className="text-xs leading-relaxed text-ink-500">
                            {t('auth.backupRestoreHint')}
                          </p>
                          <label className="block">
                            <span className="mb-1.5 block text-xs font-medium text-ink-400">
                              {t('auth.backupFile')}
                            </span>
                            <input
                              type="file"
                              accept="application/json,.json"
                              onChange={(e) =>
                                handleBackupFileSelect(e.target.files?.[0] ?? null)
                              }
                              className="block w-full text-xs text-ink-400 file:mr-3 file:rounded-md file:border-0 file:bg-ink-800 file:px-2 file:py-1.5 file:text-xs file:text-ink-200"
                            />
                          </label>
                          {backupFileError && (
                            <p className="text-xs text-danger">{backupFileError}</p>
                          )}
                          {backupPreview && (
                            <p className="text-xs text-ink-500">
                              {t('auth.backupPreview', {
                                trades: summarizeBackup(backupPreview).trades,
                                holdings: summarizeBackup(backupPreview).holdings,
                                spotPurchases: summarizeBackup(backupPreview).spotPurchases,
                              })}
                            </p>
                          )}
                          <button
                            type="button"
                            disabled={
                              backupRestoreBusy ||
                              !backupPreview ||
                              !password ||
                              !loginUsername.trim()
                            }
                            onClick={() => void handleBackupRestore()}
                            className="fluent-focus w-full rounded-lg border border-accent/40 bg-accent/10 py-2 text-xs font-medium text-accent transition hover:bg-accent/15 disabled:opacity-50"
                          >
                            {backupRestoreBusy
                              ? t('auth.loading')
                              : t('auth.restoreVaultAndSignIn')}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <p className="mb-4 rounded-lg border border-ink-800 bg-ink-950 px-3 py-2 text-xs text-ink-500">
                {t('auth.profileHint')}
              </p>

              <form
                className="space-y-4"
                data-testid="auth-register-form"
                onSubmit={(e) => void handleSetup(e)}
              >
                <Field
                  label={t('auth.username')}
                  value={registerUsername}
                  onChange={setRegisterUsername}
                  placeholder={t('auth.usernamePlaceholder')}
                  autoComplete="username"
                  testId="auth-register-username"
                />
                <Field
                  label={t('auth.email')}
                  value={email}
                  onChange={setEmail}
                  placeholder={t('auth.emailPlaceholder')}
                  autoComplete="email"
                  testId="auth-register-email"
                />
                <Field
                  label={t('auth.password')}
                  type="password"
                  value={password}
                  onChange={setPassword}
                  placeholder={t('auth.passwordPlaceholder')}
                  autoComplete="new-password"
                  testId="auth-register-password"
                />
                <Field
                  label={t('auth.confirmPassword')}
                  type="password"
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                  autoComplete="new-password"
                  testId="auth-register-confirm"
                />

                {error && (
                  <p className="text-sm text-danger" data-testid="auth-error">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  data-testid="auth-register-submit"
                  disabled={busy}
                  className="fluent-focus w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-ink-950 transition hover:bg-accent-strong disabled:opacity-50"
                >
                  {busy ? t('auth.loading') : t('auth.createProfile')}
                </button>
              </form>
            </>
          )}

          <div className="mt-6 border-t border-ink-800 pt-4">
            <button
              type="button"
              onClick={() => setShowEmergencyRestore((open) => !open)}
              className="fluent-focus text-xs text-rose-300/90 transition hover:text-rose-200"
            >
              {showEmergencyRestore
                ? t('auth.hideEmergencyRestore')
                : t('auth.emergencyRestore')}
            </button>

            {showEmergencyRestore && (
              <EmergencyRestorePanel
                username={authTab === 'register' ? registerUsername : loginUsername}
                password={password}
                onUsernameChange={(value) => {
                  if (authTab === 'register') setRegisterUsername(value);
                  else setLoginUsername(value);
                }}
                onPasswordChange={setPassword}
                onUnlocked={async () => {
                  setPassword('');
                  setShowEmergencyRestore(false);
                  await finishAuthEntry();
                }}
                onProfileCreated={({ recoveryCode: code, username }) => {
                  setLoginUsername(username);
                  setRecoveryCode(code);
                  writePendingRecovery({ code, username });
                  setPassword('');
                  setShowEmergencyRestore(false);
                  setMode('recovery-code');
                }}
              />
            )}
          </div>
        </div>
      </Shell>
      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
    </>
  );
}
