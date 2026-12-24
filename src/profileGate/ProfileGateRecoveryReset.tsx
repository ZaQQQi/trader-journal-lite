import type { FormEvent } from 'react';
import { Field, Shell } from '@/profileGate/ProfileGateShell';
import type { AuthTab } from '@/profileGate/ProfileGateShell';
import type { GateMode } from '@/profileGate/ProfileGateShell';

type RecoveryProfile = { username: string } | null;

type Props = {
  loginUsername: string;
  setLoginUsername: (value: string) => void;
  recoveryProfile: RecoveryProfile;
  recoveryInput: string;
  setRecoveryInput: (value: string) => void;
  newPassword: string;
  setNewPassword: (value: string) => void;
  confirmNewPassword: string;
  setConfirmNewPassword: (value: string) => void;
  error: string | null;
  busy: boolean;
  handleRecoveryReset: (e: FormEvent) => void | Promise<void>;
  setError: (value: string | null) => void;
  setMode: (mode: GateMode) => void;
  setAuthTab: (tab: AuthTab) => void;
};

export default function ProfileGateRecoveryReset({
  loginUsername,
  setLoginUsername,
  recoveryProfile,
  recoveryInput,
  setRecoveryInput,
  newPassword,
  setNewPassword,
  confirmNewPassword,
  setConfirmNewPassword,
  error,
  busy,
  handleRecoveryReset,
  setError,
  setMode,
  setAuthTab,
}: Props) {
  return (
    <Shell>
      <div className="rounded-xl border border-ink-800 bg-ink-900 p-6 shadow-2xl">
        <h1 className="text-lg font-semibold">Сброс пароля</h1>
        <p className="mt-1 text-xs text-ink-500">
          Введите код восстановления и задайте новый пароль
        </p>

        <form className="mt-4 space-y-4" onSubmit={(e) => void handleRecoveryReset(e)}>
          <Field
            label="Логин"
            value={loginUsername}
            onChange={setLoginUsername}
            placeholder="Введите логин"
            autoComplete="username"
          />
          {recoveryProfile && (
            <p className="-mt-2 text-xs text-ink-500">
              Профиль: <span className="text-ink-300">{recoveryProfile.username}</span>
            </p>
          )}
          <Field
            label="Код восстановления"
            value={recoveryInput}
            onChange={setRecoveryInput}
            placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
          />
          <Field
            label="Новый пароль"
            type="password"
            value={newPassword}
            onChange={setNewPassword}
            autoComplete="new-password"
          />
          <Field
            label="Повторите новый пароль"
            type="password"
            value={confirmNewPassword}
            onChange={setConfirmNewPassword}
            autoComplete="new-password"
          />
          {error && <p className="text-sm text-danger">{error}</p>}
          <button
            type="submit"
            disabled={busy || !loginUsername.trim()}
            className="fluent-focus w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-ink-950 transition hover:bg-accent-strong disabled:opacity-50"
          >
            {busy ? 'Сохранение…' : 'Сменить пароль и войти'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            setError(null);
            setMode('auth');
            setAuthTab('login');
          }}
          className="fluent-focus mt-4 text-xs text-ink-500 transition hover:text-ink-300"
        >
          ← Назад ко входу
        </button>
      </div>
    </Shell>
  );
}
