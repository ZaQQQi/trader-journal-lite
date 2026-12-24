/**
 * P1-7 smoke: encrypt → wrong password → legacy ZIP in temp dirs only.
 * node --import tsx scripts/smoke-p1-7-backup.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { zipSync, strToU8 } from 'fflate';
import {
  decryptZipArchive,
  encryptZipArchive,
  resolveArchiveZipBytes,
} from '../server/backupCrypto.ts';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-p17-smoke-'));
const emergencyDir = path.join(tmp, 'emergency-backups');
fs.mkdirSync(emergencyDir, { recursive: true });

const files = {};
const checksums = {};
const add = (name, body) => {
  const bytes = strToU8(body);
  files[name] = bytes;
  if (name !== 'manifest.json') {
    checksums[name] = crypto.createHash('sha256').update(Buffer.from(bytes)).digest('hex');
  }
};
add('browser-localStorage.json', JSON.stringify({ smoke: '1' }));
add('app-data-backup.json', JSON.stringify({ version: 1 }));
add('data/trades.json', '[{"id":"from-enc"}]');
files['manifest.json'] = strToU8(
  JSON.stringify({
    format: 'trader-journal-emergency-zip-v1',
    exportedAt: new Date().toISOString(),
    username: 'smoke',
    fileChecksums: checksums,
  }),
);

const zip = Buffer.from(zipSync(files));
const password = 'smoke-password-ok';
const enc = encryptZipArchive(zip, password);
fs.writeFileSync(path.join(emergencyDir, 'trader-journal-emergency-smoke.tjbak'), enc);

const bad = decryptZipArchive(enc, 'nope');
if (bad.ok) throw new Error('wrong password should fail');
const good = resolveArchiveZipBytes(enc, password);
if (!good.ok) throw new Error(good.error);
const plain = resolveArchiveZipBytes(zip);
if (!plain.ok || plain.encrypted) throw new Error('legacy zip failed');

console.log('[smoke-p1-7] temp:', tmp);
console.log('[smoke-p1-7] encrypted bytes:', enc.length, 'magic:', enc.subarray(0, 4).toString());
console.log('[smoke-p1-7] wrong password rejected; legacy ZIP OK');
console.log('[smoke-p1-7] PASS (real LocalAppData / repo data/ untouched)');
