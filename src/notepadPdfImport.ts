export const MAX_PDF_IMPORT_BYTES = 15_000_000; // ~15 MB — файл на диске, не в localStorage

export type PdfImportResult =
  | {
      ok: true;
      title: string;
      text: string;
      fileName: string;
      file: File;
    }
  | {
      ok: false;
      error: 'invalidType' | 'tooLarge' | 'password' | 'parseFailed';
      detail?: string;
    };

function titleFromFileName(name: string): string {
  const base = name.replace(/\.pdf$/i, '').trim();
  return (base || 'PDF').slice(0, 120);
}

/** Просто прикрепляет PDF как есть — без извлечения текста и картинок. */
export async function importNotepadFromPdf(file: File): Promise<PdfImportResult> {
  const lower = file.name.toLowerCase();
  const isPdf =
    file.type === 'application/pdf' ||
    file.type === 'application/x-pdf' ||
    lower.endsWith('.pdf');

  if (!isPdf) {
    return { ok: false, error: 'invalidType' };
  }

  if (file.size > MAX_PDF_IMPORT_BYTES) {
    return { ok: false, error: 'tooLarge' };
  }

  const title = titleFromFileName(file.name);
  return {
    ok: true,
    title,
    text: title,
    fileName: file.name,
    file,
  };
}
