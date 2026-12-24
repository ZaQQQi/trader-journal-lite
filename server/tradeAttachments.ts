import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { getProjectDataDir } from './appDataPaths.ts';
import { authorizeMutatingRequest } from './localApiSecurity.ts';
import { requestPathname } from './localApiPaths.ts';
import { writeFileAtomic } from './atomicFile.ts';
import {
  MAX_API_BODY_BYTES,
  parseJsonBody,
  readLimitedRequestBody,
  sendBadRequest,
} from './readRequestBody.ts';
import { contentDispositionHeader } from './notepadFiles.ts';

/** Same safe id rule as notepad-files — blocks path traversal. */
const SAFE_ID = /^[a-zA-Z0-9_-]{8,80}$/;
export const TRADE_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const TRADE_ATTACHMENT_MAX_PER_TRADE = 10;

const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/jpg']);

function safeContentType(raw: string): string {
  const value = raw.replace(/[\r\n\0]/g, '').trim().toLowerCase();
  if (value === 'image/jpg') return 'image/jpeg';
  if (ALLOWED_MIME.has(value)) return value;
  return 'application/octet-stream';
}

export function getTradeAttachmentsDir(): string {
  return path.join(getProjectDataDir(), 'trade-attachments');
}

function filePathForId(id: string): string {
  return path.join(getTradeAttachmentsDir(), `${id}.bin`);
}

function metaPathForId(id: string): string {
  return path.join(getTradeAttachmentsDir(), `${id}.json`);
}

function thumbPathForId(id: string): string {
  return path.join(getTradeAttachmentsDir(), `${id}.thumb.bin`);
}

export function wipeTradeAttachments(): void {
  const dir = getTradeAttachmentsDir();
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    try {
      fs.unlinkSync(path.join(dir, name));
    } catch {
      /* ignore */
    }
  }
}

export function deleteTradeAttachmentFiles(id: string): void {
  if (!SAFE_ID.test(id)) return;
  for (const p of [filePathForId(id), metaPathForId(id), thumbPathForId(id)]) {
    try {
      fs.unlinkSync(p);
    } catch {
      /* ignore */
    }
  }
}

/** POST /api/trade-attachments  GET|DELETE /api/trade-attachments/:id  GET .../:id/thumb */
export function handleTradeAttachmentsRequest(req: IncomingMessage, res: ServerResponse): boolean {
  const pathname = requestPathname(req.url);

  if (pathname === '/api/trade-attachments' && req.method === 'POST') {
    if (!authorizeMutatingRequest(req, res)) return true;
    void readLimitedRequestBody(req, res, {
      requireJsonContentType: true,
      maxBytes: MAX_API_BODY_BYTES,
    }).then((result) => {
      if (!result.ok) return;
      const parsed = parseJsonBody(result.body) as {
        id?: string;
        name?: string;
        mime?: string;
        dataBase64?: string;
        thumbBase64?: string;
        w?: number;
        h?: number;
      } | null;
      const id = typeof parsed?.id === 'string' ? parsed.id.trim() : '';
      const name = typeof parsed?.name === 'string' ? parsed.name.trim() : 'image.png';
      const mimeRaw =
        typeof parsed?.mime === 'string' && parsed.mime.trim()
          ? parsed.mime.trim().toLowerCase()
          : 'image/png';
      const mime = mimeRaw === 'image/jpg' ? 'image/jpeg' : mimeRaw;
      const dataBase64 = typeof parsed?.dataBase64 === 'string' ? parsed.dataBase64 : '';
      const thumbBase64 =
        typeof parsed?.thumbBase64 === 'string' ? parsed.thumbBase64 : undefined;
      const w = typeof parsed?.w === 'number' && Number.isFinite(parsed.w) ? parsed.w : undefined;
      const h = typeof parsed?.h === 'number' && Number.isFinite(parsed.h) ? parsed.h : undefined;

      if (!SAFE_ID.test(id) || !dataBase64) {
        sendBadRequest(res, 'Invalid trade attachment payload');
        return;
      }
      if (!ALLOWED_MIME.has(mime) && mime !== 'image/jpeg') {
        sendBadRequest(res, 'Only png/jpeg/webp allowed');
        return;
      }
      let bytes: Buffer;
      try {
        bytes = Buffer.from(dataBase64, 'base64');
      } catch {
        sendBadRequest(res, 'Invalid base64');
        return;
      }
      if (bytes.length === 0 || bytes.length > TRADE_ATTACHMENT_MAX_BYTES) {
        sendBadRequest(res, `File too large (max ${TRADE_ATTACHMENT_MAX_BYTES} bytes)`);
        return;
      }

      fs.mkdirSync(getTradeAttachmentsDir(), { recursive: true });
      writeFileAtomic(filePathForId(id), bytes);
      writeFileAtomic(
        metaPathForId(id),
        `${JSON.stringify(
          {
            id,
            name,
            mime: safeContentType(mime),
            size: bytes.length,
            w,
            h,
            createdAt: new Date().toISOString(),
          },
          null,
          2,
        )}\n`,
      );
      if (thumbBase64) {
        try {
          const thumb = Buffer.from(thumbBase64, 'base64');
          if (thumb.length > 0 && thumb.length <= TRADE_ATTACHMENT_MAX_BYTES) {
            writeFileAtomic(thumbPathForId(id), thumb);
          }
        } catch {
          /* ignore bad thumb */
        }
      }
      res.statusCode = 204;
      res.end();
    });
    return true;
  }

  const thumbMatch = pathname.match(/^\/api\/trade-attachments\/([a-zA-Z0-9_-]{8,80})\/thumb$/);
  if (thumbMatch) {
    const id = thumbMatch[1]!;
    if (req.method === 'GET') {
      if (!authorizeMutatingRequest(req, res)) return true;
      const thumb = thumbPathForId(id);
      const full = filePathForId(id);
      const file = fs.existsSync(thumb) ? thumb : full;
      if (!fs.existsSync(file)) {
        res.statusCode = 404;
        res.end();
        return true;
      }
      let mime = 'image/jpeg';
      try {
        const meta = JSON.parse(fs.readFileSync(metaPathForId(id), 'utf8')) as { mime?: string };
        if (typeof meta.mime === 'string' && meta.mime) mime = meta.mime;
      } catch {
        /* ignore */
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', safeContentType(mime));
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.end(fs.readFileSync(file));
      return true;
    }
    return false;
  }

  const match = pathname.match(/^\/api\/trade-attachments\/([a-zA-Z0-9_-]{8,80})$/);
  if (!match) return false;
  const id = match[1]!;

  if (req.method === 'GET') {
    if (!authorizeMutatingRequest(req, res)) return true;
    const file = filePathForId(id);
    if (!fs.existsSync(file)) {
      res.statusCode = 404;
      res.end();
      return true;
    }
    let mime = 'application/octet-stream';
    let name = `${id}.bin`;
    try {
      const meta = JSON.parse(fs.readFileSync(metaPathForId(id), 'utf8')) as {
        mime?: string;
        name?: string;
      };
      if (typeof meta.mime === 'string' && meta.mime) mime = meta.mime;
      if (typeof meta.name === 'string' && meta.name) name = meta.name;
    } catch {
      /* ignore */
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', safeContentType(mime));
    res.setHeader('Content-Disposition', contentDispositionHeader(name));
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.end(fs.readFileSync(file));
    return true;
  }

  if (req.method === 'DELETE') {
    if (!authorizeMutatingRequest(req, res)) return true;
    deleteTradeAttachmentFiles(id);
    res.statusCode = 204;
    res.end();
    return true;
  }

  return false;
}
