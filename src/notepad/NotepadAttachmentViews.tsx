import { FileText, X } from 'lucide-react';
import type { NotepadAttachment } from '@/notepadStorage';
import { useNotepadAttachmentSrc } from '@/notepadFileStore';
import NotepadPdfViewer from '@/notepadPdfPreview';
import { isPdfAttachment } from '@/notepad/notepadViewHelpers';

export function NotepadAttachmentImage({
  att,
  className,
  onClick,
  disabled,
  ariaLabel,
}: {
  att: NotepadAttachment;
  className?: string;
  onClick?: () => void;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const { src, loading, error } = useNotepadAttachmentSrc(att);
  if (onClick) {
    return (
      <button
        type="button"
        className={className}
        onClick={onClick}
        aria-label={ariaLabel}
        disabled={disabled || !src}
      >
        {loading && !src ? (
          <span className="flex h-full w-full items-center justify-center text-[10px] text-ink-500">…</span>
        ) : error || !src ? (
          <span className="flex h-full w-full items-center justify-center px-2 text-center text-[10px] text-ink-500">
            {att.name}
          </span>
        ) : (
          <img src={src} alt={att.name} className="h-full w-full object-cover transition group-hover:opacity-95" />
        )}
      </button>
    );
  }
  if (loading && !src) {
    return <span className="text-ink-500">…</span>;
  }
  if (error || !src) {
    return <span className="text-ink-500">{att.name}</span>;
  }
  return <img src={src} alt={att.name} className={className} />;
}

export function NotepadDownloadLink({
  att,
  label,
  className,
}: {
  att: NotepadAttachment;
  label: string;
  className?: string;
}) {
  const { src } = useNotepadAttachmentSrc(att);
  if (!src) {
    return <span className={className}>{label}</span>;
  }
  return (
    <a href={src} download={att.name} className={className}>
      {label}
    </a>
  );
}

export function AttachmentPreviewList({
  items,
  onRemove,
  onOpenImage,
  onOpenPdf,
  openImageLabel,
  openPdfLabel,
  removeLabel,
  downloadLabel,
}: {
  items: NotepadAttachment[];
  onRemove?: (id: string) => void;
  onOpenImage?: (att: NotepadAttachment) => void;
  onOpenPdf?: (att: NotepadAttachment) => void;
  openImageLabel: string;
  openPdfLabel: string;
  removeLabel: string;
  downloadLabel: string;
}) {
  if (items.length === 0) return null;

  const images = items.filter((att) => att.mime.startsWith('image/'));
  const pdfs = items.filter((att) => isPdfAttachment(att));
  const files = items.filter((att) => !att.mime.startsWith('image/') && !isPdfAttachment(att));

  return (
    <div className="space-y-3">
      {images.length > 0 ? (
        <div className="grid grid-cols-3 gap-2">
          {images.map((att) => (
            <div key={att.id} className="relative min-w-0">
              <NotepadAttachmentImage
                att={att}
                className="fluent-focus group block aspect-video w-full cursor-zoom-in overflow-hidden rounded-md border border-ink-800 bg-ink-950/40 text-left transition hover:border-accent/40"
                onClick={onOpenImage ? () => onOpenImage(att) : undefined}
                ariaLabel={openImageLabel}
                disabled={!onOpenImage}
              />
              {onRemove ? (
                <button
                  type="button"
                  className="fluent-focus absolute right-1 top-1 inline-flex h-6 w-6 items-center justify-center rounded-md border border-ink-700 bg-ink-950/85 text-ink-300 hover:border-danger/40 hover:bg-danger/10 hover:text-danger"
                  aria-label={removeLabel}
                  onClick={() => onRemove(att.id)}
                >
                  <X size={12} />
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      {pdfs.length > 0 ? (
        <div className="space-y-3">
          {pdfs.map((att) => (
            <div key={att.id} className="relative rounded-lg border border-ink-800 bg-ink-950/30">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-800 px-3 py-2">
                <span className="flex min-w-0 items-center gap-2 text-xs font-medium text-ink-200">
                  <FileText size={14} className="shrink-0 text-accent" />
                  <span className="truncate">{att.name}</span>
                </span>
                <div className="flex shrink-0 items-center gap-2">
                  {onOpenPdf ? (
                    <button
                      type="button"
                      className="fluent-focus text-xs text-accent underline underline-offset-2"
                      onClick={() => onOpenPdf(att)}
                    >
                      {openPdfLabel}
                    </button>
                  ) : null}
                  <NotepadDownloadLink
                    att={att}
                    label={downloadLabel}
                    className="text-xs text-ink-400 underline underline-offset-2 hover:text-ink-200"
                  />
                  {onRemove ? (
                    <button
                      type="button"
                      className="fluent-focus inline-flex h-7 w-7 items-center justify-center rounded-md border border-ink-700 bg-ink-950/80 text-ink-300 hover:border-danger/40 hover:bg-danger/10 hover:text-danger"
                      aria-label={removeLabel}
                      onClick={() => onRemove(att.id)}
                    >
                      <X size={14} />
                    </button>
                  ) : null}
                </div>
              </div>
              <div className="p-2">
                <NotepadPdfViewer
                  dataUrl={att.dataUrl}
                  fileId={att.fileId}
                  title={att.name}
                  variant="inline"
                />
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {files.length > 0 ? (
        <div className="space-y-2">
          {files.map((att) => (
            <div key={att.id} className="relative">
              <div className="flex items-center justify-between gap-3 rounded-md border border-ink-800 bg-ink-950/30 px-3 py-2">
                <span className="truncate text-xs text-ink-200">{att.name}</span>
                <NotepadDownloadLink
                  att={att}
                  label={downloadLabel}
                  className="shrink-0 text-xs text-accent underline underline-offset-2"
                />
              </div>
              {onRemove ? (
                <button
                  type="button"
                  className="fluent-focus absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-md border border-ink-700 bg-ink-950/80 text-ink-300 hover:border-danger/40 hover:bg-danger/10 hover:text-danger"
                  aria-label={removeLabel}
                  onClick={() => onRemove(att.id)}
                >
                  <X size={14} />
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
