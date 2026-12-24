import { Sparkles } from 'lucide-react';
import { APP_ICON_URL, APP_PRODUCT_NAME, APP_VERSION_LABEL } from '@/appMeta';
import { usePreferences } from '@/PreferencesContext';

/** Minimal about panel for Lite (no personal contacts). */
export default function DeveloperPanel() {
  const { t } = usePreferences();

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-xl border border-ink-800 bg-ink-950/50 px-4 py-3">
        <img
          src={APP_ICON_URL}
          alt=""
          className="h-11 w-11 shrink-0 rounded-[10px] shadow-lg shadow-black/30"
          width={44}
          height={44}
        />
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-ink-100">{APP_PRODUCT_NAME}</h3>
          <p className="app-hint">{t('developer.liteSubtitle')}</p>
          <p className="mt-0.5 text-[10px] font-medium text-ink-600">{APP_VERSION_LABEL}</p>
        </div>
      </div>
      <section className="rounded-xl border border-accent/20 bg-gradient-to-br from-accent/5 to-ink-950 p-4">
        <div className="flex items-center gap-2 text-accent">
          <Sparkles size={16} aria-hidden />
          <p className="text-sm font-medium text-ink-100">{t('lite.pro.badge')}</p>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-ink-400">{t('lite.pro.generic.desc')}</p>
      </section>
    </div>
  );
}