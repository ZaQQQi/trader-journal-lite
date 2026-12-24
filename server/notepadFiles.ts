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

const SAFE_ID = /^[a-zA-Z0-9_-]{8,80}$/;

function asciiFallbackFilename(name: string): string {
  const base = name.replace(/[/\\?*:|"<>]/g, '_').replace(/[\r\n\0]/g, '').trim() || 'file';
  const ascii = base.replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '').trim();
  return ascii || 'file';
}

/** RFC 5987 — кириллица и пробелы нельзя класть сырьём в Content-Disposition. */
export function contentDispositionHeader(rawName: string, type: 'inline' | 'attachment' = 'inline'): string {
  const fallback = asciiFallbackFilename(rawName);
  const encoded = encodeURIComponent(rawName.replace(/[\r\n\0]/g, '') || fallback).replace(/'/g, '%27');
  return `${type}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

function safeContentType(raw: string): string {
  const value = raw.replace(/[\r\n\0]/g, '').trim();
  if (!/^[\x20-\x7E]+$/.test(value)) return 'application/octet-stream';
  return value;
}

export function getNotepadFilesDir(): string {
  return path.join(getProjectDataDir(), 'notepad-files');
}

function filePathForId(id: string): string {
  return path.join(getNotepadFilesDir(), `${id}.bin`);
}

function metaPathForId(id: string): string {
  return path.join(getNotepadFilesDir(), `${id}.json`);
}

export function wipeNotepadFiles(): void {
  const dir = getNotepadFilesDir();
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    try {
      fs.unlinkSync(path.join(dir, name));
    } catch {
      /* ignore */
    }
  }
}

/** POST /api/notepad-files  GET|DELETE /api/notepad-files/:id */
export function handleNotepadFilesRequest(req: IncomingMessage, res: ServerResponse): boolean {
  const pathname = requestPathname(req.url);

  if (pathname === '/api/notepad-files' && req.method === 'POST') {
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
      } | null;
      const id = typeof parsed?.id === 'string' ? parsed.id.trim() : '';
      const name = typeof parsed?.name === 'string' ? parsed.name.trim() : 'file';
      const mime =
        typeof parsed?.mime === 'string' && parsed.mime.trim()
          ? parsed.mime.trim()
          : 'application/octet-stream';
      const dataBase64 = typeof parsed?.dataBase64 === 'string' ? parsed.dataBase64 : '';
      if (!SAFE_ID.test(id) || !dataBase64) {
        sendBadRequest(res, 'Invalid notepad file payload');
        return;
      }
      let bytes: Buffer;
      try {
        bytes = Buffer.from(dataBase64, 'base64');
      } catch {
        sendBadRequest(res, 'Invalid base64');
        return;
      }
      if (bytes.length === 0 || bytes.length > MAX_API_BODY_BYTES) {
        sendBadRequest(res, 'Invalid file size');
        return;
      }
      fs.mkdirSync(getNotepadFilesDir(), { recursive: true });
      writeFileAtomic(filePathForId(id), bytes);
      writeFileAtomic(
        metaPathForId(id),
        `${JSON.stringify({ id, name, mime, size: bytes.length }, null, 2)}\n`,
      );
      res.statusCode = 204;
      res.end();
    });
    return true;
  }

  const match = pathname.match(/^\/api\/notepad-files\/([a-zA-Z0-9_-]{8,80})$/);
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
    try {
      fs.unlinkSync(filePathForId(id));
    } catch {
      /* ignore */
    }
    try {
      fs.unlinkSync(metaPathForId(id));
    } catch {
      /* ignore */
    }
    res.statusCode = 204;
    res.end();
    return true;
  }

  return false;
}
