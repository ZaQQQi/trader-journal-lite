import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { AppLayoutId } from '@/preferencesStorageTypes';
import type { LayoutSectionId } from '@/layouts/types';
import { LAYOUT_SECTION_IDS } from '@/layouts/types';
import type { JournalLayoutProps } from '@/layouts/journal/journalLayoutProps';

export type JournalLayoutComponent = ComponentType<JournalLayoutProps>;

const journalLoaders: Partial<
  Record<AppLayoutId, () => Promise<{ default: JournalLayoutComponent }>>
> = {
  pult: () => import('@/layouts/journal/JournalPultLayout'),
  risk: () => import('@/layouts/journal/JournalRiskLayout'),
  feed: () => import('@/layouts/journal/JournalFeedLayout'),
  terminal: () => import('@/layouts/journal/JournalTerminalLayout'),
};

const journalLazyCache = new Map<AppLayoutId, LazyExoticComponent<JournalLayoutComponent>>();

/** Non-journal sections have no alternate layouts in P3-1 — always classic fallback. */
const extraSectionLoaders: Partial<
  Record<LayoutSectionId, Partial<Record<AppLayoutId, () => Promise<{ default: ComponentType }> >>>
> = {};

export function hasRegisteredLayout(section: LayoutSectionId, layout: AppLayoutId): boolean {
  // App-wide chrome layouts: section content stays classic.
  if (layout === 'classic' || layout === 'gold-dashboard') return true;
  if (section === 'journal') return layout in journalLoaders;
  return Boolean(extraSectionLoaders[section]?.[layout]);
}

export function sectionsSupportingLayout(layout: AppLayoutId): LayoutSectionId[] {
  return LAYOUT_SECTION_IDS.filter((section) => hasRegisteredLayout(section, layout));
}

export function resolveJournalLayout(
  layout: AppLayoutId,
): LazyExoticComponent<JournalLayoutComponent> | null {
  if (layout === 'classic' || layout === 'gold-dashboard') return null;
  const loader = journalLoaders[layout];
  if (!loader) return null;
  let cached = journalLazyCache.get(layout);
  if (!cached) {
    cached = lazy(loader);
    journalLazyCache.set(layout, cached);
  }
  return cached;
}

export function resolveSectionLayoutKind(
  section: LayoutSectionId,
  layout: AppLayoutId,
): { layout: AppLayoutId; fallback: boolean } {
  if (hasRegisteredLayout(section, layout)) return { layout, fallback: false };
  return { layout: 'classic', fallback: layout !== 'classic' };
}
