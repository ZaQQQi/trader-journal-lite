import { useEffect, useState } from 'react';
import { apiAuthHeaders, apiGet, apiMutate, getApiToken } from '@/apiClient';
import type { TradeAttachmentRef } from '@/types';
import { compressTradeImage, isAllowedTradeImageFile } from '@/tradeImageCompress';

export const TRADE_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const TRADE_ATTACHMENT_MAX_COUNT = 10;

/** Same authed path as notepad-files — refuse early if client-token bootstrap failed. */
async function requireApiToken(): Promise<void> {
  await apiAuthHeaders();
  if (!getApiToken()) {
    throw new Error(
      'trade attachment API unauthorized: missing X-Journal-Token (reload page to re-bootstrap)',
    );
  }
}

function bytesToBase64(raw: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < raw.length; i += chunk) {
    const slice = raw.subarray(i, i + chunk);
    binary += String.fromCharCode.apply(null, Array.from(slice) as unknown as number[]);
  }
  return btoa(binary);
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  return bytesToBase64(buf);
}

export async function uploadTradeAttachment(input: {
  id: string;
  name: string;
  mime: string;
  bytes: ArrayBuffer | Uint8Array;
  thumbBytes?: ArrayBuffer | Uint8Array;
  w?: number;
  h?: number;
}): Promise<void> {
  const raw =
    input.bytes instanceof Uint8Array ? input.bytes : new Uint8Array(input.bytes);
  if (raw.length > TRADE_ATTACHMENT_MAX_BYTES) {
    throw new Error(`Attachment too large (max ${TRADE_ATTACHMENT_MAX_BYTES} bytes)`);
  }
  await requireApiToken();
  const dataBase64 = bytesToBase64(raw);
  let thumbBase64: string | undefined;
  if (input.thumbBytes) {
    const t =
      input.thumbBytes instanceof Uint8Array
        ? input.thumbBytes
        : new Uint8Array(input.thumbBytes);
    thumbBase64 = bytesToBase64(t);
  }
  const res = await apiMutate(
    '/api/trade-attachments',
    JSON.stringify({
      id: input.id,
      name: input.name,
      mime: input.mime,
      dataBase64,
      thumbBase64,
      w: input.w,
      h: input.h,
    }),
  );
  if (!res.ok) throw new Error(`trade attachment upload failed: ${res.status}`);
}

export async function deleteTradeAttachmentRemote(id: string): Promise<void> {
  await requireApiToken();
  const res = await apiMutate(`/api/trade-attachments/${encodeURIComponent(id)}`, null, 'DELETE');
  if (!res.ok && res.status !== 404) {
    throw new Error(`trade attachment delete failed: ${res.status}`);
  }
}

export async function deleteTradeAttachmentsRemote(ids: string[]): Promise<void> {
  await Promise.all(ids.map((id) => deleteTradeAttachmentRemote(id).catch(() => undefined)));
}

export async function resolveTradeAttachmentSrc(
  id: string,
  kind: 'full' | 'thumb' = 'full',
): Promise<string> {
  await requireApiToken();
  const path =
    kind === 'thumb'
      ? `/api/trade-attachments/${encodeURIComponent(id)}/thumb`
      : `/api/trade-attachments/${encodeURIComponent(id)}`;
  // Authed fetch → blob URL for <img> (never bare /api/... src without token).
  const res = await apiGet(path);
  if (!res.ok) throw new Error(`trade attachment missing: ${res.status}`);
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export function useTradeAttachmentSrc(
  id: string | undefined,
  kind: 'full' | 'thumb' = 'thumb',
): { src: string; loading: boolean; error: boolean } {
  const [src, setSrc] = useState('');
  const [loading, setLoading] = useState(Boolean(id));
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    if (!id) {
      setSrc('');
      setLoading(false);
      setError(false);
      return;
    }
    setLoading(true);
    setError(false);
    void resolveTradeAttachmentSrc(id, kind)
      .then((resolved) => {
        if (cancelled) {
          URL.revokeObjectURL(resolved);
          return;
        }
        objectUrl = resolved;
        setSrc(resolved);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setSrc('');
          setLoading(false);
          setError(true);
        }
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, kind]);

  return { src, loading, error };
}

/** Compress + upload; returns TradeAttachmentRef for the trade JSON. */
export async function ingestTradeImageFile(
  file: File | Blob,
  nameHint?: string,
): Promise<TradeAttachmentRef> {
  if (!isAllowedTradeImageFile(file)) {
    throw new Error('Only PNG, JPEG, or WebP images are allowed');
  }
  if (file.size > TRADE_ATTACHMENT_MAX_BYTES * 4) {
    // Reject absurd raw sizes before decode (after compress we enforce 10MB).
    throw new Error('File too large');
  }
  const name =
    nameHint ||
    (file instanceof File && file.name ? file.name : `paste-${Date.now()}.png`);
  const compressed = await compressTradeImage(file, name);
  if (compressed.blob.size > TRADE_ATTACHMENT_MAX_BYTES) {
    throw new Error(`Compressed image still exceeds ${TRADE_ATTACHMENT_MAX_BYTES} bytes`);
  }
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 24);
  const fullBytes = new Uint8Array(await compressed.blob.arrayBuffer());
  const thumbBytes = new Uint8Array(await compressed.thumbBlob.arrayBuffer());
  await uploadTradeAttachment({
    id,
    name: compressed.name,
    mime: compressed.mime,
    bytes: fullBytes,
    thumbBytes,
    w: compressed.w,
    h: compressed.h,
  });
  return {
    id,
    name: compressed.name,
    size: fullBytes.length,
    w: compressed.w,
    h: compressed.h,
    createdAt: new Date().toISOString(),
    mime: compressed.mime,
  };
}

export async function ingestTradeImageFromDataUrl(
  dataUrl: string,
  name: string,
): Promise<TradeAttachmentRef> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return ingestTradeImageFile(blob, name);
}

export { blobToBase64 };
