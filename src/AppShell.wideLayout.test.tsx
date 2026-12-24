/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import AppShell from '@/AppShell';

vi.mock('@/AppSidebar', () => ({
  default: () => <aside data-testid="mock-sidebar" />,
}));
vi.mock('@/TitleBar', () => ({
  default: () => <div data-testid="mock-titlebar" />,
}));
vi.mock('@/MarketClocksBar', () => ({
  default: () => null,
}));
vi.mock('@/TodayEventsStrip', () => ({
  default: () => null,
}));
vi.mock('@/TickerTape', () => ({
  default: () => null,
}));
vi.mock('@/TelegramNewsTicker', () => ({
  default: () => null,
}));
vi.mock('@/DesktopUpdateBanner', () => ({
  default: () => null,
}));
vi.mock('@/AppDataContext', () => ({
  useAppData: () => ({
    view: 'journal',
    setView: vi.fn(),
    mainScrollRef: { current: null },
    showTopTickers: false,
    openDataStorage: vi.fn(),
    openSettings: vi.fn(),
    profileName: 'test',
    onLockProfile: vi.fn(),
  }),
}));
vi.mock('@/PreferencesContext', () => ({
  usePreferences: () => ({
    preferences: {
      priceTickerEnabled: false,
      telegramTickerEnabled: false,
      telegramTickerChannels: [],
    },
    t: (k: string) => k,
  }),
}));

describe('AppShell wide layout', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    flushSync(() => {
      root?.unmount();
    });
    root = null;
    host?.remove();
    host = null;
  });

  it('uses fluid content pane with soft ultra-wide cap (not 90rem)', () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    flushSync(() => {
      root!.render(
        <AppShell>
          <div>body</div>
        </AppShell>,
      );
    });
    const pane = host.querySelector('.app-content-pane');
    expect(pane).toBeTruthy();
    const cls = pane!.className;
    expect(cls).toContain('max-w-[2400px]');
    expect(cls).not.toContain('max-w-[90rem]');
    expect(cls).toMatch(/\bpx-4\b/);
  });
});
