import { useEffect, useState } from 'react';
import { apiGet, apiMutate } from '@/apiClient';

const LS_INLINE_MAX_BYTES = 48_000;

export async function uploadNotepadBinaryFile(input: {
  id: string;
  name: string;
  mime: string;
  bytes: ArrayBuffer | Uint8Array;
}): Promise<void> {
  const raw =
    input.bytes instanceof Uint8Array ? input.bytes : new Uint8Array(input.bytes);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < raw.length; i += chunk) {
    const slice = raw.subarray(i, i + chunk);
    binary += String.fromCharCode.apply(null, Array.from(slice) as unknown as number[]);
  }
  const dataBase64 = btoa(binary);
  const res = await apiMutate(
    '/api/notepad-files',
    JSON.stringify({
      id: input.id,
      name: input.name,
      mime: input.mime,
      dataBase64,
    }),
  );
  if (!res.ok) {
    throw new Error(`notepad file upload failed: ${res.status}`);
  }
}

export async function uploadNotepadDataUrlFile(input: {
  id: string;
  name: string;
  mime: string;
  dataUrl: string;
}): Promise<void> {
  const res = await fetch(input.dataUrl);
  const buf = await res.arrayBuffer();
  await uploadNotepadBinaryFile({
    id: input.id,
    name: input.name,
    mime: input.mime,
    bytes: buf,
  });
}

export async function resolveNotepadAttachmentSrc(att: {
  fileId?: string;
  dataUrl: string;
}): Promise<string> {
  if (att.fileId) {
    const res = await apiGet(`/api/notepad-files/${encodeURIComponent(att.fileId)}`);
    if (!res.ok) throw new Error(`notepad file missing: ${res.status}`);
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  }
  return att.dataUrl;
}

/** Resolve disk-backed or inline attachment for <img>/<a>. Revoke blob URL on cleanup. */
export function useNotepadAttachmentSrc(att: {
  fileId?: string;
  dataUrl: string;
}): { src: string; loading: boolean; error: boolean } {
  const [src, setSrc] = useState(() => (att.dataUrl && !att.fileId ? att.dataUrl : ''));
  const [loading, setLoading] = useState(() => Boolean(att.fileId) || !att.dataUrl);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;

    async function run() {
      setError(false);
      if (!att.fileId && att.dataUrl) {
        setSrc(att.dataUrl);
        setLoading(false);
        return;
      }
      if (!att.fileId && !att.dataUrl) {
        setSrc('');
        setLoading(false);
        setError(true);
        return;
      }
      setLoading(true);
      try {
        const resolved = await resolveNotepadAttachmentSrc(att);
        if (cancelled) {
          if (resolved.startsWith('blob:')) URL.revokeObjectURL(resolved);
          return;
        }
        if (resolved.startsWith('blob:')) objectUrl = resolved;
        setSrc(resolved);
        setLoading(false);
      } catch {
        if (!cancelled) {
          setSrc('');
          setLoading(false);
          setError(true);
        }
      }
    }

    void run();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [att]);

  return { src, loading, error };
}

export function shouldStoreAttachmentOnDisk(att: {
  mime: string;
  name: string;
  size: number;
  dataUrl: string;
  fileId?: string;
}): boolean {
  if (att.fileId) return true;
  if (att.mime === 'application/pdf' || att.name.toLowerCase().endsWith('.pdf')) return true;
  if (att.size > LS_INLINE_MAX_BYTES) return true;
  if (att.dataUrl.length > LS_INLINE_MAX_BYTES * 1.4) return true;
  return false;
}
