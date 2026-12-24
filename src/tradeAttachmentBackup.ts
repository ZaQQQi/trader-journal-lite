import type { Trade } from '@/types';
import { apiGet, apiMutate } from '@/apiClient';
import { blobToBase64 } from '@/tradeAttachmentStore';

export type TradeAttachmentBackupBlob = {
  mime: string;
  name: string;
  dataBase64: string;
  thumbBase64?: string;
  w?: number;
  h?: number;
};

/** Collect disk blobs for all attachment ids referenced by trades. */
export async function collectTradeAttachmentBlobs(
  trades: Trade[],
): Promise<Record<string, TradeAttachmentBackupBlob>> {
  const ids = new Set<string>();
  for (const trade of trades) {
    for (const att of trade.attachments ?? []) {
      if (att.id) ids.add(att.id);
    }
  }
  const out: Record<string, TradeAttachmentBackupBlob> = {};
  await Promise.all(
    [...ids].map(async (id) => {
      try {
        const fullRes = await apiGet(`/api/trade-attachments/${encodeURIComponent(id)}`);
        if (!fullRes.ok) return;
        const mime = fullRes.headers.get('content-type') || 'image/png';
        const dataBase64 = await blobToBase64(await fullRes.blob());
        let thumbBase64: string | undefined;
        try {
          const thumbRes = await apiGet(
            `/api/trade-attachments/${encodeURIComponent(id)}/thumb`,
          );
          if (thumbRes.ok) {
            thumbBase64 = await blobToBase64(await thumbRes.blob());
          }
        } catch {
          /* optional */
        }
        const meta = trades
          .flatMap((t) => t.attachments ?? [])
          .find((a) => a.id === id);
        out[id] = {
          mime,
          name: meta?.name ?? `${id}.bin`,
          dataBase64,
          thumbBase64,
          w: meta?.w,
          h: meta?.h,
        };
      } catch {
        /* skip missing */
      }
    }),
  );
  return out;
}

/** Restore blobs from a backup onto disk via local API. */
export async function restoreTradeAttachmentBlobs(
  blobs: Record<string, TradeAttachmentBackupBlob> | undefined,
): Promise<void> {
  if (!blobs) return;
  await Promise.all(
    Object.entries(blobs).map(async ([id, blob]) => {
      if (!blob?.dataBase64) return;
      try {
        await apiMutate(
          '/api/trade-attachments',
          JSON.stringify({
            id,
            name: blob.name || `${id}.bin`,
            mime: blob.mime || 'image/png',
            dataBase64: blob.dataBase64,
            thumbBase64: blob.thumbBase64,
            w: blob.w,
            h: blob.h,
          }),
        );
      } catch {
        /* best-effort */
      }
    }),
  );
}
