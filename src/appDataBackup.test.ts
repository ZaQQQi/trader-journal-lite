import { describe, expect, it } from 'vitest';
import {
  APP_DATA_SCHEMA,
  MAX_BACKUP_BYTES,
  MAX_BACKUP_BYTES_WITH_ATTACHMENTS,
  parseAppDataBackup,
} from '@/appDataBackup';

function minimalBackupJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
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
  });
}

describe('parseAppDataBackup', () => {
  it('parses minimal valid backup', () => {
    const result = parseAppDataBackup(minimalBackupJson());
    expect(result.error).toBeUndefined();
    expect(result.backup?.schema).toBe(APP_DATA_SCHEMA);
    expect(result.backup?.trades).toEqual([]);
  });

  it('rejects invalid JSON', () => {
    const result = parseAppDataBackup('{not json');
    expect(result.backup).toBeUndefined();
    expect(result.error).toMatch(/JSON/i);
  });

  it('rejects unsupported schema version', () => {
    const result = parseAppDataBackup(minimalBackupJson({ schema: 999 }));
    expect(result.backup).toBeUndefined();
    expect(result.error).toMatch(/версия/i);
  });

  it('rejects oversized payload', () => {
    const result = parseAppDataBackup('x'.repeat(MAX_BACKUP_BYTES + 1));
    expect(result.backup).toBeUndefined();
    expect(result.error).toMatch(/большой/i);
  });

  it('migrates legacy trade fields in backup', () => {
    const result = parseAppDataBackup(
      minimalBackupJson({
        trades: [
          {
            id: 'legacy-1',
            market: 'crypto',
            asset: 'BTC',
            entryDate: '2026-01-01',
            entryPrice: 100,
            size: 0.5,
            quoteUnit: 'usdt',
            venue: '',
            dex: '',
            side: 'long',
          },
        ],
      }),
    );
    expect(result.error).toBeUndefined();
    expect(result.backup?.trades[0]?.instrumentType).toBe('perp');
  });

  it('round-trips optional P2-2 trade fields (tags/mistakes/emotion/checklist/risk)', () => {
    const rich = {
      id: 'p2-2',
      market: 'crypto',
      instrumentType: 'perp',
      asset: 'ETH',
      entryDate: '2026-03-01',
      entryPrice: 2000,
      size: 1,
      quoteUnit: 'usdc',
      venue: 'Binance',
      dex: '',
      side: 'long',
      stopLoss: 1900,
      takeProfit: 2200,
      riskAmount: 100,
      tags: ['breakout', 'ETH'],
      mistakes: ['early exit'],
      emotion: 'calm',
      checklist: [
        { id: 'plan', done: true },
        { id: 'risk', done: false },
      ],
    };
    const parsed = parseAppDataBackup(minimalBackupJson({ trades: [rich] }));
    expect(parsed.error).toBeUndefined();
    const trade = parsed.backup?.trades[0];
    expect(trade?.stopLoss).toBe(1900);
    expect(trade?.takeProfit).toBe(2200);
    expect(trade?.riskAmount).toBe(100);
    expect(trade?.tags).toEqual(['breakout', 'ETH']);
    expect(trade?.mistakes).toEqual(['early exit']);
    expect(trade?.emotion).toBe('calm');
    expect(trade?.checklist).toEqual([
      { id: 'plan', done: true },
      { id: 'risk', done: false },
    ]);

    // Old trade without new fields still parses; optional fields stay undefined.
    const legacy = parseAppDataBackup(
      minimalBackupJson({
        trades: [
          {
            id: 'old',
            market: 'crypto',
            asset: 'BTC',
            entryDate: '2026-01-01',
            entryPrice: 100,
            size: 1,
            quoteUnit: 'usdt',
            venue: 'Binance',
            dex: '',
            side: 'long',
          },
        ],
      }),
    );
    const old = legacy.backup?.trades[0];
    expect(old?.stopLoss).toBeUndefined();
    expect(old?.tags).toBeUndefined();
    expect(old?.emotion).toBeUndefined();
    expect(old?.checklist).toBeUndefined();
  });

  it('round-trips trade attachment refs + optional binary blobs', () => {
    const attId = 'att0123456789abcdef';
    const parsed = parseAppDataBackup(
      minimalBackupJson({
        trades: [
          {
            id: 'with-att',
            market: 'crypto',
            instrumentType: 'perp',
            asset: 'BTC',
            entryDate: '2026-04-01',
            entryPrice: 100,
            size: 1,
            quoteUnit: 'usdt',
            venue: 'Binance',
            dex: '',
            side: 'long',
            attachments: [
              {
                id: attId,
                name: 'chart.png',
                size: 12,
                w: 800,
                h: 600,
                createdAt: '2026-04-01T12:00:00.000Z',
                mime: 'image/png',
              },
            ],
          },
        ],
        tradeAttachments: {
          [attId]: {
            mime: 'image/png',
            name: 'chart.png',
            dataBase64: btoa('fake-png'),
            thumbBase64: btoa('thumb'),
            w: 800,
            h: 600,
          },
        },
      }),
    );
    expect(parsed.error).toBeUndefined();
    expect(parsed.backup?.trades[0]?.attachments?.[0]?.id).toBe(attId);
    expect(parsed.backup?.tradeAttachments?.[attId]?.dataBase64).toBeTruthy();
    expect(parsed.backup?.tradeAttachments?.[attId]?.name).toBe('chart.png');
  });

  it('allows larger payloads when tradeAttachments present', () => {
    const pad = 'x'.repeat(MAX_BACKUP_BYTES + 1000);
    const tooBigWithoutHint = parseAppDataBackup(pad);
    expect(tooBigWithoutHint.error).toMatch(/большой/i);

    const json = minimalBackupJson({
      tradeAttachments: {
        abcdefghijklmnop: {
          mime: 'image/png',
          name: 'a.png',
          dataBase64: btoa('ok'),
        },
      },
    });
    expect(json.length).toBeLessThan(MAX_BACKUP_BYTES_WITH_ATTACHMENTS);
    const ok = parseAppDataBackup(json);
    expect(ok.error).toBeUndefined();
    expect(ok.backup?.tradeAttachments?.abcdefghijklmnop?.name).toBe('a.png');
  });
});

