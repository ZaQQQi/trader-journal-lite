import { type ReactNode } from 'react';
import AppSidebar from '@/AppSidebar';
import TitleBar from '@/TitleBar';
import MarketClocksBar from '@/MarketClocksBar';
import TodayEventsStrip from '@/TodayEventsStrip';
import TickerTape from '@/TickerTape';
import TelegramNewsTicker from '@/TelegramNewsTicker';
import DesktopUpdateBanner from '@/DesktopUpdateBanner';
import { appContentPaneClassName, appMainScrollClassName } from '@/appShellContentLayout';
import { useAppData } from '@/AppDataContext';
import { usePreferences } from '@/PreferencesContext';

type AppShellProps = {
  children: ReactNode;
};

export default function AppShell({ children }: AppShellProps) {
  const { preferences } = usePreferences();
  const {
    view,
    setView,
    mainScrollRef,
    showTopTickers,
    openDataStorage,
    openSettings,
    profileName,
    onLockProfile,
  } = useAppData();

  return (
    <div
      className="flex h-dvh max-h-dvh flex-col overflow-hidden bg-ink-950 text-ink-100"
      data-testid="app-shell"
    >
      <TitleBar />
      <DesktopUpdateBanner />
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <AppSidebar
          view={view}
          onViewChange={setView}
          onOpenDataStorage={openDataStorage}
          onOpenSettings={openSettings}
          profileName={profileName}
          onLockProfile={onLockProfile}
        />

        <div className="app-shell-main relative z-50 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div className="app-shell-top relative z-50 shrink-0 bg-ink-900">
            <MarketClocksBar />
            {(view === 'journal' || view === 'multiCharts') && <TodayEventsStrip />}
          </div>
          {showTopTickers && preferences.priceTickerEnabled && (
            <TickerTape enabled={showTopTickers && preferences.priceTickerEnabled} />
          )}
          {showTopTickers && preferences.telegramTickerEnabled && (
            <TelegramNewsTicker
              enabled={preferences.telegramTickerEnabled}
              channels={preferences.telegramTickerChannels}
            />
          )}
          <div
            ref={mainScrollRef}
            data-testid="app-main-scroll"
            className={appMainScrollClassName(view)}
          >
            <div className={appContentPaneClassName(view)}>
              {children}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
