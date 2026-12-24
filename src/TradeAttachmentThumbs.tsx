import { useState } from 'react';
import type { TradeAttachmentRef } from '@/types';
import { useTradeAttachmentSrc } from '@/tradeAttachmentStore';
import TradeAttachmentLightbox from '@/TradeAttachmentLightbox';
import { ViewErrorBoundary } from '@/ViewErrorBoundary';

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
      onClick={onOpen}
      className="relative h-12 w-12 overflow-hidden rounded-md border border-ink-700 bg-ink-850"
      title={att.name}
    >
      {loading || !src ? (
        <span className="flex h-full items-center justify-center text-[10px] text-ink-500">…</span>
      ) : (
        <img src={src} alt="" className="h-full w-full object-cover" />
      )}
    </button>
  );
}

type Props = {
  attachments: TradeAttachmentRef[] | undefined;
  className?: string;
};

export default function TradeAttachmentThumbs({ attachments, className }: Props) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const list = attachments ?? [];
  if (list.length === 0) return null;

  return (
    <ViewErrorBoundary label="attachments">
      <div className={`mt-2 flex flex-wrap gap-1.5 ${className ?? ''}`}>
        {list.map((att, index) => (
          <Thumb key={att.id} att={att} onOpen={() => setLightboxIndex(index)} />
        ))}
      </div>
      {lightboxIndex != null && (
        <TradeAttachmentLightbox
          items={list}
          index={lightboxIndex}
          onIndexChange={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </ViewErrorBoundary>
  );
}
