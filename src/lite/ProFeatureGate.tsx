import { Lock } from 'lucide-react';
import type { AppView } from '@/appView';
import { usePreferences } from '@/PreferencesContext';
import { proViewMeta } from '@/lite/proViewMeta';

type Props = {
  view: AppView;
};

/** Read-only Pro upsell for Lite — no Pro implementation behind this screen. */
export default function ProFeatureGate({ view }: Props) {
  const { t } = usePreferences();
  const meta = proViewMeta(view);

  return (
    <div
      className="mx-auto flex max-w-lg flex-col items-center rounded-2xl border border-ink-800 bg-ink-950/80 px-8 py-12 text-center"
      data-testid="pro-feature-gate"
      data-pro-view={view}
    >
      <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-accent/30 bg-accent/10 text-accent">
        <Lock size={28} aria-hidden />
      </span>
      <h2 className="text-xl font-semibold text-ink-100">{t(meta.titleKey)}</h2>
      <p className="mt-3 text-sm leading-relaxed text-ink-400">{t(meta.descriptionKey)}</p>
      <p className="mt-6 inline-flex items-center rounded-full border border-accent/40 bg-accent/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-accent">
        {t('lite.pro.badge')}
      </p>
    </div>
  );
}