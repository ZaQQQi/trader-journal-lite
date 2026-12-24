import { useCallback, useEffect, useState } from 'react';
import { isValidHyperliquidWallet } from '@/hyperliquidApi';
import type { AsterWalletPosition } from '@/asterApi';
import { enrichAsterLivePositions } from '@/asterPositionEnrich';
import { loadAsterCredentials } from '@/asterSync';
import { fetchAsterPublicBalance } from '@/asterTapi';
import { useVisibleInterval } from '@/useVisibleInterval';

const POLL_MS = 30_000;

export type AsterWalletWatchStatus = 'idle' | 'privacy' | 'ready' | 'error';

export function useAsterWalletWatch(wallet: string) {
  const [positions, setPositions] = useState<AsterWalletPosition[]>([]);
  const [perpWalletUsd, setPerpWalletUsd] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastLoaded, setLastLoaded] = useState<Date | null>(null);
  const [status, setStatus] = useState<AsterWalletWatchStatus>('idle');

  const normalized = wallet.trim().toLowerCase();
  const enabled = isValidHyperliquidWallet(normalized);

  const refresh = useCallback(async () => {
    if (!enabled) {
      setPositions([]);
      setPerpWalletUsd(0);
      setError(null);
      setStatus('idle');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const snap = await fetchAsterPublicBalance(normalized);
      if (snap.accountPrivacy === 'enabled') {
        setPositions([]);
        setPerpWalletUsd(0);
        setStatus('privacy');
        setError(null);
      } else {
        const creds = loadAsterCredentials();
        setPositions(await enrichAsterLivePositions(snap.positions, creds, normalized));
        setPerpWalletUsd(snap.perpWalletUsd);
        setStatus('ready');
      }
      setLastLoaded(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Aster load failed');
      setStatus('error');
    } finally {
      setLoading(false);
    }
  }, [enabled, normalized]);

  useVisibleInterval(() => void refresh(), POLL_MS, enabled);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return {
    positions,
    perpWalletUsd,
    loading,
    error,
    lastLoaded,
    status,
    refresh,
  };
}
