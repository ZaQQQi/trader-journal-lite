import { describe, expect, it } from 'vitest';
import {
  isTelegramBackupConnectEnabled,
  isTelegramBackupPasswordSubmitEnabled,
} from './observationPcBackupTelegramUi.ts';

describe('telegram backup UI helpers', () => {
  it('enables Submit in needs_password when password entered and not busy', () => {
    expect(
      isTelegramBackupPasswordSubmitEnabled({
        connection: 'needs_password',
        password: 'secret',
        passwordBusy: false,
      }),
    ).toBe(true);
    expect(
      isTelegramBackupPasswordSubmitEnabled({
        connection: 'needs_password',
        password: '   ',
        passwordBusy: false,
      }),
    ).toBe(false);
    expect(
      isTelegramBackupPasswordSubmitEnabled({
        connection: 'needs_password',
        password: 'secret',
        passwordBusy: true,
      }),
    ).toBe(false);
    expect(
      isTelegramBackupPasswordSubmitEnabled({
        connection: 'awaiting_qr',
        password: 'secret',
        passwordBusy: false,
      }),
    ).toBe(false);
  });

  it('disables Connect while awaiting_qr / needs_password (Enter path uses form submit)', () => {
    expect(
      isTelegramBackupConnectEnabled({
        connected: false,
        connection: 'needs_password',
        connectBusy: false,
      }),
    ).toBe(false);
    expect(
      isTelegramBackupConnectEnabled({
        connected: false,
        connection: 'disconnected',
        connectBusy: false,
      }),
    ).toBe(true);
  });
});
