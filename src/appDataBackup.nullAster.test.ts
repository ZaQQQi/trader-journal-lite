import { beforeEach, describe, expect, it } from 'vitest';
import { APP_DATA_SCHEMA, applyAppDataBackup, type AppDataBackup } from '@/appDataBackup';
import { ASTER_CREDENTIALS_KEY } from '@/asterSync';

describe('applyAppDataBackup null-safe optional fields', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('accepts asterCredentials: null from a decrypted legacy vault without throwing', () => {
    const backup = {
      schema: APP_DATA_SCHEMA,
      exportedAt: new Date().toISOString(),
      trades: [],
      holdings: [],
      spotPurchases: [],
      whiteBirdEntries: [],
      asterCredentials: null,
      hyperliquidSyncWallets: null,
      hyperliquidSavedWallets: null,
      aaveSavedWallets: null,
      savedStorageLocations: null,
      myWallets: null,
      hyperliquidWallet: null,
      hyperliquidWatchWallet: null,
      aaveWatchWallet: null,
      aaveMarketId: null,
    } as unknown as AppDataBackup;

    expect(() => applyAppDataBackup(backup)).not.toThrow();
    expect(localStorage.getItem(ASTER_CREDENTIALS_KEY)).toBeNull();
  });
});
