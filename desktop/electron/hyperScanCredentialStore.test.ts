/** @vitest-environment node */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createHyperScanCredentialStore,
  maskHyperScanEmail,
} from './hyperScanCredentialStore.ts';

const tmpDirs: string[] = [];

afterEach(() => {
  for (const dir of tmpDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeStore(available = true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-hsc-'));
  tmpDirs.push(dir);
  const filePath = path.join(dir, 'hyperscan-credentials.enc');
  const plain = new Map<string, string>();
  const safeStorage = {
    isEncryptionAvailable: () => available,
    encryptString: (value: string) => Buffer.from(value, 'utf8'),
    decryptString: (buf: Buffer) => buf.toString('utf8'),
    getSelectedStorageBackend: () => 'dpapi',
  };
  const store = createHyperScanCredentialStore({
    safeStorage,
    fs,
    filePath,
    now: () => 1_700_000_000_000,
  });
  return { store, filePath, plain };
}

describe('hyperScanCredentialStore', () => {
  it('round-trips without leaking secrets in file body', () => {
    const { store, filePath } = makeStore();
    const email = 'autofill-test@example.invalid';
    const password = 'not-a-real-password';
    expect(store.save({ email, password })).toBe(true);
    const raw = fs.readFileSync(filePath, 'utf8');
    expect(raw.includes(email)).toBe(false);
    expect(raw.includes(password)).toBe(false);
    expect(store.status().saved).toBe(true);
    expect(store.read()?.email).toBe(email);
  });

  it('refuses save when encryption unavailable', () => {
    const { store, filePath } = makeStore(false);
    expect(
      store.save({
        email: 'autofill-test@example.invalid',
        password: 'not-a-real-password',
      }),
    ).toBe(false);
    expect(fs.existsSync(filePath)).toBe(false);
  });

  it('forget removes file; corrupt file yields saved false', () => {
    const { store, filePath } = makeStore();
    store.save({ email: 'autofill-test@example.invalid', password: 'not-a-real-password' });
    store.forget();
    expect(fs.existsSync(filePath)).toBe(false);
    fs.writeFileSync(filePath, 'hsc1:not-valid', 'utf8');
    expect(store.status().saved).toBe(false);
  });

  it('masks email and status has no password', () => {
    expect(maskHyperScanEmail('alice@domain.com')).toBe('a***@d***.com');
    const st = makeStore().store.status();
    expect(st).not.toHaveProperty('password');
  });
});