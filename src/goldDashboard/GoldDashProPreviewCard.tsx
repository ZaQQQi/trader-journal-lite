import { Lock } from 'lucide-react';
import type { GoldDashBlockId } from '@/goldDashboard/goldDashboardLayout';
import { usePreferences } from '@/PreferencesContext';

type Props = {
  blockId: GoldDashBlockId;
};

/** Blurred placeholder for dashboard blocks available in Trader Journal Pro. */
export default function GoldDashProPreviewCard({ blockId }: Props) {
  const { t } = usePreferences();
  const label = t('lite.pro.dashboardBlock', { id: blockId });

  return (
    <div
      className="relative flex h-full min-h-[120px] flex-col items-center justify-center overflow-hidden rounded-xl border border-ink-800 bg-ink-950/60 p-4"
      data-testid="gold-dash-pro-preview"
      data-block-id={blockId}
    >
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-ink-850/80 via-ink-900/90 to-ink-950"
        aria-hidden
      />
      <div className="relative z-10 flex flex-col items-center text-center">
        <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg border border-ink-700 bg-ink-900/80 text-ink-400">
          <Lock size={18} aria-hidden />
        </span>
        <p className="text-sm font-medium text-ink-300 blur-[2px] select-none">{label}</p>
        <p className="mt-2 text-[10px] font-semibold uppercase tracking-wide text-accent">
          {t('lite.pro.badge')}
        </p>
      </div>
    </div>
  );
}