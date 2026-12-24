import { formatLocaleTime } from '@/i18n/localeFormat';
import { AttachmentPreviewList } from '@/notepad/NotepadAttachmentViews';
import { MAX_ATTACHMENT_BYTES, TITLE_COLOR_CLASS } from '@/notepad/notepadViewTheme';
import type { UseNotepadViewReturn } from '@/notepad/useNotepadView';

type Props = Pick<
  UseNotepadViewReturn,
  | 't'
  | 'preferences'
  | 'attachModalEntryId'
  | 'attachTarget'
  | 'attachDraft'
  | 'setAttachDraft'
  | 'attachBusy'
  | 'attachError'
  | 'closeAttachModal'
  | 'confirmAttach'
  | 'handleModalAttachFiles'
  | 'setLightbox'
>;

export default function NotepadAttachModal(props: Props) {
  const {
    t,
    preferences,
    attachModalEntryId,
    attachTarget,
    attachDraft,
    setAttachDraft,
    attachBusy,
    attachError,
    closeAttachModal,
    confirmAttach,
    handleModalAttachFiles,
    setLightbox,
  } = props;

  if (!attachModalEntryId || !attachTarget) return null;

  return (
    <div className="fixed inset-0 z-[240] flex items-center justify-center bg-ink-950/85 p-4">
      <div className="w-full max-w-xl rounded-xl border border-ink-700 bg-ink-900 p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-ink-100">{t('notepad.attachModalTitle')}</h3>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-md border border-ink-700 bg-ink-850 px-2 py-0.5 text-xs font-medium tabular-nums text-ink-300">
                {attachTarget.date} ·{' '}
                {formatLocaleTime(new Date(attachTarget.updatedAt), preferences.locale, {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
              {attachTarget.title ? (
                <span
                  className={`truncate text-sm font-semibold ${TITLE_COLOR_CLASS[attachTarget.titleColor ?? 'white']}`}
                >
                  {attachTarget.title}
                </span>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={closeAttachModal}
            className="fluent-focus rounded-lg border border-ink-700 px-3 py-1.5 text-sm text-ink-300 hover:bg-ink-800"
          >
            {t('common.close')}
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <label className="block">
            <span className="text-xs text-ink-400">{t('notepad.attachChooseFiles')}</span>
            <input
              type="file"
              multiple
              onChange={(e) => void handleModalAttachFiles(e.target.files)}
              className="mt-2 w-full cursor-pointer text-sm text-ink-200 file:mr-4 file:rounded-md file:border-0 file:bg-accent/15 file:px-4 file:py-2 file:text-ink-100 file:font-semibold hover:file:bg-accent/25"
              disabled={attachBusy}
            />
            <p className="mt-2 text-xs text-ink-600">
              {t('notepad.attachHint', { maxMb: Math.round(MAX_ATTACHMENT_BYTES / (1024 * 1024)) })}
            </p>
          </label>

          {attachError && <div className="text-sm text-danger">{attachError}</div>}

          {attachDraft.length > 0 && (
            <div className="space-y-2 rounded-lg border border-ink-800 bg-ink-950/20 p-3">
              <p className="text-xs font-medium text-ink-200">{t('notepad.preview')}:</p>
              <AttachmentPreviewList
                items={attachDraft}
                onRemove={(id) => setAttachDraft((prev) => prev.filter((a) => a.id !== id))}
                onOpenImage={(att) =>
                  setLightbox({
                    kind: 'image',
                    dataUrl: att.dataUrl,
                    fileId: att.fileId,
                    name: att.name,
                  })
                }
                onOpenPdf={(att) =>
                  setLightbox({
                    kind: 'pdf',
                    src: att.dataUrl,
                    fileId: att.fileId,
                    name: att.name,
                  })
                }
                openImageLabel={t('notepad.openImage')}
                openPdfLabel={t('notepad.openPdf')}
                removeLabel={t('notepad.removeAttachment')}
                downloadLabel={t('notepad.download')}
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={closeAttachModal}
              className="fluent-focus rounded-lg border border-ink-700 bg-transparent px-4 py-2 text-sm text-ink-200 hover:bg-ink-850"
              disabled={attachBusy}
            >
              {t('common.close')}
            </button>
            <button
              type="button"
              onClick={confirmAttach}
              disabled={attachBusy || attachDraft.length === 0}
              className="fluent-focus rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-ink-950 hover:bg-accent-strong disabled:opacity-50"
            >
              {t('notepad.attachAdd')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
