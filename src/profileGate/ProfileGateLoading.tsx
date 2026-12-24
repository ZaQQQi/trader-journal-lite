import SettingsModal from '@/SettingsModal';
import { usePreferences } from '@/PreferencesContext';
import { Shell } from '@/profileGate/ProfileGateShell';

type Props = {
  showSettings: boolean;
  setShowSettings: (open: boolean) => void;
};

export default function ProfileGateLoading({ showSettings, setShowSettings }: Props) {
  const { t } = usePreferences();

  return (
    <>
      <Shell onOpenSettings={() => setShowSettings(true)}>
        <div className="rounded-xl border border-ink-800 bg-ink-900 p-6 text-center text-sm text-ink-500">
          {t('auth.loading')}
        </div>
      </Shell>
      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
    </>
  );
}
