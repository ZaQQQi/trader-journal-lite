import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { usePreferences } from '@/PreferencesContext';
import {
  loadNotepadDocument,
  loadNotepadDocumentLocal,
  persistNotepad,
  type NotepadAttachment,
  type NotepadDocument,
  type NotepadEntry,
  type NotepadSection,
  type NotepadTitleColor,
} from '@/notepadStorage';
import {
  confirmAttachAction,
  handleAddSectionAction,
  handleDeleteSectionAction,
  handlePdfImportAction,
  handleRenameSectionAction,
  handleSectionColorAction,
  handleSubmitAction,
  loadAttachmentsFromFiles,
  todayIsoDate,
} from '@/notepad/notepadViewHelpers';

export type NotepadLightboxState =
  | { kind: 'image'; dataUrl: string; fileId?: string; name: string }
  | { kind: 'pdf'; src: string; fileId?: string; name: string }
  | null;

export function useNotepadView() {
  const { t, preferences } = usePreferences();
  const [doc, setDoc] = useState<NotepadDocument>(() => loadNotepadDocumentLocal());
  const entries = doc.entries;
  const sections = doc.sections;
  const [date, setDate] = useState<string>(() => todayIsoDate());
  const [title, setTitle] = useState<string>('');
  const [titleColor, setTitleColor] = useState<NotepadTitleColor>('white');
  const [sectionId, setSectionId] = useState<string>(
    () => loadNotepadDocumentLocal().sections[0]?.id ?? 'crypto',
  );
  const [filterSectionId, setFilterSectionId] = useState<string | 'all'>('all');
  const [text, setText] = useState<string>('');
  const [formAttachments, setFormAttachments] = useState<NotepadAttachment[]>([]);
  const [formAttachBusy, setFormAttachBusy] = useState(false);
  const [formAttachError, setFormAttachError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  /** По умолчанию все свёрнуты; сюда кладём id развёрнутых */
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [sectionsModalOpen, setSectionsModalOpen] = useState(false);
  const [newSectionName, setNewSectionName] = useState('');
  const [newSectionColor, setNewSectionColor] = useState<NotepadTitleColor>('blue');
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editingSectionName, setEditingSectionName] = useState('');
  const [sectionsError, setSectionsError] = useState<string | null>(null);
  const formSectionRef = useRef<HTMLElement | null>(null);
  const formFileInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const [pdfImportBusy, setPdfImportBusy] = useState(false);
  const [pdfImportMessage, setPdfImportMessage] = useState<string | null>(null);
  const [pdfImportError, setPdfImportError] = useState<string | null>(null);

  const [attachModalEntryId, setAttachModalEntryId] = useState<string | null>(null);
  const [attachDraft, setAttachDraft] = useState<NotepadAttachment[]>([]);
  const [attachBusy, setAttachBusy] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<NotepadLightboxState>(null);
  const sectionById = useMemo(() => {
    const map = new Map<string, NotepadSection>();
    for (const s of sections) map.set(s.id, s);
    return map;
  }, [sections]);

  async function commitDoc(next: NotepadDocument): Promise<void> {
    await persistNotepad(next);
    setDoc(next);
  }

  useEffect(() => {
    let cancelled = false;
    void loadNotepadDocument().then((items) => {
      if (!cancelled) {
        setDoc(items);
        setSectionId((prev) =>
          items.sections.some((s) => s.id === prev) ? prev : (items.sections[0]?.id ?? prev),
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!lightbox) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setLightbox(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightbox]);

  useEffect(() => {
    function reloadNotepad() {
      const local = loadNotepadDocumentLocal();
      setDoc(local);
      void loadNotepadDocument().then(setDoc);
    }
    window.addEventListener('app-data-restored', reloadNotepad);
    return () => window.removeEventListener('app-data-restored', reloadNotepad);
  }, []);

  const sorted = useMemo(() => {
    return entries
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [entries]);

  const filtered = useMemo(() => {
    const bySection =
      filterSectionId === 'all'
        ? sorted
        : sorted.filter((entry) => entry.sectionId === filterSectionId);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return bySection;

    const tokens = q.split(/\s+/).filter(Boolean);
    return bySection.filter((entry) => {
      const sectionName = sectionById.get(entry.sectionId)?.name ?? '';
      const haystack = [
        entry.date,
        entry.title,
        entry.text,
        sectionName,
        ...entry.attachments.map((a) => a.name),
      ]
        .join('\n')
        .toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }, [sorted, searchQuery, filterSectionId, sectionById]);

  function sectionCounts(): Map<string, number> {
    const map = new Map<string, number>();
    for (const entry of entries) {
      map.set(entry.sectionId, (map.get(entry.sectionId) ?? 0) + 1);
    }
    return map;
  }

  function toggleExpanded(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function expandAll() {
    setExpandedIds(new Set(filtered.map((e) => e.id)));
  }

  function collapseAll() {
    setExpandedIds(new Set());
  }

  async function handleFormAttachFiles(files: FileList | null) {
    setFormAttachError(null);
    setFormAttachBusy(true);
    try {
      const { next, error } = await loadAttachmentsFromFiles(files, formAttachments, t);
      setFormAttachments(next);
      setFormAttachError(error);
    } finally {
      setFormAttachBusy(false);
      if (formFileInputRef.current) formFileInputRef.current.value = '';
    }
  }

  async function handleModalAttachFiles(files: FileList | null) {
    setAttachError(null);
    setAttachBusy(true);
    try {
      const { next, error } = await loadAttachmentsFromFiles(files, attachDraft, t);
      setAttachDraft(next);
      setAttachError(error);
    } finally {
      setAttachBusy(false);
    }
  }

  function resetForm(keepDate = true) {
    if (!keepDate) setDate(todayIsoDate());
    setTitle('');
    setTitleColor('white');
    setSectionId(
      filterSectionId !== 'all' && sections.some((s) => s.id === filterSectionId)
        ? filterSectionId
        : (sections[0]?.id ?? 'crypto'),
    );
    setText('');
    setFormAttachments([]);
    setFormAttachError(null);
    setEditingId(null);
    setPdfImportMessage(null);
    setPdfImportError(null);
  }

  async function handlePdfImport(files: FileList | null) {
    await handlePdfImportAction(files, {
      pdfInputRef,
      formSectionRef,
      t,
      setPdfImportBusy,
      setPdfImportMessage,
      setPdfImportError,
      setFormAttachError,
      setEditingId,
      setTitle,
      setTitleColor,
      setText,
      setFormAttachments,
    });
  }

  function startEdit(entry: NotepadEntry) {
    setEditingId(entry.id);
    setExpandedIds((prev) => {
      const next = new Set(prev);
      next.add(entry.id);
      return next;
    });
    setDate(entry.date);
    setTitle(entry.title ?? '');
    setTitleColor(entry.titleColor ?? 'white');
    setSectionId(
      sections.some((s) => s.id === entry.sectionId)
        ? entry.sectionId
        : (sections[0]?.id ?? entry.sectionId),
    );
    setText(entry.text);
    setFormAttachments(entry.attachments.slice());
    setFormAttachError(null);
    formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function handleSubmit(e: FormEvent) {
    await handleSubmitAction(e, {
      date,
      title,
      text,
      titleColor,
      sectionId,
      sections,
      entries,
      formAttachments,
      editingId,
      t,
      commitDoc,
      setFormAttachBusy,
      setFormAttachError,
      setExpandedIds,
      resetForm,
      setTitle,
      setTitleColor,
      setText,
      setFormAttachments,
      setPdfImportMessage,
      setPdfImportError,
    });
  }

  async function handleDelete(id: string) {
    try {
      await commitDoc({ sections, entries: entries.filter((e) => e.id !== id) });
      if (editingId === id) resetForm(true);
    } catch (err) {
      setFormAttachError(
        t('notepad.saveFailed') +
          (err instanceof Error && err.message ? `: ${err.message}` : ''),
      );
    }
  }

  async function handleRemoveAttachment(entryId: string, attachmentId: string) {
    const now = new Date().toISOString();
    const updatedEntries = entries.map((entry) => {
      if (entry.id !== entryId) return entry;
      return {
        ...entry,
        attachments: entry.attachments.filter((a) => a.id !== attachmentId),
        updatedAt: now,
      };
    });
    try {
      await commitDoc({ sections, entries: updatedEntries });
      if (editingId === entryId) {
        setFormAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
      }
    } catch (err) {
      setFormAttachError(
        t('notepad.saveFailed') +
          (err instanceof Error && err.message ? `: ${err.message}` : ''),
      );
    }
  }

  const attachTarget = attachModalEntryId ? entries.find((e) => e.id === attachModalEntryId) : undefined;

  function closeAttachModal() {
    setAttachModalEntryId(null);
    setAttachDraft([]);
    setAttachError(null);
    setAttachBusy(false);
  }

  async function confirmAttach() {
    await confirmAttachAction({
      attachModalEntryId,
      attachDraft,
      sections,
      entries,
      editingId,
      t,
      commitDoc,
      setAttachBusy,
      setAttachError,
      setFormAttachments,
      closeAttachModal,
    });
  }

  async function handleAddSection() {
    await handleAddSectionAction({
      newSectionName,
      newSectionColor,
      sections,
      entries,
      t,
      commitDoc,
      setSectionsError,
      setNewSectionName,
      setNewSectionColor,
    });
  }

  async function handleRenameSection(id: string) {
    await handleRenameSectionAction(id, {
      editingSectionName,
      sections,
      entries,
      t,
      commitDoc,
      setSectionsError,
      setEditingSectionId,
      setEditingSectionName,
    });
  }

  async function handleSectionColor(id: string, color: NotepadTitleColor) {
    await handleSectionColorAction(id, color, {
      sections,
      entries,
      t,
      commitDoc,
      setSectionsError,
    });
  }

  async function handleDeleteSection(id: string) {
    await handleDeleteSectionAction(id, {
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
    });
  }

  const counts = sectionCounts();

  return {
    t,
    preferences,
    entries,
    sections,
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
    attachModalEntryId,
    setAttachModalEntryId,
    attachTarget,
    attachDraft,
    setAttachDraft,
    attachBusy,
    attachError,
    setAttachError,
    closeAttachModal,
    confirmAttach,
    handleModalAttachFiles,
    sectionsModalOpen,
    newSectionName,
    setNewSectionName,
    newSectionColor,
    setNewSectionColor,
    editingSectionId,
    setEditingSectionId,
    editingSectionName,
    setEditingSectionName,
    sectionsError,
    handleAddSection,
    handleRenameSection,
    handleSectionColor,
    handleDeleteSection,
    lightbox,
  };
}

export type UseNotepadViewReturn = ReturnType<typeof useNotepadView>;
