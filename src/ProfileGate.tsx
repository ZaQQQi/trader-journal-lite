import { lazy, Suspense, useEffect } from 'react';
import { ProfileProvider } from '@/ProfileContext';
import ProfileGateAuthScreen from '@/profileGate/ProfileGateAuthScreen';
import ProfileGateChartsOnly from '@/profileGate/ProfileGateChartsOnly';
import ProfileGateLoading from '@/profileGate/ProfileGateLoading';
import ProfileGateRecoveryCode from '@/profileGate/ProfileGateRecoveryCode';
import ProfileGateRecoveryReset from '@/profileGate/ProfileGateRecoveryReset';
import { useProfileGate } from '@/profileGate/useProfileGate';

/** Lazy so auth chunk does not own App/Journal modules (avoids JournalView→ProfileGate cycle). */
const App = lazy(() => import('@/App'));

export default function ProfileGate() {
  const gate = useProfileGate();
  useEffect(() => {
    const bridge = window.traderJournalDesktop?.tradesWidget;
    bridge?.setUnlocked?.(gate.mode === 'app');
    return () => bridge?.setUnlocked?.(false);
  }, [gate.mode]);

  if (gate.mode === 'loading') {
    return (
      <ProfileGateLoading
        showSettings={gate.showSettings}
        setShowSettings={gate.setShowSettings}
      />
    );
  }

  if (gate.mode === 'charts-only') {
    return (
      <ProfileGateChartsOnly
        detachedChartsOpen={gate.detachedChartsOpen}
        showSettings={gate.showSettings}
        setShowSettings={gate.setShowSettings}
        enterApp={gate.enterApp}
      />
    );
  }

  if (gate.mode === 'auth') {
    return (
      <ProfileGateAuthScreen
        authTab={gate.authTab}
        switchAuthTab={gate.switchAuthTab}
        handleChartsOnlyLaunch={gate.handleChartsOnlyLaunch}
        chartsOnlyHint={gate.chartsOnlyHint}
        loginWithPin={gate.loginWithPin}
        pinProfile={gate.pinProfile}
        showSettings={gate.showSettings}
        setShowSettings={gate.setShowSettings}
        pinLockMessage={gate.pinLockMessage}
        pinLockStatus={gate.pinLockStatus}
        loginUsername={gate.loginUsername}
        setLoginUsername={gate.setLoginUsername}
        password={gate.password}
        setPassword={gate.setPassword}
        error={gate.error}
        setError={gate.setError}
        busy={gate.busy}
        handleLogin={gate.handleLogin}
        setLoginWithPin={gate.setLoginWithPin}
        pinError={gate.pinError}
        setPinError={gate.setPinError}
        handlePinLogin={gate.handlePinLogin}
        pinBusy={gate.pinBusy}
        setMode={gate.setMode}
        showBackupRestore={gate.showBackupRestore}
        setShowBackupRestore={gate.setShowBackupRestore}
        handleBackupFileSelect={gate.handleBackupFileSelect}
        backupFileError={gate.backupFileError}
        setBackupFileError={gate.setBackupFileError}
        backupPreview={gate.backupPreview}
        backupRestoreBusy={gate.backupRestoreBusy}
        handleBackupRestore={gate.handleBackupRestore}
        registerUsername={gate.registerUsername}
        setRegisterUsername={gate.setRegisterUsername}
        email={gate.email}
        setEmail={gate.setEmail}
        confirmPassword={gate.confirmPassword}
        setConfirmPassword={gate.setConfirmPassword}
        handleSetup={gate.handleSetup}
        showEmergencyRestore={gate.showEmergencyRestore}
        setShowEmergencyRestore={gate.setShowEmergencyRestore}
        finishAuthEntry={gate.finishAuthEntry}
        setRecoveryCode={gate.setRecoveryCode}
      />
    );
  }

  if (gate.mode === 'recovery-code') {
    return (
      <ProfileGateRecoveryCode
        recoveryCode={gate.recoveryCode}
        copied={gate.copied}
        copyRecoveryCode={gate.copyRecoveryCode}
        enterApp={gate.enterApp}
      />
    );
  }

  if (gate.mode === 'recovery') {
    return (
      <ProfileGateRecoveryReset
        loginUsername={gate.loginUsername}
        setLoginUsername={gate.setLoginUsername}
        recoveryProfile={gate.recoveryProfile}
        recoveryInput={gate.recoveryInput}
        setRecoveryInput={gate.setRecoveryInput}
        newPassword={gate.newPassword}
        setNewPassword={gate.setNewPassword}
        confirmNewPassword={gate.confirmNewPassword}
        setConfirmNewPassword={gate.setConfirmNewPassword}
        error={gate.error}
        busy={gate.busy}
        handleRecoveryReset={gate.handleRecoveryReset}
        setError={gate.setError}
        setMode={gate.setMode}
        setAuthTab={gate.setAuthTab}
      />
    );
  }

  return (
    <ProfileProvider onLock={gate.handleLock}>
      <Suspense
        fallback={
          <div className="flex h-full min-h-0 items-center justify-center overflow-y-auto bg-ink-950 text-sm text-ink-400">
            Загрузка журнала…
          </div>
        }
      >
        <App />
      </Suspense>
    </ProfileProvider>
  );
}
