import { memo, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { usePreferences } from '@/PreferencesContext';
import { resolveNotepadAttachmentSrc } from '@/notepadFileStore';

type Props = {
  dataUrl: string;
  fileId?: string;
  title: string;
  /** inline — в заметке; fullscreen — в lightbox */
  variant?: 'inline' | 'fullscreen';
  className?: string;
};

/** Показывает исходный PDF встроенным просмотрщиком браузера — без перерисовки в картинки. */
export default memo(function NotepadPdfViewer({
  dataUrl,
  fileId,
  title,
  variant = 'inline',
  className = '',
}: Props) {
  const { t } = usePreferences();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;

    async function run() {
      setError(null);
      setBlobUrl(null);
      try {
        const src = await resolveNotepadAttachmentSrc({ fileId, dataUrl });
        if (cancelled) {
          if (fileId && src.startsWith('blob:')) URL.revokeObjectURL(src);
          return;
        }
        objectUrl = src.startsWith('blob:') ? src : null;
        const frameSrc = src.startsWith('blob:')
          ? src
          : await (async () => {
              const res = await fetch(src);
              const blob = await res.blob();
              const pdfBlob =
                blob.type === 'application/pdf'
                  ? blob
                  : new Blob([blob], { type: 'application/pdf' });
              const url = URL.createObjectURL(pdfBlob);
              objectUrl = url;
              return url;
            })();
        if (cancelled) {
          if (objectUrl) URL.revokeObjectURL(objectUrl);
          return;
        }
        setBlobUrl(frameSrc);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'pdf failed');
        }
      }
    }

    void run();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [dataUrl, fileId]);

  const frameSrc = blobUrl ? `${blobUrl}#toolbar=1&navpanes=0` : '';

  const heightClass =
    variant === 'fullscreen' ? 'h-[min(85vh,900px)] min-h-[480px]' : 'h-[min(70vh,720px)] min-h-[360px]';

  return (
    <div className={`overflow-hidden rounded-lg border border-ink-800 bg-ink-950 ${className}`}>
      {!blobUrl && !error ? (
        <div className="flex items-center justify-center gap-2 py-10 text-xs text-ink-500">
          <Loader2 size={14} className="animate-spin text-accent" />
          <span>{t('notepad.pdfLoading')}</span>
        </div>
      ) : null}

      {error ? (
        <div className="space-y-3 px-3 py-6 text-center text-xs text-ink-500">
          <p>{error}</p>
          {dataUrl ? (
            <a
              href={dataUrl}
              download={title}
              className="text-accent underline underline-offset-2 hover:text-accent-strong"
            >
              {t('notepad.download')}
            </a>
          ) : null}
        </div>
      ) : null}

      {frameSrc ? (
        <iframe
          title={title}
          src={frameSrc}
          className={`block w-full border-0 bg-white ${heightClass}`}
        />
      ) : null}
    </div>
  );
});
