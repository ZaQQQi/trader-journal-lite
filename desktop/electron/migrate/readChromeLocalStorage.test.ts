import { describe, expect, it } from 'vitest';
import {
  decodeChromeLocalStorageKey,
  decodeChromeLocalStorageValue,
} from './readChromeLocalStorage.ts';

describe('decodeChromeLocalStorageKey', () => {
  it('strips Chromium 0x01 type byte after origin', () => {
    const raw = `_${'http://127.0.0.1:5173'}\x00\x01trade-journal:my-wallets:v1`;
    expect(decodeChromeLocalStorageKey(raw)).toEqual({
      origin: 'http://127.0.0.1:5173',
      storageKey: 'trade-journal:my-wallets:v1',
    });
  });

  it('accepts localhost origin', () => {
    const raw = `_${'http://localhost:5173'}\x00\x01trade-journal:v1`;
    expect(decodeChromeLocalStorageKey(raw)?.storageKey).toBe('trade-journal:v1');
  });
});

describe('decodeChromeLocalStorageValue', () => {
  it('decodes leading-0 + UTF-16LE payload (ChromeProfile shape)', () => {
    const json = '[{"id":"a","relation":"watch"}]';
    const payload = Buffer.from(json, 'utf16le');
    const raw = Buffer.concat([Buffer.from([0]), payload]);
    expect(decodeChromeLocalStorageValue(raw)).toBe(json);
  });

  it('decodes 0x01 + UTF-8 JSON (Chrome/Electron profiles)', () => {
    const json = '{"schema":1,"profiles":[]}';
    const raw = Buffer.concat([Buffer.from([1]), Buffer.from(json, 'utf8')]);
    expect(decodeChromeLocalStorageValue(raw)).toBe(json);
  });

  it('decodes 0x01 + ASCII digit', () => {
    const raw = Buffer.from([1, 0x31]); // "1"
    expect(decodeChromeLocalStorageValue(raw)).toBe('1');
  });

  it('decodes latin1-mangled string the same as buffer', () => {
    const json = '[{"n":1}]';
    const buf = Buffer.concat([Buffer.from([0]), Buffer.from(json, 'utf16le')]);
    const asLatin1 = buf.toString('latin1');
    expect(decodeChromeLocalStorageValue(asLatin1)).toBe(json);
  });
});
