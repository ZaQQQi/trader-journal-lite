import type { ReactNode } from 'react';
import { usePreferences } from '@/PreferencesContext';
import { resolveSectionLayoutKind } from '@/layouts/registry';
import type { LayoutSectionId } from '@/layouts/types';
import { LIQUIDATE_FUN_LAYOUT_FILL_CLASS } from '@/liquidateFunEmbed';

type Props = {
  section: LayoutSectionId;
  children: ReactNode;
};

/**
 * P3-1: alternate layouts are only registered for journal.
 * Other sections always render classic children (explicit fallback).
 *
 * liquidateFun / analysis HyperScan are full-bleed iframe SPAs: the host must keep
 * the flex/height chain or the iframe stays ~150px tall (header only, black shell below).
 * Do not apply this to other embeds (e.g. multiCharts / TradingView).
 */
export default function SectionLayoutHost({ section, children }: Props) {
  const { preferences } = usePreferences();
  const resolved = resolveSectionLayoutKind(section, preferences.layout);
  const fillClass =
    section === 'liquidateFun' || section === 'analysis'
      ? LIQUIDATE_FUN_LAYOUT_FILL_CLASS
      : undefined;
  return (
    <div
      className={fillClass}
      data-testid={`section-layout-${section}`}
      data-layout={resolved.layout}
      data-layout-fallback={resolved.fallback ? '1' : '0'}
    >
      {children}
    </div>
  );
}
