import type { AppView } from '@/AppSidebar';

export function shouldLoadJournalLiveData(storageReady: boolean, view: AppView): boolean {
  return storageReady && (view === 'journal' || view === 'analytics');
}
