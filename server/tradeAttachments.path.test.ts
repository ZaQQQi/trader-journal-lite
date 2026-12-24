import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-att-'));
const dataDir = path.join(tmpRoot, 'data');

vi.mock('./appDataPaths.ts', () => ({
  getProjectDataDir: () => dataDir,
  getApiTokenFilePath: () => path.join(tmpRoot, '.api-token'),
  getTraderJournalAppDir: () => tmpRoot,
}));

const {
  getTradeAttachmentsDir,
  deleteTradeAttachmentFiles,
  wipeTradeAttachments,
  TRADE_ATTACHMENT_MAX_BYTES,
} = await import('./tradeAttachments.ts');

beforeAll(() => {
  fs.mkdirSync(dataDir, { recursive: true });
});

afterAll(() => {
  wipeTradeAttachments();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe('tradeAttachments path safety', () => {
  it('keeps attachment dir under project data', () => {
    const dir = getTradeAttachmentsDir();
    expect(dir).toBe(path.join(dataDir, 'trade-attachments'));
    expect(path.resolve(dir).startsWith(path.resolve(dataDir))).toBe(true);
  });

  it('ignores path-traversal ids on delete', () => {
    const dir = getTradeAttachmentsDir();
    fs.mkdirSync(dir, { recursive: true });
    const outside = path.join(tmpRoot, 'outside.bin');
    fs.writeFileSync(outside, 'secret');
    deleteTradeAttachmentFiles('../outside');
    deleteTradeAttachmentFiles('..\\outside');
    deleteTradeAttachmentFiles('../../etc/passwd');
    expect(fs.existsSync(outside)).toBe(true);
  });

  it('deletes only safe-id files inside trade-attachments', () => {
    const dir = getTradeAttachmentsDir();
    fs.mkdirSync(dir, { recursive: true });
    const id = 'abcdefghijklmnop';
    fs.writeFileSync(path.join(dir, `${id}.bin`), 'img');
    fs.writeFileSync(path.join(dir, `${id}.json`), '{}');
    fs.writeFileSync(path.join(dir, `${id}.thumb.bin`), 't');
    deleteTradeAttachmentFiles(id);
    expect(fs.existsSync(path.join(dir, `${id}.bin`))).toBe(false);
    expect(fs.existsSync(path.join(dir, `${id}.json`))).toBe(false);
    expect(fs.existsSync(path.join(dir, `${id}.thumb.bin`))).toBe(false);
  });

  it('exports a 10MB max constant', () => {
    expect(TRADE_ATTACHMENT_MAX_BYTES).toBe(10 * 1024 * 1024);
  });
});
