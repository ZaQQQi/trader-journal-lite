import { X } from 'lucide-react';
import NotepadPdfViewer from '@/notepadPdfPreview';
import { NotepadAttachmentImage } from '@/notepad/NotepadAttachmentViews';
import type { UseNotepadViewReturn } from '@/notepad/useNotepadView';

type Props = Pick<UseNotepadViewReturn, 't' | 'lightbox' | 'setLightbox'>;

export default function NotepadLightbox({ t, lightbox, setLightbox }: Props) {
  if (!lightbox) return null;

  return (
    <div
      className="fixed inset-0 z-[260] flex items-center justify-center bg-ink-950/95 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={lightbox.name}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setLightbox(null);
      }}
    >
      <button
        type="button"
        className="fluent-focus absolute right-3 top-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-ink-700 bg-ink-900 text-ink-200 hover:bg-ink-800 hover:text-ink-50 sm:right-5 sm:top-5"
        onClick={() => setLightbox(null)}
        aria-label={t('common.close')}
      >
        <X size={18} />
      </button>
      {lightbox.kind === 'pdf' ? (
        <div className="w-full max-w-5xl" onClick={(e) => e.stopPropagation()}>
          <NotepadPdfViewer
            dataUrl={lightbox.src}
            fileId={lightbox.fileId}
            title={lightbox.name}
            variant="fullscreen"
          />
        </div>
      ) : (
        <div className="max-h-full max-w-full" onClick={(e) => e.stopPropagation()}>
          <NotepadAttachmentImage
            att={{
              id: 'lightbox',
              name: lightbox.name,
              mime: 'image/*',
              size: 0,
              addedAt: '',
              dataUrl: lightbox.dataUrl,
              fileId: lightbox.fileId,
            }}
            className="max-h-[90vh] max-w-full rounded-lg object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
