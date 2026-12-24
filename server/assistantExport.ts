import fs from 'node:fs';
import path from 'node:path';
import { getTraderJournalAppDir } from './appDataPaths.ts';

export const ASSISTANT_EXPORT_OPEN_FILE = 'trades-open.json';
export const ASSISTANT_EXPORT_CLOSED_FILE = 'trades-closed.json';

export function getAssistantExportDir(): string {
  return path.join(getTraderJournalAppDir(), 'export');
}

export function getAssistantExportOpenPath(): string {
  return path.join(getAssistantExportDir(), ASSISTANT_EXPORT_OPEN_FILE);
}

export function getAssistantExportClosedPath(): string {
  return path.join(getAssistantExportDir(), ASSISTANT_EXPORT_CLOSED_FILE);
}

export type AssistantExportWriteResult = {
  ok: true;
  openPath: string;
  closedPath: string;
  writtenAt: string;
};

export type AssistantExportStatus = {
  openPath: string;
  closedPath: string;
  openExists: boolean;
  closedExists: boolean;
  openMtime: string | null;
  closedMtime: string | null;
};

function assertSafeJsonPayload(payload: unknown, label: string): string {
  const text = JSON.stringify(payload, null, 2);
  if (/\b(privateKey|private_key|apiSecret|api_secret|signer|password|passphrase)\b/i.test(text)) {
    throw new Error(`${label}: forbidden secret field`);
  }
  if (/0x[a-fA-F0-9]{40}/.test(text)) {
    throw new Error(`${label}: full wallet address forbidden`);
  }
  if (/0x[a-fA-F0-9]{64}/.test(text)) {
    throw new Error(`${label}: private key hex forbidden`);
  }
  return text + '\n';
}

export function writeAssistantExportFiles(input: {
  open: unknown;
  closed: unknown;
}): AssistantExportWriteResult {
  const dir = getAssistantExportDir();
  fs.mkdirSync(dir, { recursive: true });
  const openPath = getAssistantExportOpenPath();
  const closedPath = getAssistantExportClosedPath();
  const openText = assertSafeJsonPayload(input.open, ASSISTANT_EXPORT_OPEN_FILE);
  const closedText = assertSafeJsonPayload(input.closed, ASSISTANT_EXPORT_CLOSED_FILE);
  fs.writeFileSync(openPath, openText, 'utf8');
  fs.writeFileSync(closedPath, closedText, 'utf8');
  return {
    ok: true,
    openPath,
    closedPath,
    writtenAt: new Date().toISOString(),
  };
}

export function readAssistantExportStatus(): AssistantExportStatus {
  const openPath = getAssistantExportOpenPath();
  const closedPath = getAssistantExportClosedPath();
  const openStat = fs.existsSync(openPath) ? fs.statSync(openPath) : null;
  const closedStat = fs.existsSync(closedPath) ? fs.statSync(closedPath) : null;
  return {
    openPath,
    closedPath,
    openExists: Boolean(openStat),
    closedExists: Boolean(closedStat),
    openMtime: openStat ? openStat.mtime.toISOString() : null,
    closedMtime: closedStat ? closedStat.mtime.toISOString() : null,
  };
}
