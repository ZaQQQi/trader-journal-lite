import { useEffect } from 'react';
import { X, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import type { TradeAttachmentRef } from '@/types';
import { useTradeAttachmentSrc } from '@/tradeAttachmentStore';
import { usePreferences } from '@/PreferencesContext';

type Props = {
  items: TradeAttachmentRef[];
  index: number;
  onIndexChange: (i: number) => void;
  onClose: () => void;
  onDelete?: (id: string) => void;
};

function Slide({ id }: { id: string }) {
  const { src, loading, error } = useTradeAttachmentSrc(id, 'full');
  if (loading) return <p className="text-sm text-ink-400">…</p>;
  if (error || !src) return <p className="text-sm text-danger">?</p>;
  return <img src={src} alt="" className="max-h-[85vh] max-w-[92vw] object-contain" />;
}

export default function TradeAttachmentLightbox({
  items,
  index,
  onIndexChange,
  onClose,
  onDelete,
}: Props) {
  const { t } = usePreferences();
  const current = items[index];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') onIndexChange(Math.max(0, index - 1));
      if (e.key === 'ArrowRight') onIndexChange(Math.min(items.length - 1, index + 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, items.length, onClose, onIndexChange]);

  if (!current) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex flex-col bg-black/90"
      role="dialog"
      aria-modal="true"
      aria-label={t('tradeForm.attachmentLightbox')}
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3 text-ink-100">
        <span className="truncate text-sm">
          {current.name} · {index + 1}/{items.length}
        </span>
        <div className="flex items-center gap-2">
          {onDelete && (
            <button
              type="button"
              className="rounded-lg p-2 text-ink-400 hover:bg-ink-800 hover:text-danger"
              aria-label={t('tradeForm.attachmentDelete')}
              onClick={() => {
                if (window.confirm(t('tradeForm.attachmentDeleteConfirm'))) {
                  onDelete(current.id);
                }
              }}
            >
              <Trash2 size={18} />
            </button>
          )}
          <button
            type="button"
            className="rounded-lg p-2 text-ink-400 hover:bg-ink-800 hover:text-ink-100"
            aria-label={t('tradeForm.attachmentClose')}
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>
      </div>
      <div className="relative flex flex-1 items-center justify-center px-12">
        {items.length > 1 && (
          <button
            type="button"
            className="absolute left-2 rounded-full bg-ink-800/80 p-2 text-ink-200 disabled:opacity-30"
            disabled={index <= 0}
            onClick={() => onIndexChange(index - 1)}
            aria-label={t('tradeForm.attachmentPrev')}
          >
            <ChevronLeft size={22} />
          </button>
        )}
        <Slide id={current.id} />
        {items.length > 1 && (
          <button
            type="button"
            className="absolute right-2 rounded-full bg-ink-800/80 p-2 text-ink-200 disabled:opacity-30"
            disabled={index >= items.length - 1}
            onClick={() => onIndexChange(index + 1)}
            aria-label={t('tradeForm.attachmentNext')}
          >
            <ChevronRight size={22} />
          </button>
        )}
      </div>
    </div>
  );
}
