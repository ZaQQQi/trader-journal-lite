import { LayoutGrid } from 'lucide-react';
import SettingsModal from '@/SettingsModal';
import { usePreferences } from '@/PreferencesContext';
import { Shell } from '@/profileGate/ProfileGateShell';

type Props = {
  detachedChartsOpen: boolean;
  showSettings: boolean;
  setShowSettings: (open: boolean) => void;
  enterApp: () => void | Promise<void>;
};

export default function ProfileGateChartsOnly({
  detachedChartsOpen,
  showSettings,
  setShowSettings,
  enterApp,
}: Props) {
  const { t } = usePreferences();

  if (detachedChartsOpen) {
    return showSettings ? <SettingsModal onClose={() => setShowSettings(false)} /> : null;
  }

  return (
    <>
      <Shell onOpenSettings={() => setShowSettings(true)}>
        <div className="rounded-xl border border-ink-800 bg-ink-900 p-6 text-center shadow-2xl">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-accent/30 bg-accent/10 text-accent">
            <LayoutGrid size={22} />
          </div>
          <h1 className="text-lg font-semibold">{t('auth.chartsOnlyOpen')}</h1>
          <p className="mt-2 text-xs leading-relaxed text-ink-500">{t('auth.chartsOnlyOpenHint')}</p>
          <button
            type="button"
            onClick={() => void enterApp()}
            className="fluent-focus mt-5 w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-ink-950 transition hover:bg-accent-strong"
          >
            {t('auth.openFullJournal')}
          </button>
        </div>
      </Shell>
      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
    </>
  );
}
