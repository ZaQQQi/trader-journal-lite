import { MAX_PDF_IMPORT_BYTES } from '@/notepadPdfImport';
import type { NotepadTitleColor } from '@/notepadStorage';

export const MAX_ATTACHMENT_BYTES = MAX_PDF_IMPORT_BYTES;
export const MAX_ATTACHMENT_FILES = 10;

export const TITLE_COLOR_CLASS: Record<NotepadTitleColor, string> = {
  white: 'text-ink-100',
  yellow: 'text-amber-300',
  blue: 'text-sky-400',
  green: 'text-emerald-400',
  red: 'text-rose-400',
};

export const TITLE_SWATCH_CLASS: Record<NotepadTitleColor, string> = {
  white: 'bg-ink-100',
  yellow: 'bg-amber-300',
  blue: 'bg-sky-400',
  green: 'bg-emerald-400',
  red: 'bg-rose-400',
};

export const SECTION_CHIP_CLASS: Record<NotepadTitleColor, string> = {
  white: 'border-ink-500/50 bg-ink-100/10 text-ink-100',
  yellow: 'border-amber-400/40 bg-amber-400/10 text-amber-300',
  blue: 'border-sky-400/40 bg-sky-400/10 text-sky-300',
  green: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300',
  red: 'border-rose-400/40 bg-rose-400/10 text-rose-300',
};

export const SECTION_CHIP_ACTIVE_CLASS: Record<NotepadTitleColor, string> = {
  white: 'border-ink-200 bg-ink-100/20 text-ink-50',
  yellow: 'border-amber-300 bg-amber-400/25 text-amber-200',
  blue: 'border-sky-300 bg-sky-400/25 text-sky-200',
  green: 'border-emerald-300 bg-emerald-400/25 text-emerald-200',
  red: 'border-rose-300 bg-rose-400/25 text-rose-200',
};
