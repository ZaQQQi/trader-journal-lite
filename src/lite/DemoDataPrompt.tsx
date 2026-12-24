import { Sparkles } from 'lucide-react';
import { usePreferences } from '@/PreferencesContext';
import { LITE_DEMO_DISMISSED_KEY } from '@/lite/liteConfig';
import { generateLiteDemoTrades } from '@/lite/generateDemoTrades';
import type { Trade } from '@/types';

type Props = {
  trades: Trade[];
  storageReady: boolean;
  onLoadDemo: (trades: Trade[]) => void;
};

export default function DemoDataPrompt({ trades, storageReady, onLoadDemo }: Props) {
  const { t } = usePreferences();

  if (!storageReady || trades.length > 0) return null;
  if (typeof localStorage !== 'undefined' && localStorage.getItem(LITE_DEMO_DISMISSED_KEY) === '1') {
    return null;
  }

  return (
    <div
      className="mb-4 flex flex-col gap-3 rounded-xl border border-accent/25 bg-accent/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
      data-testid="lite-demo-prompt"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent">
          <Sparkles size={18} aria-hidden />
        </span>
        <div>
          <p className="text-sm font-medium text-ink-100">{t('lite.demo.title')}</p>
          <p className="mt-0.5 text-xs text-ink-400">{t('lite.demo.hint')}</p>
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          className="fluent-focus rounded-lg border border-ink-700 px-3 py-2 text-xs text-ink-400 hover:border-ink-600"
          onClick={() => localStorage.setItem(LITE_DEMO_DISMISSED_KEY, '1')}
        >
          {t('lite.demo.dismiss')}
        </button>
        <button
          type="button"
          className="fluent-focus rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-ink-950 hover:brightness-110"
          onClick={() => {
            onLoadDemo(generateLiteDemoTrades());
            localStorage.setItem(LITE_DEMO_DISMISSED_KEY, '1');
          }}
        >
          {t('lite.demo.load')}
        </button>
      </div>
    </div>
  );
}