import {
  NOTEPAD_TITLE_COLORS,
  type NotepadAttachment,
  type NotepadDocument,
  type NotepadEntry,
  type NotepadSection,
  type NotepadTitleColor,
} from '@/notepadStorage';
import type { usePreferences } from '@/PreferencesContext';
import { importNotepadFromPdf, MAX_PDF_IMPORT_BYTES } from '@/notepadPdfImport';
import { uploadNotepadBinaryFile } from '@/notepadFileStore';
import { MAX_ATTACHMENT_BYTES, MAX_ATTACHMENT_FILES } from '@/notepad/notepadViewTheme';
import { LITE_MAX_NOTEPAD_ENTRIES } from '@/lite/liteConfig';
import type { FormEvent, RefObject } from 'react';

type TFn = ReturnType<typeof usePreferences>['t'];

export function todayIsoDate(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('File read failed'));
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  });
}

export function isPdfAttachment(att: NotepadAttachment): boolean {
  return att.mime === 'application/pdf' || att.name.toLowerCase().endsWith('.pdf');
}

export async function loadAttachmentsFromFiles(
  files: FileList | null,
  existing: NotepadAttachment[],
  t: ReturnType<typeof usePreferences>['t'],
): Promise<{ next: NotepadAttachment[]; error: string | null }> {
  if (!files || files.length === 0) return { next: existing, error: null };

  const arr = Array.from(files);
  const remainingSlots = Math.max(0, MAX_ATTACHMENT_FILES - existing.length);
  const limited = arr.slice(0, remainingSlots);

  let error: string | null = null;
  if (arr.some((f) => f.size > MAX_ATTACHMENT_BYTES) || arr.length > remainingSlots) {
    error = t('notepad.attachTooLarge', {
      maxMb: Math.round(MAX_ATTACHMENT_BYTES / (1024 * 1024)),
    });
  }

  const ok = limited.filter((f) => f.size <= MAX_ATTACHMENT_BYTES);
  if (ok.length === 0) return { next: existing, error };

  const now = new Date().toISOString();
  const added: NotepadAttachment[] = [];
  for (const file of ok) {
    const dataUrl = await readFileAsDataUrl(file);
    added.push({
      id: crypto.randomUUID(),
      name: file.name || 'attachment',
      mime: file.type || 'application/octet-stream',
      dataUrl,
      size: file.size,
      addedAt: now,
    });
  }

  return { next: [...existing, ...added], error };
}

export async function handlePdfImportAction(
  files: FileList | null,
  deps: {
    pdfInputRef: RefObject<HTMLInputElement | null>;
    formSectionRef: RefObject<HTMLElement | null>;
    t: TFn;
    setPdfImportBusy: (v: boolean) => void;
    setPdfImportMessage: (v: string | null) => void;
    setPdfImportError: (v: string | null) => void;
    setFormAttachError: (v: string | null) => void;
    setEditingId: (v: string | null) => void;
    setTitle: (v: string) => void;
    setTitleColor: (v: NotepadTitleColor) => void;
    setText: (v: string) => void;
    setFormAttachments: (v: NotepadAttachment[]) => void;
  },
): Promise<void> {
  const file = files?.[0];
  if (deps.pdfInputRef.current) deps.pdfInputRef.current.value = '';
  if (!file) return;

  deps.setPdfImportBusy(true);
  deps.setPdfImportMessage(null);
  deps.setPdfImportError(null);
  deps.setFormAttachError(null);

  try {
    const result = await importNotepadFromPdf(file);
    if (!result.ok) {
      const key =
        result.error === 'invalidType'
          ? 'notepad.pdfInvalidType'
          : result.error === 'tooLarge'
            ? 'notepad.pdfTooLarge'
            : result.error === 'password'
              ? 'notepad.pdfPassword'
              : 'notepad.pdfParseFailed';
      deps.setPdfImportError(
        deps.t(key, {
          maxMb: Math.round(MAX_PDF_IMPORT_BYTES / (1024 * 1024)),
        }),
      );
      return;
    }

    deps.setEditingId(null);
    deps.setTitle(result.title);
    deps.setTitleColor('white');
    deps.setText(result.text);

    const now = new Date().toISOString();
    const fileId = crypto.randomUUID();
    const bytes = new Uint8Array(await file.arrayBuffer());
    await uploadNotepadBinaryFile({
      id: fileId,
      name: file.name,
      mime: file.type || 'application/pdf',
      bytes,
    });
    deps.setFormAttachments([
      {
        id: fileId,
        name: file.name,
        mime: file.type || 'application/pdf',
        dataUrl: '',
        fileId,
        size: file.size,
        addedAt: now,
      },
    ]);
    deps.setPdfImportMessage(deps.t('notepad.pdfImportReady', { name: result.fileName }));
    deps.formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    deps.setPdfImportError(
      deps.t('notepad.pdfParseFailed') +
        (err instanceof Error && err.message ? `: ${err.message}` : ''),
    );
  } finally {
    deps.setPdfImportBusy(false);
  }
}

