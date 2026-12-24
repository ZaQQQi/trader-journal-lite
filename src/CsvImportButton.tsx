import { useRef, useState } from 'react';
import { Upload, FileDown, X } from 'lucide-react';
import { parseCsvTrades, downloadCsvTemplate, type CsvImportResult } from '@/csvImport';
import { type Trade } from '@/types';

type Props = {
  onImport: (trades: Trade[]) => void;
};

export default function CsvImportButton({ onImport }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<CsvImportResult | null>(null);

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      const parsed = parseCsvTrades(text);
      setResult(parsed);
      if (parsed.trades.length > 0) onImport(parsed.trades);
    };
    reader.readAsText(file, 'UTF-8');
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={handleFile}
      />

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="fluent-focus flex items-center gap-2 rounded-lg border border-ink-700 px-3 py-2 text-sm font-medium text-ink-300 transition hover:bg-ink-800"
      >
        <Upload size={16} />
        <span className="hidden sm:inline">Импорт CSV</span>
      </button>

      <button
        type="button"
        onClick={downloadCsvTemplate}
        title="Скачать шаблон CSV"
        className="fluent-focus flex items-center gap-2 rounded-lg border border-ink-700 px-3 py-2 text-sm text-ink-400 transition hover:bg-ink-800 hover:text-ink-200"
      >
        <FileDown size={16} />
      </button>

      {result && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-md"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setResult(null);
          }}
        >
          <div
            className="acrylic mx-4 w-full max-w-md rounded-xl border border-ink-700 p-5"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Импорт CSV</h3>
              <button onClick={() => setResult(null)} className="text-ink-400 hover:text-ink-100">
                <X size={18} />
              </button>
            </div>

            <p className="mb-3 text-sm text-ink-300">
              Импортировано:{' '}
              <span className="font-semibold text-success">{result.trades.length}</span>
              {(result.openCount > 0 || result.closedCount > 0) && (
                <>
                  {' '}
                  · Закрытых:{' '}
                  <span className="font-semibold text-ink-200">{result.closedCount}</span> · В
                  работе: <span className="font-semibold text-accent">{result.openCount}</span>
                </>
              )}
              {result.skipped > 0 && (
                <>
                  {' '}
                  · Пропущено: <span className="text-warning">{result.skipped}</span>
                </>
              )}
            </p>

            {result.errors.length > 0 && (
              <div className="max-h-40 overflow-y-auto rounded-lg border border-ink-800 bg-ink-900 p-3">
                <p className="mb-2 text-xs font-medium text-ink-500">Замечания:</p>
                <ul className="space-y-1 text-xs text-ink-400">
                  {result.errors.slice(0, 20).map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                  {result.errors.length > 20 && <li>…и ещё {result.errors.length - 20}</li>}
                </ul>
              </div>
            )}

            {result.trades.length === 0 && (
              <p className="text-sm text-danger">
                Не удалось импортировать сделки. Проверьте формат файла.
              </p>
            )}

            <button
              onClick={() => setResult(null)}
              className="mt-4 w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-ink-950"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </>
  );
}
