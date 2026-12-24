import fs from 'node:fs';
import path from 'node:path';

export const HYPERSCAN_CREDENTIALS_FILENAME = 'hyperscan-credentials.enc';
const FILE_PREFIX = 'hsc1:';
const FORMAT_VERSION = 1;

type SafeStorageLike = {
  isEncryptionAvailable: () => boolean;
  encryptString: (plain: string) => Buffer;
  decryptString: (buf: Buffer) => string;
  getSelectedStorageBackend?: () => string;
};

export type HyperScanCredentialStoreDeps = {
  safeStorage: SafeStorageLike;
  fs: Pick<typeof fs, 'existsSync' | 'readFileSync' | 'writeFileSync' | 'unlinkSync' | 'renameSync' | 'chmodSync' | 'mkdirSync'>;
  filePath: string;
  now: () => number;
};

type StoredPayload = {
  v: number;
  email: string;
  password: string;
  autofill: boolean;
};

export type HyperScanCredentialStatus = {
  saved: boolean;
  emailMasked?: string;
  autofill: boolean;
};

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

export function maskHyperScanEmail(email: string): string {
  const trimmed = email.trim();
  const at = trimmed.indexOf('@');
  if (at <= 0) return '*';
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  const dot = domain.lastIndexOf('.');
  const domainName = dot > 0 ? domain.slice(0, dot) : domain;
  const tld = dot > 0 ? domain.slice(dot) : '';
  const localMask = local.length > 0 ? `${local[0]}***` : '***';
  const domainMask = domainName.length > 0 ? `${domainName[0]}***` : '***';
  return `${localMask}@${domainMask}${tld}`;
}

function validateCredentials(email: string, password: string): boolean {
  if (email.length < 3 || email.length > 320) return false;
  if (password.length < 1 || password.length > 1024) return false;
  if (hasControlChars(email) || hasControlChars(password)) return false;
  return true;
}

export function createHyperScanCredentialStore(deps: HyperScanCredentialStoreDeps) {
  const { safeStorage, filePath, now: _now } = deps;
  const fsApi = deps.fs;

  function isAvailable(): boolean {
    if (!safeStorage.isEncryptionAvailable()) return false;
    const backend = safeStorage.getSelectedStorageBackend?.();
    if (backend === 'basic_text') return false;
    return true;
  }

  function readPayload(): StoredPayload | null {
    if (!fsApi.existsSync(filePath)) return null;
    try {
      const text = fsApi.readFileSync(filePath, 'utf8').trim();
      if (!text.startsWith(FILE_PREFIX)) return null;
      const plain = safeStorage.decryptString(Buffer.from(text.slice(FILE_PREFIX.length), 'base64'));
      const parsed = JSON.parse(plain) as StoredPayload;
      if (parsed.v !== FORMAT_VERSION || typeof parsed.email !== 'string' || typeof parsed.password !== 'string') {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  function status(): HyperScanCredentialStatus {
    if (!isAvailable()) {
      return { saved: false, autofill: false };
    }
    const payload = readPayload();
    if (!payload) return { saved: false, autofill: false };
    return {
      saved: true,
      emailMasked: maskHyperScanEmail(payload.email),
      autofill: payload.autofill !== false,
    };
  }

  function read(): { email: string; password: string } | null {
    const payload = readPayload();
    if (!payload) return null;
    return { email: payload.email, password: payload.password };
  }

  function writePayload(payload: StoredPayload): boolean {
    if (!isAvailable()) return false;
    if (!validateCredentials(payload.email, payload.password)) return false;
    try {
      const encrypted = safeStorage.encryptString(JSON.stringify(payload));
      const body = `${FILE_PREFIX}${encrypted.toString('base64')}`;
      const dir = path.dirname(filePath);
      fsApi.mkdirSync(dir, { recursive: true });
      const tmp = `${filePath}.${_now()}.tmp`;
      fsApi.writeFileSync(tmp, body, 'utf8');
      try {
        fsApi.chmodSync(tmp, 0o600);
      } catch {
        /* Windows */
      }
      fsApi.renameSync(tmp, filePath);
      try {
        fsApi.chmodSync(filePath, 0o600);
      } catch {
        /* Windows */
      }
      return true;
    } catch {
      return false;
    }
  }

  function save(input: { email: string; password: string }): boolean {
    const email = input.email.trim();
    const password = input.password;
    if (!validateCredentials(email, password)) return false;
    const existing = readPayload();
    return writePayload({
      v: FORMAT_VERSION,
      email,
      password,
      autofill: existing?.autofill !== false,
    });
  }

  function setAutofill(autofill: boolean): boolean {
    const payload = readPayload();
    if (!payload) return false;
    return writePayload({ ...payload, autofill });
  }

  function forget(): void {
    try {
      if (fsApi.existsSync(filePath)) fsApi.unlinkSync(filePath);
    } catch {
      /* ignore */
    }
  }

  return { isAvailable, status, save, read, setAutofill, forget };
}