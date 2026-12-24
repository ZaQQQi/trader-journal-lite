import type { AnalysisTab } from '@/analysisTypes';

export const ANALYSIS_TAB_STORAGE_KEY = 'trade-journal:analysis-tab:v1';

const VALID_TABS = new Set<AnalysisTab>(['overview', 'venues', 'liquidations']);

export function readAnalysisTabFromStorage(): AnalysisTab {
  try {
    const raw = localStorage.getItem(ANALYSIS_TAB_STORAGE_KEY);
    if (raw === 'hyperscan') return 'overview';
    if (raw && VALID_TABS.has(raw as AnalysisTab)) {
      return raw as AnalysisTab;
    }
  } catch {
    // private mode / quota
  }
  return 'overview';
}

export function writeAnalysisTabToStorage(tab: AnalysisTab): void {
  try {
    localStorage.setItem(ANALYSIS_TAB_STORAGE_KEY, tab);
  } catch {
    // ignore
  }
}