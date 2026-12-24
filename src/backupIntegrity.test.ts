import { describe, expect, it } from 'vitest';
import { attachBackupIntegrity, verifyBackupIntegrity } from '@/backupIntegrity';
import { APP_DATA_SCHEMA, type AppDataBackup } from '@/appDataBackup';
import { generateMasterKey } from '@/profileCrypto';
import { type Trade } from '@/types';

function minimalBackup(overrides: Partial<AppDataBackup> = {}): AppDataBackup {
  return {
    schema: APP_DATA_SCHEMA,
    exportedAt: '2026-01-01T00:00:00.000Z',
    trades: [],
    holdings: [],
    spotPurchases: [],
    whiteBirdEntries: [],
    hyperliquidWallet: '',
    hyperliquidSyncWallets: [],
    hyperliquidWatchWallet: '',
    hyperliquidSavedWallets: [],
    aaveWatchWallet: '',
    aaveMarketId: 'ethereum',
    aaveSavedWallets: [],
    asterCredentials: { user: '', signer: '', privateKey: '' },
    savedStorageLocations: [],
    myWallets: [],
    ...overrides,
  };
}

describe('backupIntegrity', () => {
  it('signs and verifies intact backup', async () => {
    const key = await generateMasterKey();
    const trade: Trade = {
      id: 'x',
      market: 'crypto',
      instrumentType: 'perp',
      asset: 'BTC',
      venue: '',
      dex: '',
      side: 'long',
      entryDate: '2026-01-01',
      entryPrice: 1,
      size: 1,
      quoteUnit: 'usd',
    };
    const backup = minimalBackup({ trades: [trade] });
    const signed = await attachBackupIntegrity(backup, key);
    expect(signed.integrity).toBeTruthy();
    await expect(verifyBackupIntegrity(signed, key)).resolves.toBe(true);
  });

  it('rejects tampered backup payload', async () => {
    const key = await generateMasterKey();
    const signed = await attachBackupIntegrity(minimalBackup(), key);
    const trade: Trade = {
      id: 'evil',
      market: 'crypto',
      instrumentType: 'perp',
      asset: 'ETH',
      venue: '',
      dex: '',
      side: 'long',
      entryDate: '2026-01-01',
      entryPrice: 1,
      size: 1,
      quoteUnit: 'usd',
    };
    const tampered: AppDataBackup = { ...signed, trades: [trade] };
    await expect(verifyBackupIntegrity(tampered, key)).resolves.toBe(false);
  });

  it('rejects backup without integrity field', async () => {
    const key = await generateMasterKey();
    await expect(verifyBackupIntegrity(minimalBackup(), key)).resolves.toBe(false);
  });
});
