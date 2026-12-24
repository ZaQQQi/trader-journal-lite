/** Lite stub — WhiteBird is Pro-only; backup parse keeps empty/valid ids. */
export type WhiteBirdEntry = { id: string; date?: string; seqNo?: number };
export type WhiteBirdEntryInput = Omit<WhiteBirdEntry, 'id'>;

export function parseWhiteBirdEntry(raw: unknown): WhiteBirdEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id.trim()) return null;
  return {
    id: o.id,
    date: typeof o.date === 'string' ? o.date : undefined,
    seqNo: typeof o.seqNo === 'number' ? o.seqNo : undefined,
  };
}

export function normalizeWhiteBirdEntry(entry: WhiteBirdEntry): WhiteBirdEntry {
  return entry;
}