import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from './atomicFile.ts';
import { getProjectDataDir } from './appDataPaths.ts';

/**
 * Address → My Wallet display name for journal Telegram trades export.
 * Server-only; never copied into the Telegram JSON file or logs.
 */
const FILE = path.join(getProjectDataDir(), 'journal-digest-wallet-labels.json');

type LabelsFile = {
  updatedAt: string;
  labels: Record<string, string>;
};

function normalizeAddress(raw: string): string | null {
  const addr = raw.trim().toLowerCase();
  return /^0x[a-f0-9]{40}$/.test(addr) ? addr : null;
}

function sanitizeLabel(raw: string): string | null {
  const name = raw.trim();
  if (!name) return null;
  if (/^0x[a-f0-9]{40}$/i.test(name)) return null;
  return name.slice(0, 64);
}

export function readJournalWalletLabels(): Record<string, string> {
  try {
    if (!fs.existsSync(FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8')) as LabelsFile;
    if (!parsed?.labels || typeof parsed.labels !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed.labels)) {
      const addr = normalizeAddress(k);
      const label = typeof v === 'string' ? sanitizeLabel(v) : null;
      if (addr && label) out[addr] = label;
    }
    return out;
  } catch {
    return {};
  }
}

/** Merge non-empty labels; no-op when incoming empty. */
export function writeJournalWalletLabels(labels: Record<string, string>): void {
  const prev = readJournalWalletLabels();
  const next = { ...prev };
  let changed = false;
  for (const [k, v] of Object.entries(labels)) {
    const addr = normalizeAddress(k);
    const label = sanitizeLabel(v);
    if (!addr || !label) continue;
    if (next[addr] !== label) {
      next[addr] = label;
      changed = true;
    }
  }
  if (!changed && Object.keys(prev).length > 0) return;
  if (Object.keys(next).length === 0) return;
  const payload: LabelsFile = {
    updatedAt: new Date().toISOString(),
    labels: next,
  };
  fs.mkdirSync(getProjectDataDir(), { recursive: true });
  writeFileAtomic(FILE, `${JSON.stringify(payload, null, 2)}\n`);
}
