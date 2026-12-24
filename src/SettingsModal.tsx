import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Code2,
  Globe,
  KeyRound,
  LayoutDashboard,
  LayoutList,
  Lock,
  Maximize2,
  Minimize2,
  RefreshCw,
  Palette,
  Settings,
  Shield,
  Target,
  TrendingUp,
  Volume2,
  X,
} from 'lucide-react';
import { useAppDataOptional } from '@/AppDataContext';
import BackupRestorePanel, { type BackupRestorePayload } from '@/BackupRestorePanel';
import BackupPathsPanel from '@/BackupPathsPanel';
import DesktopSyncPanel from '@/DesktopSyncPanel';
import DeveloperPanel from '@/DeveloperPanel';
import JournalTaxonomySettingsTab from '@/JournalTaxonomySettingsTab';
import GoalsLimitsSettingsTab from '@/GoalsLimitsSettingsTab';
import LayoutsSettingsTab from '@/layouts/LayoutsSettingsTab';
import OnchainRpcSettingsSection from '@/OnchainRpcSettingsSection';
import EmergencyBackupPanel from '@/EmergencyBackupPanel';
import { type AppDataBackup } from '@/appDataBackup';
import { LOCALE_LABELS } from '@/i18n';
import { usePreferences } from '@/PreferencesContext';
import { saveCurrentWindowBounds, supportsWindowBoundsUi, isElectronDesktop, loadCloseBehavior, saveCloseBehavior, type CloseBehaviorMode } from '@/windowControls';
import {
  fetchDesktopUpdateState,
  setDesktopUpdateCheckEnabled,
} from '@/desktopUpdatesApi';
import {
  isUnlockPin,
  isValidPin,
  MAX_PIN_LENGTH,
  PIN_LENGTHS,
  RECOMMENDED_PIN_LENGTH,
  type PinLength,
} from '@/pinFormat';
import {
  changePinForSession,
  clearProfilePin,
  disablePinForSession,
  findProfileByUsername,
  getLastProfileId,
  getProfileMeta,
  getProfilePinLength,
  getSessionProfileId,
  hasPinEnabled,
  isProfileUnlocked,
  setupPin,
  setupPinWithActiveSession,
  type PinSetupResult,
} from '@/profileVault';
import { AUTO_LOCK_OPTIONS, CALENDAR_ALERT_MINUTES, type AppLocale, type AppTheme } from '@/preferencesStorage';

type Props = {
  onClose: () => void;
  onRestoreFromBackup?: (data: BackupRestorePayload) => void;
  onBuildEmergencyBackup?: () => AppDataBackup;
  onPrepareEmergencyBackup?: () => void | Promise<void>;
};

const THEMES: {
  id: AppTheme;
  labelKey:
    | 'settings.themeSlate'
    | 'settings.themeMetal'
    | 'settings.themeWin98'
    | 'settings.themeGlass'
    | 'settings.themeBybit'
    | 'settings.themeOkx'
    | 'settings.themeEmber'
    | 'settings.themeGoldDark';
  hintKey:
    | 'settings.themeSlateHint'
    | 'settings.themeMetalHint'
    | 'settings.themeWin98Hint'
    | 'settings.themeGlassHint'
    | 'settings.themeBybitHint'
    | 'settings.themeOkxHint'
    | 'settings.themeEmberHint'
    | 'settings.themeGoldDarkHint';
  swatch: string;
  swatchStyle?: CSSProperties;
}[] = [
  {
    id: 'slate',
    labelKey: 'settings.themeSlate',
    hintKey: 'settings.themeSlateHint',
    swatch: '#22d3ee',
  },
  {
    id: 'metal',
    labelKey: 'settings.themeMetal',
    hintKey: 'settings.themeMetalHint',
    swatch: '#8a96a8',
  },
  {
    id: 'win98',
    labelKey: 'settings.themeWin98',
    hintKey: 'settings.themeWin98Hint',
    swatch: '#000080',
  },
  {
    id: 'glass',
    labelKey: 'settings.themeGlass',
    hintKey: 'settings.themeGlassHint',
    swatch: '#5ac8fa',
    swatchStyle: {
      background: 'linear-gradient(135deg, #a78bfa 0%, #5ac8fa 50%, #38bdf8 100%)',
    },
  },
  {
    id: 'bybit',
    labelKey: 'settings.themeBybit',
    hintKey: 'settings.themeBybitHint',
    swatch: '#f7a600',
    swatchStyle: {
      background: 'linear-gradient(135deg, #0b0e11 0%, #f7a600 100%)',
    },
  },
  {
    id: 'okx',
    labelKey: 'settings.themeOkx',
    hintKey: 'settings.themeOkxHint',
    swatch: '#ffffff',
    swatchStyle: {
      background: 'linear-gradient(135deg, #000000 0%, #ffffff 100%)',
    },
  },
  {
    id: 'ember',
    labelKey: 'settings.themeEmber',
    hintKey: 'settings.themeEmberHint',
    swatch: '#ff8c00',
    swatchStyle: {
      background:
        'radial-gradient(circle at 30% 30%, rgba(255, 140, 0, 0.55) 0%, transparent 55%), #0a0a0a',
      boxShadow: '0 0 14px rgba(255, 140, 0, 0.45)',
    },
  },
  {
    id: 'gold-dark',
    labelKey: 'settings.themeGoldDark',
    hintKey: 'settings.themeGoldDarkHint',
    swatch: '#e8b644',
    swatchStyle: {
      background: 'linear-gradient(135deg, #000000 0%, #262b30 45%, #e8b644 100%)',
    },
  },
];

