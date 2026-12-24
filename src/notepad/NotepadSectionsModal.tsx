import { FolderPlus, Pencil, Trash2 } from 'lucide-react';
import { NOTEPAD_TITLE_COLORS } from '@/notepadStorage';
import { TITLE_COLOR_CLASS, TITLE_SWATCH_CLASS } from '@/notepad/notepadViewTheme';
import type { UseNotepadViewReturn } from '@/notepad/useNotepadView';

type Props = Pick<
  UseNotepadViewReturn,
  | 't'
  | 'sections'
  | 'sectionsModalOpen'
  | 'setSectionsModalOpen'
  | 'counts'
  | 'editingSectionId'
  | 'setEditingSectionId'
  | 'editingSectionName'
  | 'setEditingSectionName'
  | 'setSectionsError'
  | 'handleRenameSection'
  | 'handleDeleteSection'
  | 'handleSectionColor'
  | 'newSectionName'
  | 'setNewSectionName'
  | 'newSectionColor'
  | 'setNewSectionColor'
  | 'handleAddSection'
  | 'sectionsError'
>;

export default function NotepadSectionsModal(props: Props) {
  const {
    t,
    sections,
    sectionsModalOpen,
    setSectionsModalOpen,
    counts,
    editingSectionId,
    setEditingSectionId,
    editingSectionName,
    setEditingSectionName,
    setSectionsError,
    handleRenameSection,
    handleDeleteSection,
    handleSectionColor,
    newSectionName,
    setNewSectionName,
    newSectionColor,
    setNewSectionColor,
    handleAddSection,
    sectionsError,
  } = props;

  if (!sectionsModalOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[250] flex items-end justify-center bg-ink-950/80 p-3 sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={t('notepad.sectionsManageTitle')}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setSectionsModalOpen(false);
      }}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-ink-700 bg-ink-900 p-4 shadow-2xl sm:p-5"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-ink-100">{t('notepad.sectionsManageTitle')}</h3>
            <p className="mt-1 text-xs text-ink-500">{t('notepad.sectionsManageHint')}</p>
          </div>
          <button
            type="button"
            className="fluent-focus rounded-lg border border-ink-700 px-3 py-1.5 text-sm text-ink-300 hover:bg-ink-800"
            onClick={() => setSectionsModalOpen(false)}
          >
            {t('common.close')}
          </button>
        </div>

        <div className="mt-4 space-y-2">
          {sections.map((s) => (
            <div
              key={s.id}
              className="space-y-2 rounded-lg border border-ink-800 bg-ink-950/30 px-3 py-2"
            >
              <div className="flex flex-wrap items-center gap-2">
                {editingSectionId === s.id ? (
                  <>
                    <input
                      type="text"
                      value={editingSectionName}
                      onChange={(e) => setEditingSectionName(e.target.value)}
                      className="min-w-0 flex-1 rounded-md border border-ink-700 bg-ink-850 px-2 py-1.5 text-sm text-ink-100 outline-none focus:border-accent"
                      maxLength={48}
                      autoFocus
                    />
                    <button
                      type="button"
                      className="fluent-focus rounded-md bg-accent px-2.5 py-1.5 text-xs font-semibold text-ink-950"
                      onClick={() => void handleRenameSection(s.id)}
                    >
                      {t('notepad.save')}
                    </button>
                    <button
                      type="button"
                      className="fluent-focus rounded-md border border-ink-700 px-2.5 py-1.5 text-xs text-ink-300"
                      onClick={() => {
                        setEditingSectionId(null);
                        setEditingSectionName('');
                      }}
                    >
                      {t('notepad.cancelEdit')}
                    </button>
                  </>
                ) : (
                  <>
                    <span
                      className={`min-w-0 flex-1 truncate text-sm font-medium ${TITLE_COLOR_CLASS[s.color ?? 'white']}`}
                    >
                      {s.name}
                    </span>
                    <span className="text-[11px] text-ink-600">{counts.get(s.id) ?? 0}</span>
                    <button
                      type="button"
                      className="fluent-focus inline-flex h-7 w-7 items-center justify-center rounded-md border border-ink-700 text-ink-300 hover:bg-ink-850"
                      aria-label={t('notepad.sectionRename')}
                      onClick={() => {
                        setEditingSectionId(s.id);
                        setEditingSectionName(s.name);
                        setSectionsError(null);
                      }}
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      className="fluent-focus inline-flex h-7 w-7 items-center justify-center rounded-md border border-ink-700 text-ink-300 hover:border-danger/40 hover:bg-danger/10 hover:text-danger"
                      aria-label={t('notepad.sectionDelete')}
                      onClick={() => void handleDeleteSection(s.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </>
                )}
              </div>
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="radiogroup"
                aria-label={t('notepad.sectionColor')}
              >
                {NOTEPAD_TITLE_COLORS.map((color) => {
                  const selected = (s.color ?? 'white') === color;
                  return (
                    <button
                      key={color}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={t(`notepad.titleColor_${color}`)}
                      title={t(`notepad.titleColor_${color}`)}
                      onClick={() => void handleSectionColor(s.id, color)}
                      className={`fluent-focus inline-flex h-6 w-6 items-center justify-center rounded-full border transition ${
                        selected
                          ? 'border-accent ring-2 ring-accent/40'
                          : 'border-ink-600 hover:border-ink-400'
                      }`}
                    >
                      <span className={`h-3.5 w-3.5 rounded-full ${TITLE_SWATCH_CLASS[color]}`} />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={newSectionName}
              onChange={(e) => setNewSectionName(e.target.value)}
              placeholder={t('notepad.sectionNamePlaceholder')}
              className="min-w-0 flex-1 rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm text-ink-100 outline-none focus:border-accent"
              maxLength={48}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleAddSection();
                }
              }}
            />
            <button
              type="button"
              className="fluent-focus inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-ink-950 hover:bg-accent-strong"
              onClick={() => void handleAddSection()}
            >
              <FolderPlus size={14} />
              {t('notepad.sectionAdd')}
            </button>
          </div>
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="radiogroup"
            aria-label={t('notepad.sectionColor')}
          >
            <span className="mr-1 text-[11px] text-ink-500">{t('notepad.sectionColor')}</span>
            {NOTEPAD_TITLE_COLORS.map((color) => {
              const selected = newSectionColor === color;
              return (
                <button
                  key={color}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={t(`notepad.titleColor_${color}`)}
                  title={t(`notepad.titleColor_${color}`)}
                  onClick={() => setNewSectionColor(color)}
                  className={`fluent-focus inline-flex h-6 w-6 items-center justify-center rounded-full border transition ${
                    selected
                      ? 'border-accent ring-2 ring-accent/40'
                      : 'border-ink-600 hover:border-ink-400'
                  }`}
                >
                  <span className={`h-3.5 w-3.5 rounded-full ${TITLE_SWATCH_CLASS[color]}`} />
                </button>
              );
            })}
          </div>
        </div>
        {sectionsError ? <div className="mt-2 text-xs text-danger">{sectionsError}</div> : null}
      </div>
    </div>
  );
}
