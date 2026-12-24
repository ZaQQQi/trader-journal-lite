import { FileUp, Paperclip, Settings2 } from 'lucide-react';
import { NOTEPAD_TITLE_COLORS } from '@/notepadStorage';
import { AttachmentPreviewList } from '@/notepad/NotepadAttachmentViews';
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_FILES,
  TITLE_COLOR_CLASS,
  TITLE_SWATCH_CLASS,
} from '@/notepad/notepadViewTheme';
import type { UseNotepadViewReturn } from '@/notepad/useNotepadView';

type Props = Pick<
  UseNotepadViewReturn,
  | 't'
  | 'editingId'
  | 'formSectionRef'
  | 'formFileInputRef'
  | 'pdfInputRef'
  | 'date'
  | 'setDate'
  | 'title'
  | 'setTitle'
  | 'titleColor'
  | 'setTitleColor'
  | 'sectionId'
  | 'setSectionId'
  | 'sections'
  | 'text'
  | 'setText'
  | 'formAttachments'
  | 'setFormAttachments'
  | 'formAttachBusy'
  | 'formAttachError'
  | 'pdfImportBusy'
  | 'pdfImportMessage'
  | 'pdfImportError'
  | 'handlePdfImport'
  | 'handleSubmit'
  | 'resetForm'
  | 'handleFormAttachFiles'
  | 'setSectionsError'
  | 'setSectionsModalOpen'
  | 'setLightbox'
>;

