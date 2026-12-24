import { createJsonStore } from '@/createJsonStore';
import { apiMutate } from '@/apiClient';
import {
  shouldStoreAttachmentOnDisk,
  uploadNotepadDataUrlFile,
} from '@/notepadFileStore';

export const NOTEPAD_TITLE_COLORS = ['white', 'yellow', 'blue', 'green', 'red'] as const;
export type NotepadTitleColor = (typeof NOTEPAD_TITLE_COLORS)[number];

export function isNotepadTitleColor(value: unknown): value is NotepadTitleColor {
  return typeof value === 'string' && (NOTEPAD_TITLE_COLORS as readonly string[]).includes(value);
}

export type NotepadSection = {
  id: string;
  name: string;
  order: number;
  /** Badge / filter chip color */
  color: NotepadTitleColor;
};

export type NotepadEntry = {
  id: string;
  /** ISO date: YYYY-MM-DD */
  date: string;
  /** Optional short title for the note */
  title: string;
  /** Title highlight color */
  titleColor: NotepadTitleColor;
  /** Section id from NotepadDocument.sections */
  sectionId: string;
  text: string;
  attachments: NotepadAttachment[];
  createdAt: string;
  updatedAt: string;
};

export type NotepadAttachment = {
  id: string;
  name: string;
  mime: string;
  /**
   * Base64 data URL for small inline files.
   * For PDF / large files may be empty when fileId points to disk.
   */
  dataUrl: string;
  /** Disk-backed file id under /api/notepad-files/:id */
  fileId?: string;
  /** Byte size (для ограничений/отображения) */
  size: number;
  addedAt: string;
};

export type NotepadDocument = {
  sections: NotepadSection[];
  entries: NotepadEntry[];
};

export const NOTEPAD_STORAGE_KEY = 'trade-journal:notepad:v1';

export function createDefaultNotepadSections(): NotepadSection[] {
  return [
    { id: 'crypto', name: 'Крипта', order: 0, color: 'yellow' },
    { id: 'stocks', name: 'Акции', order: 1, color: 'blue' },
    { id: 'education', name: 'Обучение', order: 2, color: 'green' },
    { id: 'telegram', name: 'Телега', order: 3, color: 'red' },
    { id: 'analytics', name: 'Аналитика', order: 4, color: 'white' },
  ];
}

export function emptyNotepadDocument(): NotepadDocument {
  return { sections: createDefaultNotepadSections(), entries: [] };
}

function defaultColorForIndex(index: number): NotepadTitleColor {
  return NOTEPAD_TITLE_COLORS[index % NOTEPAD_TITLE_COLORS.length]!;
}

function normalizeSectionOrder(sections: NotepadSection[]): NotepadSection[] {
  return sections
    .slice()
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
    .map((s, index) => ({ ...s, order: index }));
}

export function parseNotepadSections(raw: unknown): NotepadSection[] {
  if (!Array.isArray(raw)) return createDefaultNotepadSections();
  const defaultsById = new Map(createDefaultNotepadSections().map((s) => [s.id, s]));
  const out: NotepadSection[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<NotepadSection>;
    if (typeof rec.id !== 'string' || !rec.id.trim()) continue;
    if (typeof rec.name !== 'string' || !rec.name.trim()) continue;
    const id = rec.id.trim();
    if (seen.has(id)) continue;
    seen.add(id);
    const order =
      typeof rec.order === 'number' && Number.isFinite(rec.order) ? Math.round(rec.order) : out.length;
    const color = isNotepadTitleColor(rec.color)
      ? rec.color
      : (defaultsById.get(id)?.color ?? defaultColorForIndex(order));
    out.push({ id, name: rec.name.trim().slice(0, 48), order, color });
  }
  if (out.length === 0) return createDefaultNotepadSections();
  return normalizeSectionOrder(out);
}

export function parseNotepadEntries(
  raw: unknown,
  fallbackSectionId = 'crypto',
): NotepadEntry[] {
  if (typeof raw === 'string') {
    try {
      return parseNotepadEntries(JSON.parse(raw) as unknown, fallbackSectionId);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];

  const out: NotepadEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<NotepadEntry>;
    if (typeof rec.id !== 'string') continue;
    if (typeof rec.date !== 'string') continue;

    const date = rec.date.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;

    const text = typeof rec.text === 'string' ? rec.text.trim() : '';
    const title = typeof rec.title === 'string' ? rec.title.trim() : '';
    const titleColor = isNotepadTitleColor(rec.titleColor) ? rec.titleColor : 'white';
    const sectionId =
      typeof rec.sectionId === 'string' && rec.sectionId.trim()
        ? rec.sectionId.trim()
        : fallbackSectionId;

    const rawAttachments = Array.isArray((rec as { attachments?: unknown }).attachments)
      ? ((rec as { attachments: unknown[] }).attachments as unknown[])
      : [];
    const attachments: NotepadAttachment[] = [];
    for (const a of rawAttachments) {
      if (!a || typeof a !== 'object') continue;
      const r = a as Partial<NotepadAttachment>;
      if (typeof r.id !== 'string') continue;
      if (typeof r.name !== 'string') continue;
      if (typeof r.mime !== 'string') continue;
      const fileId = typeof r.fileId === 'string' && r.fileId.trim() ? r.fileId.trim() : undefined;
      const dataUrl = typeof r.dataUrl === 'string' ? r.dataUrl : '';
      if (!fileId && (!dataUrl || !dataUrl.startsWith('data:'))) continue;
      const size = typeof r.size === 'number' && Number.isFinite(r.size) ? r.size : 0;
      const addedAt = typeof r.addedAt === 'string' ? r.addedAt : new Date().toISOString();
      attachments.push({
        id: r.id,
        name: r.name,
        mime: r.mime,
        dataUrl: fileId ? '' : dataUrl,
        fileId,
        size,
        addedAt,
      });
    }

    if (!text && !title && attachments.length === 0) continue;

    out.push({
      id: rec.id,
      date,
      title,
      titleColor,
      sectionId,
      text: text || title || 'PDF',
      attachments,
      createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date().toISOString(),
    });
  }
  return out;
}

