export const ASTER_SEQ_MAX = 999_999;
export const ASTER_SERVER_SEQ_MIN = 0;
export const ASTER_SERVER_SEQ_MAX = 499_999;
export const ASTER_RENDERER_SEQ_MIN = 500_000;
export const ASTER_RENDERER_SEQ_MAX = ASTER_SEQ_MAX;

export type AsterNonceRole = 'server' | 'renderer';

export function detectAsterNonceRole(): AsterNonceRole {
  return typeof globalThis !== 'undefined' && 'document' in globalThis
    ? 'renderer'
    : 'server';
}

export function createAsterNonceAllocator(
  role: AsterNonceRole,
  random: () => number = Math.random,
) {
  const min = role === 'server' ? ASTER_SERVER_SEQ_MIN : ASTER_RENDERER_SEQ_MIN;
  const max = role === 'server' ? ASTER_SERVER_SEQ_MAX : ASTER_RENDERER_SEQ_MAX;
  let lastNonce = 0n;
  let lastSec = 0;
  let seq = min + Math.floor(Math.max(0, Math.min(0.999999, random())) * (max - min + 1));

  return function nextAsterNonce(nowMs: number = Date.now()) : string {
    const nowSec = Math.floor(nowMs / 1000);
    let nonce: bigint;

    if (nowSec > lastSec) {
      lastSec = nowSec;
      nonce = BigInt(nowSec) * 1_000_000n + BigInt(seq);
      seq = seq >= max ? min : seq + 1;
    } else if (nowSec === lastSec) {
      seq = seq >= max ? min : seq + 1;
      nonce = BigInt(nowSec) * 1_000_000n + BigInt(seq);
    } else {
      nonce = BigInt(lastSec) * 1_000_000n + BigInt(seq);
      seq = seq >= max ? min : seq + 1;
      nonce = nonce + (nonce === lastNonce ? 1n : 0n);
    }

    if (nonce <= lastNonce) nonce = lastNonce + 1n;
    lastNonce = nonce;
    return String(nonce);
  }
}

const defaultAllocator = createAsterNonceAllocator(detectAsterNonceRole());

export function nextAsterNonce(nowMs: number = Date.now()): string {
  return defaultAllocator(nowMs);
}

const accountQueues = new Map<string, Promise<unknown>>();

export function asterAccountQueueKey(user: string, signer: string): string {
  return `${user.trim().toLowerCase()}|${signer.trim().toLowerCase()}`;
}

export function isAsterNonceUsed(status: number, text: string): boolean {
  if (status !== 400) return false;
  try {
    const parsed = JSON.parse(text) as { code?: number | string; msg?: string; message?: string };
    const code = Number(parsed.code);
    const msg = String(parsed.msg ?? parsed.message ?? '');
    return code === -1000 && /nonce used/i.test(msg);
  } catch {
    return /nonce used/i.test(text) && /-1000/.test(text);
  }
}

export async function withAsterAccountQueue<T>(
  key: string,
  operation: () => Promise<T>,
): Promise<T> {
  const previous = (accountQueues.get(key) as Promise<T> | undefined) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const queued = previous.catch(() => undefined).then(() => gate);
  accountQueues.set(key, queued);
  await previous.catch(() => undefined);
  try {
    return await operation();
  } finally {
    release();
    void queued.finally(() => {
      if (accountQueues.get(key) === queued) accountQueues.delete(key);
    });
  }
}
