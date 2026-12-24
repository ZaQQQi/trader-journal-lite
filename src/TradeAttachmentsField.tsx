import { useCallback, useRef, useState } from 'react';
import { ImagePlus, Loader2, Camera } from 'lucide-react';
import type { TradeAttachmentRef } from '@/types';
import { usePreferences } from '@/PreferencesContext';
import {
  TRADE_ATTACHMENT_MAX_COUNT,
  ingestTradeImageFile,
  useTradeAttachmentSrc,
  deleteTradeAttachmentRemote,
} from '@/tradeAttachmentStore';
import TradeAttachmentLightbox from '@/TradeAttachmentLightbox';
import { captureTradeChartSnapshot } from '@/tradeChartSnapshot';

type Props = {
  attachments: TradeAttachmentRef[];
  onChange: (next: TradeAttachmentRef[]) => void;
  asset: string;
  entryPrice: number;
  exitPrice?: number;
  entryDate?: string;
  exitDate?: string;
  side: 'long' | 'short';
};

function Thumb({
  att,
  onOpen,
}: {
  att: TradeAttachmentRef;
  onOpen: () => void;
}) {
  const { src, loading } = useTradeAttachmentSrc(att.id, 'thumb');
  return (
    <button
      type="button"
      data-testid="trade-attachment-thumb"
      onClick={onOpen}
      className="relative h-16 w-16 overflow-hidden rounded-lg border border-ink-700 bg-ink-850"
      title={att.name}
    >
      {loading || !src ? (
        <span className="flex h-full items-center justify-center text-[10px] text-ink-500">…</span>
      ) : (
        <img src={src} alt="" className="h-full w-full object-cover" data-testid="trade-attachment-img" />
      )}
    </button>
  );
}

export default function TradeAttachmentsField({
  attachments,
  onChange,
  asset,
  entryPrice,
  exitPrice,
  entryDate,
  exitDate,
  side,
}: Props) {
  const { t } = usePreferences();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const addFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = [...files];
      if (!list.length) return;
      setError(null);
      setBusy(true);
      try {
        const next = [...attachments];
        for (const file of list) {
          if (next.length >= TRADE_ATTACHMENT_MAX_COUNT) {
            setError(t('tradeForm.attachmentMaxCount', { n: TRADE_ATTACHMENT_MAX_COUNT }));
            break;
          }
          try {
            const ref = await ingestTradeImageFile(file);
            next.push(ref);
          } catch (err) {
            setError(err instanceof Error ? err.message : t('tradeForm.attachmentUploadError'));
          }
        }
        onChange(next);
      } finally {
        setBusy(false);
      }
    },
    [attachments, onChange, t],
  );

  const onPaste = useCallback(
    (e: React.ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length) {
        e.preventDefault();
        void addFiles(files);
      }
    },
    [addFiles],
  );

  async function removeAt(id: string) {
    await deleteTradeAttachmentRemote(id).catch(() => undefined);
    const next = attachments.filter((a) => a.id !== id);
    onChange(next);
    if (lightboxIndex != null) {
      if (next.length === 0) setLightboxIndex(null);
      else setLightboxIndex(Math.min(lightboxIndex, next.length - 1));
    }
  }

  async function snapshotChart() {
    if (!asset.trim() || !(entryPrice > 0)) {
      setError(t('tradeForm.attachmentSnapshotNeedTrade'));
      return;
    }
    if (attachments.length >= TRADE_ATTACHMENT_MAX_COUNT) {
      setError(t('tradeForm.attachmentMaxCount', { n: TRADE_ATTACHMENT_MAX_COUNT }));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const ref = await captureTradeChartSnapshot({
        asset,
        entryPrice,
        exitPrice,
        entryDate,
        exitDate,
        side,
      });
      onChange([...attachments, ref]);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('tradeForm.attachmentSnapshotError'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div onPaste={onPaste}>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-medium text-ink-400">
          {t('tradeForm.attachments')} ({attachments.length}/{TRADE_ATTACHMENT_MAX_COUNT})
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void snapshotChart()}
            className="inline-flex items-center gap-1 rounded-lg bg-ink-800 px-2.5 py-1 text-[11px] font-medium text-ink-200 hover:text-accent disabled:opacity-50"
          >
            <Camera size={12} />
            {t('tradeForm.attachmentSnapshot')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-lg bg-accent/20 px-2.5 py-1 text-[11px] font-semibold text-accent disabled:opacity-50"
          >
            {busy ? <Loader2 size={12} className="animate-spin" /> : <ImagePlus size={12} />}
            {t('tradeForm.attachmentAdd')}
          </button>
        </div>
      </div>
      <p className="mb-2 text-[11px] text-ink-500">{t('tradeForm.attachmentHint')}</p>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer.files?.length) void addFiles(e.dataTransfer.files);
        }}
        className={`rounded-xl border border-dashed p-3 transition ${
          dragOver ? 'border-accent bg-accent/10' : 'border-ink-700 bg-ink-900/40'
        }`}
      >
        {attachments.length === 0 ? (
          <p className="py-4 text-center text-xs text-ink-500">{t('tradeForm.attachmentDrop')}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {attachments.map((att, i) => (
              <Thumb key={att.id} att={att} onOpen={() => setLightboxIndex(i)} />
            ))}
          </div>
        )}
      </div>

      {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}

      <input
        ref={inputRef}
        data-testid="trade-attachment-input"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) void addFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {lightboxIndex != null && (
        <TradeAttachmentLightbox
          items={attachments}
          index={lightboxIndex}
          onIndexChange={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onDelete={(id) => void removeAt(id)}
        />
      )}
    </div>
  );
}
