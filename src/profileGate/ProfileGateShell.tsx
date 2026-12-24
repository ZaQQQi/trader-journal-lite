import { Settings } from 'lucide-react';
import { usePreferences } from '@/PreferencesContext';

export type AuthTab = 'login' | 'register';

export type GateMode = 'loading' | 'auth' | 'recovery' | 'recovery-code' | 'charts-only' | 'app';

export function Shell({
  children,
  onOpenSettings,
}: {
  children: React.ReactNode;
  onOpenSettings?: () => void;
}) {
  const { t } = usePreferences();
  return (
    <div className="relative flex h-full min-h-0 items-center justify-center overflow-y-auto bg-ink-950 px-4 py-8 text-ink-100">
      {onOpenSettings && (
        <button
          type="button"
          onClick={onOpenSettings}
          title={t('nav.settings')}
          className="fluent-focus absolute right-4 top-4 rounded-lg border border-ink-800 p-2 text-ink-400 transition hover:bg-ink-900 hover:text-ink-200"
        >
          <Settings size={16} />
        </button>
      )}
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}

export function Field({
  label,
  type = 'text',
  value,
  onChange,
  placeholder,
  autoComplete,
  testId,
}: {
  label: string;
  type?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  testId?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-ink-400">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        data-testid={testId}
        className="w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2.5 text-sm text-ink-100 outline-none focus:border-accent"
      />
    </label>
  );
}

export function AuthTabs({ active, onChange }: { active: AuthTab; onChange: (tab: AuthTab) => void }) {
  const { t } = usePreferences();
  const tabClass = (tab: AuthTab) =>
    `fluent-focus flex-1 rounded-md py-2 text-sm font-medium transition ${
      active === tab
        ? 'bg-accent/15 text-accent'
        : 'text-ink-500 hover:bg-ink-800 hover:text-ink-300'
    }`;

  return (
    <div className="mb-5 flex rounded-lg border border-ink-800 bg-ink-950 p-1" data-testid="auth-tabs">
      <button
        type="button"
        data-testid="auth-tab-login"
        className={tabClass('login')}
        onClick={() => onChange('login')}
      >
        {t('auth.login')}
      </button>
      <button
        type="button"
        data-testid="auth-tab-register"
        className={tabClass('register')}
        onClick={() => onChange('register')}
      >
        {t('auth.register')}
      </button>
    </div>
  );
}

export function formatPinLockTime(until: Date | null): string {
  if (!until) return '';
  return until.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}