const LOCALES: AppLocale[] = ['ru', 'en'];

type SettingsTab =
  | 'general'
  | 'journal'
  | 'layouts'
  | 'goals'
  | 'pin'
  | 'security'
  | 'developer';

function PinField({
  label,
  value,
  onChange,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-ink-400">{label}</span>
      <input
        type="tel"
        inputMode="numeric"
        autoComplete="off"
        maxLength={maxLength}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, maxLength))}
        className="w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2.5 text-center font-mono text-lg tracking-[0.4em] text-ink-100 outline-none focus:border-accent"
      />
    </label>
  );
}

function PinLengthPicker({
  value,
  onChange,
  label,
  digitsLabel,
  recommendedLabel,
}: {
  value: PinLength;
  onChange: (value: PinLength) => void;
  label: string;
  digitsLabel: (n: number) => string;
  recommendedLabel: string;
}) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium text-ink-400">{label}</p>
      <div className="grid grid-cols-2 gap-2">
        {PIN_LENGTHS.map((length) => {
          const active = value === length;
          const recommended = length === RECOMMENDED_PIN_LENGTH;
          return (
            <button
              key={length}
              type="button"
              onClick={() => onChange(length)}
              className={`fluent-focus rounded-lg border px-3 py-2 text-sm font-medium transition ${
                active
                  ? 'border-accent/50 bg-accent/10 text-accent'
                  : 'border-ink-700 bg-ink-900 text-ink-300 hover:border-ink-600 hover:text-ink-100'
              }`}
            >
              {digitsLabel(length)}
              {recommended ? (
                <span className="mt-0.5 block text-[10px] font-normal text-ink-500">
                  {recommendedLabel}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function SettingsModal({
  onClose,
  onRestoreFromBackup,
  onBuildEmergencyBackup,
  onPrepareEmergencyBackup,
}: Props) {
  const { preferences, t, setTheme, setLocale, setAutoLockMinutes, updatePreferences } =
    usePreferences();
  const appData = useAppDataOptional();
  const [savedFlash, setSavedFlash] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [setupPassword, setSetupPassword] = useState('');
  const [setupUsername, setSetupUsername] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [changeNewPin, setChangeNewPin] = useState('');
  const [changeConfirmPin, setChangeConfirmPin] = useState('');
  const [disablePassword, setDisablePassword] = useState('');
  const [pinActive, setPinActive] = useState(false);
  const [pinStatus, setPinStatus] = useState<string | null>(null);
  const [setupPinLength, setSetupPinLength] = useState<PinLength>(RECOMMENDED_PIN_LENGTH);
  const [changePinLength, setChangePinLength] = useState<PinLength>(RECOMMENDED_PIN_LENGTH);
  const [forcePasswordForPin, setForcePasswordForPin] = useState(false);
  const [windowBoundsMessage, setWindowBoundsMessage] = useState<string | null>(null);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const [closeBehavior, setCloseBehavior] = useState<CloseBehaviorMode>('ask');
  const [checkUpdates, setCheckUpdates] = useState(true);
  const [updatesActive, setUpdatesActive] = useState(false);
  const tabsNavRef = useRef<HTMLElement | null>(null);
  const tabBtnRefs = useRef<Partial<Record<SettingsTab, HTMLButtonElement | null>>>({});
  const electronDesktop = isElectronDesktop();

  useEffect(() => {
    const el = tabBtnRefs.current[settingsTab];
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
  }, [settingsTab]);

  function onTabsWheel(e: ReactWheelEvent<HTMLElement>) {
    const nav = tabsNavRef.current;
    if (!nav) return;
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    if (nav.scrollWidth <= nav.clientWidth) return;
    e.preventDefault();
    nav.scrollLeft += e.deltaY;
  }

  const sessionProfileId = getSessionProfileId();
  const profileId = sessionProfileId ?? getLastProfileId();
  const sessionReady = isProfileUnlocked() && sessionProfileId != null;
  const pinTargetId = profileId;

  useEffect(() => {
    if (!electronDesktop) return;
    void loadCloseBehavior().then(setCloseBehavior);
    void fetchDesktopUpdateState().then((s) => {
      setCheckUpdates(s.checkEnabled !== false);
      setUpdatesActive(Boolean(s.updaterActive));
    });
  }, [electronDesktop]);

  useEffect(() => {
    const lastId = getLastProfileId();
    if (lastId) {
      const meta = getProfileMeta(lastId);
      if (meta) setSetupUsername(meta.username);
    }
  }, []);

  useEffect(() => {
    if (!pinTargetId) return;
    setPinActive(hasPinEnabled(pinTargetId));
    const stored = getProfilePinLength(pinTargetId);
    const nextLength =
      stored === 6 || stored === 8 ? stored : RECOMMENDED_PIN_LENGTH;
    setSetupPinLength(nextLength);
    setChangePinLength(nextLength);
  }, [pinTargetId]);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onEsc);
    };
  }, [onClose]);

  function flashSaved() {
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1200);
  }

  function handleTheme(theme: AppTheme) {
    setTheme(theme);
    flashSaved();
  }

  function handleLocale(locale: AppLocale) {
    setLocale(locale);
    flashSaved();
  }

  function handleAutoLock(minutes: number) {
    setAutoLockMinutes(minutes);
    flashSaved();
  }

  function handlePriceTickerToggle(enabled: boolean) {
    updatePreferences({ priceTickerEnabled: enabled });
    flashSaved();
  }

  function pinSetupErrorMessage(result: Extract<PinSetupResult, { ok: false }>): string {
    switch (result.reason) {
      case 'invalid_pin':
        return t('settings.pinInvalid');
      case 'wrong_password':
        return t('settings.pinWrongPassword');
      case 'not_logged_in':
        return t('settings.pinNeedLogin');
      case 'profile_not_found':
        return t('settings.pinProfileMissing');
      case 'save_failed':
      case 'pin_verify_failed':
      case 'vault_mismatch':
        return t('settings.pinSaveFailed');
      default:
        return t('settings.pinSaveFailed');
    }
  }

  async function handleSetupPin() {
    setPinError(null);
    setPinStatus(null);

    if (!isValidPin(newPin, setupPinLength)) {
      setPinError(t('settings.pinInvalid'));
      return;
    }
    if (newPin !== confirmPin) {
      setPinError(t('settings.pinMismatch'));
      return;
    }

    setPinBusy(true);
    setPinStatus(t('auth.loading'));
    try {
      let result: PinSetupResult;
      const usePassword = !sessionReady || forcePasswordForPin;

      if (!usePassword && sessionProfileId) {
        result = await setupPinWithActiveSession(sessionProfileId, newPin);
        if (!result.ok && result.reason === 'not_logged_in') {
          setForcePasswordForPin(true);
          setPinError(t('settings.pinNeedPassword'));
          return;
        }
      } else {
        const target =
          findProfileByUsername(setupUsername.trim()) ??
          (pinTargetId ? getProfileMeta(pinTargetId) : null);
        if (!target) {
          setPinError(t('settings.pinProfileMissing'));
          return;
        }
        if (!setupPassword) {
          setPinError(t('settings.pinNeedPassword'));
          return;
        }
        result = await setupPin(target.id, setupPassword, newPin);
      }

      if (!result.ok) {
        setPinError(pinSetupErrorMessage(result));
        return;
      }
      setSetupPassword('');
      setNewPin('');
      setConfirmPin('');
      setForcePasswordForPin(false);
      setPinActive(true);
      setPinStatus(t('settings.pinEnabled'));
      flashSaved();
    } catch (err) {
      setPinError(err instanceof Error ? err.message : t('settings.pinSaveFailed'));
    } finally {
      setPinBusy(false);
    }
  }

  async function handleClearBrokenPin() {
    setPinError(null);
    setPinStatus(null);
    const target =
      findProfileByUsername(setupUsername.trim()) ??
      (pinTargetId ? getProfileMeta(pinTargetId) : null);
    if (!target) {
      setPinError(t('settings.pinProfileMissing'));
      return;
    }
    if (!setupPassword) {
      setPinError(t('settings.pinNeedPassword'));
      return;
    }
    setPinBusy(true);
    try {
      const ok = await clearProfilePin(target.id, setupPassword);
      if (!ok) {
        setPinError(t('settings.pinWrongPassword'));
        return;
      }
      setPinActive(false);
      setPinStatus(t('settings.pinCleared'));
      flashSaved();
    } finally {
      setPinBusy(false);
    }
  }

  async function handleChangePin(e: FormEvent) {
    e.preventDefault();
    setPinError(null);
    if (!isUnlockPin(currentPin) || !isValidPin(changeNewPin, changePinLength)) {
      setPinError(t('settings.pinInvalid'));
      return;
    }
    if (changeNewPin !== changeConfirmPin) {
      setPinError(t('settings.pinMismatch'));
      return;
    }
    setPinBusy(true);
    try {
      const ok = await changePinForSession(currentPin, changeNewPin);
      if (!ok) {
        setPinError(t('settings.pinWrongCurrent'));
        return;
      }
      setCurrentPin('');
      setChangeNewPin('');
      setChangeConfirmPin('');
      flashSaved();
    } finally {
      setPinBusy(false);
    }
  }

  async function handleDisablePin(e: FormEvent) {
    e.preventDefault();
    setPinError(null);
    if (!disablePassword) {
      setPinError(t('settings.pinNeedPassword'));
      return;
    }
    setPinBusy(true);
    try {
      const ok = await disablePinForSession(disablePassword);
      if (!ok) {
        setPinError(t('settings.pinDisableFailed'));
        return;
      }
      setDisablePassword('');
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setPinActive(false);
      flashSaved();
    } finally {
      setPinBusy(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        data-testid="settings-modal"
        className="animate-fade-in flex max-h-[90vh] w-full max-w-[min(1000px,95vw)] flex-col overflow-hidden rounded-xl border border-ink-700 bg-ink-900 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-3 border-b border-ink-800 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-accent">
              <Settings size={18} />
            </div>
            <div>
              <h2 className="text-base font-semibold text-ink-100">{t('settings.title')}</h2>
              <p className="text-xs text-ink-500">{t('settings.subtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="fluent-focus rounded-lg p-2 text-ink-400 transition hover:bg-ink-800 hover:text-ink-200"
            aria-label={t('settings.close')}
          >
            <X size={18} />
          </button>
        </header>

        <nav
          ref={tabsNavRef}
          data-testid="settings-tabs"
          onWheel={onTabsWheel}
          className="settings-tabs-scroll flex flex-nowrap gap-1 overflow-x-auto overscroll-x-contain border-b border-ink-800 px-5 py-2"
        >
          {(
            [
              { id: 'general' as const, label: t('settings.tabGeneral'), icon: Globe },
              { id: 'journal' as const, label: t('settings.tabJournal'), icon: LayoutList },
              { id: 'layouts' as const, label: t('settings.tabLayouts'), icon: LayoutDashboard },
              { id: 'goals' as const, label: t('settings.tabGoals'), icon: Target },
              { id: 'pin' as const, label: t('settings.tabPin'), icon: KeyRound },
              { id: 'security' as const, label: t('settings.tabSecurity'), icon: Shield },
              { id: 'developer' as const, label: t('settings.tabDeveloper'), icon: Code2 },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = settingsTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                ref={(node) => {
                  tabBtnRefs.current[tab.id] = node;
                }}
                data-testid={`settings-tab-${tab.id}`}
                onClick={() => setSettingsTab(tab.id)}
                className={`fluent-focus inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-1.5 py-2 text-xs font-medium transition min-[1100px]:gap-1.5 min-[1100px]:px-2.5 ${
                  active
                    ? 'bg-accent/15 text-accent'
                    : 'text-ink-400 hover:bg-ink-850 hover:text-ink-200'
                }`}
              >
                <Icon size={14} className="shrink-0" aria-hidden />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-4 overflow-y-auto px-5 py-4 [scrollbar-gutter:stable]">
          {settingsTab === 'general' && (
            <>
          <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
            <div className="mb-3 flex items-center gap-2 text-ink-300">
              <Globe size={15} />
              <h3 className="text-sm font-medium">{t('settings.language')}</h3>
            </div>
            <div className="flex flex-wrap gap-2">
              {LOCALES.map((locale) => {
                const active = preferences.locale === locale;
                return (
                  <button
                    key={locale}
                    type="button"
                    onClick={() => handleLocale(locale)}
                    className={`fluent-focus rounded-lg border px-3 py-2 text-sm transition ${
                      active
                        ? 'border-accent/50 bg-accent/10 font-medium text-accent'
                        : 'border-ink-800 text-ink-300 hover:border-ink-700 hover:bg-ink-850'
                    }`}
                  >
                    {LOCALE_LABELS[locale]}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
            <div className="mb-3 flex items-center gap-2 text-ink-300">
              <Palette size={15} />
              <h3 className="text-sm font-medium">{t('settings.theme')}</h3>
            </div>
            <div className="grid grid-cols-2 gap-2 min-[720px]:grid-cols-3 min-[900px]:grid-cols-4">
              {THEMES.map((theme) => {
                const active = preferences.theme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => handleTheme(theme.id)}
                    className={`fluent-focus rounded-lg border p-3 text-left transition ${
                      active
                        ? 'border-accent/50 bg-accent/10'
                        : 'border-ink-800 bg-ink-900 hover:border-ink-700 hover:bg-ink-850'
                    }`}
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span
                        className="h-4 w-4 rounded-full ring-2 ring-ink-700"
                        style={theme.swatchStyle ?? { backgroundColor: theme.swatch }}
                      />
                      {active && <Check size={14} className="text-accent" />}
                    </div>
                    <p className="text-sm font-medium text-ink-100">{t(theme.labelKey)}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-ink-500">
                      {t(theme.hintKey)}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>
            </>
          )}

          {settingsTab === 'journal' && (
            <div className="mx-auto w-full max-w-2xl">
              <JournalTaxonomySettingsTab />
            </div>
          )}

          {settingsTab === 'layouts' && (
            <div className="mx-auto w-full max-w-3xl">
              <LayoutsSettingsTab />
            </div>
          )}

          {settingsTab === 'goals' && (
            <div className="mx-auto w-full max-w-2xl">
              <GoalsLimitsSettingsTab />
            </div>
          )}

          {settingsTab === 'pin' && (
          <section className="mx-auto w-full max-w-xl rounded-lg border border-ink-800 bg-ink-950/50 p-4">
            <div className="mb-1 flex items-center gap-2 text-ink-300">
              <KeyRound size={15} />
              <h3 className="text-sm font-medium">{t('settings.pin')}</h3>
            </div>
            <p className="mb-3 text-xs text-ink-500">
              {sessionReady && !forcePasswordForPin
                ? t('settings.pinHint')
                : t('settings.pinHintLogin')}
            </p>
            <p className="mb-3 text-xs text-ink-500">{t('settings.pinSecurityNote')}</p>

            {pinActive && (
              <p className="mb-3 rounded-lg border border-success/20 bg-success/5 px-3 py-2 text-xs text-success">
                {t('settings.pinEnabled')}
              </p>
            )}

            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void handleSetupPin();
              }}
            >
              {(!sessionReady || forcePasswordForPin) && (
                <>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-ink-400">
                      {t('auth.username')}
                    </span>
                    <input
                      type="text"
                      value={setupUsername}
                      onChange={(e) => setSetupUsername(e.target.value)}
                      autoComplete="username"
                      className="w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2.5 text-sm text-ink-100 outline-none focus:border-accent"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-ink-400">
                      {t('auth.password')}
                    </span>
                    <input
                      type="password"
                      value={setupPassword}
                      onChange={(e) => setSetupPassword(e.target.value)}
                      autoComplete="current-password"
                      className="w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2.5 text-sm text-ink-100 outline-none focus:border-accent"
                    />
                  </label>
                </>
              )}
              <PinLengthPicker
                label={t('settings.pinLength')}
                digitsLabel={(n) => t('settings.pinDigits', { n })}
                recommendedLabel={t('settings.pinRecommended')}
                value={setupPinLength}
                onChange={(length) => {
                  setSetupPinLength(length);
                  setNewPin((prev) => prev.slice(0, length));
                  setConfirmPin((prev) => prev.slice(0, length));
                }}
              />
              <PinField
                label={t('settings.pinNew')}
                value={newPin}
                onChange={setNewPin}
                maxLength={setupPinLength}
              />
              <PinField
                label={t('settings.pinConfirm')}
                value={confirmPin}
                onChange={setConfirmPin}
                maxLength={setupPinLength}
              />

              {(pinError || pinStatus) && (
                <div
                  className={`rounded-lg px-3 py-2 text-xs ${
                    pinError
                      ? 'border border-danger/30 bg-danger/10 text-danger'
                      : 'border border-success/20 bg-success/5 text-success'
                  }`}
                >
                  {pinError ?? pinStatus}
                </div>
              )}

              <button
                type="submit"
                disabled={pinBusy}
                onPointerDown={(e) => e.stopPropagation()}
                className="fluent-focus w-full cursor-pointer touch-manipulation rounded-lg bg-accent py-3 text-sm font-semibold text-ink-950 transition hover:bg-accent-strong active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {pinBusy
                  ? t('auth.loading')
                  : pinActive
                    ? t('settings.pinReplace')
                    : t('settings.pinEnable')}
              </button>
            </form>

            {pinActive && (
              <button
                type="button"
                disabled={pinBusy}
                onClick={() => void handleClearBrokenPin()}
                className="fluent-focus mt-3 w-full cursor-pointer rounded-lg border border-ink-700 px-4 py-2 text-xs text-ink-400 transition hover:bg-ink-800 hover:text-ink-200 disabled:opacity-50"
              >
                {t('settings.pinReset')}
              </button>
            )}

            {sessionReady && pinActive && (
              <div className="mt-4 space-y-4 border-t border-ink-800 pt-4">
                <form className="space-y-3" onSubmit={(e) => void handleChangePin(e)}>
                  <p className="text-xs font-medium text-ink-400">{t('settings.pinChange')}</p>
                  <PinField
                    label={t('settings.pinCurrent')}
                    value={currentPin}
                    onChange={setCurrentPin}
                    maxLength={MAX_PIN_LENGTH}
                  />
                  <PinLengthPicker
                    label={t('settings.pinLength')}
                    digitsLabel={(n) => t('settings.pinDigits', { n })}
                    recommendedLabel={t('settings.pinRecommended')}
                    value={changePinLength}
                    onChange={(length) => {
                      setChangePinLength(length);
                      setChangeNewPin((prev) => prev.slice(0, length));
                      setChangeConfirmPin((prev) => prev.slice(0, length));
                    }}
                  />
                  <PinField
                    label={t('settings.pinNew')}
                    value={changeNewPin}
                    onChange={setChangeNewPin}
                    maxLength={changePinLength}
                  />
                  <PinField
                    label={t('settings.pinConfirm')}
                    value={changeConfirmPin}
                    onChange={setChangeConfirmPin}
                    maxLength={changePinLength}
                  />
                  <button
                    type="submit"
                    disabled={pinBusy}
                    className="fluent-focus w-full cursor-pointer rounded-lg border border-ink-700 px-4 py-2 text-sm text-ink-200 transition hover:bg-ink-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {pinBusy ? t('auth.loading') : t('settings.pinChangeAction')}
                  </button>
                </form>

                <form className="space-y-3" onSubmit={(e) => void handleDisablePin(e)}>
                  <p className="text-xs font-medium text-ink-400">{t('settings.pinDisable')}</p>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-ink-400">
                      {t('auth.password')}
                    </span>
                    <input
                      type="password"
                      value={disablePassword}
                      onChange={(e) => setDisablePassword(e.target.value)}
                      autoComplete="current-password"
                      className="w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2.5 text-sm text-ink-100 outline-none focus:border-accent"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={pinBusy}
                    className="fluent-focus w-full cursor-pointer rounded-lg border border-danger/30 px-4 py-2 text-sm text-danger transition hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {pinBusy ? t('auth.loading') : t('settings.pinDisableAction')}
                  </button>
                </form>
              </div>
            )}

            {pinError && sessionReady && pinActive && (
              <p className="mt-2 text-xs text-danger">{pinError}</p>
            )}
          </section>
          )}

          {settingsTab === 'general' && (
            <>
          <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
            <div className="mb-1 flex items-center justify-between gap-3 text-ink-300">
              <div className="flex items-center gap-2">
                <TrendingUp size={15} />
                <h3 className="text-sm font-medium">{t('settings.priceTicker')}</h3>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-400">
                <input
                  type="checkbox"
                  checked={preferences.priceTickerEnabled}
                  onChange={(e) => handlePriceTickerToggle(e.target.checked)}
                  className="rounded border-ink-600 bg-ink-900 text-accent focus:ring-accent"
                />
                {t('settings.priceTickerEnabled')}
              </label>
            </div>
            <p className="text-xs text-ink-500">{t('settings.priceTickerHint')}</p>
          </section>

          <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
            <div className="mb-3 flex items-center gap-2 text-ink-300">
              <Volume2 size={15} />
              <h3 className="text-sm font-medium">{t('settings.sounds')}</h3>
            </div>
            <p className="mb-3 text-xs text-ink-500">{t('settings.soundsHint')}</p>
            <label className="mb-3 flex cursor-pointer items-center justify-between gap-3 text-sm text-ink-200">
              <span>{t('settings.uiSoundsEnabled')}</span>
              <input
                type="checkbox"
                checked={preferences.uiSoundsEnabled}
                onChange={(e) => updatePreferences({ uiSoundsEnabled: e.target.checked })}
                className="rounded border-ink-600 bg-ink-900 text-accent focus:ring-accent"
              />
            </label>
            <label className="mb-3 flex cursor-pointer items-center justify-between gap-3 text-sm text-ink-200">
              <span>{t('settings.calendarAlertsEnabled')}</span>
              <input
                type="checkbox"
                checked={preferences.calendarAlertsEnabled !== false}
                onChange={(e) => updatePreferences({ calendarAlertsEnabled: e.target.checked })}
                className="rounded border-ink-600 bg-ink-900 text-accent focus:ring-accent"
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm text-ink-200">{t('settings.calendarAlertMinutes')}</span>
              <select
                value={preferences.calendarAlertMinutes ?? 15}
                disabled={preferences.calendarAlertsEnabled === false}
                onChange={(e) =>
                  updatePreferences({ calendarAlertMinutes: Number(e.target.value) })
                }
                className="rounded-lg border border-ink-700 bg-ink-900 px-2 py-1.5 text-sm text-ink-100 outline-none focus:border-accent disabled:opacity-50"
              >
                {CALENDAR_ALERT_MINUTES.map((mins) => (
                  <option key={mins} value={mins}>
                    {t('settings.calendarAlertMinutesValue', { n: mins })}
                  </option>
                ))}
              </select>
            </div>
            <p className="mt-2 text-xs text-ink-500">{t('settings.calendarAlertsHint')}</p>
          </section>

          <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
            <div className="mb-1 flex items-center justify-between gap-3 text-ink-300">
              <div className="flex items-center gap-2">
                <Maximize2 size={15} />
                <h3 className="text-sm font-medium">{t('settings.windowSize')}</h3>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-400">
                <input
                  type="checkbox"
                  checked={preferences.rememberWindowSize !== false}
                  onChange={(e) => updatePreferences({ rememberWindowSize: e.target.checked })}
                  className="rounded border-ink-600 bg-ink-900 text-accent focus:ring-accent"
                />
                {t('settings.windowSizeEnabled')}
              </label>
            </div>
            <p className="mb-3 text-xs text-ink-500">{t('settings.windowSizeHint')}</p>
            <button
              type="button"
              disabled={!supportsWindowBoundsUi() || preferences.rememberWindowSize === false}
              onClick={() => {
                void saveCurrentWindowBounds().then((result) => {
                  if (result.ok && result.width && result.height) {
                    setWindowBoundsMessage(
                      t('settings.windowSizeSavedSize', {
                        w: String(result.width),
                        h: String(result.height),
                      }),
                    );
                  } else {
                    setWindowBoundsMessage(
                      result.ok ? t('settings.windowSizeSaved') : t('settings.windowSizeSaveFailed'),
                    );
                  }
                  window.setTimeout(() => setWindowBoundsMessage(null), 4000);
                });
              }}
              className="fluent-focus inline-flex items-center gap-2 rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-xs font-medium text-ink-200 transition hover:border-accent/40 hover:text-accent disabled:opacity-50"
            >
              <Maximize2 size={14} />
              {t('settings.windowSizeSaveNow')}
            </button>
            {windowBoundsMessage ? (
              <p className="mt-2 text-xs text-success">{windowBoundsMessage}</p>
            ) : null}
          </section>

          {electronDesktop && (
            <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
              <div className="mb-1 flex items-center gap-2 text-ink-300">
                <Minimize2 size={15} />
                <h3 className="text-sm font-medium">{t('settings.closeBehavior')}</h3>
              </div>
              <p className="mb-3 text-xs text-ink-500">{t('settings.closeBehaviorHint')}</p>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'ask' as const, label: t('settings.closeBehaviorAsk') },
                    { id: 'tray' as const, label: t('settings.closeBehaviorTray') },
                    { id: 'quit' as const, label: t('settings.closeBehaviorQuit') },
                  ] as const
                ).map((opt) => {
                  const active = closeBehavior === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setCloseBehavior(opt.id);
                        void saveCloseBehavior(opt.id).then((ok) => {
                          if (ok) flashSaved();
                        });
                      }}
                      className={`fluent-focus rounded-lg border px-3 py-2 text-sm transition ${
                        active
                          ? 'border-accent/50 bg-accent/10 font-medium text-accent'
                          : 'border-ink-800 text-ink-300 hover:border-ink-700 hover:bg-ink-850'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {electronDesktop && (
            <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
              <div className="mb-1 flex items-center gap-2 text-ink-300">
                <RefreshCw size={15} />
                <h3 className="text-sm font-medium">{t('settings.checkUpdates')}</h3>
              </div>
              <p className="mb-3 text-xs text-ink-500">{t('settings.checkUpdatesHint')}</p>
              {!updatesActive ? (
                <p className="text-xs text-ink-500">{t('settings.checkUpdatesUnavailable')}</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: true as const, label: t('settings.checkUpdatesOn') },
                      { id: false as const, label: t('settings.checkUpdatesOff') },
                    ] as const
                  ).map((opt) => {
                    const active = checkUpdates === opt.id;
                    return (
                      <button
                        key={String(opt.id)}
                        type="button"
                        onClick={() => {
                          setCheckUpdates(opt.id);
                          void setDesktopUpdateCheckEnabled(opt.id).then((s) => {
                            setCheckUpdates(s.checkEnabled !== false);
                            setUpdatesActive(Boolean(s.updaterActive));
                            flashSaved();
                          });
                        }}
                        className={`fluent-focus rounded-lg border px-3 py-2 text-sm transition ${
                          active
                            ? 'border-accent/50 bg-accent/10 font-medium text-accent'
                            : 'border-ink-800 text-ink-300 hover:border-ink-700 hover:bg-ink-850'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}
            </>
          )}

          {settingsTab === 'security' && (
            <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
          <DesktopSyncPanel />

          <BackupPathsPanel />

          {onBuildEmergencyBackup ? (
            <EmergencyBackupPanel
              disabled={!profileId || !isProfileUnlocked()}
              onPrepare={onPrepareEmergencyBackup}
              onBuildBackup={onBuildEmergencyBackup}
            />
          ) : null}

          {onRestoreFromBackup ? (
            <BackupRestorePanel
              profileId={profileId}
              onRestore={onRestoreFromBackup}
              onDone={onClose}
            />
          ) : null}

          <section className="rounded-lg border border-ink-800 bg-ink-950/50 p-4">
            <div className="mb-1 flex items-center gap-2 text-ink-300">
              <Lock size={15} />
              <h3 className="text-sm font-medium">{t('settings.autoLock')}</h3>
            </div>
            <p className="mb-3 text-xs text-ink-500">{t('settings.autoLockHint')}</p>
            <div className="flex flex-wrap gap-2">
              {AUTO_LOCK_OPTIONS.map((minutes) => {
                const active = preferences.autoLockMinutes === minutes;
                const label =
                  minutes === 0
                    ? t('settings.autoLockNever')
                    : t('settings.autoLockMinutes', { n: minutes });
                return (
                  <button
                    key={minutes}
                    type="button"
                    onClick={() => handleAutoLock(minutes)}
                    className={`fluent-focus rounded-lg border px-3 py-2 text-sm transition ${
                      active
                        ? 'border-accent/50 bg-accent/10 font-medium text-accent'
                        : 'border-ink-800 text-ink-300 hover:border-ink-700 hover:bg-ink-850'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </section>
            </div>
          )}

          {settingsTab === 'developer' && (
            <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
              <OnchainRpcSettingsSection />
              <DeveloperPanel />
            </div>
          )}
        </div>

        <footer className="flex items-center justify-between border-t border-ink-800 px-5 py-3">
          <p className={`text-xs transition ${savedFlash ? 'text-success' : 'text-transparent'}`}>
            {t('settings.saved')}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="fluent-focus rounded-lg border border-ink-700 px-4 py-2 text-sm text-ink-200 transition hover:bg-ink-800"
          >
            {t('settings.close')}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