export async function handleSubmitAction(
  e: FormEvent,
  deps: {
    date: string;
    title: string;
    text: string;
    titleColor: NotepadTitleColor;
    sectionId: string;
    sections: NotepadSection[];
    entries: NotepadEntry[];
    formAttachments: NotepadAttachment[];
    editingId: string | null;
    t: TFn;
    commitDoc: (next: NotepadDocument) => Promise<void>;
    setFormAttachBusy: (v: boolean) => void;
    setFormAttachError: (v: string | null) => void;
    setExpandedIds: (fn: (prev: Set<string>) => Set<string>) => void;
    resetForm: (keepDate?: boolean) => void;
    setTitle: (v: string) => void;
    setTitleColor: (v: NotepadTitleColor) => void;
    setText: (v: string) => void;
    setFormAttachments: (v: NotepadAttachment[]) => void;
    setPdfImportMessage: (v: string | null) => void;
    setPdfImportError: (v: string | null) => void;
  },
): Promise<void> {
  e.preventDefault();
  const nextDate = deps.date.trim();
  const nextTitle = deps.title.trim();
  const nextText = deps.text.trim() || nextTitle;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) return;
  if (!nextText && deps.formAttachments.length === 0) {
    deps.setFormAttachError(deps.t('notepad.saveNeedContent'));
    return;
  }
  const bodyText = nextText || nextTitle || 'PDF';
  const nextSectionId = deps.sections.some((s) => s.id === deps.sectionId)
    ? deps.sectionId
    : (deps.sections[0]?.id ?? 'crypto');

  const now = new Date().toISOString();
  deps.setFormAttachBusy(true);
  deps.setFormAttachError(null);

  try {
    if (deps.editingId) {
      const updatedEntries = deps.entries.map((entry) => {
        if (entry.id !== deps.editingId) return entry;
        return {
          ...entry,
          date: nextDate,
          title: nextTitle,
          titleColor: deps.titleColor,
          sectionId: nextSectionId,
          text: bodyText,
          attachments: deps.formAttachments,
          updatedAt: now,
        };
      });
      await deps.commitDoc({ sections: deps.sections, entries: updatedEntries });
      deps.setExpandedIds((prev) => {
        const next = new Set(prev);
        next.add(deps.editingId!);
        return next;
      });
      deps.resetForm(true);
      return;
    }

    if (deps.entries.length >= LITE_MAX_NOTEPAD_ENTRIES) {
      deps.setFormAttachError(deps.t('lite.limits.notepad', { max: LITE_MAX_NOTEPAD_ENTRIES }));
      return;
    }

    const next: NotepadEntry = {
      id: crypto.randomUUID(),
      date: nextDate,
      title: nextTitle,
      titleColor: deps.titleColor,
      sectionId: nextSectionId,
      text: bodyText,
      attachments: deps.formAttachments,
      createdAt: now,
      updatedAt: now,
    };

    await deps.commitDoc({ sections: deps.sections, entries: [next, ...deps.entries] });
    deps.setExpandedIds((prev) => {
      const nextIds = new Set(prev);
      nextIds.add(next.id);
      return nextIds;
    });
    deps.setTitle('');
    deps.setTitleColor('white');
    deps.setText('');
    deps.setFormAttachments([]);
    deps.setFormAttachError(null);
    deps.setPdfImportMessage(null);
    deps.setPdfImportError(null);
  } catch (err) {
    deps.setFormAttachError(
      deps.t('notepad.saveFailed') +
        (err instanceof Error && err.message ? `: ${err.message}` : ''),
    );
  } finally {
    deps.setFormAttachBusy(false);
  }
}

