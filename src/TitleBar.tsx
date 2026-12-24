import { APP_ICON_URL, APP_VERSION_LABEL } from '@/appMeta';
import { usePreferences } from '@/PreferencesContext';

export default function TitleBar() {
  const { t } = usePreferences();

  return (
    <div className="title-bar flex h-9 shrink-0 select-none items-center border-b border-ink-800 bg-ink-900 px-3">
      <div className="flex items-center gap-2">
        <div className="flex h-5 w-5 items-center justify-center overflow-hidden rounded-md ring-1 ring-accent/30">
          <img src={APP_ICON_URL} alt="" className="h-full w-full object-cover" />
        </div>
        <span className="text-xs font-medium text-ink-300">
          {t('app.title')}{' '}
          <span className="font-normal text-ink-500">{APP_VERSION_LABEL}</span>
        </span>
      </div>
    </div>
  );
}