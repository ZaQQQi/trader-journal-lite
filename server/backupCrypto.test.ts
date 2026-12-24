/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import {
  decryptZipArchive,
  encryptZipArchive,
  isEncryptedBackupBuffer,
  isPlainZipBuffer,
  resolveArchiveZipBytes,
} from './backupCrypto.ts';

function minimalZipBytes(): Buffer {
  const files: Record<string, Uint8Array> = {
    'manifest.json': strToU8(
      JSON.stringify({
        format: 'trader-journal-emergency-zip-v1',
        exportedAt: new Date().toISOString(),
        username: 'u',
      }),
    ),
    'browser-localStorage.json': strToU8('{}'),
  };
  return Buffer.from(zipSync(files));
}

describe('backupCrypto', () => {
  it('round-trips encrypt/decrypt with password', () => {
    const zip = minimalZipBytes();
    const enc = encryptZipArchive(zip, 'correct-horse');
    expect(isEncryptedBackupBuffer(enc)).toBe(true);
    expect(isPlainZipBuffer(enc)).toBe(false);
    const dec = decryptZipArchive(enc, 'correct-horse');
    expect(dec.ok).toBe(true);
    if (!dec.ok) return;
    expect(Buffer.compare(dec.zipBytes, zip)).toBe(0);
  });

  it('rejects wrong password without returning zip bytes', () => {
    const enc = encryptZipArchive(minimalZipBytes(), 'correct-horse');
    const dec = decryptZipArchive(enc, 'wrong');
    expect(dec.ok).toBe(false);
    if (!dec.ok) expect(dec.error.toLowerCase()).toMatch(/password|corrupt/);
  });

  it('rejects corrupted ciphertext', () => {
    const enc = encryptZipArchive(minimalZipBytes(), 'pw');
    enc[enc.length - 3] ^= 0xff;
    const dec = decryptZipArchive(enc, 'pw');
    expect(dec.ok).toBe(false);
  });

  it('resolveArchiveZipBytes accepts legacy plaintext ZIP without password', () => {
    const zip = minimalZipBytes();
    const resolved = resolveArchiveZipBytes(zip);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.encrypted).toBe(false);
    expect(Buffer.compare(resolved.zipBytes, zip)).toBe(0);
  });

  it('resolveArchiveZipBytes requires password for TJBE', () => {
    const enc = encryptZipArchive(minimalZipBytes(), 'secret');
    expect(resolveArchiveZipBytes(enc).ok).toBe(false);
    const ok = resolveArchiveZipBytes(enc, 'secret');
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.encrypted).toBe(true);
  });
});