export async function confirmAttachAction(
  deps: {
    attachModalEntryId: string | null;
    attachDraft: NotepadAttachment[];
    sections: NotepadSection[];
    entries: NotepadEntry[];
    editingId: string | null;
    t: TFn;
    commitDoc: (next: NotepadDocument) => Promise<void>;
    setAttachBusy: (v: boolean) => void;
    setAttachError: (v: string | null) => void;
    setFormAttachments: (fn: (prev: NotepadAttachment[]) => NotepadAttachment[]) => void;
    closeAttachModal: () => void;
  },
): Promise<void> {
  if (!deps.attachModalEntryId) return;
  if (deps.attachDraft.length === 0) return;

  const now = new Date().toISOString();
  const updatedEntries = deps.entries.map((e) => {
    if (e.id !== deps.attachModalEntryId) return e;
    return {
      ...e,
      attachments: [...e.attachments, ...deps.attachDraft],
      updatedAt: now,
    };
  });

  deps.setAttachBusy(true);
  try {
    await deps.commitDoc({ sections: deps.sections, entries: updatedEntries });
    if (deps.editingId === deps.attachModalEntryId) {
      deps.setFormAttachments((prev) => [...prev, ...deps.attachDraft]);
    }
    deps.closeAttachModal();
  } catch (err) {
    deps.setAttachError(
      deps.t('notepad.saveFailed') +
        (err instanceof Error && err.message ? `: ${err.message}` : ''),
    );
  } finally {
    deps.setAttachBusy(false);
  }
}

export async function handleAddSectionAction(
  deps: {
    newSectionName: string;
    newSectionColor: NotepadTitleColor;
    sections: NotepadSection[];
    entries: NotepadEntry[];
    t: TFn;
    commitDoc: (next: NotepadDocument) => Promise<void>;
    setSectionsError: (v: string | null) => void;
    setNewSectionName: (v: string) => void;
    setNewSectionColor: (v: NotepadTitleColor) => void;
  },
): Promise<void> {
  const {
    newSectionName,
    newSectionColor,
    sections,
    entries,
    t,
    commitDoc,
    setSectionsError,
    setNewSectionName,
    setNewSectionColor,
  } = deps;
  const name = newSectionName.trim();
  if (!name) {
    setSectionsError(t('notepad.sectionEmptyName'));
    return;
  }
  setSectionsError(null);
  const nextSection: NotepadSection = {
    id: crypto.randomUUID(),
    name: name.slice(0, 48),
    order: sections.length,
    color: newSectionColor,
  };
  try {
    await commitDoc({ sections: [...sections, nextSection], entries });
    setNewSectionName('');
    setNewSectionColor(NOTEPAD_TITLE_COLORS[sections.length % NOTEPAD_TITLE_COLORS.length]!);
  } catch (err) {
    setSectionsError(
      t('notepad.saveFailed') + (err instanceof Error && err.message ? `: ${err.message}` : ''),
    );
  }
}

