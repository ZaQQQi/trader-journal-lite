import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from './atomicFile.ts';
import { getProjectDataDir } from './appDataPaths.ts';

/**
 * Last non-empty own-wallet set for journal Telegram digest.
 * Addresses only — never keys / tokens / credentials.
 */
const FILE = path.join(getProjectDataDir(), 'journal-digest-own-wallets.json');

type OwnWalletsFile = {
  updatedAt: string;
  walletAddresses: string[];
};

function normalizeAddresses(raw: string[]): string[] {
  const set = new Set<string>();
  for (const item of raw) {
    const addr = String(item ?? '')
      .trim()
      .toLowerCase();
    if (/^0x[a-f0-9]{40}$/.test(addr)) set.add(addr);
  }
  return [...set];
}

export function readJournalDigestOwnWallets(): string[] {
  try {
    if (!fs.existsSync(FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8')) as OwnWalletsFile;
    if (!parsed || !Array.isArray(parsed.walletAddresses)) return [];
    return normalizeAddresses(parsed.walletAddresses);
  } catch {
    return [];
  }
}

/** Persist only a non-empty own set (no-op when empty). */
export function writeJournalDigestOwnWallets(addresses: string[]): void {
  const walletAddresses = normalizeAddresses(addresses);
  if (walletAddresses.length === 0) return;
  const next: OwnWalletsFile = {
    updatedAt: new Date().toISOString(),
    walletAddresses,
  };
  fs.mkdirSync(getProjectDataDir(), { recursive: true });
  writeFileAtomic(FILE, `${JSON.stringify(next, null, 2)}\n`);
}
