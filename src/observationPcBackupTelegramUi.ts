/** Pure UI helpers for Telegram-резерв password form (testable without React). */

export function isTelegramBackupPasswordSubmitEnabled(options: {
  connection: string | null | undefined;
  password: string;
  passwordBusy: boolean;
}): boolean {
  return (
    options.connection === 'needs_password' &&
    options.password.trim().length > 0 &&
    !options.passwordBusy
  );
}

export function isTelegramBackupConnectEnabled(options: {
  connected: boolean;
  connection: string | null | undefined;
  connectBusy: boolean;
}): boolean {
  if (options.connected || options.connectBusy) return false;
  if (options.connection === 'awaiting_qr' || options.connection === 'needs_password') {
    return false;
  }
  return true;
}
