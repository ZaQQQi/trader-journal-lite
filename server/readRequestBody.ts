import type { IncomingMessage, ServerResponse } from 'node:http';

/** Max POST body for local storage / backup endpoints (20 MiB). */
export const MAX_API_BODY_BYTES = 20 * 1024 * 1024;

export type ReadBodyResult = { ok: true; body: string } | { ok: false; sent: true };

export function sendPayloadTooLarge(res: ServerResponse): void {
  if (res.headersSent) return;
  res.statusCode = 413;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: 'Payload Too Large' }));
}

export function sendBadRequest(res: ServerResponse, message: string): void {
  if (res.headersSent) return;
  res.statusCode = 400;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: message }));
}

function contentTypeIsJson(req: IncomingMessage): boolean {
  const ct = req.headers['content-type'];
  if (!ct) return true;
  return ct.toLowerCase().includes('application/json');
}

export function readLimitedRequestBody(
  req: IncomingMessage,
  res: ServerResponse,
  options?: { maxBytes?: number; requireJsonContentType?: boolean },
): Promise<ReadBodyResult> {
  const maxBytes = options?.maxBytes ?? MAX_API_BODY_BYTES;

  return new Promise((resolve) => {
    if (options?.requireJsonContentType && !contentTypeIsJson(req)) {
      sendBadRequest(res, 'Content-Type must be application/json');
      resolve({ ok: false, sent: true });
      return;
    }

    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;

    const finish = (result: ReadBodyResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    req.on('data', (chunk: Buffer | string) => {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      size += buf.length;
      if (size > maxBytes) {
        req.destroy();
        sendPayloadTooLarge(res);
        finish({ ok: false, sent: true });
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      finish({ ok: true, body: Buffer.concat(chunks).toString('utf8') });
    });

    req.on('error', () => {
      if (!res.headersSent) {
        res.statusCode = 400;
        res.end();
      }
      finish({ ok: false, sent: true });
    });
  });
}

export function parseJsonBody(body: string): unknown | null {
  try {
    return JSON.parse(body) as unknown;
  } catch {
    return null;
  }
}
