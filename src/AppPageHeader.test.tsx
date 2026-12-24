/** @vitest-environment jsdom */
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AppPageHeader from '@/AppPageHeader';
import type { AppView } from '@/AppSidebar';
import { createElement } from 'react';
import { flushSync } from 'react-dom';

vi.mock('@/CmcPortfolioCsvButton', () => ({ default: () => null }));
vi.mock('@/CsvImportButton', () => ({ default: () => null }));
vi.mock('@/SpotCsvImportButton', () => ({ default: () => null }));
vi.mock('@/JournalExportModal', () => ({ default: () => null }));

const viewRef = vi.hoisted(() => ({ current: 'journal' as AppView }));

vi.mock('@/AppDataContext', () => ({
  useAppData: () => ({
    view: viewRef.current,
    setView: vi.fn(),
    trades: [],
    holdings: [],
    spotImportBusy: false,
    handleHoldingsImportLocal: vi.fn(),
    openNewHolding: vi.fn(),
    spotActions: { openNewSpot: vi.fn(), handleSpotImport: vi.fn() },
    openNewWhiteBird: vi.fn(),
    handleTradeImportLocal: vi.fn(),
    handleClearJournalLocal: vi.fn(),
    openNewTrade: vi.fn(),
    openSettings: vi.fn(),
  }),
}));

vi.mock('@/PreferencesContext', () => ({
  usePreferences: () => ({
    preferences: { layout: 'default', priceTickerEnabled: false },
    t: (key: string) => key,
  }),
}));

describe('AppPageHeader', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    flushSync(() => root?.unmount());
    root = null;
    host?.remove();
    host = null;
    viewRef.current = 'journal';
  });

  it('renders page header for journal', () => {
    viewRef.current = 'journal';
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    flushSync(() => {
      root!.render(createElement(AppPageHeader));
    });
    expect(host.querySelector('.app-page-subtitle')).toBeTruthy();
  });

  it('does not render for analysis view', () => {
    viewRef.current = 'analysis';
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    flushSync(() => {
      root!.render(createElement(AppPageHeader));
    });
    expect(host.querySelector('header')).toBeNull();
  });
});