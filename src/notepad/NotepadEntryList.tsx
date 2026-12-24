import {
  ChevronDown,
  ChevronRight,
  Paperclip,
  Pencil,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { formatLocaleTime } from '@/i18n/localeFormat';
import { AttachmentPreviewList } from '@/notepad/NotepadAttachmentViews';
import { isPdfAttachment } from '@/notepad/notepadViewHelpers';
import { SECTION_CHIP_ACTIVE_CLASS, SECTION_CHIP_CLASS, TITLE_COLOR_CLASS } from '@/notepad/notepadViewTheme';
import type { UseNotepadViewReturn } from '@/notepad/useNotepadView';

type Props = Pick<
  UseNotepadViewReturn,
  | 't'
  | 'preferences'
  | 'entries'
  | 'sections'
  | 'editingId'
  | 'sorted'
  | 'filtered'
  | 'expandedIds'
  | 'searchQuery'
  | 'setSearchQuery'
  | 'filterSectionId'
  | 'setFilterSectionId'
  | 'sectionById'
  | 'counts'
  | 'toggleExpanded'
  | 'expandAll'
  | 'collapseAll'
  | 'startEdit'
  | 'handleDelete'
  | 'handleRemoveAttachment'
  | 'setLightbox'
  | 'setAttachModalEntryId'
  | 'setAttachDraft'
  | 'setAttachError'
  | 'setSectionsError'
  | 'setSectionsModalOpen'
>;

export default function NotepadEntryList(props: Props) {
  const {
    t,
    preferences,
    entries,
    sections,
    editingId,
    sorted,
    filtered,
    expandedIds,
    searchQuery,
    setSearchQuery,
    filterSectionId,
    setFilterSectionId,
    sectionById,
    counts,
    toggleExpanded,
    expandAll,
    collapseAll,
    startEdit,
    handleDelete,
    handleRemoveAttachment,
    setLightbox,
    setAttachModalEntryId,
    setAttachDraft,
    setAttachError,
    setSectionsError,
    setSectionsModalOpen,
  } = props;

  if (sorted.length === 0) {
    return (
      <section className="rounded-xl border border-ink-800 bg-ink-900 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="app-hint-sm">{t('notepad.empty')}</p>
          <button
            type="button"
            className="fluent-focus inline-flex items-center gap-1.5 rounded-md border border-ink-800 px-2.5 py-1 text-[11px] text-ink-400 hover:bg-ink-850 hover:text-ink-200"
            onClick={() => {
              setSectionsError(null);
              setSectionsModalOpen(true);
            }}
          >
            <Settings2 size={12} />
            {t('notepad.sectionsManage')}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-ink-800 bg-ink-900 overflow-hidden">
      <div className="border-b border-ink-800 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-ink-100">{t('notepad.entries')}</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="fluent-focus inline-flex items-center gap-1.5 rounded-md border border-ink-800 px-2.5 py-1 text-[11px] text-ink-400 hover:bg-ink-850 hover:text-ink-200"
              onClick={() => {
                setSectionsError(null);
                setSectionsModalOpen(true);
              }}
            >
              <Settings2 size={12} />
              {t('notepad.sectionsManage')}
            </button>
            <button
              type="button"
              className="fluent-focus rounded-md border border-ink-800 px-2.5 py-1 text-[11px] text-ink-400 hover:bg-ink-850 hover:text-ink-200"
              onClick={expandAll}
            >
              {t('notepad.expandAll')}
            </button>
            <button
              type="button"
              className="fluent-focus rounded-md border border-ink-800 px-2.5 py-1 text-[11px] text-ink-400 hover:bg-ink-850 hover:text-ink-200"
              onClick={collapseAll}
            >
              {t('notepad.collapseAll')}
            </button>
            <span className="text-xs text-ink-600">
              {searchQuery.trim() || filterSectionId !== 'all'
                ? t('notepad.searchCount', { shown: filtered.length, total: sorted.length })
                : sorted.length}
            </span>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilterSectionId('all')}
            className={`fluent-focus rounded-md border px-2.5 py-1 text-[11px] transition ${
              filterSectionId === 'all'
                ? 'border-accent/50 bg-accent/15 text-accent'
                : 'border-ink-800 text-ink-400 hover:border-ink-600 hover:text-ink-200'
            }`}
          >
            {t('notepad.sectionAll')} ({entries.length})
          </button>
          {sections.map((s) => {
            const color = s.color ?? 'white';
            const active = filterSectionId === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setFilterSectionId(s.id)}
                className={`fluent-focus rounded-md border px-2.5 py-1 text-[11px] transition ${
                  active ? SECTION_CHIP_ACTIVE_CLASS[color] : SECTION_CHIP_CLASS[color]
                }`}
              >
                {s.name} ({counts.get(s.id) ?? 0})
              </button>
            );
          })}
        </div>
        <label className="relative mt-3 block">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('notepad.searchPlaceholder')}
            className="w-full rounded-lg border border-ink-700 bg-ink-850 py-2 pl-9 pr-9 text-sm text-ink-100 outline-none placeholder:text-ink-600 focus:border-accent"
          />
          {searchQuery ? (
            <button
              type="button"
              className="fluent-focus absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-ink-500 hover:bg-ink-800 hover:text-ink-200"
              aria-label={t('notepad.searchClear')}
              onClick={() => setSearchQuery('')}
            >
              <X size={14} />
            </button>
          ) : null}
        </label>
      </div>
      {filtered.length === 0 ? (
        <div className="px-4 py-6 text-center text-sm text-ink-500 sm:px-5">
          {t('notepad.searchEmpty')}
        </div>
      ) : (
        <div className="divide-y divide-ink-800">
          {filtered.map((entry) => {
            const expanded = expandedIds.has(entry.id) || editingId === entry.id;
            const imageCount = entry.attachments.filter((a) => a.mime.startsWith('image/')).length;
            const pdfCount = entry.attachments.filter((a) => isPdfAttachment(a)).length;
            const fileCount = entry.attachments.length - imageCount - pdfCount;
            const previewText = entry.text.replace(/\s+/g, ' ').trim();
            const preview =
              previewText.length > 110 ? `${previewText.slice(0, 110)}…` : previewText;

            return (
              <div
                key={entry.id}
                className={`px-4 py-2.5 sm:px-5 ${editingId === entry.id ? 'bg-accent/5' : ''}`}
              >
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    className="fluent-focus mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-ink-800 text-ink-400 hover:bg-ink-850 hover:text-ink-100"
                    aria-expanded={expanded}
                    aria-label={expanded ? t('notepad.collapse') : t('notepad.expand')}
                    onClick={() => toggleExpanded(entry.id)}
                  >
                    {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </button>

                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      className="fluent-focus w-full rounded-md text-left hover:bg-ink-850/40"
                      onClick={() => toggleExpanded(entry.id)}
                    >
                      <div className="flex flex-wrap items-center gap-2 py-0.5">
                        <span className="inline-flex items-center rounded-md border border-ink-700 bg-ink-850 px-2 py-0.5 text-xs font-medium tabular-nums text-ink-300">
                          {entry.date} ·{' '}
                          {formatLocaleTime(new Date(entry.updatedAt), preferences.locale, {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                            SECTION_CHIP_CLASS[sectionById.get(entry.sectionId)?.color ?? 'white']
                          }`}
                        >
                          {sectionById.get(entry.sectionId)?.name ?? t('notepad.sectionNone')}
                        </span>
                        {entry.title ? (
                          <h4
                            className={`min-w-0 truncate text-sm font-semibold ${TITLE_COLOR_CLASS[entry.titleColor ?? 'white']}`}
                          >
                            {entry.title}
                          </h4>
                        ) : (
                          <span className="min-w-0 truncate text-sm text-ink-300">{preview}</span>
                        )}
                        {entry.attachments.length > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-ink-800 px-1.5 py-0.5 text-[10px] text-ink-500">
                            <Paperclip size={10} />
                            {[
                              imageCount > 0 ? t('notepad.imagesCount', { n: imageCount }) : null,
                              pdfCount > 0 ? t('notepad.pdfCount', { n: pdfCount }) : null,
                              fileCount > 0 ? t('notepad.filesCount', { n: fileCount }) : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        ) : null}
                      </div>
                      {!expanded && entry.title && preview ? (
                        <p className="mt-1 line-clamp-1 text-xs text-ink-500">{preview}</p>
                      ) : null}
                    </button>

                    {expanded ? (
                      <div className="mt-2 space-y-3">
                        <div className="whitespace-pre-wrap text-sm text-ink-100">{entry.text}</div>

                        {entry.attachments.length > 0 && editingId !== entry.id ? (
                          <AttachmentPreviewList
                            items={entry.attachments}
                            onRemove={(id) => handleRemoveAttachment(entry.id, id)}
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
                        ) : null}

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            className="fluent-focus rounded-md border border-ink-800 bg-transparent px-3 py-1.5 text-xs text-ink-200 hover:bg-ink-850"
                            onClick={() => startEdit(entry)}
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <Pencil size={12} />
                              {t('notepad.edit')}
                            </span>
                          </button>
                          <button
                            type="button"
                            className="fluent-focus rounded-md border border-ink-800 bg-transparent px-3 py-1.5 text-xs text-ink-200 hover:bg-ink-850"
                            onClick={() => {
                              setAttachModalEntryId(entry.id);
                              setAttachDraft([]);
                              setAttachError(null);
                            }}
                          >
                            {t('notepad.addAttachment')}
                          </button>
                          <button
                            type="button"
                            className="fluent-focus rounded-md border border-ink-800 p-1.5 text-ink-400 hover:bg-danger/10 hover:text-danger"
                            aria-label={t('common.delete')}
                            onClick={() => {
                              handleDelete(entry.id);
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
