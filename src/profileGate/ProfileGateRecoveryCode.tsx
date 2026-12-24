import { AlertTriangle, Copy } from 'lucide-react';
import { Shell } from '@/profileGate/ProfileGateShell';

type Props = {
  recoveryCode: string;
  copied: boolean;
  copyRecoveryCode: () => void | Promise<void>;
  enterApp: () => void | Promise<void>;
};

export default function ProfileGateRecoveryCode({
  recoveryCode,
  copied,
  copyRecoveryCode,
  enterApp,
}: Props) {
  return (
    <Shell>
      <div className="rounded-xl border border-amber-500/20 bg-ink-900 p-6 shadow-2xl">
        <div className="mb-4 flex items-start gap-3">
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-400" />
          <div>
            <h1 className="text-lg font-semibold">Сохраните код восстановления</h1>
            <p className="mt-1 text-xs leading-relaxed text-ink-500">
              Он понадобится, если забудете пароль. Без этого кода восстановить данные будет
              нельзя.
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-ink-700 bg-ink-950 px-4 py-3">
          <p className="text-center font-mono text-lg tracking-widest text-accent">
            {recoveryCode}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void copyRecoveryCode()}
          className="fluent-focus mt-3 inline-flex items-center gap-2 text-xs text-ink-400 transition hover:text-ink-200"
        >
          <Copy size={14} />
          {copied ? 'Скопировано' : 'Копировать код'}
        </button>

        <button
          type="button"
          data-testid="auth-recovery-continue"
          onClick={() => void enterApp()}
          className="fluent-focus mt-5 w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-ink-950 transition hover:bg-accent-strong"
        >
          Я сохранил код — войти
        </button>
      </div>
    </Shell>
  );
}
