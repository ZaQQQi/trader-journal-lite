import { useMemo } from 'react';
import { usePreferences } from '@/PreferencesContext';
import { buildJournalLayoutModel, type JournalLayoutModel } from '@/layouts/compute/journalLayoutModel';
import type { JournalLayoutProps } from '@/layouts/journal/journalLayoutProps';
import {
  filterJournalLiveByConnectedDex,
  listJournalLiveWalletAddresses,
  readJournalLiveSourcesFromStorage,
} from '@/journalLiveWalletSources';

/** One data hook for the journal section — layouts only render. */
export function useJournalLayoutModel(props: JournalLayoutProps): JournalLayoutModel {
  const { preferences, t } = usePreferences();
  return useMemo(() => {
    const connected = listJournalLiveWalletAddresses();
    const asterAllowed = readJournalLiveSourcesFromStorage().asterWatchAddresses;
    const connectedSet = new Set(
      connected.map((addr) => addr.trim().toLowerCase()).filter((addr) => addr.length > 0),
    );
    const asterSet = new Set(
      asterAllowed.map((addr) => addr.trim().toLowerCase()).filter((addr) => addr.length > 0),
    );
    const live = {
      hlPositions: filterJournalLiveByConnectedDex(props.live.hlPositions, connected),
      asterPositions: filterJournalLiveByConnectedDex(props.live.asterPositions, asterAllowed),
      hlBalances: props.live.hlBalances.filter((row) =>
        connectedSet.has(row.address.trim().toLowerCase()),
      ),
      asterBalances: (props.live.asterBalances ?? []).filter((row) =>
        asterSet.has(row.address.trim().toLowerCase()),
      ),
    };
    return buildJournalLayoutModel({
      trades: props.trades,
      prices: props.prices,
      live,
      myWallets: props.myWallets,
      goalsLimits: preferences.goalsLimits,
      journalVenueLabel: t('positions.journalTag'),
    });
  }, [
    props.trades,
    props.prices,
    props.live,
    props.myWallets,
    preferences.goalsLimits,
    t,
  ]);
}