export default function NotepadEntryForm(props: Props) {
  const {
    t,
    editingId,
    formSectionRef,
    formFileInputRef,
    pdfInputRef,
    date,
    setDate,
    title,
    setTitle,
    titleColor,
    setTitleColor,
    sectionId,
    setSectionId,
    sections,
    text,
    setText,
    formAttachments,
    setFormAttachments,
    formAttachBusy,
    formAttachError,
    pdfImportBusy,
    pdfImportMessage,
    pdfImportError,
    handlePdfImport,
    handleSubmit,
    resetForm,
    handleFormAttachFiles,
    setSectionsError,
    setSectionsModalOpen,
    setLightbox,
  } = props;

  return (
    <section
      ref={formSectionRef}
      className={`rounded-xl border bg-ink-900 p-4 sm:p-5 ${
        editingId ? 'border-accent/40' : 'border-ink-800'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-ink-100">
            {editingId ? t('notepad.editTitle') : t('notepad.title')}
          </h2>
          <p className="mt-1 app-hint-sm">
            {editingId ? t('notepad.editSubTitle') : t('notepad.subTitle')}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            className="fluent-focus inline-flex items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-xs font-medium text-ink-200 transition hover:border-accent/40 hover:text-accent"
            onClick={() => {
              setSectionsError(null);
              setSectionsModalOpen(true);
            }}
          >
            <Settings2 size={14} />
            {t('notepad.sectionsManage')}
          </button>
          <input
            ref={pdfInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => void handlePdfImport(e.target.files)}
            disabled={pdfImportBusy}
          />
          <button
            type="button"
            className="fluent-focus inline-flex items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-xs font-medium text-ink-200 transition hover:border-accent/40 hover:text-accent disabled:opacity-50"
            onClick={() => pdfInputRef.current?.click()}
            disabled={pdfImportBusy}
          >
            <FileUp size={14} />
            {pdfImportBusy ? t('notepad.pdfImporting') : t('notepad.importPdf')}
          </button>
        </div>
      </div>

      {pdfImportMessage ? (
        <div className="mt-3 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-xs text-success">
          {pdfImportMessage}
        </div>
      ) : null}
      {pdfImportError ? (
        <div className="mt-3 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
          {pdfImportError}
        </div>
      ) : null}

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-[200px] flex-1 flex-col gap-1">
            <span className="text-xs text-ink-400">{t('notepad.date')}</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent"
            />
          </label>
          <label className="flex min-w-[180px] flex-1 flex-col gap-1">
            <span className="text-xs text-ink-400">{t('notepad.section')}</span>
            <select
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
              className="w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent"
            >
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-[220px] flex-[2] flex-col gap-1">
            <span className="text-xs text-ink-400">{t('notepad.entryTitle')}</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={`w-full rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm font-semibold outline-none focus:border-accent ${TITLE_COLOR_CLASS[titleColor]}`}
              placeholder={t('notepad.entryTitlePlaceholder')}
              maxLength={120}
            />
          </label>
        </div>

        <div>
          <span className="text-xs text-ink-400">{t('notepad.titleColor')}</span>
          <div className="mt-1.5 flex flex-wrap items-center gap-2" role="radiogroup" aria-label={t('notepad.titleColor')}>
            {NOTEPAD_TITLE_COLORS.map((color) => {
              const selected = titleColor === color;
              return (
                <button
                  key={color}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={t(`notepad.titleColor_${color}`)}
                  title={t(`notepad.titleColor_${color}`)}
                  onClick={() => setTitleColor(color)}
                  className={`fluent-focus inline-flex h-7 w-7 items-center justify-center rounded-full border transition ${
                    selected
                      ? 'border-accent ring-2 ring-accent/40'
                      : 'border-ink-600 hover:border-ink-400'
                  }`}
                >
                  <span className={`h-4 w-4 rounded-full ${TITLE_SWATCH_CLASS[color]}`} />
                </button>
              );
            })}
          </div>
        </div>

        <label>
          <span className="text-xs text-ink-400">{t('notepad.thought')}</span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            className="mt-1 w-full resize-none rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent"
            placeholder={t('notepad.placeholder')}
          />
        </label>

        <div className="space-y-2 rounded-lg border border-ink-800 bg-ink-950/20 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-300">{t('notepad.attachments')}</span>
            <button
              type="button"
              className="fluent-focus inline-flex items-center gap-1.5 rounded-md border border-ink-700 bg-ink-850 px-3 py-1.5 text-xs text-ink-200 hover:border-accent/40 hover:text-accent disabled:opacity-50"
              onClick={() => formFileInputRef.current?.click()}
              disabled={formAttachBusy || formAttachments.length >= MAX_ATTACHMENT_FILES}
            >
              <Paperclip size={12} />
              {t('notepad.addAttachment')}
            </button>
            <input
              ref={formFileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => void handleFormAttachFiles(e.target.files)}
              disabled={formAttachBusy}
            />
          </div>
          <p className="text-[11px] text-ink-600">
            {t('notepad.attachHint', { maxMb: Math.round(MAX_ATTACHMENT_BYTES / (1024 * 1024)) })}
          </p>
          {formAttachError ? <div className="text-xs text-danger">{formAttachError}</div> : null}
          <AttachmentPreviewList
            items={formAttachments}
            onRemove={(id) => setFormAttachments((prev) => prev.filter((a) => a.id !== id))}
            onOpenImage={(att) =>
              setLightbox({
                kind: 'image',
                dataUrl: att.dataUrl,
                fileId: att.fileId,
                name: att.name,
              })
            }
            onOpenPdf={(att) =>
              setLightbox({ kind: 'pdf', src: att.dataUrl, fileId: att.fileId, name: att.name })
            }
            openImageLabel={t('notepad.openImage')}
            openPdfLabel={t('notepad.openPdf')}
            removeLabel={t('notepad.removeAttachment')}
            downloadLabel={t('notepad.download')}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            className="fluent-focus rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-ink-950 hover:bg-accent-strong disabled:opacity-50"
            disabled={
              formAttachBusy || pdfImportBusy || (!text.trim() && !title.trim() && formAttachments.length === 0)
            }
          >
            {editingId ? t('notepad.save') : t('notepad.add')}
          </button>
          {editingId ? (
            <button
              type="button"
              className="fluent-focus rounded-lg border border-ink-700 bg-transparent px-4 py-2 text-sm text-ink-200 hover:bg-ink-850"
              onClick={() => resetForm(true)}
            >
              {t('notepad.cancelEdit')}
            </button>
          ) : null}
        </div>
      </form>
    </section>
  );
}
