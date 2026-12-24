import type { AppDataBackup } from '@/appDataBackup';

export type SignedAppDataBackup = AppDataBackup & {
  integrity?: string;
};

function stableBackupPayload(backup: AppDataBackup): string {
  const { integrity: _ignored, ...rest } = backup as SignedAppDataBackup;
  return JSON.stringify(rest);
}

export async function attachBackupIntegrity(
  backup: AppDataBackup,
  masterKey: CryptoKey,
): Promise<SignedAppDataBackup> {
  const payload = stableBackupPayload(backup);
  const macKey = await crypto.subtle.importKey(
    'raw',
    await crypto.subtle.exportKey('raw', masterKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', macKey, new TextEncoder().encode(payload));
  const integrity = btoa(String.fromCharCode(...new Uint8Array(signature)));
  return { ...backup, integrity };
}

export async function verifyBackupIntegrity(
  backup: SignedAppDataBackup,
  masterKey: CryptoKey,
): Promise<boolean> {
  if (!backup.integrity) return false;
  const payload = stableBackupPayload(backup);
  const macKey = await crypto.subtle.importKey(
    'raw',
    await crypto.subtle.exportKey('raw', masterKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  try {
    const binary = atob(backup.integrity);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return crypto.subtle.verify('HMAC', macKey, bytes, new TextEncoder().encode(payload));
  } catch {
    return false;
  }
}