export function parseNotepadDocument(raw: unknown): NotepadDocument {
  if (typeof raw === 'string') {
    try {
      return parseNotepadDocument(JSON.parse(raw) as unknown);
    } catch {
      return emptyNotepadDocument();
    }
  }

  // Legacy: bare array of entries
  if (Array.isArray(raw)) {
    const sections = createDefaultNotepadSections();
    const fallback = sections[0]?.id ?? 'crypto';
    return {
      sections,
      entries: parseNotepadEntries(raw, fallback),
    };
  }

  if (!raw || typeof raw !== 'object') return emptyNotepadDocument();

  const rec = raw as { sections?: unknown; entries?: unknown };
  const sections = parseNotepadSections(rec.sections);
  const fallback = sections[0]?.id ?? 'crypto';
  const known = new Set(sections.map((s) => s.id));
  const entries = parseNotepadEntries(rec.entries, fallback).map((entry) =>
    known.has(entry.sectionId) ? entry : { ...entry, sectionId: fallback },
  );

  return { sections, entries };
}

/** Метаданные для localStorage — без тяжёлых dataUrl. */
export function slimNotepadForLocalStorage(doc: NotepadDocument): NotepadDocument {
  return {
    sections: doc.sections,
    entries: doc.entries.map((entry) => ({
      ...entry,
      attachments: entry.attachments.map((att) => {
        if (att.fileId || shouldStoreAttachmentOnDisk(att)) {
          return {
            ...att,
            fileId: att.fileId || att.id,
            dataUrl: '',
          };
        }
        return att;
      }),
    })),
  };
}

/** Полные записи для диска: PDF только через fileId, без дублирования base64. */
export function prepareNotepadForDisk(doc: NotepadDocument): NotepadDocument {
  return {
    sections: normalizeSectionOrder(doc.sections),
    entries: doc.entries.map((entry) => ({
      ...entry,
      attachments: entry.attachments.map((att) => {
        if (att.fileId) {
          return { ...att, dataUrl: '' };
        }
        return att;
      }),
    })),
  };
}

export const notepadStore = createJsonStore<NotepadDocument>({
  storageKey: NOTEPAD_STORAGE_KEY,
  apiPath: '/api/notepad',
  parse: (raw) => parseNotepadDocument(raw),
  defaultValue: emptyNotepadDocument(),
  fileSync: true,
  fileSyncInProtectedMode: true,
  prepareBeforeSave: prepareNotepadForDisk,
  prepareLocalStorage: slimNotepadForLocalStorage,
});

export function loadNotepadDocumentLocal(): NotepadDocument {
  return notepadStore.loadItemsLocal();
}

export async function loadNotepadDocument(): Promise<NotepadDocument> {
  return notepadStore.loadItems();
}

/** Загружает тяжёлые вложения на диск и сохраняет заметки (диск + лёгкий LS). */
export async function persistNotepad(doc: NotepadDocument): Promise<void> {
  const sections = normalizeSectionOrder(
    doc.sections.length > 0 ? doc.sections : createDefaultNotepadSections(),
  );
  const fallback = sections[0]!.id;
  const known = new Set(sections.map((s) => s.id));

  const migratedEntries: NotepadEntry[] = [];
  for (const entry of doc.entries) {
    const attachments: NotepadAttachment[] = [];
    for (const att of entry.attachments) {
      if (att.fileId && !att.dataUrl) {
        attachments.push(att);
        continue;
      }
      if (shouldStoreAttachmentOnDisk(att) && att.dataUrl.startsWith('data:')) {
        const fileId = att.fileId || att.id;
        await uploadNotepadDataUrlFile({
          id: fileId,
          name: att.name,
          mime: att.mime,
          dataUrl: att.dataUrl,
        });
        attachments.push({ ...att, fileId, dataUrl: '' });
        continue;
      }
      attachments.push(att);
    }
    migratedEntries.push({
      ...entry,
      sectionId: known.has(entry.sectionId) ? entry.sectionId : fallback,
      attachments,
    });
  }

  const forDisk = prepareNotepadForDisk({ sections, entries: migratedEntries });
  // Notepad payload is always a non-empty object (default sections); allow-empty unused here.
  const res = await apiMutate('/api/notepad', JSON.stringify(forDisk));
  if (!res.ok) {
    throw new Error(`notepad save failed: ${res.status}`);
  }

  try {
    localStorage.setItem(NOTEPAD_STORAGE_KEY, JSON.stringify(slimNotepadForLocalStorage(forDisk)));
  } catch {
    /* LS full — диск уже сохранён */
  }
}

export function isNotepadQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String(err.name) : '';
  const message = 'message' in err ? String(err.message) : String(err);
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    /quota/i.test(message) ||
    /exceeded the quota/i.test(message)
  );
}