export async function handleRenameSectionAction(
  id: string,
  deps: {
    editingSectionName: string;
    sections: NotepadSection[];
    entries: NotepadEntry[];
    t: TFn;
    commitDoc: (next: NotepadDocument) => Promise<void>;
    setSectionsError: (v: string | null) => void;
    setEditingSectionId: (v: string | null) => void;
    setEditingSectionName: (v: string) => void;
  },
): Promise<void> {
  const {
    editingSectionName,
    sections,
    entries,
    t,
    commitDoc,
    setSectionsError,
    setEditingSectionId,
    setEditingSectionName,
  } = deps;
  const name = editingSectionName.trim();
  if (!name) {
    setSectionsError(t('notepad.sectionEmptyName'));
    return;
  }
  setSectionsError(null);
  try {
    await commitDoc({
      sections: sections.map((s) => (s.id === id ? { ...s, name: name.slice(0, 48) } : s)),
      entries,
    });
    setEditingSectionId(null);
    setEditingSectionName('');
  } catch (err) {
    setSectionsError(
      t('notepad.saveFailed') + (err instanceof Error && err.message ? `: ${err.message}` : ''),
    );
  }
}

export async function handleSectionColorAction(
  id: string,
  color: NotepadTitleColor,
  deps: {
    sections: NotepadSection[];
    entries: NotepadEntry[];
    t: TFn;
    commitDoc: (next: NotepadDocument) => Promise<void>;
    setSectionsError: (v: string | null) => void;
  },
): Promise<void> {
  const { sections, entries, t, commitDoc, setSectionsError } = deps;
  setSectionsError(null);
  try {
    await commitDoc({
      sections: sections.map((s) => (s.id === id ? { ...s, color } : s)),
      entries,
    });
  } catch (err) {
    setSectionsError(
      t('notepad.saveFailed') + (err instanceof Error && err.message ? `: ${err.message}` : ''),
    );
  }
}

export async function handleDeleteSectionAction(
  id: string,
  deps: {
    sections: NotepadSection[];
    entries: NotepadEntry[];
    filterSectionId: string | 'all';
    sectionId: string;
    editingSectionId: string | null;
    t: TFn;
    commitDoc: (next: NotepadDocument) => Promise<void>;
    setSectionsError: (v: string | null) => void;
    setFilterSectionId: (v: string | 'all') => void;
    setSectionId: (v: string) => void;
    setEditingSectionId: (v: string | null) => void;
    setEditingSectionName: (v: string) => void;
  },
): Promise<void> {
  const {
    sections,
    entries,
    filterSectionId,
    sectionId,
    editingSectionId,
    t,
    commitDoc,
    setSectionsError,
    setFilterSectionId,
    setSectionId,
    setEditingSectionId,
    setEditingSectionName,
  } = deps;
  if (sections.length <= 1) {
    setSectionsError(t('notepad.sectionLast'));
    return;
  }
  const target = sections.find((s) => s.id === id);
  if (!target) return;
  const fallback = sections.find((s) => s.id !== id)!;
  if (
    !window.confirm(
      t('notepad.sectionDeleteConfirm', { name: target.name, fallback: fallback.name }),
    )
  ) {
    return;
  }
  setSectionsError(null);
  const nextSections = sections.filter((s) => s.id !== id);
  const nextEntries = entries.map((e) =>
    e.sectionId === id ? { ...e, sectionId: fallback.id } : e,
  );
  try {
    await commitDoc({ sections: nextSections, entries: nextEntries });
    if (filterSectionId === id) setFilterSectionId('all');
    if (sectionId === id) setSectionId(fallback.id);
    if (editingSectionId === id) {
      setEditingSectionId(null);
      setEditingSectionName('');
    }
  } catch (err) {
    setSectionsError(
      t('notepad.saveFailed') + (err instanceof Error && err.message ? `: ${err.message}` : ''),
    );
  }
}
