/** Max edge for full attachment after compress. */
export const TRADE_IMAGE_MAX_EDGE = 1920;
/** Max edge for thumbnail. */
export const TRADE_IMAGE_THUMB_EDGE = 320;
/** Target max bytes after compress (soft — quality loop). */
export const TRADE_IMAGE_TARGET_BYTES = 1_400_000;

export type CompressedTradeImage = {
  blob: Blob;
  thumbBlob: Blob;
  mime: 'image/jpeg' | 'image/webp' | 'image/png';
  w: number;
  h: number;
  name: string;
};

function loadImageBitmap(file: Blob): Promise<ImageBitmap> {
  return createImageBitmap(file);
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('toBlob failed'));
        else resolve(blob);
      },
      mime,
      quality,
    );
  });
}

function drawScaled(
  source: ImageBitmap,
  maxEdge: number,
): { canvas: HTMLCanvasElement; w: number; h: number } {
  const scale = Math.min(1, maxEdge / Math.max(source.width, source.height));
  const w = Math.max(1, Math.round(source.width * scale));
  const h = Math.max(1, Math.round(source.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2d context unavailable');
  ctx.drawImage(source, 0, 0, w, h);
  return { canvas, w, h };
}

/**
 * Decode image, downscale, encode jpeg/webp with quality loop.
 * Prefer webp when supported; fall back to jpeg.
 */
export async function compressTradeImage(
  file: Blob,
  preferredName = 'image.png',
): Promise<CompressedTradeImage> {
  const bitmap = await loadImageBitmap(file);
  try {
    const full = drawScaled(bitmap, TRADE_IMAGE_MAX_EDGE);
    const thumb = drawScaled(bitmap, TRADE_IMAGE_THUMB_EDGE);

    let mime: CompressedTradeImage['mime'] = 'image/jpeg';
    let quality = 0.85;
    let blob: Blob;
    try {
      blob = await canvasToBlob(full.canvas, 'image/webp', quality);
      if (blob.type === 'image/webp') mime = 'image/webp';
      else blob = await canvasToBlob(full.canvas, 'image/jpeg', quality);
    } catch {
      blob = await canvasToBlob(full.canvas, 'image/jpeg', quality);
      mime = 'image/jpeg';
    }
    while (blob.size > TRADE_IMAGE_TARGET_BYTES && quality > 0.45) {
      quality -= 0.1;
      blob = await canvasToBlob(full.canvas, mime, quality);
    }
    const thumbBlob = await canvasToBlob(thumb.canvas, mime, 0.7);
    const base = preferredName.replace(/\.[^.]+$/, '') || 'image';
    const ext = mime === 'image/webp' ? 'webp' : 'jpg';
    return {
      blob,
      thumbBlob,
      mime,
      w: full.w,
      h: full.h,
      name: `${base}.${ext}`,
    };
  } finally {
    bitmap.close();
  }
}

export function isAllowedTradeImageFile(file: File | Blob): boolean {
  const type = (file.type || '').toLowerCase();
  if (type === 'image/png' || type === 'image/jpeg' || type === 'image/jpg' || type === 'image/webp') {
    return true;
  }
  if (file instanceof File) {
    const n = file.name.toLowerCase();
    return n.endsWith('.png') || n.endsWith('.jpg') || n.endsWith('.jpeg') || n.endsWith('.webp');
  }
  return false;
}
