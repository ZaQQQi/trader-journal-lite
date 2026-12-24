import { Suspense } from 'react';
import { usePreferences } from '@/PreferencesContext';
import { LayoutErrorBoundary } from '@/layouts/LayoutErrorBoundary';
import { resolveJournalLayout } from '@/layouts/registry';
import JournalClassicLayout from '@/layouts/journal/JournalClassicLayout';
import type { JournalLayoutProps } from '@/layouts/journal/journalLayoutProps';

export default function JournalLayoutHost(props: JournalLayoutProps) {
  const { preferences, t } = usePreferences();
  const layout = preferences.layout;
  const LazyLayout = resolveJournalLayout(layout);
  const classic = <JournalClassicLayout {...props} />;

  if (!LazyLayout) return classic;

  return (
    <LayoutErrorBoundary
      resetKey={layout}
      fallback={classic}
      title={t('layouts.errorTitle')}
      hint={t('layouts.errorHint')}
    >
      <Suspense
        fallback={<div className="py-10 text-center app-hint-sm">{t('layouts.loading')}</div>}
      >
        <LazyLayout {...props} />
      </Suspense>
    </LayoutErrorBoundary>
  );
}
